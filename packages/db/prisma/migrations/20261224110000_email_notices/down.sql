-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
LOCK TABLE enquiries IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM enquiries WHERE contact_phone IS NULL) THEN
  RAISE EXCEPTION 'Email-contact enquiries exist; use a forward repair';
 END IF;
END $$;
DROP TABLE email_notices;
ALTER TABLE "enquiries" DROP CONSTRAINT "enquiries_values";
ALTER TABLE "enquiries" DROP COLUMN "contact_email";
ALTER TABLE "enquiries" ALTER COLUMN "contact_phone" SET NOT NULL;
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_values" CHECK (
      length(btrim(message)) >= 10 AND contact_phone ~ '^[6-9][0-9]{9}$' AND
      length(btrim(consent_version)) > 0 AND buyer_user_id <> seller_user_id
    );
