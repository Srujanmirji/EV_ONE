# EV-043 — Cart and persisted user cart (local)

Status: in progress. Built and verified locally under the 2026-12-16 owner exception, with fictional products only, behind `CART_ENABLED` (default off). Nothing can be ordered or paid for.

## Acceptance: server validates stock and recalculates totals
Page: `/cart`. API: `GET /api/v1/cart`, `PUT` and `DELETE /api/v1/cart/items/{productId}`. Signed-in users only.

| Case | Result |
|---|---|
| Client sends anything besides `quantity` (for example a price) | 400 |
| Quantity below 1, above 10 or not whole | 400; the database also checks 1–10 |
| Quantity above on-hand minus reserved | 409, without stating the stock count |
| Price changed after the item was added | line and subtotal use the current price |
| Stock dropped after the item was added | line is `NOT_ENOUGH_STOCK` and left out of the subtotal |
| Product withdrawn after it was added | line is `UNAVAILABLE` with no name or price |
| Another user's cart | not readable or writable; rows are keyed by the session's user |

Covered by `apps/api/test/cart.integration.test.ts`, the API contract tests and `apps/web/components/cart/cart.test.tsx`.

## Also checked
- In the browser, signed in as a fictional user: add from the product page, change quantity to 3, drop stock to 2 and see the line flagged. No horizontal overflow or sub-44px controls on the cart at 375px.

## Not done
- Guest (signed-out) carts and cart expiry.
- Stock reservation: the cart reserves nothing. Checkout must re-validate and reserve (EV-044/EV-045).
- Shipping and tax (EV-044).
- One `cart_items` table keyed by user and product; the separate `carts` header row in `DATABASE.md` is not needed until guest carts exist.

## Known risk
- Because a quantity is accepted or refused against real stock, a signed-in user can infer the available count when it is below 10. Accepted for local-only use. Add a per-user rate limit on cart writes, or move the exact check to checkout, before the cart is enabled publicly.
