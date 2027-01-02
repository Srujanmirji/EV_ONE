import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient, Prisma } from "@evone/db";
import type { AdminRefundRequest } from "@evone/contracts";
import { afterCursor } from "../common/page.js";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { reportError } from "../observability/telemetry.js";
import {
  PAYMENT_PROVIDER,
  ProviderRejected,
  type PaymentProvider,
  type ProviderRefund,
} from "./provider.js";
import {
  applyCaptures,
  applyRefund,
  cancelPaid,
  closeUnpaid,
  committedRefunds,
  lockOrder,
  MONEY_HELD,
  ownPayment,
  processedPaise,
  refundsOf,
  syncReviewReason,
} from "./transitions.js";
import { adminDetailView, adminView, orderInclude } from "./views.js";

type Action =
  | "ORDER_READ"
  | "ORDER_RECONCILE"
  | "ORDER_CANCEL"
  | "REFUND_REQUEST"
  | "REFUND_APPROVE"
  | "REFUND_REJECT"
  | "ORDER_REVIEW_RESOLVE";
const UNFINISHED = ["REQUESTED", "APPROVED", "PENDING"];
type Denied = { error: { status: number; message: string } };
const denied = (status: number, message: string): Denied => ({
  error: { status, message },
});
const include = {
  ...orderInclude,
  user: { select: { publicId: true } },
} as const;

class AskProvider extends Error {
  constructor(
    readonly paymentId: string,
    readonly currency: string,
  ) {
    super();
  }
}

/**
 * Staff handling of orders and money. Every call is audited, allowed or not.
 * A refund needs two admins: one asks, another approves.
 */
@Injectable()
export class OrdersAdminService {
  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  list(
    actor: AuthenticatedActor,
    requestId: string,
    view: "attention" | "all",
    cursor?: string,
  ) {
    return this.guard(requestId, async () => {
      const { adminId, data } = await this.act(
        actor,
        requestId,
        "ORDER_READ",
        null,
        async (tx) => {
          // A failed refund is settled once all of its payment has gone back,
          // or once refunds asked for after it was approved add up to it and
          // to every later failure of that payment.
          // shortcut: a retry that fails again counts as a second amount owed,
          // as it looks like one; record what a refund replaces if that bites.
          const failed =
            view === "all"
              ? []
              : await tx.$queryRaw<{ id: string }[]>`
                  SELECT DISTINCT f.order_id AS id
                  FROM refunds f
                  JOIN orders o ON o.id = f.order_id
                  LEFT JOIN order_payments own
                    ON own.provider_payment_id = o.provider_payment_id
                  LEFT JOIN order_payments p
                    ON p.id = COALESCE(f.payment_id, own.id)
                  CROSS JOIN LATERAL (
                    SELECT
                      COALESCE(SUM(r.amount_paise) FILTER (
                        WHERE r.status = 'PROCESSED'), 0) AS returned,
                      COALESCE(SUM(r.amount_paise) FILTER (
                        WHERE r.status = 'PROCESSED'
                          AND r.created_at > f.decided_at), 0) AS since,
                      COALESCE(SUM(r.amount_paise) FILTER (
                        WHERE r.status = 'FAILED'
                          AND r.decided_at >= f.decided_at), 0) AS failed
                    FROM refunds r
                    WHERE r.order_id = f.order_id
                      AND COALESCE(r.payment_id, own.id)
                        IS NOT DISTINCT FROM COALESCE(f.payment_id, own.id)
                  ) t
                  WHERE f.status = 'FAILED'
                    AND t.returned < COALESCE(p.amount_paise, o.total_paise)
                    AND t.since < t.failed`;
          const rows = await tx.order.findMany({
            ...afterCursor<Prisma.OrderWhereInput>(
              view === "all"
                ? { status: { not: "QUOTED" } }
                : {
                    OR: [
                      { reviewReason: { not: null } },
                      {
                        refunds: {
                          some: {
                            status: {
                              in: ["REQUESTED", "APPROVED", "PENDING"],
                            },
                          },
                        },
                      },
                      { id: { in: failed.map((row) => row.id) } },
                    ],
                  },
              cursor?.toLowerCase(),
            ),
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 21,
            include,
          });
          return rows;
        },
      );
      const page = data.slice(0, 20);
      return {
        items: page.map((row) => adminView(row, adminId)),
        nextCursor: data.length > 20 ? page.at(-1)!.id : null,
      };
    });
  }

