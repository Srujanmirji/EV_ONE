BEGIN;
CREATE TYPE "EnquiryStatus" AS ENUM ('NEW', 'NOTIFIED', 'ACKNOWLEDGED', 'CLOSED', 'SPAM', 'BLOCKED');

CREATE TABLE "enquiries" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "buyer_user_id" UUID NOT NULL,
    "seller_user_id" UUID NOT NULL,
    "message" VARCHAR(1000) NOT NULL,
    "contact_phone" VARCHAR(10) NOT NULL,
    "consent_version" VARCHAR(16) NOT NULL,
    "consented_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "EnquiryStatus" NOT NULL DEFAULT 'NEW',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enquiries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "enquiries_values" CHECK (
      length(btrim(message)) >= 10 AND contact_phone ~ '^[6-9][0-9]{9}$' AND
      length(btrim(consent_version)) > 0 AND buyer_user_id <> seller_user_id
    )
);

CREATE INDEX "enquiries_seller_user_id_status_created_at_idx" ON "enquiries"("seller_user_id", "status", "created_at" DESC);
CREATE INDEX "enquiries_buyer_user_id_created_at_idx" ON "enquiries"("buyer_user_id", "created_at" DESC);
CREATE INDEX "enquiries_listing_id_idx" ON "enquiries"("listing_id");
-- One open conversation per buyer and listing.
CREATE UNIQUE INDEX "enquiries_one_open" ON "enquiries"("listing_id", "buyer_user_id") WHERE status IN ('NEW', 'NOTIFIED', 'ACKNOWLEDGED');

ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_buyer_user_id_fkey" FOREIGN KEY ("buyer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_seller_user_id_fkey" FOREIGN KEY ("seller_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
COMMIT;
