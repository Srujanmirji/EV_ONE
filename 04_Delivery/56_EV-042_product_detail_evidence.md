# EV-042 — Product detail and compatibility checker (local)

Status: in progress. Built and verified locally under the 2026-12-16 owner exception, with fictional products only. Nothing can be ordered.

## Acceptance: CONFIRMED/UNCONFIRMED/INCOMPATIBLE distinctly labeled
Page: `/accessories/{slug}?variantId=`. API: `GET /api/v1/products/{slug}`.

| Case | Label |
|---|---|
| No vehicle chosen | no verdict |
| Admin confirmed it for the chosen variant, no notes | "Confirmed to fit" (solid dark, check mark) |
| Unconfirmed, no link, confirmed for another variant, or confirmed with a note | "Fit not confirmed" (dashed border, question mark) |
| Marked as not fitting the chosen variant | "Does not fit" (red border, cross) |
| Vehicle in the link is no longer published | no verdict; asked to choose again |
| Inactive or unknown product | HTTP 404 |

The three verdicts differ in words, icon and border, so none depends on colour. Covered by `apps/api/test/public-products.integration.test.ts`, `apps/web/lib/accessories.test.ts` and `apps/web/components/accessories/fit-verdict.test.tsx`.

## Also checked
- In the browser with fictional products: all three verdicts, and a 404 status for a missing slug. No horizontal overflow or sub-44px controls at 375px.

## Not done
- Product photos (no public media serving yet).
- Cart and checkout (EV-043 onward).
