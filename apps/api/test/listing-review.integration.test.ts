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
import { partnerPublicKey, signedReport } from "./verification-fixture.js";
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

/** A listing with only its owner's draft values: never submitted. */
async function draft(
  owner = "owner",
  dealerId?: string,
  values: {
    variantId?: string;
    year?: number;
    odometerKm?: number;
    city?: string;
  } = {},
) {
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
        ...values,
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
  return id;
}

async function pending(
  owner = "owner",
  dealerId?: string,
  values?: Parameters<typeof draft>[2],
) {
  const id = await draft(owner, dealerId, values);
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
    ["admin2", "ADMIN"],
    ["sellerModerator", "MODERATOR"],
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
  await db.roleAssignment.create({
    data: { userId: users.sellerModerator!, role: "USER", scopeType: "GLOBAL" },
  });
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
  expect(await queueIds("admin")).not.toContain(id);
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

const page = async (actor: string, query = "") => {
  const res = await request(actor, query);
  expect(res.status).toBe(200);
  return ModerationListingListResponse.parse(await res.json()).data;
};
/** Every id in a queue, in the order the pages give them. */
const queueIds = async (
  actor: string,
  status: "PENDING_REVIEW" | "PUBLISHED" = "PENDING_REVIEW",
) => {
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const result: Awaited<ReturnType<typeof page>> = await page(
      actor,
      `?status=${status}${cursor ? `&cursor=${cursor}` : ""}`,
    );
    ids.push(...result.items.map((item) => item.id));
    cursor = result.nextCursor;
  } while (cursor);
  return ids;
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
    expect(await queueIds("moderator")).not.toContain(id);
    expect((await request("moderator", `/${id}`)).status).toBe(404);
    expect(
      (await request("moderator", `/${id}/approve`, { version })).status,
    ).toBe(404);
    expect(await db.listingReview.count({ where: { listingId: id } })).toBe(0);
    // Unaffected: private listings, and reviewers outside the dealer.
    const other = await pending();
    expect(await queueIds("moderator")).toContain(other.id);
    expect(await queueIds("admin")).toContain(id);
  },
);

