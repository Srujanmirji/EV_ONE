-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Dropping users.public_id is lossy: re-applying mints new IDs, so shared /sellers/{id} links break.
LOCK TABLE dealer_orgs, listings IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM dealer_orgs) THEN
  RAISE EXCEPTION 'Dealers exist; use a forward repair';
 END IF;
END $$;
DROP TRIGGER listings_dealer_guard ON listings;
DROP FUNCTION guard_listing_dealer();
ALTER TABLE listings DROP COLUMN dealer_id;
DROP TABLE dealer_members;
DROP TABLE dealer_orgs;
DROP TYPE "DealerStatus";
ALTER TABLE users DROP COLUMN public_id;
