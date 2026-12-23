-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
LOCK TABLE account_deletion_requests, enquiries IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM account_deletion_requests)
    OR EXISTS(SELECT 1 FROM enquiries WHERE consent_revoked_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Privacy records exist; use a forward repair';
 END IF;
END $$;
DROP TABLE account_deletion_requests;
DROP TYPE "DeletionRequestStatus";
ALTER TABLE enquiries DROP CONSTRAINT enquiries_revoked_is_closed;
ALTER TABLE enquiries DROP COLUMN consent_revoked_at;
