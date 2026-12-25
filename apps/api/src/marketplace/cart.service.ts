import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { DbClient } from "@evone/db";
import type { CartResponse } from "@evone/contracts";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import type { AuthenticatedActor } from "../identity/actor.js";
import { reportError } from "../observability/telemetry.js";

type Command =
  | { kind: "read" }
  | {
      kind: "set";
      productId: string;
      quantity: number;
      ifAbsent?: true | undefined;
    }
  | { kind: "remove"; productId: string };

const available = (inventory: { onHand: number; reserved: number } | null) =>
  inventory ? inventory.onHand - inventory.reserved : 0;

/** The active account allowed to buy, or 403. */
export async function shopperId(db: DbClient, actor: AuthenticatedActor) {
  const user = await db.user.findFirst({
    where: {
      authIssuer: actor.issuer,
      authProviderId: actor.subject,
      status: "ACTIVE",
      roles: {
        some: {
          active: true,
          scopeType: "GLOBAL",
          scopeId: null,
          role: { in: ["USER", "ADMIN"] },
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      },
    },
    select: { id: true },
  });
  if (!user) throw new HttpException("Active user permission required", 403);
  return user.id;
}

@Injectable()
export class CartService {
  private readonly demo: { isDemo?: false };

  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(API_CONFIG) config: ApiConfig,
  ) {
    this.demo = config.NODE_ENV === "production" ? { isDemo: false } : {};
  }

  async run(actor: AuthenticatedActor, requestId: string, command: Command) {
    try {
      const userId = await shopperId(this.db, actor);
      if (command.kind === "set") await this.set(userId, command);
      if (command.kind === "remove")
        await this.db.cartItem.deleteMany({
          where: { userId, productId: command.productId.toLowerCase() },
        });
      return { data: await this.read(userId), meta: { requestId } };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      reportError("cart.operation_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }

  // Stock is checked here and again on every read. Nothing is reserved until checkout.
  private async set(
    userId: string,
    command: Extract<Command, { kind: "set" }>,
  ) {
    const productId = command.productId.toLowerCase();
    const product = await this.db.product.findFirst({
      where: { id: productId, active: true, ...this.demo, category: this.demo },
      select: { inventory: { select: { onHand: true, reserved: true } } },
    });
    if (!product) throw new HttpException("Product not found", 404);
    if (available(product.inventory) < command.quantity)
      throw new HttpException(
        "That quantity is not available right now. Try fewer.",
        409,
      );
    const { quantity } = command;
    if (command.ifAbsent) {
      await this.db.cartItem.createMany({
        data: [{ userId, productId, quantity }],
        skipDuplicates: true,
      });
      return;
    }
    await this.db.cartItem.upsert({
      where: { userId_productId: { userId, productId } },
      create: { userId, productId, quantity },
      update: { quantity },
    });
  }

  private async read(userId: string): Promise<CartResponse["data"]> {
    // One query, so prices, stock and visibility come from the same moment.
    const rows = await this.db.cartItem.findMany({
      where: { userId },
      orderBy: [{ createdAt: "asc" }, { productId: "asc" }],
      select: {
        productId: true,
        quantity: true,
        product: {
          select: {
            slug: true,
            name: true,
            active: true,
            isDemo: true,
            pricePaise: true,
            category: { select: { isDemo: true } },
            inventory: { select: { onHand: true, reserved: true } },
          },
        },
      },
    });
    let subtotal = 0n;
    const items = rows.map(({ productId, quantity, product }) => {
      const hiddenDemo =
        this.demo.isDemo === false &&
        (product.isDemo || product.category.isDemo);
      if (!product.active || hiddenDemo)
        return { status: "UNAVAILABLE" as const, productId, quantity };
      const enough = available(product.inventory) >= quantity;
      const line = product.pricePaise * BigInt(quantity);
      if (enough) subtotal += line;
      return {
        status: enough ? ("AVAILABLE" as const) : ("NOT_ENOUGH_STOCK" as const),
        productId,
        quantity,
        slug: product.slug,
        name: product.name,
        isDemo: product.isDemo,
        unitPricePaise: product.pricePaise.toString(),
        lineTotalPaise: line.toString(),
      };
    });
    return { items, subtotalPaise: subtotal.toString() };
  }
}
