/**
 * Every change of an order's money or stock. All run inside the caller's
 * transaction with the order row locked, so webhook deliveries, reconciliation
 * and people acting at once are serialised.
 */
import type { DbClient, Prisma } from "@evone/db";
import type { ProviderPayment, ProviderRefund } from "./provider.js";
import { orderInclude } from "./views.js";

type Tx = Prisma.TransactionClient;

const readOrder = (tx: Tx, id: string) =>
  tx.order.findUnique({ where: { id }, include: orderInclude });
export type LockedOrder = NonNullable<Awaited<ReturnType<typeof readOrder>>>;

/** Money or a flag noted on the order row before either had rows of its own. */
async function catchUp(tx: Tx, order: LockedOrder) {
  const { id: orderId, providerPaymentId, reviewReason: reason } = order;
  const payment = providerPaymentId && !ownPayment(order);
  const open = reason && !order.reviewFlags.some((f) => !f.resolvedAt);
  if (payment)
    // Only ever stored there when amount and currency matched the order.
    await tx.orderPayment.create({
      data: {
        orderId,
        providerPaymentId,
        amountPaise: order.totalPaise,
        currency: order.currency,
        kind: "ORDER",
      },
    });
  if (open) await tx.orderReviewFlag.create({ data: { orderId, reason } });
  return Boolean(payment || open);
}

export async function lockOrder(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT 1 FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
  const order = await readOrder(tx, id);
  return order && (await catchUp(tx, order)) ? readOrder(tx, id) : order;
}

/** `version` moves too, so an admin's stale stock edit is refused. */
async function moveStock(
  tx: Tx,
  lines: LockedOrder["lines"],
  onHand: -1 | 0 | 1,
  reserved: -1 | 0,
) {
  for (const { productId, quantity } of lines)
    await tx.inventory.update({
      where: { productId },
      data: {
        onHand: { increment: onHand * quantity },
        reserved: { increment: reserved * quantity },
        version: { increment: 1 },
      },
    });
}

/** False when there is not enough stock; the caller must then roll back. */
export async function reserveStock(tx: Tx, lines: LockedOrder["lines"]) {
  for (const { productId, quantity } of lines) {
    const count = await tx.$executeRaw`
      UPDATE inventory
      SET reserved = reserved + ${quantity}, version = version + 1, updated_at = now()
      WHERE product_id = ${productId}::uuid AND on_hand - reserved >= ${quantity}`;
    if (!count) return false;
  }
  return true;
}

export async function releaseStock(tx: Tx, order: LockedOrder) {
  await moveStock(tx, order.lines, 0, -1);
}

/** For an order that has not been paid. */
export async function closeUnpaid(
  tx: Tx,
  order: LockedOrder,
  status: "CANCELLED" | "EXPIRED",
) {
  if (order.status === "PENDING_PAYMENT") await releaseStock(tx, order);
  else if (order.status !== "QUOTED") return false;
  await tx.order.update({
    where: { id: order.id },
    data: {
      status,
      ...(status === "CANCELLED" ? { cancelledAt: new Date() } : {}),
    },
  });
  return true;
}

/** Returns held stock from payments that were never completed. */
export async function expireOrders(db: DbClient, now = new Date()) {
  const due = await db.order.findMany({
    where: { status: "PENDING_PAYMENT", expiresAt: { lt: now } },
    select: { id: true },
    take: 100,
  });
  let expired = 0;
  for (const { id } of due)
    await db.$transaction(async (tx) => {
      const order = await lockOrder(tx, id);
      if (order?.status === "PENDING_PAYMENT" && order.expiresAt < now)
        if (await closeUnpaid(tx, order, "EXPIRED")) expired++;
    });
  return expired;
}

