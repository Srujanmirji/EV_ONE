import { OrderResponse, type Order } from "@evone/contracts";
import { privateRequest, RequestError } from "@/components/leads/request";

export const orderRequest = async (
  path: string,
  method: "GET" | "POST" = "GET",
  body?: unknown,
): Promise<Order> =>
  OrderResponse.parse(
    await privateRequest(`/checkout/api/${path}`, method, body),
  ).data;

/** The server's own words for refusals it explains; nothing else. */
export const failureText = (error: unknown) =>
  error instanceof RequestError && [409, 429].includes(error.status)
    ? error.message
    : "That did not work. Try again.";

export const statusText: Record<Order["status"], string> = {
  QUOTED: "Not placed",
  PENDING_PAYMENT: "Awaiting payment",
  PAID: "Paid",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired without payment",
};

export const paymentNote = (order: Order) =>
  order.payment
    ? "Waiting for payment. No online payment page is connected yet, so nothing can be charged here."
    : null;
