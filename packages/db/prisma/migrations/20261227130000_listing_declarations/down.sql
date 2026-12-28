-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Never erases what a seller declared.
LOCK TABLE listing_declarations IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM listing_declarations) THEN
  RAISE EXCEPTION 'Seller declarations exist; use a forward repair';
 END IF;
END $$;
DROP TABLE listing_declarations;
