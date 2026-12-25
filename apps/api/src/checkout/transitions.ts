/**
 * Every change of an order's money or stock. All run inside the caller's
 * transaction with the order row locked, so webhook deliveries, reconciliation
 * and people acting at once are serialised.
 */
import type { DbClient, Prisma } from "@evone/db";
import type { ProviderPayment, ProviderRefund } from "./provider.js";

type Tx = Prisma.TransactionClient;

export async function lockOrder(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT 1 FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
  return tx.order.findUnique({
    where: { id },
    include: {
      // One order of product ids everywhere, so stock updates cannot deadlock.
      lines: { orderBy: { productId: "asc" } },
      refunds: { orderBy: { createdAt: "asc" } },
    },
  });
}
export type LockedOrder = NonNullable<Awaited<ReturnType<typeof lockOrder>>>;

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

const flag = async (tx: Tx, id: string, reviewReason: string) => {
  await tx.order.update({ where: { id }, data: { reviewReason } });
  return reviewReason;
};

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
  if (order.providerPaymentId)
    return order.providerPaymentId === payment.id
      ? "DUPLICATE"
      : flag(tx, order.id, "EXTRA_PAYMENT");
  if (
    BigInt(payment.amount) !== order.totalPaise ||
    payment.currency !== order.currency
  )
    return flag(tx, order.id, "AMOUNT_MISMATCH");

  if (order.status !== "PENDING_PAYMENT") {
    // Money arrived for a cancelled or expired order: refund it, ship nothing.
    await tx.order.update({
      where: { id: order.id },
      data: {
        providerPaymentId: payment.id,
        reviewReason: "PAID_AFTER_CLOSE",
      },
    });
    return "PAID_AFTER_CLOSE";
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

/** Money already promised back or gone back. */
export const committedRefunds = (order: LockedOrder) =>
  order.refunds
    .filter((r) => !["FAILED", "REJECTED"].includes(r.status))
    .reduce((sum, r) => sum + r.amountPaise, 0n);

export async function applyRefund(tx: Tx, refund: ProviderRefund) {
  const found = await tx.order.findUnique({
    where: { providerPaymentId: refund.payment_id },
    select: { id: true },
  });
  if (!found) return "UNKNOWN_ORDER";
  const order = (await lockOrder(tx, found.id))!;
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
      : flag(tx, order.id, "UNKNOWN_REFUND");
  if (BigInt(refund.amount) !== row.amountPaise || refund.currency !== "INR")
    return flag(tx, order.id, "REFUND_MISMATCH");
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
  const returned = order.refunds
    .filter((r) => r.status === "PROCESSED")
    .reduce((sum, r) => sum + r.amountPaise, row.amountPaise);
  if (returned >= order.totalPaise && order.reviewReason === "PAID_AFTER_CLOSE")
    await tx.order.update({
      where: { id: order.id },
      data: { reviewReason: null },
    });
  return "REFUND_PROCESSED";
}
