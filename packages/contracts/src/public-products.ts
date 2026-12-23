import { z } from "zod";
import { dataEnvelope } from "./common.js";

const slug = z
  .string()
  .max(160)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const PublicProductListQuery = z.strictObject({
  category: slug.optional(),
  variantId: z.uuid().optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(48).default(12),
});
export type PublicProductListQuery = z.infer<typeof PublicProductListQuery>;

export const PublicProductListResponse = dataEnvelope(
  "PublicProductListResponse",
  z.strictObject({
    products: z.array(
      z.strictObject({
        id: z.uuid(),
        slug: z.string(),
        name: z.string(),
        description: z.string(),
        pricePaise: z.string(),
        category: z.string(),
        inStock: z.boolean(),
        isDemo: z.boolean(),
        /**
         * Null without a vehicle filter. With one, CONFIRMED only when an admin
         * confirmed this product for that exact variant.
         */
        fit: z.enum(["CONFIRMED", "NOT_CHECKED"]).nullable(),
      }),
    ),
    nextCursor: z.uuid().nullable(),
    categories: z.array(z.strictObject({ slug: z.string(), name: z.string() })),
    vehicles: z.array(z.strictObject({ id: z.uuid(), label: z.string() })),
  }),
);
export type PublicProductListResponse = z.infer<
  typeof PublicProductListResponse
>;

export const PublicProductPathParams = z.strictObject({ slug });
export const PublicProductDetailQuery = z.strictObject({
  variantId: z.uuid().optional(),
});
export const PublicProductPhotoParams = PublicProductPathParams.extend({
  photoId: z.uuid(),
});
export const publicProductPhotoPath = (slug: string, photoId: string) =>
  `/api/v1/products/${slug}/photos/${photoId}`;

export const PublicProductDetailResponse = dataEnvelope(
  "PublicProductDetailResponse",
  z.strictObject({
    id: z.uuid(),
    slug: z.string(),
    name: z.string(),
    description: z.string(),
    pricePaise: z.string(),
    category: z.strictObject({ slug: z.string(), name: z.string() }),
    inStock: z.boolean(),
    isDemo: z.boolean(),
    /**
     * Null without a vehicle. CONFIRMED needs an admin confirmation of that
     * exact variant with no notes; anything unknown is UNCONFIRMED.
     */
    fit: z.enum(["CONFIRMED", "UNCONFIRMED", "INCOMPATIBLE"]).nullable(),
    vehicles: z.array(z.strictObject({ id: z.uuid(), label: z.string() })),
    photos: z
      .array(
        z.strictObject({
          id: z.uuid(),
          alt: z.string(),
          previewPath: z
            .string()
            .regex(/^\/api\/v1\/products\/[a-z0-9-]+\/photos\/[a-f0-9-]+$/)
            .optional(),
        }),
      )
      .max(12),
  }),
);
export type PublicProductDetailResponse = z.infer<
  typeof PublicProductDetailResponse
>;
