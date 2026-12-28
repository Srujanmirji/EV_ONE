"use client";

import { CartResponse, MAX_CART_QUANTITY } from "@evone/contracts";
import {
  Button,
  buttonClasses,
  Card,
  EmptyState,
  ErrorState,
  SelectField,
  Skeleton,
} from "@evone/ui";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { privateRequest, RequestError } from "@/components/leads/request";
import { accessoryHref } from "@/lib/accessories";
import { formatInrFromPaise } from "@/lib/format";

type CartData = CartResponse["data"];

const request = async (
  path = "",
  method: "GET" | "PUT" | "DELETE" = "GET",
  body?: unknown,
) =>
  CartResponse.parse(await privateRequest(`/cart/api${path}`, method, body))
    .data;
const linkClass =
  "inline-flex min-h-11 items-center underline underline-offset-4";
const isSignedOut = (error: unknown) =>
  error instanceof RequestError && error.status === 401;
const signInLink = (
  <Link
    href={{ pathname: "/login", query: { next: "/cart" } }}
    className={linkClass}
  >
    Sign in to use the cart
  </Link>
);

export function AddToCart({ productId }: { productId: string }) {
  const [state, setState] = useState<
    "idle" | "busy" | "added" | "signed-out" | "error"
  >("idle");
  const [message, setMessage] = useState("");

  async function add() {
    setState("busy");
    try {
      // ifAbsent: adding must not turn a quantity of 3 back into 1.
      await request(`/items/${productId}`, "PUT", {
        quantity: 1,
        ifAbsent: true,
      });
      setState("added");
    } catch (error) {
      if (isSignedOut(error)) return setState("signed-out");
      setMessage(
        error instanceof RequestError && [409, 429].includes(error.status)
          ? error.message
          : "That did not work. Try again.",
      );
      setState("error");
    }
  }

  return (
    <div className="mt-6 flex flex-col items-start gap-2">
      {state === "added" ? (
        <Link href="/cart" className={buttonClasses("primary")}>
          View cart
        </Link>
      ) : (
        <Button disabled={state === "busy"} onClick={() => void add()}>
          Add to cart
        </Button>
      )}
      <div aria-live="polite" className="text-sm">
        {state === "added" ? (
          <p>This accessory is in your cart.</p>
        ) : state === "signed-out" ? (
          signInLink
        ) : state === "error" ? (
          <p className="text-danger">{message}</p>
        ) : null}
      </div>
    </div>
  );
}

export function Cart({ checkout = false }: { checkout?: boolean }) {
  const [cart, setCart] = useState<CartData | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [message, setMessage] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    request().then(
      (data) => {
        if (!active) return;
        setCart(data);
        setFailed(false);
      },
      (error: unknown) => {
        if (!active) return;
        if (isSignedOut(error)) setSignedOut(true);
        else setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [version]);

  async function change(productId: string, quantity: number | null) {
    setBusy(true);
    setMessage("");
    try {
      setCart(
        quantity === null
          ? await request(`/items/${productId}`, "DELETE", {})
          : await request(`/items/${productId}`, "PUT", { quantity }),
      );
    } catch (error) {
      if (isSignedOut(error)) return setSignedOut(true);
      setMessage(
        error instanceof RequestError && [404, 409, 429].includes(error.status)
          ? error.message
          : "We could not confirm that change. Check your cart and try again.",
      );
      // Stock or the product may have changed, or the write may have landed.
      setVersion((current) => current + 1);
    }
    setBusy(false);
  }

  if (signedOut) return signInLink;
  if (failed)
    return (
      <ErrorState
        title="Your cart is unavailable"
        action={
          <Button onClick={() => setVersion((current) => current + 1)}>
            Try again
          </Button>
        }
      >
        Check your connection and try again.
      </ErrorState>
    );
  if (!cart) return <Skeleton label="Loading your cart" />;
  if (!cart.items.length)
    return (
      <EmptyState
        title="Your cart is empty"
        action={
          <Link href="/accessories" className={buttonClasses("primary")}>
            Browse accessories
          </Link>
        }
      >
        Accessories you add will wait for you here.
      </EmptyState>
    );
  // The quote refuses the whole cart while any line cannot be sold.
  const blocked = cart.items.flatMap((item) =>
    item.status === "AVAILABLE"
      ? []
      : item.status === "UNAVAILABLE"
        ? ["the accessory that is no longer available"]
        : [item.name],
  );
  return (
    <div className="flex flex-col gap-6">
      <p aria-live="polite" className="text-sm text-danger empty:hidden">
        {message}
      </p>
      <ul className="flex flex-col gap-4">
        {cart.items.map((item) => (
          <li key={item.productId}>
            <Card className="flex flex-col gap-4 p-5">
              {item.status === "UNAVAILABLE" ? (
                <p>This accessory is no longer available.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <Link
                      href={accessoryHref(item.slug)}
                      className={`${linkClass} min-w-0 font-display text-lg font-semibold break-words`}
                    >
                      {item.name}
                    </Link>
                    <p className="font-display text-lg font-semibold tabular-nums">
                      {formatInrFromPaise(item.lineTotalPaise)}
                    </p>
                  </div>
                  <p className="text-sm text-secondary">
                    {formatInrFromPaise(item.unitPricePaise)} each
                    {item.isDemo ? " · Demo data" : ""}
                  </p>
                  {item.status === "NOT_ENOUGH_STOCK" ? (
                    <p className="text-sm text-danger">
                      Not enough in stock for this quantity, so it is left out
                      of the subtotal. Choose fewer or remove it.
                    </p>
                  ) : null}
                  <SelectField
                    label={`Quantity of ${item.name}`}
                    value={String(item.quantity)}
                    disabled={busy}
                    onChange={(event) =>
                      void change(item.productId, Number(event.target.value))
                    }
                  >
                    {Array.from({ length: MAX_CART_QUANTITY }, (_, index) => (
                      <option key={index} value={index + 1}>
                        {index + 1}
                      </option>
                    ))}
                  </SelectField>
                </>
              )}
              <Button
                className="self-start"
                variant="secondary"
                disabled={busy}
                onClick={() => void change(item.productId, null)}
              >
                Remove
              </Button>
            </Card>
          </li>
        ))}
      </ul>
      <dl className="flex items-baseline justify-between border-t border-line pt-5">
        <dt>Subtotal</dt>
        <dd className="font-display text-2xl font-semibold tabular-nums">
          {formatInrFromPaise(cart.subtotalPaise)}
        </dd>
      </dl>
      <p className="text-sm text-secondary">
        {checkout
          ? "Current prices. Delivery and tax are shown at checkout."
          : "Current prices. Shipping and tax are not calculated yet."}
      </p>
      {!checkout ? null : blocked.length ? (
        <p className="text-sm wrap-break-word text-danger">
          Before you can check out, change or remove: {blocked.join("; ")}.
        </p>
      ) : (
        <Link href="/checkout" className={buttonClasses("primary")}>
          Check out
        </Link>
      )}
    </div>
  );
}

export function CartSession({ checkout = false }: { checkout?: boolean }) {
  return (
    <LocalWorkspaceSession destination="/cart">
      <Cart checkout={checkout} />
    </LocalWorkspaceSession>
  );
}
