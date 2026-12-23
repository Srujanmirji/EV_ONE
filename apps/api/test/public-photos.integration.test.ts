import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ModerationListingResponse,
  PublicListingDetailResponse,
  PublicProductDetailResponse,
} from "@evone/contracts";
import { createApp, API_PREFIX } from "../src/create-app.js";
import { loadConfig } from "../src/config/env.js";
import { mediaFixture } from "./media-fixture.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { db, databaseUrl, run } from "./support.js";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
type Status =
  "DRAFT" | "PENDING_REVIEW" | "PUBLISHED" | "REJECTED" | "ARCHIVED" | "SOLD";

let storage: Awaited<ReturnType<typeof mediaFixture>>;
/** real = r2 outside production; prod = r2 in production. */
let real: string, prod: string, localOff: string, disabled: string;
const apps: INestApplication[] = [];
const users: Record<string, string> = {};
const subject = (actor: string) => `photos_${run}_${actor}`;
let variantId: string;

async function start(env: NodeJS.ProcessEnv) {
  const config = loadConfig({
    DATABASE_URL: databaseUrl,
    REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    ...env,
  });
  // Startup accepts only HTTPS for r2; the in-process fixture speaks HTTP.
  if (config.media.mode === "r2")
    config.media = { ...config.media, endpoint: storage.endpoint };
  const app = await createApp({ db, config });
  apps.push(app);
  await app.listen(0, "127.0.0.1");
  return `${await app.getUrl()}/${API_PREFIX}`;
}

/** A sanitized object in storage and its asset row. */
async function asset(owner: string, objectKey?: string, ready = true) {
  const id = randomUUID();
  const key = objectKey ?? `ready/${id}/${randomUUID()}.webp`;
  storage.objects.set(`/local-media/${key}`, {
    body: Buffer.from(`synthetic ${id}`),
    type: "image/webp",
  });
  await db.mediaAsset.create({
    data: {
      id,
      ownerId: users[owner]!,
      contentType: "image/webp",
      sizeBytes: 12,
      status: ready ? "READY" : "PENDING",
      objectKey: ready ? key : null,
      expiresAt: new Date(Date.now() + 300000),
    },
  });
  return { id, key };
}

