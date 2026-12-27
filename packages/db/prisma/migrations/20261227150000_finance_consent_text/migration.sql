-- The wording the person agreed to. Old rows stay null: it is never reconstructed.
ALTER TABLE "finance_consents" ADD COLUMN "consent_text" VARCHAR(2000);

CREATE OR REPLACE FUNCTION evone_finance_consent_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.id,NEW.lead_id,NEW.purpose,NEW.partner_id,NEW.consent_version,NEW.consented_at,NEW.consent_text) IS DISTINCT FROM
    ROW(OLD.id,OLD.lead_id,OLD.purpose,OLD.partner_id,OLD.consent_version,OLD.consented_at,OLD.consent_text)
    OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
  RAISE EXCEPTION 'Finance consent records are immutable' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END;
$$;
