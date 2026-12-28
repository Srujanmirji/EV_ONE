-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Never erases money records: only rows that orders still holds may be dropped.
LOCK TABLE orders, refunds, order_payments, order_review_flags IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM order_payments p WHERE p.kind <> 'ORDER' OR NOT EXISTS (
      SELECT 1 FROM orders o WHERE o.id = p.order_id AND o.provider_payment_id = p.provider_payment_id
       AND o.total_paise = p.amount_paise AND o.currency = p.currency))
    OR EXISTS (SELECT 1 FROM order_review_flags f WHERE f.resolved_at IS NOT NULL OR f.payment_id IS NOT NULL
      OR NOT EXISTS (SELECT 1 FROM orders o WHERE o.id = f.order_id AND o.review_reason = f.reason))
    OR EXISTS (SELECT 1 FROM order_review_flags GROUP BY order_id HAVING count(*) > 1)
    OR EXISTS (SELECT 1 FROM refunds WHERE payment_id IS NOT NULL OR idempotency_key IS NOT NULL) THEN
  RAISE EXCEPTION 'Payment, review or refund records exist; use a forward repair';
 END IF;
END $$;

ALTER TABLE refunds DROP CONSTRAINT refunds_payment_id_order_id_fkey;
DROP INDEX refunds_payment_id_idx;
DROP INDEX refunds_requested_by_idempotency_key_key;
ALTER TABLE refunds DROP COLUMN payment_id, DROP COLUMN idempotency_key;
DROP TABLE order_review_flags;
DROP TABLE order_payments;
DROP TYPE "OrderPaymentKind";
