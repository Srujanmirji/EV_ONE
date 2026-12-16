import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PublicProductDetailResponse,
  PublicProductListResponse,
} from "@evone/contracts";
import { createApp, API_PREFIX } from "../src/create-app.js";
import { loadConfig } from "../src/config/env.js";
import { PublicProductRepository } from "../src/marketplace/public-product.repository.js";
import { db, databaseUrl, run } from "./support.js";

let app: INestApplication, base: string, category: string, categoryId: string;
let variantId: string, otherVariantId: string, draftVariantId: string;
let adminId: string;
const ids: Record<string, string> = {};

const get = (query: Record<string, string>) =>
  fetch(`${base}?${new URLSearchParams(query).toString()}`);
async function list(query: Record<string, string> = {}) {
  const res = await get({ category, ...query });
  expect(res.status).toBe(200);
  return PublicProductListResponse.parse(await res.json()).data;
}

async function product(
  key: string,
  options: {
    active?: boolean;
    onHand?: number;
    reserved?: number;
    link?: ["CONFIRMED" | "UNCONFIRMED" | "INCOMPATIBLE", string];
    notes?: string;
  } = {},
) {
  const { active = true, onHand = 5, reserved = 0, link, notes } = options;
  const row = await db.product.create({
    data: {
      sku: `DEMO-${randomUUID()}`,
      slug: `demo-${randomUUID()}`,
      name: `DEMO ${key}`,
      description: "DEMO synthetic product.",
      categoryId,
      pricePaise: 149950n,
      taxClass: "DEMO",
      active,
      isDemo: true,
      inventory: { create: { onHand, reserved } },
      ...(link
        ? {
            compatibility: {
              create: {
                variantId: link[1],
                status: link[0],
                notes: notes ?? null,
                ...(link[0] === "UNCONFIRMED"
                  ? {}
                  : { validatedById: adminId, validatedAt: new Date() }),
              },
            },
          }
        : {}),
    },
  });
  ids[key] = row.id;
}