/** `orders.review_reason` is always the newest flag still open. */
export async function syncReviewReason(tx: Tx, orderId: string) {
  const newest = await tx.orderReviewFlag.findFirst({
    where: { orderId, resolvedAt: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  await tx.order.update({
    where: { id: orderId },
    data: { reviewReason: newest?.reason ?? null },
  });
}

/** The order lock is what stops the same open flag being added twice. */
async function flag(
  tx: Tx,
  order: LockedOrder,
  reason: string,
  paymentId: string | null = null,
) {
  const open = order.reviewFlags.some(
    (f) => !f.resolvedAt && f.reason === reason && f.paymentId === paymentId,
  );
  if (!open)
    await tx.orderReviewFlag.create({
      // Not the column default: that is when the transaction began, which can
      // be before the lock was granted.
      data: { orderId: order.id, reason, paymentId, createdAt: new Date() },
    });
  await syncReviewReason(tx, order.id);
  return reason;
}

/**
 * The only path to PAID. Callers must hand it what the provider itself said:
 * a signed webhook or a server-to-server fetch.
 */
export async function applyCapture(tx: Tx, payment: ProviderPayment) {
  if (payment.status !== "captured" || !payment.order_id) return "IGNORED";
  const found = await tx.order.findUnique({
    where: { providerOrderId: payment.order_id },
    select: { id: true },
  });
  if (!found) return "UNKNOWN_ORDER";
  const order = (await lockOrder(tx, found.id))!;
  // Stored means already judged, whether or not staff have closed its flag.
  if (order.payments.some((p) => p.providerPaymentId === payment.id))
    return "DUPLICATE";
  const amountPaise = BigInt(payment.amount);
  const kind = order.providerPaymentId
    ? "EXTRA"
    : amountPaise !== order.totalPaise || payment.currency !== order.currency
      ? "MISMATCH"
      : "ORDER";
  const problem = kind === "EXTRA" ? "EXTRA_PAYMENT" : "AMOUNT_MISMATCH";
  // A capture of nothing cannot be stored (nor returned), only looked at.
  if (!amountPaise) return flag(tx, order, problem);
  const { id: paymentId } = await tx.orderPayment.create({
    data: {
      orderId: order.id,
      providerPaymentId: payment.id,
      amountPaise,
      currency: payment.currency,
      kind,
    },
  });
  if (kind !== "ORDER") return flag(tx, order, problem, paymentId);

  if (order.status !== "PENDING_PAYMENT") {
    // Money arrived for a cancelled or expired order: refund it, ship nothing.
    await tx.order.update({
      where: { id: order.id },
      data: { providerPaymentId: payment.id },
    });
    return flag(tx, order, "PAID_AFTER_CLOSE", paymentId);
  }
  await tx.order.update({
    where: { id: order.id },
    data: { status: "PAID", paidAt: new Date(), providerPaymentId: payment.id },
  });
  await moveStock(tx, order.lines, -1, -1);
  await tx.cartItem.deleteMany({
    where: {
      userId: order.userId,
      productId: { in: order.lines.map((line) => line.productId) },
    },
  });
  return "PAID";
}

/** The payment that paid (or would have paid) for the order. */
export const ownPayment = (order: LockedOrder) =>
  order.payments.find((p) => p.providerPaymentId === order.providerPaymentId);

/**
 * The refunds of one payment; null is the order's own. A refund naming no
 * payment was made before payments had rows, so it is the order's own too.
 */
export function refundsOf(order: LockedOrder, paymentId: string | null) {
  const own = ownPayment(order)?.id ?? null;
  return order.refunds.filter(
    (r) => (r.paymentId ?? own) === (paymentId ?? own),
  );
}

/** Money already promised back or gone back. */
export const committedRefunds = (order: LockedOrder, paymentId: string) =>
  refundsOf(order, paymentId)
    .filter((r) => !["FAILED", "REJECTED"].includes(r.status))
    .reduce((sum, r) => sum + r.amountPaise, 0n);

export async function applyRefund(tx: Tx, refund: ProviderRefund) {
  const providerPaymentId = refund.payment_id;
  const stored = await tx.orderPayment.findUnique({
    where: { providerPaymentId },
    select: { orderId: true },
  });
  const orderId =
    stored?.orderId ??
    (
      await tx.order.findUnique({
        where: { providerPaymentId },
        select: { id: true },
      })
    )?.id;
  if (!orderId) return "UNKNOWN_ORDER";
  const order = (await lockOrder(tx, orderId))!;
  // lockOrder has given an older order its row.
  const payment = order.payments.find(
    (p) => p.providerPaymentId === providerPaymentId,
  )!;
  const ofPayment = refundsOf(order, payment.id);
  const row = order.refunds.find(
    (r) =>
      r.providerRefundId === refund.id ||
      // The answer to our request may not have been stored yet.
      (!r.providerRefundId && r.id === refund.receipt && r.decidedById),
  );
  if (!row || row.status === "REJECTED")
    // Made outside EVONE, for example in the provider's dashboard.
    return refund.status === "failed"
      ? "IGNORED"
      : flag(tx, order, "UNKNOWN_REFUND", payment.id);
  if (
    !ofPayment.includes(row) ||
    BigInt(refund.amount) !== row.amountPaise ||
    refund.currency !== payment.currency
  )
    return flag(tx, order, "REFUND_MISMATCH", payment.id);
  // PROCESSED is final: a late "failed" or "pending" cannot undo it.
  if (row.status === "PROCESSED") return "DUPLICATE";

  const status = (
    { pending: "PENDING", processed: "PROCESSED", failed: "FAILED" } as const
  )[refund.status];
  // A late "pending" must not revive a failed refund.
  if (status === "PENDING" && row.status !== "APPROVED") return "DUPLICATE";
  await tx.refund.update({
    where: { id: row.id },
    data: {
      status,
      providerRefundId: refund.id,
      ...(status === "PROCESSED" ? { processedAt: new Date() } : {}),
    },
  });
  if (status !== "PROCESSED") return `REFUND_${status}`;

  if (row.cancelOrder && order.status === "PAID") {
    await tx.order.update({
      where: { id: order.id },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    await moveStock(tx, order.lines, 1, 0);
  }
  const returned = ofPayment
    .filter((r) => r.status === "PROCESSED")
    .reduce((sum, r) => sum + r.amountPaise, row.amountPaise);
  if (payment.id === ownPayment(order)?.id && returned >= payment.amountPaise) {
    // The one flag that closes itself, under whoever approved the money back.
    const { count } = await tx.orderReviewFlag.updateMany({
      where: {
        orderId: order.id,
        reason: "PAID_AFTER_CLOSE",
        resolvedAt: null,
      },
      data: {
        resolvedById: row.decidedById!,
        resolvedAt: new Date(),
        resolutionNote: "Refunded in full.",
      },
    });
    if (count) await syncReviewReason(tx, order.id);
  }
  return "REFUND_PROCESSED";
}
