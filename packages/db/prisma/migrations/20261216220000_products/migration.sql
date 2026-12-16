BEGIN;
-- CreateExtension

-- CreateEnum
CREATE TYPE "CompatibilityStatus" AS ENUM ('CONFIRMED', 'UNCONFIRMED', 'INCOMPATIBLE');

-- CreateTable
CREATE TABLE "product_categories" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "slug" VARCHAR(160) NOT NULL,
    "parent_id" UUID,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "slug" VARCHAR(160) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" VARCHAR(5000) NOT NULL,
    "category_id" UUID NOT NULL,
    "price_paise" BIGINT NOT NULL,
    "tax_class" VARCHAR(64) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_media" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "object_key" VARCHAR(512) NOT NULL,
    "alt" VARCHAR(300) NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_compatibility" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "status" "CompatibilityStatus" NOT NULL DEFAULT 'UNCONFIRMED',
    "notes" VARCHAR(1000),
    "validated_by" UUID,
    "validated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_compatibility_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory" (
    "product_id" UUID NOT NULL,
    "on_hand" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_pkey" PRIMARY KEY ("product_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "product_categories_slug_key" ON "product_categories"("slug");

-- CreateIndex
CREATE INDEX "product_categories_parent_id_idx" ON "product_categories"("parent_id");

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "products_slug_key" ON "products"("slug");

-- CreateIndex
CREATE INDEX "products_category_id_idx" ON "products"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_media_object_key_key" ON "product_media"("object_key");

-- CreateIndex
CREATE UNIQUE INDEX "product_media_product_id_position_key" ON "product_media"("product_id", "position");

-- CreateIndex
CREATE INDEX "product_compatibility_variant_id_status_idx" ON "product_compatibility"("variant_id", "status");

-- CreateIndex
CREATE INDEX "product_compatibility_validated_by_idx" ON "product_compatibility"("validated_by");

-- CreateIndex
CREATE UNIQUE INDEX "product_compatibility_product_id_variant_id_key" ON "product_compatibility"("product_id", "variant_id");

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "product_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "product_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_compatibility" ADD CONSTRAINT "product_compatibility_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_compatibility" ADD CONSTRAINT "product_compatibility_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "ev_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_compatibility" ADD CONSTRAINT "product_compatibility_validated_by_fkey" FOREIGN KEY ("validated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE product_categories ADD CONSTRAINT product_category_values CHECK (
 length(btrim(name)) > 0 AND length(btrim(slug)) > 0 AND parent_id IS DISTINCT FROM id
);
ALTER TABLE products ADD CONSTRAINT product_values CHECK (
 price_paise > 0 AND length(btrim(sku)) > 0 AND length(btrim(slug)) > 0 AND
 length(btrim(name)) > 0 AND length(btrim(tax_class)) > 0
);
ALTER TABLE product_media ADD CONSTRAINT product_media_values CHECK (
 position >= 0 AND length(btrim(alt)) > 0 AND length(btrim(object_key)) > 0
);
-- CONFIRMED and INCOMPATIBLE are claims, so someone must have made them on a date.
ALTER TABLE product_compatibility ADD CONSTRAINT product_compatibility_validation CHECK (
 (status = 'UNCONFIRMED' AND validated_by IS NULL AND validated_at IS NULL) OR
 (status <> 'UNCONFIRMED' AND validated_by IS NOT NULL AND validated_at IS NOT NULL)
);
ALTER TABLE inventory ADD CONSTRAINT inventory_stock CHECK (
 reserved >= 0 AND on_hand >= reserved AND version > 0
);
-- A validation speaks for one product on one variant; re-pointing it would forge the claim.
CREATE FUNCTION evone_product_compatibility_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.product_id <> OLD.product_id OR NEW.variant_id <> OLD.variant_id THEN
  RAISE EXCEPTION 'Compatibility product and variant are immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER product_compatibility_guard BEFORE UPDATE ON product_compatibility FOR EACH ROW EXECUTE FUNCTION evone_product_compatibility_guard();
COMMIT;
