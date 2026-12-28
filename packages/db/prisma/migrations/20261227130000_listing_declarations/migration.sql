-- CreateTable
CREATE TABLE "listing_declarations" (
    "listing_id" UUID NOT NULL,
    "listing_version" INTEGER NOT NULL,
    "declaration_version" VARCHAR(32) NOT NULL,
    "declared_by_id" UUID NOT NULL,
    "declared_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_declarations_pkey" PRIMARY KEY ("listing_id","listing_version")
);

-- CreateIndex
CREATE INDEX "listing_declarations_declared_by_id_idx" ON "listing_declarations"("declared_by_id");

-- AddForeignKey
ALTER TABLE "listing_declarations" ADD CONSTRAINT "listing_declarations_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_declarations" ADD CONSTRAINT "listing_declarations_declared_by_id_fkey" FOREIGN KEY ("declared_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TRIGGER listing_declarations_immutable BEFORE UPDATE OR DELETE ON listing_declarations FOR EACH ROW EXECUTE FUNCTION refuse_audit_mutation();
CREATE TRIGGER listing_declarations_no_truncate BEFORE TRUNCATE ON listing_declarations FOR EACH STATEMENT EXECUTE FUNCTION refuse_audit_mutation();
