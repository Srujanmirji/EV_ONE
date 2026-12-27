import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient, Prisma } from "@evone/db";
import type { DeliveryAddress } from "@evone/contracts";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { shopperId } from "../marketplace/cart.service.js";
import { reportError } from "../observability/telemetry.js";
import { price, RULES } from "./draft-rules.js";
import { PAYMENT_PROVIDER, type PaymentProvider } from "./provider.js";
import {
  closeUnpaid,
  expireOrders,
  lockOrder,
  releaseStock,
  reserveStock,
} from "./transitions.js";
import { customerView, orderInclude } from "./views.js";

export const QUOTE_MS = 15 * 60_000;
export const STOCK_HOLD_MS = 30 * 60_000;
/** Well inside the 8 s after which the web gateway gives up. */
const PROVIDER_WAIT_MS = 2_000;
/** Stock holds left unpaid in a day before another is refused. */
const UNPAID_HOLDS_A_DAY = 3;

const conflict = (message: string) => new HttpException(message, 409);
const missing = () => new HttpException("Order not found", 404);
const changed = () =>
  conflict("Prices or stock changed. Review your cart and get a new total.");

@Injectable()
export class CheckoutService {
  private readonly production: boolean;

  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(API_CONFIG) config: ApiConfig,
  ) {
    this.production = config.NODE_ENV === "production";
  }

  /** Priced from the stored cart and frozen: this is what will be charged. */
  quote(
    actor: AuthenticatedActor,
    requestId: string,
    address: DeliveryAddress,
  ) {
    return this.guard(requestId, async () => {
      const userId = await shopperId(this.db, actor);
      await this.expireDue();
      const id = await this.db.$transaction(async (tx) => {
        await tx.order.deleteMany({ where: { userId, status: "QUOTED" } });
        const cart = await tx.cartItem.findMany({
          where: { userId },
          orderBy: { productId: "asc" },
          include: { product: { include: this.productWith } },
        });
        if (!cart.length) throw conflict("Your cart is empty.");
        const priced = price(
          cart.map(({ productId, quantity, product }) => {
            if (!this.sellable(product, quantity)) throw changed();
            return {
              productId,
              quantity,
              sku: product.sku,
              name: product.name,
              taxClass: product.taxClass,
              unitPricePaise: product.pricePaise,
            };
          }),
        );
        const { lines, ...totals } = priced;
        const order = await tx.order.create({
          data: {
            userId,
            ...totals,
            rulesVersion: RULES.version,
            address,
            expiresAt: new Date(Date.now() + QUOTE_MS),
            lines: { create: lines },
          },
          select: { id: true },
        });
        return order.id;
      });
      return this.view(userId, id);
    });
  }

  /** Holds the stock, then opens a provider order for the quoted total. */
  pay(actor: AuthenticatedActor, requestId: string, id: string) {
    return this.guard(requestId, async () => {
      const userId = await shopperId(this.db, actor);
      await this.expireDue();
      const amount = await this.db.$transaction(async (tx) => {
        // One payment start at a time per person.
        await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
        const order = await lockOrder(tx, id);
        if (!order || order.userId !== userId) throw missing();
        if (order.status === "PENDING_PAYMENT" && order.providerOrderId)
          return null;
        if (order.status !== "QUOTED")
          throw conflict("This order can no longer be paid.");
        if (
          order.expiresAt < new Date() ||
          order.rulesVersion !== RULES.version
        )
          throw conflict("This total has expired. Get a new one.");
        if (
          await tx.order.count({
            where: { userId, status: "PENDING_PAYMENT" },
          })
        )
          throw conflict(
            "Another order is waiting for payment. Finish or cancel it first.",
          );
        // Re-quoting after each abandoned hold would keep stock for ever.
        const abandoned = await tx.order.count({
          where: {
            userId,
            status: { in: ["CANCELLED", "EXPIRED"] },
            providerOrderId: { not: null },
            paidAt: null,
            createdAt: { gt: new Date(Date.now() - 86_400_000) },
          },
        });
        if (abandoned >= UNPAID_HOLDS_A_DAY)
          throw conflict(
            "Too many unpaid orders in the last day. Try again tomorrow.",
          );
        for (const line of order.lines) {
          const product = await tx.product.findUnique({
            where: { id: line.productId },
            include: this.productWith,
          });
          if (
            !product ||
            !this.sellable(product, line.quantity) ||
            product.pricePaise !== line.unitPricePaise
          )
            throw changed();
        }
        if (!(await reserveStock(tx, order.lines))) throw changed();
        await tx.order.update({
          where: { id },
          data: {
            status: "PENDING_PAYMENT",
            expiresAt: new Date(Date.now() + STOCK_HOLD_MS),
          },
        });
        return order.totalPaise;
      });
      if (amount !== null) await this.open(id, amount, requestId);
      return this.view(userId, id);
    });
  }

  private expireDue() {
    return expireOrders(this.db, new Date(), this.provider, PROVIDER_WAIT_MS);
  }

  list(actor: AuthenticatedActor, requestId: string, cursor?: string) {
    return this.guard(requestId, async () => {
      const userId = await shopperId(this.db, actor);
      const rows = await this.db.order.findMany({
        where: { userId, status: { not: "QUOTED" } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        take: 21,
        include: orderInclude,
      });
      const page = rows.slice(0, 20);
      return {
        items: page.map((row) => customerView(row, this.provider)),
        nextCursor: rows.length > 20 ? page.at(-1)!.id : null,
      };
    });
  }

  get(actor: AuthenticatedActor, requestId: string, id: string) {
    return this.guard(requestId, async () =>
      this.view(await shopperId(this.db, actor), id),
    );
  }

  cancel(actor: AuthenticatedActor, requestId: string, id: string) {
    return this.guard(requestId, async () => {
      const userId = await shopperId(this.db, actor);
      await this.db.$transaction(async (tx) => {
        const order = await lockOrder(tx, id);
        if (!order || order.userId !== userId) throw missing();
        if (order.status === "CANCELLED") return;
        if (!(await closeUnpaid(tx, order, "CANCELLED")))
          throw conflict(
            "Only an unpaid order can be cancelled here. EVONE staff handle paid orders.",
          );
      });
      return this.view(userId, id);
    });
  }

  private readonly productWith = {
    category: { select: { isDemo: true } },
    inventory: { select: { onHand: true, reserved: true } },
  } satisfies Prisma.ProductInclude;

  private sellable(
    product: {
      active: boolean;
      isDemo: boolean;
      category: { isDemo: boolean };
      inventory: { onHand: number; reserved: number } | null;
    },
    quantity: number,
  ) {
    const demo = product.isDemo || product.category.isDemo;
    const stock = product.inventory;
    return (
      product.active &&
      !(this.production && demo) &&
      !!stock &&
      stock.onHand - stock.reserved >= quantity
    );
  }

  private async open(id: string, amount: bigint, requestId: string) {
    let providerOrderId: string;
    try {
      providerOrderId = (await this.provider.createOrder(amount, id)).id;
    } catch {
      reportError("checkout.provider_order_failed", { requestId });
      // Give the stock back and leave the quote payable.
      await this.db.$transaction(async (tx) => {
        const order = await lockOrder(tx, id);
        if (order?.status !== "PENDING_PAYMENT" || order.providerOrderId)
          return;
        await releaseStock(tx, order);
        await tx.order.update({
          where: { id },
          data: {
            status: "QUOTED",
            expiresAt: new Date(Date.now() + QUOTE_MS),
          },
        });
      });
      throw new ServiceUnavailableException();
    }
    const { count } = await this.db.order.updateMany({
      where: { id, status: "PENDING_PAYMENT", providerOrderId: null },
      data: { providerOrderId },
    });
    if (!count) throw conflict("This order changed. Reload before continuing.");
  }

  private async view(userId: string, id: string) {
    const order = await this.db.order.findFirst({
      where: { id, userId },
      include: orderInclude,
    });
    if (!order) throw missing();
    return customerView(order, this.provider);
  }

  private async guard<T>(requestId: string, work: () => Promise<T>) {
    try {
      return { data: await work(), meta: { requestId } };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      reportError("checkout.operation_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }
}
