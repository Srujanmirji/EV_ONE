-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
LOCK TABLE audit_events IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM audit_events WHERE action::text IN ('ROLE_GRANT','ROLE_REVOKE')) THEN
  RAISE EXCEPTION 'Role audit records exist; use a forward repair';
 END IF;
END $$;
ALTER TABLE "auth_users" RENAME TO "auth_spike_users";
ALTER TABLE "auth_spike_users" RENAME CONSTRAINT "auth_users_pkey" TO "auth_spike_users_pkey";
ALTER INDEX "auth_users_email_key" RENAME TO "auth_spike_users_email_key";
ALTER TABLE "auth_sessions" RENAME TO "auth_spike_sessions";
ALTER TABLE "auth_spike_sessions" RENAME CONSTRAINT "auth_sessions_pkey" TO "auth_spike_sessions_pkey";
ALTER TABLE "auth_spike_sessions" RENAME CONSTRAINT "auth_sessions_user_id_fkey" TO "auth_spike_sessions_user_id_fkey";
ALTER INDEX "auth_sessions_token_key" RENAME TO "auth_spike_sessions_token_key";
ALTER INDEX "auth_sessions_user_id_idx" RENAME TO "auth_spike_sessions_user_id_idx";
ALTER TABLE "auth_accounts" RENAME TO "auth_spike_accounts";
ALTER TABLE "auth_spike_accounts" RENAME CONSTRAINT "auth_accounts_pkey" TO "auth_spike_accounts_pkey";
ALTER TABLE "auth_spike_accounts" RENAME CONSTRAINT "auth_accounts_user_id_fkey" TO "auth_spike_accounts_user_id_fkey";
ALTER INDEX "auth_accounts_user_id_idx" RENAME TO "auth_spike_accounts_user_id_idx";
ALTER TABLE "auth_verifications" RENAME TO "auth_spike_verifications";
ALTER TABLE "auth_spike_verifications" RENAME CONSTRAINT "auth_verifications_pkey" TO "auth_spike_verifications_pkey";
ALTER INDEX "auth_verifications_identifier_key" RENAME TO "auth_spike_verifications_identifier_key";
UPDATE "users" SET "auth_issuer" = 'urn:evone:local-email-spike' WHERE "auth_issuer" = 'urn:evone:email';
ALTER TABLE audit_events ALTER COLUMN action DROP DEFAULT;
ALTER TYPE "AuditAction" RENAME TO "AuditAction_auth_names";
DO $$ BEGIN
 EXECUTE (SELECT format('CREATE TYPE "AuditAction" AS ENUM (%s)', string_agg(quote_literal(enumlabel), ',' ORDER BY enumsortorder))
  FROM pg_enum WHERE enumtypid = '"AuditAction_auth_names"'::regtype AND enumlabel NOT IN ('ROLE_GRANT','ROLE_REVOKE'));
END $$;
ALTER TABLE audit_events ALTER COLUMN action TYPE "AuditAction" USING action::text::"AuditAction";
ALTER TABLE audit_events ALTER COLUMN action SET DEFAULT 'ACCESS_CHECK'::"AuditAction";
DROP TYPE "AuditAction_auth_names";
