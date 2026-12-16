import { randomUUID } from "node:crypto";
import {
  PublicDealerProfileResponse,
  PublicListingDetailResponse,
  PublicListingListResponse,
  PublicSellerProfileResponse,
} from "@evone/contracts";
import { afterAll, beforeAll, expect, it } from "vitest";
import { sessionIssuer } from "./session-fixture.js";
import { db, run, startApi } from "./support.js";

let api: Awaited<ReturnType<typeof startApi>>;
let variantId: string;
let brandSlug: string;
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

async function published(dealerId: string | null = null) {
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
      data: {
        id,
        dealerId,
        sellerUserId: users.seller!,
        slug: `demo-profile-${id}`,
      },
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

async function dealer(
  status: "PENDING" | "APPROVED" | "SUSPENDED" = "APPROVED",
  verifiedUntil = new Date(Date.now() + 86_400_000),
) {
  const { id } = await db.dealerOrg.create({
    data: {
      displayName: "DEMO Fictional Motors",
      city: "DEMO City",
      status,
      verifiedScope: "DEMO trading name and premises",
      verifiedAt: new Date("2026-01-10"),
      verifiedUntil,
      members: { create: { userId: users.seller! } },
    },
  });
  return id;
}

const detail = async (id: string) => {
  const res = await api.get(`/used-evs/demo-profile-${id}`);
  expect(res.status).toBe(200);
  return PublicListingDetailResponse.parse(await res.json()).data;
};
const sellerProfile = async (id: string) => {
  const res = await api.get(`/sellers/${id}`);
  expect(res.status).toBe(200);
  const text = await res.text();
  return {
    text,
    data: PublicSellerProfileResponse.parse(JSON.parse(text)).data,
  };
};
const dealerProfile = async (id: string) => {
  const res = await api.get(`/dealers/${id}`);
  expect(res.status).toBe(200);
  return PublicDealerProfileResponse.parse(await res.json()).data;
};

beforeAll(async () => {
  api = await startApi("test");
  for (const [name, roles] of [
    ["seller", ["USER"]],
    ["moderator", ["MODERATOR"]],
    ["stranger", ["USER"]],
  ] as const) {
    users[name] = (
      await db.user.create({
        data: {
          authIssuer: sessionIssuer,
          authProviderId: `profile_${run}_${name}`,
          status: "ACTIVE",
          roles: {
            create: roles.map((role) => ({ role, scopeType: "GLOBAL" })),
          },
        },
      })
    ).id;
  }
  brandSlug = `zzz-profile-${run}`;
  const brand = await db.brand.create({
    data: {
      name: `ZZZ DEMO Profile ${run}`,
      slug: brandSlug,
      status: "PUBLISHED",
    },
  });
  const model = await db.evModel.create({
    data: {
      brandId: brand.id,
      name: "ZZZ DEMO Profile Model",
      slug: brandSlug,
      vehicleType: "SCOOTER",
      status: "PUBLISHED",
    },
  });
  variantId = (
    await db.evVariant.create({
      data: {
        modelId: model.id,
        name: "DEMO Profile Variant",
        slug: brandSlug,
        status: "PUBLISHED",
      },
    })
  ).id;
});
afterAll(async () => {
  await api?.app.close();
  await db.$disconnect();
});

it("an individual listing links to a profile that never exposes the user id", async () => {
  const id = await published();
  const listing = await detail(id);
  expect(listing.sellerType).toBe("INDIVIDUAL_OWNER");
  expect(listing.sellerProfile.kind).toBe("SELLER");
  expect(listing.sellerProfile.id).not.toBe(users.seller);
  const { text, data } = await sellerProfile(listing.sellerProfile.id);
  expect(data.listings.map((item) => item.id)).toContain(id);
  expect(text).not.toContain(users.seller);
  expect((await api.get(`/sellers/${users.seller}`)).status).toBe(404);
});

it("a dealer listing is labelled as dealer and stays off the personal profile", async () => {
  const personal = await published();
  const dealerId = await dealer();
  const id = await published(dealerId);
  expect(await detail(id)).toMatchObject({
    sellerType: "DEALER",
    sellerProfile: { kind: "DEALER", id: dealerId },
  });
  const { data } = await sellerProfile(
    (await detail(personal)).sellerProfile.id,
  );
  expect(data.listings.map((item) => item.id)).not.toContain(id);
  expect(await dealerProfile(dealerId)).toMatchObject({
    name: "DEMO Fictional Motors",
    verification: {
      scope: "DEMO trading name and premises",
      verifiedOn: "2026-01-10",
    },
    listings: [{ id, sellerType: "DEALER" }],
  });
});

it("drops the verified claim once it expires", async () => {
  const dealerId = await dealer("APPROVED", new Date(Date.now() - 1000));
  expect((await dealerProfile(dealerId)).verification).toBeNull();
});

it.each(["PENDING", "SUSPENDED"] as const)(
  "has no public profile for a %s dealer",
  async (status) => {
    expect((await api.get(`/dealers/${await dealer(status)}`)).status).toBe(
      404,
    );
  },
);

it("suspending a dealer hides its profile, listing pages and search results", async () => {
  const dealerId = await dealer();
  const id = await published(dealerId);
  const search = async () => {
    const res = await api.get(`/listings?brandSlug=${brandSlug}&limit=50`);
    return PublicListingListResponse.parse(await res.json()).data.map(
      (item) => item.id,
    );
  };
  expect(await search()).toContain(id);
  await db.dealerOrg.update({
    where: { id: dealerId },
    data: { status: "SUSPENDED" },
  });
  expect(await search()).not.toContain(id);
  expect((await api.get(`/used-evs/demo-profile-${id}`)).status).toBe(404);
  expect((await api.get(`/dealers/${dealerId}`)).status).toBe(404);
});

it("a suspended seller has no profile", async () => {
  const id = await published();
  const profileId = (await detail(id)).sellerProfile.id;
  const status = (value: "ACTIVE" | "SUSPENDED") =>
    db.user.update({ where: { id: users.seller }, data: { status: value } });
  await status("SUSPENDED");
  try {
    expect((await api.get(`/sellers/${profileId}`)).status).toBe(404);
  } finally {
    await status("ACTIVE");
  }
});

it("rejects malformed ids", async () => {
  expect((await api.get("/sellers/nope")).status).toBe(400);
  expect((await api.get("/dealers/nope")).status).toBe(400);
});

it("the database refuses a dealer the seller does not belong to", async () => {
  const { id: foreign } = await db.dealerOrg.create({
    data: { displayName: "DEMO Other Motors", city: "DEMO City" },
  });
  await expect(published(foreign)).rejects.toThrow();
});

it("the database refuses moving a published listing under a dealer", async () => {
  const dealerId = await dealer();
  const id = await published();
  await expect(
    as("seller", (tx) =>
      tx.listing.update({ where: { id }, data: { dealerId } }),
    ),
  ).rejects.toThrow();
});

it("the database refuses an approved dealer with no verification record", async () => {
  await expect(
    db.dealerOrg.create({
      data: {
        displayName: "DEMO Unchecked Motors",
        city: "DEMO City",
        status: "APPROVED",
      },
    }),
  ).rejects.toThrow();
});

it("removing a member hides their listings for that dealer", async () => {
  const dealerId = await dealer();
  const id = await published(dealerId);
  await db.dealerMember.updateMany({
    where: { dealerId },
    data: { active: false },
  });
  expect((await api.get(`/used-evs/demo-profile-${id}`)).status).toBe(404);
  expect((await dealerProfile(dealerId)).listings).toEqual([]);
});

it("the database refuses publishing for a dealer suspended after the draft was made", async () => {
  const dealerId = await dealer();
  const id = await published(dealerId);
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
  await move("DRAFT");
  await move("PENDING_REVIEW");
  await db.dealerOrg.update({
    where: { id: dealerId },
    data: { status: "SUSPENDED" },
  });
  const { version } = await db.listing.findUniqueOrThrow({ where: { id } });
  await expect(
    as("moderator", (tx, requestId) =>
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
    ),
  ).rejects.toThrow(/approved dealer/);
});
