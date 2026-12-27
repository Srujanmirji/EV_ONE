"use client";

import { OrderListResponse, type Order } from "@evone/contracts";
import { Button, Card, EmptyState, ErrorState, Skeleton } from "@evone/ui";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { privateRequest, RequestError } from "@/components/leads/request";
import { OrderSummary } from "./order-summary";
import { failureText, orderRequest, paymentNote, statusText } from "./shared";
import { formatDayInIndia } from "@/lib/format";

const link = "inline-flex min-h-11 items-center underline underline-offset-4";

const page = async (cursor?: string) =>
  OrderListResponse.parse(
    await privateRequest(
      `/checkout/api/orders${cursor ? `?cursor=${cursor}` : ""}`,
    ),
  ).data;

export function Orders() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [load, setLoad] = useState<"ok" | "failed" | "signed-out">("ok");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  const fail = (error: unknown) =>
    setLoad(
      error instanceof RequestError && error.status === 401
        ? "signed-out"
        : "failed",
    );

  useEffect(() => {
    let active = true;
    page().then(
      (data) => {
        if (!active) return;
        setOrders(data.items);
        setNext(data.nextCursor);
        setLoad("ok");
      },
      (error: unknown) => active && fail(error),
    );
    return () => {
      active = false;
    };
  }, [version]);

  async function cancel(id: string) {
    setBusy(true);
    setMessage("");
    try {
      await orderRequest(`orders/${id}/cancel`, "POST");
      setVersion((value) => value + 1);
    } catch (error) {
      setMessage(failureText(error));
    } finally {
      setBusy(false);
    }
  }

  async function older(cursor: string) {
    setBusy(true);
    setMessage("");
    try {
      const data = await page(cursor);
      setOrders((current) => [...(current ?? []), ...data.items]);
      setNext(data.nextCursor);
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  if (load === "signed-out")
    return (
      <Link
        href={{ pathname: "/login", query: { next: "/orders" } }}
        className={link}
      >
        Sign in to see your orders
      </Link>
    );
  if (load === "failed")
    return (
      <ErrorState
        title="Your orders did not load"
        action={
          <Button onClick={() => setVersion((value) => value + 1)}>
            Try again
          </Button>
        }
      />
    );
  if (!orders) return <Skeleton label="Loading your orders" />;
  if (!orders.length)
    return (
      <EmptyState title="No orders yet">
        <Link href="/accessories" className={link}>
          Browse accessories
        </Link>
      </EmptyState>
    );
  return (
    <div className="flex flex-col gap-4">
      <p aria-live="assertive" className="text-danger">
        {message}
      </p>
      <Button
        variant="secondary"
        className="self-start"
        disabled={busy}
        onClick={() => setVersion((value) => value + 1)}
      >
        Refresh status
      </Button>
      <ul className="flex flex-col gap-4">
        {orders.map((order) => (
          <li key={order.id}>
            <Card className="flex flex-col gap-4">
              <h2 className="font-display text-xl font-semibold">
                {statusText[order.status]}
              </h2>
              <p className="text-sm wrap-break-word text-secondary">
                Order {order.id}, {formatDayInIndia(order.createdAt)}
              </p>
              <OrderSummary order={order} />
              {order.status === "PENDING_PAYMENT" ? (
                <>
                  <p>{paymentNote(order)}</p>
                  <Button
                    variant="secondary"
                    className="self-start"
                    disabled={busy}
                    onClick={() => void cancel(order.id)}
                  >
                    Cancel order
                  </Button>
                </>
              ) : null}
            </Card>
          </li>
        ))}
      </ul>
      {next ? (
        <Button
          variant="secondary"
          className="self-start"
          disabled={busy}
          onClick={() => void older(next)}
        >
          Older orders
        </Button>
      ) : null}
    </div>
  );
}

export function OrdersSession() {
  return (
    <LocalWorkspaceSession destination="/orders">
      <Orders />
    </LocalWorkspaceSession>
  );
}
