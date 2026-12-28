import type { Prisma } from "@evone/db";
import type { FinanceLead } from "@evone/contracts";

type Tx = Prisma.TransactionClient;

export const leadSelect = {
  id: true,
  purpose: true,
  createdAt: true,
  consents: {
    orderBy: [{ consentedAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      consentVersion: true,
      consentedAt: true,
      revokedAt: true,
      status: true,
      partner: { select: { name: true } },
    },
  },
} as const satisfies Prisma.FinanceLeadSelect;

export const leadView = (
  row: Prisma.FinanceLeadGetPayload<{ select: typeof leadSelect }>,
): FinanceLead => ({
  id: row.id,
  purpose: row.purpose,
  createdAt: row.createdAt.toISOString(),
  consents: row.consents.map((consent) => ({
    id: consent.id,
    partnerName: consent.partner.name,
    consentVersion: consent.consentVersion,
    consentedAt: consent.consentedAt.toISOString(),
    withdrawnAt: consent.revokedAt?.toISOString() ?? null,
    status: consent.status,
  })),
});

// Owner only: staff views build on leadSelect and leadView, without the wording.
export const ownLeadSelect = {
  ...leadSelect,
  consents: {
    ...leadSelect.consents,
    select: { ...leadSelect.consents.select, consentText: true },
  },
} as const satisfies Prisma.FinanceLeadSelect;

export const ownLeadView = (
  row: Prisma.FinanceLeadGetPayload<{ select: typeof ownLeadSelect }>,
): FinanceLead => {
  const lead = leadView(row);
  return {
    ...lead,
    consents: lead.consents.map((consent, i) => ({
      ...consent,
      consentText: row.consents[i]!.consentText,
    })),
  };
};

export async function myLeads(tx: Tx, userId: string): Promise<FinanceLead[]> {
  const find = (where: Prisma.FinanceLeadWhereInput, take?: number) =>
    tx.financeLead.findMany({
      where: { userId, ...where },
      orderBy: { createdAt: "desc" },
      ...(take ? { take } : {}),
      select: ownLeadSelect,
    });
  // Anything that can still be withdrawn is always listed; history is capped.
  const [open, closed] = await Promise.all([
    find({ consents: { some: { revokedAt: null } } }),
    find({ consents: { none: { revokedAt: null } } }, 100),
  ]);
  return [...open, ...closed]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map(ownLeadView);
}

// NO KEY UPDATE: event rows referencing the lead must not deadlock with this.
const lockLead = (tx: Tx, id: string) =>
  tx.$queryRaw`SELECT id FROM finance_leads WHERE id = ${id}::uuid FOR NO KEY UPDATE`;

/** Stops anything still queued and records each withdrawal once. */
async function revoke(
  tx: Tx,
  where: Prisma.FinanceConsentWhereInput,
  actorUserId: string,
  requestId: string,
) {
  const open = await tx.financeConsent.findMany({
    where: { ...where, revokedAt: null },
    select: { id: true, leadId: true },
  });
  const revokedAt = new Date();
  for (const { id, leadId } of open) {
    await tx.financeConsent.updateMany({
      where: { id, revokedAt: null, status: "QUEUED" },
      data: { revokedAt, status: "CANCELLED" },
    });
    // Already sent or failed: keep that history, record the withdrawal.
    await tx.financeConsent.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt },
    });
    await tx.financeEvent.create({
      data: {
        type: "CONSENT_WITHDRAWN",
        leadId,
        consentId: id,
        actorUserId,
        requestId,
      },
    });
  }
}

/** Removes the contact details once no consent remains to justify them. */
async function eraseIfUnconsented(
  tx: Tx,
  leadId: string,
  actorUserId: string,
  requestId: string,
) {
  const { count } = await tx.financeLead.updateMany({
    where: {
      id: leadId,
      erasedAt: null,
      consents: { none: { revokedAt: null } },
    },
    data: {
      contactName: null,
      contactPhone: null,
      city: null,
      vehicle: null,
      loanAmountPaise: null,
      tenureMonths: null,
      erasedAt: new Date(),
    },
  });
  if (count)
    await tx.financeEvent.create({
      data: { type: "ERASED", leadId, actorUserId, requestId },
    });
}

/** False when the consent is not this person's. Repeating is harmless. */
export async function withdrawConsent(
  tx: Tx,
  userId: string,
  id: string,
  requestId: string,
) {
  const mine = await tx.financeConsent.findFirst({
    where: { id, lead: { userId } },
    select: { leadId: true },
  });
  if (!mine) return false;
  await lockLead(tx, mine.leadId);
  await revoke(tx, { id }, userId, requestId);
  await eraseIfUnconsented(tx, mine.leadId, userId, requestId);
  return true;
}

/** Account deletion completed: every consent ends and every detail goes. */
export async function eraseAllLeads(
  tx: Tx,
  userId: string,
  actorUserId: string,
  requestId: string,
) {
  const leads = await tx.financeLead.findMany({
    where: { userId, erasedAt: null },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  for (const { id } of leads) {
    await lockLead(tx, id);
    await revoke(tx, { leadId: id }, actorUserId, requestId);
    await eraseIfUnconsented(tx, id, actorUserId, requestId);
  }
}
