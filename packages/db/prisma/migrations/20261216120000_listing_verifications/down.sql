-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
LOCK TABLE listing_verifications IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM listing_verifications) THEN
  RAISE EXCEPTION 'Verification evidence exists; use a forward repair';
 END IF;
END $$;
DROP TRIGGER listings_verifications_invalidate ON listings;
DROP FUNCTION evone_listing_verifications_invalidate();
DROP TABLE listing_verifications;
DROP FUNCTION evone_listing_verification_guard();
DROP TYPE "VerificationStatus";
DROP TYPE "VerificationType";
