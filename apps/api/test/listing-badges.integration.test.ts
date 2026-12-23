import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { PublicListingDetailResponse } from "@evone/contracts";
import { afterAll, beforeAll, expect, it } from "vitest";
import { sessionIssuer } from "./session-fixture.js";
import { db, run, startApi } from "./support.js";

let api: Awaited<ReturnType<typeof startApi>>;
let variantId: string;
let partnerId: string;
const keys = generateKeyPairSync("ed25519");
const users: Record<string, string> = {};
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

async function published() {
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
      data: { id, sellerUserId: users.seller!, slug: `demo-badge-${id}` },
    }),
  );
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

const DAY = 86_400_000;
// Relative to today, so the 366-day validity cap never catches up with the fixtures.
const INSPECTED_ON = new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10);
const record = async (
  listingId: string,
  overrides: {
    year?: number;
    expiresAt?: Date;
    inspectedOn?: Date;
    /** What the partner signed, where it differs from the stored row. */
    signed?: Record<string, unknown>;
    key?: typeof keys.privateKey;
    partner?: string;
    payload?: string;
  } = {},
) => {
  const year = overrides.year ?? 2024;
  const expiresAt = overrides.expiresAt ?? new Date(Date.now() + DAY);
  const inspectedOn = overrides.inspectedOn ?? new Date(INSPECTED_ON);
  const method = "DEMO capacity discharge test";
  const { publishedAt } = await db.listing.findUniqueOrThrow({
    where: { id: listingId },
  });
  const reportPayload =
    overrides.payload ??
    JSON.stringify({
      v: 1,
      reportId: randomUUID(),
      partnerId: overrides.partner ?? partnerId,
      publishedAt: publishedAt?.toISOString(),
      listingId,
      variantId,
      year,
      method,
      inspectedOn: inspectedOn.toISOString().slice(0, 10),
      expiresAt: expiresAt.toISOString(),
      ...overrides.signed,
    });
  const data = {
    listingId,
    variantId,
    year,
    type: "BATTERY_INSPECTED",
    issuer: "DEMO self-described issuer",
    method,
    evidenceRef: "private/DEMO-report-secret",
    inspectedOn,
    expiresAt,
    partnerId: overrides.partner ?? partnerId,
    reportPayload,
    reportSignature: sign(
      null,
      Buffer.from(reportPayload),
      overrides.key ?? keys.privateKey,
    ).toString("base64"),
  } as const;
  return as("submitter", (tx) => tx.listingVerification.create({ data }));
};
const publicKey = keys.publicKey
  .export({ type: "spki", format: "der" })
  .toString("base64");
const setPartner = (
  actor: string,
  id: string,
  status: "ACTIVE" | "SUSPENDED",
) =>
  as(actor, (tx) =>
    tx.inspectionPartner.update({ where: { id }, data: { status } }),
  );
const newPartner = async (name: string) => {
  const { id } = await as("admin", (tx) =>
    tx.inspectionPartner.create({ data: { name, publicKey } }),
  );
  return setPartner("secondAdmin", id, "ACTIVE");
};
const approve = (id: string, actor = "moderator") =>
  as(actor, (tx) =>
    tx.listingVerification.update({
      where: { id },
      data: { status: "APPROVED", approverId: users[actor]! },
    }),
  );
const revoke = (id: string) =>
  as("moderator", (tx) =>
    tx.listingVerification.update({
      where: { id },
      data: { status: "REVOKED" },
    }),
  );
async function read(listingId: string) {
  const res = await api.get(`/used-evs/demo-badge-${listingId}`);
  expect(res.status).toBe(200);
  const text = await res.text();
  return {
    text,
    badges: PublicListingDetailResponse.parse(JSON.parse(text)).data.badges,
  };
}

