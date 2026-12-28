"use client";

import {
  FINANCE_CONSENT_VERSION,
  financeConsentText,
  FinancePartnerListResponse,
  InsuranceLeadRequest,
  LoanLeadRequest,
  type FinancePartner,
  type FinancePurpose,
} from "@evone/contracts";
import {
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  Skeleton,
  TextField,
} from "@evone/ui";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { flushSync } from "react-dom";
import { privateRequest } from "@/components/leads/request";
import { numberFrom, paiseFrom } from "@/lib/finance/money";

export type FinanceRequestFn = (
  path: string,
  body?: unknown,
) => Promise<unknown>;

const api: FinanceRequestFn = (path, body) =>
  privateRequest(
    `/finance/api${path}`,
    body === undefined ? "GET" : "POST",
    body,
  );

const fields = {
  contactName: "Enter your name (at least 2 characters).",
  contactPhone: "Enter 10 to 14 digits, without spaces.",
  city: "Enter your city.",
  loanAmountPaise: "Enter an amount from 1,000 rupees to 10 crore.",
  tenureMonths: "Enter whole months from 1 to 120.",
  vehicle: "Name the vehicle.",
  consents: "Tick each partner you agree to share your details with.",
} as const;
type Errors = Partial<Record<keyof typeof fields, string>>;

export function LeadForm({
  purpose,
  request = api,
}: {
  purpose: FinancePurpose;
  request?: FinanceRequestFn;
}) {
  const loan = purpose === "LOAN";
  const [partners, setPartners] = useState<FinancePartner[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const [version, setVersion] = useState(0);
  const consentErrorId = useId();

  useEffect(() => {
    let active = true;
    request(`/partners?purpose=${purpose}`)
      .then((body) => {
        if (active) setPartners(FinancePartnerListResponse.parse(body).data);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [purpose, request, version]);
  if (failed)
    return (
      <ErrorState
        title="Partners are unavailable"
        action={
          <Button
            onClick={() => {
              setFailed(false);
              setVersion((current) => current + 1);
            }}
          >
            Try again
          </Button>
        }
      >
        Check your connection and try again.
      </ErrorState>
    );
  if (!partners) return <Skeleton label="Loading partners" />;
  if (!partners.length)
    return (
      <EmptyState title="No approved partner yet">
        {loan ? "Loan" : "Insurance"} requests cannot be sent. Nothing about you
        is collected.
      </EmptyState>
    );
  if (sent)
    return (
      <div role="status" className="rounded-card bg-mist p-5">
        <p>
          Your request is queued. It is not an application or an approval. You
          can withdraw your consent from{" "}
          <Link className="font-semibold underline" href="/account">
            your account
          </Link>
          .
        </p>
      </div>
    );

  async function submit(element: HTMLFormElement) {
    const form = new FormData(element);
    const text = (name: string) => String(form.get(name) ?? "");
    const body = {
      contactName: text("contactName"),
      contactPhone: text("contactPhone"),
      city: text("city"),
      consentVersion: FINANCE_CONSENT_VERSION,
      consents: form
        .getAll("partner")
        .map((partnerId) => ({ partnerId, consent: true })),
      ...(loan
        ? {
            loanAmountPaise: paiseFrom(text("loanAmountPaise")),
            tenureMonths: numberFrom(text("tenureMonths")),
          }
        : { vehicle: text("vehicle") }),
    };
    const parsed = (loan ? LoanLeadRequest : InsuranceLeadRequest).safeParse(
      body,
    );
    setError("");
    if (!parsed.success) {
      // Rendered before focusing, so the field is announced with its error.
      flushSync(() =>
        setErrors(
          Object.fromEntries(
            parsed.error.issues.map((issue) => [
              issue.path[0],
              fields[issue.path[0] as keyof typeof fields],
            ]),
          ),
        ),
      );
      // Document order, which is not the schema's order.
      element.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await request(`/leads/${loan ? "loan" : "insurance"}`, parsed.data);
      setSent(true);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Something went wrong. Retry.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      aria-label={loan ? "Loan request" : "Insurance request"}
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(event.currentTarget);
      }}
    >
      <TextField
        label="Your name"
        name="contactName"
        autoComplete="name"
        maxLength={80}
        error={errors.contactName}
      />
      <TextField
        label="Phone number"
        name="contactPhone"
        type="tel"
        autoComplete="tel"
        maxLength={15}
        error={errors.contactPhone}
      />
      <TextField
        label="City"
        name="city"
        autoComplete="address-level2"
        maxLength={80}
        error={errors.city}
      />
      {loan ? (
        <>
          <TextField
            label="Amount you want to borrow (rupees)"
            name="loanAmountPaise"
            inputMode="decimal"
            error={errors.loanAmountPaise}
          />
          <TextField
            label="Months to repay"
            name="tenureMonths"
            inputMode="numeric"
            error={errors.tenureMonths}
          />
        </>
      ) : (
        <TextField
          label="Vehicle"
          hint="Make and model. Do not enter a registration or policy number."
          name="vehicle"
          maxLength={120}
          error={errors.vehicle}
        />
      )}
      <fieldset className="flex flex-col gap-4">
        <legend className="font-semibold">Who may contact you</legend>
        <p className="text-sm text-secondary">
          Test only: no real company is connected and nothing you send reaches
          one. Draft wording, pending legal review. Nothing is shared with a
          partner you leave unticked.
        </p>
        {partners.map((partner) => (
          <Checkbox
            key={partner.id}
            name="partner"
            value={partner.id}
            label={financeConsentText(purpose, partner.name)}
            aria-invalid={errors.consents ? true : undefined}
            aria-describedby={errors.consents ? consentErrorId : undefined}
          />
        ))}
        {errors.consents ? (
          <p
            id={consentErrorId}
            role="alert"
            className="text-sm font-medium text-danger"
          >
            {errors.consents}
          </p>
        ) : null}
      </fieldset>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      <Button
        type="submit"
        className="self-start"
        loading={busy}
        loadingLabel="Sending…"
      >
        {loan ? "Send loan request" : "Send insurance request"}
      </Button>
    </form>
  );
}
