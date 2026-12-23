ALTER TYPE "DeletionRequestStatus" ADD VALUE 'IN_PROGRESS' AFTER 'PENDING';
ALTER TYPE "AuditAction" ADD VALUE 'DELETION_READ';
ALTER TYPE "AuditAction" ADD VALUE 'DELETION_START';
ALTER TYPE "AuditAction" ADD VALUE 'DELETION_COMPLETE';
ALTER TYPE "AuditAction" ADD VALUE 'DELETION_REJECT';
ALTER TYPE "ArticleRevisionAction" ADD VALUE 'DISCARD';

-- One open request per user, now including IN_PROGRESS. Written as "not closed"
-- because a new enum value cannot be used in the transaction that adds it.
DROP INDEX "account_deletion_requests_one_pending";
CREATE UNIQUE INDEX "account_deletion_requests_one_pending" ON "account_deletion_requests"("user_id")
  WHERE (status <> ALL (ARRAY['CANCELLED'::"DeletionRequestStatus", 'REJECTED'::"DeletionRequestStatus", 'COMPLETED'::"DeletionRequestStatus"]));

-- Corrections of published articles.
ALTER TABLE "articles"
  ADD COLUMN "correction" JSONB,
  ADD COLUMN "correction_status" "ArticleStatus",
  ADD COLUMN "correction_reason" VARCHAR(500),
  ADD COLUMN "corrected_at" TIMESTAMPTZ(6);
ALTER TABLE "article_revisions" ADD COLUMN "is_correction" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "articles" ADD CONSTRAINT "articles_correction_state" CHECK (
  (status = 'PUBLISHED' OR (correction IS NULL AND corrected_at IS NULL)) AND
  ((correction IS NULL AND correction_status IS NULL AND correction_reason IS NULL) OR
   (correction IS NOT NULL AND correction_status IS NOT NULL AND jsonb_typeof(correction) = 'object'
    AND correction->>'slug' = slug AND correction_status IN ('DRAFT','IN_REVIEW','REJECTED')
    AND (correction_status = 'REJECTED') = (correction_reason IS NOT NULL)
    AND (correction_status <> 'IN_REVIEW' OR jsonb_array_length(correction->'citations') > 0)))
);

-- Published text changes only by applying the submitted correction, with a new
-- correction date. articles_state already requires a reviewer other than the owner.
CREATE OR REPLACE FUNCTION refuse_published_article_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status = 'PUBLISHED' AND (TG_OP = 'DELETE' OR NEW.document IS DISTINCT FROM OLD.document) THEN
  IF TG_OP = 'UPDATE' THEN
   IF OLD.correction_status = 'IN_REVIEW' AND NEW.status = 'PUBLISHED' AND NEW.slug = OLD.slug
      AND NEW.document = OLD.correction AND NEW.correction IS NULL
      AND NEW.corrected_at IS NOT NULL AND NEW.corrected_at IS DISTINCT FROM OLD.corrected_at THEN
    RETURN NEW;
   END IF;
  END IF;
  RAISE EXCEPTION 'Published articles are immutable' USING ERRCODE = '42501';
 END IF;
 IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
