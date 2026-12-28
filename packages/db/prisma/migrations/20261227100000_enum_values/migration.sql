-- Enum values have their own migration: PostgreSQL cannot use a new value in
-- the transaction that adds it.
ALTER TYPE "AuditAction" ADD VALUE 'LISTING_TAKE_DOWN';
ALTER TYPE "AuditAction" ADD VALUE 'LISTING_REPORT_READ';
ALTER TYPE "AuditAction" ADD VALUE 'LISTING_REPORT_DECIDE';
ALTER TYPE "AuditAction" ADD VALUE 'ACCOUNT_SUSPEND';
ALTER TYPE "AuditAction" ADD VALUE 'ACCOUNT_REACTIVATE';
ALTER TYPE "AuditAction" ADD VALUE 'DEALER_INVITE_CREATE';
ALTER TYPE "AuditAction" ADD VALUE 'DEALER_INVITE_REVOKE';
ALTER TYPE "AuditAction" ADD VALUE 'DEALER_MEMBER_REMOVE';
ALTER TYPE "AuditAction" ADD VALUE 'DEALER_LEAD_UPDATE';
ALTER TYPE "AuditAction" ADD VALUE 'AUDIT_READ';
ALTER TYPE "AuditAction" ADD VALUE 'ORDER_REVIEW_RESOLVE';
ALTER TYPE "ListingReviewDecision" ADD VALUE 'TAKE_DOWN';

-- CreateIndex
CREATE INDEX "audit_events_created_at_id_idx" ON "audit_events"("created_at", "id");
