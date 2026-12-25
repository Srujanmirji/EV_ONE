-- CreateEnum
CREATE TYPE "ChargerReportCategory" AS ENUM ('NOT_WORKING', 'WRONG_DETAILS', 'BLOCKED_ACCESS', 'NO_SUCH_STATION', 'OTHER');

-- CreateEnum
CREATE TYPE "ChargerReportStatus" AS ENUM ('OPEN', 'RESOLVED', 'DISMISSED');

-- CreateTable
CREATE TABLE "charger_reports" (
    "id" UUID NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "station_id" VARCHAR(64) NOT NULL,
    "reporter_id" UUID NOT NULL,
    "category" "ChargerReportCategory" NOT NULL,
    "note" VARCHAR(500),
    "status" "ChargerReportStatus" NOT NULL DEFAULT 'OPEN',
    "triaged_by_id" UUID,
    "triaged_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "charger_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "charger_reports_status_created_at_id_idx" ON "charger_reports"("status", "created_at", "id");

-- CreateIndex
CREATE INDEX "charger_reports_reporter_id_idx" ON "charger_reports"("reporter_id");

-- CreateIndex
CREATE INDEX "charger_reports_triaged_by_id_idx" ON "charger_reports"("triaged_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "charger_reports_one_open" ON "charger_reports"("reporter_id", "provider", "station_id") WHERE (status = 'OPEN'::"ChargerReportStatus");

-- AddForeignKey
ALTER TABLE "charger_reports" ADD CONSTRAINT "charger_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charger_reports" ADD CONSTRAINT "charger_reports_triaged_by_id_fkey" FOREIGN KEY ("triaged_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

