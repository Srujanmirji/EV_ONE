import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, run } from "./support.js";

let categoryId: string;
let variantId: string;
let userId: string;

const product = (
  overrides: { sku?: string; slug?: string; pricePaise?: bigint } = {},
) => {
  const id = randomUUID();
  return db.product.create({
    data: {
      sku: `DEMO-${id}`,
      slug: `demo-product-${id}`,
      name: "DEMO cable",
      description: "DEMO synthetic product.",
      categoryId,
      pricePaise: 49900n,
      taxClass: "DEMO",
      isDemo: true,
      ...overrides,
    },
  });
};

beforeAll(async () => {
  categoryId = (
    await db.productCategory.create({
      data: {
        name: "DEMO Charging",
        slug: `demo-charging-${randomUUID()}`,
        isDemo: true,
      },
    })
  ).id;
  userId = (
    await db.user.create({
      data: {
        authIssuer: "urn:evone:test",
        authProviderId: `product_${run}`,
        status: "ACTIVE",
      },
    })
  ).id;
  const brand = await db.brand.create({
    data: {
      name: "ZZZ DEMO Product Brand",
      slug: `demo-product-${randomUUID()}`,
      isDemo: true,
    },
  });
  const model = await db.evModel.create({
    data: {
      brandId: brand.id,
      name: "ZZZ DEMO Product Model",
      slug: "demo-model",
      vehicleType: "SCOOTER",
      isDemo: true,
    },
  });
  variantId = (
    await db.evVariant.create({
      data: {
        modelId: model.id,
        name: "DEMO Product Variant",
        slug: "demo-variant",
        isDemo: true,
      },
    })
  ).id;
});
afterAll(() => db.$disconnect());

describe("products", () => {
  it("start inactive", async () => {
    expect((await product()).active).toBe(false);
  });

  it("need a unique SKU and slug", async () => {
    const first = await product();
    await expect(product({ sku: first.sku })).rejects.toThrow();
    await expect(product({ slug: first.slug })).rejects.toThrow();
  });

  it.each([0n, -1n])("refuse a price of %s paise", async (pricePaise) => {
    await expect(product({ pricePaise })).rejects.toThrow();
  });

  it.each(["name", "sku", "taxClass"])("refuse a blank %s", async (field) => {
    const row = await product();
    await expect(
      db.product.update({ where: { id: row.id }, data: { [field]: "   " } }),
    ).rejects.toThrow();
  });

  it("keep their category from being deleted", async () => {
    await product();
    await expect(
      db.productCategory.delete({ where: { id: categoryId } }),
    ).rejects.toThrow();
  });
});

describe("categories", () => {
  it("cannot be their own parent", async () => {
    await expect(
      db.productCategory.update({
        where: { id: categoryId },
        data: { parentId: categoryId },
      }),
    ).rejects.toThrow();
  });
});

describe("inventory", () => {
  const stock = async (onHand: number, reserved: number) =>
    db.inventory.create({
      data: { productId: (await product()).id, onHand, reserved },
    });

  it.each([
    [0, 0],
    [5, 5],
    [5, 2],
  ])("allows on hand %i, reserved %i", async (onHand, reserved) => {
    await expect(stock(onHand, reserved)).resolves.toMatchObject({
      version: 1,
    });
  });

  it.each([
    [-1, 0],
    [5, -1],
    [5, 6],
  ])("refuses on hand %i, reserved %i", async (onHand, reserved) => {
    await expect(stock(onHand, reserved)).rejects.toThrow();
  });

  it("lets only one of two concurrent buyers reserve the last unit", async () => {
    const { productId } = await stock(1, 0);
    const reserve = () =>
      db.inventory.update({
        where: { productId },
        data: { reserved: { increment: 1 } },
      });
    const results = await Promise.allSettled([reserve(), reserve()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("is one row per product", async () => {
    const { productId } = await stock(1, 0);
    await expect(
      db.inventory.create({ data: { productId } }),
    ).rejects.toThrow();
  });
});

describe("compatibility", () => {
  const link = async (data: {
    status?: "CONFIRMED" | "UNCONFIRMED" | "INCOMPATIBLE";
    validatedById?: string;
    validatedAt?: Date;
  }) =>
    db.productCompatibility.create({
      data: { productId: (await product()).id, variantId, ...data },
    });

  it("is unconfirmed unless someone says otherwise", async () => {
    expect((await link({})).status).toBe("UNCONFIRMED");
  });

  it.each(["CONFIRMED", "INCOMPATIBLE"] as const)(
    "accepts %s with a validator and a date",
    async (status) => {
      await expect(
        link({ status, validatedById: userId, validatedAt: new Date() }),
      ).resolves.toMatchObject({ status });
    },
  );

  it.each([
    ["CONFIRMED", "no validator", false, true],
    ["CONFIRMED", "no date", true, false],
    ["INCOMPATIBLE", "nothing", false, false],
    ["UNCONFIRMED", "a validator", true, true],
  ] as const)("refuses %s with %s", async (status, _, who, when) => {
    await expect(
      link({
        status,
        ...(who ? { validatedById: userId } : {}),
        ...(when ? { validatedAt: new Date() } : {}),
      }),
    ).rejects.toThrow();
  });

  it("cannot be moved to a product or variant nobody validated", async () => {
    const row = await link({
      status: "CONFIRMED",
      validatedById: userId,
      validatedAt: new Date(),
    });
    const { modelId } = await db.evVariant.findUniqueOrThrow({
      where: { id: variantId },
    });
    const other = await db.evVariant.create({
      data: {
        modelId,
        name: "DEMO Unchecked Variant",
        slug: `demo-${randomUUID()}`,
        isDemo: true,
      },
    });
    await expect(
      db.productCompatibility.update({
        where: { id: row.id },
        data: { variantId: other.id },
      }),
    ).rejects.toThrow();
    const otherProduct = (await product()).id;
    await expect(
      db.productCompatibility.update({
        where: { id: row.id },
        data: { productId: otherProduct },
      }),
    ).rejects.toThrow();
  });

  it("is one row per product and variant", async () => {
    const { productId } = await link({});
    await expect(
      db.productCompatibility.create({ data: { productId, variantId } }),
    ).rejects.toThrow();
  });
});

describe("media", () => {
  const photo = (
    productId: string,
    position: number,
    alt = "DEMO cable photo",
  ) =>
    db.productMedia.create({
      data: {
        productId,
        position,
        alt,
        objectKey: `demo/${randomUUID()}.webp`,
      },
    });

  it("has one photo per position", async () => {
    const { id } = await product();
    await photo(id, 0);
    await expect(photo(id, 0)).rejects.toThrow();
  });

  it("refuses a negative position or blank alt text", async () => {
    const { id } = await product();
    await expect(photo(id, -1)).rejects.toThrow();
    await expect(photo(id, 1, "  ")).rejects.toThrow();
  });
});
