# EV-041 — Accessories category and product browse (local)

Status: in progress. Built and verified locally under the 2026-12-16 owner exception, with fictional products only. Nothing can be ordered.

## Acceptance: vehicle filters and no false compatibility claims
Page: `/accessories`. API: `GET /api/v1/products`.

| Case | Result |
|---|---|
| No vehicle chosen | no fit label on any product |
| Admin confirmed the product for the chosen variant | "Confirmed to fit your vehicle" |
| Link exists but is unconfirmed, or no link exists | "Fit not checked for your vehicle" |
| Confirmed for a different variant only | "Fit not checked for your vehicle" |
| Confirmed, but with a note (it may carry a condition) | "Fit not checked for your vehicle" |
| Product's SKU or name changed after it was confirmed | confirmation withdrawn |
| Marked as not fitting the chosen variant | not listed |
| Unpublished or unknown vehicle in the URL | 400; the page offers to clear filters |
| Inactive product | not listed |
| Production mode | demo products, categories and vehicles excluded |

The response carries in stock / out of stock only: no quantities, SKU, tax class or admin notes. Covered by `apps/api/test/public-products.integration.test.ts` and the web tests under `apps/web/lib/accessories.test.ts` and `apps/web/components/accessories/`.

## Also checked
- In the browser with three fictional products at 1280px and 375px; no horizontal overflow or sub-44px controls on mobile.
- The section tagline no longer promises accessories "matched to your exact electric vehicle".

## Not done
- Product detail page and compatibility checker (EV-042).
- Product photos are not shown: no public media serving yet.
- Cart and checkout (EV-043 onward).
- The vehicle filter is a single select capped at 300 variants.