const REASON = "DEMO: the vehicle was already sold elsewhere.";
const dealerWithModerator = (status: "APPROVED" | "SUSPENDED" = "APPROVED") =>
  db.dealerOrg.create({
    data: {
      legalName: "DEMO Takedown Motors",
      displayName: "DEMO Takedown Motors",
      city: "DEMO City",
      contactPhone: "9000000000",
      isDemo: true,
      status,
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
async function published(...args: Parameters<typeof pending>) {
  const { id, version } = await pending(...args);
  const res = await request("admin2", `/${id}/approve`, { version });
  expect(res.status).toBe(200);
  return { id, version: version + 1 };
}
const publicStatus = async (id: string) =>
  (await fetch(base.replace("/admin/listings", `/used-evs/demo-${id}`))).status;

/** An approved inspection badge, through the same two-person gates as the app. */
async function badge(listingId: string) {
  const partner = await asOwner("admin", (tx) =>
    tx.inspectionPartner.create({
      data: { name: `DEMO Labs ${run}`, publicKey: partnerPublicKey },
    }),
  );
  await asOwner("admin2", (tx) =>
    tx.inspectionPartner.update({
      where: { id: partner.id },
      data: { status: "ACTIVE" },
    }),
  );
  const listing = await db.listing.findUniqueOrThrow({
    where: { id: listingId },
  });
  const signed = signedReport(listing, partner.id);
  const report = JSON.parse(signed.reportPayload) as {
    method: string;
    inspectedOn: string;
    expiresAt: string;
  };
  const record = await asOwner("moderator", (tx) =>
    tx.listingVerification.create({
      data: {
        ...signed,
        listingId,
        variantId: listing.variantId!,
        year: listing.year!,
        type: "BATTERY_INSPECTED",
        issuer: "DEMO issuer",
        method: report.method,
        inspectedOn: new Date(report.inspectedOn),
        expiresAt: new Date(report.expiresAt),
        partnerId: partner.id,
      },
    }),
  );
  await asOwner("admin", (tx) =>
    tx.listingVerification.update({
      where: { id: record.id },
      data: { status: "APPROVED", approverId: users.admin! },
    }),
  );
  return () =>
    db.listingVerification.findUniqueOrThrow({ where: { id: record.id } });
}

it("takes a published listing down with a reason and keeps the evidence", async () => {
  const { id, version } = await published();
  const readBadge = await badge(id);
  expect((await readBadge()).status).toBe("APPROVED");
  expect(await publicStatus(id)).toBe(200);

  const response = await request("moderator", `/${id}/take-down`, {
    version,
    reason: REASON,
  });
  expect(response.status).toBe(200);
  const { data } = ModerationListingResponse.parse(await response.json());
  expect(data).toMatchObject({ status: "ARCHIVED", version: version + 1 });
  expect(data.reviews.at(-1)).toMatchObject({
    decision: "TAKE_DOWN",
    reason: REASON,
    reviewerId: users.moderator,
  });

  expect(await publicStatus(id)).toBe(404);
  expect((await readBadge()).status).toBe("REVOKED");
  expect(
    await db.listingReview.findFirst({
      where: { listingId: id, decision: "TAKE_DOWN" },
    }),
  ).toMatchObject({ listingVersion: version, reason: REASON });
  expect(
    await db.listingHistory.findFirst({
      where: { listingId: id, version: version + 1 },
    }),
  ).toMatchObject({ toStatus: "ARCHIVED", actorUserId: users.moderator });
  expect(
    await db.auditEvent.count({
      where: {
        resourceId: id,
        action: "LISTING_TAKE_DOWN",
        outcome: "ALLOWED",
        actorUserId: users.moderator,
      },
    }),
  ).toBe(1);
  expect(await db.listingMedia.count({ where: { listingId: id } })).toBe(1);
  expect(await queueIds("moderator", "PUBLISHED")).not.toContain(id);
});

it("closes a removed listing's enquiries, so the seller loses the buyer's contact", async () => {
  const { id, version } = await published();
  const { sellerUserId } = await db.listing.findUniqueOrThrow({
    where: { id },
  });
  const { id: enquiryId } = await db.enquiry.create({
    data: {
      listingId: id,
      buyerUserId: users.editor!,
      sellerUserId,
      message: "DEMO enquiry about this vehicle.",
      contactEmail: "demo-buyer@example.com",
      consentVersion: "demo",
      consentedAt: new Date(),
    },
  });

  const response = await request("moderator", `/${id}/take-down`, {
    version,
    reason: REASON,
  });
  expect(response.status).toBe(200);

  const inbox = await fetch(
    base.replace("/admin/listings", "/seller/enquiries"),
    { headers: sessionHeaders(subject("owner")) },
  );
  const { data } = (await inbox.json()) as { data: { id: string }[] };
  expect(data.find((row) => row.id === enquiryId)).toMatchObject({
    status: "CLOSED",
    email: null,
    phone: null,
  });
});

it("refuses every takedown it should, and audits the refusal", async () => {
  const denied = (id: string) =>
    db.auditEvent.count({
      where: {
        resourceId: id,
        action: "LISTING_TAKE_DOWN",
        outcome: "DENIED",
      },
    });
  const attempt = async (
    actor: string,
    listing: { id: string; version: number },
    status: number,
  ) => {
    const before = await denied(listing.id);
    const res = await request(actor, `/${listing.id}/take-down`, {
      version: listing.version,
      reason: REASON,
    });
    expect([actor, res.status]).toEqual([actor, status]);
    expect(await denied(listing.id)).toBe(before + 1);
  };

  const live = await published();
  await attempt("editor", live, 403);
  await attempt("owner", live, 403);
  await attempt("revoked", live, 403);
  await attempt("moderator", { id: live.id, version: live.version - 1 }, 409);
  await attempt("moderator", await pending(), 409);
  const own = await published("sellerModerator");
  await attempt("sellerModerator", own, 404);
  const dealer = await dealerWithModerator();
  const theirs = await published("owner", dealer.id);
  await attempt("moderator", theirs, 404);

  for (const reason of [undefined, "short", "          "])
    expect(
      (
        await request("moderator", `/${live.id}/take-down`, {
          version: live.version,
          reason,
        })
      ).status,
    ).toBe(400);
  for (const { id } of [live, own, theirs]) {
    expect(await publicStatus(id)).toBe(200);
    expect(
      await db.listingReview.count({
        where: { listingId: id, decision: "TAKE_DOWN" },
      }),
    ).toBe(0);
  }
  // The same exclusions apply to the published list.
  expect(await queueIds("sellerModerator", "PUBLISHED")).not.toContain(own.id);
  const visible = await queueIds("moderator", "PUBLISHED");
  expect(visible).toContain(own.id);
  expect(visible).not.toContain(theirs.id);
});

it("lists published listings only when asked for them", async () => {
  const live = await published();
  const waiting = await pending();
  const publishedIds = await queueIds("moderator", "PUBLISHED");
  expect(publishedIds).toContain(live.id);
  expect(publishedIds).not.toContain(waiting.id);
  const first = await page("moderator", "?status=PUBLISHED");
  expect(first.items[0]!.status).toBe("PUBLISHED");
  const pendingIds = (await page("moderator")).items;
  expect(pendingIds.every((item) => item.status === "PENDING_REVIEW")).toBe(
    true,
  );
  expect(pendingIds.map((item) => item.id)).not.toContain(live.id);
  for (const query of ["?status=REJECTED", "?status=DRAFT"])
    expect((await request("moderator", query)).status).toBe(400);
});

it("pages the queue oldest submission first without gaps or repeats", async () => {
  const submitted: { id: string; version: number }[] = [];
  for (let n = 0; n < 25; n++) submitted.push(await pending());
  const ids = await queueIds("moderator");
  const mine = new Set(submitted.map((item) => item.id));
  expect(ids.filter((id) => mine.has(id))).toEqual(
    submitted.map((item) => item.id),
  );
  expect(new Set(ids).size).toBe(ids.length);

  const first = await page("moderator");
  expect(first.items).toHaveLength(20);
  const cursor = first.nextCursor!;
  const second = await page("moderator", `?cursor=${cursor}`);
  expect(second.items[0]!.id).toBe(ids[20]);
  // Deciding the cursor item between pages starts again rather than skipping.
  const last = first.items.at(-1)!;
  expect(
    (
      await request("moderator", `/${last.id}/reject`, {
        version: last.version,
        reason: REASON,
      })
    ).status,
  ).toBe(200);
  expect(await page("moderator", `?cursor=${cursor}`)).toEqual(
    await page("moderator"),
  );
}, 120_000);

const detail = async (actor: string, id: string) =>
  ModerationListingResponse.parse(await (await request(actor, `/${id}`)).json())
    .data;

it("hints at likely duplicates and never at private drafts", async () => {
  const source = await db.evVariant.findUniqueOrThrow({
    where: { id: variantId },
  });
  const other = (
    await db.evVariant.create({
      data: {
        modelId: source.modelId,
        name: "DEMO Duplicate Variant",
        slug: `demo-duplicate-${run}`,
        isDemo: true,
        status: "PUBLISHED",
      },
    })
  ).id;
  const car = (odometerKm: number, city: string, year = 2023) => ({
    variantId: other,
    year,
    odometerKm,
    city,
  });
  const target = await pending("owner", undefined, car(5000, "DEMO Alpha"));
  expect((await detail("moderator", target.id)).possibleDuplicates).toEqual([]);

  const close = await pending("owner", undefined, car(5400, "DEMO Beta"));
  const sameCity = await published(
    "owner",
    undefined,
    car(90000, "demo alpha"),
  );
  await pending("owner", undefined, car(90000, "DEMO Beta"));
  await pending("owner", undefined, car(5000, "DEMO Alpha", 2022));
  await draft("owner", undefined, car(5000, "DEMO Alpha"));
  const reviewersOwn = await pending(
    "sellerModerator",
    undefined,
    car(5000, "DEMO Alpha"),
  );
  const dealer = await dealerWithModerator();
  const dealers = await pending("owner", dealer.id, car(5000, "DEMO Alpha"));
  const rejected = await pending("owner", undefined, car(5000, "DEMO Alpha"));
  await request("admin", `/${rejected.id}/reject`, {
    version: rejected.version,
    reason: REASON,
  });

  // Each reviewer loses their own listing, or their own dealer's.
  const ids = async (actor: string) =>
    (await detail(actor, target.id))
      .possibleDuplicates!.map((item) => item.id)
      .sort();
  expect(await ids("sellerModerator")).toEqual(
    [close.id, sameCity.id, dealers.id].sort(),
  );
  expect(await ids("moderator")).toEqual(
    [close.id, sameCity.id, reviewersOwn.id].sort(),
  );
  const forModerator = (await detail("moderator", target.id))
    .possibleDuplicates!;
  expect(forModerator.find((item) => item.id === close.id)).toEqual({
    id: close.id,
    slug: `demo-${close.id}`,
    status: "PENDING_REVIEW",
    city: "DEMO Beta",
    odometerKm: 5400,
    year: 2023,
  });
  const wildcard = await pending("owner", undefined, car(200000, "%"));
  expect((await detail("moderator", wildcard.id)).possibleDuplicates).toEqual(
    [],
  );
  for (let n = 0; n < 5; n++)
    await pending("owner", undefined, car(5000, "DEMO Alpha"));
  expect(
    (await detail("moderator", target.id)).possibleDuplicates,
  ).toHaveLength(5);
}, 60_000);

it("returns the latest declaration at or below the listing version", async () => {
  const { id, version } = await pending();
  expect((await detail("moderator", id)).declaration).toBeNull();
  for (const [listingVersion, declarationVersion] of [
    [1, "DEMO-old"],
    [version, "DEMO-current"],
    [version + 5, "DEMO-future"],
  ] as const)
    await db.listingDeclaration.create({
      data: {
        listingId: id,
        listingVersion,
        declarationVersion,
        declaredById: users.owner!,
      },
    });
  expect((await detail("moderator", id)).declaration).toMatchObject({
    version: "DEMO-current",
  });
  // Publishing raises the version after the seller declared.
  const approved = await request("moderator", `/${id}/approve`, { version });
  expect(
    ModerationListingResponse.parse(await approved.json()).data.declaration,
  ).toMatchObject({ version: "DEMO-current" });
});
