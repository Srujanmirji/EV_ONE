-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
LOCK TABLE listing_verifications, inspection_partners IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM inspection_partners) THEN
  RAISE EXCEPTION 'Inspection partners exist; use a forward repair';
 END IF;
END $$;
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
 IF ROW(NEW.id,NEW.listing_id,NEW.variant_id,NEW.year,NEW.type,NEW.issuer,NEW.method,NEW.evidence_ref,NEW.inspected_on,NEW.expires_at,NEW.created_at) IS DISTINCT FROM
    ROW(OLD.id,OLD.listing_id,OLD.variant_id,OLD.year,OLD.type,OLD.issuer,OLD.method,OLD.evidence_ref,OLD.inspected_on,OLD.expires_at,OLD.created_at) THEN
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
ALTER TABLE listing_verifications DROP COLUMN partner_id, DROP COLUMN report_payload, DROP COLUMN report_signature;
DROP TABLE inspection_partners;
DROP FUNCTION evone_inspection_partner_guard();
DROP TYPE "InspectionPartnerStatus";
