-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
LOCK TABLE cart_items IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM cart_items) THEN
  RAISE EXCEPTION 'Cart items exist; use a forward repair';
 END IF;
END $$;
DROP TABLE cart_items;
