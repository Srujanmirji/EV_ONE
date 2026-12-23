BEGIN;
-- New enquiries share the buyer's verified email (consent v2); v1 rows keep their phone.
ALTER TABLE "enquiries" ADD COLUMN "contact_email" VARCHAR(254);
ALTER TABLE "enquiries" ALTER COLUMN "contact_phone" DROP NOT NULL;
ALTER TABLE "enquiries" DROP CONSTRAINT "enquiries_values";
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_values" CHECK (
  length(btrim(message)) >= 10 AND num_nonnulls(contact_phone, contact_email) = 1 AND
  (contact_phone IS NULL OR contact_phone ~ '^[6-9][0-9]{9}$') AND
  length(btrim(consent_version)) > 0 AND buyer_user_id <> seller_user_id
);

-- Which notices were attempted and sent. Holds ids only, never an address or text.
CREATE TABLE "email_notices" (
    "kind" VARCHAR(16) NOT NULL,
    "ref_id" UUID NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(6),

    CONSTRAINT "email_notices_pkey" PRIMARY KEY ("kind", "ref_id"),
    CONSTRAINT "email_notices_values" CHECK (kind IN ('ENQUIRY', 'LISTING_REVIEW') AND attempts >= 0)
);
COMMIT;
