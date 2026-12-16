# EV-039 — Product, inventory and catalogue schema (local)

Status: in progress. Built and verified locally under the 2026-12-16 owner exception. Schema only: no API, UI or real products.

## Acceptance: nonnegative stock, compatibility status represented
Covered by `apps/api/test/product-schema.integration.test.ts`:

| Case | Result |
|---|---|
| Negative stock, negative reservation, or reserving more than on hand | refused by database |
| Two concurrent reservations of the last unit | one succeeds |
| New compatibility link | `UNCONFIRMED` |
| `CONFIRMED` or `INCOMPATIBLE` without a validator or a date | refused by database |
| `UNCONFIRMED` with a validator | refused by database |
| New product | inactive |
| Zero or negative price, blank SKU/name/tax class, duplicate SKU or slug | refused by database |

## Also checked
- `down.sql` then re-apply yields an identical schema; no drift from `schema.prisma`.

## Not done
- Admin editing of products, stock, media and compatibility (EV-040).
- Public accessories pages (EV-041, EV-042).
- `tax_class` is free text; real GST classes need an accountant's input before checkout.
- Category cycles longer than self-parenting are not blocked; EV-040's writer must check.