  /** The audit row names the order whose address was read. */
  get(actor: AuthenticatedActor, requestId: string, id: string) {
    return this.guard(requestId, async () => {
      const { adminId, data } = await this.act(
        actor,
        requestId,
        "ORDER_READ",
        id,
        async (tx) =>
          (await tx.order.findUnique({ where: { id }, include })) ??
          denied(404, "Order not found"),
      );
      return adminDetailView(data, adminId);
    });
  }

  cancel(actor: AuthenticatedActor, requestId: string, id: string) {
    return this.guard(requestId, async () => {
      const attempt = (returnedPaise: bigint | null) =>
        this.act(actor, requestId, "ORDER_CANCEL", id, async (tx, adminId) => {
          const order = await lockOrder(tx, id);
          if (!order) return denied(404, "Order not found");
          if (order.userId === adminId)
            return denied(403, "Another admin must handle your own order");
          const paid = order.status === "PAID";
          // Nothing is left to refund, so no refund can carry the cancellation.
          if (
            paid &&
            (processedPaise(refundsOf(order, null)) >= order.totalPaise ||
              (returnedPaise ?? 0n) >= order.totalPaise)
          )
            await cancelPaid(tx, order);
          // A refund made in the provider's dashboard has no row to add up.
          // Thrown, so that only asking is not audited as a cancellation.
          else if (
            paid &&
            returnedPaise === null &&
            order.reviewFlags.some((f) => f.reason === "UNKNOWN_REFUND")
          )
            throw new AskProvider(order.providerPaymentId!, order.currency);
          else if (!(await closeUnpaid(tx, order, "CANCELLED")))
            return denied(
              409,
              "Cancel a paid order by refunding all that is left, with cancellation.",
            );
          return true;
        });
      const { adminId } = await attempt(null).catch(async (error: unknown) => {
        if (!(error instanceof AskProvider)) throw error;
        // Asked outside the transaction, so no order stays locked meanwhile.
        const refunds = await this.provider.refunds(error.paymentId);
        return attempt(
          refunds
            .filter(
              (r) => r.status === "processed" && r.currency === error.currency,
            )
            .reduce((sum, r) => sum + BigInt(r.amount), 0n),
        );
      });
      return this.view(id, adminId);
    });
  }

  requestRefund(
    actor: AuthenticatedActor,
    requestId: string,
    id: string,
    idempotencyKey: string,
    input: AdminRefundRequest,
  ) {
    return this.guard(requestId, async () => {
      const amountPaise = BigInt(input.amountPaise);
      const { adminId } = await this.act(
        actor,
        requestId,
        "REFUND_REQUEST",
        id,
        async (tx, adminId) => {
          const order = await lockOrder(tx, id);
          if (!order) return denied(404, "Order not found");
          if (order.userId === adminId)
            return denied(403, "Another admin must handle your own order");
          const own = ownPayment(order)?.id;
          const paymentId = input.paymentId?.toLowerCase() ?? own;
          const request = {
            orderId: order.id,
            paymentId,
            amountPaise,
            reason: input.reason,
            cancelOrder: input.cancelOrder,
          };
          const reused = denied(
            409,
            "This Idempotency-Key was used for a different refund.",
          );
          // A repeat is answered before the limits its first copy has used up.
          const first = await tx.refund.findFirst({
            where: { requestedById: adminId, idempotencyKey },
          });
          if (first)
            return Object.entries(request).every(
              ([key, value]) => first[key as keyof typeof request] === value,
            )
              ? true
              : reused;
          if (!paymentId) return denied(409, "No captured payment to refund.");
          const payment = order.payments.find((p) => p.id === paymentId);
          if (!payment) return denied(404, "Payment not found");
          const committed = committedRefunds(order, paymentId);
          if (committed + amountPaise > payment.amountPaise)
            return denied(409, "That is more than is left to refund.");
          if (
            input.cancelOrder &&
            (order.status !== "PAID" ||
              paymentId !== own ||
              // Only money that has gone back: a pending refund can still fail.
              amountPaise !==
                order.totalPaise - processedPaise(refundsOf(order, null)))
          )
            return denied(
              409,
              "Cancelling needs a paid order and a refund of all that is left.",
            );
          // The lock is per order, so another may have just taken this key.
          const { count } = await tx.refund.createMany({
            data: [{ ...request, requestedById: adminId, idempotencyKey }],
            skipDuplicates: true,
          });
          return count ? true : reused;
        },
      );
      return this.view(id, adminId);
    });
  }

