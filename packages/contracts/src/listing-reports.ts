import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";

export const ListingReportCategory = component(
  "ListingReportCategory",
  z.enum([
    "SCAM_OR_FRAUD",
    "WRONG_DETAILS",
    "NOT_AVAILABLE",
    "COPIED_PHOTOS",
    "OTHER",
  ]),
);
export type ListingReportCategory = z.infer<typeof ListingReportCategory>;
const ReportStatus = z.enum(["OPEN", "RESOLVED", "DISMISSED"]);

export const ListingReportCreate = component(
  "ListingReportCreate",
  z
    .strictObject({
      category: ListingReportCategory,
      /** Read by staff only. No personal data. */
      note: z
        .string()
        .trim()
        .min(10)
        .max(500)
        // PostgreSQL text cannot hold NUL.
        .refine((value) => !value.includes("\u0000"))
        .optional(),
    })
    .superRefine((input, ctx) => {
      if (input.category === "OTHER" && !input.note)
        ctx.addIssue({
          code: "custom",
          path: ["note"],
          message: "Say what is wrong (at least 10 characters)",
        });
    }),
);
export type ListingReportCreate = z.infer<typeof ListingReportCreate>;

export const ListingReport = component(
  "ListingReport",
  z.strictObject({
    id: z.uuid(),
    listingId: z.uuid(),
    category: ListingReportCategory,
    status: ReportStatus,
    createdAt: z.iso.datetime(),
  }),
);
export type ListingReport = z.infer<typeof ListingReport>;
export const ListingReportResponse = dataEnvelope(
  "ListingReportResponse",
  ListingReport,
);

/** Staff view. Carries nothing that identifies the reporter. */
export const AdminListingReport = component(
  "AdminListingReport",
  z.strictObject({
    ...ListingReport.shape,
    listingSlug: z.string(),
    /** Null when the listing no longer names a vehicle. */
    listingTitle: z.string().nullable(),
    note: z.string().nullable(),
    triagedAt: z.iso.datetime().nullable(),
  }),
);
export type AdminListingReport = z.infer<typeof AdminListingReport>;
export const AdminListingReportQuery = z.strictObject({
  status: ReportStatus.default("OPEN"),
  cursor: z.uuid().optional(),
});
export const AdminListingReportParams = z.strictObject({ id: z.uuid() });
export const AdminListingReportDecision = component(
  "AdminListingReportDecision",
  z.strictObject({ status: z.enum(["RESOLVED", "DISMISSED"]) }),
);
export type AdminListingReportDecision = z.infer<
  typeof AdminListingReportDecision
>;
export const AdminListingReportListResponse = dataEnvelope(
  "AdminListingReportListResponse",
  z.strictObject({
    items: z.array(AdminListingReport),
    nextCursor: z.uuid().nullable(),
  }),
);
export const AdminListingReportResponse = dataEnvelope(
  "AdminListingReportResponse",
  AdminListingReport,
);
