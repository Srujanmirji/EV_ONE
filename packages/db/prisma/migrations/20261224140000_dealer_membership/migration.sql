BEGIN;
CREATE TYPE "DealerRole" AS ENUM ('OWNER', 'STAFF');

ALTER TABLE "dealer_orgs"
  ADD COLUMN "legal_name" VARCHAR(160),
  ADD COLUMN "contact_phone" VARCHAR(10),
  ADD COLUMN "review_reason" VARCHAR(500),
  ADD COLUMN "verified_by" UUID;
ALTER TABLE "dealer_orgs" ADD CONSTRAINT "dealer_orgs_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "dealer_members" ADD COLUMN "role" "DealerRole" NOT NULL DEFAULT 'STAFF';

-- Single-use invite codes. Only a SHA-256 of the code is stored; no email or phone.
CREATE TABLE "dealer_invites" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "dealer_id" UUID NOT NULL,
    "role" "DealerRole" NOT NULL,
    "code_hash" CHAR(64) NOT NULL,
    "created_by" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dealer_invites_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "dealer_invites_code_hash_key" ON "dealer_invites"("code_hash");
CREATE INDEX "dealer_invites_dealer_id_idx" ON "dealer_invites"("dealer_id");
ALTER TABLE "dealer_invites" ADD CONSTRAINT "dealer_invites_dealer_id_fkey" FOREIGN KEY ("dealer_id") REFERENCES "dealer_orgs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dealer_invites" ADD CONSTRAINT "dealer_invites_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Append-only record of every admin decision, including what was verified.
CREATE TABLE "dealer_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "dealer_id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "action" VARCHAR(16) NOT NULL,
    "reason" VARCHAR(500),
    "verified_scope" VARCHAR(500),
    "verified_at" DATE,
    "verified_until" TIMESTAMPTZ(6),
    "request_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dealer_reviews_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dealer_reviews_action" CHECK ("action" IN ('APPROVE', 'REJECT', 'SUSPEND'))
);
CREATE INDEX "dealer_reviews_dealer_id_idx" ON "dealer_reviews"("dealer_id");
ALTER TABLE "dealer_reviews" ADD CONSTRAINT "dealer_reviews_dealer_id_fkey" FOREIGN KEY ("dealer_id") REFERENCES "dealer_orgs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dealer_reviews" ADD CONSTRAINT "dealer_reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TRIGGER dealer_reviews_immutable BEFORE UPDATE OR DELETE ON dealer_reviews FOR EACH ROW EXECUTE FUNCTION refuse_audit_mutation();
CREATE TRIGGER dealer_reviews_no_truncate BEFORE TRUNCATE ON dealer_reviews FOR EACH STATEMENT EXECUTE FUNCTION refuse_audit_mutation();

CREATE OR REPLACE FUNCTION evone_listing_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor UUID;
BEGIN
 PERFORM evone_listing_request_id();
 IF TG_OP = 'INSERT' THEN
  actor := evone_listing_actor(ARRAY['USER','ADMIN']::"AppRole"[]);
  IF NEW.seller_user_id <> actor OR NEW.status <> 'DRAFT' OR NEW.version <> 1 THEN
   RAISE EXCEPTION 'New listings must be owned drafts' USING ERRCODE = '42501';
  END IF;
  NEW.published_at := NULL;
  RETURN NEW;
 END IF;
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Retain listing evidence; archive instead' USING ERRCODE = '42501'; END IF;
 IF NEW.id <> OLD.id OR NEW.seller_user_id <> OLD.seller_user_id OR NEW.slug <> OLD.slug OR NEW.is_demo <> OLD.is_demo OR NEW.created_at <> OLD.created_at THEN
  RAISE EXCEPTION 'Listing identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'Increment the listing version once' USING ERRCODE = '40001'; END IF;
 IF OLD.status = 'PENDING_REVIEW' AND NEW.status IN ('PUBLISHED','REJECTED') THEN
  actor := evone_listing_actor(ARRAY['MODERATOR','ADMIN']::"AppRole"[]);
  IF actor = OLD.seller_user_id OR
   ROW(NEW.variant_id,NEW.year,NEW.odometer_km,NEW.city,NEW.asking_price_paise,NEW.ownership_count,NEW.condition_notes) IS DISTINCT FROM
   ROW(OLD.variant_id,OLD.year,OLD.odometer_km,OLD.city,OLD.asking_price_paise,OLD.ownership_count,OLD.condition_notes) OR
   NOT EXISTS (SELECT 1 FROM listing_reviews r WHERE r.listing_id=OLD.id AND r.listing_version=OLD.version AND r.reviewer_id=actor
    AND r.request_id=evone_listing_request_id() AND r.decision::text=CASE WHEN NEW.status='PUBLISHED' THEN 'APPROVE' ELSE 'REJECT' END) THEN
   RAISE EXCEPTION 'Separate immutable review required' USING ERRCODE = '42501';
  END IF;
 ELSE
  actor := evone_listing_actor(ARRAY['USER','ADMIN']::"AppRole"[]);
  IF actor <> OLD.seller_user_id AND NOT (
   -- A dealer's other active members may only take a live dealer listing down.
   OLD.status='PUBLISHED' AND NEW.status IN ('ARCHIVED','SOLD') AND EXISTS (
    SELECT 1 FROM dealer_members m JOIN dealer_orgs d ON d.id = m.dealer_id
    WHERE m.dealer_id = OLD.dealer_id AND m.user_id = actor AND m.active AND d.status = 'APPROVED'
   )
  ) THEN RAISE EXCEPTION 'Only the owner may change a listing' USING ERRCODE = '42501'; END IF;
  IF NOT ((OLD.status='DRAFT' AND NEW.status IN ('DRAFT','PENDING_REVIEW')) OR
   (OLD.status IN ('REJECTED','ARCHIVED') AND NEW.status='DRAFT') OR
   (OLD.status='PUBLISHED' AND NEW.status IN ('ARCHIVED','SOLD','PENDING_REVIEW'))) THEN
   RAISE EXCEPTION 'Listing transition is not allowed' USING ERRCODE = '23514';
  END IF;
  IF OLD.status='PUBLISHED' AND NEW.status IN ('ARCHIVED','SOLD') AND
   ROW(NEW.variant_id,NEW.year,NEW.odometer_km,NEW.city,NEW.asking_price_paise,NEW.ownership_count,NEW.condition_notes) IS DISTINCT FROM
   ROW(OLD.variant_id,OLD.year,OLD.odometer_km,OLD.city,OLD.asking_price_paise,OLD.ownership_count,OLD.condition_notes) THEN
   RAISE EXCEPTION 'Published content changes need review' USING ERRCODE = '23514';
  END IF;
 END IF;
 IF NEW.status IN ('PENDING_REVIEW','PUBLISHED') THEN PERFORM evone_listing_complete(NEW); END IF;
 NEW.published_at := CASE WHEN NEW.status='PUBLISHED' THEN clock_timestamp()
  WHEN NEW.status IN ('SOLD','ARCHIVED') THEN OLD.published_at ELSE NULL END;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END;
$$;
COMMIT;
