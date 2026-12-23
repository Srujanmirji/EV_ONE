-- CreateEnum
CREATE TYPE "DeletionRequestStatus" AS ENUM ('PENDING', 'CANCELLED', 'REJECTED', 'COMPLETED');

-- AlterTable
ALTER TABLE "enquiries" ADD COLUMN "consent_revoked_at" TIMESTAMPTZ(6);

-- A withdrawn enquiry can never be open again.
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_revoked_is_closed"
  CHECK ("consent_revoked_at" IS NULL OR "status" IN ('CLOSED', 'SPAM', 'BLOCKED'));

-- CreateTable
CREATE TABLE "account_deletion_requests" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "DeletionRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(6),
    "resolution_note" VARCHAR(500),

    CONSTRAINT "account_deletion_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "account_deletion_requests_one_pending" ON "account_deletion_requests"("user_id") WHERE (status = 'PENDING'::"DeletionRequestStatus");

-- CreateIndex
CREATE INDEX "account_deletion_requests_user_id_requested_at_idx" ON "account_deletion_requests"("user_id", "requested_at" DESC);

-- AddForeignKey
ALTER TABLE "account_deletion_requests" ADD CONSTRAINT "account_deletion_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
