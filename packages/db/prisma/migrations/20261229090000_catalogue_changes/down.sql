-- Refused once any correction or archive proposal exists; use a forward repair.
LOCK TABLE catalogue_drafts IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM catalogue_drafts WHERE kind <> 'NEW') THEN
  RAISE EXCEPTION 'Catalogue change evidence exists; use a forward repair';
 END IF;
END $$;
DROP TRIGGER catalogue_drafts_fixed_target ON catalogue_drafts;
DROP FUNCTION refuse_catalogue_draft_retarget();
ALTER TABLE catalogue_drafts DROP CONSTRAINT catalogue_draft_change;
ALTER TABLE catalogue_drafts DROP CONSTRAINT catalogue_draft_state;
ALTER TABLE catalogue_drafts
  DROP COLUMN kind,
  DROP COLUMN variant_id,
  DROP COLUMN base_document,
  DROP COLUMN change_note;
DROP TYPE "CatalogueDraftKind";
ALTER TABLE catalogue_drafts ADD CONSTRAINT catalogue_draft_state CHECK (
 version > 0 AND jsonb_typeof(document) = 'object' AND
 ((status IN ('DRAFT','IN_REVIEW') AND reviewer_id IS NULL AND reviewed_at IS NULL AND review_reason IS NULL AND model_id IS NULL) OR
 (status = 'REJECTED' AND reviewer_id IS NOT NULL AND reviewer_id <> owner_id AND reviewed_at IS NOT NULL AND review_reason IS NOT NULL AND length(btrim(review_reason)) >= 10 AND model_id IS NULL) OR
 (status = 'PUBLISHED' AND reviewer_id IS NOT NULL AND reviewer_id <> owner_id AND reviewed_at IS NOT NULL AND model_id IS NOT NULL AND review_reason IS NULL))
);
