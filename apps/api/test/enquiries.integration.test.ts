import { randomUUID } from "node:crypto";
import { chmod, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, expect, it } from "vitest";
import { BuyerEnquiryListResponse, EnquiryResponse } from "@evone/contracts";
import { createApp, API_PREFIX } from "../src/create-app.js";
import { loadConfig } from "../src/config/env.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { db, databaseUrl, run } from "./support.js";

let app: INestApplication, base: string, variantId: string, inbox: string;
const users: Record<string, string> = {};
const actors = [
  ["seller", "USER"],
  ["buyer", "USER"],
  ["flooder", "USER"],
  ["racer", "USER"],
  ["editor", "EDITOR"],
] as const;
const subject = (actor: string) => `enquiry_${run}_${actor}`;
const body = {
  message: "DEMO: is this scooter still available this week?",
  phone: "9000000000",
  consent: true,
};
const send = (actor: string, listingId: string, payload: unknown = body) =>
  fetch(`${base}/listings/${listingId}/enquiries`, {
    method: "POST",
    headers: {
      ...sessionHeaders(subject(actor)),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
const mine = (actor: string) =>
  fetch(`${base}/me/enquiries`, { headers: sessionHeaders(subject(actor)) });

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
const as = <T>(
  actor: string,
  work: (tx: Tx, requestId: string) => Promise<T>,
) =>
  db.$transaction(async (tx) => {
    const requestId = randomUUID();
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${users[actor]!},true),set_config('evone.request_id',${requestId},true)`;
    return work(tx, requestId);
  });

async function listing(publish = true) {
  const id = randomUUID();
  const asset = await db.mediaAsset.create({
    data: {
      ownerId: users.seller!,
      contentType: "image/webp",
      sizeBytes: 12,
      status: "READY",
      objectKey: `ready/synthetic-${randomUUID()}.webp`,
      expiresAt: new Date(Date.now() + 300000),
    },
  });
  await as("seller", (tx) =>
    tx.listing.create({
      data: { id, sellerUserId: users.seller!, slug: `demo-enquiry-${id}` },
    }),
  );
  if (!publish) return id;
  await as("seller", (tx) =>
    tx.listing.update({
      where: { id },
      data: {
        version: 2,
        variantId,
        year: 2024,
        odometerKm: 123,
        city: "DEMO City",
        askingPricePaise: 25000000n,
        ownershipCount: 1,
        conditionNotes: "DEMO synthetic condition.",
      },
    }),
  );
  await as("seller", (tx) =>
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
  await as("seller", (tx) =>
    tx.listing.update({
      where: { id },
      data: { status: "PENDING_REVIEW", version: version + 1 },
    }),
  );
  await as("moderator", (tx, requestId) =>
    tx.listingReview.create({
      data: {
        listingId: id,
        listingVersion: version + 1,
        reviewerId: users.moderator!,
        decision: "APPROVE",
        snapshot: {},
        requestId,
      },
    }),
  );
  return id;
}

beforeAll(async () => {
  inbox = await mkdtemp(join(tmpdir(), "evone-enquiry-inbox-"));
  await chmod(inbox, 0o700);
  await seedSessions(db, ...actors.map(([name]) => subject(name)));
  app = await createApp({
    db,
    config: loadConfig({
      ...sessionEnv,
      LOCAL_EMAIL_AUTH_INBOX: inbox,
      DATABASE_URL: databaseUrl,
      REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    }),
  });
  await app.listen(0, "127.0.0.1");
  base = `${await app.getUrl()}/${API_PREFIX}`;
  for (const [name, role] of [...actors, ["moderator", "MODERATOR"]] as const) {
    users[name] = (
      await db.user.create({
        data: {
          authIssuer: sessionIssuer,
          authProviderId: subject(name),
          status: "ACTIVE",
          roles: { create: { role, scopeType: "GLOBAL" } },
        },
      })
    ).id;
  }
  const brand = await db.brand.create({
    data: {
      name: "ZZZ DEMO Enquiry Brand",
      slug: `demo-enquiry-${randomUUID()}`,
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  const model = await db.evModel.create({
    data: {
      brandId: brand.id,
      name: "ZZZ DEMO Enquiry Model",
      slug: "demo-model",
      vehicleType: "SCOOTER",
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  variantId = (
    await db.evVariant.create({
      data: {
        modelId: model.id,
        name: "DEMO Enquiry Variant",
        slug: "demo-variant",
        isDemo: true,
        status: "PUBLISHED",
      },
    })
  ).id;
});
afterAll(async () => {
  await app?.close();
  await db.$disconnect();
  if (inbox) await rm(inbox, { recursive: true, force: true });
});

it("stores a consented enquiry and notifies the seller without buyer details", async () => {
  const id = await listing();
  const res = await send("buyer", id);
  expect(res.status).toBe(200);
  const { data } = EnquiryResponse.parse(await res.json());
  expect(data).toMatchObject({ listingId: id, status: "NOTIFIED" });
  expect(
    await db.enquiry.findUniqueOrThrow({ where: { id: data.id } }),
  ).toMatchObject({
    buyerUserId: users.buyer,
    sellerUserId: users.seller,
    contactPhone: body.phone,
    consentVersion: "v1",
    status: "NOTIFIED",
  });
  const notice = await readFile(join(inbox, `enquiry-${data.id}.txt`), "utf8");
  expect(notice).toContain(id);
  expect(notice).not.toContain(body.phone);
  expect(notice).not.toContain(body.message);
});

it.each([
  ["no consent", { ...body, consent: false }],
  ["missing consent", { message: body.message, phone: body.phone }],
  ["bad phone", { ...body, phone: "12345" }],
  ["short message", { ...body, message: "hi" }],
  ["NUL in message", { ...body, message: "DEMO message \u0000 here" }],
  ["client-chosen seller", { ...body, sellerUserId: randomUUID() }],
])("rejects %s and stores nothing", async (_name, payload) => {
  const id = await listing();
  expect((await send("buyer", id, payload)).status).toBe(400);
  expect(await db.enquiry.count({ where: { listingId: id } })).toBe(0);
});

it("requires a session, the right origin and a buyer role", async () => {
  const id = await listing();
  const url = `${base}/listings/${id}/enquiries`;
  const json = { "Content-Type": "application/json" };
  const init = { method: "POST", body: JSON.stringify(body) };
  expect((await fetch(url, { ...init, headers: json })).status).toBe(401);
  expect(
    (
      await fetch(url, {
        ...init,
        headers: {
          ...json,
          ...sessionHeaders(subject("buyer")),
          Origin: "https://evil.example",
        },
      })
    ).status,
  ).toBe(403);
  expect((await send("editor", id)).status).toBe(403);
  expect(await db.enquiry.count({ where: { listingId: id } })).toBe(0);
});

it("hides listings that are not published", async () => {
  expect((await send("buyer", await listing(false))).status).toBe(404);
  expect((await send("buyer", randomUUID())).status).toBe(404);
});

it("refuses an enquiry on your own listing and a repeat on the same listing", async () => {
  const id = await listing();
  expect((await send("seller", id)).status).toBe(409);
  expect((await send("buyer", id)).status).toBe(200);
  expect((await send("buyer", id)).status).toBe(409);
  expect(await db.enquiry.count({ where: { listingId: id } })).toBe(1);
});

it("lets exactly one of many simultaneous duplicates through", async () => {
  const id = await listing();
  const statuses = (
    await Promise.all(Array.from({ length: 8 }, () => send("racer", id)))
  ).map((res) => res.status);
  expect(statuses.filter((status) => status === 200)).toHaveLength(1);
  expect(await db.enquiry.count({ where: { listingId: id } })).toBe(1);
});

it("caps a flood across listings at 10 per day, also under concurrency", async () => {
  const ids = [];
  for (let i = 0; i < 16; i++) ids.push(await listing());
  const statuses = (
    await Promise.all(ids.map((id) => send("flooder", id)))
  ).map((res) => res.status);
  expect(statuses.filter((status) => status === 200)).toHaveLength(10);
  expect(statuses.filter((status) => status === 429)).toHaveLength(6);
  expect(
    await db.enquiry.count({ where: { buyerUserId: users.flooder } }),
  ).toBe(10);
  expect((await readdir(inbox)).length).toBeGreaterThanOrEqual(10);
}, 60_000);

it("retries a failed seller notice when the buyer tries again", async () => {
  const id = await listing();
  await chmod(inbox, 0o755);
  const first = await send("racer", id);
  expect(first.status).toBe(200);
  const { data } = EnquiryResponse.parse(await first.json());
  expect(data.status).toBe("NEW");
  await chmod(inbox, 0o700);
  expect((await send("racer", id)).status).toBe(409);
  expect(
    await db.enquiry.findUniqueOrThrow({ where: { id: data.id } }),
  ).toMatchObject({ status: "NOTIFIED" });
  expect(await readdir(inbox)).toContain(`enquiry-${data.id}.txt`);
});

it.each(["SPAM", "BLOCKED"] as const)(
  "refuses a new enquiry after one was marked %s",
  async (status) => {
    const id = await listing();
    await db.enquiry.create({
      data: {
        listingId: id,
        buyerUserId: users.racer!,
        sellerUserId: users.seller!,
        message: body.message,
        contactPhone: body.phone,
        consentVersion: "v1",
        consentedAt: new Date(),
        status,
      },
    });
    expect((await send("racer", id)).status).toBe(409);
    expect(await db.enquiry.count({ where: { listingId: id } })).toBe(1);
    // BLOCKED is per seller: clear it so later tests can use this pair.
    await db.enquiry.deleteMany({ where: { listingId: id } });
  },
);

it("shows a buyer only their own enquiries and statuses, without phone numbers", async () => {
  const res = await mine("buyer");
  expect(res.status).toBe(200);
  const text = await res.text();
  const { data } = BuyerEnquiryListResponse.parse(JSON.parse(text));
  expect(data).toHaveLength(2);
  expect(text).not.toContain(body.phone);
  const rows = await db.enquiry.findMany({
    where: { id: { in: data.map(({ id }) => id) } },
  });
  expect(rows.every(({ buyerUserId }) => buyerUserId === users.buyer)).toBe(
    true,
  );
  expect((await mine("editor")).status).toBe(403);
});
