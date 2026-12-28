import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { SMTPServer } from "smtp-server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { loadNoticeConfig } from "../src/notices/config.js";
import { noticeSender, type SendNotice } from "../src/notices/sender.js";
import { sweepNotices } from "../src/notices/sweep.js";
import { sessionIssuer } from "./session-fixture.js";
import {
  databaseUrl,
  db,
  model,
  publishedBrand,
  run,
  variant,
} from "./support.js";

const mail: { to: string; text: string }[] = [];
let rejectDelivery = false;
let send: SendNotice;
const server = new SMTPServer({
  authOptional: true,
  disabledCommands: ["AUTH", "STARTTLS"],
  onData(stream, session, callback) {
    let text = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk: string) => (text += chunk));
    stream.once("end", () => {
      if (rejectDelivery)
        return callback(
          Object.assign(new Error("synthetic"), { responseCode: 451 }),
        );
      mail.push({ to: session.envelope.rcptTo[0]!.address, text });
      callback();
    });
  },
});

async function account(name: string) {
  const id = `notice_${run}_${name}`;
  const email = `${randomUUID()}@example.test`;
  await db.authUser.create({
    data: { id, name: "Synthetic", email, emailVerified: true },
  });
  const user = await db.user.create({
    data: {
      authIssuer: sessionIssuer,
      authProviderId: id,
      status: "ACTIVE",
      roles: { create: { role: "USER", scopeType: "GLOBAL" } },
    },
  });
  return { id: user.id, email };
}
let seller: Awaited<ReturnType<typeof account>>;
let buyer: Awaited<ReturnType<typeof account>>;

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
const asSeller = (work: (tx: Tx) => Promise<unknown>) =>
  db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${seller.id},true),set_config('evone.request_id',${randomUUID()},true)`;
    await work(tx);
  });

async function enquiry(createdAt = new Date()) {
  const listingId = randomUUID();
  await asSeller((tx) =>
    tx.listing.create({
      data: {
        id: listingId,
        sellerUserId: seller.id,
        slug: `demo-notice-${listingId}`,
      },
    }),
  );
  return db.enquiry.create({
    data: {
      listingId,
      buyerUserId: buyer.id,
      sellerUserId: seller.id,
      message: "DEMO: private buyer message.",
      contactEmail: buyer.email,
      consentVersion: "v2",
      consentedAt: new Date(),
      createdAt,
    },
  });
}
const ledger = (refId: string) =>
  db.emailNotice.findUnique({
    where: { kind_refId: { kind: "ENQUIRY", refId } },
  });
const toSeller = () => mail.filter(({ to }) => to === seller.email);

beforeAll(async () => {
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  send = noticeSender(
    loadNoticeConfig({
      EMAIL_NOTICES_ENABLED: "true",
      DATABASE_URL: databaseUrl,
      NOTICE_SMTP_HOST: "127.0.0.1",
      NOTICE_SMTP_PORT: String((server.server.address() as AddressInfo).port),
      NOTICE_SMTP_TLS: "loopback",
      NOTICE_SMTP_FROM: "evone@example.test",
    })!,
  );
  seller = await account("seller");
  buyer = await account("buyer");
  // The sweep is global and batched: rows left by other files must not crowd ours out.
  await db.$executeRaw`
    INSERT INTO email_notices (kind, ref_id, sent_at)
    SELECT 'ENQUIRY', id, now() FROM enquiries
    UNION ALL SELECT 'LISTING_REVIEW', id, now() FROM listing_reviews
    ON CONFLICT DO NOTHING`;
});
afterAll(async () => {
  await db.enquiry.deleteMany({ where: { sellerUserId: seller.id } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.$disconnect();
});

it("retries a refused notice later and then sends it exactly once", async () => {
  const { id, listingId } = await enquiry();
  rejectDelivery = true;
  await sweepNotices(db, send);
  expect(await ledger(id)).toMatchObject({ attempts: 1, sentAt: null });
  rejectDelivery = false;
  // Still backing off.
  await sweepNotices(db, send);
  expect(toSeller()).toHaveLength(0);
  await db.emailNotice.updateMany({
    where: { refId: id },
    data: { nextAttemptAt: new Date(0) },
  });
  await Promise.all([sweepNotices(db, send), sweepNotices(db, send)]);
  await sweepNotices(db, send);
  expect(toSeller()).toHaveLength(1);
  const { text } = toSeller()[0]!;
  expect(text).toContain("new enquiry");
  expect(text).toContain(listingId.slice(0, 8));
  expect(text).not.toContain(buyer.email);
  expect(text).not.toContain("private buyer message");
  expect((await ledger(id))?.sentAt).toBeTruthy();
  expect(await db.enquiry.findUniqueOrThrow({ where: { id } })).toMatchObject({
    status: "NOTIFIED",
  });
});

it("keeps the enquiry while the mail server is unreachable and sends it afterwards", async () => {
  const { id } = await enquiry();
  const down = noticeSender(
    loadNoticeConfig({
      EMAIL_NOTICES_ENABLED: "true",
      DATABASE_URL: databaseUrl,
      NOTICE_SMTP_HOST: "127.0.0.1",
      NOTICE_SMTP_PORT: "1",
      NOTICE_SMTP_TLS: "loopback",
      NOTICE_SMTP_FROM: "evone@example.test",
    })!,
  );
  const before = toSeller().length;
  await expect(sweepNotices(db, down)).resolves.toEqual({ sent: 0 });
  expect(await ledger(id)).toMatchObject({ attempts: 1, sentAt: null });
  expect(await db.enquiry.findUniqueOrThrow({ where: { id } })).toMatchObject({
    status: "NEW",
  });
  await db.emailNotice.updateMany({
    where: { refId: id },
    data: { nextAttemptAt: new Date(0) },
  });
  await sweepNotices(db, send);
  expect(toSeller()).toHaveLength(before + 1);
});

it("applies the same retry rules to Resend", async () => {
  const { id } = await enquiry();
  // The sweep is global, so other files' notices may pass through this fake too.
  let refuse = true;
  const resend = vi.fn<typeof fetch>(() =>
    Promise.resolve(
      refuse
        ? new Response(null, { status: 429 })
        : Response.json({ id: "synthetic" }),
    ),
  );
  const keys = () =>
    resend.mock.calls
      .map(([, init]) => new Headers(init!.headers).get("idempotency-key"))
      .filter((key) => key === `enquiry-${id}`);
  const viaResend = noticeSender(
    loadNoticeConfig({
      EMAIL_NOTICES_ENABLED: "true",
      DATABASE_URL: databaseUrl,
      NOTICE_EMAIL_TRANSPORT: "resend",
      NOTICE_RESEND_API_KEY: "re_synthetic",
      NOTICE_RESEND_FROM: "notices@example.com",
    })!,
    resend,
  );
  await sweepNotices(db, viaResend);
  expect(await ledger(id)).toMatchObject({ attempts: 1, sentAt: null });
  // Still backing off.
  await sweepNotices(db, viaResend);
  expect(keys()).toHaveLength(1);
  refuse = false;
  await db.emailNotice.updateMany({
    where: { refId: id },
    data: { nextAttemptAt: new Date(0) },
  });
  await sweepNotices(db, viaResend);
  expect((await ledger(id))?.sentAt).toBeTruthy();
  expect(keys()).toHaveLength(2);
});

/** A submitted listing decided by a moderator, as the moderation service does it. */
async function reviewed(decision: "APPROVE" | "REJECT") {
  const id = randomUUID();
  const moderator = await db.user.create({
    data: {
      authIssuer: sessionIssuer,
      authProviderId: `notice_${run}_mod_${id}`,
      status: "ACTIVE",
      roles: { create: { role: "MODERATOR", scopeType: "GLOBAL" } },
    },
  });
  const brand = await publishedBrand({ isDemo: true });
  const parent = await model(brand.id, { isDemo: true });
  const { id: variantId } = await variant(parent.id, { isDemo: true });
  const asset = await db.mediaAsset.create({
    data: {
      ownerId: seller.id,
      contentType: "image/webp",
      sizeBytes: 12,
      status: "READY",
      objectKey: `ready/synthetic-${randomUUID()}.webp`,
      expiresAt: new Date(Date.now() + 300_000),
    },
  });
  await asSeller((tx) =>
    tx.listing.create({
      data: { id, sellerUserId: seller.id, slug: `demo-notice-${id}` },
    }),
  );
  await asSeller((tx) =>
    tx.listing.update({
      where: { id },
      data: {
        version: 2,
        variantId,
        year: 2024,
        odometerKm: 123,
        city: "DEMO City",
        askingPricePaise: 25_000_000n,
        ownershipCount: 1,
        conditionNotes: "DEMO synthetic condition.",
      },
    }),
  );
  await asSeller((tx) =>
    tx.listingMedia.create({
      data: {
        listingId: id,
        mediaAssetId: asset.id,
        position: 0,
        alt: "DEMO synthetic photo",
      },
    }),
  );
  const { version } = await db.listing.findUniqueOrThrow({ where: { id } });
  await asSeller((tx) =>
    tx.listing.update({
      where: { id },
      data: { status: "PENDING_REVIEW", version: version + 1 },
    }),
  );
  await db.$transaction(async (tx) => {
    const requestId = randomUUID();
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${moderator.id},true),set_config('evone.request_id',${requestId},true)`;
    await tx.listingReview.create({
      data: {
        listingId: id,
        listingVersion: version + 1,
        reviewerId: moderator.id,
        decision,
        reason: decision === "REJECT" ? "DEMO: photo is unclear." : null,
        snapshot: {},
        requestId,
      },
    });
  });
  return id;
}

