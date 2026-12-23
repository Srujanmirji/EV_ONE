-- Empty development rollback only; retain verification and audit evidence after use.
LOCK TABLE listing_verifications, inspection_partners, audit_events IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM listing_verifications) OR EXISTS(SELECT 1 FROM inspection_partners) OR
  EXISTS(SELECT 1 FROM audit_events WHERE action::text IN ('VERIFICATION_READ','VERIFICATION_SUBMIT','VERIFICATION_APPROVE','VERIFICATION_REVOKE','PARTNER_READ','PARTNER_REGISTER','PARTNER_ACTIVATE','PARTNER_SUSPEND')) THEN
  RAISE EXCEPTION 'Verification evidence exists; use a forward repair';
 END IF;
END $$;
DROP TRIGGER inspection_partners_guard ON inspection_partners;
CREATE OR REPLACE FUNCTION evone_inspection_partner_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' OR ROW(NEW.id,NEW.name,NEW.public_key,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.name,OLD.public_key,OLD.created_at) THEN
  RAISE EXCEPTION 'Inspection partners are immutable except for status' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER inspection_partners_guard BEFORE UPDATE OR DELETE ON inspection_partners FOR EACH ROW EXECUTE FUNCTION evone_inspection_partner_guard();
ALTER TABLE inspection_partners DROP COLUMN created_by, DROP COLUMN approved_by, DROP COLUMN approved_at, ALTER COLUMN status SET DEFAULT 'ACTIVE';
CREATE OR REPLACE FUNCTION evone_listing_verification_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor UUID; parent listings%ROWTYPE;
BEGIN
 IF TG_OP = 'DELETE' THEN
  RAISE EXCEPTION 'Retain verification evidence; revoke instead' USING ERRCODE = '42501';
 END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'PENDING' THEN
   RAISE EXCEPTION 'Verification records start pending' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO STRICT parent FROM listings WHERE id = NEW.listing_id FOR SHARE;
  IF parent.status <> 'PUBLISHED' THEN
   RAISE EXCEPTION 'Only a published listing can be verified' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.id,NEW.listing_id,NEW.variant_id,NEW.year,NEW.type,NEW.issuer,NEW.method,NEW.evidence_ref,NEW.inspected_on,NEW.expires_at,NEW.created_at,NEW.partner_id,NEW.report_payload,NEW.report_signature) IS DISTINCT FROM
    ROW(OLD.id,OLD.listing_id,OLD.variant_id,OLD.year,OLD.type,OLD.issuer,OLD.method,OLD.evidence_ref,OLD.inspected_on,OLD.expires_at,OLD.created_at,OLD.partner_id,OLD.report_payload,OLD.report_signature) THEN
  RAISE EXCEPTION 'Verification evidence is immutable' USING ERRCODE = '23514';
 END IF;
 IF pg_trigger_depth() > 1 AND NEW.status = 'REVOKED' THEN
  -- Cascade from a listing leaving PUBLISHED; the listing guard already checked the actor.
  actor := current_setting('evone.actor_id')::uuid;
 ELSE
  actor := evone_listing_actor(ARRAY['MODERATOR','ADMIN']::"AppRole"[]);
 END IF;
 IF OLD.status = 'PENDING' AND NEW.status = 'APPROVED' THEN
  SELECT * INTO STRICT parent FROM listings WHERE id = NEW.listing_id FOR SHARE;
  IF parent.status <> 'PUBLISHED' OR parent.variant_id IS DISTINCT FROM NEW.variant_id OR parent.year IS DISTINCT FROM NEW.year THEN
   RAISE EXCEPTION 'Verification does not match the published vehicle' USING ERRCODE = '23514';
  END IF;
  -- The signature itself is verified by the API on every public read.
  PERFORM 1 FROM inspection_partners WHERE id = NEW.partner_id AND status = 'ACTIVE' FOR SHARE;
  IF NOT FOUND THEN
   RAISE EXCEPTION 'A report from an active inspection partner is required' USING ERRCODE = '23514';
  END IF;
  IF actor = parent.seller_user_id OR NEW.approver_id IS DISTINCT FROM actor THEN
   RAISE EXCEPTION 'Separate approver required' USING ERRCODE = '42501';
  END IF;
  IF NEW.expires_at <= clock_timestamp() OR NEW.inspected_on > (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date THEN
   RAISE EXCEPTION 'Verification is expired or future-dated' USING ERRCODE = '23514';
  END IF;
  NEW.approved_at := clock_timestamp();
  NEW.revoked_by := NULL;
  NEW.revoked_at := NULL;
 ELSIF OLD.status IN ('PENDING','APPROVED') AND NEW.status = 'REVOKED' THEN
  IF ROW(NEW.approver_id,NEW.approved_at) IS DISTINCT FROM ROW(OLD.approver_id,OLD.approved_at) THEN
   RAISE EXCEPTION 'Revocation keeps the approval record' USING ERRCODE = '23514';
  END IF;
  NEW.revoked_by := actor;
  NEW.revoked_at := clock_timestamp();
 ELSE
  RAISE EXCEPTION 'Verification transition is not allowed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END;
$$;
ALTER TABLE listing_verifications DROP COLUMN created_by;
ALTER TABLE audit_events ALTER COLUMN action DROP DEFAULT;
ALTER TYPE "AuditAction" RENAME TO "AuditAction_verification_admin";
CREATE TYPE "AuditAction" AS ENUM ('ACCESS_CHECK','MEDIA_UPLOAD','MEDIA_COMPLETE','MEDIA_READ','CATALOGUE_READ','CATALOGUE_WRITE','CATALOGUE_SUBMIT','CATALOGUE_REVIEW','LISTING_ACCESS','LISTING_SUBMIT');
ALTER TABLE audit_events ALTER COLUMN action TYPE "AuditAction" USING action::text::"AuditAction";
ALTER TABLE audit_events ALTER COLUMN action SET DEFAULT 'ACCESS_CHECK'::"AuditAction";
DROP TYPE "AuditAction_verification_admin";