beforeAll(async () => {
  app = await createApp({
    db,
    config: loadConfig({
      DATABASE_URL: databaseUrl,
      REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    }),
  });
  await app.listen(0, "127.0.0.1");
  base = `${await app.getUrl()}/${API_PREFIX}/products`;
  adminId = (
    await db.user.create({
      data: {
        authIssuer: "urn:evone:test",
        authProviderId: `public_products_${run}`,
      },
    })
  ).id;
  category = `demo-public-${randomUUID()}`;
  categoryId = (
    await db.productCategory.create({
      data: { name: "DEMO Public", slug: category, isDemo: true },
    })
  ).id;
  const brand = await db.brand.create({
    data: {
      name: `DEMO Public Brand ${run}`,
      slug: `demo-public-${randomUUID()}`,
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  const model = await db.evModel.create({
    data: {
      brandId: brand.id,
      name: "DEMO Public Model",
      slug: "demo-model",
      vehicleType: "SCOOTER",
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  const variant = async (name: string, published = true) =>
    (
      await db.evVariant.create({
        data: {
          modelId: model.id,
          name,
          slug: `demo-${randomUUID()}`,
          isDemo: true,
          ...(published ? { status: "PUBLISHED" as const } : {}),
        },
      })
    ).id;
  variantId = await variant("DEMO Mine");
  otherVariantId = await variant("DEMO Other");
  draftVariantId = await variant("DEMO Draft", false);
  await product("confirmed", { link: ["CONFIRMED", variantId] });
  await product("unconfirmed", { link: ["UNCONFIRMED", variantId] });
  await product("incompatible", { link: ["INCOMPATIBLE", variantId] });
  await product("unlinked");
  await product("conditional", {
    link: ["CONFIRMED", variantId],
    notes: "DEMO internal note: only with an adapter",
  });
  await product("confirmedElsewhere", { link: ["CONFIRMED", otherVariantId] });
  await product("hidden", { active: false, link: ["CONFIRMED", variantId] });
  await product("soldOut", { onHand: 3, reserved: 3 });
});
afterAll(async () => {
  await app?.close();
  await db.$disconnect();
});

const fitById = async () =>
  Object.fromEntries(
    (await list({ variantId, limit: "48" })).products.map((p) => [p.id, p.fit]),
  );

describe("no false compatibility claims", () => {
  it("makes no claim at all until a vehicle is chosen", async () => {
    const { products } = await list();
    expect(products).not.toHaveLength(0);
    expect(products.every((p) => p.fit === null)).toBe(true);
  });

  it("says confirmed only for a confirmed link to that exact variant", async () => {
    const fit = await fitById();
    expect(fit[ids.confirmed!]).toBe("CONFIRMED");
    expect(fit[ids.unconfirmed!]).toBe("NOT_CHECKED");
    expect(fit[ids.unlinked!]).toBe("NOT_CHECKED");
    expect(fit[ids.confirmedElsewhere!]).toBe("NOT_CHECKED");
  });

  it("does not show a confirmation that carries conditions as a plain fit", async () => {
    expect((await fitById())[ids.conditional!]).toBe("NOT_CHECKED");
  });

  it("leaves out products marked as not fitting that vehicle", async () => {
    expect(await fitById()).not.toHaveProperty(ids.incompatible!);
  });

  it("refuses a vehicle that is not published, or does not exist", async () => {
    expect((await get({ variantId: draftVariantId })).status).toBe(400);
    expect((await get({ variantId: randomUUID() })).status).toBe(400);
  });

  it("offers only published vehicles as filters", async () => {
    const offered = (await list()).vehicles.map((v) => v.id);
    expect(offered).not.toContain(draftVariantId);
  });
});

describe("what the public sees", () => {
  it("hides inactive products", async () => {
    expect((await list()).products.map((p) => p.id)).not.toContain(ids.hidden);
  });

  it("says whether it is in stock, without counts or internal fields", async () => {
    const res = await get({ category });
    const body = await res.text();
    for (const secret of ["onHand", "reserved", "sku", "taxClass", "internal"])
      expect(body).not.toContain(secret);
    const { products } = await list();
    expect(products.find((p) => p.id === ids.soldOut)?.inStock).toBe(false);
    expect(products.find((p) => p.id === ids.unlinked)?.inStock).toBe(true);
  });

  it("pages without repeating or dropping products", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: PublicProductListResponse["data"] = await list({
        limit: "2",
        ...(cursor ? { cursor } : {}),
      });
      seen.push(...page.products.map((p) => p.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect([...seen].sort()).toEqual(
      Object.entries(ids)
        .filter(([key]) => key !== "hidden")
        .map(([, id]) => id)
        .sort(),
    );
  });

  it("returns nothing for an unknown category and 400 for a bad query", async () => {
    expect((await list({ category: "demo-nope" })).products).toEqual([]);
    expect((await get({ limit: "500" })).status).toBe(400);
  });

  it("shows no demo products or vehicles in production", async () => {
    const repo = new PublicProductRepository(db, {
      NODE_ENV: "production",
    } as never);
    const data = await repo.list({ category, limit: 12 });
    expect(data.products).toEqual([]);
    expect(data.categories.map((c) => c.slug)).not.toContain(category);
    await expect(repo.list({ variantId, limit: 12 })).rejects.toThrow();
  });
});

describe("product detail and compatibility checker", () => {
  const detail = async (key: string, variant?: string) => {
    const { slug } = await db.product.findUniqueOrThrow({
      where: { id: ids[key]! },
    });
    return fetch(`${base}/${slug}${variant ? `?variantId=${variant}` : ""}`);
  };
  const fit = async (key: string, variant?: string) => {
    const res = await detail(key, variant);
    expect(res.status).toBe(200);
    return PublicProductDetailResponse.parse(await res.json()).data.fit;
  };

  it("gives no verdict until a vehicle is chosen", async () => {
    expect(await fit("confirmed")).toBeNull();
    expect(await fit("incompatible")).toBeNull();
  });

  it.each([
    ["confirmed", "CONFIRMED"],
    ["incompatible", "INCOMPATIBLE"],
    ["unconfirmed", "UNCONFIRMED"],
    ["unlinked", "UNCONFIRMED"],
    ["confirmedElsewhere", "UNCONFIRMED"],
    ["conditional", "UNCONFIRMED"],
  ])("%s is %s for the chosen vehicle", async (key, expected) => {
    expect(await fit(key, variantId)).toBe(expected);
  });

  it("is 404 for an inactive product and for an unknown slug", async () => {
    expect((await detail("hidden")).status).toBe(404);
    expect((await fetch(`${base}/demo-does-not-exist`)).status).toBe(404);
  });

  it("is 400 for a vehicle that is not published", async () => {
    expect((await detail("confirmed", draftVariantId)).status).toBe(400);
  });

  it("does not expose counts or internal fields", async () => {
    const body = await (await detail("conditional", variantId)).text();
    for (const secret of ["onHand", "reserved", "sku", "taxClass", "internal"])
      expect(body).not.toContain(secret);
  });

  it("does not exist in production while it is demo data", async () => {
    const { slug } = await db.product.findUniqueOrThrow({
      where: { id: ids.confirmed! },
    });
    const repo = new PublicProductRepository(db, {
      NODE_ENV: "production",
    } as never);
    await expect(repo.detail(slug, undefined)).rejects.toThrow(
      "Product not found",
    );
  });
});
