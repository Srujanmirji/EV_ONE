import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  AdminProductListResponse,
  AdminProductResponse,
  ProductCategoryResponse,
  ProductVariantListResponse,
  type AdminProduct,
  type ProductFields,
} from "@evone/contracts";
import { createApp, API_PREFIX } from "../src/create-app.js";
import { loadConfig } from "../src/config/env.js";
import { MediaStorage } from "../src/media/storage.js";
import { mediaFixture } from "./media-fixture.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { db, databaseUrl, run } from "./support.js";

let app: INestApplication, base: string, categoryId: string, variantId: string;
// A second app with photo storage on; `app` keeps it off.
let media: INestApplication, mediaBase: string;
let storage: Awaited<ReturnType<typeof mediaFixture>>;
const users: Record<string, string> = {};
const subject = (actor: string) => `product_admin_${run}_${actor}`;
const call = (path: string, body?: unknown, actor = "admin", at = base) =>
  fetch(at + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...sessionHeaders(subject(actor)),
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const fields = (overrides: Partial<ProductFields> = {}): ProductFields => {
  const id = randomUUID();
  return {
    sku: `DEMO-${id}`,
    slug: `demo-${id}`,
    name: "DEMO cable",
    description: "DEMO synthetic product.",
    categoryId,
    pricePaise: "49900",
    taxClass: "DEMO",
    active: false,
    ...overrides,
  };
};
async function create(overrides: Partial<ProductFields> = {}) {
  const res = await call("/products", { fields: fields(overrides) });
  expect(res.status).toBe(200);
  return AdminProductResponse.parse(await res.json()).data;
}
const change = (row: AdminProduct, body: object, actor = "admin") =>
  call(`/products/${row.id}`, body, actor);
async function changed(row: AdminProduct, body: object) {
  const res = await change(row, body);
  expect(res.status).toBe(200);
  return AdminProductResponse.parse(await res.json()).data;
}
const listingFor = (owner: string, mediaAssetId?: string) =>
  db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${users[owner]!},true),set_config('evone.request_id',${randomUUID()},true)`;
    return tx.listing.create({
      data: {
        sellerUserId: users[owner]!,
        slug: `demo-${randomUUID()}`,
        ...(mediaAssetId
          ? {
              media: {
                create: { mediaAssetId, position: 0, alt: "DEMO private" },
              },
            }
          : {}),
      },
    });
  });
const asset = (owner = "admin", status: "READY" | "PENDING" = "READY") =>
  db.mediaAsset.create({
    data: {
      ownerId: users[owner]!,
      contentType: "image/webp",
      sizeBytes: 12,
      status,
      objectKey: status === "READY" ? `ready/demo-${randomUUID()}.webp` : null,
      expiresAt: new Date(Date.now() + 300000),
    },
  });

beforeAll(async () => {
  const actors = [
    ["admin", "ADMIN", true],
    ["other", "ADMIN", true],
    ["editor", "EDITOR", true],
    ["moderator", "MODERATOR", true],
    ["user", "USER", true],
    ["revoked", "ADMIN", false],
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
  base = `${await app.getUrl()}/${API_PREFIX}/admin`;
  storage = await mediaFixture();
  media = await createApp({
    db,
    config: loadConfig({
      ...sessionEnv,
      ...storage.env,
      DATABASE_URL: databaseUrl,
      REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    }),
  });
  await media.listen(0, "127.0.0.1");
  mediaBase = `${await media.getUrl()}/${API_PREFIX}/admin`;
  for (const [name, role, active] of actors) {
    users[name] = (
      await db.user.create({
        data: {
          authIssuer: sessionIssuer,
          authProviderId: subject(name),
          status: "ACTIVE",
          roles: { create: { role, scopeType: "GLOBAL", active } },
        },
      })
    ).id;
  }
  const res = await call("/product-categories", {
    name: "DEMO Charging",
    slug: `demo-admin-${randomUUID()}`,
  });
  expect(res.status).toBe(200);
  categoryId = ProductCategoryResponse.parse(await res.json()).data.id;
  const brand = await db.brand.create({
    data: {
      name: `ZZZ DEMO Admin Brand ${run}`,
      slug: `demo-admin-${randomUUID()}`,
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  const model = await db.evModel.create({
    data: {
      brandId: brand.id,
      name: "DEMO Admin Model",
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
        name: "DEMO Admin Variant",
        slug: "demo-variant",
        isDemo: true,
        status: "PUBLISHED",
      },
    })
  ).id;
});
afterAll(async () => {
  await app?.close();
  await media?.close();
  await storage?.close();
  await db.$disconnect();
});

describe("permission", () => {
  it.each(["editor", "moderator", "user", "revoked"])(
    "%s cannot read or write products",
    async (actor) => {
      const row = await create();
      expect((await call("/products", undefined, actor)).status).toBe(403);
      expect((await call(`/products/${row.id}`, undefined, actor)).status).toBe(
        403,
      );
      expect(
        (await call("/products", { fields: fields() }, actor)).status,
      ).toBe(403);
      expect(
        (await change(row, { action: "STOCK", version: 1, onHand: 9 }, actor))
          .status,
      ).toBe(403);
      expect(
        (await call("/product-variants?q=DEMO", undefined, actor)).status,
      ).toBe(403);
      expect(
        (
          await call(
            "/product-categories",
            { name: "DEMO no", slug: `demo-no-${randomUUID()}` },
            actor,
          )
        ).status,
      ).toBe(403);
    },
  );

  it("refuses an anonymous request", async () => {
    expect((await fetch(`${base}/products`)).status).toBe(401);
  });
});

describe("price and details", () => {
  it("creates a product with zero stock and lists it", async () => {
    const row = await create();
    expect(row.inventory).toEqual({ onHand: 0, reserved: 0, version: 1 });
    let cursor: string | null = null;
    const ids: string[] = [];
    do {
      const page: AdminProductListResponse["data"] =
        AdminProductListResponse.parse(
          await (
            await call(`/products${cursor ? `?cursor=${cursor}` : ""}`)
          ).json(),
        ).data;
      ids.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(ids).toContain(row.id);
  });

  it("edits the price and records who did it", async () => {
    const row = await create();
    const next = await changed(row, {
      action: "DETAILS",
      updatedAt: row.updatedAt,
      fields: { ...row.fields, pricePaise: "59900" },
    });
    expect(next.fields.pricePaise).toBe("59900");
    expect(
      await db.auditEvent.count({
        where: {
          resourceId: row.id,
          actorUserId: users.admin,
          action: "CATALOGUE_WRITE",
          outcome: "ALLOWED",
        },
      }),
    ).toBeGreaterThan(0);
  });

  it("refuses an edit made from a stale copy", async () => {
    const row = await create();
    await changed(row, {
      action: "DETAILS",
      updatedAt: row.updatedAt,
      fields: { ...row.fields, pricePaise: "59900" },
    });
    expect(
      (
        await change(row, {
          action: "DETAILS",
          updatedAt: row.updatedAt,
          fields: { ...row.fields, pricePaise: "100" },
        })
      ).status,
    ).toBe(409);
  });

  it("treats a NUL character as bad input, not an outage", async () => {
    expect(
      (await call("/products", { fields: fields({ name: "DEMO\u0000" }) }))
        .status,
    ).toBe(400);
    expect((await call("/product-variants?q=a%00")).status).toBe(400);
  });

  it.each(["0", "-5", "12.5", ""])("refuses a price of '%s'", async (price) => {
    expect(
      (await call("/products", { fields: fields({ pricePaise: price }) }))
        .status,
    ).toBe(400);
  });

  it("refuses a duplicate SKU and an unknown category", async () => {
    const row = await create();
    expect(
      (await call("/products", { fields: fields({ sku: row.fields.sku }) }))
        .status,
    ).toBe(409);
    expect(
      (
        await call("/products", {
          fields: fields({ categoryId: randomUUID() }),
        })
      ).status,
    ).toBe(409);
  });

  it("returns 404 for a product that does not exist", async () => {
    expect((await call(`/products/${randomUUID()}`)).status).toBe(404);
  });
});

describe("stock", () => {
  it("sets stock on hand and bumps the version", async () => {
    const row = await changed(await create(), {
      action: "STOCK",
      version: 1,
      onHand: 25,
    });
    expect(row.inventory).toEqual({ onHand: 25, reserved: 0, version: 2 });
  });

  it("refuses a stale version", async () => {
    const row = await create();
    await changed(row, { action: "STOCK", version: 1, onHand: 25 });
    expect(
      (await change(row, { action: "STOCK", version: 1, onHand: 3 })).status,
    ).toBe(409);
  });

  it("refuses to go below what buyers have reserved", async () => {
    const row = await create();
    await db.inventory.update({
      where: { productId: row.id },
      data: { onHand: 10, reserved: 4 },
    });
    const res = await change(row, { action: "STOCK", version: 1, onHand: 3 });
    expect(res.status).toBe(409);
    expect(JSON.stringify(await res.json())).toContain("4 are reserved");
  });

  it("repairs a product that has no inventory row", async () => {
    const row = await create();
    await db.inventory.delete({ where: { productId: row.id } });
    const next = await changed(row, { action: "STOCK", version: 1, onHand: 7 });
    expect(next.inventory.onHand).toBe(7);
  });

  it("refuses negative stock", async () => {
    expect(
      (
        await change(await create(), {
          action: "STOCK",
          version: 1,
          onHand: -1,
        })
      ).status,
    ).toBe(400);
  });
});

describe("compatibility", () => {
  const set = (
    status: string,
    notes: string | null = null,
    expected: { status: string; notes: string | null } | null = null,
  ) => ({
    action: "COMPATIBILITY",
    variantId,
    status,
    notes,
    expected,
  });

  it("refuses to overwrite a verdict the admin has not seen", async () => {
    const row = await changed(await create(), set("INCOMPATIBLE", "DEMO no"));
    expect((await change(row, set("CONFIRMED"))).status).toBe(409);
    expect(
      (
        await change(
          row,
          set("CONFIRMED", null, { status: "UNCONFIRMED", notes: null }),
        )
      ).status,
    ).toBe(409);
  });

  it("will not confirm a vehicle that is not published", async () => {
    const published = await db.evVariant.findUniqueOrThrow({
      where: { id: variantId },
    });
    const draft = await db.evVariant.create({
      data: {
        modelId: published.modelId,
        name: "DEMO Draft Variant",
        slug: `demo-draft-${randomUUID()}`,
        isDemo: true,
      },
    });
    expect(
      (
        await change(await create(), {
          ...set("CONFIRMED"),
          variantId: draft.id,
        })
      ).status,
    ).toBe(409);
  });

  it.each(["CONFIRMED", "INCOMPATIBLE"])(
    "%s records the signed-in admin as the validator",
    async (status) => {
      const row = await changed(await create(), set(status));
      expect(row.compatibility).toEqual([
        expect.objectContaining({ variantId, status }),
      ]);
      expect(
        await db.productCompatibility.findFirstOrThrow({
          where: { productId: row.id },
        }),
      ).toMatchObject({ validatedById: users.admin });
    },
  );

  it("going back to unconfirmed clears the validator and date", async () => {
    const row = await changed(await create(), set("CONFIRMED"));
    const next = await changed(
      row,
      set("UNCONFIRMED", null, { status: "CONFIRMED", notes: null }),
    );
    expect(next.compatibility).toEqual([
      expect.objectContaining({ status: "UNCONFIRMED", validatedAt: null }),
    ]);
  });

  it.each(["sku", "name"] as const)(
    "changing the %s withdraws earlier confirmations",
    async (field) => {
      const row = await changed(await create(), set("CONFIRMED"));
      const next = await changed(row, {
        action: "DETAILS",
        updatedAt: row.updatedAt,
        fields: { ...row.fields, [field]: `DEMO-other-${randomUUID()}` },
      });
      expect(next.compatibility).toEqual([
        expect.objectContaining({ status: "UNCONFIRMED", validatedAt: null }),
      ]);
    },
  );

  it("a price change keeps the confirmation", async () => {
    const row = await changed(await create(), set("CONFIRMED"));
    const next = await changed(row, {
      action: "DETAILS",
      updatedAt: row.updatedAt,
      fields: { ...row.fields, pricePaise: "59900" },
    });
    expect(next.compatibility[0]?.status).toBe("CONFIRMED");
  });

  it("does not let the client name the validator", async () => {
    expect(
      (
        await change(await create(), {
          ...set("CONFIRMED"),
          validatedById: users.other,
        })
      ).status,
    ).toBe(400);
  });

  it("refuses an unknown vehicle", async () => {
    expect(
      (
        await change(await create(), {
          ...set("CONFIRMED"),
          variantId: randomUUID(),
        })
      ).status,
    ).toBe(409);
  });

  it("finds vehicles by name", async () => {
    const res = await call(
      `/product-variants?q=${encodeURIComponent(`Admin Brand ${run}`)}`,
    );
    expect(res.status).toBe(200);
    expect(
      ProductVariantListResponse.parse(await res.json()).data.items,
    ).toEqual([
      {
        id: variantId,
        vehicle: `ZZZ DEMO Admin Brand ${run} DEMO Admin Model · DEMO Admin Variant`,
      },
    ]);
  });
});

describe("photos", () => {
  const add = async (
    owner = "admin",
    status: "READY" | "PENDING" = "READY",
  ) => ({
    action: "ADD_PHOTO",
    mediaAssetId: (await asset(owner, status)).id,
    alt: "DEMO cable, coiled",
  });

  it("adds and removes a photo, without exposing the storage key", async () => {
    const res = await change(await create(), await add());
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain("ready/");
    const row = AdminProductResponse.parse(JSON.parse(text)).data;
    expect(row.photos).toEqual([
      {
        id: expect.any(String) as string,
        alt: "DEMO cable, coiled",
        previewUrl: null,
      },
    ]);
    const next = await changed(row, {
      action: "REMOVE_PHOTO",
      photoId: row.photos[0]!.id,
    });
    expect(next.photos).toEqual([]);
  });

  it("refuses someone else's upload, and one that is not ready", async () => {
    const row = await create();
    expect((await change(row, await add("other"))).status).toBe(409);
    expect((await change(row, await add("admin", "PENDING"))).status).toBe(409);
  });

  it("refuses to attach the same upload twice", async () => {
    const body = await add();
    await changed(await create(), body);
    expect((await change(await create(), body)).status).toBe(409);
  });

  it("refuses an upload that is already a listing photo", async () => {
    const body = await add();
    await listingFor("admin", body.mediaAssetId);
    expect((await change(await create(), body)).status).toBe(409);
  });

  it("will not attach a product photo to a listing", async () => {
    const body = await add();
    await changed(await create(), body);
    const listing = await listingFor("user");
    await db.mediaAsset.update({
      where: { id: body.mediaAssetId },
      data: { ownerId: users.user! },
    });
    const res = await fetch(
      `${base.replace(/\/admin$/, "")}/listings/${listing.id}/media`,
      {
        method: "POST",
        headers: {
          ...sessionHeaders(subject("user")),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          version: listing.version,
          mediaAssetId: body.mediaAssetId,
          alt: "DEMO",
        }),
      },
    );
    expect(res.status).toBe(409);
  });

  it("stops at 12 photos", async () => {
    const row = await create();
    await db.productMedia.createMany({
      data: Array.from({ length: 12 }, (_, position) => ({
        productId: row.id,
        objectKey: `ready/demo-${randomUUID()}.webp`,
        alt: "DEMO",
        position,
      })),
    });
    expect((await change(row, await add())).status).toBe(409);
  });

  it("cannot remove another product's photo", async () => {
    const owner = await changed(await create(), await add());
    expect(
      (
        await change(await create(), {
          action: "REMOVE_PHOTO",
          photoId: owner.photos[0]!.id,
        })
      ).status,
    ).toBe(404);
  });

  describe("previews", () => {
    /** A product with one sanitized photo stored in the fixture bucket. */
    async function withPhoto() {
      const id = randomUUID();
      const objectKey = `ready/${id}/${randomUUID()}.webp`;
      await db.mediaAsset.create({
        data: {
          id,
          ownerId: users.admin!,
          contentType: "image/webp",
          sizeBytes: 4,
          status: "READY",
          objectKey,
          expiresAt: new Date(Date.now() + 300000),
        },
      });
      storage.objects.set(`/local-media/${objectKey}`, {
        body: Buffer.from("DEMO"),
        type: "image/webp",
      });
      const row = await changed(await create(), {
        action: "ADD_PHOTO",
        mediaAssetId: id,
        alt: "DEMO cable, coiled",
      });
      return { row, id, objectKey };
    }
    const read = async (productId: string, at = mediaBase) => {
      const res = await call(`/products/${productId}`, undefined, "admin", at);
      expect(res.status).toBe(200);
      return AdminProductResponse.parse(await res.json()).data.photos;
    };

    it("gives an admin a one-minute link to the sanitized photo", async () => {
      const { row, objectKey } = await withPhoto();
      const url = (await read(row.id))[0]!.previewUrl!;
      expect(new URL(url).pathname).toBe(`/local-media/${objectKey}`);
      expect(new URL(url).searchParams.get("X-Amz-Expires")).toBe("60");
      expect((await fetch(url)).status).toBe(200);
    });

    it("gives null when storage is off", async () => {
      const { row } = await withPhoto();
      expect((await read(row.id, base))[0]!.previewUrl).toBeNull();
    });

    it("gives null, not a failed request, when signing fails", async () => {
      const { row } = await withPhoto();
      const sign = vi
        .spyOn(media.get(MediaStorage), "readUrl")
        .mockRejectedValue(new Error("DEMO signing failure"));
      try {
        expect((await read(row.id))[0]!.previewUrl).toBeNull();
        expect(sign).toHaveBeenCalled();
      } finally {
        sign.mockRestore();
      }
    });

    it("never links a key that is not a READY asset's clean copy", async () => {
      const { row, id } = await withPhoto();
      await db.productMedia.create({
        data: {
          productId: row.id,
          objectKey: `quarantine/${users.admin}/${randomUUID()}`,
          alt: "DEMO unsafe",
          position: 1,
        },
      });
      await db.productMedia.create({
        data: {
          productId: row.id,
          objectKey: `ready/${id}/${randomUUID()}.webp`,
          alt: "DEMO stale",
          position: 2,
        },
      });
      const [safe, ...unsafe] = await read(row.id);
      expect(safe!.previewUrl).not.toBeNull();
      expect(unsafe.map((photo) => photo.previewUrl)).toEqual([null, null]);
    });

    it("issues no link to a non-admin", async () => {
      const { row } = await withPhoto();
      for (const actor of ["editor", "moderator", "user", "revoked"]) {
        const res = await call(
          `/products/${row.id}`,
          undefined,
          actor,
          mediaBase,
        );
        expect(res.status).toBe(403);
        expect(await res.text()).not.toContain("X-Amz");
      }
    });
  });
});
