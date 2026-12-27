-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Never erases reports people have filed.
LOCK TABLE listing_reports IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM listing_reports) THEN
  RAISE EXCEPTION 'Listing reports exist; use a forward repair';
 END IF;
END $$;
DROP TABLE listing_reports;
DROP TYPE "ListingReportCategory";
DROP TYPE "ListingReportStatus";
