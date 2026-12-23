import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  ModerationListingListResponse,
  ModerationListingResponse,
} from "@evone/contracts";
import { createApp, API_PREFIX } from "../src/create-app.js";
import { loadConfig } from "../src/config/env.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { db, databaseUrl, run } from "./support.js";

let app: INestApplication, base: string, variantId: string;
const users: Record<string, string> = {};
const subject = (actor: string) => `review_${run}_${actor}`;
const request = (actor: string, path: string, body?: unknown) =>
  fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...sessionHeaders(subject(actor)),
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

async function asOwner<T>(
  owner: string,
  work: (
    tx: Parameters<Parameters<typeof db.$transaction>[0]>[0],
  ) => Promise<T>,
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${users[owner]!},true),set_config('evone.request_id',${randomUUID()},true)`;
    return work(tx);
  });
}

async function pending(owner = "owner", dealerId?: string) {
  const id = randomUUID();
  const asset = await db.mediaAsset.create({
    data: {
      ownerId: users[owner]!,
      contentType: "image/webp",
      sizeBytes: 12,
      status: "READY",
      objectKey: `ready/synthetic-${randomUUID()}.webp`,
      expiresAt: new Date(Date.now() + 300000),
    },
  });
  await asOwner(owner, (tx) =>
    tx.listing.create({
      data: {
        id,
        sellerUserId: users[owner]!,
        slug: `demo-${id}`,
        ...(dealerId ? { dealerId } : {}),
      },
    }),
  );
  await asOwner(owner, (tx) =>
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
  await asOwner(owner, (tx) =>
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
  const row = await asOwner(owner, (tx) =>
    tx.listing.update({
      where: { id },
      data: { status: "PENDING_REVIEW", version: version + 1 },
    }),
  );
  return { id, version: row.version };
}

beforeAll(async () => {
  const actors = [
    ["owner", "USER"],
    ["moderator", "MODERATOR"],
    ["admin", "ADMIN"],
    ["editor", "EDITOR"],
    ["revoked", "MODERATOR"],
  ] as const;
  await seedSessions(db, ...actors.map(([name]) => subject(name)));
  app = await createApp({
    db,
    config: loadConfig({
      ...sessionEnv,
      DATABASE_URL: databaseUrl,
      REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    }),
  });
  await app.listen(0, "127.0.0.1");
  base = `${await app.getUrl()}/${API_PREFIX}/admin/listings`;
  for (const [name, role] of actors) {
    users[name] = (
      await db.user.create({
        data: {
          authIssuer: sessionIssuer,
          authProviderId: subject(name),
          status: "ACTIVE",
          roles: {
            create: { role, scopeType: "GLOBAL", active: name !== "revoked" },
          },
        },
      })
    ).id;
  }
  const brand = await db.brand.create({
    data: {
      name: "DEMO Review Brand",
      slug: `demo-review-${randomUUID()}`,
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  const model = await db.evModel.create({
    data: {
      brandId: brand.id,
      name: "DEMO Review Model",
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
        name: "DEMO Review Variant",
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
});

it("refuses anonymous, seller, editor and revoked-moderator access", async () => {
  const { id, version } = await pending();
  expect((await fetch(base)).status).toBe(401);
  for (const actor of ["owner", "editor", "revoked"]) {
    expect((await request(actor, "")).status).toBe(403);
    expect((await request(actor, `/${id}`)).status).toBe(403);
    expect((await request(actor, `/${id}/approve`, { version })).status).toBe(
      403,
    );
  }
  expect(await db.listingReview.count({ where: { listingId: id } })).toBe(0);
  expect(
    await db.auditEvent.count({
      where: { resourceId: id, outcome: "DENIED" },
    }),
  ).toBeGreaterThanOrEqual(6);
});

it("shows a moderator the submitted listing with its history", async () => {
  const { id, version } = await pending();
  const response = await request("moderator", `/${id}`);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const { data } = ModerationListingResponse.parse(await response.json());
  expect(data).toMatchObject({
    id,
    version,
    status: "PENDING_REVIEW",
    vehicle: "DEMO Review Brand DEMO Review Model · DEMO Review Variant",
    city: "DEMO City",
    askingPricePaise: "25000000",
    photos: ["DEMO synthetic photo"],
  });
  expect(data.history.map((h) => h.toStatus)).toEqual(["PENDING_REVIEW"]);
  expect(data.history.at(-1)).toMatchObject({
    version,
    toStatus: "PENDING_REVIEW",
    actorId: users.owner,
  });
  const list = await request("moderator", "");
  expect(list.status).toBe(200);
  ModerationListingListResponse.parse(await list.json());
});

it("keeps a reviewer's own listing out of their queue", async () => {
  await db.roleAssignment.create({
    data: { userId: users.admin!, role: "USER", scopeType: "GLOBAL" },
  });
  const { id, version } = await pending("admin");
  expect(await (await request("admin", "")).text()).not.toContain(id);
  expect((await request("admin", `/${id}`)).status).toBe(404);
  expect((await request("admin", `/${id}/approve`, { version })).status).toBe(
    404,
  );
});

it("approves once, records the reviewer and leaves immutable evidence", async () => {
  const { id, version } = await pending();
  const response = await request("moderator", `/${id}/approve`, { version });
  expect(response.status).toBe(200);
  expect(
    ModerationListingResponse.parse(await response.json()).data,
  ).toMatchObject({ status: "PUBLISHED", version: version + 1 });
  const review = await db.listingReview.findFirstOrThrow({
    where: { listingId: id },
  });
  expect(review).toMatchObject({
    decision: "APPROVE",
    reviewerId: users.moderator,
    listingVersion: version,
  });
  await expect(
    db.listingReview.update({
      where: { id: review.id },
      data: { reason: "rewritten" },
    }),
  ).rejects.toThrow();
  expect(
    (await request("moderator", `/${id}/approve`, { version })).status,
  ).toBe(409);
});

it("requires a real reason to reject, then records it", async () => {
  const { id, version } = await pending();
  for (const reason of [undefined, "short", "          "])
    expect(
      (await request("moderator", `/${id}/reject`, { version, reason })).status,
    ).toBe(400);
  const response = await request("admin", `/${id}/reject`, {
    version,
    reason: "DEMO: odometer photo is unreadable.",
  });
  expect(response.status).toBe(200);
  const { data } = ModerationListingResponse.parse(await response.json());
  expect(data.status).toBe("REJECTED");
  expect(data.reviews).toEqual([
    expect.objectContaining({
      decision: "REJECT",
      reason: "DEMO: odometer photo is unreadable.",
      reviewerId: users.admin,
    }),
  ]);
});

it("lets only one of two racing decisions win", async () => {
  const { id, version } = await pending();
  const statuses = await Promise.all([
    request("moderator", `/${id}/approve`, { version }),
    request("admin", `/${id}/reject`, {
      version,
      reason: "DEMO: conflicting decision.",
    }),
  ]).then((all) => all.map((r) => r.status).sort());
  expect(statuses).toEqual([200, 409]);
  expect(await db.listingReview.count({ where: { listingId: id } })).toBe(1);
});

it("does not expose private drafts to moderators", async () => {
  const id = randomUUID();
  await asOwner("owner", (tx) =>
    tx.listing.create({
      data: { id, sellerUserId: users.owner!, slug: `demo-${id}` },
    }),
  );
  expect((await request("moderator", `/${id}`)).status).toBe(404);
});

it("explains why a listing from a suspended seller cannot be approved", async () => {
  const { id, version } = await pending();
  await db.user.update({
    where: { id: users.owner },
    data: { status: "SUSPENDED" },
  });
  const response = await request("moderator", `/${id}/approve`, { version });
  expect(response.status).toBe(409);
  expect(await response.text()).toContain("Reject it instead");
  expect(await db.listingReview.count({ where: { listingId: id } })).toBe(0);
  await db.user.update({
    where: { id: users.owner },
    data: { status: "ACTIVE" },
  });
});

// The queue is paged and shared: start just before the listing looked for.
const queueFrom = async (actor: string, id: string) => {
  const hex = (BigInt(`0x${id.replaceAll("-", "")}`) - 1n)
    .toString(16)
    .padStart(32, "0");
  const cursor = hex.replace(/(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
  const res = await request(actor, `?cursor=${cursor}`);
  return ModerationListingListResponse.parse(await res.json()).data.items.map(
    (item) => item.id,
  );
};

it.each(["APPROVED", "SUSPENDED"] as const)(
  "keeps a moderator out of their own %s dealer's listings",
  async (status) => {
    const dealer = await db.dealerOrg.create({
      data: {
        legalName: "DEMO Review Motors",
        displayName: "DEMO Review Motors",
        city: "DEMO City",
        contactPhone: "9000000000",
        isDemo: true,
        status: "APPROVED",
        verifiedScope: "DEMO trading name",
        verifiedAt: new Date("2026-01-10"),
        verifiedUntil: new Date("2099-01-01"),
        members: {
          create: [
            { userId: users.owner!, role: "OWNER" },
            { userId: users.moderator!, role: "STAFF" },
          ],
        },
      },
    });
    const { id, version } = await pending("owner", dealer.id);
    await db.dealerOrg.update({ where: { id: dealer.id }, data: { status } });
    expect(await queueFrom("moderator", id)).not.toContain(id);
    expect((await request("moderator", `/${id}`)).status).toBe(404);
    expect(
      (await request("moderator", `/${id}/approve`, { version })).status,
    ).toBe(404);
    expect(await db.listingReview.count({ where: { listingId: id } })).toBe(0);
    // Unaffected: private listings, and reviewers outside the dealer.
    const other = await pending();
    expect(await queueFrom("moderator", other.id)).toContain(other.id);
    expect(await queueFrom("admin", id)).toContain(id);
  },
);
