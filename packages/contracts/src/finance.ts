import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";

/* ── EMI estimate (EV-058) ─────────────────────────────────────────────── */

const rate = z
  .number()
  .min(0)
  .max(60)
  .refine(
    (value) => Number(value.toFixed(4)) === value,
    "Use at most four decimal places",
  );

export const EmiRequest = component(
  "EmiRequest",
  z.strictObject({
    principalPaise: z.int().min(0).max(10_000_000_000),
    annualRatePercent: rate,
    months: z.int().min(1).max(120),
  }),
  "Illustrative EMI inputs. The rate is the person's own assumption, not an offer.",
);
export type EmiRequest = z.infer<typeof EmiRequest>;

export const EMI_ASSUMPTIONS = [
  "Reducing-balance loan with equal monthly instalments and one fixed rate.",
  "Processing fees, insurance, taxes and other charges are not included, so the APR can be higher.",
  "A lender rounds each instalment and adjusts the last one, so its total can differ slightly.",
  "An estimate only. It is not a loan offer, approval or promised rate.",
] as const;

export const EmiResult = component(
  "EmiResult",
  z.strictObject({
    emiPaise: z.int().nonnegative(),
    totalPaymentPaise: z.int().nonnegative(),
    totalInterestPaise: z.int().nonnegative(),
    assumptions: z.array(z.string()),
  }),
  "Exact arithmetic, rounded once to paise (halves up). The total uses the unrounded instalment.",
);
export type EmiResult = z.infer<typeof EmiResult>;
export const EmiResponse = dataEnvelope("EmiResponse", EmiResult);

/** Nearest integer, halves up. Both arguments are non-negative here. */
const nearest = (numerator: bigint, denominator: bigint) =>
  Number((BigInt(2) * numerator + denominator) / (BigInt(2) * denominator));

/**
 * EMI = P·i·(1+i)^n / ((1+i)^n − 1) with i = rate / 1200, kept as a BigInt
 * fraction until output. Call only with EmiRequest-validated input.
 */
export function calculateEmi({
  principalPaise,
  annualRatePercent,
  months,
}: EmiRequest): EmiResult {
  const principal = BigInt(principalPaise);
  const n = BigInt(months);
  // Rate in ten-thousandths of a percent, so i = r / d exactly.
  const r = BigInt(annualRatePercent.toFixed(4).replace(".", ""));
  const d = BigInt(12_000_000);
  let numerator = principal;
  let denominator = n;
  if (r > BigInt(0)) {
    const grown = (d + r) ** n;
    numerator = principal * r * grown;
    denominator = d * (grown - d ** n);
  }
  const total = nearest(numerator * n, denominator);
  return {
    emiPaise: nearest(numerator, denominator),
    totalPaymentPaise: total,
    totalInterestPaise: total - principalPaise,
    assumptions: [...EMI_ASSUMPTIONS],
  };
}

/* ── Consented partner leads (EV-059 to EV-061) ────────────────────────── */

export const FinancePurpose = z.enum(["LOAN", "INSURANCE"]);
export type FinancePurpose = z.infer<typeof FinancePurpose>;

export const FINANCE_CONSENT_VERSION = "finance-draft-1";

/** DRAFT pending legal review (EV-007). One consent per partner and purpose. */
export const financeConsentText = (
  purpose: FinancePurpose,
  partnerName: string,
) =>
  purpose === "LOAN"
    ? `I agree that EVONE may share my name, phone number, city, loan amount and tenure with ${partnerName} so it can contact me about an EV loan.`
    : `I agree that EVONE may share my name, phone number, city and vehicle details with ${partnerName} so it can contact me about EV insurance.`;

