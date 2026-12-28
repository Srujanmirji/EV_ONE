import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import {
  AdminDealerListResponse,
  AdminDealerResponse,
  DealerEnquiryListResponse,
  DealerEnquiryResponse,
  DealerInventoryItemResponse,
  DealerInventoryResponse,
  DealerInviteResponse,
  DealerMembershipListResponse,
  DealerMembershipResponse,
  DealerTeamResponse,
  SellerListingResponse,
} from "@evone/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config/env.js";
import { API_PREFIX, createApp } from "../src/create-app.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { db, databaseUrl, run } from "./support.js";

let app: INestApplication, base: string, variantId: string;
const users: Record<string, { id: string; publicId: string }> = {};
const ACTORS = [
  "admin",
  "ownerA",
  "staffA",
  "removed",
  "ownerB",
  "stranger",
  "joiner",
  "ownerS",
  "ownerP",
  "ownerG",
] as const;
const subject = (actor: string) => `dealer_${run}_${actor}`;
const call = (actor: string | null, path: string, body?: unknown) =>
  fetch(`${base}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(actor ? sessionHeaders(subject(actor)) : {}),
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const status = async (actor: string | null, path: string, body?: unknown) =>
  (await call(actor, path, body)).status;
async function data<T>(
  schema: { parse(input: unknown): { data: T } },
  actor: string,
  path: string,
  body?: unknown,
) {
  const res = await call(actor, path, body);
  const json: unknown = await res.json();
  expect(res.status, JSON.stringify(json)).toBe(200);
  return schema.parse(json).data;
}

const approval = {
  action: "APPROVE",
  verifiedScope: "DEMO trading name",
  verifiedOn: "2026-01-10",
  expiresOn: "2099-01-01",
};
const decide = (dealerId: string, body: unknown, actor = "admin") =>
  call(actor, `/admin/dealers/${dealerId}/decision`, body);
const probe = (actor: string, dealerId: string) =>
  status(actor, `/auth/access/dealer/${dealerId}`);
const application = {
  legalName: "DEMO Fictional Motors Private Limited",
  displayName: "DEMO Fictional Motors",
  city: "DEMO City",
  contactPhone: "9000000000",
};

async function apply(owner: string) {
  return (
    await data(
      DealerMembershipResponse,
      owner,
      "/dealer/applications",
      application,
    )
  ).dealerId;
}
async function approved(owner: string) {
  const id = await apply(owner);
  expect((await decide(id, approval)).status).toBe(200);
  return id;
}
async function invite(
  dealerId: string,
  owner: string,
  role: "OWNER" | "STAFF",
) {
  return data(DealerInviteResponse, owner, `/dealer/${dealerId}/invites`, {
    role,
  });
}
async function join(dealerId: string, owner: string, actor: string) {
  const { code } = await invite(dealerId, owner, "STAFF");
  await data(DealerMembershipResponse, actor, "/dealer/invites/accept", {
    code,
  });
}

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
const as = <T>(
  actor: string,
  work: (tx: Tx, requestId: string) => Promise<T>,
) =>
  db.$transaction(async (tx) => {
    const requestId = randomUUID();
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${users[actor]!.id},true),set_config('evone.request_id',${requestId},true)`;
    return work(tx, requestId);
  });

/** A published dealer listing created through the API by `seller`. */
async function published(dealerId: string, seller: string) {
  const { id } = await data(SellerListingResponse, seller, "/listings", {
    dealerId,
  });
  const asset = await db.mediaAsset.create({
    data: {
      ownerId: users[seller]!.id,
      contentType: "image/webp",
      sizeBytes: 12,
      status: "READY",
      objectKey: `ready/synthetic-${randomUUID()}.webp`,
      expiresAt: new Date(Date.now() + 300_000),
    },
  });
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
  await as("admin", (tx, requestId) =>
    tx.listingReview.create({
      data: {
        listingId: id,
        listingVersion: version + 1,
        reviewerId: users.admin!.id,
        decision: "APPROVE",
        snapshot: {},
        requestId,
      },
    }),
  );
  return db.listing.findUniqueOrThrow({ where: { id } });
}

