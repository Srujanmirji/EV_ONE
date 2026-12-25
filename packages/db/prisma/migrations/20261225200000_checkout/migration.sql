-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('QUOTED', 'PENDING_PAYMENT', 'PAID', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('REQUESTED', 'APPROVED', 'PENDING', 'PROCESSED', 'FAILED', 'REJECTED');

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'ORDER_READ';
ALTER TYPE "AuditAction" ADD VALUE 'ORDER_RECONCILE';
ALTER TYPE "AuditAction" ADD VALUE 'ORDER_CANCEL';
ALTER TYPE "AuditAction" ADD VALUE 'REFUND_REQUEST';
ALTER TYPE "AuditAction" ADD VALUE 'REFUND_APPROVE';
ALTER TYPE "AuditAction" ADD VALUE 'REFUND_REJECT';

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'QUOTED',
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "subtotal_paise" BIGINT NOT NULL,
    "shipping_paise" BIGINT NOT NULL,
    "tax_included_paise" BIGINT NOT NULL,
    "total_paise" BIGINT NOT NULL,
    "rules_version" VARCHAR(64) NOT NULL,
    "address" JSONB NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "provider_order_id" VARCHAR(64),
    "provider_payment_id" VARCHAR(64),
    "paid_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "review_reason" VARCHAR(32),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_lines" (
    "order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "tax_class" VARCHAR(64) NOT NULL,
    "tax_rate_bps" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price_paise" BIGINT NOT NULL,
    "line_total_paise" BIGINT NOT NULL,

    CONSTRAINT "order_lines_pkey" PRIMARY KEY ("order_id","product_id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "amount_paise" BIGINT NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "cancel_order" BOOLEAN NOT NULL DEFAULT false,
    "status" "RefundStatus" NOT NULL DEFAULT 'REQUESTED',
    "requested_by" UUID NOT NULL,
    "decided_by" UUID,
    "provider_refund_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(6),
    "processed_at" TIMESTAMPTZ(6),

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_events" (
    "body_digest" VARCHAR(64) NOT NULL,
    "event_id" VARCHAR(64) NOT NULL,
    "type" VARCHAR(64) NOT NULL,
    "outcome" VARCHAR(32) NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("body_digest")
);

-- CreateIndex
CREATE UNIQUE INDEX "orders_provider_order_id_key" ON "orders"("provider_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_provider_payment_id_key" ON "orders"("provider_payment_id");

-- CreateIndex
CREATE INDEX "orders_user_id_created_at_idx" ON "orders"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "orders_status_expires_at_idx" ON "orders"("status", "expires_at");

-- CreateIndex
CREATE INDEX "order_lines_product_id_idx" ON "order_lines"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_provider_refund_id_key" ON "refunds"("provider_refund_id");

-- CreateIndex
CREATE INDEX "refunds_order_id_idx" ON "refunds"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_events_event_id_key" ON "payment_events"("event_id");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE orders ADD CONSTRAINT orders_amounts CHECK (
 currency = 'INR' AND subtotal_paise > 0 AND shipping_paise >= 0 AND tax_included_paise >= 0
 AND total_paise = subtotal_paise + shipping_paise
);
-- Paid means a provider payment was matched; neither half can exist alone.
ALTER TABLE orders ADD CONSTRAINT orders_paid CHECK (
 (paid_at IS NULL OR provider_payment_id IS NOT NULL)
 AND (status <> 'PAID' OR paid_at IS NOT NULL)
 AND (status NOT IN ('QUOTED', 'PENDING_PAYMENT') OR (paid_at IS NULL AND provider_payment_id IS NULL))
);
ALTER TABLE order_lines ADD CONSTRAINT order_lines_amounts CHECK (
 quantity BETWEEN 1 AND 10 AND unit_price_paise >= 0 AND tax_rate_bps >= 0
 AND line_total_paise = unit_price_paise * quantity
);
ALTER TABLE refunds ADD CONSTRAINT refunds_values CHECK (
 amount_paise > 0 AND (decided_by IS NULL OR decided_by <> requested_by)
 AND (status = 'REQUESTED' OR decided_by IS NOT NULL)
);
ALTER TABLE email_notices DROP CONSTRAINT email_notices_values;
ALTER TABLE email_notices ADD CONSTRAINT email_notices_values CHECK (
 kind IN ('ENQUIRY', 'LISTING_REVIEW', 'ORDER_PAID', 'ORDER_CANCELLED', 'ORDER_REFUND') AND attempts >= 0
);
