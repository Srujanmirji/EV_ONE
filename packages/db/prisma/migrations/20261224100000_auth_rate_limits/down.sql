-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Counters are disposable; dropping them only resets rate limits.
DROP TABLE auth_rate_limits;
