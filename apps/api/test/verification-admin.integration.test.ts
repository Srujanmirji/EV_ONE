import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  InspectionPartnerResponse,
  PublicListingDetailResponse,
  VerificationRecordListResponse,
  VerificationRecordResponse,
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
import { partnerPublicKey, signedReport } from "./verification-fixture.js";

let app: INestApplication, base: string, variantId: string;
const users: Record<string, string> = {};
const subject = (actor: string) => `verify_${run}_${actor}`;
const request = (actor: string, path: string, body?: unknown) =>
  fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...sessionHeaders(subject(actor)),
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

async function asActor<T>(
  actor: string,
  work: (
    tx: Parameters<Parameters<typeof db.$transaction>[0]>[0],
    requestId: string,
  ) => Promise<T>,
) {
  return db.$transaction(async (tx) => {
    const requestId = randomUUID();
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${users[actor]!},true),set_config('evone.request_id',${requestId},true)`;
    return work(tx, requestId);
  });
}

async function published(dealerId?: string) {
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
  await asActor("seller", (tx) =>
    tx.listing.create({
      data: {
        id,
        sellerUserId: users.seller!,
        slug: `demo-verify-${id}`,
        ...(dealerId ? { dealerId } : {}),
      },
    }),
  );
  await asActor("seller", (tx) =>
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
  await asActor("seller", (tx) =>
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
  await asActor("seller", (tx) =>
    tx.listing.update({
      where: { id },
      data: { status: "PENDING_REVIEW", version: version + 1 },
    }),
  );
  await asActor("moderator", (tx, requestId) =>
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
  return db.listing.findUniqueOrThrow({ where: { id } });
}

const badges = async (slug: string) => {
  const res = await fetch(`${base}/used-evs/${slug}`.replace("/admin/", "/"));
  return PublicListingDetailResponse.parse(await res.json()).data.badges;
};

beforeAll(async () => {
  const actors = [
    ["seller", ["USER", "ADMIN"]],
    ["moderator", ["MODERATOR"]],
    ["checker", ["MODERATOR"]],
    ["admin", ["ADMIN"]],
    ["secondAdmin", ["ADMIN"]],
    ["buyer", ["USER"]],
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
  base = `${await app.getUrl()}/${API_PREFIX}`;
  for (const [name, roles] of actors) {
    users[name] = (
      await db.user.create({
        data: {
          authIssuer: sessionIssuer,
          authProviderId: subject(name),
          status: "ACTIVE",
          roles: {
            create: roles.map((role) => ({ role, scopeType: "GLOBAL" })),
          },
        },
      })
    ).id;
  }
  const brand = await db.brand.create({
    data: {
      name: "DEMO Verify Brand",
      slug: `demo-verify-${randomUUID()}`,
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  const model = await db.evModel.create({
    data: {
      brandId: brand.id,
      name: "DEMO Verify Model",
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
        name: "DEMO Verify Variant",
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

it("takes a badge from partner registration to revocation, with two people at each gate", async () => {
  const listing = await published();
  const register = { name: "DEMO Fictional Labs", publicKey: partnerPublicKey };
  expect(
    (await request("moderator", "/admin/inspection-partners", register)).status,
  ).toBe(403);
  const partner = InspectionPartnerResponse.parse(
    await (
      await request("admin", "/admin/inspection-partners", register)
    ).json(),
  ).data;
  expect(partner).toMatchObject({
    status: "PENDING",
    createdById: users.admin,
    canActivate: false,
  });
  const activate = `/admin/inspection-partners/${partner.id}/status`;
  const report = signedReport(listing, partner.id);
  const submit = () => request("moderator", "/admin/verifications", report);
  expect((await submit()).status).toBe(409); // Partner not active yet.
  expect((await request("admin", activate, { status: "ACTIVE" })).status).toBe(
    409,
  );
  expect(
    (await request("secondAdmin", activate, { status: "ACTIVE" })).status,
  ).toBe(200);

  expect((await request("buyer", "/admin/verifications", report)).status).toBe(
    403,
  );
  expect((await request("seller", "/admin/verifications", report)).status).toBe(
    404,
  );
  const record = VerificationRecordResponse.parse(
    await (await submit()).json(),
  ).data;
  expect(record).toMatchObject({
    status: "PENDING",
    createdById: users.moderator,
    canApprove: false,
    badgeShowing: false,
  });
  expect(await badges(listing.slug)).toEqual([]);
  expect((await submit()).status).toBe(409); // Same report twice.

  const approve = `/admin/verifications/${record.id}/approve`;
  expect((await request("moderator", approve, {})).status).toBe(409);
  // Other test files share this database, so follow the pages.
  let found: boolean | undefined,
    cursor: string | null = null;
  do {
    const page: ReturnType<typeof VerificationRecordListResponse.parse> =
      VerificationRecordListResponse.parse(
        await (
          await request(
            "checker",
            `/admin/verifications${cursor ? `?cursor=${cursor}` : ""}`,
          )
        ).json(),
      );
    found ??= page.data.items.find((item) => item.id === record.id)?.canApprove;
    cursor = page.data.nextCursor;
  } while (cursor);
  expect(found).toBe(true);
  const approved = VerificationRecordResponse.parse(
    await (await request("checker", approve, {})).json(),
  ).data;
  expect(approved).toMatchObject({
    status: "APPROVED",
    approverId: users.checker,
    badgeShowing: true,
  });
  expect(await badges(listing.slug)).toHaveLength(1);

  const revoke = `/admin/verifications/${record.id}/revoke`;
  expect((await request("moderator", revoke, {})).status).toBe(200);
  expect((await request("moderator", revoke, {})).status).toBe(409);
  expect(await badges(listing.slug)).toEqual([]);

  const audit = await db.auditEvent.findMany({
    where: { resourceId: { in: [partner.id, record.id] } },
  });
  expect(
    new Set(audit.map((event) => `${event.action}:${event.outcome}`)),
  ).toEqual(
    new Set([
      "PARTNER_REGISTER:ALLOWED",
      "PARTNER_ACTIVATE:DENIED",
      "PARTNER_ACTIVATE:ALLOWED",
      "VERIFICATION_SUBMIT:ALLOWED",
      "VERIFICATION_APPROVE:DENIED",
      "VERIFICATION_APPROVE:ALLOWED",
      "VERIFICATION_REVOKE:ALLOWED",
      "VERIFICATION_REVOKE:DENIED",
    ]),
  );
});

it("refuses reports that are too long-lived or signed for something else", async () => {
  const listing = await published();
  const partner = await asActor("admin", (tx) =>
    tx.inspectionPartner.create({
      data: { name: "DEMO Limit Labs", publicKey: partnerPublicKey },
    }),
  );
  await asActor("secondAdmin", (tx) =>
    tx.inspectionPartner.update({
      where: { id: partner.id },
      data: { status: "ACTIVE" },
    }),
  );
  for (const overrides of [
    { expiresAt: new Date(Date.now() + 400 * 86_400_000).toISOString() },
    { expiresAt: new Date(Date.now() - 1000).toISOString() },
    { year: 2019 },
    { publishedAt: "2026-01-01T00:00:00.000Z" },
  ])
    expect(
      (
        await request(
          "moderator",
          "/admin/verifications",
          signedReport(listing, partner.id, overrides),
        )
      ).status,
    ).toBe(409);
  expect(
    (
      await request("moderator", "/admin/verifications", {
        ...signedReport(listing, partner.id),
        reportPayload: "DEMO not json",
      })
    ).status,
  ).toBe(400);
  expect(
    await db.listingVerification.count({ where: { listingId: listing.id } }),
  ).toBe(0);
});

it("keeps a dealer's own members out of its listings' badges", async () => {
  const dealer = await db.dealerOrg.create({
    data: {
      legalName: "DEMO Fictional Motors Ltd",
      displayName: "DEMO Fictional Motors",
      city: "DEMO City",
      contactPhone: "9000000000",
      isDemo: true,
      status: "APPROVED",
      verifiedScope: "DEMO trading name",
      verifiedAt: new Date("2026-01-10"),
      verifiedUntil: new Date("2099-01-01"),
      members: {
        create: [
          { userId: users.seller!, role: "OWNER" },
          { userId: users.checker!, role: "STAFF" },
        ],
      },
    },
  });
  const listing = await published(dealer.id);
  const partner = await asActor("admin", (tx) =>
    tx.inspectionPartner.create({
      data: { name: "DEMO Conflict Labs", publicKey: partnerPublicKey },
    }),
  );
  await asActor("secondAdmin", (tx) =>
    tx.inspectionPartner.update({
      where: { id: partner.id },
      data: { status: "ACTIVE" },
    }),
  );
  const report = signedReport(listing, partner.id);
  expect(
    (await request("checker", "/admin/verifications", report)).status,
  ).toBe(404);
  expect(
    (await request("checker", `/admin/verification-listings/${listing.slug}`))
      .status,
  ).toBe(404);
  const record = VerificationRecordResponse.parse(
    await (await request("moderator", "/admin/verifications", report)).json(),
  ).data;
  const queue = VerificationRecordListResponse.parse(
    await (
      await request("checker", "/admin/verifications?status=PENDING")
    ).json(),
  );
  expect(queue.data.items.map((item) => item.id)).not.toContain(record.id);
  for (const act of ["approve", "revoke"])
    expect(
      (await request("checker", `/admin/verifications/${record.id}/${act}`, {}))
        .status,
    ).toBe(404);
});
