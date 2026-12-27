-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Never erases a correction note.
LOCK TABLE articles IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM articles WHERE correction_note IS NOT NULL OR corrected_note IS NOT NULL) THEN
  RAISE EXCEPTION 'Correction notes exist; use a forward repair';
 END IF;
END $$;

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
ALTER TABLE articles DROP CONSTRAINT articles_correction_notes;
ALTER TABLE articles DROP COLUMN correction_note, DROP COLUMN corrected_note;
