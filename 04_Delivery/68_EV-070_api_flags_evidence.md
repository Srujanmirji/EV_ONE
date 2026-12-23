# EV-070: API workspace flags and hardening cleanups

Branch `feat/EV-070-api-flags`. This is part of EV-070; EV-070 is not complete and `TASKS.md` is unchanged.

## Deploy note (read before the next production-mode deploy)

A production API now answers 404 for every private workspace until the matching flag is `true` **on the API host**. Set the same names the web host uses.

## Flags

| Name (API and web) | API routes it gates |
|---|---|
| `ACCOUNT_ENABLED` | `me/consents*`, `me/export`, `me/delete-request` |
| `ARTICLE_EDITOR_ENABLED` | `admin/articles*` |
| `CART_ENABLED` | `cart*` |
| `CATALOGUE_EDITOR_ENABLED` | `admin/catalogue/drafts*` |
| `DEALERS_ENABLED` | `dealer/*`, `admin/dealers*` |
| `ENQUIRIES_ENABLED` | `listings/:id/enquiries`, `seller/enquiries*`, `me/enquiries`, `me/favourites*` |
| `LISTING_REVIEW_ENABLED` | `admin/listings*` |
| `LOCAL_SELL_ENABLED` | `seller/listings`, `listings`, `listings/:id*` (except enquiries) |
| `PRODUCT_ADMIN_ENABLED` | `admin/products*`, `admin/product-variants`, `admin/product-categories` |
| `VERIFICATION_ADMIN_ENABLED` | `admin/verifications*`, `admin/verification-listings/:slug`, `admin/inspection-partners*` |

- Unset: off when `NODE_ENV=production`, on in development and test. Set: only the exact value `true` turns it on.
- Off means 404 in the standard error envelope, before sign-in checks and rate limits.
- Not gated: public catalogue, listing, product, article, seller and dealer pages; `auth/*`; `health`; calculators; `media/*` (already switched by `MEDIA_MODE`).
- Every web gateway was compared with these routes; none reaches a second workspace's API except the sell page's `dealer/me` (both flags, already enforced by the gateway).
- `DEALERS_ENABLED` does not open listing creation: dealer staff need `LOCAL_SELL_ENABLED` too, as the web gateway already requires.

## Cleanups

- The daily enquiry 429 now sends `Retry-After`: seconds until the 10th newest enquiry leaves the 24-hour window. The web gateway already forwards the header.
- `apps/web/.env.example` lists `PRODUCT_ADMIN_ENABLED`; the stale "local only / outside development" comments are replaced.
- A used, revoked or expired dealer invite is refused (404) before the dealer row is locked. One visible change: a member who re-submits a spent code gets 404, not 409.
- Worker job `cleanup.v1`, hourly, when the worker has `DATABASE_URL`:
  - deletes `auth_rate_limits` rows idle for 48 hours (the longest window is 24 hours);
  - deletes `PENDING` media uploads older than 24 hours, stored object first, then the row. Up to 100 per run. Skipped when `MEDIA_MODE` is disabled. `READY` and `REJECTED` assets are never touched.
- Category cycles: no API path sets or changes `product_categories.parent_id` (categories cannot be reparented), and the database already refuses self-parenting. No code change.

No migration (`20261225110000` unused). No new dependency.

## Text for the integrator

`API_CONTRACT.md`: "Each private workspace's routes exist only while its feature flag is on; otherwise they answer 404 `NOT_FOUND`. The daily enquiry limit answers 429 with `Retry-After`."

`DATABASE.md`: "The worker removes `auth_rate_limits` rows idle for 48 hours and `PENDING` `media_assets` older than 24 hours."

## Verification

Local PostgreSQL (PostGIS migration stubbed for the run, then restored; CI runs real PostGIS) and Redis index 1.

| Command | Result |
|---|---|
| `pnpm format:check`, `lint`, `typecheck`, `build`, `contract:generate` | passed; no generated-file changes |
| `pnpm test:unit` | API 214, contracts 38, UI 13, SDK 2 passed. Web 157/158 on one full run (`catalogue-editor/workspace.test.tsx` "starts empty ..." timed out waiting for text), 158/158 on an earlier full run and on rerun |
| `pnpm test:integration` | database 52, API 844 passed |
| API `cleanup`, `enquiries`, `dealers` integration after the last test edits | 59 passed |
| API `test:e2e` (built server and worker, including the worker running its scheduled cleanup) | 18 passed |

Not run: Playwright (not the browser agent); media cleanup against a real S3 bucket.

## Remaining risks

- A production host that sets web flags but not API flags shows pages that fail with 404.
- A worker without `MEDIA_*` leaves abandoned uploads in place.
