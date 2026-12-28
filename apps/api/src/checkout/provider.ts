import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { PaymentConfig } from "./payment-config.js";

// Shapes follow Razorpay's published Orders, Payments, Refunds and webhook
// documentation (read 2026-12-25). Unknown fields are dropped, so the personal
// data Razorpay includes (email, contact, VPA) is never kept.
const id = z.string().min(1).max(64);
export const paymentEntity = z.object({
  id,
  order_id: id.nullable(),
  amount: z.int().nonnegative(),
  currency: z.string().max(3),
  status: z.string(),
});
export const refundEntity = z.object({
  id,
  payment_id: id,
  amount: z.int().positive(),
  currency: z.string().max(3),
  status: z.enum(["pending", "processed", "failed"]),
  receipt: z.string().nullish(),
});
export type ProviderPayment = z.infer<typeof paymentEntity>;
export type ProviderRefund = z.infer<typeof refundEntity>;

export interface PaymentProvider {
  readonly name: "fake" | "razorpay";
  /** Public key id a payment page needs. */
  readonly keyId: string | null;
  createOrder(amountPaise: bigint, receipt: string): Promise<{ id: string }>;
  payments(providerOrderId: string): Promise<ProviderPayment[]>;
  refunds(paymentId: string): Promise<ProviderRefund[]>;
  /** `refundId` is the idempotency key and the receipt, so a retry is safe. */
  refund(
    paymentId: string,
    amountPaise: bigint,
    refundId: string,
  ): Promise<ProviderRefund>;
}

/** The provider definitely refused; repeating the same call cannot succeed. */
export class ProviderRejected extends Error {}

export const signWebhook = (body: Buffer | string, secret: string) =>
  createHmac("sha256", secret).update(body).digest("hex");

/** X-Razorpay-Signature: hex HMAC-SHA256 of the raw request body. */
export function verifyWebhook(body: Buffer, signature: string, secret: string) {
  const expected = Buffer.from(signWebhook(body, secret));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** In memory, for development and tests. Never accepted in production. */
export class FakePaymentProvider implements PaymentProvider {
  readonly name = "fake" as const;
  readonly keyId = null;
  readonly captured: ProviderPayment[] = [];
  readonly issued: ProviderRefund[] = [];
  private readonly amounts = new Map<string, number>();

  createOrder(amountPaise: bigint) {
    const id = `order_fake_${randomBytes(8).toString("hex")}`;
    this.amounts.set(id, Number(amountPaise));
    return Promise.resolve({ id });
  }

  /** What a customer paying at the provider would leave behind. */
  capture(orderId: string, change: Partial<ProviderPayment> = {}) {
    const payment: ProviderPayment = {
      id: `pay_fake_${randomBytes(8).toString("hex")}`,
      order_id: orderId,
      amount: this.amounts.get(orderId) ?? 0,
      currency: "INR",
      status: "captured",
      ...change,
    };
    this.captured.push(payment);
    return payment;
  }

  payments(orderId: string) {
    return Promise.resolve(this.captured.filter((p) => p.order_id === orderId));
  }

  refunds(paymentId: string) {
    return Promise.resolve(
      this.issued.filter((r) => r.payment_id === paymentId),
    );
  }

  refund(paymentId: string, amountPaise: bigint, refundId: string) {
    const existing = this.issued.find((r) => r.receipt === refundId);
    if (existing) return Promise.resolve(existing);
    const refund: ProviderRefund = {
      id: `rfnd_fake_${randomBytes(8).toString("hex")}`,
      payment_id: paymentId,
      amount: Number(amountPaise),
      // As the real provider does: in the currency the payment was made in.
      currency:
        this.captured.find((p) => p.id === paymentId)?.currency ?? "INR",
      status: "pending",
      receipt: refundId,
    };
    this.issued.push(refund);
    return Promise.resolve(refund);
  }
}

const BASE = "https://api.razorpay.com/v1";
const list = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item) });

/** Plain REST with basic auth; no SDK. Tested against a stub only, never Razorpay. */
export class RazorpayProvider implements PaymentProvider {
  readonly name = "razorpay" as const;

  constructor(
    readonly keyId: string,
    private readonly keySecret: string,
    private readonly request: typeof fetch = fetch,
  ) {}

  async createOrder(amountPaise: bigint, receipt: string) {
    const amount = Number(amountPaise);
    const order = await this.call(
      "/orders",
      z.object({ id, amount: z.int(), currency: z.string() }),
      { amount, currency: "INR", receipt },
    );
    if (order.amount !== amount || order.currency !== "INR")
      throw new Error("Provider order does not match the request");
    return { id: order.id };
  }

  async payments(orderId: string) {
    const path = `/orders/${encodeURIComponent(orderId)}/payments`;
    return (await this.call(path, list(paymentEntity))).items;
  }

  async refunds(paymentId: string) {
    // shortcut: one page of 100, the most Razorpay returns; page with `skip`
    // if a payment can ever have more refunds than that.
    const path = `/payments/${encodeURIComponent(paymentId)}/refunds?count=100`;
    return (await this.call(path, list(refundEntity))).items;
  }

  refund(paymentId: string, amountPaise: bigint, refundId: string) {
    return this.call(
      `/payments/${encodeURIComponent(paymentId)}/refund`,
      refundEntity,
      { amount: Number(amountPaise), receipt: refundId },
      { "X-Refund-Idempotency": refundId },
    );
  }

  private async call<T extends z.ZodType>(
    path: string,
    schema: T,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<z.infer<T>> {
    const auth = Buffer.from(`${this.keyId}:${this.keySecret}`);
    const response = await this.request(`${BASE}${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Basic ${auth.toString("base64")}`,
        "Content-Type": "application/json",
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    // 409 (idempotent call in flight) and 429 are worth repeating; so is 401,
    // which is our configuration and not a verdict on the payment.
    if ([400, 404, 422].includes(response.status)) throw new ProviderRejected();
    if (!response.ok) throw new Error("Payment provider unavailable");
    return schema.parse(await response.json());
  }
}

export const PAYMENT_PROVIDER = Symbol("PAYMENT_PROVIDER");

export function paymentProvider(config: PaymentConfig): PaymentProvider {
  return config.PAYMENT_PROVIDER === "fake"
    ? new FakePaymentProvider()
    : new RazorpayProvider(config.RAZORPAY_KEY_ID, config.RAZORPAY_KEY_SECRET);
}