const lead = async (listingId: string, seller: string) =>
  (
    await db.enquiry.create({
      data: {
        listingId,
        buyerUserId: users.stranger!.id,
        sellerUserId: users[seller]!.id,
        message: "DEMO dealer lead message.",
        contactPhone: "9000000001",
        consentVersion: "v1",
        consentedAt: new Date(),
      },
    })
  ).id;

beforeAll(async () => {
  await seedSessions(db, ...ACTORS.map(subject));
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
  for (const name of ACTORS)
    users[name] = await db.user.create({
      data: {
        authIssuer: sessionIssuer,
        authProviderId: subject(name),
        status: "ACTIVE",
        roles: {
          create: {
            role: name === "admin" ? "ADMIN" : "USER",
            scopeType: "GLOBAL",
          },
        },
      },
    });
  const slug = `zzz-dealer-${run}`;
  const brand = await db.brand.create({
    data: { name: `ZZZ DEMO Dealer ${run}`, slug, status: "PUBLISHED" },
  });
  const model = await db.evModel.create({
    data: {
      brandId: brand.id,
      name: "ZZZ DEMO Dealer Model",
      slug,
      vehicleType: "SCOOTER",
      status: "PUBLISHED",
    },
  });
  variantId = (
    await db.evVariant.create({
      data: {
        modelId: model.id,
        name: "DEMO Dealer Variant",
        slug,
        status: "PUBLISHED",
      },
    })
  ).id;
});
afterAll(async () => {
  await app?.close();
  await db.$disconnect();
});

