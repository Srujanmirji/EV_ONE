-- Empty development rollback only; consent and dispatch records must be kept after use.
LOCK TABLE finance_partners, finance_leads, finance_consents, finance_events IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM finance_leads) OR EXISTS(SELECT 1 FROM finance_events) THEN
  RAISE EXCEPTION 'Finance consent records exist; use a forward repair';
 END IF;
END $$;
DROP TABLE finance_events, finance_consents, finance_leads, finance_partners;
DROP FUNCTION evone_finance_consent_guard(), evone_finance_event_guard();
DROP TYPE "FinancePurpose", "FinancePartnerStatus", "FinanceDispatchStatus", "FinanceEventType";
