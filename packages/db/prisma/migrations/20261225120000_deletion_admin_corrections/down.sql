-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Never erases used editorial, privacy or audit evidence.
LOCK TABLE articles, article_revisions, account_deletion_requests, audit_events IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM articles WHERE correction IS NOT NULL OR corrected_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM article_revisions WHERE is_correction)
    OR EXISTS (SELECT 1 FROM account_deletion_requests WHERE status::text = 'IN_PROGRESS')
    OR EXISTS (SELECT 1 FROM audit_events WHERE action::text LIKE 'DELETION\_%') THEN
  RAISE EXCEPTION 'Correction or deletion-processing records exist; use a forward repair';
 END IF;
END $$;

CREATE OR REPLACE FUNCTION refuse_published_article_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status = 'PUBLISHED' AND (TG_OP = 'DELETE' OR NEW.document IS DISTINCT FROM OLD.document) THEN
  RAISE EXCEPTION 'Published articles are immutable' USING ERRCODE = '42501';
 END IF;
 IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
ALTER TABLE articles DROP CONSTRAINT articles_correction_state;
ALTER TABLE articles DROP COLUMN correction, DROP COLUMN correction_status,
  DROP COLUMN correction_reason, DROP COLUMN corrected_at;
ALTER TABLE article_revisions DROP COLUMN is_correction;

ALTER TYPE "ArticleRevisionAction" RENAME TO "ArticleRevisionAction_corrections";
CREATE TYPE "ArticleRevisionAction" AS ENUM ('SAVE', 'SUBMIT', 'APPROVE', 'REJECT', 'UNPUBLISH');
ALTER TABLE article_revisions ALTER COLUMN action TYPE "ArticleRevisionAction" USING action::text::"ArticleRevisionAction";
DROP TYPE "ArticleRevisionAction_corrections";

DROP INDEX account_deletion_requests_one_pending;
ALTER TABLE account_deletion_requests ALTER COLUMN status DROP DEFAULT;
ALTER TYPE "DeletionRequestStatus" RENAME TO "DeletionRequestStatus_processing";
CREATE TYPE "DeletionRequestStatus" AS ENUM ('PENDING', 'CANCELLED', 'REJECTED', 'COMPLETED');
ALTER TABLE account_deletion_requests ALTER COLUMN status TYPE "DeletionRequestStatus" USING status::text::"DeletionRequestStatus";
ALTER TABLE account_deletion_requests ALTER COLUMN status SET DEFAULT 'PENDING';
DROP TYPE "DeletionRequestStatus_processing";
CREATE UNIQUE INDEX account_deletion_requests_one_pending ON account_deletion_requests(user_id) WHERE (status = 'PENDING'::"DeletionRequestStatus");

-- Rebuilds AuditAction from the values actually present, so labels added by
-- other migrations survive this rollback.
ALTER TABLE audit_events ALTER COLUMN action DROP DEFAULT;
ALTER TYPE "AuditAction" RENAME TO "AuditAction_deletion";
DO $$ BEGIN
 EXECUTE (
  SELECT format('CREATE TYPE "AuditAction" AS ENUM (%s)', string_agg(quote_literal(enumlabel), ',' ORDER BY enumsortorder))
  FROM pg_enum
  WHERE enumtypid = '"AuditAction_deletion"'::regtype AND enumlabel NOT LIKE 'DELETION\_%'
 );
END $$;
ALTER TABLE audit_events ALTER COLUMN action TYPE "AuditAction" USING action::text::"AuditAction";
ALTER TABLE audit_events ALTER COLUMN action SET DEFAULT 'ACCESS_CHECK'::"AuditAction";
DROP TYPE "AuditAction_deletion";
