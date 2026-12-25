-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Never erases reports people have filed.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM charger_reports) THEN
  RAISE EXCEPTION 'Charger reports exist; use a forward repair';
 END IF;
END $$;
DROP TABLE charger_reports;
DROP TYPE "ChargerReportCategory";
DROP TYPE "ChargerReportStatus";
