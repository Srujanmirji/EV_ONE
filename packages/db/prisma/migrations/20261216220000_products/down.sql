-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
LOCK TABLE product_categories, products, product_media, product_compatibility, inventory IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM product_categories) THEN
  RAISE EXCEPTION 'Product catalogue data exists; use a forward repair';
 END IF;
END $$;
DROP TABLE inventory, product_compatibility, product_media, products, product_categories;
DROP FUNCTION evone_product_compatibility_guard();
DROP TYPE "CompatibilityStatus";
