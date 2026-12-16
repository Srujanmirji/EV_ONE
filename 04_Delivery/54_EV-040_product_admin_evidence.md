# EV-040 — Product CMS and inventory admin (local)

Status: in progress. Built and verified locally under the 2026-12-16 owner exception. Fictional products only; nothing is on sale or publicly visible.

## Acceptance: price, stock, media and compatibility editable
Screen: `/admin/products`, behind `PRODUCT_ADMIN_ENABLED=true` plus local email sign-in. API: `/api/v1/admin/products*`, GLOBAL `ADMIN` only.

| Case | Result |
|---|---|
| Admin creates a product and edits its price | saved, audited |
| Price of zero, negative or with more than two decimals | refused |
| Edit made from an out-of-date copy | 409, asked to reload |
| Stock set from an out-of-date version | 409 |
| Stock set below the reserved quantity | 409, with the reserved count |
| Compatibility marked "confirmed" or "does not fit" | validator is the signed-in admin; the client cannot name one |
| Compatibility set back to "not checked" | validator and date cleared |
| Photo attached from the admin's own completed upload | attached; storage key never returned |
| Photo from another admin, unfinished, or already attached | 409 |
| Removing a photo that belongs to another product | 404 |
| Editor, moderator, user, or admin with a revoked grant | 403 on every endpoint |

Also covered: a compatibility save made without seeing another admin's newer verdict is refused; an unpublished vehicle cannot be confirmed; a listing photo cannot become a product photo or the reverse; a 13th photo is refused.

Covered by `apps/api/test/product-admin.integration.test.ts` and `apps/web/components/product-admin/workspace.test.tsx`.

## Also checked
- In the browser with a fictional admin: create category and product, set stock, search a vehicle and confirm fit. No horizontal overflow or sub-44px controls at 375px.

## Not done
- Upload against real object storage was not exercised in the browser; attachment is covered by integration tests.
- The admin sees photo descriptions, not thumbnails. Removing a photo detaches it; the stored file is not deleted.
- No product deletion, category renaming or nesting (so no category cycles can be created here).
- `tax_class` is still free text.
- Public accessories pages are EV-041 and EV-042.