  decideRefund(
    actor: AuthenticatedActor,
    requestId: string,
    refundId: string,
    decision: "APPROVE" | "REJECT",
  ) {
    return this.guard(requestId, async () => {
      const approve = decision === "APPROVE";
      const { adminId, data } = await this.act(
        actor,
        requestId,
        approve ? "REFUND_APPROVE" : "REFUND_REJECT",
        refundId,
        async (tx, adminId) => {
          const found = await tx.refund.findUnique({
            where: { id: refundId },
            select: { orderId: true },
          });
          if (!found) return denied(404, "Refund not found");
          const order = (await lockOrder(tx, found.orderId))!;
          const refund = order.refunds.find((r) => r.id === refundId)!;
          if (order.userId === adminId)
            return denied(403, "Another admin must handle your own order");
          if (refund.requestedById === adminId)
            return denied(403, "A different admin must decide this refund");
          // APPROVED again repeats a call whose answer was lost.
          const from = approve ? ["REQUESTED", "APPROVED"] : ["REQUESTED"];
          if (!from.includes(refund.status))
            return denied(
              409,
              "This refund changed. Reload before continuing.",
            );
          await tx.refund.update({
            where: { id: refundId },
            data: {
              status: approve ? "APPROVED" : "REJECTED",
              decidedById: adminId,
              decidedAt: new Date(),
            },
          });
          const sendTo = refund.paymentId
            ? order.payments.find((p) => p.id === refund.paymentId)!
                .providerPaymentId
            : order.providerPaymentId!;
          return { ...refund, sendTo };
        },
      );
      if (approve)
        await this.send(data.sendTo, data.amountPaise, refundId, requestId);
      return this.view(data.orderId, adminId);
    });
  }

  /** Staff have dealt with a flag; the note says how. */
  resolveFlag(
    actor: AuthenticatedActor,
    requestId: string,
    id: string,
    flagId: string,
    note: string,
  ) {
    return this.guard(requestId, async () => {
      const { adminId } = await this.act(
        actor,
        requestId,
        "ORDER_REVIEW_RESOLVE",
        flagId,
        async (tx, adminId) => {
          const order = await lockOrder(tx, id);
          if (!order) return denied(404, "Order not found");
          if (order.userId === adminId)
            return denied(403, "Another admin must handle your own order");
          const flag = order.reviewFlags.find((f) => f.id === flagId);
          if (!flag) return denied(404, "Flag not found");
          if (flag.resolvedAt)
            return denied(409, "This flag changed. Reload before continuing.");
          if (
            MONEY_HELD.includes(flag.reason) &&
            refundsOf(order, flag.paymentId).some((r) =>
              UNFINISHED.includes(r.status),
            )
          )
            return denied(409, "A refund of this payment is still pending.");
          await tx.orderReviewFlag.update({
            where: { id: flagId },
            data: {
              resolvedById: adminId,
              resolvedAt: new Date(),
              resolutionNote: note,
            },
          });
          await syncReviewReason(tx, id);
          return true;
        },
      );
      return this.view(id, adminId);
    });
  }

