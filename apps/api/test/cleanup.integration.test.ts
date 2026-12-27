import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { createDbClient } from "@evone/db";
import { workerPayments } from "../src/checkout/payment-config.js";
import { cleanup, cleanupStorage } from "../src/maintenance/cleanup.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const db = createDbClient(databaseUrl);
const HOUR = 3_600_000;
const run = randomUUID();

afterAll(async () => {
  await db.authRateLimit.deleteMany({ where: { key: { startsWith: run } } });
  await db.mediaAsset.deleteMany({ where: { owner: { authIssuer: run } } });
  await db.order.deleteMany({ where: { user: { authIssuer: run } } });
  await db.product.deleteMany({ where: { sku: run } });
  await db.productCategory.deleteMany({ where: { slug: run } });
  await db.user.deleteMany({ where: { authIssuer: run } });
  await db.authUser.deleteMany({ where: { id: run } });
  await db.$disconnect();
});

it("purges only idle limiter rows and abandoned uploads", async () => {
  const limit = (name: string, ageHours: number) =>
    db.authRateLimit.create({
      data: {
        id: randomUUID(),
        key: `${run}:${name}`,
        count: 1,
        lastRequest: BigInt(Date.now() - ageHours * HOUR),
      },
    });
  await limit("idle", 49);
  await limit("live", 25);

  const owner = await db.user.create({
    data: { authIssuer: run, authProviderId: run },
  });
  const asset = async (status: "PENDING" | "REJECTED", ageHours: number) => {
    const createdAt = new Date(Date.now() - ageHours * HOUR);
    const { id } = await db.mediaAsset.create({
      data: {
        ownerId: owner.id,
        contentType: "image/png",
        sizeBytes: 10,
        status,
        createdAt,
        expiresAt: new Date(createdAt.getTime() + 300_000),
      },
    });
    return id;
  };
  const abandoned = await asset("PENDING", 25);
  const stuck = await asset("PENDING", 26);
  const fresh = await asset("PENDING", 23);
  const rejected = await asset("REJECTED", 25);
  const remaining = async () =>
    (
      await db.mediaAsset.findMany({
        where: { ownerId: owner.id },
        select: { id: true },
      })
    )
      .map((row) => row.id)
      .sort();

  // Media off: rows stay.
  await cleanup(db, null);
  expect(await remaining()).toHaveLength(4);
  expect(
    await db.authRateLimit.findMany({
      where: { key: { startsWith: run } },
      select: { key: true },
    }),
  ).toEqual([{ key: `${run}:live` }]);

  const removed: string[] = [];
  await cleanup(db, {
    remove: (key) => {
      if (key.endsWith(stuck)) return Promise.reject(new Error("storage down"));
      removed.push(key);
      return Promise.resolve();
    },
  });
  expect(removed).toContain(`quarantine/${owner.id}/${abandoned}`);
  expect(await remaining()).toEqual([stuck, fresh, rejected].sort());
});

it("deletes expired sign-in sessions and keeps live ones", async () => {
  await db.authUser.create({
    data: { id: run, name: "Demo cleanup", email: `${run}@example.test` },
  });
  const session = (name: string, expiresInMs: number) =>
    db.authSession.create({
      data: {
        id: `${run}:${name}`,
        token: `${run}:${name}`,
        userId: run,
        expiresAt: new Date(Date.now() + expiresInMs),
      },
    });
  await session("expired", -60_000);
  await session("live", 60_000);

  await cleanup(db, null);

  expect(
    await db.authSession.findMany({
      where: { userId: run },
      select: { id: true },
    }),
  ).toEqual([{ id: `${run}:live` }]);
});

it("has no storage unless media is configured", () => {
  expect(cleanupStorage({})).toBeNull();
  expect(() => cleanupStorage({ MEDIA_MODE: "r2" })).toThrow("MEDIA_BUCKET");
  let caught: unknown;
  try {
    cleanupStorage({ MEDIA_MODE: "private-value" });
  } catch (error) {
    caught = error;
  }
  expect(caught).toMatchObject({ invalidKeys: ["MEDIA_MODE"] });
});

