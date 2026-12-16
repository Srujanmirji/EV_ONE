-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
LOCK TABLE favourites IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM favourites) THEN
  RAISE EXCEPTION 'Favourites exist; use a forward repair';
 END IF;
END $$;
DROP TABLE favourites;