it.each([
  ["APPROVE", "was approved", "Subject: Your EVONE listing was approved"],
  ["REJECT", "DEMO: photo is unclear.", "needs changes"],
] as const)(
  "mails the seller once after %s",
  async (decision, body, subject) => {
    const id = await reviewed(decision);
    const before = toSeller().length;
    await sweepNotices(db, send);
    await sweepNotices(db, send);
    const sent = toSeller().slice(before);
    expect(sent).toHaveLength(1);
    // Undo quoted-printable line wrapping.
    const text = sent[0]!.text.replaceAll("=\r\n", "");
    expect(text).toContain(subject);
    expect(text).toContain(body);
    expect(text).toContain(id.slice(0, 8));
  },
);

it("tells the seller that staff took a live listing down", async () => {
  const listingId = await reviewed("APPROVE");
  const { reviewerId } = await db.listingReview.findFirstOrThrow({
    where: { listingId },
  });
  const { version } = await db.listing.findUniqueOrThrow({
    where: { id: listingId },
  });
  const takedown = await db.$transaction(async (tx) => {
    const requestId = randomUUID();
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${reviewerId},true),set_config('evone.request_id',${requestId},true)`;
    return tx.listingReview.create({
      data: {
        listingId,
        listingVersion: version,
        reviewerId,
        decision: "TAKE_DOWN",
        reason: "DEMO: reported as a scam.",
        snapshot: {},
        requestId,
      },
    });
  });
  const fake = vi.fn<SendNotice>(() => Promise.resolve());
  await sweepNotices(db, fake);
  const notice = fake.mock.calls
    .map(([sent]) => sent)
    .find(({ id }) => id === `listing_review-${takedown.id}`);
  expect(notice).toMatchObject({
    to: seller.email,
    subject: "Your EVONE listing was taken down",
  });
  expect(notice!.text).toContain(listingId);
  expect(notice!.text).toContain("DEMO: reported as a scam.");
  expect(notice!.text).not.toContain("not approved");
});

it("sends no backlog older than a day", async () => {
  await db.enquiry.deleteMany({ where: { sellerUserId: seller.id } });
  const { id } = await enquiry(new Date(Date.now() - 25 * 3_600_000));
  await sweepNotices(db, send);
  expect(await ledger(id)).toBeNull();
});

it("is off by default, refuses unsafe settings and real addresses", async () => {
  expect(loadNoticeConfig({})).toBeNull();
  expect(() =>
    loadNoticeConfig({ EMAIL_NOTICES_ENABLED: "true" }),
  ).toThrowError(/NOTICE_SMTP_HOST/);
  await expect(
    send({ to: "person@example.com", subject: "s", text: "t", id: "i" }),
  ).rejects.toThrowError("Email delivery is unavailable");
});

it.each([
  ["a former member of staff", { active: false }, {}],
  ["staff of a suspended dealer", {}, { status: "SUSPENDED" as const }],
])("sends no dealer lead notice to %s", async (_, member, org) => {
  const dealer = await db.dealerOrg.create({
    data: {
      legalName: "DEMO Notice Motors",
      displayName: "DEMO Notice Motors",
      city: "DEMO City",
      contactPhone: "9000000000",
      isDemo: true,
      status: "APPROVED",
      verifiedScope: "DEMO trading name",
      verifiedAt: new Date("2026-01-10"),
      verifiedUntil: new Date("2099-01-01"),
      members: { create: { userId: seller.id, role: "OWNER" } },
    },
  });
  const listingId = randomUUID();
  await asSeller((tx) =>
    tx.listing.create({
      data: {
        id: listingId,
        sellerUserId: seller.id,
        dealerId: dealer.id,
        slug: `demo-notice-${listingId}`,
      },
    }),
  );
  const { id } = await db.enquiry.create({
    data: {
      listingId,
      buyerUserId: buyer.id,
      sellerUserId: seller.id,
      message: "DEMO: dealer lead.",
      contactEmail: buyer.email,
      consentVersion: "v2",
      consentedAt: new Date(),
    },
  });
  await db.dealerMember.update({
    where: {
      dealerId_userId: { dealerId: dealer.id, userId: seller.id },
    },
    data: member,
  });
  await db.dealerOrg.update({ where: { id: dealer.id }, data: org });
  // A private lead in the same sweep proves the sweep reached these rows.
  const control = await enquiry();
  await sweepNotices(db, send);
  expect((await ledger(control.id))?.sentAt).toBeTruthy();
  expect(await ledger(id)).toMatchObject({ attempts: 1, sentAt: null });
});
