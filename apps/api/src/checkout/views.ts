import type {
  AdminOrder,
  AdminOrderDetail,
  DeliveryAddress,
  Order,
} from "@evone/contracts";
import { RULES } from "./draft-rules.js";
import type { Prisma } from "@evone/db";
import type { PaymentProvider } from "./provider.js";
import {
  MONEY_HELD,
  ownPayment,
  processedPaise,
  refundsOf,
  type LockedOrder,
} from "./transitions.js";

export const orderInclude = {
  // One order of product ids everywhere, so stock updates cannot deadlock.
  lines: { orderBy: { productId: "asc" } },
  refunds: { orderBy: { createdAt: "asc" } },
  payments: { orderBy: [{ recordedAt: "asc" }, { id: "asc" }] },
  reviewFlags: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
} satisfies Prisma.OrderInclude;

const iso = (date: Date | null) => date?.toISOString() ?? null;

const processed = (refunds: LockedOrder["refunds"]) =>
  processedPaise(refunds).toString();

/** A capture that was late or wrong, on an order that is therefore not paid. */
const underReview = (order: LockedOrder) =>
  !order.paidAt &&
  [
    // An order noted before flags had rows has only this.
    order.reviewReason,
    ...order.reviewFlags.filter((f) => !f.resolvedAt).map((f) => f.reason),
  ].some((reason) => reason && MONEY_HELD.includes(reason));

function base(order: LockedOrder) {
  return {
    id: order.id,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    expiresAt: order.expiresAt.toISOString(),
    paidAt: iso(order.paidAt),
    cancelledAt: iso(order.cancelledAt),
    currency: "INR" as const,
    subtotalPaise: order.subtotalPaise.toString(),
    shippingPaise: order.shippingPaise.toString(),
    taxIncludedPaise: order.taxIncludedPaise.toString(),
    totalPaise: order.totalPaise.toString(),
    // Returning an extra payment does not refund the order.
    refundedPaise: processed(refundsOf(order, null)),
    draftRules: order.rulesVersion.startsWith("draft-"),
    rulesVersion: order.rulesVersion,
    returnsNote: RULES.returnsNote,
    lines: order.lines.map((line) => ({
      productId: line.productId,
      name: line.name,
      quantity: line.quantity,
      unitPricePaise: line.unitPricePaise.toString(),
      lineTotalPaise: line.lineTotalPaise.toString(),
    })),
  };
}

export const customerView = (
  order: LockedOrder,
  provider: PaymentProvider,
): Order => ({
  ...base(order),
  address: order.address as DeliveryAddress,
  paymentUnderReview: underReview(order),
  payment:
    order.status === "PENDING_PAYMENT" && order.providerOrderId
      ? {
          provider: provider.name,
          providerOrderId: order.providerOrderId,
          keyId: provider.keyId,
        }
      : null,
});

export const adminDetailView = (
  order: Parameters<typeof adminView>[0],
  adminId: string,
): AdminOrderDetail => ({
  ...adminView(order, adminId),
  address: order.address as DeliveryAddress,
});

export const adminView = (
  order: LockedOrder & { user: { publicId: string } },
  adminId: string,
): AdminOrder => ({
  ...base(order),
  accountId: order.user.publicId,
  reviewReason: order.reviewReason,
  providerOrderId: order.providerOrderId,
  providerPaymentId: order.providerPaymentId,
  refunds: order.refunds.map((refund) => ({
    id: refund.id,
    status: refund.status,
    amountPaise: refund.amountPaise.toString(),
    reason: refund.reason,
    cancelOrder: refund.cancelOrder,
    requestedByMe: refund.requestedById === adminId,
    createdAt: refund.createdAt.toISOString(),
    paymentId: refund.paymentId ?? ownPayment(order)?.id ?? null,
  })),
  payments: order.payments.map((payment) => ({
    id: payment.id,
    kind: payment.kind,
    providerPaymentId: payment.providerPaymentId,
    amountPaise: payment.amountPaise.toString(),
    currency: payment.currency,
    refundedPaise: processed(refundsOf(order, payment.id)),
    recordedAt: payment.recordedAt.toISOString(),
  })),
  reviewFlags: order.reviewFlags.map((flag) => ({
    id: flag.id,
    reason: flag.reason,
    paymentId: flag.paymentId,
    createdAt: flag.createdAt.toISOString(),
    resolvedAt: iso(flag.resolvedAt),
    resolutionNote: flag.resolutionNote,
  })),
});
