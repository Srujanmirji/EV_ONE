# EV-022 / EV-028 / EV-040: real data in production (plan Stage 1, item 3)

Branch `feat/EV-028-real-records`. Migration `20261223053000_real_listings` (no timestamp was assigned; this one was chosen by the agent).

## What changed
- Listings created with `NODE_ENV=production` are `is_demo = false` with slug `ev-<id>`. Development and test keep `demo-<id>` and `is_demo = true`.
- Production listing saves reject a demo variant, model or brand (400), because public reads would hide the listing.
- Catalogue publication in production creates brand, model and variants with `is_demo = false`. Reusing a demo brand slug returns 409.
- The `listing_values` check no longer requires `is_demo`. The trigger still makes `is_demo` and `slug` immutable.
- Two UI messages no longer say publication is "demo data".
- Product admin already keyed on `NODE_ENV`; a new test now shows a production-created category and product on the public read. No app code creates dealer rows. Schema defaults stay `is_demo = true` for listings and dealers, so a writer that forgets stays hidden. Verification rows have no demo column. Seeds are unchanged. No existing row is updated.

## Results (local, 2026-12-23)
| Command | Result |
|---|---|
| `pnpm format:check`, `lint`, `typecheck`, `test:unit`, `build`, `contract:generate` | pass, no contract diff |
| `pnpm test:integration` | pass: db 52, api 548 (with the two workarounds below) |
| `pnpm db:migrate:verify` | **fail**: local PostGIS library does not load |
| New migration `down.sql` then `migration.sql` through `psql` | pass |

New tests: `apps/api/test/real-records.integration.test.ts`. Writes call the services with a production config, because sign-in does not run in production yet; reads use the production HTTP app.

### Local workarounds (not in the repository)
1. Homebrew PostGIS 3.7.0 fails to load into PostgreSQL 18.6 (`Symbol not found: _DatumGetHeapTupleHeader`). In `evone_realdata` only, the `enable_postgis` migration was marked applied without running.
2. The server time zone is Asia/Kolkata, and the existing badge-expiry test fails there with "Verification is expired or future-dated". The run used `?options=-c TimeZone=UTC`. This may be a real adapter time-zone issue for non-UTC database servers; host the database in UTC.

The existing badge test "not JSON" also fails on a reused database (fixed payload, unique column). The passing run used a freshly reset `evone_realdata`.

## Not done
- A production product placed under a demo category stays hidden; product admin does not reject it.
- `db:migrate:verify` and Playwright have not run; CI must run both.
- Slugs are `ev-<id>`, not descriptive: the slug is set before the vehicle is chosen and is immutable.
- Dealer creation and approval (EV-036) must set `is_demo = false` when built.
- The sell wizard still labels its private preview "Demo data".
- `down.sql` fails once real listings exist; repair forward.

## Merge note
The dealer membership branch (`20261224140000_dealer_membership`) replaces `evone_listing_guard`. It keeps the `is_demo` and `slug` immutability rule, and this migration does not touch that function, so the two apply in either order.

## Text for owner documents
- `TASKS.md` (EV-022, EV-028, EV-040): "Records created in production are real (`is_demo = false`); hosted acceptance pending. Evidence: 04_Delivery/59."
- `DATABASE.md`: "`listings.is_demo` may be false. It is set at creation from the environment and is immutable, as is `slug`."
- Decision register: "Demo status follows the environment that creates the record. Existing rows are never reclassified."
- `API_CONTRACT.md`: no change.
