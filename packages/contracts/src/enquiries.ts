import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";

export const EnquiryStatus = z.enum([
  "NEW",
  "NOTIFIED",
  "ACKNOWLEDGED",
  "CLOSED",
  "SPAM",
  "BLOCKED",
]);

export const EnquiryCreateRequest = component(
  "EnquiryCreateRequest",
  z.strictObject({
    message: z
      .string()
      .trim()
      .min(10)
      .max(1000)
      // PostgreSQL text cannot hold NUL.
      .refine((value) => !value.includes("\u0000")),
    consent: z.literal(true),
  }),
  "consent must be true: the buyer agrees to share the message and their verified account email with this listing's seller (consent v2).",
);
export type EnquiryCreateRequest = z.infer<typeof EnquiryCreateRequest>;

export const EnquiryParams = z.strictObject({ id: z.uuid() });

export const Enquiry = component(
  "Enquiry",
  z.strictObject({
    id: z.uuid(),
    listingId: z.uuid(),
    status: EnquiryStatus,
    createdAt: z.iso.datetime(),
    /** The buyer's own list only. */
    message: z.string().optional(),
    /** Null while the listing is not publicly visible. */
    listingSlug: z.string().nullable().optional(),
  }),
);
export type Enquiry = z.infer<typeof Enquiry>;

export const EnquiryResponse = dataEnvelope("EnquiryResponse", Enquiry);
export const BuyerEnquiryListResponse = dataEnvelope(
  "BuyerEnquiryListResponse",
  z.array(Enquiry),
);

export const SellerEnquiry = component(
  "SellerEnquiry",
  z.strictObject({
    id: z.uuid(),
    listingId: z.uuid(),
    vehicle: z.string(),
    message: z.string(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    status: EnquiryStatus,
    createdAt: z.iso.datetime(),
  }),
  "email or phone (older enquiries) is set; both are null once the enquiry is closed.",
);
export type SellerEnquiry = z.infer<typeof SellerEnquiry>;
export const SellerEnquiryListResponse = dataEnvelope(
  "SellerEnquiryListResponse",
  z.array(SellerEnquiry),
);

export const SellerEnquiryAction = z.enum([
  "ACKNOWLEDGE",
  "CLOSE",
  "SPAM",
  "BLOCK",
]);
export type SellerEnquiryAction = z.infer<typeof SellerEnquiryAction>;
export const SellerEnquiryActionRequest = component(
  "SellerEnquiryActionRequest",
  z.strictObject({ action: SellerEnquiryAction }),
);

export const FavouriteRequest = component(
  "FavouriteRequest",
  z.strictObject({ listingId: z.uuid() }),
);
export const FavouriteParams = z.strictObject({ id: z.uuid() });
export const Favourite = component(
  "Favourite",
  z.strictObject({
    listingId: z.uuid(),
    slug: z.string(),
    vehicle: z.string(),
    year: z.int(),
    city: z.string(),
    askingPricePaise: z.string(),
  }),
);
export type Favourite = z.infer<typeof Favourite>;
export const FavouriteListResponse = dataEnvelope(
  "FavouriteListResponse",
  z.array(Favourite),
);
export const FavouriteStateResponse = dataEnvelope(
  "FavouriteStateResponse",
  z.strictObject({ saved: z.boolean() }),
);
