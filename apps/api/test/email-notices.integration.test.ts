import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { SMTPServer } from "smtp-server";
import { afterAll, beforeAll, expect, it } from "vitest";
import { loadNoticeConfig } from "../src/notices/config.js";
import { smtpNoticeSender, type SendNotice } from "../src/notices/sender.js";
import { sweepNotices } from "../src/notices/sweep.js";
import { sessionIssuer } from "./session-fixture.js";
import { databaseUrl, db, run } from "./support.js";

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
  await db.authSpikeUser.create({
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

async function enquiry(createdAt = new Date()) {
  const listingId = randomUUID();
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${seller.id},true),set_config('evone.request_id',${randomUUID()},true)`;
    await tx.listing.create({
      data: {
        id: listingId,
        sellerUserId: seller.id,
        slug: `demo-notice-${listingId}`,
      },
    });
  });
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
  send = smtpNoticeSender(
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
