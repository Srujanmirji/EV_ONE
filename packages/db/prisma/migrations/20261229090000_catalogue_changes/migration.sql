-- A published draft row is immutable, so each correction or archive is a new row.
CREATE TYPE "CatalogueDraftKind" AS ENUM ('NEW', 'CORRECTION', 'ARCHIVE_VARIANT');

-- The default fills existing rows; an UPDATE would hit the immutability trigger.
ALTER TABLE "catalogue_drafts"
  ADD COLUMN "kind" "CatalogueDraftKind" NOT NULL DEFAULT 'NEW',
  ADD COLUMN "variant_id" UUID,
  ADD COLUMN "base_document" JSONB,
  ADD COLUMN "change_note" VARCHAR(500);
CREATE INDEX "catalogue_drafts_variant_id_idx" ON "catalogue_drafts"("variant_id");
ALTER TABLE "catalogue_drafts" ADD CONSTRAINT "catalogue_drafts_variant_id_fkey"
  FOREIGN KEY ("variant_id") REFERENCES "ev_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A change names its published model from the start; a new entry only once published.
ALTER TABLE catalogue_drafts DROP CONSTRAINT catalogue_draft_state;
ALTER TABLE catalogue_drafts ADD CONSTRAINT catalogue_draft_state CHECK (
 version > 0 AND jsonb_typeof(document) = 'object' AND
 ((status IN ('DRAFT','IN_REVIEW') AND reviewer_id IS NULL AND reviewed_at IS NULL AND review_reason IS NULL) OR
  (status = 'REJECTED' AND reviewer_id IS NOT NULL AND reviewer_id <> owner_id AND reviewed_at IS NOT NULL
   AND review_reason IS NOT NULL AND length(btrim(review_reason)) >= 10) OR
  (status = 'PUBLISHED' AND reviewer_id IS NOT NULL AND reviewer_id <> owner_id AND reviewed_at IS NOT NULL
   AND review_reason IS NULL)) AND
 (model_id IS NOT NULL) = (kind <> 'NEW' OR status = 'PUBLISHED')
);
ALTER TABLE catalogue_drafts ADD CONSTRAINT catalogue_draft_change CHECK (
 (base_document IS NOT NULL) = (kind = 'CORRECTION') AND
 (base_document IS NULL OR jsonb_typeof(base_document) = 'object') AND
 (variant_id IS NOT NULL) = (kind = 'ARCHIVE_VARIANT') AND
 (change_note IS NOT NULL) = (kind <> 'NEW') AND
 (change_note IS NULL OR length(btrim(change_note)) >= 10)
);

-- With the owner fixed, the reviewer check cannot be sidestepped by swapping the owner.
CREATE FUNCTION refuse_catalogue_draft_retarget() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.owner_id,NEW.kind,NEW.variant_id,NEW.base_document,NEW.change_note) IS DISTINCT FROM
    ROW(OLD.owner_id,OLD.kind,OLD.variant_id,OLD.base_document,OLD.change_note)
  OR (OLD.kind <> 'NEW' AND NEW.model_id IS DISTINCT FROM OLD.model_id)
  OR (OLD.kind = 'ARCHIVE_VARIANT' AND NEW.document IS DISTINCT FROM OLD.document) THEN
  RAISE EXCEPTION 'A catalogue proposal cannot change its owner or target' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER catalogue_drafts_fixed_target BEFORE UPDATE ON catalogue_drafts
FOR EACH ROW EXECUTE FUNCTION refuse_catalogue_draft_retarget();
