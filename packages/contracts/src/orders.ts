import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";

const paise = z.string().regex(/^\d+$/);
const when = z.iso.datetime();
/** Positive paise, sent as a string so no float can touch it. */
const amount = z.string().regex(/^[1-9]\d{0,14}$/);

export const DeliveryAddress = component(
  "DeliveryAddress",
  z.strictObject({
    name: z.string().trim().min(2).max(100),
    phone: z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number"),
    line1: z.string().trim().min(3).max(150),
    line2: z.string().trim().max(150).optional(),
    city: z.string().trim().min(2).max(80),
    state: z.string().trim().min(2).max(80),
    pincode: z.string().regex(/^[1-9]\d{5}$/, "Enter a 6-digit PIN code"),
  }),
);
export type DeliveryAddress = z.infer<typeof DeliveryAddress>;

export const OrderParams = z.strictObject({ id: z.uuid() });
export const CheckoutQuoteRequest = component(
  "CheckoutQuoteRequest",
  z.strictObject({ address: DeliveryAddress }),
);

export const OrderStatus = component(
  "OrderStatus",
  z.enum(["QUOTED", "PENDING_PAYMENT", "PAID", "CANCELLED", "EXPIRED"]),
);
export type OrderStatus = z.infer<typeof OrderStatus>;

const view = {
  id: z.uuid(),
  status: OrderStatus,
  createdAt: when,
  expiresAt: when,
  paidAt: when.nullable(),
  cancelledAt: when.nullable(),
  currency: z.literal("INR"),
  subtotalPaise: paise,
  shippingPaise: paise,
  /** GST already inside the prices, shown for information. Draft rules. */
  taxIncludedPaise: paise,
  totalPaise: paise,
  refundedPaise: paise,
  /** Shipping, tax and returns rules are unapproved while this is true. */
  draftRules: z.boolean(),
  rulesVersion: z.string(),
  returnsNote: z.string(),
  lines: z.array(
    z.strictObject({
      productId: z.uuid(),
      name: z.string(),
      quantity: z.int(),
      unitPricePaise: paise,
      lineTotalPaise: paise,
    }),
  ),
};

export const Order = component(
  "Order",
  z.strictObject({
    ...view,
    address: DeliveryAddress,
    /** What a payment page needs. Present only while payment is awaited. */
    payment: z
      .strictObject({
        provider: z.enum(["fake", "razorpay"]),
        providerOrderId: z.string(),
        keyId: z.string().nullable(),
      })
      .nullable(),
    /** A late or mismatched capture is waiting for staff. */
    paymentUnderReview: z.boolean().optional(),
  }),
);
export type Order = z.infer<typeof Order>;
export const OrderResponse = dataEnvelope("OrderResponse", Order);

export const OrderListQuery = z.strictObject({ cursor: z.uuid().optional() });
export const OrderListResponse = dataEnvelope(
  "OrderListResponse",
  z.strictObject({ items: z.array(Order), nextCursor: z.uuid().nullable() }),
);

export const RefundStatus = component(
  "RefundStatus",
  z.enum([
    "REQUESTED",
    "APPROVED",
    "PENDING",
    "PROCESSED",
    "FAILED",
    "REJECTED",
  ]),
);

export const OrderPaymentKind = component(
  "OrderPaymentKind",
  z.enum(["ORDER", "EXTRA", "MISMATCH"]),
);
export type OrderPaymentKind = z.infer<typeof OrderPaymentKind>;

const adminFields = {
  ...view,
  accountId: z.uuid(),
  reviewReason: z.string().nullable(),
  providerOrderId: z.string().nullable(),
  providerPaymentId: z.string().nullable(),
  refunds: z.array(
    z.strictObject({
      id: z.uuid(),
      status: RefundStatus,
      amountPaise: paise,
      reason: z.string(),
      cancelOrder: z.boolean(),
      /** The signed-in admin asked for it, so someone else must decide. */
      requestedByMe: z.boolean(),
      createdAt: when,
      /** The payment the money leaves from; null only if none was recorded. */
      paymentId: z.uuid().nullable(),
    }),
  ),
  payments: z
    .array(
      z.strictObject({
        id: z.uuid(),
        kind: OrderPaymentKind,
        providerPaymentId: z.string(),
        amountPaise: paise,
        /** Not fixed to INR: a mismatched capture can be another currency. */
        currency: z.string().length(3),
        refundedPaise: paise,
        recordedAt: when,
      }),
    )
    .optional(),
  reviewFlags: z
    .array(
      z.strictObject({
        id: z.uuid(),
        reason: z.string(),
        paymentId: z.uuid().nullable(),
        createdAt: when,
        resolvedAt: when.nullable(),
        resolutionNote: z.string().nullable(),
      }),
    )
    .optional(),
};
/** Lists and staff actions carry no delivery address. */
export const AdminOrder = component("AdminOrder", z.strictObject(adminFields));
export type AdminOrder = z.infer<typeof AdminOrder>;
export const AdminOrderResponse = dataEnvelope(
  "AdminOrderResponse",
  AdminOrder,
);
/** One order, read on purpose: the only staff response with the address. */
export const AdminOrderDetail = component(
  "AdminOrderDetail",
  z.strictObject({ ...adminFields, address: DeliveryAddress }),
);
export type AdminOrderDetail = z.infer<typeof AdminOrderDetail>;
export const AdminOrderDetailResponse = dataEnvelope(
  "AdminOrderDetailResponse",
  AdminOrderDetail,
);
export const AdminOrderListQuery = z.strictObject({
  view: z.enum(["attention", "all"]).default("attention"),
  cursor: z.uuid().optional(),
});
export const AdminOrderListResponse = dataEnvelope(
  "AdminOrderListResponse",
  z.strictObject({
    items: z.array(AdminOrder),
    nextCursor: z.uuid().nullable(),
  }),
);
export const AdminRefundRequest = component(
  "AdminRefundRequest",
  z.strictObject({
    amountPaise: amount,
    reason: z.string().trim().min(3).max(500),
    /** Also cancel a paid order; must refund everything not yet returned. */
    cancelOrder: z.boolean().default(false),
    /** Which captured payment to refund; the order's own if left out. */
    paymentId: z.uuid().optional(),
  }),
);
export type AdminRefundRequest = z.infer<typeof AdminRefundRequest>;
export const AdminRefundHeaders = z.strictObject({
  "Idempotency-Key": z.uuid(),
});
export const OrderReviewFlagParams = z.strictObject({
  id: z.uuid(),
  flagId: z.uuid(),
});
export const OrderReviewResolveRequest = component(
  "OrderReviewResolveRequest",
  z.strictObject({
    note: z
      .string()
      .trim()
      .min(1)
      .max(500)
      // PostgreSQL text cannot hold NUL.
      .refine((value) => !value.includes("\u0000")),
  }),
);
export type OrderReviewResolveRequest = z.infer<
  typeof OrderReviewResolveRequest
>;
export const AdminRefundDecision = component(
  "AdminRefundDecision",
  z.strictObject({ decision: z.enum(["APPROVE", "REJECT"]) }),
);
export const PaymentWebhookResponse = dataEnvelope(
  "PaymentWebhookResponse",
  z.strictObject({ received: z.literal(true) }),
);
