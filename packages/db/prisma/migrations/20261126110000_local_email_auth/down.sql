BEGIN;
LOCK TABLE auth_spike_verifications, auth_spike_sessions, auth_spike_accounts, auth_spike_users IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM auth_spike_users)
    OR EXISTS (SELECT 1 FROM auth_spike_verifications) THEN
    RAISE EXCEPTION 'Refusing to discard auth spike data';
  END IF;
END;
$$;
DROP TABLE auth_spike_verifications, auth_spike_sessions, auth_spike_accounts, auth_spike_users;
COMMIT;
