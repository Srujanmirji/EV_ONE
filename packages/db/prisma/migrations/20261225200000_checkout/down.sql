-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Never erases money or audit records.
LOCK TABLE orders, refunds, payment_events, audit_events, email_notices IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM orders WHERE status <> 'QUOTED')
    OR EXISTS (SELECT 1 FROM refunds)
    OR EXISTS (SELECT 1 FROM payment_events)
    OR EXISTS (SELECT 1 FROM audit_events WHERE action::text LIKE 'ORDER\_%' OR action::text LIKE 'REFUND\_%') THEN
  RAISE EXCEPTION 'Order, payment or refund records exist; use a forward repair';
 END IF;
END $$;

DELETE FROM email_notices WHERE kind LIKE 'ORDER\_%';
ALTER TABLE email_notices DROP CONSTRAINT email_notices_values;
ALTER TABLE email_notices ADD CONSTRAINT email_notices_values CHECK (
 kind IN ('ENQUIRY', 'LISTING_REVIEW') AND attempts >= 0
);
DROP TABLE payment_events, refunds, order_lines, orders;
DROP TYPE "RefundStatus";
DROP TYPE "OrderStatus";

-- Rebuilds AuditAction from the values actually present, so labels added by
-- other migrations survive this rollback.
ALTER TABLE audit_events ALTER COLUMN action DROP DEFAULT;
ALTER TYPE "AuditAction" RENAME TO "AuditAction_checkout";
DO $$ BEGIN
 EXECUTE (
  SELECT format('CREATE TYPE "AuditAction" AS ENUM (%s)', string_agg(quote_literal(enumlabel), ',' ORDER BY enumsortorder))
  FROM pg_enum
  WHERE enumtypid = '"AuditAction_checkout"'::regtype
    AND enumlabel NOT LIKE 'ORDER\_%' AND enumlabel NOT LIKE 'REFUND\_%'
 );
END $$;
ALTER TABLE audit_events ALTER COLUMN action TYPE "AuditAction" USING action::text::"AuditAction";
ALTER TABLE audit_events ALTER COLUMN action SET DEFAULT 'ACCESS_CHECK'::"AuditAction";
DROP TYPE "AuditAction_checkout";
