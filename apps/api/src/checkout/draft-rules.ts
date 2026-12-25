/**
 * DRAFT shipping, tax and returns rules. NOT APPROVED (EV-008 is open).
 * Nothing here is business, tax or legal advice, and checkout refuses to start
 * in production until an approved set replaces it.
 */
export const RULES = {
  status: "DRAFT" as "DRAFT" | "APPROVED",
  version: "draft-2026-12-25",
  /** Flat delivery fee, waived from the threshold. Placeholder amounts. */
  shippingPaise: 9_900n,
  freeShippingFromPaise: 199_900n,
  /** Prices include GST. One placeholder rate for every tax class. */
  taxRateBps: 1800,
  returnsNote:
    "DRAFT: the returns, cancellation and delivery rules are not approved yet.",
};

/** Delivery fee and the tax already inside the prices, rounded half up. */
export function price<
  Line extends {
    quantity: number;
    unitPricePaise: bigint;
  },
>(lines: Line[]) {
  let subtotal = 0n;
  let tax = 0n;
  const priced = lines.map((line) => {
    const lineTotalPaise = line.unitPricePaise * BigInt(line.quantity);
    const taxRateBps = RULES.taxRateBps;
    const rate = BigInt(taxRateBps);
    subtotal += lineTotalPaise;
    tax +=
      (lineTotalPaise * rate * 2n + 10_000n + rate) / (2n * (10_000n + rate));
    return { ...line, lineTotalPaise, taxRateBps };
  });
  const shipping =
    subtotal >= RULES.freeShippingFromPaise ? 0n : RULES.shippingPaise;
  return {
    lines: priced,
    subtotalPaise: subtotal,
    shippingPaise: shipping,
    taxIncludedPaise: tax,
    totalPaise: subtotal + shipping,
  };
}
