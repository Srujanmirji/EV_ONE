BEGIN;
ALTER TYPE "AuditAction" ADD VALUE 'VERIFICATION_READ';
ALTER TYPE "AuditAction" ADD VALUE 'VERIFICATION_SUBMIT';
ALTER TYPE "AuditAction" ADD VALUE 'VERIFICATION_APPROVE';
ALTER TYPE "AuditAction" ADD VALUE 'VERIFICATION_REVOKE';
ALTER TYPE "AuditAction" ADD VALUE 'PARTNER_READ';
ALTER TYPE "AuditAction" ADD VALUE 'PARTNER_REGISTER';
ALTER TYPE "AuditAction" ADD VALUE 'PARTNER_ACTIVATE';
ALTER TYPE "AuditAction" ADD VALUE 'PARTNER_SUSPEND';

ALTER TABLE listing_verifications ADD COLUMN "created_by" UUID;
ALTER TABLE listing_verifications ADD CONSTRAINT "listing_verifications_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "listing_verifications_created_by_idx" ON "listing_verifications"("created_by");

-- A partner key is the trust root: a second admin must activate it.
ALTER TABLE inspection_partners
 ADD COLUMN "created_by" UUID,
 ADD COLUMN "approved_by" UUID,
 ADD COLUMN "approved_at" TIMESTAMPTZ(6),
 ALTER COLUMN "status" SET DEFAULT 'SUSPENDED';
ALTER TABLE inspection_partners ADD CONSTRAINT "inspection_partners_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE inspection_partners ADD CONSTRAINT "inspection_partners_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "inspection_partners_created_by_idx" ON "inspection_partners"("created_by");
CREATE INDEX "inspection_partners_approved_by_idx" ON "inspection_partners"("approved_by");

CREATE OR REPLACE FUNCTION evone_inspection_partner_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor UUID;
BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'SUSPENDED' OR NEW.approved_by IS NOT NULL OR NEW.approved_at IS NOT NULL THEN
   RAISE EXCEPTION 'Inspection partners start inactive' USING ERRCODE = '42501';
  END IF;
  NEW.created_by := evone_listing_actor(ARRAY['ADMIN']::"AppRole"[]);
  RETURN NEW;
 END IF;
 IF TG_OP = 'DELETE' OR ROW(NEW.id,NEW.name,NEW.public_key,NEW.created_at,NEW.created_by) IS DISTINCT FROM ROW(OLD.id,OLD.name,OLD.public_key,OLD.created_at,OLD.created_by) THEN
  RAISE EXCEPTION 'Inspection partners are immutable except for status' USING ERRCODE = '42501';
 END IF;
 actor := evone_listing_actor(ARRAY['ADMIN']::"AppRole"[]);
 IF NEW.status = 'ACTIVE' AND OLD.status <> 'ACTIVE' THEN
  IF OLD.created_by IS NULL OR actor = OLD.created_by THEN
   RAISE EXCEPTION 'A second admin must activate the partner' USING ERRCODE = '42501';
  END IF;
  NEW.approved_by := actor;
  NEW.approved_at := clock_timestamp();
 ELSIF ROW(NEW.approved_by,NEW.approved_at) IS DISTINCT FROM ROW(OLD.approved_by,OLD.approved_at) THEN
  RAISE EXCEPTION 'Partner approval is kept' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER inspection_partners_guard ON inspection_partners;
CREATE TRIGGER inspection_partners_guard BEFORE INSERT OR UPDATE OR DELETE ON inspection_partners FOR EACH ROW EXECUTE FUNCTION evone_inspection_partner_guard();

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
  NEW.created_by := evone_listing_actor(ARRAY['MODERATOR','ADMIN']::"AppRole"[]);
  IF NEW.created_by = parent.seller_user_id THEN
   RAISE EXCEPTION 'A seller cannot record evidence for their own listing' USING ERRCODE = '42501';
  END IF;
  -- Same 366-day ceiling the public read applies.
  IF NEW.expires_at > (NEW.inspected_on::timestamp AT TIME ZONE 'UTC') + INTERVAL '8784 hours' THEN
   RAISE EXCEPTION 'Verification validity exceeds the maximum' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.id,NEW.listing_id,NEW.variant_id,NEW.year,NEW.type,NEW.issuer,NEW.method,NEW.evidence_ref,NEW.inspected_on,NEW.expires_at,NEW.created_at,NEW.partner_id,NEW.report_payload,NEW.report_signature,NEW.created_by) IS DISTINCT FROM
    ROW(OLD.id,OLD.listing_id,OLD.variant_id,OLD.year,OLD.type,OLD.issuer,OLD.method,OLD.evidence_ref,OLD.inspected_on,OLD.expires_at,OLD.created_at,OLD.partner_id,OLD.report_payload,OLD.report_signature,OLD.created_by) THEN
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
  -- Records from before creators were stored can only be revoked.
  IF OLD.created_by IS NULL OR actor = OLD.created_by THEN
   RAISE EXCEPTION 'The approver must differ from the creator' USING ERRCODE = '42501';
  END IF;
  IF NEW.expires_at > (NEW.inspected_on::timestamp AT TIME ZONE 'UTC') + INTERVAL '8784 hours' THEN
   RAISE EXCEPTION 'Verification validity exceeds the maximum' USING ERRCODE = '23514';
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
COMMIT;
