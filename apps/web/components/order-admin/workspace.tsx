"use client";

import {
  AdminOrderDetailResponse,
  AdminOrderListResponse,
  type AdminOrder,
  type DeliveryAddress,
} from "@evone/contracts";
import {
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  Skeleton,
  TextField,
} from "@evone/ui";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { OrderSummary } from "@/components/checkout/order-summary";
import { statusText } from "@/components/checkout/shared";
import { RequestError } from "@/components/leads/request";
import { formatInrFromPaise } from "@/lib/format";

export type OrderAdminRequestFn = (
  path: string,
  body?: unknown,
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
  async function act(path: string, body: unknown = {}) {
    setBusy(true);
    setMessage("");
    try {
      await request(path, body);
    } catch (error) {
      setMessage(why(error));
    } finally {
      setBusy(false);
      reload();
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

  function refund(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amountPaise = toPaise(String(form.get("amount")));
    const reason = String(form.get("reason")).trim();
    if (!amountPaise || reason.length < 3)
      return setMessage("Enter an amount in rupees and a reason.");
    void act(`orders/${id}/refunds`, {
      amountPaise,
      reason,
      cancelOrder: form.get("cancelOrder") === "on",
    });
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
            onClick={() => {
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
                {order.reviewReason ? (
                  <p className="font-semibold text-danger">
                    Check with the provider: {order.reviewReason}
                  </p>
                ) : null}
                <OrderSummary order={order} />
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
                {order.refunds.map((row) => (
                  <div key={row.id} className="border-t border-line pt-3">
                    <p>
                      Refund {formatInrFromPaise(row.amountPaise)}: {row.status}
                      {row.cancelOrder ? ", cancels the order" : ""}.{" "}
                      {row.reason}
                    </p>
                    {row.status === "REQUESTED" || row.status === "APPROVED" ? (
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
                ))}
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
                </div>
                {order.providerPaymentId ? (
                  <form
                    noValidate
                    onSubmit={(event) => refund(event, order.id)}
                    className="flex flex-col gap-3 border-t border-line pt-4"
                  >
                    <TextField
                      name="amount"
                      label="Refund amount in rupees"
                      inputMode="decimal"
                    />
                    <TextField
                      name="reason"
                      label="Reason for refund"
                      maxLength={500}
                    />
                    {order.status === "PAID" ? (
                      <Checkbox
                        name="cancelOrder"
                        label="Cancel the order too (full amount only)"
                      />
                    ) : null}
                    <Button
                      type="submit"
                      className="self-start"
                      disabled={busy}
                    >
                      Request refund
                    </Button>
                  </form>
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
          onClick={() =>
            void page(next).then(
              (data) => {
                setOrders([...orders, ...data.items]);
                setNext(data.nextCursor);
              },
              (error: unknown) => setMessage(why(error)),
            )
          }
        >
          More orders
        </Button>
      ) : null}
    </div>
  );
}