describe("dealers", () => {
  let dealerA: string,
    dealerB: string,
    listingA: Awaited<ReturnType<typeof published>>,
    leadA: string,
    inviteA: string;

  const scoped = (
    dealerId: string,
  ): [string, unknown?, ("child" | undefined)?][] => [
    [`/dealer/${dealerId}/inventory`],
    [
      `/dealer/${dealerId}/inventory/${listingA.id}/status`,
      { version: listingA.version, action: "MARK_SOLD" },
      "child",
    ],
    [`/dealer/${dealerId}/enquiries`],
    [
      `/dealer/${dealerId}/enquiries/${leadA}/status`,
      { action: "CLOSE" },
      "child",
    ],
    [`/dealer/${dealerId}/team`],
    [`/dealer/${dealerId}/invites`, { role: "OWNER" }],
    [`/dealer/${dealerId}/invites/${inviteA}/revoke`, {}, "child"],
    [
      `/dealer/${dealerId}/members/${users.staffA!.publicId}/remove`,
      {},
      "child",
    ],
  ];
  async function untouched() {
    expect(
      await db.listing.findUniqueOrThrow({ where: { id: listingA.id } }),
    ).toMatchObject({ status: "PUBLISHED", version: listingA.version });
    expect(
      await db.enquiry.findUniqueOrThrow({ where: { id: leadA } }),
    ).toMatchObject({ status: "NEW" });
    expect(
      await db.dealerInvite.findUniqueOrThrow({ where: { id: inviteA } }),
    ).toMatchObject({ revokedAt: null });
    expect(
      await db.dealerMember.count({
        where: { dealerId: dealerA, active: true },
      }),
    ).toBe(2);
    expect(await db.dealerInvite.count({ where: { dealerId: dealerA } })).toBe(
      3,
    );
  }

  it("takes an application and shows no verified claim before approval", async () => {
    const id = await apply("ownerA");
    const mine = await data(
      DealerMembershipListResponse,
      "ownerA",
      "/dealer/me",
    );
    expect(mine).toMatchObject([
      { dealerId: id, role: "OWNER", status: "PENDING", verification: null },
    ]);
    expect(await status("ownerA", "/dealer/applications", application)).toBe(
      409,
    );
    expect(await status("ownerA", "/dealer/applications", {})).toBe(400);
    expect(
      await status("ownerA", `/dealer/${id}/invites`, { role: "STAFF" }),
    ).toBe(403);
    expect(await status("ownerA", "/listings", { dealerId: id })).toBe(403);
    expect(await probe("ownerA", id)).toBe(403);
    dealerA = id;
  });

  it("only an admin reviews, never their own, and approval records the check", async () => {
    expect(await status("ownerA", "/admin/dealers")).toBe(403);
    expect((await decide(dealerA, approval, "ownerA")).status).toBe(403);
    expect((await decide(dealerA, { action: "APPROVE" })).status).toBe(400);
    expect(
      (await decide(dealerA, { ...approval, expiresOn: "2020-01-01" })).status,
    ).toBe(400);
    expect((await decide(randomUUID(), approval)).status).toBe(404);
    expect(
      (await decide(dealerA, { action: "SUSPEND", reason: "DEMO" })).status,
    ).toBe(409);
    const queue = await data(
      AdminDealerListResponse,
      "admin",
      "/admin/dealers",
    );
    expect(queue.find((d) => d.dealerId === dealerA)).toMatchObject({
      contactPhone: "9000000000",
      status: "PENDING",
    });
    const own = await apply("admin");
    expect((await decide(own, approval)).status).toBe(403);

    const res = await decide(dealerA, approval);
    expect(res.status).toBe(200);
    expect(AdminDealerResponse.parse(await res.json()).data).toMatchObject({
      status: "APPROVED",
      verification: { scope: "DEMO trading name", verifiedOn: "2026-01-10" },
    });
    expect(
      await db.dealerReview.findMany({ where: { dealerId: dealerA } }),
    ).toMatchObject([{ action: "APPROVE", reviewerId: users.admin!.id }]);
    expect(await probe("ownerA", dealerA)).toBe(200);
    expect(await probe("ownerB", dealerA)).toBe(403);
    dealerB = await approved("ownerB");
  });

  it("joins staff by single-use code", async () => {
    const { code, inviteId } = await invite(dealerA, "ownerA", "STAFF");
    expect(
      (await db.dealerInvite.findUniqueOrThrow({ where: { id: inviteId } }))
        .codeHash,
    ).not.toContain(code);
    const joined = await data(
      DealerMembershipResponse,
      "staffA",
      "/dealer/invites/accept",
      { code },
    );
    expect(joined).toMatchObject({ dealerId: dealerA, role: "STAFF" });
    expect(await status("stranger", "/dealer/invites/accept", { code })).toBe(
      404,
    );
    expect(
      await status("stranger", "/dealer/invites/accept", { code: "x" }),
    ).toBe(400);
    // A spent code is refused while someone else holds the dealer row's lock.
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM dealer_orgs WHERE id = ${dealerA}::uuid FOR UPDATE`;
      expect(await status("stranger", "/dealer/invites/accept", { code })).toBe(
        404,
      );
    });
    expect(
      await db.roleAssignment.count({
        where: {
          userId: users.staffA!.id,
          scopeId: dealerA,
          role: "DEALER_STAFF",
          active: true,
        },
      }),
    ).toBe(1);
    await join(dealerA, "ownerA", "removed");
    await data(
      { parse: (v) => v as { data: unknown } },
      "ownerA",
      `/dealer/${dealerA}/members/${users.removed!.publicId}/remove`,
      {},
    );
    listingA = await published(dealerA, "staffA");
    leadA = await lead(listingA.id, "staffA");
    inviteA = (await invite(dealerA, "ownerA", "STAFF")).inviteId;
    expect(
      await status("staffA", "/dealer/invites/accept", {
        code: (await invite(dealerB, "ownerB", "STAFF")).code,
      }),
    ).toBe(200);
    await db.dealerMember.delete({
      where: {
        dealerId_userId: { dealerId: dealerB, userId: users.staffA!.id },
      },
    });
  });

  it("every dealer endpoint needs a session", async () => {
    for (const [path, body] of [
      ["/dealer/me"],
      ["/dealer/applications", application],
      ["/dealer/invites/accept", { code: "a".repeat(32) }],
      ["/admin/dealers"],
      [`/admin/dealers/${dealerA}/decision`, approval],
      ...scoped(dealerA),
    ] as [string, unknown?][])
      expect(await status(null, path, body), path).toBe(401);
  });

  it.each(["ownerB", "stranger", "removed"])(
    "denies %s on every endpoint of another dealer",
    async (actor) => {
      for (const [path, body] of scoped(dealerA))
        expect(await status(actor, path, body), path).toBe(403);
      await untouched();
    },
  );

  it("denies another dealer's child ids under your own dealer id", async () => {
    for (const [path, body, child] of scoped(dealerB))
      if (child) expect(await status("ownerB", path, body), path).toBe(404);
    await untouched();
    for (const path of ["inventory", "enquiries"]) {
      const res = await call("ownerB", `/dealer/${dealerB}/${path}`);
      expect(await res.text()).not.toContain(listingA.id);
    }
    expect(
      await db.auditEvent.count({
        where: {
          scope: "DEALER",
          scopeId: dealerA,
          actorUserId: users.ownerB!.id,
          outcome: "DENIED",
        },
      }),
    ).toBeGreaterThan(0);
  });

  it("keeps staff out of owner actions", async () => {
    for (const [path, body] of scoped(dealerA).slice(5))
      expect(await status("staffA", path, body), path).toBe(403);
    await untouched();
    const team = await data(
      DealerTeamResponse,
      "staffA",
      `/dealer/${dealerA}/team`,
    );
    expect(team.invites).toEqual([]);
    expect(team.members).toHaveLength(2);
    expect(JSON.stringify(team)).not.toContain(users.ownerA!.id);
  });

  it("gives owner and staff the inventory and leads", async () => {
    for (const actor of ["ownerA", "staffA"]) {
      const inventory = await data(
        DealerInventoryResponse,
        actor,
        `/dealer/${dealerA}/inventory`,
      );
      expect(inventory.items).toMatchObject([
        {
          listingId: listingA.id,
          status: "PUBLISHED",
          mine: actor === "staffA",
          sellerActive: true,
        },
      ]);
      const leads = await data(
        DealerEnquiryListResponse,
        actor,
        `/dealer/${dealerA}/enquiries`,
      );
      expect(leads).toMatchObject([{ id: leadA, phone: "9000000001" }]);
    }
    const path = `/dealer/${dealerA}/enquiries/${leadA}/status`;
    expect(
      await data(DealerEnquiryResponse, "ownerA", path, {
        action: "ACKNOWLEDGE",
      }),
    ).toMatchObject({ status: "ACKNOWLEDGED" });
    expect(await status("ownerA", path, { action: "ACKNOWLEDGE" })).toBe(409);
    expect(await status("ownerA", path, { action: "BLOCK" })).toBe(400);
  });

  it("lets a colleague take a live listing down, but not edit it", async () => {
    await expect(
      as("ownerA", (tx) =>
        tx.listing.update({
          where: { id: listingA.id },
          data: { status: "PENDING_REVIEW", version: listingA.version + 1 },
        }),
      ),
    ).rejects.toThrow(/owner/);
    expect(await status("ownerA", `/listings/${listingA.id}`)).toBe(404);
    // The database only requires an active partner; signatures are checked on read.
    // Badge records need recorded actors, and nobody approves their own record.
    const checker = await db.user.create({
      data: {
        authIssuer: sessionIssuer,
        authProviderId: `dealers_checker_${run}`,
        status: "ACTIVE",
        roles: { create: { role: "ADMIN", scopeType: "GLOBAL" } },
      },
    });
    users.checker = checker;
    const partner = await as("admin", (tx) =>
      tx.inspectionPartner.create({
        data: { name: `DEMO partner ${run}`, publicKey: "DEMO-public-key" },
      }),
    );
    await as("checker", (tx) =>
      tx.inspectionPartner.update({
        where: { id: partner.id },
        data: { status: "ACTIVE" },
      }),
    );
    const badge = await as("checker", (tx) =>
      tx.listingVerification.create({
        data: {
          partnerId: partner.id,
          reportPayload: `DEMO-report-${run}`,
          reportSignature: "DEMO-signature",
          listingId: listingA.id,
          variantId,
          year: 2024,
          type: "BATTERY_INSPECTED",
          issuer: "DEMO issuer",
          method: "DEMO method",
          evidenceRef: "private/DEMO-dealer",
          inspectedOn: new Date("2026-01-10"),
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      }),
    );
    await as("admin", (tx) =>
      tx.listingVerification.update({
        where: { id: badge.id },
        data: { status: "APPROVED", approverId: users.admin!.id },
      }),
    );
    const path = `/dealer/${dealerA}/inventory/${listingA.id}/status`;
    expect(
      await status("ownerA", path, { version: 1, action: "ARCHIVE" }),
    ).toBe(409);
    expect(
      await data(DealerInventoryItemResponse, "ownerA", path, {
        version: listingA.version,
        action: "MARK_SOLD",
      }),
    ).toMatchObject({ status: "SOLD" });
    expect(
      await db.listingVerification.findUniqueOrThrow({
        where: { id: badge.id },
      }),
    ).toMatchObject({ status: "REVOKED", revokedBy: users.ownerA!.id });
    expect(
      await db.enquiry.findUniqueOrThrow({ where: { id: leadA } }),
    ).toMatchObject({ status: "CLOSED" });
    const [closed] = await data(
      DealerEnquiryListResponse,
      "ownerA",
      `/dealer/${dealerA}/enquiries`,
    );
    expect(closed!.phone).toBeNull();
  });

  it("refuses a foreign dealer in the sell wizard and locks out removed staff", async () => {
    expect(await status("ownerB", "/listings", { dealerId: dealerA })).toBe(
      403,
    );
    const { id } = await data(SellerListingResponse, "staffA", "/listings", {
      dealerId: dealerA,
    });
    const own = `/dealer/${dealerA}/members/${users.ownerA!.publicId}/remove`;
    expect(await status("ownerA", own, {})).toBe(409);
    const pending = await invite(dealerA, "ownerA", "OWNER");
    expect(
      await status(
        "ownerA",
        `/dealer/${dealerA}/invites/${pending.inviteId}/revoke`,
        {},
      ),
    ).toBe(200);
    expect(
      await status("joiner", "/dealer/invites/accept", { code: pending.code }),
    ).toBe(404);
    const late = await invite(dealerA, "ownerA", "STAFF");
    await db.dealerInvite.update({
      where: { id: late.inviteId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(
      await status("joiner", "/dealer/invites/accept", { code: late.code }),
    ).toBe(404);

    expect(
      await status(
        "ownerA",
        `/dealer/${dealerA}/members/${users.staffA!.publicId}/remove`,
        {},
      ),
    ).toBe(200);
    expect(await status("staffA", `/dealer/${dealerA}/inventory`)).toBe(403);
    expect(await status("staffA", `/listings/${id}`)).toBe(403);
    expect(
      await db.roleAssignment.count({
        where: { userId: users.staffA!.id, scopeId: dealerA, active: true },
      }),
    ).toBe(0);
  });

  it("keeps removed staff away from the dealer's buyer leads", async () => {
    const privateId = randomUUID();
    await as("staffA", (tx) =>
      tx.listing.create({
        data: {
          id: privateId,
          sellerUserId: users.staffA!.id,
          slug: `demo-private-${privateId}`,
        },
      }),
    );
    const dealerLead = await lead(listingA.id, "staffA");
    const privateLead = await lead(privateId, "staffA");
    const inbox = async () =>
      (await call("staffA", "/seller/enquiries")).text();
    expect(await inbox()).toContain(privateLead);
    expect(await inbox()).not.toContain(dealerLead);
    expect(
      await status("staffA", `/seller/enquiries/${privateLead}/status`, {
        action: "BLOCK",
      }),
    ).toBe(200);
    expect(
      await db.enquiry.findUniqueOrThrow({ where: { id: dealerLead } }),
    ).toMatchObject({ status: "NEW" });
    await db.enquiry.delete({ where: { id: dealerLead } });
  });

  const lockDealer = (tx: Tx, id: string) =>
    tx.$queryRaw`SELECT id FROM dealer_orgs WHERE id = ${id}::uuid FOR UPDATE`;
  const pause = (ms: number) =>
    new Promise<"waiting">((resolve) => setTimeout(resolve, ms, "waiting"));

  it("refuses a stranger's write without waiting for the dealer lock", async () => {
    let request: Promise<number> | undefined;
    await db.$transaction(async (tx) => {
      await lockDealer(tx, dealerB);
      request = status("stranger", `/dealer/${dealerB}/invites`, {
        role: "STAFF",
      });
      expect(await Promise.race([request, pause(2000)])).toBe(403);
    });
    await request;
  });

  it("checks membership again once it holds the dealer lock", async () => {
    let request: Promise<number> | undefined;
    const key = {
      dealerId_userId: { dealerId: dealerB, userId: users.ownerB!.id },
    };
    await db.$transaction(async (tx) => {
      await lockDealer(tx, dealerB);
      request = status("ownerB", `/dealer/${dealerB}/invites`, {
        role: "STAFF",
      });
      expect(await Promise.race([request, pause(500)])).toBe("waiting");
      await tx.dealerMember.update({ where: key, data: { active: false } });
    });
    expect(await request).toBe(403);
    await db.dealerMember.update({ where: key, data: { active: true } });
  });

  it.each([
    ["ownerS", "SUSPENDED"],
    ["ownerP", "PENDING"],
  ])("denies %s of a %s dealer on every endpoint", async (actor, state) => {
    const id = await apply(actor);
    if (state === "SUSPENDED") {
      expect((await decide(id, approval)).status).toBe(200);
      const { code } = await invite(id, actor, "STAFF");
      expect(
        (await decide(id, { action: "SUSPEND", reason: "DEMO reason" })).status,
      ).toBe(200);
      expect(await status("joiner", "/dealer/invites/accept", { code })).toBe(
        404,
      );
      expect(await status(actor, "/listings", { dealerId: id })).toBe(403);
    }
    for (const [path, body] of scoped(id))
      expect(await status(actor, path, body), path).toBe(403);
    expect(await probe(actor, id)).toBe(403);
    const [mine] = await data(
      DealerMembershipListResponse,
      actor,
      "/dealer/me",
    );
    expect(mine).toMatchObject({ status: state, verification: null });
  });

  it("drops the claim when the check expires and keeps decisions immutable", async () => {
    await db.dealerOrg.update({
      where: { id: dealerB },
      data: { verifiedUntil: new Date(Date.now() - 1000) },
    });
    const [mine] = await data(
      DealerMembershipListResponse,
      "ownerB",
      "/dealer/me",
    );
    expect(mine!.verification).toBeNull();
    await expect(
      db.dealerReview.deleteMany({ where: { dealerId: dealerB } }),
    ).rejects.toThrow();
  });
});

/** Uses its own dealer: the blocks above count dealer A's members and invites. */
describe("dealer audit rows, paging, inventory filter and check dates", () => {
  let dealerG: string, shown: Awaited<ReturnType<typeof published>>;

  beforeAll(async () => {
    dealerG = await approved("ownerG");
    shown = await published(dealerG, "ownerG");
  });

  const page = async <T>(
    schema: { parse(input: unknown): T },
    actor: string,
    path: string,
  ) => {
    const res = await call(actor, path);
    const json: unknown = await res.json();
    expect(res.status, JSON.stringify(json)).toBe(200);
    return schema.parse(json);
  };
  const leadPage = (query = "") =>
    page(
      DealerEnquiryListResponse,
      "ownerG",
      `/dealer/${dealerG}/enquiries${query}`,
    );
  const inventoryPage = async (query = "") =>
    (
      await page(
        DealerInventoryResponse,
        "ownerG",
        `/dealer/${dealerG}/inventory${query}`,
      )
    ).data;
  const trail = async (
    action:
      | "DEALER_INVITE_CREATE"
      | "DEALER_INVITE_REVOKE"
      | "DEALER_MEMBER_REMOVE"
      | "DEALER_LEAD_UPDATE",
  ) =>
    (
      await db.auditEvent.findMany({
        where: { scope: "DEALER", scopeId: dealerG, action },
      })
    ).map((row) => [row.actorUserId, row.outcome, row.resourceId]);
  const expectTrail = async (
    action: Parameters<typeof trail>[0],
    ...expected: unknown[]
  ) => {
    const found = await trail(action);
    expect(found).toHaveLength(expected.length);
    expect(found).toEqual(expect.arrayContaining(expected));
  };

  it("records what was done to whom, allowed or denied", async () => {
    await join(dealerG, "ownerG", "joiner");
    const staff = users.joiner!;
    const owner = users.ownerG!;
    const stranger = users.stranger!;
    const [first] = await db.dealerInvite.findMany({
      where: { dealerId: dealerG },
    });
    const invites = `/dealer/${dealerG}/invites`;
    expect(await status("joiner", invites, { role: "STAFF" })).toBe(403);
    const { inviteId } = await invite(dealerG, "ownerG", "STAFF");
    await expectTrail(
      "DEALER_INVITE_CREATE",
      [owner.id, "ALLOWED", first!.id],
      [staff.id, "DENIED", null],
      [owner.id, "ALLOWED", inviteId],
    );

    const unknown = randomUUID();
    const revoke = (id: string) => `${invites}/${id}/revoke`;
    expect(await status("stranger", revoke(inviteId), {})).toBe(403);
    expect(await status("ownerG", revoke(unknown), {})).toBe(404);
    expect(await status("ownerG", revoke(inviteId), {})).toBe(200);
    await expectTrail(
      "DEALER_INVITE_REVOKE",
      [stranger.id, "DENIED", inviteId],
      [owner.id, "DENIED", unknown],
      [owner.id, "ALLOWED", inviteId],
    );

    const leadId = await lead(shown.id, "ownerG");
    const update = (id: string) => `/dealer/${dealerG}/enquiries/${id}/status`;
    const close = { action: "CLOSE" };
    expect(await status("stranger", update(leadId), close)).toBe(403);
    expect(await status("ownerG", update(unknown), close)).toBe(404);
    expect(await status("joiner", update(leadId), close)).toBe(200);
    await expectTrail(
      "DEALER_LEAD_UPDATE",
      [stranger.id, "DENIED", leadId],
      [owner.id, "DENIED", unknown],
      [staff.id, "ALLOWED", leadId],
    );

    // The member's public ID: the actor's data export includes resourceId.
    const remove = (id: string) => `/dealer/${dealerG}/members/${id}/remove`;
    expect(await status("joiner", remove(owner.publicId), {})).toBe(403);
    expect(await status("ownerG", remove(unknown), {})).toBe(404);
    expect(await status("ownerG", remove(staff.publicId), {})).toBe(200);
    await expectTrail(
      "DEALER_MEMBER_REMOVE",
      [staff.id, "DENIED", owner.publicId],
      [owner.id, "DENIED", unknown],
      [owner.id, "ALLOWED", staff.publicId],
    );
  });

  it("reaches every open lead, past a lead closed between two pages", async () => {
    const buyers = Array.from({ length: 51 }, () => randomUUID());
    await db.user.createMany({
      data: buyers.map((id) => ({
        id,
        authIssuer: sessionIssuer,
        authProviderId: `dealer_${run}_buyer_${id}`,
        status: "ACTIVE" as const,
      })),
    });
    // Pairs share a timestamp, so the id has to break the tie.
    const start = Date.now() - 60_000;
    await db.enquiry.createMany({
      data: buyers.map((buyerUserId, i) => ({
        listingId: shown.id,
        buyerUserId,
        sellerUserId: users.ownerG!.id,
        message: "DEMO paged lead message.",
        contactPhone: "9000000001",
        consentVersion: "v1",
        consentedAt: new Date(),
        createdAt: new Date(start + Math.floor(i / 2) * 1000),
      })),
    });
    const newest = (
      await db.enquiry.findMany({
        where: { listingId: shown.id, status: "NEW" },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      })
    ).map((row) => row.id);
    expect(newest).toHaveLength(51);

    const first = await leadPage();
    const open = first.data.filter((row) => row.status !== "CLOSED");
    expect(open.map((row) => row.id)).toEqual(newest.slice(0, 50));
    expect(first.data.length).toBe(51); // Plus the lead closed above.
    expect(first.meta.nextCursor).toBe(newest[49]);

    // The cursor's own lead leaves the open set before the next page is read.
    expect(
      await status(
        "ownerG",
        `/dealer/${dealerG}/enquiries/${newest[49]}/status`,
        { action: "CLOSE" },
      ),
    ).toBe(200);
    const second = await leadPage(`?cursor=${first.meta.nextCursor}`);
    expect(second.data.map((row) => row.id)).toEqual([newest[50]]);
    expect(second.meta.nextCursor).toBeNull();

    const seen: string[] = [];
    let cursor: string | null | undefined;
    do {
      const next = await leadPage(
        `?limit=7${cursor ? `&cursor=${cursor}` : ""}`,
      );
      const rows = next.data.filter((row) => row.status !== "CLOSED");
      expect(rows.length).toBeLessThanOrEqual(7);
      seen.push(...rows.map((row) => row.id));
      cursor = next.meta.nextCursor;
    } while (cursor);
    expect(seen).toEqual(newest.filter((id) => id !== newest[49]));
    expect(
      await status("ownerG", `/dealer/${dealerG}/enquiries?limit=51`),
    ).toBe(400);

    // Another dealer's row must not even set a position.
    const { dealerId } = await db.dealerMember.findFirstOrThrow({
      where: { userId: users.ownerB!.id, active: true },
    });
    for (const [list, row] of [
      ["enquiries", newest[0]!],
      ["inventory", shown.id],
    ] as const)
      expect(
        await status("ownerB", `/dealer/${dealerId}/${list}?cursor=${row}`),
        list,
      ).toBe(404);
  });

  it("filters inventory by status and pages it newest first", async () => {
    const start = Date.now() - 3_600_000;
    for (let i = 0; i < 22; i++) {
      const id = randomUUID();
      await as("ownerG", (tx) =>
        tx.listing.create({
          data: {
            id,
            dealerId: dealerG,
            sellerUserId: users.ownerG!.id,
            slug: `demo-paged-${id}`,
            createdAt: new Date(start + Math.floor(i / 2) * 1000),
          },
        }),
      );
    }
    const ordered = await db.listing.findMany({
      where: { dealerId: dealerG },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    const ids = ordered.map((row) => row.id);
    const first = await inventoryPage();
    expect(first.items.map((item) => item.listingId)).toEqual(ids.slice(0, 20));
    const second = await inventoryPage(`?cursor=${first.nextCursor}`);
    expect(second.items.map((item) => item.listingId)).toEqual(ids.slice(20));
    expect(second.nextCursor).toBeNull();

    expect(
      (await inventoryPage("?status=PUBLISHED")).items.map(
        (item) => item.listingId,
      ),
    ).toEqual([shown.id]);
    const drafts = ids.filter((id) => id !== shown.id);
    const draftPage = await inventoryPage("?status=DRAFT");
    expect(draftPage.nextCursor).toBe(drafts[19]);
    const rest = await inventoryPage(`?status=DRAFT&cursor=${drafts[19]}`);
    expect(rest.items.map((item) => item.listingId)).toEqual(drafts.slice(20));
    // A cursor row outside the filter (sold or archived since) skips nothing.
    expect(ids[0]).toBe(shown.id);
    expect(
      (await inventoryPage(`?status=DRAFT&cursor=${shown.id}`)).items.map(
        (item) => item.listingId,
      ),
    ).toEqual(drafts.slice(0, 20));
    expect(
      await status("ownerG", `/dealer/${dealerG}/inventory?status=BOGUS`),
    ).toBe(400);
  });

  it("reaches every dealer, suspended ones too, in pages of at most 50", async () => {
    const made = Array.from({ length: 51 }, () => randomUUID());
    await db.dealerOrg.createMany({
      data: made.map((id, i) => ({
        id,
        displayName: "DEMO Paged Dealer",
        city: "DEMO City",
        status: i < 3 ? ("SUSPENDED" as const) : ("PENDING" as const),
        isDemo: true,
        createdAt: new Date("2000-01-01"),
      })),
    });
    const seen: string[] = [];
    let cursor: string | null | undefined,
      pages = 0;
    do {
      const next = await page(
        AdminDealerListResponse,
        "admin",
        `/admin/dealers${cursor ? `?cursor=${cursor}` : ""}`,
      );
      expect(next.data.length).toBeLessThanOrEqual(50);
      seen.push(...next.data.map((row) => row.dealerId));
      cursor = next.meta.nextCursor;
      pages++;
    } while (cursor);
    expect(pages).toBeGreaterThan(1);
    expect(seen).toHaveLength(await db.dealerOrg.count());
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toEqual(expect.arrayContaining(made));
    expect(await status("admin", "/admin/dealers?limit=51")).toBe(400);
  });

  it("accepts today's India date between 00:00 and 05:30 IST", async () => {
    // The latest past 20:00 UTC (01:30 IST next day): sessions last an hour.
    const evening = new Date();
    evening.setUTCHours(20, 0, 0, 0);
    if (evening > new Date()) evening.setUTCDate(evening.getUTCDate() - 1);
    const day = (offset: number) =>
      new Date(evening.getTime() + offset * 86_400_000)
        .toISOString()
        .slice(0, 10);
    vi.useFakeTimers({ toFake: ["Date"], now: evening });
    try {
      expect(
        (await decide(dealerG, { ...approval, verifiedOn: day(2) })).status,
      ).toBe(400);
      expect(
        (await decide(dealerG, { ...approval, verifiedOn: day(1) })).status,
      ).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    expect(
      (await db.dealerOrg.findUniqueOrThrow({ where: { id: dealerG } }))
        .verifiedAt,
    ).toEqual(new Date(day(1)));
  });
});
