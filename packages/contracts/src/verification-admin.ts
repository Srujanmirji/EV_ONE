import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";

export const VerificationRecordStatus = z.enum([
  "PENDING",
  "APPROVED",
  "REVOKED",
]);
export const VerificationParams = z.strictObject({ id: z.uuid() });
export const VerificationListQuery = z.strictObject({
  status: VerificationRecordStatus.default("PENDING"),
  cursor: z.uuid().optional(),
});

// The signed bytes are stored as sent, so the payload is never trimmed.
export const VerificationSubmitRequest = component(
  "VerificationSubmitRequest",
  z.strictObject({
    reportPayload: z
      .string()
      .min(1, "Paste the signed report exactly as received")
      .max(4096),
    reportSignature: z.base64("Signature must be base64").min(1).max(512),
    evidenceRef: z
      .string()
      .trim()
      .min(1, "Say where the original report is filed")
      .max(512),
  }),
);

export const VerificationRecord = component(
  "VerificationRecord",
  z.strictObject({
    id: z.uuid(),
    listingId: z.uuid(),
    listingSlug: z.string(),
    vehicle: z.string(),
    year: z.int(),
    status: VerificationRecordStatus,
    issuer: z.string(),
    method: z.string(),
    evidenceRef: z.string(),
    inspectedOn: z.iso.date(),
    expiresAt: z.iso.datetime(),
    createdById: z.uuid().nullable(),
    createdAt: z.iso.datetime(),
    approverId: z.uuid().nullable(),
    approvedAt: z.iso.datetime().nullable(),
    revokedById: z.uuid().nullable(),
    revokedAt: z.iso.datetime().nullable(),
    badgeShowing: z.boolean(),
    canApprove: z.boolean(),
  }),
);
export type VerificationRecord = z.infer<typeof VerificationRecord>;
export const VerificationRecordResponse = dataEnvelope(
  "VerificationRecordResponse",
  VerificationRecord,
);
export const VerificationRecordListResponse = dataEnvelope(
  "VerificationRecordListResponse",
  z.strictObject({
    items: z.array(VerificationRecord),
    nextCursor: z.uuid().nullable(),
  }),
);

/** The identifiers a partner must sign for one publication of a listing. */
export const VerificationListingFactsResponse = dataEnvelope(
  "VerificationListingFactsResponse",
  z.strictObject({
    listingId: z.uuid(),
    variantId: z.uuid(),
    year: z.int(),
    publishedAt: z.iso.datetime(),
    vehicle: z.string(),
  }),
);

export const InspectionPartnerCreateRequest = component(
  "InspectionPartnerCreateRequest",
  z.strictObject({
    name: z.string().trim().min(1, "Enter the partner name").max(160),
    publicKey: z
      .string()
      .trim()
      .min(1, "Paste the partner public key")
      .max(512),
  }),
);
export const InspectionPartnerStatusRequest = component(
  "InspectionPartnerStatusRequest",
  z.strictObject({ status: z.enum(["ACTIVE", "SUSPENDED"]) }),
);
export const InspectionPartnerRecord = component(
  "InspectionPartnerRecord",
  z.strictObject({
    id: z.uuid(),
    name: z.string(),
    publicKey: z.string(),
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED"]),
    createdById: z.uuid().nullable(),
    approvedById: z.uuid().nullable(),
    canActivate: z.boolean(),
  }),
);
export type InspectionPartnerRecord = z.infer<typeof InspectionPartnerRecord>;
export const InspectionPartnerResponse = dataEnvelope(
  "InspectionPartnerResponse",
  InspectionPartnerRecord,
);
export const InspectionPartnerListResponse = dataEnvelope(
  "InspectionPartnerListResponse",
  z.strictObject({ items: z.array(InspectionPartnerRecord) }),
);
