BEGIN;
ALTER TABLE "users" ADD COLUMN "public_id" UUID NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX "users_public_id_key" ON "users"("public_id");

CREATE TYPE "DealerStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED');

CREATE TABLE "dealer_orgs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "display_name" VARCHAR(160) NOT NULL,
    "city" VARCHAR(120) NOT NULL,
    "status" "DealerStatus" NOT NULL DEFAULT 'PENDING',
    "verified_scope" VARCHAR(500),
    "verified_at" DATE,
    "verified_until" TIMESTAMPTZ(6),
    "is_demo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dealer_orgs_pkey" PRIMARY KEY ("id"),
    -- "Verified dealer" must always be able to say what was checked, when, and until when.
    CONSTRAINT "dealer_orgs_approved_has_verification" CHECK (
      "status" <> 'APPROVED' OR (
        "verified_scope" IS NOT NULL AND length(btrim("verified_scope")) > 0
        AND "verified_at" IS NOT NULL AND "verified_until" IS NOT NULL
      )
    )
);

CREATE TABLE "dealer_members" (
    "dealer_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dealer_members_pkey" PRIMARY KEY ("dealer_id","user_id")
);
CREATE INDEX "dealer_members_user_id_idx" ON "dealer_members"("user_id");
ALTER TABLE "dealer_members" ADD CONSTRAINT "dealer_members_dealer_id_fkey" FOREIGN KEY ("dealer_id") REFERENCES "dealer_orgs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dealer_members" ADD CONSTRAINT "dealer_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "listings" ADD COLUMN "dealer_id" UUID;
CREATE INDEX "listings_dealer_id_idx" ON "listings"("dealer_id");
ALTER TABLE "listings" ADD CONSTRAINT "listings_dealer_id_fkey" FOREIGN KEY ("dealer_id") REFERENCES "dealer_orgs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ties a dealer listing to its seller's membership row, so reads can require it to be active.
ALTER TABLE "listings" ADD CONSTRAINT "listings_dealer_id_seller_user_id_fkey" FOREIGN KEY ("dealer_id", "seller_user_id") REFERENCES "dealer_members"("dealer_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- dealer_id is fixed at creation: review approved the listing under that seller identity.
CREATE FUNCTION guard_listing_dealer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.dealer_id IS DISTINCT FROM OLD.dealer_id THEN
      RAISE EXCEPTION 'listing dealer is immutable';
    END IF;
    IF NEW.status <> 'PUBLISHED' OR OLD.status = 'PUBLISHED' THEN
      RETURN NEW;
    END IF;
  END IF;
  IF NEW.dealer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM dealer_members m JOIN dealer_orgs d ON d.id = m.dealer_id
    WHERE m.dealer_id = NEW.dealer_id AND m.user_id = NEW.seller_user_id
      AND m.active AND d.status = 'APPROVED'
  ) THEN
    RAISE EXCEPTION 'seller is not an active member of an approved dealer';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER listings_dealer_guard BEFORE INSERT OR UPDATE OF dealer_id, status ON listings
  FOR EACH ROW EXECUTE FUNCTION guard_listing_dealer();
COMMIT;
