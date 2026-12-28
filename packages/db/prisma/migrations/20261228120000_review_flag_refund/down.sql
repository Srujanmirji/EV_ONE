-- AlterTable
-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Never erases which refund a flag was about.
LOCK TABLE order_review_flags IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM order_review_flags WHERE provider_refund_id IS NOT NULL) THEN
  RAISE EXCEPTION 'Refund flags exist; use a forward repair';
 END IF;
END $$;
ALTER TABLE "order_review_flags" DROP COLUMN "provider_refund_id";