beforeAll(async () => {
  api = await startApi("test");
  for (const [name, roles] of [
    ["seller", ["USER", "MODERATOR"]],
    ["moderator", ["MODERATOR"]],
    ["buyer", ["USER"]],
    ["submitter", ["MODERATOR"]],
    ["admin", ["ADMIN"]],
    ["secondAdmin", ["ADMIN"]],
  ] as const) {
    users[name] = (
      await db.user.create({
        data: {
          authIssuer: sessionIssuer,
          authProviderId: `badge_${run}_${name}`,
          status: "ACTIVE",
          roles: {
            create: roles.map((role) => ({ role, scopeType: "GLOBAL" })),
          },
        },
      })
    ).id;
  }
  partnerId = (await newPartner("DEMO Fictional Labs")).id;
  const brand = await db.brand.create({
    data: {
      name: "ZZZ DEMO Badge Brand",
      slug: `demo-badge-${randomUUID()}`,
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  const model = await db.evModel.create({
    data: {
      brandId: brand.id,
      name: "ZZZ DEMO Badge Model",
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
        name: "DEMO Badge Variant",
        slug: "demo-variant",
        isDemo: true,
        status: "PUBLISHED",
      },
    })
  ).id;
});
afterAll(async () => {
  await api?.app.close();
  await db.$disconnect();
});

it("shows no badge without a record, or with an unapproved one", async () => {
  const id = await published();
  expect((await read(id)).badges).toEqual([]);
  await record(id);
  expect((await read(id)).badges).toEqual([]);
});

it("shows an approved badge without leaking evidence or approver", async () => {
  const id = await published();
  await approve((await record(id)).id);
  const { badges, text } = await read(id);
  expect(badges).toEqual([
    {
      type: "BATTERY_INSPECTED",
      issuer: "DEMO Fictional Labs",
      method: "DEMO capacity discharge test",
      inspectedOn: INSPECTED_ON,
      expiresAt: expect.any(String) as string,
    },
  ]);
  expect(text).not.toContain("report-secret");
  expect(text).not.toContain(users.moderator);
});

it("drops the badge the moment it expires", async () => {
  const id = await published();
  await approve(
    (await record(id, { expiresAt: new Date(Date.now() + 4000) })).id,
  );
  expect((await read(id)).badges).toHaveLength(1);
  await new Promise((resolve) => setTimeout(resolve, 4200));
  expect((await read(id)).badges).toEqual([]);
}, 15_000);

it("drops the badge when revoked", async () => {
  const id = await published();
  const row = await record(id);
  await approve(row.id);
  await revoke(row.id);
  expect((await read(id)).badges).toEqual([]);
});

it("refuses to approve a record issued for a different vehicle year", async () => {
  const id = await published();
  await expect(
    approve((await record(id, { year: 2019 })).id),
  ).rejects.toThrow();
  expect((await read(id)).badges).toEqual([]);
});

it("allows only one approved badge per type", async () => {
  const id = await published();
  await approve((await record(id)).id);
  await expect(approve((await record(id)).id)).rejects.toThrow();
  expect((await read(id)).badges).toHaveLength(1);
});

it("does not carry a badge over to a relisted vehicle", async () => {
  const id = await published();
  const row = await record(id);
  await approve(row.id);
  const move = async (status: "ARCHIVED" | "DRAFT" | "PENDING_REVIEW") => {
    const { version } = await db.listing.findUniqueOrThrow({ where: { id } });
    await as("seller", (tx) =>
      tx.listing.update({
        where: { id },
        data: { status, version: version + 1 },
      }),
    );
  };
  await move("ARCHIVED");
  expect(
    await db.listingVerification.findUniqueOrThrow({ where: { id: row.id } }),
  ).toMatchObject({ status: "REVOKED", revokedBy: users.seller });
  await expect(record(id)).rejects.toThrow();
  await move("DRAFT");
  await move("PENDING_REVIEW");
  const { version } = await db.listing.findUniqueOrThrow({ where: { id } });
  await as("moderator", (tx, requestId) =>
    tx.listingReview.create({
      data: {
        listingId: id,
        listingVersion: version,
        reviewerId: users.moderator!,
        decision: "APPROVE",
        snapshot: {},
        requestId,
      },
    }),
  );
  expect((await read(id)).badges).toEqual([]);
});

it("refuses approval by the seller, by a non-moderator, or after expiry", async () => {
  const id = await published();
  const row = await record(id);
  await expect(approve(row.id, "seller")).rejects.toThrow();
  await expect(approve(row.id, "buyer")).rejects.toThrow();
  const stale = await record(id, { expiresAt: new Date(Date.now() - 1000) });
  await expect(approve(stale.id)).rejects.toThrow();
  expect((await read(id)).badges).toEqual([]);
});

it("refuses born-approved records, evidence edits, un-revoking and deletion", async () => {
  const id = await published();
  await expect(
    as("submitter", (tx) =>
      tx.listingVerification.create({
        data: {
          listingId: id,
          variantId,
          year: 2024,
          type: "BATTERY_INSPECTED",
          issuer: "DEMO",
          method: "DEMO",
          evidenceRef: "DEMO",
          inspectedOn: new Date("2026-01-10"),
          expiresAt: new Date(Date.now() + 86_400_000),
          status: "APPROVED",
          approverId: users.moderator!,
        },
      }),
    ),
  ).rejects.toThrow();
  const row = await record(id);
  await approve(row.id);
  await expect(
    as("moderator", (tx) =>
      tx.listingVerification.update({
        where: { id: row.id },
        data: { expiresAt: new Date(Date.now() + 999_999_999) },
      }),
    ),
  ).rejects.toThrow();
  await revoke(row.id);
  await expect(approve(row.id)).rejects.toThrow();
  await expect(
    db.listingVerification.delete({ where: { id: row.id } }),
  ).rejects.toThrow();
});

it("refuses to approve a record with no partner report", async () => {
  const id = await published();
  const row = await as("submitter", (tx) =>
    tx.listingVerification.create({
      data: {
        listingId: id,
        variantId,
        year: 2024,
        type: "BATTERY_INSPECTED",
        issuer: "DEMO",
        method: "DEMO",
        evidenceRef: "DEMO",
        inspectedOn: new Date("2026-01-10"),
        expiresAt: new Date(Date.now() + DAY),
      },
    }),
  );
  await expect(approve(row.id)).rejects.toThrow();
});

it("records the creator and refuses them as approver", async () => {
  const id = await published();
  const row = await record(id);
  expect(row.createdById).toBe(users.submitter);
  await expect(approve(row.id, "submitter")).rejects.toThrow(/approver/);
  expect((await read(id)).badges).toEqual([]);
});

it("refuses a record with no actor, or one created by the seller", async () => {
  const id = await published();
  await expect(
    db.listingVerification.create({
      data: {
        listingId: id,
        variantId,
        year: 2024,
        type: "BATTERY_INSPECTED",
        issuer: "DEMO",
        method: "DEMO",
        evidenceRef: "DEMO",
        inspectedOn: new Date(INSPECTED_ON),
        expiresAt: new Date(Date.now() + DAY),
      },
    }),
  ).rejects.toThrow();
  await expect(
    as("seller", (tx) =>
      tx.listingVerification.create({
        data: {
          listingId: id,
          variantId,
          year: 2024,
          type: "BATTERY_INSPECTED",
          issuer: "DEMO",
          method: "DEMO",
          evidenceRef: "DEMO",
          inspectedOn: new Date(INSPECTED_ON),
          expiresAt: new Date(Date.now() + DAY),
        },
      }),
    ),
  ).rejects.toThrow(/own listing/);
});

it("refuses a record valid for longer than the maximum", async () => {
  const id = await published();
  await expect(
    record(id, { expiresAt: new Date(Date.now() + 400 * DAY) }),
  ).rejects.toThrow(/maximum/);
});

it("needs a second admin to activate a partner", async () => {
  const { id, status } = await as("admin", (tx) =>
    tx.inspectionPartner.create({
      data: { name: `DEMO Pending Labs ${run}`, publicKey },
    }),
  );
  expect(status).toBe("SUSPENDED");
  await expect(setPartner("admin", id, "ACTIVE")).rejects.toThrow();
  await expect(setPartner("moderator", id, "ACTIVE")).rejects.toThrow();
  await expect(
    as("moderator", (tx) =>
      tx.inspectionPartner.create({ data: { name: "DEMO", publicKey } }),
    ),
  ).rejects.toThrow();
});

it.each([
  ["another listing", { signed: { listingId: randomUUID() } }],
  ["another partner", { signed: { partnerId: randomUUID() } }],
  [
    "an earlier publication",
    { signed: { publishedAt: "2026-01-01T00:00:00.000Z" } },
  ],
  ["another variant", { signed: { variantId: randomUUID() } }],
  ["another year", { signed: { year: 2019 } }],
  ["another method", { signed: { method: "DEMO visual glance" } }],
  ["another inspection date", { signed: { inspectedOn: "2025-01-10" } }],
  ["a shorter expiry", { signed: { expiresAt: "2026-01-11T00:00:00.000Z" } }],
  ["an unknown format version", { signed: { v: 2 } }],
  ["something that is not JSON", { payload: `DEMO not json ${run}` }],
  ["a different key", { key: generateKeyPairSync("ed25519").privateKey }],
] as const)("shows no badge when the report has %s", async (_, overrides) => {
  const id = await published();
  await approve((await record(id, overrides)).id);
  expect((await read(id)).badges).toEqual([]);
});

it("drops a partner's badges as soon as the partner is suspended, and refuses new approvals", async () => {
  const partner = (await newPartner(`DEMO Suspended Labs ${run}`)).id;
  const id = await published();
  await approve((await record(id, { partner })).id);
  expect((await read(id)).badges).toHaveLength(1);
  await setPartner("admin", partner, "SUSPENDED");
  expect((await read(id)).badges).toEqual([]);
  const other = await record(await published(), { partner });
  await expect(approve(other.id)).rejects.toThrow();
});

it("refuses to reuse a signed report", async () => {
  const id = await published();
  const first = await record(id);
  await expect(record(id, { payload: first.reportPayload! })).rejects.toThrow();
});

it("refuses to change a partner's key or name, or to swap a report", async () => {
  await expect(
    db.inspectionPartner.update({
      where: { id: partnerId },
      data: { publicKey: "DEMO-other" },
    }),
  ).rejects.toThrow();
  await expect(
    db.inspectionPartner.update({
      where: { id: partnerId },
      data: { name: "DEMO Renamed" },
    }),
  ).rejects.toThrow();
  const row = await record(await published());
  await expect(
    as("moderator", (tx) =>
      tx.listingVerification.update({
        where: { id: row.id },
        data: {
          status: "APPROVED",
          approverId: users.moderator!,
          reportSignature: "DEMO",
        },
      }),
    ),
  ).rejects.toThrow();
});

it("refuses to reuse a signed report under a second partner with the same key", async () => {
  const id = await published();
  const payload = (await record(id)).reportPayload!;
  const twin = (await newPartner(`DEMO Twin Labs ${run}`)).id;
  await expect(record(id, { payload, partner: twin })).rejects.toThrow();
});