const buyer = () =>
  db.user.create({
    data: { authIssuer: run, authProviderId: randomUUID() },
  });
const orderData = (
  userId: string,
  status: "QUOTED" | "PENDING_PAYMENT" | "EXPIRED",
  expiresInHours: number,
) => ({
  userId,
  status,
  subtotalPaise: 100n,
  shippingPaise: 0n,
  taxIncludedPaise: 0n,
  totalPaise: 100n,
  rulesVersion: "draft-test",
  address: { name: "DEMO Buyer" },
  expiresAt: new Date(Date.now() + expiresInHours * HOUR),
});

it("deletes quotes a day after they expire, with their lines", async () => {
  const { id: userId } = await buyer();
  const category = await db.productCategory.create({
    data: { name: "DEMO cleanup", slug: run },
  });
  const product = await db.product.create({
    data: {
      sku: run,
      slug: run,
      name: "DEMO cleanup product",
      description: "DEMO synthetic product.",
      categoryId: category.id,
      pricePaise: 100n,
      taxClass: "DEMO",
      isDemo: true,
    },
  });
  const made = async (status: "QUOTED" | "EXPIRED", hours: number) =>
    (
      await db.order.create({
        data: {
          ...orderData(userId, status, hours),
          lines: {
            create: {
              productId: product.id,
              sku: run,
              name: "DEMO cleanup product",
              taxClass: "DEMO",
              taxRateBps: 0,
              quantity: 1,
              unitPricePaise: 100n,
              lineTotalPaise: 100n,
            },
          },
        },
      })
    ).id;
  const stale = await made("QUOTED", -25);
  const recent = await made("QUOTED", -23);
  const live = await made("QUOTED", 1);
  const closed = await made("EXPIRED", -25);

  await cleanup(db, null);

  const left = await db.order.findMany({
    where: { userId },
    select: { id: true },
  });
  expect(left.map((row) => row.id).sort()).toEqual(
    [recent, live, closed].sort(),
  );
  expect(await db.orderLine.count({ where: { orderId: stale } })).toBe(0);
});

it("still expires other holds behind a full batch it cannot ask about", async () => {
  const { id: userId } = await buyer();
  // Ids that sort around the batch of 100: all stuck ones come first.
  const id = (first: string, n: number) =>
    `${first}${run.slice(1, 8)}-0000-4000-8000-${String(n).padStart(12, "0")}`;
  await db.order.createMany({
    data: Array.from({ length: 101 }, (_, n) => ({
      ...orderData(userId, "PENDING_PAYMENT", -1),
      id: id(n < 100 ? "0" : "f", n),
      providerOrderId: `${n < 100 ? "stuck" : "fine"}_${run}_${n}`,
    })),
  });
  const provider = {
    name: "fake" as const,
    keyId: null,
    createOrder: () => Promise.reject(new Error("unused")),
    refunds: () => Promise.resolve([]),
    refund: () => Promise.reject(new Error("unused")),
    payments: (orderId: string) =>
      orderId.startsWith("stuck")
        ? Promise.reject(new Error("down"))
        : Promise.resolve([]),
  };

  await cleanup(db, null, provider);

  const statuses = await db.order.groupBy({
    by: ["status"],
    where: { userId },
    _count: true,
  });
  expect(Object.fromEntries(statuses.map((s) => [s.status, s._count]))).toEqual(
    { PENDING_PAYMENT: 100, EXPIRED: 1 },
  );
});

it("asks no provider unless one is configured", () => {
  const fake = {
    PAYMENT_PROVIDER: "fake",
    PAYMENT_WEBHOOK_SECRET: "x".repeat(32),
  };
  expect(workerPayments({})).toBeNull();
  expect(workerPayments({ CHECKOUT_ENABLED: "true" })).toBeNull();
  expect(workerPayments(fake)).toEqual(fake);
  // As the API does: a broken setting is ignored only while checkout is off.
  expect(workerPayments({ ...fake, NODE_ENV: "production" })).toBeNull();
  expect(() =>
    workerPayments({ PAYMENT_PROVIDER: "razorpay", CHECKOUT_ENABLED: "true" }),
  ).toThrow("PAYMENT_WEBHOOK_SECRET");
});
