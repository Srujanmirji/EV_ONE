-- Renames only: rows are kept. ADD VALUE is not used before this transaction commits.
BEGIN;
ALTER TABLE "auth_spike_users" RENAME TO "auth_users";
ALTER TABLE "auth_users" RENAME CONSTRAINT "auth_spike_users_pkey" TO "auth_users_pkey";
ALTER INDEX "auth_spike_users_email_key" RENAME TO "auth_users_email_key";
ALTER TABLE "auth_spike_sessions" RENAME TO "auth_sessions";
ALTER TABLE "auth_sessions" RENAME CONSTRAINT "auth_spike_sessions_pkey" TO "auth_sessions_pkey";
ALTER TABLE "auth_sessions" RENAME CONSTRAINT "auth_spike_sessions_user_id_fkey" TO "auth_sessions_user_id_fkey";
ALTER INDEX "auth_spike_sessions_token_key" RENAME TO "auth_sessions_token_key";
ALTER INDEX "auth_spike_sessions_user_id_idx" RENAME TO "auth_sessions_user_id_idx";
ALTER TABLE "auth_spike_accounts" RENAME TO "auth_accounts";
ALTER TABLE "auth_accounts" RENAME CONSTRAINT "auth_spike_accounts_pkey" TO "auth_accounts_pkey";
ALTER TABLE "auth_accounts" RENAME CONSTRAINT "auth_spike_accounts_user_id_fkey" TO "auth_accounts_user_id_fkey";
ALTER INDEX "auth_spike_accounts_user_id_idx" RENAME TO "auth_accounts_user_id_idx";
ALTER TABLE "auth_spike_verifications" RENAME TO "auth_verifications";
ALTER TABLE "auth_verifications" RENAME CONSTRAINT "auth_spike_verifications_pkey" TO "auth_verifications_pkey";
ALTER INDEX "auth_spike_verifications_identifier_key" RENAME TO "auth_verifications_identifier_key";
UPDATE "users" SET "auth_issuer" = 'urn:evone:email' WHERE "auth_issuer" = 'urn:evone:local-email-spike';

ALTER TYPE "AuditAction" ADD VALUE 'ROLE_GRANT';
ALTER TYPE "AuditAction" ADD VALUE 'ROLE_REVOKE';
COMMIT;
