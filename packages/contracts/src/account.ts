import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";
import { EnquiryStatus } from "./enquiries.js";

export const MyProfile = component(
  "MyProfile",
  z.strictObject({ displayName: z.string().nullable() }),
);
export type MyProfile = z.infer<typeof MyProfile>;
export const MyProfileResponse = dataEnvelope("MyProfileResponse", MyProfile);
export const MyProfileUpdateRequest = component(
  "MyProfileUpdateRequest",
  z.strictObject({
    /** An empty name removes it. */
    displayName: z
      .string()
      .trim()
      .max(80)
      // No control, invisible or direction-changing characters.
      .refine(
        (value) => !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value),
        "Use letters, numbers, spaces and punctuation only.",
      ),
  }),
);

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

const DeletionStatus = z.enum([
  "PENDING",
  "IN_PROGRESS",
  "CANCELLED",
  "REJECTED",
  "COMPLETED",
]);

export const DeletionRequest = component(
  "DeletionRequest",
  z.strictObject({
    id: z.uuid(),
    status: DeletionStatus,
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
    financeLeads: rows,
    cartItems: rows,
    orders: rows,
    catalogueDrafts: rows,
    activity: rows,
    deletionRequests: rows,
    chargerReports: rows,
    listingReports: rows.optional(),
    /** What the file leaves out, and why. */
    notIncluded: z.array(z.string()),
  }),
);
export type AccountExportResponse = z.infer<typeof AccountExportResponse>;

/** Admin queue. Only COMPLETED erases anything: finance request contact details. */
export const AdminDeletionQuery = z.strictObject({
  view: z.enum(["open", "closed"]).default("open"),
  cursor: z.uuid().optional(),
});
export const AdminDeletionParams = z.strictObject({ id: z.uuid() });
export const AdminDeletionDecision = component(
  "AdminDeletionDecision",
  z
    .strictObject({
      status: z.enum(["IN_PROGRESS", "COMPLETED", "REJECTED"]),
      /** Kept for admins only. No personal data. */
      reason: z.string().trim().min(10).max(500).optional(),
    })
    .superRefine((input, ctx) => {
      if (input.status === "REJECTED" && !input.reason)
        ctx.addIssue({
          code: "custom",
          path: ["reason"],
          message: "Give a reason (at least 10 characters)",
        });
    }),
);
export type AdminDeletionDecision = z.infer<typeof AdminDeletionDecision>;

export const AdminDeletionRequest = component(
  "AdminDeletionRequest",
  z.strictObject({
    ...DeletionRequest.shape,
    resolutionNote: z.string().nullable(),
    accountId: z.uuid(),
    accountStatus: z.enum(["ACTIVE", "SUSPENDED"]),
    /** Sign-in email, to confirm who asked. Null if this server does not hold it. */
    email: z.string().nullable(),
  }),
);
export type AdminDeletionRequest = z.infer<typeof AdminDeletionRequest>;
export const AdminDeletionResponse = dataEnvelope(
  "AdminDeletionResponse",
  AdminDeletionRequest,
);
export const AdminDeletionListResponse = dataEnvelope(
  "AdminDeletionListResponse",
  z.strictObject({
    items: z.array(AdminDeletionRequest),
    nextCursor: z.uuid().nullable(),
  }),
);
