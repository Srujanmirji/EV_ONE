-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
LOCK TABLE dealer_orgs, dealer_members, dealer_invites, dealer_reviews IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM dealer_invites) OR EXISTS(SELECT 1 FROM dealer_reviews)
  OR EXISTS(SELECT 1 FROM dealer_orgs WHERE legal_name IS NOT NULL) THEN
  RAISE EXCEPTION 'Dealer applications or decisions exist; use a forward repair';
 END IF;
END $$;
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
  IF actor <> OLD.seller_user_id THEN RAISE EXCEPTION 'Only the owner may change a listing' USING ERRCODE = '42501'; END IF;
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
DROP TABLE dealer_reviews;
DROP TABLE dealer_invites;
ALTER TABLE dealer_members DROP COLUMN role;
ALTER TABLE dealer_orgs DROP COLUMN legal_name, DROP COLUMN contact_phone, DROP COLUMN review_reason, DROP COLUMN verified_by;
DROP TYPE "DealerRole";
