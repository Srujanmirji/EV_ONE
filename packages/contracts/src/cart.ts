import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";

export const MAX_CART_QUANTITY = 10;

export const CartItemParams = z.strictObject({ productId: z.uuid() });
// Quantity is the only thing a client may say. Prices and totals are the server's.
export const CartItemRequest = component(
  "CartItemRequest",
  z.strictObject({
    quantity: z.int().min(1).max(MAX_CART_QUANTITY),
    /** Only create the line. An existing quantity is left as it is. */
    ifAbsent: z.literal(true).optional(),
  }),
);

const paise = z.string().regex(/^\d+$/);
export const CartResponse = dataEnvelope(
  "CartResponse",
  z.strictObject({
    items: z.array(
      z.discriminatedUnion("status", [
        z.strictObject({
          status: z.enum(["AVAILABLE", "NOT_ENOUGH_STOCK"]),
          productId: z.uuid(),
          quantity: z.int(),
          slug: z.string(),
          name: z.string(),
          isDemo: z.boolean(),
          unitPricePaise: paise,
          lineTotalPaise: paise,
        }),
        z.strictObject({
          status: z.literal("UNAVAILABLE"),
          productId: z.uuid(),
          quantity: z.int(),
        }),
      ]),
    ),
    /** Sum of AVAILABLE lines only, at current prices. */
    subtotalPaise: paise,
  }),
);
export type CartResponse = z.infer<typeof CartResponse>;
