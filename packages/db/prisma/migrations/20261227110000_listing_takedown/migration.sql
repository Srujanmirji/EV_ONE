-- Staff takedown of a published listing: an immutable TAKE_DOWN review archives it.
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
 ELSIF OLD.status = 'PUBLISHED' AND NEW.status = 'ARCHIVED' AND EXISTS (
  SELECT 1 FROM listing_reviews r WHERE r.listing_id=OLD.id AND r.listing_version=OLD.version
   AND r.decision::text='TAKE_DOWN' AND r.reviewer_id=NULLIF(current_setting('evone.actor_id',true),'')::uuid
   AND r.request_id=evone_listing_request_id()
 ) THEN
  -- Staff takedown. Without that review this update falls through to the owner rules.
  actor := evone_listing_actor(ARRAY['MODERATOR','ADMIN']::"AppRole"[]);
  IF actor = OLD.seller_user_id OR EXISTS (
    SELECT 1 FROM dealer_members m WHERE m.dealer_id = OLD.dealer_id AND m.user_id = actor AND m.active
   ) OR
   ROW(NEW.dealer_id,NEW.preferred_vehicle_type,NEW.variant_id,NEW.year,NEW.odometer_km,NEW.city,NEW.asking_price_paise,NEW.ownership_count,NEW.condition_notes) IS DISTINCT FROM
   ROW(OLD.dealer_id,OLD.preferred_vehicle_type,OLD.variant_id,OLD.year,OLD.odometer_km,OLD.city,OLD.asking_price_paise,OLD.ownership_count,OLD.condition_notes) THEN
   RAISE EXCEPTION 'Independent takedown of unchanged content required' USING ERRCODE = '42501';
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
CREATE OR REPLACE FUNCTION evone_listing_review_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item listings; actor UUID;
BEGIN
 actor := evone_listing_actor(ARRAY['MODERATOR','ADMIN']::"AppRole"[]);
 SELECT * INTO STRICT item FROM listings WHERE id=NEW.listing_id FOR UPDATE;
 -- A takedown reviews the live listing; every other decision reviews a submission.
 IF item.status::text<>(CASE WHEN NEW.decision::text='TAKE_DOWN' THEN 'PUBLISHED' ELSE 'PENDING_REVIEW' END)
  OR item.version<>NEW.listing_version THEN
  RAISE EXCEPTION 'Review the current submitted version' USING ERRCODE = '40001';
 END IF;
 IF actor=item.seller_user_id OR NEW.reviewer_id<>actor OR NEW.request_id<>evone_listing_request_id() THEN
  RAISE EXCEPTION 'Separate reviewer and request context required' USING ERRCODE = '42501';
 END IF;
 IF NEW.decision::text='TAKE_DOWN' AND EXISTS (
  SELECT 1 FROM dealer_members m WHERE m.dealer_id=item.dealer_id AND m.user_id=actor AND m.active
 ) THEN
  RAISE EXCEPTION 'A member of the listing dealer cannot take it down' USING ERRCODE = '42501';
 END IF;
 SELECT after_json INTO STRICT NEW.snapshot FROM listing_history WHERE listing_id=item.id AND version=item.version;
 NEW.created_at := clock_timestamp();
 RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION evone_listing_review_apply() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE listings SET status=CASE NEW.decision::text WHEN 'APPROVE' THEN 'PUBLISHED'::"ListingStatus"
   WHEN 'TAKE_DOWN' THEN 'ARCHIVED'::"ListingStatus" ELSE 'REJECTED'::"ListingStatus" END,
  version=version+1 WHERE id=NEW.listing_id;
 RETURN NULL;
END;
$$;
ALTER TABLE listing_reviews DROP CONSTRAINT listing_review_values;
ALTER TABLE listing_reviews ADD CONSTRAINT listing_review_values CHECK (
 listing_version > 0 AND jsonb_typeof(snapshot) = 'object' AND
 (decision NOT IN ('REJECT', 'TAKE_DOWN') OR (reason IS NOT NULL AND length(btrim(reason)) >= 10))
);
