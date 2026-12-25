"use client";

import { calculateEmi, EmiRequest, type EmiResult } from "@evone/contracts";
import { Button, Card, TextField } from "@evone/ui";
import { useState } from "react";
import { numberFrom, paiseFrom } from "@/lib/finance/money";
import { formatPaise } from "@/lib/savings-form";

const messages = {
  principalPaise: "Enter an amount from 0 to 10 crore rupees.",
  annualRatePercent: "Enter a yearly rate from 0 to 60.",
  months: "Enter whole months from 1 to 120.",
} as const;
type Field = keyof typeof messages;

/** Runs in the browser; nothing typed here is sent anywhere. */
export function EmiCalculator() {
  const [result, setResult] = useState<EmiResult | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});

  return (
    <div className="grid items-start gap-8 lg:grid-cols-2">
      <form
        noValidate
        aria-label="EMI estimate inputs"
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const text = (name: string) => String(form.get(name));
          const parsed = EmiRequest.safeParse({
            principalPaise: paiseFrom(text("principalPaise")),
            annualRatePercent: numberFrom(text("annualRatePercent")),
            months: numberFrom(text("months")),
          });
          setErrors(
            parsed.success
              ? {}
              : Object.fromEntries(
                  parsed.error.issues.map((issue) => [
                    issue.path[0],
                    messages[issue.path[0] as Field],
                  ]),
                ),
          );
          setResult(parsed.success ? calculateEmi(parsed.data) : null);
        }}
      >
        <TextField
          label="Loan amount (rupees)"
          name="principalPaise"
          inputMode="decimal"
          autoComplete="off"
          error={errors.principalPaise}
        />
        <TextField
          label="Yearly interest rate (%)"
          hint="Use a rate a lender has quoted you. EVONE does not supply one."
          name="annualRatePercent"
          inputMode="decimal"
          autoComplete="off"
          error={errors.annualRatePercent}
        />
        <TextField
          label="Tenure (months)"
          name="months"
          inputMode="numeric"
          autoComplete="off"
          error={errors.months}
        />
        <Button type="submit" className="self-start">
          Estimate
        </Button>
      </form>
      <div aria-live="polite">
        {result ? (
          <Card className="flex flex-col gap-4 p-6">
            <div>
              <p className="text-sm text-secondary">
                Estimated monthly instalment
              </p>
              <p className="font-display text-4xl font-semibold break-words">
                {formatPaise(result.emiPaise)}
              </p>
            </div>
            <dl className="grid gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-secondary">Total repaid</dt>
                <dd className="font-semibold">
                  {formatPaise(result.totalPaymentPaise)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-secondary">Of which interest</dt>
                <dd className="font-semibold">
                  {formatPaise(result.totalInterestPaise)}
                </dd>
              </div>
            </dl>
            <ul className="list-disc space-y-1 pl-5 text-sm text-secondary">
              {result.assumptions.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Card>
        ) : (
          <p className="text-secondary">
            Your estimate appears here after you enter all three values.
          </p>
        )}
      </div>
    </div>
  );
}