export const FinancePartnerQuery = z.strictObject({ purpose: FinancePurpose });
export const FinancePartner = component(
  "FinancePartner",
  z.strictObject({ id: z.uuid(), name: z.string() }),
);
export type FinancePartner = z.infer<typeof FinancePartner>;
export const FinancePartnerListResponse = dataEnvelope(
  "FinancePartnerListResponse",
  z.array(FinancePartner),
);

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const contact = {
  contactName: text(2, 80),
  contactPhone: z
    .string()
    .trim()
    .regex(/^\+?[0-9]{10,14}$/, "Enter 10 to 14 digits, without spaces"),
  city: text(2, 80),
  consentVersion: z.literal(FINANCE_CONSENT_VERSION),
  /** Only partners the person ticked. `consent` must be literally true. */
  consents: z
    .array(z.strictObject({ partnerId: z.uuid(), consent: z.literal(true) }))
    .min(1, "Tick at least one partner")
    .max(5)
    .refine(
      (list) => new Set(list.map((c) => c.partnerId)).size === list.length,
      "Name each partner once",
    ),
};

export const LoanLeadRequest = component(
  "LoanLeadRequest",
  z.strictObject({
    ...contact,
    loanAmountPaise: z.int().min(100_000).max(10_000_000_000),
    tenureMonths: z.int().min(1).max(120),
  }),
);
export type LoanLeadRequest = z.infer<typeof LoanLeadRequest>;

export const InsuranceLeadRequest = component(
  "InsuranceLeadRequest",
  z.strictObject({ ...contact, vehicle: text(2, 120) }),
);
export type InsuranceLeadRequest = z.infer<typeof InsuranceLeadRequest>;

export const FinanceDispatchStatus = z.enum([
  "QUEUED",
  "SENT",
  "FAILED",
  "CANCELLED",
]);

const leadConsent = z.strictObject({
  id: z.uuid(),
  partnerName: z.string(),
  consentVersion: z.string(),
  consentedAt: z.iso.datetime(),
  withdrawnAt: z.iso.datetime().nullable(),
  status: FinanceDispatchStatus,
});

export const FinanceLead = component(
  "FinanceLead",
  z.strictObject({
    id: z.uuid(),
    purpose: FinancePurpose,
    createdAt: z.iso.datetime(),
    consents: z.array(
      leadConsent.extend({
        /** The exact wording agreed to; null if it was not stored. */
        consentText: z.string().nullable().optional(),
      }),
    ),
  }),
  "A person's own request. SENT means handed to the partner, not approved.",
);
export type FinanceLead = z.infer<typeof FinanceLead>;
export const FinanceLeadResponse = dataEnvelope(
  "FinanceLeadResponse",
  FinanceLead,
);
export const FinanceLeadListResponse = dataEnvelope(
  "FinanceLeadListResponse",
  z.array(FinanceLead),
);
export const FinanceConsentParams = z.strictObject({ id: z.uuid() });

/* Staff queue. Contact details exist only for the assigned admin. */

export const AdminFinanceLeadQuery = z.strictObject({
  cursor: z.uuid().optional(),
});
export const AdminFinanceLeadParams = z.strictObject({ id: z.uuid() });
export const AdminFinanceAssignRequest = component(
  "AdminFinanceAssignRequest",
  z.strictObject({
    /** Sign-in email of another active admin. Null removes the assignment. */
    assigneeEmail: z.email().max(254).nullable(),
  }),
);
export type AdminFinanceAssignRequest = z.infer<
  typeof AdminFinanceAssignRequest
>;

export const AdminFinanceLead = component(
  "AdminFinanceLead",
  z.strictObject({
    ...FinanceLead.shape,
    consents: z.array(leadConsent),
    assignment: z.enum(["NONE", "YOU", "SOMEONE_ELSE"]),
    contact: z
      .strictObject({
        name: z.string(),
        phone: z.string(),
        city: z.string(),
        vehicle: z.string().nullable(),
        loanAmountPaise: z.int().nullable(),
        tenureMonths: z.int().nullable(),
      })
      .nullable(),
  }),
);
export type AdminFinanceLead = z.infer<typeof AdminFinanceLead>;
export const AdminFinanceLeadResponse = dataEnvelope(
  "AdminFinanceLeadResponse",
  AdminFinanceLead,
);
export const AdminFinanceLeadListResponse = dataEnvelope(
  "AdminFinanceLeadListResponse",
  z.strictObject({
    items: z.array(AdminFinanceLead),
    nextCursor: z.uuid().nullable(),
  }),
);