async function as<T>(actor: string, work: (tx: Tx) => Promise<T>) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${users[actor]!},true),set_config('evone.request_id',${randomUUID()},true)`;
    return work(tx);
  });
}

async function listing(
  status: Status,
  { owner = "seller", objectKey = undefined as string | undefined } = {},
) {
  const id = randomUUID(),
    slug = `demo-${id}`;
  const photo = await asset(owner, objectKey);
  const step = (actor: string, data: object) =>
    as(actor, async (tx) => {
      const { version } = await tx.listing.findUniqueOrThrow({ where: { id } });
      return tx.listing.update({
        where: { id },
        data: { ...data, version: version + 1 },
      });
    });
  await as(owner, (tx) =>
    tx.listing.create({ data: { id, sellerUserId: users[owner]!, slug } }),
  );
  await step(owner, {
    variantId,
    year: 2024,
    odometerKm: 123,
    city: "DEMO City",
    askingPricePaise: 25000000n,
    ownershipCount: 1,
    conditionNotes: "DEMO synthetic condition.",
  });
  const media = await as(owner, (tx) =>
    tx.listingMedia.create({
      data: {
        listingId: id,
        mediaAssetId: photo.id,
        position: 0,
        alt: "DEMO synthetic photo",
      },
    }),
  );
  if (status !== "DRAFT") await step(owner, { status: "PENDING_REVIEW" });
  if (!["DRAFT", "PENDING_REVIEW"].includes(status))
    await as("moderator", async (tx) => {
      const requestId = randomUUID();
      await tx.$queryRaw`SELECT set_config('evone.request_id',${requestId},true)`;
      const { version } = await tx.listing.findUniqueOrThrow({ where: { id } });
      await tx.listingReview.create({
        data: {
          listingId: id,
          listingVersion: version,
          reviewerId: users.moderator!,
          decision: status === "REJECTED" ? "REJECT" : "APPROVE",
          reason:
            status === "REJECTED" ? "DEMO synthetic rejection reason." : null,
          snapshot: {},
          requestId,
        },
      });
    });
  if (status === "ARCHIVED" || status === "SOLD") await step(owner, { status });
  return {
    id,
    slug,
    photoId: media.id,
    key: photo.key,
    path: `/used-evs/${slug}/photos/${media.id}`,
  };
}

async function product({
  active = true,
  isDemo = false,
  demoCategory = false,
  ready = true,
  key = undefined as string | undefined,
} = {}) {
  const photo = await asset("moderator", undefined, ready);
  const category = await db.productCategory.create({
    data: {
      name: "DEMO Photos",
      slug: `demo-photos-${randomUUID()}`,
      isDemo: demoCategory,
    },
  });
  const row = await db.product.create({
    data: {
      sku: `DEMO-${randomUUID()}`,
      slug: `demo-${randomUUID()}`,
      name: "DEMO accessory",
      description: "DEMO synthetic product.",
      categoryId: category.id,
      pricePaise: 100n,
      taxClass: "DEMO",
      active,
      isDemo,
      media: {
        create: {
          objectKey: key ?? photo.key,
          alt: "DEMO synthetic accessory",
          position: 0,
        },
      },
    },
    include: { media: true },
  });
  const photoId = row.media[0]!.id;
  return {
    slug: row.slug,
    photoId,
    path: `/products/${row.slug}/photos/${photoId}`,
  };
}

const status = async (base: string, path: string) =>
  (await fetch(base + path)).status;

beforeAll(async () => {
  storage = await mediaFixture();
  const roles = [
    ["seller", "USER"],
    ["suspended", "USER"],
    ["expired", "USER"],
    ["moderator", "MODERATOR"],
  ] as const;
  await seedSessions(db, ...roles.map(([name]) => subject(name)));
  const r2 = {
    ...storage.env,
    MEDIA_MODE: "r2",
    MEDIA_ENDPOINT: "https://r2.invalid",
  };
  real = await start({ ...sessionEnv, ...r2 });
  prod = await start({ NODE_ENV: "production", ...r2 });
  localOff = await start({ ...sessionEnv, ...storage.env });
  disabled = await start(sessionEnv);
  for (const [name, role] of roles)
    users[name] = (
      await db.user.create({
        data: {
          authIssuer: sessionIssuer,
          authProviderId: subject(name),
          status: "ACTIVE",
          // The moderator also sells, to prove own listings stay closed.
          roles: {
            create: [...new Set([role, "USER" as const])].map((value) => ({
              role: value,
              scopeType: "GLOBAL" as const,
            })),
          },
        },
      })
    ).id;
  const published = { isDemo: true, status: "PUBLISHED" as const };
  const brand = await db.brand.create({
    data: {
      name: "DEMO Photo Brand",
      slug: `demo-photo-${randomUUID()}`,
      ...published,
    },
  });
  const model = await db.evModel.create({
    data: {
      brandId: brand.id,
      name: "DEMO Photo Model",
      slug: "demo-model",
      vehicleType: "CAR",
      ...published,
    },
  });
  variantId = (
    await db.evVariant.create({
      data: {
        modelId: model.id,
        name: "DEMO Photo Variant",
        slug: "demo-variant",
        ...published,
      },
    })
  ).id;
});

afterAll(async () => {
  for (const app of apps) await app.close();
  await storage.close();
  await db.$disconnect();
});

const noLeak = (text: string) => {
  expect(text).not.toContain("quarantine");
  expect(text).not.toContain("objectKey");
  expect(text).not.toContain("ready/");
};

describe("used EV photos", () => {
  it("serves the sanitized photo of a published listing", async () => {
    const item = await listing("PUBLISHED");
    const detail = await (await fetch(`${real}/used-evs/${item.slug}`)).text();
    noLeak(detail);
    expect(
      PublicListingDetailResponse.parse(JSON.parse(detail)).data.media[0],
    ).toMatchObject({ previewPath: `/${API_PREFIX}${item.path}` });

    const photo = await fetch(real + item.path);
    expect(photo.status).toBe(200);
    expect(photo.headers.get("content-type")).toBe("image/webp");
    expect(photo.headers.get("cache-control")).toBe("private, no-store");
    expect(photo.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await photo.text()).toMatch(/^synthetic /);

    // Demo data stays out of production; local storage stays opt-in.
    expect(await status(prod, item.path)).toBe(404);
    expect(await status(localOff, item.path)).toBe(404);
    expect(await status(disabled, item.path)).toBe(404);
  });

  it.each(["DRAFT", "PENDING_REVIEW", "REJECTED", "ARCHIVED", "SOLD"] as const)(
    "denies a %s listing",
    async (state) => {
      const item = await listing(state);
      expect(await status(real, item.path)).toBe(404);
    },
  );

  it("denies suspended sellers and expired grants", async () => {
    const suspended = await listing("PUBLISHED", { owner: "suspended" });
    const expired = await listing("PUBLISHED", { owner: "expired" });
    expect(await status(real, suspended.path)).toBe(200);
    expect(await status(real, expired.path)).toBe(200);
    await db.user.update({
      where: { id: users.suspended! },
      data: { status: "SUSPENDED" },
    });
    await db.roleAssignment.updateMany({
      where: { userId: users.expired! },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await status(real, suspended.path)).toBe(404);
    expect(await status(real, expired.path)).toBe(404);
  });

  it("denies another listing's photo and unprocessed or foreign objects", async () => {
    const published = await listing("PUBLISHED");
    const draft = await listing("DRAFT");
    expect(
      await status(real, `/used-evs/${published.slug}/photos/${draft.photoId}`),
    ).toBe(404);
    for (const objectKey of [
      `quarantine/${users.seller}/${randomUUID()}`,
      `ready/${randomUUID()}/${randomUUID()}.webp`,
    ]) {
      const item = await listing("PUBLISHED", { objectKey });
      expect(await status(real, item.path)).toBe(404);
      const detail = await (
        await fetch(`${real}/used-evs/${item.slug}`)
      ).text();
      expect(detail).not.toContain("previewPath");
      noLeak(detail);
    }
  });

  it("reports a storage outage without details", async () => {
    const item = await listing("PUBLISHED");
    storage.fail(true);
    const response = await fetch(real + item.path);
    storage.fail(false);
    expect(response.status).toBe(503);
    noLeak(await response.text());
  });
});

describe("accessory photos", () => {
  it("serves an active real product's photo, in production too", async () => {
    const item = await product();
    for (const base of [real, prod]) {
      const detail = await (
        await fetch(`${base}/products/${item.slug}`)
      ).text();
      noLeak(detail);
      expect(
        PublicProductDetailResponse.parse(JSON.parse(detail)).data.photos,
      ).toEqual([
        {
          id: item.photoId,
          alt: "DEMO synthetic accessory",
          previewPath: `/${API_PREFIX}${item.path}`,
        },
      ]);
      const photo = await fetch(base + item.path);
      expect(photo.status).toBe(200);
      expect(photo.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(await status(localOff, item.path)).toBe(404);
    expect(await status(disabled, item.path)).toBe(404);
  });

  it("denies inactive and, in production, demo products and categories", async () => {
    expect(await status(real, (await product({ active: false })).path)).toBe(
      404,
    );
    for (const item of [
      await product({ isDemo: true }),
      await product({ demoCategory: true }),
    ]) {
      expect(await status(real, item.path)).toBe(200);
      expect(await status(prod, item.path)).toBe(404);
    }
  });

  it("denies another product's photo and unprocessed or foreign objects", async () => {
    const item = await product();
    const hidden = await product({ active: false });
    expect(
      await status(real, `/products/${item.slug}/photos/${hidden.photoId}`),
    ).toBe(404);
    for (const options of [
      { ready: false },
      { key: `quarantine/${users.moderator}/${randomUUID()}` },
      { key: `ready/${randomUUID()}/${randomUUID()}.webp` },
    ])
      expect(await status(real, (await product(options)).path)).toBe(404);
    expect(await status(real, `/products/${item.slug}/photos/nope`)).toBe(400);
  });
});

describe("moderator previews", () => {
  const review = (base: string, id: string, actor?: string) =>
    fetch(`${base}/admin/listings/${id}`, {
      headers: actor ? sessionHeaders(subject(actor)) : {},
    });

  it("gives a moderator working links to sanitized photos only", async () => {
    const item = await listing("PENDING_REVIEW");
    const response = await review(real, item.id, "moderator");
    expect(response.status).toBe(200);
    const { data } = ModerationListingResponse.parse(await response.json());
    const url = data.previewUrls![0]!;
    expect(new URL(url).pathname).toBe(`/local-media/${item.key}`);
    expect(new URL(url).searchParams.get("X-Amz-Expires")).toBe("60");
    expect((await fetch(url)).status).toBe(200);

    const unsafe = await listing("PENDING_REVIEW", {
      objectKey: `quarantine/${users.seller}/${randomUUID()}`,
    });
    const body = await (await review(real, unsafe.id, "moderator")).text();
    expect(
      ModerationListingResponse.parse(JSON.parse(body)).data.previewUrls,
    ).toEqual([null]);
    expect(body).not.toContain("quarantine");
  });

  it("issues no link to anyone else or for a private listing", async () => {
    const item = await listing("PENDING_REVIEW");
    const draft = await listing("DRAFT");
    const own = await listing("PENDING_REVIEW", { owner: "moderator" });
    for (const [response, expected] of [
      [await review(real, item.id), 401],
      [await review(real, item.id, "seller"), 403],
      [await review(real, draft.id, "moderator"), 404],
      [await review(real, own.id, "moderator"), 404],
    ] as const) {
      expect(response.status).toBe(expected);
      expect(await response.text()).not.toContain("X-Amz");
    }
    const off = await review(disabled, item.id, "moderator");
    expect(off.status).toBe(200);
    expect(await off.text()).not.toContain("previewUrls");
  });
});
