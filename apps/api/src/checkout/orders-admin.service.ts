import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient, Prisma } from "@evone/db";
import type { AdminRefundRequest } from "@evone/contracts";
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
  applyCapture,
  applyRefund,
  closeUnpaid,
  committedRefunds,
  lockOrder,
} from "./transitions.js";
import { adminDetailView, adminView, orderInclude } from "./views.js";

type Action =
  | "ORDER_READ"
  | "ORDER_RECONCILE"
  | "ORDER_CANCEL"
  | "REFUND_REQUEST"
  | "REFUND_APPROVE"
  | "REFUND_REJECT";
type Denied = { error: { status: number; message: string } };
const denied = (status: number, message: string): Denied => ({
  error: { status, message },
});
const include = {
  ...orderInclude,
  user: { select: { publicId: true } },
} as const;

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
          const rows = await tx.order.findMany({
            where:
              view === "all"
                ? { status: { not: "QUOTED" } }
                : {
                    OR: [
                      { reviewReason: { not: null } },
                      {
                        refunds: {
                          some: {
                            status: {
                              in: [
                                "REQUESTED",
                                "APPROVED",
                                "PENDING",
                                "FAILED",
                              ],
                            },
                          },
                        },
                      },
                    ],
                  },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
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
      const { adminId } = await this.act(
        actor,
        requestId,
        "ORDER_CANCEL",
        id,
        async (tx, adminId) => {
          const order = await lockOrder(tx, id);
          if (!order) return denied(404, "Order not found");
          if (order.userId === adminId)
            return denied(403, "Another admin must handle your own order");
          if (!(await closeUnpaid(tx, order, "CANCELLED")))
            return denied(
              409,
              "Cancel a paid order by requesting a full refund with cancellation.",
            );
          return true;
        },
      );
      return this.view(id, adminId);
    });
  }

  requestRefund(
    actor: AuthenticatedActor,
    requestId: string,
    id: string,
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
          if (!order.providerPaymentId)
            return denied(409, "No captured payment to refund.");
          const committed = committedRefunds(order);
          if (committed + amountPaise > order.totalPaise)
            return denied(409, "That is more than is left to refund.");
          if (
            input.cancelOrder &&
            (order.status !== "PAID" || amountPaise !== order.totalPaise)
          )
            return denied(
              409,
              "Cancelling needs a paid order and a refund of the full total.",
            );
          await tx.refund.create({
            data: {
              orderId: id,
              amountPaise,
              reason: input.reason,
              cancelOrder: input.cancelOrder,
              requestedById: adminId,
            },
          });
          return true;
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
          return { ...refund, paymentId: order.providerPaymentId! };
        },
      );
      if (approve)
        await this.send(data.paymentId, data.amountPaise, refundId, requestId);
      return this.view(data.orderId, adminId);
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
        async (tx) =>
          (await tx.order.findUnique({ where: { id } })) ??
          denied(404, "Order not found"),
      );
      if (order.providerOrderId) {
        const payments = await this.provider.payments(order.providerOrderId);
        for (const payment of payments)
          if (payment.order_id === order.providerOrderId)
            await this.db.$transaction((tx) => applyCapture(tx, payment));
        const { providerPaymentId } = await this.db.order.findUniqueOrThrow({
          where: { id },
          select: { providerPaymentId: true },
        });
        if (providerPaymentId)
          for (const refund of await this.provider.refunds(providerPaymentId))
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
