import { describe, expect, it } from "vitest";
import { calculateEmi, EmiRequest, LoanLeadRequest } from "./finance.js";

const emi = (
  principalPaise: number,
  annualRatePercent: number,
  months: number,
) => calculateEmi({ principalPaise, annualRatePercent, months });

describe("calculateEmi", () => {
  it("matches independent reference figures", () => {
    // Rs 1,00,000 at 12% for 12 months = Rs 8,884.88; Rs 10,00,000 at 10% for 60 = Rs 21,247.04.
    expect(emi(10_000_000, 12, 12).emiPaise).toBe(888_488);
    expect(emi(100_000_000, 10, 60).emiPaise).toBe(2_124_704);
  });

  it("agrees with the floating-point formula to a paisa across inputs", () => {
    for (const rate of [0.0001, 7.25, 9.9999, 18, 60])
      for (const months of [1, 7, 36, 120]) {
        const i = rate / 1200;
        const expected =
          (50_000_000 * i * (1 + i) ** months) / ((1 + i) ** months - 1);
        expect(
          Math.abs(emi(50_000_000, rate, months).emiPaise - expected),
          `${rate}% x ${months}`,
        ).toBeLessThanOrEqual(1);
      }
  });

  it("divides evenly at zero interest, with no interest on the total", () => {
    expect(emi(100_000, 0, 3)).toMatchObject({
      emiPaise: 33_333,
      totalPaymentPaise: 100_000,
      totalInterestPaise: 0,
    });
  });

  it("rounds halves up, once", () => {
    // 1 paisa over 2 months is exactly half a paisa.
    expect(emi(1, 0, 2).emiPaise).toBe(1);
    // 100 paise at 12% for 1 month is exactly 101.
    expect(emi(100, 12, 1).emiPaise).toBe(101);
    // 50 paise at 12% for 1 month is 50.5.
    expect(emi(50, 12, 1).emiPaise).toBe(51);
    // The total comes from the unrounded instalment, not 3 x 33,333.
    expect(emi(100_000, 0, 3).totalPaymentPaise).not.toBe(3 * 33_333);
  });

  it("handles a zero principal and the largest inputs exactly", () => {
    expect(emi(0, 12, 12).emiPaise).toBe(0);
    const max = emi(10_000_000_000, 60, 120);
    expect(Number.isSafeInteger(max.totalPaymentPaise)).toBe(true);
    expect(max.emiPaise).toBeGreaterThan(500_000_000);
  });

  it.each([
    { principalPaise: -1, annualRatePercent: 10, months: 12 },
    { principalPaise: 1.5, annualRatePercent: 10, months: 12 },
    { principalPaise: 100, annualRatePercent: -1, months: 12 },
    { principalPaise: 100, annualRatePercent: 10.00001, months: 12 },
    { principalPaise: 100, annualRatePercent: 61, months: 12 },
    { principalPaise: 100, annualRatePercent: 10, months: 0 },
    { principalPaise: 100, annualRatePercent: 10, months: 121 },
    { principalPaise: 100, annualRatePercent: "10", months: 12 },
  ])("rejects %o", (input) => {
    expect(EmiRequest.safeParse(input).success).toBe(false);
  });
});

it("accepts a lead only with a literal, per-partner consent", () => {
  const lead = {
    contactName: "Test Person",
    contactPhone: "9000000000",
    city: "Testville",
    loanAmountPaise: 50_000_000,
    tenureMonths: 36,
    consentVersion: "finance-draft-1",
  };
  const partnerId = "00000000-0000-4000-8000-000000000001";
  const ok = (consents: unknown) =>
    LoanLeadRequest.safeParse({ ...lead, consents }).success;
  expect(ok([{ partnerId, consent: true }])).toBe(true);
  expect(ok([])).toBe(false);
  expect(ok([{ partnerId, consent: false }])).toBe(false);
  expect(ok([{ partnerId }])).toBe(false);
  expect(
    ok([
      { partnerId, consent: true },
      { partnerId, consent: true },
    ]),
  ).toBe(false);
});
