BEGIN;
CREATE TYPE "VerificationType" AS ENUM ('BATTERY_INSPECTED');
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'APPROVED', 'REVOKED');

CREATE TABLE "listing_verifications" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "type" "VerificationType" NOT NULL,
    "issuer" VARCHAR(160) NOT NULL,
    "method" VARCHAR(300) NOT NULL,
    "evidence_ref" VARCHAR(512) NOT NULL,
    "inspected_on" DATE NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "approver_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "revoked_by" UUID,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_verifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "listing_verifications_listing_id_status_idx" ON "listing_verifications"("listing_id", "status");
CREATE INDEX "listing_verifications_variant_id_idx" ON "listing_verifications"("variant_id");
CREATE INDEX "listing_verifications_approver_id_idx" ON "listing_verifications"("approver_id");

ALTER TABLE "listing_verifications" ADD CONSTRAINT "listing_verifications_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "listing_verifications" ADD CONSTRAINT "listing_verifications_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "ev_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "listing_verifications" ADD CONSTRAINT "listing_verifications_approver_id_fkey" FOREIGN KEY ("approver_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE listing_verifications ADD CONSTRAINT listing_verification_values CHECK (
 length(btrim(issuer)) > 0 AND length(btrim(method)) > 0 AND length(btrim(evidence_ref)) > 0 AND
 (status <> 'PENDING' OR (approver_id IS NULL AND approved_at IS NULL)) AND
 (status <> 'APPROVED' OR (approver_id IS NOT NULL AND approved_at IS NOT NULL)) AND
 ((status = 'REVOKED') = (revoked_by IS NOT NULL AND revoked_at IS NOT NULL)) AND
 isfinite(expires_at) AND isfinite(inspected_on)
);
-- One live badge per type, so revoking it really removes it.
CREATE UNIQUE INDEX listing_verifications_one_approved ON listing_verifications (listing_id, type) WHERE status = 'APPROVED';

-- A badge needs an approved record. Evidence never changes after insert, and the
-- only transitions are PENDING -> APPROVED -> REVOKED or PENDING -> REVOKED.
CREATE FUNCTION evone_listing_verification_guard() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER listing_verifications_guard BEFORE INSERT OR UPDATE OR DELETE ON listing_verifications FOR EACH ROW EXECUTE FUNCTION evone_listing_verification_guard();
CREATE TRIGGER listing_verifications_no_truncate BEFORE TRUNCATE ON listing_verifications FOR EACH STATEMENT EXECUTE FUNCTION refuse_audit_mutation();

-- A record speaks for one publication. Relisting could be a different physical vehicle.
CREATE FUNCTION evone_listing_verifications_invalidate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE listing_verifications SET status = 'REVOKED' WHERE listing_id = NEW.id AND status <> 'REVOKED';
 RETURN NULL;
END;
$$;
CREATE TRIGGER listings_verifications_invalidate AFTER UPDATE ON listings FOR EACH ROW
 WHEN (OLD.status = 'PUBLISHED' AND NEW.status <> 'PUBLISHED') EXECUTE FUNCTION evone_listing_verifications_invalidate();
COMMIT;
