BEGIN;
CREATE TYPE "InspectionPartnerStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

CREATE TABLE "inspection_partners" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "public_key" VARCHAR(512) NOT NULL,
    "status" "InspectionPartnerStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspection_partners_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "inspection_partner_values" CHECK (length(btrim(name)) > 0 AND length(btrim(public_key)) > 0)
);

-- A new key or name is a new partner row, so old reports keep their provenance.
CREATE FUNCTION evone_inspection_partner_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' OR ROW(NEW.id,NEW.name,NEW.public_key,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.name,OLD.public_key,OLD.created_at) THEN
  RAISE EXCEPTION 'Inspection partners are immutable except for status' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER inspection_partners_guard BEFORE UPDATE OR DELETE ON inspection_partners FOR EACH ROW EXECUTE FUNCTION evone_inspection_partner_guard();
CREATE TRIGGER inspection_partners_no_truncate BEFORE TRUNCATE ON inspection_partners FOR EACH STATEMENT EXECUTE FUNCTION refuse_audit_mutation();

ALTER TABLE "listing_verifications"
    ADD COLUMN "partner_id" UUID,
    ADD COLUMN "report_payload" VARCHAR(4096),
    ADD COLUMN "report_signature" VARCHAR(512),
    ADD CONSTRAINT "listing_verification_report" CHECK (
     (partner_id IS NULL) = (report_payload IS NULL) AND (partner_id IS NULL) = (report_signature IS NULL));
ALTER TABLE "listing_verifications" ADD CONSTRAINT "listing_verifications_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "inspection_partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- One signed report backs one record, ever. Rows are never deleted.
CREATE UNIQUE INDEX "listing_verifications_report_payload_key" ON "listing_verifications"("report_payload");
CREATE INDEX "listing_verifications_partner_id_idx" ON "listing_verifications"("partner_id");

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
COMMIT;
