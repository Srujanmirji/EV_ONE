import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";
import { EnquiryStatus } from "./enquiries.js";

export const ConsentParams = z.strictObject({ id: z.uuid() });

export const ConsentRecord = component(
  "ConsentRecord",
  z.strictObject({
    /** The enquiry the consent was given for. */
    id: z.uuid(),
    vehicle: z.string(),
    consentVersion: z.string(),
    consentedAt: z.iso.datetime(),
    withdrawnAt: z.iso.datetime().nullable(),
    status: EnquiryStatus,
  }),
  "One consent a buyer gave to share a message and contact details with a seller.",
);
export type ConsentRecord = z.infer<typeof ConsentRecord>;
export const ConsentResponse = dataEnvelope("ConsentResponse", ConsentRecord);
export const ConsentListResponse = dataEnvelope(
  "ConsentListResponse",
  z.array(ConsentRecord),
);

export const DeletionRequest = component(
  "DeletionRequest",
  z.strictObject({
    id: z.uuid(),
    status: z.enum(["PENDING", "CANCELLED", "REJECTED", "COMPLETED"]),
    requestedAt: z.iso.datetime(),
    resolvedAt: z.iso.datetime().nullable(),
  }),
);
export type DeletionRequest = z.infer<typeof DeletionRequest>;
export const DeletionRequestResponse = dataEnvelope(
  "DeletionRequestResponse",
  DeletionRequest.nullable(),
);

const rows = z.array(z.record(z.string(), z.unknown()));
export const AccountExportResponse = dataEnvelope(
  "AccountExportResponse",
  z.strictObject({
    exportedAt: z.iso.datetime(),
    account: z.record(z.string(), z.unknown()),
    roles: rows,
    sessions: rows,
    dealerMemberships: rows,
    dealerInvites: rows,
    articles: rows,
    emailNotices: rows,
    listings: rows,
    photos: rows,
    savedListings: rows,
    enquiriesSent: rows,
    cartItems: rows,
    catalogueDrafts: rows,
    activity: rows,
    deletionRequests: rows,
    /** What the file leaves out, and why. */
    notIncluded: z.array(z.string()),
  }),
);
export type AccountExportResponse = z.infer<typeof AccountExportResponse>;
