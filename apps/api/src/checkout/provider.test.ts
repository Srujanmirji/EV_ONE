import { describe, expect, it, vi } from "vitest";
import { ProviderRejected, RazorpayProvider } from "./provider.js";

// A stub in place of Razorpay: nothing here leaves the machine.
function provider(body: unknown, status = 200) {
  const request = vi.fn<typeof fetch>(() =>
    Promise.resolve(Response.json(body, { status })),
  );
  return {
    request,
    api: new RazorpayProvider("rzp_test_stub", "stub-secret", request),
  };
}
const sent = (request: ReturnType<typeof provider>["request"]) => {
  const [url, init] = request.mock.calls[0]!;
  return {
    url,
    method: init!.method,
    headers: init!.headers as Record<string, string>,
    body:
      typeof init!.body === "string"
        ? (JSON.parse(init!.body) as unknown)
        : undefined,
  };
};
const refund = {
  id: "rfnd_1",
  payment_id: "pay_1",
  amount: 100,
  currency: "INR",
  status: "processed",
  receipt: "ref-1",
};

describe("RazorpayProvider", () => {
  it("opens an order in paise with basic auth", async () => {
    const { api, request } = provider({
      id: "order_1",
      amount: 500,
      currency: "INR",
    });
    expect(await api.createOrder(500n, "receipt-1")).toEqual({
      id: "order_1",
    });
    expect(sent(request)).toMatchObject({
      url: "https://api.razorpay.com/v1/orders",
      method: "POST",
      body: { amount: 500, currency: "INR", receipt: "receipt-1" },
      headers: {
        Authorization: `Basic ${Buffer.from("rzp_test_stub:stub-secret").toString("base64")}`,
      },
    });
  });

  it("refuses an order for a different amount", async () => {
    const { api } = provider({ id: "order_1", amount: 1, currency: "INR" });
    await expect(api.createOrder(500n, "r")).rejects.toThrow(/does not match/);
  });

  it("sends a refund with its idempotency key", async () => {
    const { api, request } = provider(refund);
    expect(await api.refund("pay_1", 100n, "ref-1")).toEqual(refund);
    expect(sent(request)).toMatchObject({
      url: "https://api.razorpay.com/v1/payments/pay_1/refund",
      body: { amount: 100, receipt: "ref-1" },
      headers: { "X-Refund-Idempotency": "ref-1" },
    });
  });

  it("reads the lists and drops personal data", async () => {
    const payment = {
      id: "pay_1",
      order_id: "order_1",
      amount: 500,
      currency: "INR",
      status: "captured",
    };
    const payments = provider({
      items: [{ ...payment, email: "drop@example.test" }],
    });
    expect(await payments.api.payments("order_1")).toEqual([payment]);
    expect(sent(payments.request).url).toBe(
      "https://api.razorpay.com/v1/orders/order_1/payments",
    );
    const refunds = provider({ items: [refund] });
    expect(await refunds.api.refunds("pay_1")).toEqual([refund]);
    // Razorpay sends only the last 10 unless asked; 100 is its most.
    expect(sent(refunds.request).url).toBe(
      "https://api.razorpay.com/v1/payments/pay_1/refunds?count=100",
    );
  });

  it("tells a definite refusal from a failure worth repeating", async () => {
    await expect(provider({}, 400).api.payments("o")).rejects.toThrow(
      ProviderRejected,
    );
    for (const status of [401, 409, 429, 500]) {
      const attempt = provider({}, status).api.payments("o");
      await expect(attempt).rejects.toThrow("Payment provider unavailable");
    }
  });
});
