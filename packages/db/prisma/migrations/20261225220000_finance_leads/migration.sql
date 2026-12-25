-- CreateEnum
CREATE TYPE "FinancePurpose" AS ENUM ('LOAN', 'INSURANCE');

-- CreateEnum
CREATE TYPE "FinancePartnerStatus" AS ENUM ('PENDING', 'APPROVED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "FinanceDispatchStatus" AS ENUM ('QUEUED', 'SENT', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FinanceEventType" AS ENUM ('CONSENT_GRANTED', 'CONSENT_WITHDRAWN', 'DISPATCH_SENT', 'DISPATCH_FAILED', 'ASSIGNED', 'UNASSIGNED', 'PII_READ', 'ACCESS_DENIED', 'ERASED');

-- CreateTable
CREATE TABLE "finance_partners" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "adapter" VARCHAR(32) NOT NULL,
    "purposes" "FinancePurpose"[],
    "status" "FinancePartnerStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finance_partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_leads" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "purpose" "FinancePurpose" NOT NULL,
    "contact_name" VARCHAR(80),
    "contact_phone" VARCHAR(16),
    "city" VARCHAR(80),
    "vehicle" VARCHAR(120),
    "loan_amount_paise" BIGINT,
    "tenure_months" INTEGER,
    "assignee_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "erased_at" TIMESTAMPTZ(6),

    CONSTRAINT "finance_leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_consents" (
    "id" UUID NOT NULL,
    "lead_id" UUID NOT NULL,
    "purpose" "FinancePurpose" NOT NULL,
    "partner_id" UUID NOT NULL,
    "consent_version" VARCHAR(32) NOT NULL,
    "consented_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),
    "status" "FinanceDispatchStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(6),

    CONSTRAINT "finance_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_events" (
    "id" UUID NOT NULL,
    "lead_id" UUID,
    "consent_id" UUID,
    "actor_user_id" UUID,
    "assignee_id" UUID,
    "type" "FinanceEventType" NOT NULL,
    "attempt" INTEGER,
    "request_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finance_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "finance_leads_user_id_created_at_idx" ON "finance_leads"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "finance_leads_created_at_id_idx" ON "finance_leads"("created_at" DESC, "id");

-- CreateIndex
CREATE INDEX "finance_leads_assignee_id_idx" ON "finance_leads"("assignee_id");

-- CreateIndex
CREATE UNIQUE INDEX "finance_leads_id_purpose_key" ON "finance_leads"("id", "purpose");

-- CreateIndex
CREATE INDEX "finance_consents_status_next_attempt_at_idx" ON "finance_consents"("status", "next_attempt_at");

-- CreateIndex
CREATE INDEX "finance_consents_partner_id_idx" ON "finance_consents"("partner_id");

-- CreateIndex
CREATE UNIQUE INDEX "finance_consents_lead_id_partner_id_key" ON "finance_consents"("lead_id", "partner_id");

-- CreateIndex
CREATE INDEX "finance_events_lead_id_created_at_idx" ON "finance_events"("lead_id", "created_at");

-- CreateIndex
CREATE INDEX "finance_events_actor_user_id_created_at_idx" ON "finance_events"("actor_user_id", "created_at");

-- AddForeignKey
ALTER TABLE "finance_leads" ADD CONSTRAINT "finance_leads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_leads" ADD CONSTRAINT "finance_leads_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_consents" ADD CONSTRAINT "finance_consents_lead_id_purpose_fkey" FOREIGN KEY ("lead_id", "purpose") REFERENCES "finance_leads"("id", "purpose") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_consents" ADD CONSTRAINT "finance_consents_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "finance_partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_events" ADD CONSTRAINT "finance_events_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "finance_leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_events" ADD CONSTRAINT "finance_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A withdrawn consent can never be waiting to be sent, and SENT always has a time.
ALTER TABLE "finance_consents"
  ADD CONSTRAINT "finance_consents_revoked_not_queued" CHECK ("revoked_at" IS NULL OR "status" <> 'QUEUED'),
  ADD CONSTRAINT "finance_consents_sent_at" CHECK (("status" <> 'SENT') OR "sent_at" IS NOT NULL);

-- What a person agreed to is fixed, and a withdrawal is never undone.
CREATE FUNCTION evone_finance_consent_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.id,NEW.lead_id,NEW.purpose,NEW.partner_id,NEW.consent_version,NEW.consented_at) IS DISTINCT FROM
    ROW(OLD.id,OLD.lead_id,OLD.purpose,OLD.partner_id,OLD.consent_version,OLD.consented_at)
    OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
  RAISE EXCEPTION 'Finance consent records are immutable' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER finance_consents_guard BEFORE UPDATE ON "finance_consents" FOR EACH ROW EXECUTE FUNCTION evone_finance_consent_guard();

CREATE FUNCTION evone_finance_event_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Finance events are append-only' USING ERRCODE = '42501';
END;
$$;
CREATE TRIGGER finance_events_guard BEFORE UPDATE OR DELETE ON "finance_events" FOR EACH ROW EXECUTE FUNCTION evone_finance_event_guard();
