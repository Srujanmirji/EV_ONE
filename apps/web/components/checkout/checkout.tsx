"use client";

import { DeliveryAddress, type Order } from "@evone/contracts";
import { Button, buttonClasses, Card, TextField } from "@evone/ui";
import Link from "next/link";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { RequestError } from "@/components/leads/request";
import { OrderSummary } from "./order-summary";
import { failureText, orderRequest, paymentNote } from "./shared";

const fields = [
  ["name", "Full name", "name"],
  ["phone", "Mobile number", "tel-national"],
  ["line1", "Address", "address-line1"],
  ["line2", "Area or landmark (optional)", "address-line2"],
  ["city", "City", "address-level2"],
  ["state", "State", "address-level1"],
  ["pincode", "PIN code", "postal-code"],
] as const;
const fieldErrors: Record<string, string> = {
  phone: "Enter a 10-digit mobile number",
  pincode: "Enter a 6-digit PIN code",
};
const link = "inline-flex min-h-11 items-center underline underline-offset-4";

export function Checkout() {
  const [order, setOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [signedOut, setSignedOut] = useState(false);
  // Memory only: an address is never written to browser storage or the URL.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const totalHeading = useRef<HTMLHeadingElement>(null);

  // Layout effect: focus moves in the same commit that shows the result.
  useLayoutEffect(() => {
    totalHeading.current?.focus();
  }, [order?.id]);

  async function send(path: string, body?: unknown) {
    setBusy(true);
    setMessage("");
    try {
      setOrder(await orderRequest(path, "POST", body));
    } catch (error) {
      if (error instanceof RequestError && error.status === 401)
        setSignedOut(true);
      setMessage(failureText(error));
    } finally {
      setBusy(false);
    }
  }

  function quote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = [...new FormData(form)].map(
      ([key, value]) => [key, String(value)] as const,
    );
    setTyped(Object.fromEntries(values));
    const entries = values.filter(([, value]) => value.trim());
    const parsed = DeliveryAddress.safeParse(Object.fromEntries(entries));
    if (!parsed.success) {
      const invalid = Object.fromEntries(
        parsed.error.issues.map((issue) => {
          const key = String(issue.path[0]);
          return [key, fieldErrors[key] ?? "Check this field"];
        }),
      );
      // Render the error first, so it is announced with the focused field.
      flushSync(() => setErrors(invalid));
      const first = fields.find(([name]) => invalid[name]);
      if (first)
        (form.elements.namedItem(first[0]) as HTMLInputElement).focus();
      return;
    }
    setErrors({});
    void send("checkout/quote", { address: parsed.data });
  }

  if (signedOut)
    return (
      <Link
        href={{ pathname: "/login", query: { next: "/checkout" } }}
        className={link}
      >
        Sign in to check out
      </Link>
    );

  return (
    <div className="flex flex-col gap-6">
      <p aria-live="assertive" className="text-danger">
        {message}
      </p>
      {order ? (
        <Card className="flex flex-col gap-5">
          <h2
            ref={totalHeading}
            tabIndex={-1}
            className="font-display text-xl font-semibold"
          >
            Your total
          </h2>
          <OrderSummary order={order} />
          {order.status === "QUOTED" ? (
            <div className="flex flex-wrap gap-3">
              <Button
                disabled={busy}
                onClick={() => void send(`checkout/orders/${order.id}/pay`)}
              >
                Place order and hold stock
              </Button>
              <Button variant="secondary" onClick={() => setOrder(null)}>
                Change address
              </Button>
            </div>
          ) : (
            <div role="status" className="flex flex-col items-start gap-2">
              <p>{paymentNote(order)}</p>
              <Link href="/orders" className={buttonClasses("primary")}>
                View your orders
              </Link>
            </div>
          )}
        </Card>
      ) : (
        <form noValidate onSubmit={quote} className="flex flex-col gap-4">
          <h2 className="font-display text-xl font-semibold">
            Delivery address
          </h2>
          {fields.map(([name, label, autoComplete]) => (
            <TextField
              key={name}
              name={name}
              label={label}
              defaultValue={typed[name]}
              autoComplete={autoComplete}
              required={name !== "line2"}
              error={errors[name]}
              inputMode={
                name === "phone" || name === "pincode" ? "numeric" : undefined
              }
            />
          ))}
          <Button type="submit" className="self-start" disabled={busy}>
            {busy ? "Working out the total" : "Show total"}
          </Button>
          <Link href="/cart" className={link}>
            Back to cart
          </Link>
        </form>
      )}
    </div>
  );
}

export function CheckoutSession() {
  return (
    <LocalWorkspaceSession destination="/checkout">
      <Checkout />
    </LocalWorkspaceSession>
  );
}
