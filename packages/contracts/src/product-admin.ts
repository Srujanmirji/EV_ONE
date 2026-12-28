import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";

// PostgreSQL text cannot hold NUL; refuse it here instead of failing as a 503.
const noNul = (value: string) => !value.includes("\u0000");
const text = (max: number) =>
  z.string().trim().min(1).max(max).refine(noNul, "Invalid character");
const Status = z.enum(["CONFIRMED", "UNCONFIRMED", "INCOMPATIBLE"]);
const slug = z
  .string()
  .max(160)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const ProductFields = component(
  "ProductFields",
  z.strictObject({
    sku: text(64),
    slug,
    name: text(200),
    description: text(5000),
    categoryId: z.uuid(),
    pricePaise: z.string().regex(/^[1-9]\d{0,14}$/),
    taxClass: text(64),
    active: z.boolean(),
  }),
);
export type ProductFields = z.infer<typeof ProductFields>;

export const ProductParams = z.strictObject({ id: z.uuid() });
export const ProductListQuery = z.strictObject({ cursor: z.uuid().optional() });
export const ProductVariantQuery = z.strictObject({ q: text(100) });
export const ProductCategoryCreateRequest = component(
  "ProductCategoryCreateRequest",
  z.strictObject({ name: text(160), slug }),
);
export type ProductCategoryCreateRequest = z.infer<
  typeof ProductCategoryCreateRequest
>;
export const ProductCreateRequest = component(
  "ProductCreateRequest",
  z.strictObject({ fields: ProductFields }),
);

export const ProductChangeRequest = component(
  "ProductChangeRequest",
  z.discriminatedUnion("action", [
    z.strictObject({
      action: z.literal("DETAILS"),
      updatedAt: z.iso.datetime(),
      fields: ProductFields,
    }),
    z.strictObject({
      action: z.literal("STOCK"),
      version: z.int().positive(),
      onHand: z.int().min(0).max(1_000_000),
    }),
    z.strictObject({
      action: z.literal("COMPATIBILITY"),
      variantId: z.uuid(),
      status: Status,
      notes: z
        .string()
        .trim()
        .max(1000)
        .refine(noNul, "Invalid character")
        .nullable(),
      /** The verdict the admin was looking at; null if there was none. */
      expected: z
        .strictObject({ status: Status, notes: z.string().nullable() })
        .nullable(),
    }),
    z.strictObject({
      action: z.literal("ADD_PHOTO"),
      mediaAssetId: z.uuid(),
      alt: text(300),
    }),
    z.strictObject({ action: z.literal("REMOVE_PHOTO"), photoId: z.uuid() }),
  ]),
);
export type ProductChangeRequest = z.infer<typeof ProductChangeRequest>;

export const AdminProduct = component(
  "AdminProduct",
  z.strictObject({
    id: z.uuid(),
    updatedAt: z.iso.datetime(),
    fields: ProductFields,
    inventory: z.strictObject({
      onHand: z.int(),
      reserved: z.int(),
      version: z.int(),
    }),
    photos: z.array(
      z.strictObject({
        id: z.uuid(),
        alt: z.string(),
        /** Short-lived signed link; null when there is no safe copy. */
        previewUrl: z.url().nullable().optional(),
      }),
    ),
    compatibility: z.array(
      z.strictObject({
        variantId: z.uuid(),
        vehicle: z.string(),
        status: z.enum(["CONFIRMED", "UNCONFIRMED", "INCOMPATIBLE"]),
        notes: z.string().nullable(),
        validatedAt: z.iso.datetime().nullable(),
      }),
    ),
  }),
);
export type AdminProduct = z.infer<typeof AdminProduct>;
export const AdminProductResponse = dataEnvelope(
  "AdminProductResponse",
  AdminProduct,
);

const Category = z.strictObject({ id: z.uuid(), name: z.string() });
export const AdminProductListResponse = dataEnvelope(
  "AdminProductListResponse",
  z.strictObject({
    items: z.array(
      z.strictObject({
        id: z.uuid(),
        sku: z.string(),
        name: z.string(),
        pricePaise: z.string(),
        active: z.boolean(),
        available: z.int(),
      }),
    ),
    nextCursor: z.uuid().nullable(),
    categories: z.array(Category),
  }),
);
export type AdminProductListResponse = z.infer<typeof AdminProductListResponse>;
export const ProductCategoryResponse = dataEnvelope(
  "ProductCategoryResponse",
  Category,
);
export const ProductVariantListResponse = dataEnvelope(
  "ProductVariantListResponse",
  z.strictObject({
    items: z.array(z.strictObject({ id: z.uuid(), vehicle: z.string() })),
  }),
);
export type ProductVariantListResponse = z.infer<
  typeof ProductVariantListResponse
>;
