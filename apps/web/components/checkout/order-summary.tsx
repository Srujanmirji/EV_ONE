import type { Order } from "@evone/contracts";
import { formatInrFromPaise } from "@/lib/format";

type Summary = Pick<
  Order,
  | "lines"
  | "subtotalPaise"
  | "shippingPaise"
  | "taxIncludedPaise"
  | "totalPaise"
  | "refundedPaise"
  | "draftRules"
  | "returnsNote"
> &
  Partial<Pick<Order, "address">>;

export function OrderSummary({ order }: { order: Summary }) {
  const rows: [string, string][] = [
    ["Items", order.subtotalPaise],
    ["Delivery", order.shippingPaise],
    ["GST included in prices", order.taxIncludedPaise],
    ...(order.refundedPaise === "0"
      ? []
      : ([["Refunded", order.refundedPaise]] as [string, string][])),
  ];
  const { address } = order;
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-2">
        {order.lines.map((line) => (
          <li key={line.productId} className="flex justify-between gap-4">
            <span>
              {line.name} × {line.quantity}
            </span>
            <span className="tabular-nums">
              {formatInrFromPaise(line.lineTotalPaise)}
            </span>
          </li>
        ))}
      </ul>
      <dl className="flex flex-col gap-1 border-t border-line pt-4">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 text-sm">
            <dt className="text-secondary">{label}</dt>
            <dd className="tabular-nums">{formatInrFromPaise(value)}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4">
          <dt>Total</dt>
          <dd className="font-display text-2xl font-semibold tabular-nums">
            {formatInrFromPaise(order.totalPaise)}
          </dd>
        </div>
      </dl>
      {address ? (
        <p className="text-sm text-secondary">
          To {address.name}, {address.line1},{" "}
          {address.line2 ? `${address.line2}, ` : null}
          {address.city}, {address.state} {address.pincode}.
        </p>
      ) : null}
      {order.draftRules ? (
        <p className="text-sm font-semibold">
          DRAFT delivery and tax figures, not approved. {order.returnsNote}
        </p>
      ) : null}
    </div>
  );
}
