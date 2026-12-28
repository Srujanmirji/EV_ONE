ALTER TABLE "articles"
  ADD COLUMN "correction_note" VARCHAR(500),
  ADD COLUMN "corrected_note" VARCHAR(500);
ALTER TABLE "articles" ADD CONSTRAINT "articles_correction_notes" CHECK (
  (correction IS NOT NULL OR correction_note IS NULL) AND (corrected_at IS NOT NULL OR corrected_note IS NULL)
);

CREATE OR REPLACE FUNCTION refuse_published_article_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 -- The public note changes only by applying the correction it was reviewed with,
 -- or is cleared when unpublishing clears the correction date.
 IF TG_OP = 'UPDATE' THEN
  IF OLD.status = 'PUBLISHED' AND OLD.correction_status = 'IN_REVIEW' AND NEW.status = 'PUBLISHED'
     AND NEW.document = OLD.correction AND NEW.correction IS NULL
     AND NEW.corrected_at IS NOT NULL AND NEW.corrected_at IS DISTINCT FROM OLD.corrected_at THEN
   IF NEW.corrected_note IS DISTINCT FROM OLD.correction_note THEN
    RAISE EXCEPTION 'Publish the reviewed correction note' USING ERRCODE = '42501';
   END IF;
  ELSIF NEW.corrected_note IS DISTINCT FROM OLD.corrected_note
     AND (NEW.corrected_at IS NOT NULL OR NEW.status = 'PUBLISHED') THEN
   RAISE EXCEPTION 'A correction note needs an applied correction' USING ERRCODE = '42501';
  END IF;
 END IF;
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
