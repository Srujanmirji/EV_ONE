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
    phone: z.string().regex(/^[6-9]\d{9}$/),
    consent: z.literal(true),
  }),
  "consent must be true: the buyer agrees to share the message and phone number with this listing's seller.",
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
  }),
);
export type Enquiry = z.infer<typeof Enquiry>;

export const EnquiryResponse = dataEnvelope("EnquiryResponse", Enquiry);
export const BuyerEnquiryListResponse = dataEnvelope(
  "BuyerEnquiryListResponse",
  z.array(Enquiry),
);
