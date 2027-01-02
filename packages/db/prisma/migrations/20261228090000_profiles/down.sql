-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Never erases a saved display name.
LOCK TABLE profiles IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM profiles) THEN
  RAISE EXCEPTION 'Profiles exist; use a forward repair';
 END IF;
END $$;
DROP TABLE profiles;
