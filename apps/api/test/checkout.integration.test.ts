import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  AccountExportResponse,
  AdminOrderDetailResponse,
  AdminOrderListResponse,
  AdminOrderResponse,
  OrderListResponse,
  OrderResponse,
} from "@evone/contracts";
import {
  PAYMENT_PROVIDER,
  ProviderRejected,
  signWebhook,
  type FakePaymentProvider,
  type ProviderPayment,
} from "../src/checkout/provider.js";
import { expireOrders } from "../src/checkout/transitions.js";
import { loadConfig } from "../src/config/env.js";
import { API_PREFIX, createApp } from "../src/create-app.js";
import { sweepNotices } from "../src/notices/sweep.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { databaseUrl, db, run } from "./support.js";

const secret = "synthetic-webhook-secret-".padEnd(40, "x");
let app: INestApplication, base: string, categoryId: string;
let provider: FakePaymentProvider;
const users: Record<string, string> = {};
const subject = (actor: string) => `checkout_${run}_${actor}`;
const address = {
  name: "Demo Buyer",
  phone: "9000000000",
  line1: "1 Demo Street",
  city: "Demo City",
  state: "Karnataka",
  pincode: "560001",
};

const call = (
  method: string,
  path: string,
  body?: unknown,
  actor = "buyer",
  headers: Record<string, string> = {},
) =>
  fetch(`${base}${path}`, {
    method,
    headers: {
      ...sessionHeaders(subject(actor)),
      "Content-Type": "application/json",
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

async function product(price = 50_000n, onHand = 5) {
  return (
    await db.product.create({
      data: {
        sku: `DEMO-${randomUUID()}`,
        slug: `demo-${randomUUID()}`,
        name: "DEMO checkout product",
        description: "DEMO synthetic product.",
        categoryId,
        pricePaise: price,
        taxClass: "DEMO",
        active: true,
        isDemo: true,
        inventory: { create: { onHand } },
      },
    })
  ).id;
}
const stock = async (productId: string) => {
  const { onHand, reserved } = await db.inventory.findUniqueOrThrow({
    where: { productId },
  });
  return { onHand, reserved };
};

async function order(res: Response) {
  expect(res.status).toBe(200);
  return OrderResponse.parse(await res.json()).data;
}
async function admin(res: Response) {
  expect(res.status).toBe(200);
  return AdminOrderResponse.parse(await res.json()).data;
}
async function quote(productId: string, quantity = 2, actor = "buyer") {
  await db.cartItem.create({
    data: { userId: users[actor]!, productId, quantity },
  });
  return order(await call("POST", "/checkout/quote", { address }, actor));
}
const pay = (id: string, actor = "buyer") =>
  call("POST", `/checkout/orders/${id}/pay`, undefined, actor);
async function pending(price?: bigint) {
  const productId = await product(price);
  const paying = await order(await pay((await quote(productId)).id));
  return {
    productId,
    id: paying.id,
    providerOrderId: paying.payment!.providerOrderId,
    total: Number(paying.totalPaise),
  };
}
const get = async (id: string) => order(await call("GET", `/orders/${id}`));

function deliver(
  event: string,
  payload: object,
  options: { eventId?: string; key?: string; body?: string } = {},
) {
  const body = JSON.stringify({ entity: "event", event, payload });
  return fetch(`${base}/payments/webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Razorpay-Signature": signWebhook(body, options.key ?? secret),
      "X-Razorpay-Event-Id": options.eventId ?? randomUUID(),
    },
    body: options.body ?? body,
  });
}
const captured = (
  payment: ProviderPayment,
  event = "payment.captured",
  options = {},
) =>
  deliver(
    event,
    // The extra fields are personal data Razorpay sends and EVONE must drop.
    { payment: { entity: { ...payment, email: "drop@example.test" } } },
    options,
  );
async function paid(price?: bigint) {
  const made = await pending(price);
  const payment = provider.capture(made.providerOrderId);
  expect((await captured(payment)).status).toBe(200);
  return { ...made, payment };
}
const askRefund = (
  id: string,
  amountPaise: number,
  cancelOrder = false,
  actor = "maker",
  { paymentId, key = randomUUID() }: { paymentId?: string; key?: string } = {},
) =>
  call(
    "POST",
    `/admin/orders/${id}/refunds`,
    {
      amountPaise: String(amountPaise),
      reason: "DEMO reason",
      cancelOrder,
      paymentId,
    },
    actor,
    { "Idempotency-Key": key },
  );
const reconcileOrder = async (id: string) =>
  admin(
    await call("POST", `/admin/orders/${id}/reconcile`, undefined, "maker"),
  );
const resolve = (
  id: string,
  flagId: string,
  actor = "checker",
  note = "DEMO checked with the provider",
) =>
  call(
    "POST",
    `/admin/orders/${id}/review-flags/${flagId}/resolve`,
    { note },
    actor,
  );
const flagsOf = (orderId: string) =>
  db.orderReviewFlag.findMany({ where: { orderId } });
const decide = (id: string, decision = "APPROVE", actor = "checker") =>
  call("POST", `/admin/refunds/${id}/decision`, { decision }, actor);
const refundEvent = (event: string, refundId: string) => {
  const refund = provider.issued.find((r) => r.id === refundId)!;
  return deliver(event, { refund: { entity: refund } });
};

beforeAll(async () => {
  const actors = [
    ["buyer", "USER", true],
    ["other", "USER", true],
    ["revoked", "USER", false],
    ["maker", "ADMIN", true],
    ["checker", "ADMIN", true],
    ["editor", "EDITOR", true],
  ] as const;
  await seedSessions(db, ...actors.map(([name]) => subject(name)));
  app = await createApp({
    db,
    config: loadConfig({
      ...sessionEnv,
      DATABASE_URL: databaseUrl,
      REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
      CHECKOUT_ENABLED: "true",
      PAYMENT_PROVIDER: "fake",
      PAYMENT_WEBHOOK_SECRET: secret,
    }),
  });
  await app.listen(0, "127.0.0.1");
  base = `${await app.getUrl()}/${API_PREFIX}`;
  provider = app.get(PAYMENT_PROVIDER, { strict: false });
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
      data: { name: "DEMO Checkout", slug: `demo-checkout-${randomUUID()}` },
    })
  ).id;
});
beforeEach(async () => {
  const userId = { in: Object.values(users) };
  await db.cartItem.deleteMany({ where: { userId } });
  // Leave no pending order behind: one at a time is allowed per person.
  await db.order.updateMany({
    where: { userId, status: "PENDING_PAYMENT" },
    data: { expiresAt: new Date(0) },
  });
  await expireOrders(db);
  // Closed orders from earlier tests must not count toward the daily hold limit.
  await db.order.updateMany({
    where: { userId, status: { in: ["CANCELLED", "EXPIRED"] } },
    data: { createdAt: new Date(0) },
  });
});
afterAll(async () => {
  await app?.close();
  await db.$disconnect();
});

describe("quote and stock hold", () => {
  it("prices the cart on the server and keeps that snapshot", async () => {
    const productId = await product(50_000n);
    const quoted = await quote(productId);
    expect(quoted).toMatchObject({
      status: "QUOTED",
      subtotalPaise: "100000",
      shippingPaise: "9900",
      taxIncludedPaise: "15254",
      totalPaise: "109900",
      draftRules: true,
      payment: null,
      address,
    });
    await db.product.update({
      where: { id: productId },
      data: { pricePaise: 60_000n },
    });
    expect(await get(quoted.id)).toMatchObject({ totalPaise: "109900" });
    // The old total is never charged once the price has moved.
    expect((await pay(quoted.id)).status).toBe(409);
    expect((await stock(productId)).reserved).toBe(0);
  });

  it("refuses client prices, bad addresses and an empty cart", async () => {
    const post = (body: unknown) => call("POST", "/checkout/quote", body);
    expect((await post({ address, totalPaise: "1" })).status).toBe(400);
    expect(
      (await post({ address: { ...address, pincode: "012345" } })).status,
    ).toBe(400);
    expect((await post({ address })).status).toBe(409);
  });

  it("holds stock when payment starts, once however often it is asked", async () => {
    const made = await pending();
    expect(await stock(made.productId)).toEqual({ onHand: 5, reserved: 2 });
    const again = await order(await pay(made.id));
    expect(again.payment!.providerOrderId).toBe(made.providerOrderId);
    expect((await stock(made.productId)).reserved).toBe(2);
    const second = await quote(await product(), 1);
    expect((await pay(second.id)).status).toBe(409);
  });

  it("cannot sell the same last items twice", async () => {
    const productId = await product(1000n, 2);
    const mine = await quote(productId, 2);
    const theirs = await quote(productId, 2, "other");
    const results = await Promise.all([pay(mine.id), pay(theirs.id, "other")]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stock(productId)).toEqual({ onHand: 2, reserved: 2 });
  });

  it("gives the stock back when the provider fails", async () => {
    const productId = await product();
    const quoted = await quote(productId);
    const down = vi
      .spyOn(provider, "createOrder")
      .mockRejectedValueOnce(new Error("down"));
    expect((await pay(quoted.id)).status).toBe(503);
    down.mockRestore();
    expect((await stock(productId)).reserved).toBe(0);
    expect((await pay(quoted.id)).status).toBe(200);
  });

  it("gives the stock back on cancel and on expiry", async () => {
    const cancelled = await pending();
    const cancel = () => call("POST", `/orders/${cancelled.id}/cancel`);
    expect((await order(await cancel())).status).toBe("CANCELLED");
    expect((await cancel()).status).toBe(200);
    expect((await stock(cancelled.productId)).reserved).toBe(0);

    const stale = await pending();
    await expireOrders(db, new Date(Date.now() + 31 * 60_000));
    expect((await get(stale.id)).status).toBe("EXPIRED");
    expect((await stock(stale.productId)).reserved).toBe(0);
  });
});

describe("holds cannot be kept by re-quoting", () => {
  it("frees an expired hold before pricing a new total", async () => {
    const productId = await product(1000n, 2);
    const mine = await order(await pay((await quote(productId, 2)).id));
    await db.order.update({
      where: { id: mine.id },
      data: { expiresAt: new Date(0) },
    });
    await quote(productId, 2, "other");
    expect((await stock(productId)).reserved).toBe(0);
  });

  it("refuses a fourth hold after three unpaid ones in a day", async () => {
    const productId = await product(1000n, 5);
    const abandoned: string[] = [];
    for (let i = 0; i < 3; i++) {
      await db.cartItem.deleteMany({ where: { userId: users.other! } });
      const made = await quote(productId, 1, "other");
      expect((await pay(made.id, "other")).status).toBe(200);
      await call("POST", `/orders/${made.id}/cancel`, undefined, "other");
      abandoned.push(made.id);
    }
    await db.cartItem.deleteMany({ where: { userId: users.other! } });
    const fourth = await quote(productId, 1, "other");
    expect((await pay(fourth.id, "other")).status).toBe(409);
    expect((await stock(productId)).reserved).toBe(0);
    // A day later the oldest no longer counts.
    await db.order.update({
      where: { id: abandoned[0]! },
      data: { createdAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    expect((await pay(fourth.id, "other")).status).toBe(200);
  });
});

describe("turning checkout off", () => {
  it("still takes the webhook for a payment already in flight", async () => {
    const made = await pending();
    const off = await createApp({
      db,
      config: loadConfig({
        ...sessionEnv,
        DATABASE_URL: databaseUrl,
        REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
        PAYMENT_PROVIDER: "fake",
        PAYMENT_WEBHOOK_SECRET: secret,
      }),
    });
    await off.listen(0, "127.0.0.1");
    const on = base;
    try {
      base = `${await off.getUrl()}/${API_PREFIX}`;
      const payment = provider.capture(made.providerOrderId);
      expect((await captured(payment)).status).toBe(200);
      expect((await call("GET", "/orders")).status).toBe(404);
    } finally {
      base = on;
      await off.close();
    }
    expect((await get(made.id)).status).toBe("PAID");
  });
});

describe("delivery address on staff routes", () => {
  it("is left out of lists, and reading one order is audited", async () => {
    const made = await paid();
    const list = await call(
      "GET",
      "/admin/orders?view=all",
      undefined,
      "maker",
    );
    const listed = await list.text();
    expect(listed).toContain(made.id);
    for (const value of [address.phone, address.line1, address.name])
      expect(listed).not.toContain(value);

    const path = `/admin/orders/${made.id}`;
    expect((await call("GET", path, undefined, "editor")).status).toBe(403);
    const res = await call("GET", path, undefined, "maker");
    expect(res.status).toBe(200);
    expect(
      AdminOrderDetailResponse.parse(await res.json()).data.address,
    ).toEqual(address);
    expect(
      await db.auditEvent.count({
        where: {
          resourceId: made.id,
          actorUserId: users.maker!,
          action: "ORDER_READ",
          outcome: "ALLOWED",
        },
      }),
    ).toBe(1);
  });
});

describe("who may act", () => {
  it("needs a session and an active grant", async () => {
    expect((await fetch(`${base}/orders`)).status).toBe(401);
    expect((await call("GET", "/orders", undefined, "revoked")).status).toBe(
      403,
    );
    expect(
      (await call("POST", "/checkout/quote", { address }, "revoked")).status,
    ).toBe(403);
  });

  it("keeps each person's orders to themselves", async () => {
    const made = await pending();
    for (const res of [
      await call("GET", `/orders/${made.id}`, undefined, "other"),
      await pay(made.id, "other"),
      await call("POST", `/orders/${made.id}/cancel`, undefined, "other"),
    ])
      expect(res.status).toBe(404);
    const theirs = await call("GET", "/orders", undefined, "other");
    expect(
      OrderListResponse.parse(await theirs.json()).data.items.map((o) => o.id),
    ).not.toContain(made.id);
  });

  it("gives staff routes to admins only, and records the refusals", async () => {
    const made = await paid();
    for (const actor of ["buyer", "editor"])
      for (const res of [
        await call("GET", "/admin/orders", undefined, actor),
        await call(
          "POST",
          `/admin/orders/${made.id}/reconcile`,
          undefined,
          actor,
        ),
        await call("POST", `/admin/orders/${made.id}/cancel`, undefined, actor),
        await askRefund(made.id, 100, false, actor),
        await decide(randomUUID(), "APPROVE", actor),
        await resolve(made.id, randomUUID(), actor),
      ])
        expect(res.status).toBe(403);
    expect(
      await db.auditEvent.count({
        where: { actorUserId: users.editor!, outcome: "DENIED" },
      }),
    ).toBeGreaterThanOrEqual(5);
  });
});

describe("only a trusted event marks an order paid", () => {
  it("refuses a bad or missing signature and a changed body", async () => {
    const made = await pending();
    const payment = provider.capture(made.providerOrderId);
    const forged = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: payment } },
    });
    expect(
      (await captured(payment, "payment.captured", { key: "wrong".repeat(8) }))
        .status,
    ).toBe(400);
    expect(
      (await captured(payment, "payment.captured", { body: `${forged} ` }))
        .status,
    ).toBe(400);
    const unsigned = await fetch(`${base}/payments/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: forged,
    });
    expect(unsigned.status).toBe(400);
    expect((await get(made.id)).status).toBe("PENDING_PAYMENT");
  });

  it("acknowledges a signed event it cannot use, so delivery goes on", async () => {
    for (const [event, payload] of [
      ["invoice.expired", { invoice: "odd" }],
      ["payment.captured", { payment: { entity: { id: 1 } } }],
      ["refund.processed", {}],
    ] as const)
      expect((await deliver(event, payload)).status).toBe(200);
    // Valid JSON that is not an event at all.
    const body = "[]";
    const res = await fetch(`${base}/payments/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Razorpay-Signature": signWebhook(body, secret),
        "X-Razorpay-Event-Id": randomUUID(),
      },
      body,
    });
    expect(res.status).toBe(200);
  });

  it("refuses a wrong amount or currency and flags the order", async () => {
    for (const change of [{ amount: 100 }, { currency: "USD" }]) {
      const made = await pending();
      const payment = provider.capture(made.providerOrderId, change);
      expect((await captured(payment)).status).toBe(200);
      const row = await db.order.findUniqueOrThrow({ where: { id: made.id } });
      expect(row).toMatchObject({
        status: "PENDING_PAYMENT",
        providerPaymentId: null,
        reviewReason: "AMOUNT_MISMATCH",
      });
      await call("POST", `/orders/${made.id}/cancel`);
    }
  });

  it("ignores a payment that is not captured and an unknown order", async () => {
    const made = await pending();
    const authorised = provider.capture(made.providerOrderId, {
      status: "authorized",
    });
    expect((await captured(authorised)).status).toBe(200);
    const unknown = provider.capture("order_fake_unknown");
    expect((await captured(unknown)).status).toBe(200);
    expect((await get(made.id)).status).toBe("PENDING_PAYMENT");
  });

  it("fulfils once, whatever is repeated or arrives together", async () => {
    const made = await pending();
    const payment = provider.capture(made.providerOrderId);
    const eventId = randomUUID();
    const results = await Promise.all([
      captured(payment, "payment.captured", { eventId }),
      captured(payment, "payment.captured", { eventId }),
      captured(payment, "order.paid"),
      captured(payment, "payment.captured"),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect((await captured(payment, "order.paid")).status).toBe(200);
    expect(await stock(made.productId)).toEqual({ onHand: 3, reserved: 0 });
    expect((await get(made.id)).status).toBe("PAID");
    expect(await db.cartItem.count({ where: { userId: users.buyer! } })).toBe(
      0,
    );
    // Paid orders are not cancelled by the buyer.
    expect((await call("POST", `/orders/${made.id}/cancel`)).status).toBe(409);
  });

  it("flags a second payment without paying twice", async () => {
    const made = await paid();
    await captured(provider.capture(made.providerOrderId));
    expect(await stock(made.productId)).toEqual({ onHand: 3, reserved: 0 });
    const row = await db.order.findUniqueOrThrow({ where: { id: made.id } });
    expect(row.reviewReason).toBe("EXTRA_PAYMENT");
  });

  it("does not revive a cancelled order, and lets it be refunded", async () => {
    const made = await pending();
    await call("POST", `/orders/${made.id}/cancel`);
    await captured(provider.capture(made.providerOrderId));
    expect(await get(made.id)).toMatchObject({
      status: "CANCELLED",
      paidAt: null,
    });
    expect(await stock(made.productId)).toEqual({ onHand: 5, reserved: 0 });
    const asked = await admin(await askRefund(made.id, made.total));
    expect(asked.reviewReason).toBe("PAID_AFTER_CLOSE");
    const sent = await admin(await decide(asked.refunds[0]!.id));
    await refundEvent("refund.processed", provider.issued.at(-1)!.id);
    const done = await db.order.findUniqueOrThrow({
      where: { id: sent.id },
      include: { reviewFlags: true },
    });
    expect(done.reviewReason).toBeNull();
    // The flag is closed too, under the admin who approved the money back.
    expect(done.reviewFlags).toMatchObject([
      { reason: "PAID_AFTER_CLOSE", resolvedById: users.checker },
    ]);
  });
});

describe("refunds and cancellations", () => {
  it("needs a second admin, and cannot exceed what was paid", async () => {
    const made = await paid();
    const results = await Promise.all([
      askRefund(made.id, made.total - 100),
      askRefund(made.id, made.total - 100),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const row = await db.refund.findFirstOrThrow({
      where: { orderId: made.id },
    });
    // The checker is told which payment the money leaves, named or not.
    const seen = await admin(results.find((r) => r.status === 200)!);
    expect(seen.refunds[0]!.paymentId).toBe(seen.payments![0]!.id);
    expect((await decide(row.id, "APPROVE", "maker")).status).toBe(403);
    expect((await askRefund(made.id, 100, true)).status).toBe(409);
    expect((await decide(row.id, "REJECT")).status).toBe(200);
    expect((await decide(row.id)).status).toBe(409);
    expect(provider.issued.some((r) => r.receipt === row.id)).toBe(false);
  });

  it("cancels and restocks only when the provider says it is refunded", async () => {
    const made = await paid();
    const asked = await admin(await askRefund(made.id, made.total, true));
    const sent = await admin(await decide(asked.refunds[0]!.id));
    expect(sent).toMatchObject({
      status: "PAID",
      refundedPaise: "0",
      refunds: [{ status: "PENDING", requestedByMe: false }],
    });
    const refundId = provider.issued.at(-1)!.id;
    await refundEvent("refund.processed", refundId);
    await refundEvent("refund.processed", refundId);
    await refundEvent("refund.failed", refundId);
    expect(await get(made.id)).toMatchObject({
      status: "CANCELLED",
      refundedPaise: String(made.total),
    });
    expect(await stock(made.productId)).toEqual({ onHand: 5, reserved: 0 });
  });

  it("repeats a refund whose answer was lost without paying twice", async () => {
    const made = await paid();
    const asked = await admin(await askRefund(made.id, 100));
    const id = asked.refunds[0]!.id;
    const refund = provider.refund.bind(provider);
    provider.refund = async (...args) => {
      await refund(...args);
      throw new Error("timeout");
    };
    expect((await decide(id)).status).toBe(503);
    provider.refund = refund;
    const sent = await admin(await decide(id));
    expect(sent.refunds[0]!.status).toBe("PENDING");
    expect(provider.issued.filter((r) => r.receipt === id)).toHaveLength(1);
  });

  it("flags a refund made outside EVONE", async () => {
    const made = await paid();
    const outside = await provider.refund(made.payment.id, 100n, "dashboard");
    await refundEvent("refund.processed", outside.id);
    const res = await call("GET", "/admin/orders", undefined, "maker");
    const list = AdminOrderListResponse.parse(await res.json()).data.items;
    expect(list.find((o) => o.id === made.id)?.reviewReason).toBe(
      "UNKNOWN_REFUND",
    );
  });

  it("skips nothing when the cursor order leaves the attention list", async () => {
    const ids: string[] = [];
    try {
      // Newer than any other order, so these lead the list.
      for (let n = 0; n < 22; n++) {
        const at = new Date(Date.UTC(2090, 0, 1, 0, 22 - n));
        const row = await db.order.create({
          data: {
            userId: users.buyer!,
            status: "CANCELLED",
            cancelledAt: at,
            createdAt: at,
            expiresAt: at,
            subtotalPaise: 100n,
            shippingPaise: 0n,
            taxIncludedPaise: 0n,
            totalPaise: 100n,
            rulesVersion: "demo",
            address,
            reviewReason: "UNKNOWN_REFUND",
          },
        });
        ids.push(row.id);
      }
      const page = async (query = "") =>
        AdminOrderListResponse.parse(
          await (
            await call("GET", `/admin/orders${query}`, undefined, "maker")
          ).json(),
        ).data;
      const first = await page();
      expect(first.items.map((row) => row.id)).toEqual(ids.slice(0, 20));
      await db.order.update({
        where: { id: ids[19]! },
        data: { reviewReason: null },
      });
      const second = await page(`?cursor=${first.nextCursor}`);
      expect(second.items.slice(0, 2).map((row) => row.id)).toEqual(
        ids.slice(20),
      );
    } finally {
      await db.order.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it("keeps a second outside refund apart from a flag that has no refund id", async () => {
    const made = await paid();
    const { id: paymentId } = await db.orderPayment.findFirstOrThrow({
      where: { orderId: made.id },
    });
    // As raised before flags recorded which refund they were about.
    await db.orderReviewFlag.create({
      data: { orderId: made.id, paymentId, reason: "UNKNOWN_REFUND" },
    });
    await provider.refund(made.payment.id, 100n, `dashboard-${randomUUID()}`);
    expect((await reconcileOrder(made.id)).reviewFlags).toHaveLength(2);
  });

  it("flags an outside refund that fails after staff closed its flag", async () => {
    const made = await paid();
    const outside = await provider.refund(
      made.payment.id,
      100n,
      `dashboard-${randomUUID()}`,
    );
    const [open] = (await reconcileOrder(made.id)).reviewFlags!;
    await admin(await resolve(made.id, open!.id));
    provider.issued.find((r) => r.id === outside.id)!.status = "failed";
    expect((await reconcileOrder(made.id)).reviewReason).toBe("REFUND_FAILED");
  });

  it("flags a refund already stored as failed when it is heard of again", async () => {
    const made = await paid();
    const asked = await admin(await askRefund(made.id, 100));
    await decide(asked.refunds[0]!.id);
    const sent = provider.issued.at(-1)!;
    sent.status = "failed";
    // As stored before failures raised a flag.
    await db.refund.update({
      where: { id: asked.refunds[0]!.id },
      data: { status: "FAILED", providerRefundId: sent.id },
    });
    expect((await reconcileOrder(made.id)).reviewReason).toBe("REFUND_FAILED");
  });

  it("does not reopen a resolved flag when the provider repeats a refund", async () => {
    const made = await paid();
    const outside = () =>
      provider.refund(made.payment.id, 100n, `dashboard-${randomUUID()}`);
    const first = await outside();
    await refundEvent("refund.processed", first.id);
    const [flag] = await flagsOf(made.id);
    await admin(await resolve(made.id, flag!.id));
    const again = await reconcileOrder(made.id);
    expect(again.reviewReason).toBeNull();
    expect(again.reviewFlags).toHaveLength(1);
    // Each further refund made outside is its own thing to look at.
    await outside();
    await outside();
    const more = await reconcileOrder(made.id);
    expect(more.reviewReason).toBe("UNKNOWN_REFUND");
    expect(more.reviewFlags).toHaveLength(3);
  });

  it("does not reopen a resolved flag for a repeated mismatched refund", async () => {
    const made = await paid();
    const asked = await admin(await askRefund(made.id, 100));
    await admin(await decide(asked.refunds[0]!.id));
    const sent = provider.issued.find(
      (r) => r.receipt === asked.refunds[0]!.id,
    )!;
    const report = (extra: object) =>
      deliver("refund.processed", {
        refund: { entity: { ...sent, amount: 99, ...extra } },
      });
    await report({});
    const [flag] = await flagsOf(made.id);
    expect(flag!.reason).toBe("REFUND_MISMATCH");
    await admin(await resolve(made.id, flag!.id));
    // The same refund again, in a body that is not byte for byte the same.
    await report({ speed_processed: "normal" });
    expect(await flagsOf(made.id)).toHaveLength(1);
  });

  it("cancels an unpaid order for a customer", async () => {
    const made = await pending();
    const done = await admin(
      await call("POST", `/admin/orders/${made.id}/cancel`, undefined, "maker"),
    );
    expect(done.status).toBe("CANCELLED");
    expect((await stock(made.productId)).reserved).toBe(0);
  });
});

it("reconciles webhooks that never arrived", async () => {
  const made = await pending();
  provider.capture(made.providerOrderId);
  const reconcile = () =>
    call("POST", `/admin/orders/${made.id}/reconcile`, undefined, "maker");
  expect((await admin(await reconcile())).status).toBe("PAID");
  expect((await admin(await reconcile())).status).toBe("PAID");
  expect(await stock(made.productId)).toEqual({ onHand: 3, reserved: 0 });

  const asked = await admin(await askRefund(made.id, 100));
  await decide(asked.refunds[0]!.id);
  provider.issued.at(-1)!.status = "processed";
  expect((await admin(await reconcile())).refundedPaise).toBe("100");
});

it("mails the buyer once, only for a trusted payment", async () => {
  const unpaid = await pending();
  const mail: { id: string; text: string }[] = [];
  const send = (notice: { id: string; text: string }) => {
    mail.push(notice);
    return Promise.resolve();
  };
  await call("POST", `/orders/${unpaid.id}/cancel`);
  // An unpaid order leaves its items in the cart.
  await db.cartItem.deleteMany({ where: { userId: users.buyer! } });
  const made = await paid();
  // Other files leave due notices behind, more than one batch on a reused DB.
  for (let pass = 0; pass < 20; pass++) await sweepNotices(db, send);
  const about = (id: string) => mail.filter((m) => m.id.endsWith(id));
  expect(about(made.id).map((m) => m.id)).toEqual([`order_paid-${made.id}`]);
  expect(about(unpaid.id).map((m) => m.id)).toEqual([
    `order_cancelled-${unpaid.id}`,
  ]);
  expect(about(made.id)[0]!.text).toContain("INR 1099.00");
  expect(about(made.id)[0]!.text).not.toContain(address.line1);
});

it("is in the account export", async () => {
  const made = await paid();
  const res = await call("GET", "/me/export");
  const data = AccountExportResponse.parse(await res.json()).data;
  expect(data.orders).toContainEqual(
    expect.objectContaining({
      id: made.id,
      totalPaise: String(made.total),
      address,
    }),
  );
  expect(data.emailNotices).toContainEqual(
    expect.objectContaining({ kind: "ORDER_PAID" }),
  );
});

describe("every captured payment is recorded", () => {
  const rows = (orderId: string) =>
    Promise.all([
      db.orderPayment.findMany({
        where: { orderId },
        orderBy: { recordedAt: "asc" },
      }),
      db.orderReviewFlag.findMany({
        where: { orderId },
        orderBy: { createdAt: "asc" },
      }),
    ]);

  it("returns a second payment without touching the order", async () => {
    const made = await paid();
    const extra = provider.capture(made.providerOrderId);
    await Promise.all([
      captured(extra),
      captured(extra),
      captured(extra, "order.paid"),
    ]);
    const seen = await reconcileOrder(made.id);
    expect(seen.payments).toMatchObject([
      { kind: "ORDER", providerPaymentId: made.payment.id },
      { kind: "EXTRA", providerPaymentId: extra.id, refundedPaise: "0" },
    ]);
    const paymentId = seen.payments![1]!.id;
    expect(seen.reviewFlags).toMatchObject([
      { reason: "EXTRA_PAYMENT", paymentId, resolvedAt: null },
    ]);
    const flagId = seen.reviewFlags![0]!.id;
    const ask = (amount: number, cancel = false) =>
      askRefund(made.id, amount, cancel, "maker", { paymentId });

    expect((await ask(made.total + 1)).status).toBe(409);
    // Only the order's own payment can cancel the order.
    expect((await ask(made.total, true)).status).toBe(409);
    expect(
      (
        await askRefund(made.id, 100, false, "maker", {
          paymentId: randomUUID(),
        })
      ).status,
    ).toBe(404);
    const asked = await admin(await ask(made.total));
    const refundId = asked.refunds[0]!.id;
    expect(asked.refunds[0]!.paymentId).toBe(paymentId);
    expect((await ask(1)).status).toBe(409);
    expect((await resolve(made.id, flagId)).status).toBe(409);
    expect((await decide(refundId, "APPROVE", "maker")).status).toBe(403);
    expect((await decide(refundId)).status).toBe(200);
    const sent = provider.issued.at(-1)!;
    // The money goes back from the extra payment, not from the order's own.
    expect(sent.payment_id).toBe(extra.id);
    expect((await resolve(made.id, flagId)).status).toBe(409);
    await refundEvent("refund.processed", sent.id);

    await captured(extra);
    const after = await reconcileOrder(made.id);
    expect(after).toMatchObject({
      status: "PAID",
      refundedPaise: "0",
      reviewReason: "EXTRA_PAYMENT",
    });
    expect(after.payments![1]!.refundedPaise).toBe(String(made.total));
    expect(after.reviewFlags).toHaveLength(1);
    expect(await stock(made.productId)).toEqual({ onHand: 3, reserved: 0 });

    const done = await admin(await resolve(made.id, flagId));
    expect(done.reviewReason).toBeNull();
    expect(done.reviewFlags![0]).toMatchObject({
      resolutionNote: "DEMO checked with the provider",
    });
    expect((await resolve(made.id, flagId)).status).toBe(409);
    await captured(extra, "order.paid", { eventId: randomUUID() });
    expect((await reconcileOrder(made.id)).reviewReason).toBeNull();
    expect((await rows(made.id))[1]).toHaveLength(1);
    // The order's own money is still all there to give back.
    expect((await askRefund(made.id, made.total)).status).toBe(200);
    expect(
      await db.auditEvent.count({
        where: {
          resourceId: flagId,
          action: "ORDER_REVIEW_RESOLVE",
          outcome: "ALLOWED",
        },
      }),
    ).toBe(1);
  });

  it("returns a wrong payment up to its own amount and currency", async () => {
    for (const change of [{ amount: 100, currency: "USD" }, { amount: 2e6 }]) {
      const made = await pending();
      const wrong = provider.capture(made.providerOrderId, change);
      await captured(wrong);
      await captured(wrong, "order.paid");
      const seen = await reconcileOrder(made.id);
      expect(seen.payments).toMatchObject([
        {
          kind: "MISMATCH",
          amountPaise: String(wrong.amount),
          currency: wrong.currency,
        },
      ]);
      expect(seen.reviewFlags).toHaveLength(1);
      const paymentId = seen.payments![0]!.id;
      const ask = (amount: number) =>
        askRefund(made.id, amount, false, "maker", { paymentId });
      // There is no payment of the order's own to fall back to.
      expect((await askRefund(made.id, 1)).status).toBe(409);
      expect((await ask(wrong.amount + 1)).status).toBe(409);
      const asked = await admin(await ask(wrong.amount));
      expect((await decide(asked.refunds[0]!.id)).status).toBe(200);
      const sent = provider.issued.at(-1)!;
      expect(sent).toMatchObject({
        payment_id: wrong.id,
        currency: wrong.currency,
      });
      await refundEvent("refund.processed", sent.id);
      const mail: { id: string; text: string }[] = [];
      for (let pass = 0; pass < 20; pass++)
        await sweepNotices(db, (notice) => {
          mail.push(notice);
          return Promise.resolve();
        });
      // In the currency that goes back, not always rupees.
      expect(
        mail.find((m) => m.id === `order_refund-${asked.refunds[0]!.id}`)?.text,
      ).toContain(`${wrong.currency} ${(wrong.amount / 100).toFixed(2)}`);
      await captured(wrong);
      const after = await reconcileOrder(made.id);
      expect(after).toMatchObject({
        status: "PENDING_PAYMENT",
        providerPaymentId: null,
        refundedPaise: "0",
      });
      expect(after.payments![0]!.refundedPaise).toBe(String(wrong.amount));
      expect(after.reviewFlags).toHaveLength(1);
      expect(await stock(made.productId)).toEqual({ onHand: 5, reserved: 2 });
      await call("POST", `/orders/${made.id}/cancel`);
    }
  });

  it("flags, but cannot store, a capture of nothing", async () => {
    const made = await pending();
    const nothing = provider.capture(made.providerOrderId, { amount: 0 });
    expect((await captured(nothing)).status).toBe(200);
    expect((await captured(nothing, "order.paid")).status).toBe(200);
    const [payments, flags] = await rows(made.id);
    expect(payments).toEqual([]);
    expect(flags).toMatchObject([{ reason: "AMOUNT_MISMATCH" }]);
  });

  it("recognises a dashboard refund of an extra payment", async () => {
    const made = await paid();
    const extra = provider.capture(made.providerOrderId);
    await captured(extra);
    const outside = await provider.refund(extra.id, 100n, "dashboard-extra");
    await refundEvent("refund.processed", outside.id);
    const [payments, flags] = await rows(made.id);
    expect(flags.map((f) => [f.reason, f.paymentId])).toEqual([
      ["EXTRA_PAYMENT", payments[1]!.id],
      ["UNKNOWN_REFUND", payments[1]!.id],
    ]);
    const open = await reconcileOrder(made.id);
    expect(open.reviewReason).toBe("UNKNOWN_REFUND");
    expect(open.reviewFlags).toHaveLength(2);
    // Resolving the newest leaves the older one showing.
    const left = await admin(await resolve(made.id, flags[1]!.id));
    expect(left.reviewReason).toBe("EXTRA_PAYMENT");
  });

  it("refuses a buyer's own flag and a flag of another order", async () => {
    const made = await paid();
    await captured(provider.capture(made.providerOrderId));
    const flagId = (await rows(made.id))[1][0]!.id;
    expect((await resolve((await paid()).id, flagId)).status).toBe(404);
    expect((await resolve(made.id, flagId, "checker", "  ")).status).toBe(400);
    const grant = await db.roleAssignment.create({
      data: { userId: users.buyer!, role: "ADMIN", scopeType: "GLOBAL" },
    });
    try {
      expect((await resolve(made.id, flagId, "buyer")).status).toBe(403);
    } finally {
      await db.roleAssignment.delete({ where: { id: grant.id } });
    }
    expect((await rows(made.id))[1][0]!.resolvedAt).toBeNull();
  });

  it("catches up an order whose money was noted before the lists", async () => {
    const made = await paid();
    await db.orderPayment.deleteMany({ where: { orderId: made.id } });
    await db.order.update({
      where: { id: made.id },
      data: { reviewReason: "UNKNOWN_REFUND" },
    });
    await captured(provider.capture(made.providerOrderId));
    const [payments, flags] = await rows(made.id);
    expect(payments.map((p) => p.kind).sort()).toEqual(["EXTRA", "ORDER"]);
    expect(flags.map((f) => f.reason).sort()).toEqual([
      "EXTRA_PAYMENT",
      "UNKNOWN_REFUND",
    ]);
  });
});

describe("one refund per idempotency key", () => {
  const count = (orderId: string) => db.refund.count({ where: { orderId } });

  it("needs a UUID key", async () => {
    const made = await paid();
    const body = { amountPaise: "100", reason: "DEMO reason" };
    const path = `/admin/orders/${made.id}/refunds`;
    expect((await call("POST", path, body, "maker")).status).toBe(400);
    expect(
      (await askRefund(made.id, 100, false, "maker", { key: "again" })).status,
    ).toBe(400);
    expect(await count(made.id)).toBe(0);
  });

  it("returns the same refund for the same key and body", async () => {
    const made = await paid();
    const key = randomUUID();
    const ask = (amount = made.total) =>
      askRefund(made.id, amount, false, "maker", { key });
    const results = await Promise.all([ask(), ask(), ask()]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    // Nothing is left to refund, and a repeat is still not a refusal.
    expect((await ask()).status).toBe(200);
    expect(await count(made.id)).toBe(1);
    expect((await ask(100)).status).toBe(409);
    const other = await paid();
    expect(
      (await askRefund(other.id, made.total, false, "maker", { key })).status,
    ).toBe(409);
    expect(await count(other.id)).toBe(0);
    // Another admin's keys are their own.
    expect(
      (await askRefund(other.id, 100, false, "checker", { key })).status,
    ).toBe(200);
  });

  it("gives one key to one order when two ask at once", async () => {
    const orders = [await paid(), await paid()];
    const key = randomUUID();
    const results = await Promise.all(
      orders.map(({ id }) => askRefund(id, 100, false, "maker", { key })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await count(orders[0]!.id)) + (await count(orders[1]!.id))).toBe(1);
  });
});

/** Past the stock hold of anything just started. */
const afterHold = () => new Date(Date.now() + 31 * 60_000);
const attention = async () => {
  const res = await call("GET", "/admin/orders", undefined, "maker");
  return AdminOrderListResponse.parse(await res.json()).data.items.map(
    (item) => item.id,
  );
};
/** Asks for a refund, has it approved and lets the provider report it. */
async function refunded(id: string, amount: number, cancel = false) {
  const asked = await admin(await askRefund(id, amount, cancel));
  expect((await decide(asked.refunds.at(-1)!.id)).status).toBe(200);
  const refund = provider.issued.at(-1)!;
  await refundEvent("refund.processed", refund.id);
  return refund;
}

describe("lost webhooks are asked about before a hold expires", () => {
  it("marks a captured order paid without an admin, once", async () => {
    const made = await pending();
    provider.capture(made.providerOrderId);
    await Promise.all([
      expireOrders(db, afterHold(), provider),
      expireOrders(db, afterHold(), provider),
    ]);
    await expireOrders(db, afterHold(), provider);
    expect((await get(made.id)).status).toBe("PAID");
    expect(await stock(made.productId)).toEqual({ onHand: 3, reserved: 0 });
    expect(await db.orderPayment.count({ where: { orderId: made.id } })).toBe(
      1,
    );
  });

  it("asks before a new quote expires a paid hold", async () => {
    const made = await pending();
    provider.capture(made.providerOrderId);
    await db.order.update({
      where: { id: made.id },
      data: { expiresAt: new Date(0) },
    });
    await quote(await product(), 1, "other");
    expect((await get(made.id)).status).toBe("PAID");
  });

  it("expires a hold with a wrong capture and says it is under review", async () => {
    const made = await pending();
    provider.capture(made.providerOrderId, { amount: 100 });
    await expireOrders(db, afterHold(), provider);
    expect(await get(made.id)).toMatchObject({
      status: "EXPIRED",
      paidAt: null,
      paymentUnderReview: true,
    });
    expect((await stock(made.productId)).reserved).toBe(0);
  });

  it("leaves an order it cannot ask about, and expires the rest", async () => {
    const stuck = await pending();
    provider.capture(stuck.providerOrderId);
    const other = await quote(await product(), 1, "other");
    const theirs = await order(await pay(other.id, "other"));
    const ask = provider.payments.bind(provider);
    const down = vi
      .spyOn(provider, "payments")
      .mockImplementation((id) =>
        id === stuck.providerOrderId
          ? Promise.reject(new Error("down"))
          : ask(id),
      );
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expireOrders(db, afterHold(), provider);
      expect((await get(stuck.id)).status).toBe("PENDING_PAYMENT");
      expect((await stock(stuck.productId)).reserved).toBe(2);
      expect(logged.mock.calls.join()).toContain("checkout.reconcile_failed");
      expect(
        (await db.order.findUniqueOrThrow({ where: { id: theirs.id } })).status,
      ).toBe("EXPIRED");
    } finally {
      down.mockRestore();
      logged.mockRestore();
    }
    // The next run can ask, and finds the money.
    await expireOrders(db, afterHold(), provider);
    expect((await get(stuck.id)).status).toBe("PAID");
  });

  it("does not keep a shopper waiting on a provider that stays silent", async () => {
    const stuck = await pending();
    await db.order.update({
      where: { id: stuck.id },
      data: { expiresAt: new Date(0) },
    });
    const silent = vi
      .spyOn(provider, "payments")
      .mockReturnValue(new Promise(() => {}));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await quote(await product(), 1, "other");
      // Not expired unasked: a later run asks again.
      expect((await get(stuck.id)).status).toBe("PENDING_PAYMENT");
      expect((await stock(stuck.productId)).reserved).toBe(2);
      expect(logged.mock.calls.join()).toContain("checkout.reconcile_failed");
    } finally {
      silent.mockRestore();
      logged.mockRestore();
    }
  });

  it("flags, once, a hold the provider refuses to be asked about", async () => {
    const made = await pending();
    const ask = provider.payments.bind(provider);
    const refused = vi
      .spyOn(provider, "payments")
      .mockImplementation((id) =>
        id === made.providerOrderId
          ? Promise.reject(new ProviderRejected())
          : ask(id),
      );
    try {
      await expireOrders(db, afterHold(), provider);
      await expireOrders(db, afterHold(), provider);
    } finally {
      refused.mockRestore();
    }
    const row = await db.order.findUniqueOrThrow({
      where: { id: made.id },
      include: { reviewFlags: true },
    });
    expect(row).toMatchObject({
      status: "PENDING_PAYMENT",
      reviewReason: "PROVIDER_REJECTED",
    });
    expect(row.reviewFlags).toHaveLength(1);
    expect(await attention()).toContain(made.id);
    expect((await get(made.id)).paymentUnderReview).toBe(false);
  });
});

describe("what the buyer is told about a late payment", () => {
  it("is under review until the money has gone back", async () => {
    const made = await pending();
    expect((await get(made.id)).paymentUnderReview).toBe(false);
    await call("POST", `/orders/${made.id}/cancel`);
    await captured(provider.capture(made.providerOrderId));
    expect(await get(made.id)).toMatchObject({
      status: "CANCELLED",
      paidAt: null,
      paymentUnderReview: true,
    });
    await refunded(made.id, made.total);
    expect((await get(made.id)).paymentUnderReview).toBe(false);
  });

  it("is not raised for an extra payment on a paid order", async () => {
    const made = await paid();
    await captured(provider.capture(made.providerOrderId));
    expect((await get(made.id)).paymentUnderReview).toBe(false);
  });
});

describe("cancelling after money has gone back", () => {
  it("cancels when the refund covers what is left, restocking once", async () => {
    const made = await paid();
    await refunded(made.id, 100);
    expect((await askRefund(made.id, made.total - 200, true)).status).toBe(409);
    const refund = await refunded(made.id, made.total - 100, true);
    await refundEvent("refund.processed", refund.id);
    expect((await get(made.id)).status).toBe("CANCELLED");
    expect(await stock(made.productId)).toEqual({ onHand: 5, reserved: 0 });
  });

  it("cancels an order already refunded in full, restocking once", async () => {
    const made = await paid();
    const cancel = () =>
      call("POST", `/admin/orders/${made.id}/cancel`, undefined, "maker");
    const asked = await admin(await askRefund(made.id, made.total));
    await decide(asked.refunds[0]!.id);
    // Not yet: the provider has not said the money went back.
    expect((await cancel()).status).toBe(409);
    await refundEvent("refund.processed", provider.issued.at(-1)!.id);
    const results = await Promise.all([cancel(), cancel()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await get(made.id)).status).toBe("CANCELLED");
    expect(await stock(made.productId)).toEqual({ onHand: 5, reserved: 0 });
  });

  it("cancels an order refunded in full outside EVONE, restocking once", async () => {
    const made = await paid();
    const cancel = () =>
      call("POST", `/admin/orders/${made.id}/cancel`, undefined, "maker");
    const dashboard = async (amount: number) =>
      provider.refund(made.payment.id, BigInt(amount), randomUUID());
    const reported = async (refund: { id: string; status: string }) => {
      refund.status = "processed";
      await refundEvent("refund.processed", refund.id);
    };
    await reported(await dashboard(100));
    const rest = await dashboard(made.total - 100);
    const audited = async () =>
      (
        await db.auditEvent.findMany({
          where: { resourceId: made.id, action: "ORDER_CANCEL" },
        })
      )
        .map((row) => row.outcome)
        .sort();
    // What has not gone back yet does not count, and is not audited as done.
    expect((await cancel()).status).toBe(409);
    expect(await audited()).toEqual(["DENIED"]);
    await reported(rest);
    const results = await Promise.all([cancel(), cancel()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await get(made.id)).status).toBe("CANCELLED");
    expect(await stock(made.productId)).toEqual({ onHand: 5, reserved: 0 });
    expect(await audited()).toEqual(["ALLOWED", "DENIED", "DENIED"]);
  });

  it("does not let a buyer's part refund cancel a paid order", async () => {
    const made = await paid();
    await refunded(made.id, 100);
    const res = await call(
      "POST",
      `/admin/orders/${made.id}/cancel`,
      undefined,
      "maker",
    );
    expect(res.status).toBe(409);
  });
});

describe("refunds that did not go through", () => {
  const refuse = () =>
    vi.spyOn(provider, "refund").mockRejectedValueOnce(new ProviderRejected());
  /** A refund of this amount that the provider turns down. */
  async function refusedRefund(id: string, amount: number) {
    const asked = await admin(await askRefund(id, amount));
    const spy = refuse();
    const sent = await admin(await decide(asked.refunds.at(-1)!.id));
    spy.mockRestore();
    expect(sent.refunds.at(-1)!.status).toBe("FAILED");
  }

  it("fails a refused refund and frees the amount", async () => {
    const made = await paid();
    await refusedRefund(made.id, made.total);
    expect((await askRefund(made.id, made.total)).status).toBe(200);
  });

  it("flags a refund that does not match, and does not count it", async () => {
    const made = await paid();
    const asked = await admin(await askRefund(made.id, 100));
    await decide(asked.refunds[0]!.id);
    const refund = provider.issued.at(-1)!;
    refund.amount = 99;
    await refundEvent("refund.processed", refund.id);
    const seen = await reconcileOrder(made.id);
    expect(seen.reviewReason).toBe("REFUND_MISMATCH");
    expect(seen.refunds[0]!.status).toBe("PENDING");
    expect(seen.refundedPaise).toBe("0");
  });

  it("keeps the order waiting until the failed amount has gone back", async () => {
    const made = await paid();
    await refusedRefund(made.id, 200);
    expect(await attention()).toContain(made.id);
    // Less than what failed does not settle it.
    await refunded(made.id, 100);
    expect(await attention()).toContain(made.id);
    await refunded(made.id, 200);
    expect(await attention()).not.toContain(made.id);
  });

  it("counts a replacement once, not for every failure of its size", async () => {
    const made = await paid();
    await refusedRefund(made.id, 200);
    await refusedRefund(made.id, 200);
    await refunded(made.id, 200);
    expect(await attention()).toContain(made.id);
    await refunded(made.id, 200);
    expect(await attention()).not.toContain(made.id);
  });

  it("is settled by smaller refunds that add up, or by all the money going back", async () => {
    const split = await paid();
    await refusedRefund(split.id, 1000);
    await refunded(split.id, 600);
    expect(await attention()).toContain(split.id);
    await refunded(split.id, 400);
    expect(await attention()).not.toContain(split.id);
    const full = await paid();
    await refusedRefund(full.id, full.total);
    await refusedRefund(full.id, full.total);
    await refunded(full.id, full.total);
    expect(await attention()).not.toContain(full.id);
  });

  it("flags a refund that fails later, even after another refund", async () => {
    const made = await paid();
    const first = await admin(await askRefund(made.id, 100));
    await decide(first.refunds[0]!.id);
    const late = provider.issued.at(-1)!;
    await refunded(made.id, 100);

    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    late.status = "failed";
    await refundEvent("refund.failed", late.id);
    expect(logged.mock.calls.join()).toContain("payment.needs_review");
    logged.mockRestore();

    expect(await attention()).toContain(made.id);
    const flagged = await reconcileOrder(made.id);
    expect(flagged.reviewReason).toBe("REFUND_FAILED");
    // Once staff close it, hearing of the same failure again does not reopen it.
    const [open] = flagged.reviewFlags!;
    expect((await resolve(made.id, open!.id)).status).toBe(200);
    expect((await reconcileOrder(made.id)).reviewReason).toBeNull();
  });

  it("flags each refund that fails later, not only the first", async () => {
    const made = await paid();
    const sent: string[] = [];
    for (const index of [0, 1]) {
      const asked = await admin(await askRefund(made.id, 100));
      await decide(asked.refunds[index]!.id);
      sent.push(provider.issued.at(-1)!.id);
    }
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const id of sent) {
      provider.issued.find((r) => r.id === id)!.status = "failed";
      await refundEvent("refund.failed", id);
    }
    logged.mockRestore();
    const { reviewFlags } = await reconcileOrder(made.id);
    expect(
      reviewFlags!.filter((f) => f.reason === "REFUND_FAILED"),
    ).toHaveLength(2);
  });

  it("is not settled by a refund asked for before the failed one was approved", async () => {
    const made = await paid();
    const first = await admin(await askRefund(made.id, 200));
    const second = await admin(await askRefund(made.id, 200));
    await decide(second.refunds[1]!.id);
    await refundEvent("refund.processed", provider.issued.at(-1)!.id);
    const spy = refuse();
    await decide(first.refunds[0]!.id);
    spy.mockRestore();
    expect(await attention()).toContain(made.id);
  });
});

it("refuses to check the admin's own order with the provider", async () => {
  const made = await pending();
  const grant = await db.roleAssignment.create({
    data: { userId: users.buyer!, role: "ADMIN", scopeType: "GLOBAL" },
  });
  const asked = vi.spyOn(provider, "payments");
  try {
    const res = await call("POST", `/admin/orders/${made.id}/reconcile`);
    expect(res.status).toBe(403);
    expect(asked).not.toHaveBeenCalled();
  } finally {
    asked.mockRestore();
    await db.roleAssignment.delete({ where: { id: grant.id } });
  }
});
