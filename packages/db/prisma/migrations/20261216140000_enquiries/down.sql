BEGIN;
LOCK TABLE enquiries IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM enquiries) THEN
  RAISE EXCEPTION 'Enquiries exist; use a forward repair';
 END IF;
END $$;
DROP TABLE enquiries;
DROP TYPE "EnquiryStatus";
COMMIT;
