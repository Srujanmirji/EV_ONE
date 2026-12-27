-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Never erases audit or moderation evidence.
LOCK TABLE audit_events, listing_reviews IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM listing_reviews WHERE decision::text = 'TAKE_DOWN')
    OR EXISTS (SELECT 1 FROM audit_events WHERE action::text IN (
      'LISTING_TAKE_DOWN', 'LISTING_REPORT_READ', 'LISTING_REPORT_DECIDE', 'ACCOUNT_SUSPEND',
      'ACCOUNT_REACTIVATE', 'DEALER_INVITE_CREATE', 'DEALER_INVITE_REVOKE', 'DEALER_MEMBER_REMOVE',
      'DEALER_LEAD_UPDATE', 'AUDIT_READ', 'ORDER_REVIEW_RESOLVE')) THEN
  RAISE EXCEPTION 'Takedown or audit records use these values; use a forward repair';
 END IF;
END $$;

DROP INDEX audit_events_created_at_id_idx;

-- The check names enum constants, so it is dropped while the type is rebuilt.
ALTER TABLE listing_reviews DROP CONSTRAINT listing_review_values;
ALTER TYPE "ListingReviewDecision" RENAME TO "ListingReviewDecision_takedown";
CREATE TYPE "ListingReviewDecision" AS ENUM ('APPROVE', 'REJECT');
ALTER TABLE listing_reviews ALTER COLUMN decision TYPE "ListingReviewDecision" USING decision::text::"ListingReviewDecision";
DROP TYPE "ListingReviewDecision_takedown";
ALTER TABLE listing_reviews ADD CONSTRAINT listing_review_values CHECK (
 listing_version > 0 AND jsonb_typeof(snapshot) = 'object' AND
 (decision <> 'REJECT' OR (reason IS NOT NULL AND length(btrim(reason)) >= 10))
);

-- Rebuilds AuditAction from the values actually present, so labels added by
-- other migrations survive this rollback.
ALTER TABLE audit_events ALTER COLUMN action DROP DEFAULT;
ALTER TYPE "AuditAction" RENAME TO "AuditAction_wave1";
DO $$ BEGIN
 EXECUTE (
  SELECT format('CREATE TYPE "AuditAction" AS ENUM (%s)', string_agg(quote_literal(enumlabel), ',' ORDER BY enumsortorder))
  FROM pg_enum
  WHERE enumtypid = '"AuditAction_wave1"'::regtype AND enumlabel NOT IN (
   'LISTING_TAKE_DOWN', 'LISTING_REPORT_READ', 'LISTING_REPORT_DECIDE', 'ACCOUNT_SUSPEND',
   'ACCOUNT_REACTIVATE', 'DEALER_INVITE_CREATE', 'DEALER_INVITE_REVOKE', 'DEALER_MEMBER_REMOVE',
   'DEALER_LEAD_UPDATE', 'AUDIT_READ', 'ORDER_REVIEW_RESOLVE')
 );
END $$;
ALTER TABLE audit_events ALTER COLUMN action TYPE "AuditAction" USING action::text::"AuditAction";
ALTER TABLE audit_events ALTER COLUMN action SET DEFAULT 'ACCESS_CHECK'::"AuditAction";
DROP TYPE "AuditAction_wave1";
