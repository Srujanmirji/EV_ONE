import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope, Meta } from "./common.js";
import { SellerEnquiry } from "./enquiries.js";
import { SellerListingStatus } from "./listings.js";

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(2)
    .max(max)
    // PostgreSQL text cannot hold NUL.
    .refine((value) => !value.includes("\u0000"));

export const DealerStatus = z.enum([
  "PENDING",
  "APPROVED",
  "REJECTED",
  "SUSPENDED",
]);
export const DealerRole = z.enum(["OWNER", "STAFF"]);
export type DealerRole = z.infer<typeof DealerRole>;

const verification = z
  .strictObject({
    scope: z.string(),
    verifiedOn: z.iso.date(),
    expiresAt: z.iso.datetime(),
  })
  .nullable();
const dealerShape = {
  dealerId: z.uuid(),
  displayName: z.string(),
  legalName: z.string().nullable(),
  city: z.string(),
  status: DealerStatus,
  reviewReason: z.string().nullable(),
  verification,
};

export const DealerMembership = component(
  "DealerMembership",
  z.strictObject({ ...dealerShape, role: DealerRole }),
  "verification is null unless a recorded check is still current.",
);
export type DealerMembership = z.infer<typeof DealerMembership>;
export const DealerMembershipListResponse = dataEnvelope(
  "DealerMembershipListResponse",
  z.array(DealerMembership),
);
export const DealerMembershipResponse = dataEnvelope(
  "DealerMembershipResponse",
  DealerMembership,
);

export const DealerApplicationRequest = component(
  "DealerApplicationRequest",
  z.strictObject({
    legalName: text(160),
    displayName: text(160),
    city: text(120),
    contactPhone: z.string().regex(/^[6-9]\d{9}$/),
  }),
);
export type DealerApplicationRequest = z.infer<typeof DealerApplicationRequest>;

export const DealerParams = z.strictObject({ dealerId: z.uuid() });
export const DealerListingParams = DealerParams.extend({
  listingId: z.uuid(),
});
export const DealerEnquiryParams = DealerParams.extend({
  enquiryId: z.uuid(),
});
export const DealerInviteParams = DealerParams.extend({ inviteId: z.uuid() });
export const DealerMemberParams = DealerParams.extend({ memberId: z.uuid() });

export const DealerInventoryQuery = z.strictObject({
  cursor: z.uuid().optional(),
  status: SellerListingStatus.optional(),
});
const page = {
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
};
export const DealerEnquiryQuery = z.strictObject(page);
export const AdminDealerQuery = z.strictObject(page);
/** These two keep a bare array as data, so the cursor travels in meta. */
const pagedEnvelope = <T extends z.ZodType>(id: string, item: T) =>
  component(
    id,
    z.strictObject({
      data: z.array(item),
      meta: Meta.extend({ nextCursor: z.uuid().nullable().optional() }),
    }),
  );
export const DealerInventoryItem = component(
  "DealerInventoryItem",
  z.strictObject({
    listingId: z.uuid(),
    slug: z.string(),
    vehicle: z.string().nullable(),
    status: SellerListingStatus,
    version: z.int().positive(),
    year: z.int().nullable(),
    city: z.string().nullable(),
    askingPricePaise: z.string().nullable(),
    updatedAt: z.iso.datetime(),
    mine: z.boolean(),
    sellerActive: z.boolean(),
  }),
  "mine: the caller created it and can edit it in the sell wizard. sellerActive false hides it from buyers.",
);
export type DealerInventoryItem = z.infer<typeof DealerInventoryItem>;
export const DealerInventoryResponse = dataEnvelope(
  "DealerInventoryResponse",
  z.strictObject({
    items: z.array(DealerInventoryItem),
    nextCursor: z.uuid().nullable(),
  }),
);
export const DealerInventoryActionRequest = component(
  "DealerInventoryActionRequest",
  z.strictObject({
    version: z.int().positive(),
    action: z.enum(["ARCHIVE", "MARK_SOLD"]),
  }),
);
export const DealerInventoryItemResponse = dataEnvelope(
  "DealerInventoryItemResponse",
  DealerInventoryItem,
);

export const DealerEnquiryListResponse = pagedEnvelope(
  "DealerEnquiryListResponse",
  SellerEnquiry,
);
export const DealerEnquiryAction = z.enum(["ACKNOWLEDGE", "CLOSE"]);
export type DealerEnquiryAction = z.infer<typeof DealerEnquiryAction>;
export const DealerEnquiryActionRequest = component(
  "DealerEnquiryActionRequest",
  z.strictObject({ action: DealerEnquiryAction }),
);
export const DealerEnquiryResponse = dataEnvelope(
  "DealerEnquiryResponse",
  SellerEnquiry,
);

export const DealerTeam = component(
  "DealerTeam",
  z.strictObject({
    members: z.array(
      z.strictObject({
        memberId: z.uuid(),
        role: DealerRole,
        you: z.boolean(),
        joinedAt: z.iso.datetime(),
      }),
    ),
    invites: z.array(
      z.strictObject({
        inviteId: z.uuid(),
        role: DealerRole,
        expiresAt: z.iso.datetime(),
      }),
    ),
  }),
  "memberId is the member's public ID. invites is empty for staff.",
);
export type DealerTeam = z.infer<typeof DealerTeam>;
export const DealerTeamResponse = dataEnvelope(
  "DealerTeamResponse",
  DealerTeam,
);
export const DealerInviteRequest = component(
  "DealerInviteRequest",
  z.strictObject({ role: DealerRole }),
);
export const DealerInviteResponse = dataEnvelope(
  "DealerInviteResponse",
  z.strictObject({
    inviteId: z.uuid(),
    code: z.string(),
    role: DealerRole,
    expiresAt: z.iso.datetime(),
  }),
);
export const DealerInviteAcceptRequest = component(
  "DealerInviteAcceptRequest",
  z.strictObject({ code: z.string().trim().min(16).max(64) }),
);
export const DealerDoneResponse = dataEnvelope(
  "DealerDoneResponse",
  z.strictObject({ done: z.literal(true) }),
);

export const AdminDealer = component(
  "AdminDealer",
  z.strictObject({
    ...dealerShape,
    contactPhone: z.string().nullable(),
    appliedAt: z.iso.datetime(),
  }),
);
export type AdminDealer = z.infer<typeof AdminDealer>;
export const AdminDealerListResponse = pagedEnvelope(
  "AdminDealerListResponse",
  AdminDealer,
);
export const AdminDealerResponse = dataEnvelope(
  "AdminDealerResponse",
  AdminDealer,
);
export const AdminDealerDecisionRequest = component(
  "AdminDealerDecisionRequest",
  z.discriminatedUnion("action", [
    z.strictObject({
      action: z.literal("APPROVE"),
      verifiedScope: text(500),
      verifiedOn: z.iso.date(),
      expiresOn: z.iso.date(),
    }),
    z.strictObject({ action: z.literal("REJECT"), reason: text(500) }),
    z.strictObject({ action: z.literal("SUSPEND"), reason: text(500) }),
  ]),
  "APPROVE is the verification record: what was checked, when, and until when.",
);
export type AdminDealerDecisionRequest = z.infer<
  typeof AdminDealerDecisionRequest
>;
