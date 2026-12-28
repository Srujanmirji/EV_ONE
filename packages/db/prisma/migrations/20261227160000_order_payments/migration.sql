-- CreateEnum
CREATE TYPE "OrderPaymentKind" AS ENUM ('ORDER', 'EXTRA', 'MISMATCH');

-- AlterTable
ALTER TABLE "refunds" ADD COLUMN "idempotency_key" UUID,
  ADD COLUMN "payment_id" UUID;

-- CreateTable
CREATE TABLE "order_payments" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "provider_payment_id" VARCHAR(64) NOT NULL,
    "amount_paise" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "kind" "OrderPaymentKind" NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_review_flags" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "payment_id" UUID,
    "reason" VARCHAR(32) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMPTZ(6),
    "resolution_note" VARCHAR(500),

    CONSTRAINT "order_review_flags_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "order_payments_provider_payment_id_key" ON "order_payments"("provider_payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_payments_id_order_id_key" ON "order_payments"("id", "order_id");

-- CreateIndex
CREATE INDEX "order_payments_order_id_idx" ON "order_payments"("order_id");

-- CreateIndex
CREATE INDEX "order_review_flags_order_id_idx" ON "order_review_flags"("order_id");

-- CreateIndex
CREATE INDEX "order_review_flags_payment_id_idx" ON "order_review_flags"("payment_id");

-- CreateIndex
CREATE INDEX "order_review_flags_resolved_by_id_idx" ON "order_review_flags"("resolved_by_id");

-- CreateIndex
CREATE INDEX "refunds_payment_id_idx" ON "refunds"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_requested_by_idempotency_key_key" ON "refunds"("requested_by", "idempotency_key");

-- AddForeignKey
ALTER TABLE "order_payments" ADD CONSTRAINT "order_payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_review_flags" ADD CONSTRAINT "order_review_flags_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_review_flags" ADD CONSTRAINT "order_review_flags_payment_id_order_id_fkey" FOREIGN KEY ("payment_id", "order_id") REFERENCES "order_payments"("id", "order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_review_flags" ADD CONSTRAINT "order_review_flags_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_order_id_fkey" FOREIGN KEY ("payment_id", "order_id") REFERENCES "order_payments"("id", "order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE order_payments ADD CONSTRAINT order_payments_amount CHECK (amount_paise > 0);
ALTER TABLE order_review_flags ADD CONSTRAINT order_review_flags_resolution CHECK (
 num_nulls(resolved_by_id, resolved_at, resolution_note) IN (0, 3)
);

-- orders.provider_payment_id is only ever stored when amount and currency matched
-- the order, so the total is the amount. recorded_at is now, not the capture time.
INSERT INTO order_payments (id, order_id, provider_payment_id, amount_paise, currency, kind)
SELECT gen_random_uuid(), id, provider_payment_id, total_paise, currency, 'ORDER'
FROM orders WHERE provider_payment_id IS NOT NULL;

INSERT INTO order_review_flags (id, order_id, reason)
SELECT gen_random_uuid(), id, review_reason FROM orders WHERE review_reason IS NOT NULL;
