import type { DbClient, Prisma } from "@evone/db";
import type { FinancePurpose } from "@evone/contracts";
import { reportError } from "../observability/telemetry.js";

export const FINANCE_SWEEP_EVENT = "finance.dispatch.v1";
export const FINANCE_SWEEP_EVERY_MS = 60_000;
/** Waits of 1, 2, 4 and 8 minutes, then FAILED. */
export const MAX_ATTEMPTS = 5;

export interface LeadMessage {
  /** The consent id: delivery is at least once, so a partner must dedupe on it. */
  idempotencyKey: string;
  purpose: FinancePurpose;
  contactName: string;
  contactPhone: string;
  city: string;
  vehicle: string | null;
  loanAmountPaise: number | null;
  tenureMonths: number | null;
}
export type SendLead = (lead: LeadMessage) => Promise<void>;
export type PartnerAdapters = Partial<Record<string, SendLead>>;

/**
 * Only a fake exists, and production has none, so nothing can be listed,
 * requested or sent there. ponytail: a real adapter must set its own HTTP
 * timeout below the transaction's, and the send should then leave the row lock.
 */
export function partnerAdapters(nodeEnv: string | undefined): PartnerAdapters {
  return nodeEnv === "production" ? {} : { fake: () => Promise.resolve() };
}

/** Everything that must be true at the moment of sending, not at submission. */
const sendable = (adapters: PartnerAdapters) =>
  ({
    status: "QUEUED",
    revokedAt: null,
    nextAttemptAt: { lte: new Date() },
    partner: { status: "APPROVED", adapter: { in: Object.keys(adapters) } },
    lead: {
      erasedAt: null,
      user: {
        status: "ACTIVE",
        deletionRequests: {
          none: { status: { in: ["PENDING", "IN_PROGRESS", "COMPLETED"] } },
        },
      },
    },
  }) satisfies Prisma.FinanceConsentWhereInput;

/** The consent table is the outbox. No personal data passes through Redis. */
export async function sweepFinance(db: DbClient, adapters: PartnerAdapters) {
  const due = await db.financeConsent.findMany({
    where: sendable(adapters),
    orderBy: { nextAttemptAt: "asc" },
    take: 50,
    select: { id: true },
  });
  let sent = 0;
  for (const { id } of due) {
    try {
      if (await dispatch(db, adapters, id)) sent++;
    } catch {
      reportError("finance.dispatch_failed", { eventId: id });
    }
  }
  return { sent };
}

function dispatch(db: DbClient, adapters: PartnerAdapters, id: string) {
  return db.$transaction(
    async (tx) => {
      // Holding the row makes a withdrawal wait for the send, or come first.
      const locked = await tx.$queryRaw<unknown[]>`
        SELECT c.id FROM finance_consents c
        JOIN finance_partners p ON p.id = c.partner_id
        WHERE c.id = ${id}::uuid
        FOR UPDATE OF c SKIP LOCKED FOR SHARE OF p`;
      if (!locked.length) return false;
      const row = await tx.financeConsent.findFirst({
        where: { id, ...sendable(adapters) },
        include: { lead: true, partner: true },
      });
      if (!row) return false;
      // Never deliverable again: end it rather than skip it for ever.
      if (!row.partner.purposes.includes(row.purpose)) {
        await tx.financeConsent.update({
          where: { id },
          data: { status: "FAILED" },
        });
        await tx.financeEvent.create({
          data: { type: "DISPATCH_FAILED", leadId: row.leadId, consentId: id },
        });
        return false;
      }
      const send = adapters[row.partner.adapter]!;
      const { lead } = row;
      const attempt = row.attempts + 1;
      let sent = true;
      try {
        await send({
          idempotencyKey: row.id,
          purpose: row.purpose,
          contactName: lead.contactName!,
          contactPhone: lead.contactPhone!,
          city: lead.city!,
          vehicle: lead.vehicle,
          loanAmountPaise:
            lead.loanAmountPaise === null ? null : Number(lead.loanAmountPaise),
          tenureMonths: lead.tenureMonths,
        });
      } catch {
        // The partner's error text is not stored or logged: it may echo the data.
        sent = false;
        reportError("finance.partner_rejected", { eventId: id });
      }
      await tx.financeConsent.update({
        where: { id },
        data: {
          attempts: attempt,
          ...(sent
            ? { status: "SENT", sentAt: new Date() }
            : attempt >= MAX_ATTEMPTS
              ? { status: "FAILED" }
              : {
                  nextAttemptAt: new Date(
                    Date.now() + 2 ** (attempt - 1) * 60_000,
                  ),
                }),
        },
      });
      await tx.financeEvent.create({
        data: {
          type: sent ? "DISPATCH_SENT" : "DISPATCH_FAILED",
          leadId: lead.id,
          consentId: id,
          attempt,
        },
      });
      return sent;
    },
    { timeout: 15_000 },
  );
}
