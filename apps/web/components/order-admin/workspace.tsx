"use client";

import {
  AdminOrderDetailResponse,
  AdminOrderListResponse,
  AdminOrderResponse,
  type AdminOrder,
  type DeliveryAddress,
} from "@evone/contracts";
import { Button, Card, EmptyState, ErrorState, Skeleton } from "@evone/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { OrderSummary } from "@/components/checkout/order-summary";
import { statusText } from "@/components/checkout/shared";
import { RequestError } from "@/components/leads/request";
import {
  kindText,
  money,
  PaymentList,
  RefundForm,
  ReviewFlags,
  type RefundInput,
} from "./payments";

export type OrderAdminRequestFn = (
  path: string,
  body?: unknown,
  idempotencyKey?: string,
) => Promise<unknown>;

/** Whole rupees with up to two decimals, to paise without floating point. */
export function toPaise(rupees: string) {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(rupees.trim());
  if (!match) return null;
  const paise =
    BigInt(match[1]!) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  return paise > 0n ? paise.toString() : null;
}

export function OrderWorkspace({ request }: { request: OrderAdminRequestFn }) {
  const [view, setView] = useState<"attention" | "all">("attention");
  const [orders, setOrders] = useState<AdminOrder[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState("");
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [addresses, setAddresses] = useState<Record<string, DeliveryAddress>>(
    {},
  );

  const page = useCallback(
    async (cursor?: string) =>
      AdminOrderListResponse.parse(
        await request(
          `orders?view=${view}${cursor ? `&cursor=${cursor}` : ""}`,
        ),
      ).data,
    [request, view],
  );
  const why = (error: unknown) =>
    error instanceof RequestError && error.status < 500
      ? error.message
      : "That did not work. Reload and check before repeating it.";

  useEffect(() => {
    let active = true;
    page().then(
      (data) => {
        if (!active) return;
        setOrders(data.items);
        setNext(data.nextCursor);
        setFailed("");
      },
      (error: unknown) => active && setFailed(why(error)),
    );
    return () => {
      active = false;
    };
  }, [page, version]);

  const reload = () => setVersion((value) => value + 1);
  async function act(
    path: string,
    body: unknown = {},
    idempotencyKey?: string,
    success: string | ((response: unknown) => string) = "",
  ) {
    setBusy(true);
    setMessage("");
    setDone("");
    try {
      const response = await request(path, body, idempotencyKey);
      setDone(typeof success === "function" ? success(response) : success);
      return true;
    } catch (error) {
      setMessage(why(error));
      return false;
    } finally {
      setBusy(false);
      reload();
    }
  }

  // One key per attempt, kept until it succeeds: a refusal of a retry (429,
  // signed out) says nothing about the first try. Held here, not in the form,
  // because a failed reload takes the forms off the page. `seen` holds the
  // refunds listed before the first try, so that its own can be told apart.
  const keys = useRef(new Map<string, { key: string; seen: Set<string> }>());
  async function refund(order: AdminOrder, { rupees, ...input }: RefundInput) {
    const amountPaise = toPaise(rupees);
    if (!amountPaise || input.reason.length < 3)
      return setMessage("Enter an amount and a reason.");
    const path = `orders/${order.id}/refunds`;
    const body = { amountPaise, ...input };
    const attempt = JSON.stringify([path, body]);
    const { key, seen } = keys.current.get(attempt) ?? {
      key: crypto.randomUUID(),
      seen: new Set(order.refunds.map((row) => row.id)),
    };
    keys.current.set(attempt, { key, seen });
    // A repeat is answered with the first refund, whatever became of it since.
    const said = (response: unknown) => {
      const made = AdminOrderResponse.safeParse(response).data?.data.refunds;
      const own = made?.filter(
        (row) =>
          !seen.has(row.id) &&
          row.requestedByMe &&
          row.amountPaise === amountPaise &&
          row.reason === input.reason &&
          row.cancelOrder === input.cancelOrder,
      );
      if (!own?.length || own.some((r) => !/REJECTED|FAILED/.test(r.status)))
        return "Refund requested. Another admin must approve it.";
      setMessage(
        "The earlier request was rejected or failed. Submit it again to ask for a new refund.",
      );
      return "";
    };
    if (await act(path, body, key, said)) keys.current.delete(attempt);
  }

  function resolve(id: string, flagId: string, note: string) {
    if (!note) return setMessage("Write how this was resolved.");
    const path = `orders/${id}/review-flags/${flagId}/resolve`;
    void act(path, { note }, undefined, "Marked resolved.");
  }

  async function more(cursor: string) {
    setBusy(true);
    setMessage("");
    try {
      const data = await page(cursor);
      setOrders((current) => [...(current ?? []), ...data.items]);
      setNext(data.nextCursor);
    } catch (error) {
      setMessage(why(error));
    } finally {
      setBusy(false);
    }
  }

  async function showAddress(id: string) {
    setBusy(true);
    setMessage("");
    try {
      const { data } = AdminOrderDetailResponse.parse(
        await request(`orders/${id}`),
      );
      setAddresses((shown) => ({ ...shown, [id]: data.address }));
    } catch (error) {
      setMessage(why(error));
    } finally {
      setBusy(false);
    }
  }

  if (failed)
    return (
      <ErrorState
        title="Orders did not load"
        action={<Button onClick={reload}>Try again</Button>}
      >
        {failed}
      </ErrorState>
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        {(["attention", "all"] as const).map((name) => (
          <Button
            key={name}
            variant={view === name ? "primary" : "secondary"}
            aria-pressed={view === name}
            // A page still loading would be added to the other list.
            disabled={busy}
            onClick={() => {
              // Nothing would refetch, so the list would stay loading.
              if (name === view) return;
              setOrders(null);
              setView(name);
            }}
          >
            {name === "attention" ? "Needs attention" : "All orders"}
          </Button>
        ))}
      </div>
      <p aria-live="assertive" className="text-danger">
        {message}
      </p>
      <p aria-live="polite" className="font-semibold">
        {done}
      </p>
      {!orders ? (
        <Skeleton label="Loading orders" />
      ) : !orders.length ? (
        <EmptyState title="Nothing here" />
      ) : (
        <ul className="flex flex-col gap-4">
          {orders.map((order) => (
            <li key={order.id}>
              <Card className="flex flex-col gap-4">
                <h2 className="font-display text-xl font-semibold">
                  {statusText[order.status]}
                </h2>
                <p className="text-sm wrap-break-word text-secondary">
                  Order {order.id}. Account {order.accountId}. Payment{" "}
                  {order.providerPaymentId ?? "not captured"}.
                </p>
                {order.reviewReason &&
                !order.reviewFlags?.some((flag) => !flag.resolvedAt) ? (
                  <p className="font-semibold text-danger">
                    Check with the provider: {order.reviewReason}
                  </p>
                ) : null}
                <OrderSummary order={order} />
                <PaymentList payments={order.payments ?? []} />
                <ReviewFlags
                  order={order}
                  busy={busy}
                  onResolve={(flagId, note) => resolve(order.id, flagId, note)}
                />
                {addresses[order.id] ? (
                  <p className="text-sm text-secondary">
                    To {addresses[order.id]!.name},{" "}
                    {[
                      addresses[order.id]!.line1,
                      addresses[order.id]!.line2,
                      addresses[order.id]!.city,
                      addresses[order.id]!.state,
                    ]
                      .filter(Boolean)
                      .join(", ")}{" "}
                    {addresses[order.id]!.pincode}. Phone{" "}
                    {addresses[order.id]!.phone}.
                  </p>
                ) : (
                  <Button
                    variant="secondary"
                    className="self-start"
                    disabled={busy}
                    onClick={() => void showAddress(order.id)}
                  >
                    Show delivery address
                  </Button>
                )}
                {order.refunds.map((row) => {
                  const from = order.payments?.find(
                    (p) => p.id === row.paymentId,
                  );
                  return (
                    <div key={row.id} className="border-t border-line pt-3">
                      <p className="wrap-break-word">
                        Refund {money(row.amountPaise, from?.currency ?? "INR")}
                        : {row.status}
                        {row.cancelOrder ? ", cancels the order" : ""}.{" "}
                        {row.reason}
                        {from
                          ? `. From ${kindText[from.kind]} ${from.providerPaymentId}.`
                          : ""}
                      </p>
                      {row.status === "REQUESTED" ||
                      row.status === "APPROVED" ? (
                        row.requestedByMe ? (
                          <p className="text-sm text-secondary">
                            Another admin must decide this.
                          </p>
                        ) : (
                          <div className="mt-2 flex flex-wrap gap-3">
                            <Button
                              disabled={busy}
                              onClick={() =>
                                void act(`refunds/${row.id}/decision`, {
                                  decision: "APPROVE",
                                })
                              }
                            >
                              {row.status === "APPROVED"
                                ? "Send again"
                                : "Approve and send"}
                            </Button>
                            {row.status === "REQUESTED" ? (
                              <Button
                                variant="secondary"
                                disabled={busy}
                                onClick={() =>
                                  void act(`refunds/${row.id}/decision`, {
                                    decision: "REJECT",
                                  })
                                }
                              >
                                Reject
                              </Button>
                            ) : null}
                          </div>
                        )
                      ) : null}
                    </div>
                  );
                })}
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void act(`orders/${order.id}/reconcile`)}
                  >
                    Check with provider
                  </Button>
                  {order.status === "PENDING_PAYMENT" ? (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void act(`orders/${order.id}/cancel`)}
                    >
                      Cancel unpaid order
                    </Button>
                  ) : null}
                  {order.status === "PAID" &&
                  (BigInt(order.refundedPaise) >= BigInt(order.totalPaise) ||
                    // The server asks the provider what went back outside EVONE.
                    order.reviewFlags?.some(
                      (flag) => flag.reason === "UNKNOWN_REFUND",
                    )) ? (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        void act(
                          `orders/${order.id}/cancel`,
                          {},
                          undefined,
                          "Order cancelled and its stock returned.",
                        )
                      }
                    >
                      Cancel refunded order
                    </Button>
                  ) : null}
                </div>
                {order.providerPaymentId || order.payments?.length ? (
                  <RefundForm
                    // Empty again once a new refund is listed.
                    key={order.refunds.length}
                    order={order}
                    busy={busy}
                    onRefund={(input) => void refund(order, input)}
                  />
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {next && orders ? (
        <Button
          variant="secondary"
          className="self-start"
          disabled={busy}
          onClick={() => void more(next)}
        >
          More orders
        </Button>
      ) : null}
    </div>
  );
}
