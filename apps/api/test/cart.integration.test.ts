import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CartResponse } from "@evone/contracts";
import { createApp, API_PREFIX } from "../src/create-app.js";
import { loadConfig } from "../src/config/env.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { db, databaseUrl, run } from "./support.js";

let app: INestApplication, base: string, categoryId: string;
const users: Record<string, string> = {};
const subject = (actor: string) => `cart_${run}_${actor}`;
const call = (method: string, path: string, body?: unknown, actor = "buyer") =>
  fetch(`${base}/cart${path}`, {
    method,
    headers: {
      ...sessionHeaders(subject(actor)),
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const set = (id: string, quantity: number, actor = "buyer") =>
  call("PUT", `/items/${id}`, { quantity }, actor);
async function cart(actor = "buyer") {
  const res = await call("GET", "", undefined, actor);
  expect(res.status).toBe(200);
  return CartResponse.parse(await res.json()).data;
}
async function product(
  options: { price?: bigint; onHand?: number; active?: boolean } = {},
) {
  const { price = 149950n, onHand = 5, active = true } = options;
  return (
    await db.product.create({
      data: {
        sku: `DEMO-${randomUUID()}`,
        slug: `demo-${randomUUID()}`,
        name: "DEMO cart product",
        description: "DEMO synthetic product.",
        categoryId,
        pricePaise: price,
        taxClass: "DEMO",
        active,
        isDemo: true,
        inventory: { create: { onHand } },
      },
    })
  ).id;
}

beforeAll(async () => {
  const actors = [
    ["buyer", "USER", true],
    ["other", "USER", true],
    ["revoked", "USER", false],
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
  for (const [name, role, active] of actors)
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
  categoryId = (
    await db.productCategory.create({
      data: { name: "DEMO Cart", slug: `demo-cart-${randomUUID()}` },
    })
  ).id;
});
beforeEach(async () => {
  await db.cartItem.deleteMany({
    where: { userId: { in: Object.values(users) } },
  });
});
afterAll(async () => {
  await app?.close();
  await db.$disconnect();
});

describe("access", () => {
  it("needs a session", async () => {
    expect((await fetch(`${base}/cart`)).status).toBe(401);
  });

  it("needs an active grant", async () => {
    const id = await product();
    expect((await call("GET", "", undefined, "revoked")).status).toBe(403);
    expect((await set(id, 1, "revoked")).status).toBe(403);
    expect(
      (await call("DELETE", `/items/${id}`, undefined, "revoked")).status,
    ).toBe(403);
  });

  it("keeps each person's cart to themselves", async () => {
    const id = await product();
    expect((await set(id, 2)).status).toBe(200);
    expect((await cart("other")).items).toEqual([]);
    await call("DELETE", `/items/${id}`, undefined, "other");
    expect((await cart()).items).toHaveLength(1);
  });
});

describe("totals are the server's", () => {
  it("is empty to begin with", async () => {
    expect(await cart()).toEqual({ items: [], subtotalPaise: "0" });
  });

  it("multiplies and adds at the stored prices", async () => {
    const cable = await product({ price: 149950n });
    const holder = await product({ price: 49900n });
    await set(cable, 2);
    await set(holder, 3);
    expect((await cart()).subtotalPaise).toBe(String(149950 * 2 + 49900 * 3));
  });

  it("refuses a price or total sent by the client", async () => {
    const id = await product();
    expect(
      (await call("PUT", `/items/${id}`, { quantity: 1, pricePaise: "1" }))
        .status,
    ).toBe(400);
  });

  it("uses the current price after an admin changes it", async () => {
    const id = await product({ price: 1000n });
    await set(id, 2);
    await db.product.update({ where: { id }, data: { pricePaise: 1500n } });
    expect((await cart()).subtotalPaise).toBe("3000");
  });

  it("setting a quantity replaces it, so a retry does not double it", async () => {
    const id = await product();
    await set(id, 2);
    await set(id, 2);
    expect((await cart()).items).toEqual([
      expect.objectContaining({ productId: id, quantity: 2 }),
    ]);
  });
});

describe("adding", () => {
  const add = (id: string) =>
    call("PUT", `/items/${id}`, { quantity: 1, ifAbsent: true });

  it("creates the line when it is missing", async () => {
    const id = await product();
    expect((await add(id)).status).toBe(200);
    expect((await cart()).items).toEqual([
      expect.objectContaining({ productId: id, quantity: 1 }),
    ]);
  });

  it("leaves an existing quantity alone, even when requests race", async () => {
    const id = await product();
    await set(id, 3);
    expect((await add(id)).status).toBe(200);
    expect((await cart()).items).toEqual([
      expect.objectContaining({ productId: id, quantity: 3 }),
    ]);
  });
});

describe("stock is validated", () => {
  it.each([0, -1, 1.5, 11])("refuses a quantity of %d", async (quantity) => {
    expect((await set(await product({ onHand: 50 }), quantity)).status).toBe(
      400,
    );
  });

  it("refuses more than is available, without saying how many there are", async () => {
    const id = await product({ onHand: 7 });
    await db.inventory.update({
      where: { productId: id },
      data: { reserved: 4 },
    });
    const res = await set(id, 4);
    expect(res.status).toBe(409);
    expect(JSON.stringify(await res.json())).not.toMatch(/\b[37]\b.*left/);
    expect((await set(id, 3)).status).toBe(200);
  });

  it("flags a line that no longer has enough stock and leaves it out of the subtotal", async () => {
    const id = await product({ price: 1000n, onHand: 5 });
    await set(id, 4);
    await db.inventory.update({
      where: { productId: id },
      data: { onHand: 2 },
    });
    expect(await cart()).toEqual({
      items: [
        expect.objectContaining({ productId: id, status: "NOT_ENOUGH_STOCK" }),
      ],
      subtotalPaise: "0",
    });
  });

  it("hides the details of a product that was withdrawn", async () => {
    const id = await product();
    await set(id, 1);
    await db.product.update({ where: { id }, data: { active: false } });
    expect(await cart()).toEqual({
      items: [{ status: "UNAVAILABLE", productId: id, quantity: 1 }],
      subtotalPaise: "0",
    });
  });

  it("is 404 for an inactive or unknown product", async () => {
    expect((await set(await product({ active: false }), 1)).status).toBe(404);
    expect((await set(randomUUID(), 1)).status).toBe(404);
  });
});

describe("removing", () => {
  it("removes a line, and removing it again is fine", async () => {
    const id = await product();
    await set(id, 1);
    expect((await call("DELETE", `/items/${id}`)).status).toBe(200);
    expect((await call("DELETE", `/items/${id}`)).status).toBe(200);
    expect((await cart()).items).toEqual([]);
  });

  it("the database itself refuses a zero quantity", async () => {
    const productId = await product();
    await expect(
      db.cartItem.create({
        data: { userId: users.buyer!, productId, quantity: 0 },
      }),
    ).rejects.toThrow();
  });
});