  /**
   * Asks the provider what really happened and applies it, for webhooks that
   * were lost or late. Server-to-server, so it is as trusted as a signed event.
   */
  reconcile(actor: AuthenticatedActor, requestId: string, id: string) {
    return this.guard(requestId, async () => {
      const { adminId, data: order } = await this.act(
        actor,
        requestId,
        "ORDER_RECONCILE",
        id,
        async (tx, adminId) => {
          const found = await tx.order.findUnique({ where: { id } });
          if (!found) return denied(404, "Order not found");
          if (found.userId === adminId)
            return denied(403, "Another admin must handle your own order");
          return found;
        },
      );
      if (order.providerOrderId) {
        await applyCaptures(
          this.db,
          order.providerOrderId,
          await this.provider.payments(order.providerOrderId),
        );
        const after = await this.db.order.findUniqueOrThrow({
          where: { id },
          select: {
            providerPaymentId: true,
            payments: { select: { providerPaymentId: true } },
          },
        });
        const captured = new Set(
          [after, ...after.payments].map((row) => row.providerPaymentId),
        );
        for (const paymentId of captured)
          if (paymentId)
            for (const refund of await this.provider.refunds(paymentId))
              await this.db.$transaction((tx) => applyRefund(tx, refund));
      }
      return this.view(id, adminId);
    });
  }

  private async send(
    paymentId: string,
    amountPaise: bigint,
    refundId: string,
    requestId: string,
  ) {
    let result: ProviderRefund;
    try {
      result = await this.provider.refund(paymentId, amountPaise, refundId);
    } catch (error) {
      reportError("payment.refund_failed", { requestId });
      if (!(error instanceof ProviderRejected))
        // Unknown outcome: stays APPROVED, to be repeated or reconciled.
        throw new ServiceUnavailableException();
      await this.db.refund.updateMany({
        where: { id: refundId, status: "APPROVED" },
        data: { status: "FAILED" },
      });
      return;
    }
    await this.db.$transaction((tx) => applyRefund(tx, result));
  }

  private async view(id: string, adminId: string) {
    const order = await this.db.order.findUniqueOrThrow({
      where: { id },
      include,
    });
    return adminView(order, adminId);
  }

  /** Permission check, the work and its audit row in one transaction. */
  private async act<T>(
    actor: AuthenticatedActor,
    requestId: string,
    action: Action,
    resourceId: string | null,
    work: (
      tx: Prisma.TransactionClient,
      adminId: string,
    ) => Promise<T | Denied>,
  ) {
    const result = await this.db.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: {
          authIssuer_authProviderId: {
            authIssuer: actor.issuer,
            authProviderId: actor.subject,
          },
        },
        include: {
          roles: {
            where: {
              active: true,
              scopeType: "GLOBAL",
              scopeId: null,
              role: "ADMIN",
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
          },
        },
      });
      const data =
        user?.status === "ACTIVE" && user.roles.length
          ? await work(tx, user.id)
          : denied(403, "Admin permission required");
      const refused = typeof data === "object" && data && "error" in data;
      // Denials are returned, not thrown, so their audit row commits.
      await tx.auditEvent.create({
        data: {
          actorUserId: user?.id ?? null,
          scope: "ACCOUNT",
          scopeId: user?.id ?? resourceId ?? requestId,
          resourceId,
          action,
          outcome: refused ? "DENIED" : "ALLOWED",
          requestId,
        },
      });
      return refused ? data : { adminId: user!.id, data: data as T };
    });
    if ("error" in result)
      throw new HttpException(result.error.message, result.error.status);
    return result;
  }

  private async guard<T>(requestId: string, work: () => Promise<T>) {
    try {
      return { data: await work(), meta: { requestId } };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      reportError("checkout.admin_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }
}
