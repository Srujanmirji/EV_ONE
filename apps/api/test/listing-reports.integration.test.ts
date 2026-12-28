import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  AdminListingReportListResponse,
  AdminListingReportResponse,
  ListingReportResponse,
} from "@evone/contracts";
import { redisRateLimitStore } from "../src/common/rate-limit.js";
import { loadConfig } from "../src/config/env.js";
import { API_PREFIX, createApp } from "../src/create-app.js";
import { createFoundationQueue } from "../src/queue/foundation.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { databaseUrl, db, run } from "./support.js";

const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
const apps: INestApplication[] = [];
let queue: Queue | undefined;
const subject = (name: string) => `lreport_${run}_${name}`;
const actors = {
  buyer: "USER",
  second: "USER",
  limited: "USER",
  seller: "USER",
  moderator: "MODERATOR",
  admin: "ADMIN",
  // Staff who also have a stake in a listing.
  selling: "ADMIN",
  member: "MODERATOR",
  stranger: null,
} as const;
type Actor = keyof typeof actors;
const users = {} as Record<Actor, string>;
type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

async function start(env: Record<string, string> = {}, limit = false) {
  const app = await createApp({
    db,
    ...(limit
      ? {
          rateLimit: {
            store: redisRateLimitStore(queue!, `evone:test:${randomUUID()}:`),
          },
        }
      : {}),
    config: loadConfig({
      ...sessionEnv,
      ...env,
      DATABASE_URL: databaseUrl,
      REDIS_URL: redisUrl,
    }),
  });
  apps.push(app);
  await app.listen(0, "127.0.0.1");
  const base = `${await app.getUrl()}/${API_PREFIX}`;
  return (path: string, who?: Actor, body?: unknown) =>
    fetch(`${base}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(who ? sessionHeaders(subject(who)) : {}),
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
}

let call: Awaited<ReturnType<typeof start>>;
let variantId: string;
const queuePath = "/admin/listing-reports";
const reportPath = (id: string) => `/listings/${id}/reports`;
const wrong = { category: "WRONG_DETAILS" };
const resolve = { status: "RESOLVED" };

const as = <T>(actor: Actor, work: (tx: Tx, requestId: string) => Promise<T>) =>
  db.$transaction(async (tx) => {
    const requestId = randomUUID();
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${users[actor]},true),set_config('evone.request_id',${requestId},true)`;
    return work(tx, requestId);
  });

