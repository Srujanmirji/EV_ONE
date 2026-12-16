BEGIN;
LOCK TABLE favourites IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM favourites) THEN
  RAISE EXCEPTION 'Favourites exist; use a forward repair';
 END IF;
END $$;
DROP TABLE favourites;
COMMIT;
