import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";

/** Mirrors the database AuditAction enum; add new values in both places. */
export const AuditAction = component(
  "AuditAction",
  z.enum([
    "LISTING_ACCESS",
    "LISTING_SUBMIT",
    "CATALOGUE_READ",
    "CATALOGUE_WRITE",
    "CATALOGUE_SUBMIT",
    "CATALOGUE_REVIEW",
    "MEDIA_UPLOAD",
    "MEDIA_COMPLETE",
    "MEDIA_READ",
    "ACCESS_CHECK",
    "ARTICLE_READ",
    "ARTICLE_WRITE",
    "ARTICLE_SUBMIT",
    "ARTICLE_REVIEW",
    "VERIFICATION_READ",
    "VERIFICATION_SUBMIT",
    "VERIFICATION_APPROVE",
    "VERIFICATION_REVOKE",
    "PARTNER_READ",
    "PARTNER_REGISTER",
    "PARTNER_ACTIVATE",
    "PARTNER_SUSPEND",
    "ROLE_GRANT",
    "ROLE_REVOKE",
    "DELETION_READ",
    "DELETION_START",
    "DELETION_COMPLETE",
    "DELETION_REJECT",
    "ORDER_READ",
    "ORDER_RECONCILE",
    "ORDER_CANCEL",
    "REFUND_REQUEST",
    "REFUND_APPROVE",
    "REFUND_REJECT",
    "LISTING_TAKE_DOWN",
    "LISTING_REPORT_READ",
    "LISTING_REPORT_DECIDE",
    "ACCOUNT_SUSPEND",
    "ACCOUNT_REACTIVATE",
    "DEALER_INVITE_CREATE",
    "DEALER_INVITE_REVOKE",
    "DEALER_MEMBER_REMOVE",
    "DEALER_LEAD_UPDATE",
    "AUDIT_READ",
    "ORDER_REVIEW_RESOLVE",
  ]),
);
export type AuditAction = z.infer<typeof AuditAction>;
export const AuditOutcome = component(
  "AuditOutcome",
  z.enum(["ALLOWED", "DENIED"]),
);
export type AuditOutcome = z.infer<typeof AuditOutcome>;

export const AdminAuditQuery = z.strictObject({
  action: AuditAction.optional(),
  outcome: AuditOutcome.optional(),
  actorId: z.uuid().optional(),
  resourceId: z.uuid().optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

/** Ids and codes only: no names, emails or request content. */
export const AuditEvent = component(
  "AuditEvent",
  z.strictObject({
    id: z.uuid(),
    createdAt: z.iso.datetime(),
    action: AuditAction,
    outcome: AuditOutcome,
    actorId: z.uuid().nullable(),
    resourceId: z.uuid().nullable(),
    requestId: z.uuid(),
  }),
);
export type AuditEvent = z.infer<typeof AuditEvent>;
export const AuditEventListResponse = dataEnvelope(
  "AuditEventListResponse",
  z.strictObject({
    items: z.array(AuditEvent),
    nextCursor: z.uuid().nullable(),
  }),
);