async function listing(
  seller: Actor = "seller",
  { publish = true, dealerId = null as string | null } = {},
) {
  const id = randomUUID();
  const asset = await db.mediaAsset.create({
    data: {
      ownerId: users[seller],
      contentType: "image/webp",
      sizeBytes: 12,
      status: "READY",
      objectKey: `ready/synthetic-${randomUUID()}.webp`,
      expiresAt: new Date(Date.now() + 300000),
    },
  });
  await as(seller, (tx) =>
    tx.listing.create({
      data: {
        id,
        dealerId,
        sellerUserId: users[seller],
        slug: `demo-report-${id}`,
      },
    }),
  );
  await as(seller, (tx) =>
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
  await as(seller, (tx) =>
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
  await as(seller, (tx) =>
    tx.listing.update({
      where: { id },
      data: { status: "PENDING_REVIEW", version: version + 1 },
    }),
  );
  if (publish)
    await as("moderator", (tx, requestId) =>
      tx.listingReview.create({
        data: {
          listingId: id,
          listingVersion: version + 1,
          reviewerId: users.moderator,
          decision: "APPROVE",
          snapshot: {},
          requestId,
        },
      }),
    );
  return id;
}

async function dealer() {
  const { id } = await db.dealerOrg.create({
    data: {
      displayName: "DEMO Fictional Motors",
      city: "DEMO City",
      status: "APPROVED",
      verifiedScope: "DEMO trading name and premises",
      verifiedAt: new Date("2026-01-10"),
      verifiedUntil: new Date(Date.now() + 86_400_000),
      members: {
        create: [{ userId: users.seller }, { userId: users.member }],
      },
    },
  });
  return id;
}

const openReports = async (who: Actor, status = "OPEN") => {
  const response = await call(`${queuePath}?status=${status}`, who);
  expect(response.status).toBe(200);
  return AdminListingReportListResponse.parse(await response.json()).data.items;
};
const send = async (listingId: string, who: Actor = "buyer") => {
  const response = await call(reportPath(listingId), who, wrong);
  expect(response.status).toBe(200);
  return ListingReportResponse.parse(await response.json()).data;
};
const audits = (
  action: "LISTING_REPORT_READ" | "LISTING_REPORT_DECIDE",
  who: Actor,
  outcome: "ALLOWED" | "DENIED",
) =>
  db.auditEvent.count({
    where: { action, outcome, actorUserId: users[who] },
  });

beforeAll(async () => {
  const names = Object.keys(actors) as Actor[];
  await seedSessions(db, ...names.map(subject));
  for (const name of names) {
    const role = actors[name];
    users[name] = (
      await db.user.create({
        data: {
          authIssuer: sessionIssuer,
          authProviderId: subject(name),
          status: "ACTIVE",
          ...(role ? { roles: { create: { role, scopeType: "GLOBAL" } } } : {}),
        },
      })
    ).id;
  }
  const brand = await db.brand.create({
    data: {
      name: "DEMO Report Brand",
      slug: `demo-report-${randomUUID()}`,
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  const model = await db.evModel.create({
    data: {
      brandId: brand.id,
      name: "DEMO Report Model",
      slug: "demo-report-model",
      vehicleType: "SCOOTER",
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  variantId = (
    await db.evVariant.create({
      data: {
        modelId: model.id,
        name: "DEMO Report Variant",
        slug: "demo-report-variant",
        isDemo: true,
        status: "PUBLISHED",
      },
    })
  ).id;
  call = await start();
});

afterAll(async () => {
  for (const app of apps) await app.close();
  await queue?.close();
  await db.listingReport.deleteMany({
    where: { reporter: { authProviderId: { startsWith: `lreport_${run}` } } },
  });
  await db.$disconnect();
});

it("is off with listing review, for reporting and for the queue", async () => {
  const off = await start({ LISTING_REVIEW_ENABLED: "false" });
  const id = await listing();
  expect((await off(reportPath(id), "buyer", wrong)).status).toBe(404);
  expect((await off(queuePath, "admin")).status).toBe(404);
});

it("needs sign-in, a grant and a valid body", async () => {
  const id = await listing();
  expect((await call(reportPath(id), undefined, wrong)).status).toBe(401);
  expect((await call(reportPath(id), "stranger", wrong)).status).toBe(403);
  for (const body of [
    {},
    { category: "OTHER" },
    { ...wrong, note: "x".repeat(501) },
    { ...wrong, reporterId: users.second },
  ])
    expect((await call(reportPath(id), "buyer", body)).status).toBe(400);
  expect((await call(reportPath("not-an-id"), "buyer", wrong)).status).toBe(
    400,
  );
});

it("takes reports only on listings the public can see", async () => {
  const pending = await listing("seller", { publish: false });
  const dealerId = await dealer();
  const hidden = await listing("seller", { dealerId });
  await db.dealerOrg.update({
    where: { id: dealerId },
    data: { status: "SUSPENDED" },
  });
  for (const id of [randomUUID(), pending, hidden])
    expect((await call(reportPath(id), "buyer", wrong)).status).toBe(404);
});

it("stores one open report per person and listing, and hides nothing", async () => {
  const id = await listing();
  const report = await send(id);
  expect(report).toMatchObject({ listingId: id, status: "OPEN" });
  expect((await call(reportPath(id), "buyer", wrong)).status).toBe(409);
  await send(id, "second");
  expect((await call(`/used-evs/demo-report-${id}`)).status).toBe(200);
});

it("lets only admins and moderators read and decide, and audits both", async () => {
  const id = await listing();
  const { id: reportId } = await send(id);
  const path = `${queuePath}/${reportId}/status`;

  expect((await call(queuePath)).status).toBe(401);
  for (const who of ["buyer", "seller"] as const) {
    expect((await call(queuePath, who)).status).toBe(403);
    expect((await call(path, who, resolve)).status).toBe(403);
  }
  expect(await audits("LISTING_REPORT_READ", "seller", "DENIED")).toBe(1);
  expect(await audits("LISTING_REPORT_DECIDE", "seller", "DENIED")).toBe(1);

  const response = await call(queuePath, "moderator");
  expect(response.headers.get("cache-control")).toBe("no-store");
  const text = await response.text();
  // Nothing about the reporter leaves the database.
  expect(text).not.toContain(users.buyer);
  expect(text).not.toContain(subject("buyer"));
  expect(
    AdminListingReportListResponse.parse(JSON.parse(text)).data.items.find(
      (r) => r.id === reportId,
    ),
  ).toMatchObject({
    listingId: id,
    listingSlug: `demo-report-${id}`,
    listingTitle: "DEMO Report Brand DEMO Report Model · DEMO Report Variant",
    note: null,
    triagedAt: null,
  });
  expect(await audits("LISTING_REPORT_READ", "moderator", "ALLOWED")).toBe(1);

  expect((await call(path, "admin", { status: "OPEN" })).status).toBe(400);
  const decided = await call(path, "admin", resolve);
  expect(decided.status).toBe(200);
  expect(
    AdminListingReportResponse.parse(await decided.json()).data,
  ).toMatchObject({
    status: "RESOLVED",
    triagedAt: expect.any(String) as string,
  });
  expect((await call(path, "admin", { status: "DISMISSED" })).status).toBe(409);
  expect(
    (await call(`${queuePath}/${randomUUID()}/status`, "admin", resolve))
      .status,
  ).toBe(404);
  expect(
    await db.auditEvent.count({
      where: {
        action: "LISTING_REPORT_DECIDE",
        resourceId: reportId,
        actorUserId: users.admin,
        outcome: "ALLOWED",
      },
    }),
  ).toBe(1);
  expect(await audits("LISTING_REPORT_DECIDE", "admin", "DENIED")).toBe(2);
  expect((await openReports("admin", "RESOLVED")).map((r) => r.id)).toContain(
    reportId,
  );
  expect((await openReports("admin")).map((r) => r.id)).not.toContain(reportId);
  // A closed report no longer blocks a new one.
  await send(id);
});

it("keeps staff away from reports on their own or their dealer's listings", async () => {
  const cases = [
    ["selling", await listing("selling")],
    ["member", await listing("seller", { dealerId: await dealer() })],
  ] as const;
  for (const [who, listingId] of cases) {
    const { id } = await send(listingId);
    expect((await openReports(who)).map((r) => r.id)).not.toContain(id);
    expect((await call(`${queuePath}/${id}/status`, who, resolve)).status).toBe(
      404,
    );
    expect(
      await db.listingReport.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ status: "OPEN", triagedById: null });
    expect((await openReports("moderator")).map((r) => r.id)).toContain(id);
  }
});

it("skips no report when the cursor one is closed between pages", async () => {
  const listingId = await listing();
  const reporters = await db.user.createManyAndReturn({
    data: Array.from({ length: 22 }, () => ({
      authIssuer: sessionIssuer,
      authProviderId: subject(`page_${randomUUID()}`),
      status: "ACTIVE" as const,
    })),
    select: { id: true },
  });
  const rows = reporters.map(({ id }, index) => ({
    id: randomUUID(),
    listingId,
    reporterId: id,
    category: "WRONG_DETAILS" as const,
    // Older than any other, so these lead the oldest-first queue.
    createdAt: new Date(Date.UTC(2000, 0, 1, 0, 0, index)),
  }));
  await db.listingReport.createMany({ data: rows });
  const page = async (cursor = "") => {
    const response = await call(`${queuePath}?status=OPEN${cursor}`, "admin");
    expect(response.status).toBe(200);
    return AdminListingReportListResponse.parse(await response.json()).data;
  };
  const first = await page();
  expect(first.items).toHaveLength(20);
  // Closed by someone else while page one is on screen.
  const closed = `${queuePath}/${first.nextCursor}/status`;
  expect((await call(closed, "moderator", resolve)).status).toBe(200);
  const second = await page(`&cursor=${first.nextCursor}`);
  const seen = [...first.items, ...second.items].map((item) => item.id);
  expect(rows.filter((row) => !seen.includes(row.id))).toEqual([]);
});

// Needs a real Redis; CI sets REDIS_URL.
it.skipIf(!process.env.REDIS_URL)(
  "limits how many one person sends",
  async () => {
    queue = createFoundationQueue(redisUrl);
    const limited = await start({}, true);
    await expect
      .poll(() => queue!.getBackend().connection.status)
      .toBe("ready");
    const id = await listing();
    const statuses = [];
    for (let i = 0; i < 6; i++)
      statuses.push((await limited(reportPath(id), "limited", wrong)).status);
    expect(statuses).toEqual([200, 409, 409, 409, 409, 429]);
  },
);
