/**
 * Every change of an order's money or stock. All run inside the caller's
 * transaction with the order row locked, so webhook deliveries, reconciliation
 * and people acting at once are serialised.
 */
import type { DbClient, Prisma } from "@evone/db";
import { reportError } from "../observability/telemetry.js";
import {
  ProviderRejected,
  type PaymentProvider,
  type ProviderPayment,
  type ProviderRefund,
} from "./provider.js";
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

/** Applies what the provider says happened to one of our provider orders. */
export async function applyCaptures(
  db: DbClient,
  providerOrderId: string,
  payments: ProviderPayment[],
) {
  for (const payment of payments)
    if (payment.order_id === providerOrderId)
      await db.$transaction((tx) => applyCapture(tx, payment));
}

const within = <T>(work: Promise<T>, ms: number) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Provider is slow")), ms);
    void work.then(resolve, reject).finally(() => clearTimeout(timer));
  });

/**
 * Returns held stock from payments that were never completed. The provider is
 * asked first, as the webhook for a payment may have been lost; an order it
 * cannot answer for waits for the next run.
 *
 * With `waitMs`, someone's request is waiting: the provider gets that long and
 * one page of orders is looked at. The worker does the rest.
 */
export async function expireOrders(
  db: DbClient,
  now = new Date(),
  provider: PaymentProvider | null = null,
  waitMs?: number,
) {
  let expired = 0;
  // In pages by id, so orders left waiting never stand in the way of others.
  let after: string | undefined;
  do {
    const due = await db.order.findMany({
      where: {
        status: "PENDING_PAYMENT",
        expiresAt: { lt: now },
        ...(after ? { id: { gt: after } } : {}),
      },
      select: { id: true, providerOrderId: true },
      orderBy: { id: "asc" },
      take: 100,
    });
    // Asked together, so an outage costs one timeout and not one per order.
    const answers = await Promise.allSettled(
      due.map(async ({ providerOrderId }) => {
        if (!provider || !providerOrderId) return [];
        const asked = provider.payments(providerOrderId);
        return waitMs === undefined ? asked : within(asked, waitMs);
      }),
    );
    for (const [i, { id, providerOrderId }] of due.entries()) {
      const answer = answers[i]!;
      try {
        if (answer.status === "rejected") {
          // Time will not change a refusal, so staff must see the hold.
          if (answer.reason instanceof ProviderRejected)
            await db.$transaction(async (tx) => {
              const order = await lockOrder(tx, id);
              if (order?.status === "PENDING_PAYMENT")
                await flag(tx, order, "PROVIDER_REJECTED");
            });
          throw answer.reason;
        }
        if (providerOrderId)
          await applyCaptures(db, providerOrderId, answer.value);
        await db.$transaction(async (tx) => {
          const order = await lockOrder(tx, id);
          if (order?.status === "PENDING_PAYMENT" && order.expiresAt < now)
            if (await closeUnpaid(tx, order, "EXPIRED")) expired++;
        });
      } catch (error) {
        if (!provider) throw error;
        reportError("checkout.reconcile_failed");
      }
    }
    after =
      waitMs === undefined && due.length === 100 ? due.at(-1)!.id : undefined;
  } while (after);
  return expired;
}

/** Flags that say money is held which may have to go back. */
export const MONEY_HELD = [
  "EXTRA_PAYMENT",
  "AMOUNT_MISMATCH",
  "PAID_AFTER_CLOSE",
];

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

/**
 * The order lock is what stops the same flag being added twice. A refund's flag
 * stays settled once resolved, because the provider repeats what it reported.
 */
async function flag(
  tx: Tx,
  order: LockedOrder,
  reason: string,
  paymentId: string | null = null,
  providerRefundId: string | null = null,
) {
  const same = order.reviewFlags.find(
    (f) =>
      f.reason === reason &&
      // A flag with no refund id may be about another refund, so it never
      // stands in for one: a second flag is safer than a lost one.
      (providerRefundId
        ? f.providerRefundId === providerRefundId
        : !f.resolvedAt && f.paymentId === paymentId),
  );
  if (same?.resolvedAt) return "DUPLICATE";
  if (!same)
    await tx.orderReviewFlag.create({
      // Not the column default: that is when the transaction began, which can
      // be before the lock was granted.
      data: {
        orderId: order.id,
        reason,
        paymentId,
        providerRefundId,
        createdAt: new Date(),
      },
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

/** Money the provider says has gone back. */
export const processedPaise = (refunds: LockedOrder["refunds"]) =>
  refunds
    .filter((r) => r.status === "PROCESSED")
    .reduce((sum, r) => sum + r.amountPaise, 0n);

/** For a paid order that will not be sent: its stock goes back on the shelf. */
export async function cancelPaid(tx: Tx, order: LockedOrder) {
  await tx.order.update({
    where: { id: order.id },
    data: { status: "CANCELLED", cancelledAt: new Date() },
  });
  await moveStock(tx, order.lines, 1, 0);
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
  if (!row || row.status === "REJECTED") {
    // Made outside EVONE, for example in the provider's dashboard.
    if (refund.status !== "failed")
      return flag(tx, order, "UNKNOWN_REFUND", payment.id, refund.id);
    // Once flagged, staff may be expecting money that is not coming.
    return order.reviewFlags.some((f) => f.providerRefundId === refund.id)
      ? flag(tx, order, "REFUND_FAILED", payment.id, refund.id)
      : "IGNORED";
  }
  if (
    !ofPayment.includes(row) ||
    BigInt(refund.amount) !== row.amountPaise ||
    refund.currency !== payment.currency
  )
    return flag(tx, order, "REFUND_MISMATCH", payment.id, refund.id);
  // PROCESSED is final: a late "failed" or "pending" cannot undo it.
  if (row.status === "PROCESSED") return "DUPLICATE";

  const status = (
    { pending: "PENDING", processed: "PROCESSED", failed: "FAILED" } as const
  )[refund.status];
  // A late "pending" must not revive a failed refund.
  if (status === "PENDING" && row.status !== "APPROVED") return "DUPLICATE";
  // Stored as failed already, perhaps before failures were flagged. A flag
  // staff have closed stays closed.
  if (status === "FAILED" && row.status === "FAILED")
    return flag(tx, order, "REFUND_FAILED", payment.id, refund.id);
  await tx.refund.update({
    where: { id: row.id },
    data: {
      status,
      providerRefundId: refund.id,
      ...(status === "PROCESSED" ? { processedAt: new Date() } : {}),
    },
  });
  // A later refund of another item must not hide that this one never arrived.
  if (status === "FAILED")
    return flag(tx, order, "REFUND_FAILED", payment.id, refund.id);
  if (status !== "PROCESSED") return `REFUND_${status}`;

  if (row.cancelOrder && order.status === "PAID") await cancelPaid(tx, order);
  // `row` was read before this update, so it is not counted twice.
  const returned = processedPaise(ofPayment) + row.amountPaise;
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
