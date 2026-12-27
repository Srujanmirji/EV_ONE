-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Never erases the wording someone agreed to.
LOCK TABLE finance_consents IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM finance_consents WHERE consent_text IS NOT NULL) THEN
  RAISE EXCEPTION 'Recorded consent wording exists; use a forward repair';
 END IF;
END $$;

CREATE OR REPLACE FUNCTION evone_finance_consent_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.id,NEW.lead_id,NEW.purpose,NEW.partner_id,NEW.consent_version,NEW.consented_at) IS DISTINCT FROM
    ROW(OLD.id,OLD.lead_id,OLD.purpose,OLD.partner_id,OLD.consent_version,OLD.consented_at)
    OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
  RAISE EXCEPTION 'Finance consent records are immutable' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END;
$$;
ALTER TABLE finance_consents DROP COLUMN consent_text;
