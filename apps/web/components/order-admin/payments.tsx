"use client";

import type { AdminOrder } from "@evone/contracts";
import { Button, Checkbox, SelectField, TextField } from "@evone/ui";
import { useState, type FormEvent } from "react";
import { formatInrFromPaise } from "@/lib/format";

type Payment = NonNullable<AdminOrder["payments"]>[number];

export const kindText = {
  ORDER: "Order payment",
  EXTRA: "Extra payment",
  MISMATCH: "Wrong amount or currency",
} as const;

// shortcut: another currency is shown and typed with two decimals, as INR is;
// use the currency's own minor unit if a zero or three decimal one ever arrives.
export const money = (paise: string, currency: string) =>
  currency === "INR"
    ? formatInrFromPaise(paise)
    : `${currency} ${BigInt(paise) / 100n}.${String(BigInt(paise) % 100n).padStart(2, "0")}`;

const describe = (payment: Payment) =>
  `${kindText[payment.kind]} ${money(payment.amountPaise, payment.currency)}`;

export function PaymentList({ payments }: { payments: Payment[] }) {
  if (!payments.length) return null;
  return (
    <ul className="flex flex-col gap-2 border-t border-line pt-3">
      {payments.map((payment) => (
        <li key={payment.id} className="text-sm wrap-break-word">
          {describe(payment)}, {payment.providerPaymentId}. Returned{" "}
          {money(payment.refundedPaise, payment.currency)}.
        </li>
      ))}
    </ul>
  );
}

export interface RefundInput {
  rupees: string;
  reason: string;
  cancelOrder: boolean;
  /** Left out for the order's own payment. */
  paymentId?: string;
}

export function RefundForm({
  order,
  busy,
  onRefund,
}: {
  order: AdminOrder;
  busy: boolean;
  onRefund: (input: RefundInput) => void;
}) {
  const payments = order.payments ?? [];
  const own = payments.find(
    (p) => p.providerPaymentId === order.providerPaymentId,
  );
  const [chosen, setChosen] = useState("");
  const selected =
    payments.find((p) => p.id === chosen) ?? own ?? payments.at(0);
  const isOwn = !selected || selected.id === own?.id;
  const currency = selected?.currency ?? "INR";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onRefund({
      rupees: String(form.get("amount")),
      reason: String(form.get("reason")).trim(),
      cancelOrder: form.get("cancelOrder") === "on",
      ...(isOwn ? {} : { paymentId: selected.id }),
    });
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-3 border-t border-line pt-4"
    >
      {payments.length > 1 ? (
        <SelectField
          label="Payment to refund"
          value={selected?.id}
          onChange={(event) => setChosen(event.target.value)}
        >
          {payments.map((payment) => (
            <option key={payment.id} value={payment.id}>
              {describe(payment)} ({payment.providerPaymentId})
            </option>
          ))}
        </SelectField>
      ) : null}
      <TextField
        name="amount"
        label={`Refund amount in ${currency === "INR" ? "rupees" : currency}`}
        inputMode="decimal"
      />
      <TextField name="reason" label="Reason for refund" maxLength={500} />
      {order.status === "PAID" && isOwn ? (
        <Checkbox
          name="cancelOrder"
          label="Cancel the order too (refund all that is left)"
        />
      ) : null}
      <Button type="submit" className="self-start" disabled={busy}>
        Request refund
      </Button>
    </form>
  );
}

export function ReviewFlags({
  order,
  busy,
  onResolve,
}: {
  order: AdminOrder;
  busy: boolean;
  onResolve: (flagId: string, note: string) => void;
}) {
  return order.reviewFlags?.map((flag) => {
    const payment = order.payments?.find((p) => p.id === flag.paymentId);
    const about = payment ? ` (${payment.providerPaymentId})` : "";
    if (flag.resolvedAt)
      return (
        <p key={flag.id} className="text-sm wrap-break-word text-secondary">
          Resolved {flag.reason}
          {about}: {flag.resolutionNote}
        </p>
      );
    return (
      <form
        key={flag.id}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const note = new FormData(event.currentTarget).get("note");
          onResolve(flag.id, String(note).trim());
        }}
        className="flex flex-col gap-3 border-t border-line pt-3"
      >
        <p
          id={`flag-${flag.id}`}
          className="font-semibold wrap-break-word text-danger"
        >
          Check with the provider: {flag.reason}
          {about}
        </p>
        <TextField
          name="note"
          label="How this was resolved"
          maxLength={500}
          aria-describedby={`flag-${flag.id}`}
        />
        <Button
          type="submit"
          aria-describedby={`flag-${flag.id}`}
          variant="secondary"
          className="self-start"
          disabled={busy}
        >
          Mark resolved
        </Button>
      </form>
    );
  });
}
