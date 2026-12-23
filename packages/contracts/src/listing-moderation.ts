import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";
import { SellerListingStatus } from "./listings.js";

export const ListingApproveRequest = component(
  "ListingApproveRequest",
  z.strictObject({ version: z.int().positive() }),
);
export const ListingRejectRequest = component(
  "ListingRejectRequest",
  z.strictObject({
    version: z.int().positive(),
    reason: z
      .string()
      .trim()
      .min(10, "Give the seller a reason of at least 10 characters")
      .max(500),
  }),
);
export const ModerationListing = component(
  "ModerationListing",
  z.strictObject({
    id: z.uuid(),
    version: z.int().positive(),
    status: SellerListingStatus,
    updatedAt: z.iso.datetime(),
    vehicle: z.string().nullable(),
    year: z.int().nullable(),
    odometerKm: z.int().nullable(),
    city: z.string().nullable(),
    askingPricePaise: z.string().nullable(),
    ownershipCount: z.int().nullable(),
    conditionNotes: z.string().nullable(),
    photos: z.array(z.string()).max(12),
    /** 60-second links, in photo order; null when a photo has no safe copy. */
    previewUrls: z.array(z.url().nullable()).max(12).optional(),
    history: z.array(
      z.strictObject({
        version: z.int().positive(),
        toStatus: SellerListingStatus,
        actorId: z.uuid(),
        at: z.iso.datetime(),
      }),
    ),
    reviews: z.array(
      z.strictObject({
        decision: z.enum(["APPROVE", "REJECT"]),
        reason: z.string().nullable(),
        reviewerId: z.uuid(),
        at: z.iso.datetime(),
      }),
    ),
  }),
);
export type ModerationListing = z.infer<typeof ModerationListing>;
export const ModerationListingResponse = dataEnvelope(
  "ModerationListingResponse",
  ModerationListing,
);
export const ModerationListingListResponse = dataEnvelope(
  "ModerationListingListResponse",
  z.strictObject({
    items: z.array(
      z.strictObject({
        id: z.uuid(),
        version: z.int().positive(),
        vehicle: z.string().nullable(),
        city: z.string().nullable(),
        submittedAt: z.iso.datetime(),
      }),
    ),
    nextCursor: z.uuid().nullable(),
  }),
);
