-- CreateEnum
CREATE TYPE "ListingReportCategory" AS ENUM ('SCAM_OR_FRAUD', 'WRONG_DETAILS', 'NOT_AVAILABLE', 'COPIED_PHOTOS', 'OTHER');

-- CreateEnum
CREATE TYPE "ListingReportStatus" AS ENUM ('OPEN', 'RESOLVED', 'DISMISSED');

-- CreateTable
CREATE TABLE "listing_reports" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "category" "ListingReportCategory" NOT NULL,
    "note" VARCHAR(500),
    "status" "ListingReportStatus" NOT NULL DEFAULT 'OPEN',
    "triaged_by_id" UUID,
    "triaged_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "listing_reports_status_created_at_id_idx" ON "listing_reports"("status", "created_at", "id");

-- CreateIndex
CREATE INDEX "listing_reports_listing_id_idx" ON "listing_reports"("listing_id");

-- CreateIndex
CREATE INDEX "listing_reports_reporter_id_idx" ON "listing_reports"("reporter_id");

-- CreateIndex
CREATE INDEX "listing_reports_triaged_by_id_idx" ON "listing_reports"("triaged_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "listing_reports_one_open" ON "listing_reports"("reporter_id", "listing_id") WHERE (status = 'OPEN'::"ListingReportStatus");

-- AddForeignKey
ALTER TABLE "listing_reports" ADD CONSTRAINT "listing_reports_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_reports" ADD CONSTRAINT "listing_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_reports" ADD CONSTRAINT "listing_reports_triaged_by_id_fkey" FOREIGN KEY ("triaged_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
