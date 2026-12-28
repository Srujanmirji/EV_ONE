# EVONE — REST API Contract (v1 planning specification)

**Base:** `/api/v1` · JSON over HTTPS · OpenAPI 3.1 generated from shared validation contracts · responses use UTC ISO-8601 timestamps, IDs UUID, amounts integer paise. This document is the **endpoint design**, not a claim that endpoints are implemented.

## Shared conventions
- Public GET endpoints do not require authentication unless personalization requested.
- Auth: EVONE database-backed sessions; scopes and roles are checked against app-owned grants.
- Requests validated with Zod schemas; unknown fields rejected for sensitive mutations.
- Pagination `?limit=20&cursor=...` with max limit 50; stable sort by `(createdAt,id)` or relevance.
- Mutating payment/order endpoints require `Idempotency-Key` UUID; retry-safe.
- `X-Request-ID` returned for troubleshooting; API logs redact PII.
- `429` includes `Retry-After`; `401` unauthenticated, `403` forbidden, `404` not found/visibility safe, `409` version conflict, `422` domain validation.

#### Implemented local authentication boundary (EV-016, in progress)

`GET /auth/session` returns `{ data: { authenticated: true }, meta: { requestId } }` only for an active, verified EVONE session in the opt-in local mode. The response contains no profile or grants. Disabled, missing, invalid, expired and revoked sessions return 401 `UNAUTHENTICATED`. Responses use `Cache-Control: no-store`.

OpenAPI declares the EVONE HTTP-only cookie on protected routes. Public catalogue, health and savings endpoints remain accessible. The guard reads the server-side session and resolves its verified issuer and subject. App-owned identity mappings, roles and resource ownership are checked independently.

`LOCAL_EMAIL_AUTH_ENABLED=true` requires development mode and a loopback API bind; production refuses it.

**Production sign-in** is a separate mode, off unless `AUTH_ENABLED=true` with `NODE_ENV=production`, an HTTPS `AUTH_PUBLIC_ORIGIN`, secrets and TLS SMTP (`04_Delivery/58_EV-005_live_signin_evidence.md`). The browser signs in at `/login`. The auth operations (still under `/dev/email-auth`) require `x-evone-proxy-secret` and `x-evone-client-ip` from the web server and stay outside the public OpenAPI. Sessions last one hour without refresh. Rate limits: 10 code emails per IP and 5 per address per 15 minutes, 120 session reads per IP per minute. Where sections below say a route is local only or that production refuses auth, this mode now also serves it; web pages still need their own feature flag. Hosted acceptance is open.

Cookie mutations on protected routes require the configured browser origin. The first verified sign-in creates an ACTIVE app account with a GLOBAL `USER` grant; existing accounts are never changed.

## Response envelopes
```json
{
  "data": {"id": "uuid", "status": "PUBLISHED"},
  "meta": {"requestId": "uuid"}
}
```
```json
{
  "data": [{"id": "uuid", "title": "sample"}],
  "page": {"nextCursor": null, "hasMore": false},
  "meta": {"requestId": "uuid"}
}
```
```json
{
  "error": {"code": "VALIDATION_ERROR", "message": "Check the highlighted fields", "fields": {"pricePaise": "Must be positive"}},
  "meta": {"requestId": "uuid"}
}
```

## Identity and account
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/me` | user | role/profile/permissions |
| PATCH | `/me/profile` | user | change display data |
| GET | `/me/consents` | user | consent history |
| POST | `/me/consents` | user/guest | purpose-specific consent grant (not implemented) |
| POST | `/me/consents/{id}/withdraw` | user | withdraw future use where possible |
| GET/POST/DELETE | `/me/delete-request` | user | view, create or cancel a deletion request |
| GET | `/me/export` | user | JSON export of own data |

**Implemented (EV-065):** `GET /me/consents`, `POST /me/consents/{id}/withdraw`, `GET /me/export` and `GET|POST|DELETE /me/delete-request`; see the EV-065 section below. `/me` is not implemented. `GET|PATCH /me/profile` (2026-12-28, behind `ACCOUNT_ENABLED`) reads and changes the display name only; an empty name removes it.

## Catalogue and comparison
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/brands` | public | brands/vehicle type filters |
| GET | `/models?brandId=&vehicleType=` | public | published models |
| GET | `/brands/{brandSlug}/models/{modelSlug}` | public | model with variants (model slugs are unique per brand; replaces the ambiguous `/models/{slug}`) |
| GET | `/variants/{id}` | public | canonical spec + data provenance |
| GET | `/compare?variantIds=id1,id2` | public | compare 2–3 variants (implemented EV-026: distinct ids, requested order, 404 if any is unpublished) |
| GET | `/model-prices?variantId=&regionCode=` | public | latest sourced price/date |
| POST/PATCH | `/admin/catalogue/models` | editor/admin | publish/maintain model |

**Implemented (EV-023, EV-026):** `GET /brands`, `GET /models`, `GET /brands/{brandSlug}/models/{modelSlug}`, `GET /variants/{id}` and `GET /compare`. `/model-prices` waits for the prices table.
- **Published only.** Brand, model and variant must all be `PUBLISHED`. Anything else returns 404, the same as missing. `is_demo` rows are excluded when `NODE_ENV=production` and flagged `isDemo` elsewhere.
- **`/brands`** lists only published brands that have at least one published model. It is not paginated: brands are a small, bounded set.
- **`/models`** is ordered by `(name, id)`, not `(createdAt, id)`. Postgres timestamps keep microseconds that a JavaScript `Date` drops, so a timestamp cursor can skip or repeat rows; text and UUID compare exactly. `nextCursor` is opaque.
- **Specs:** `null` means unknown. `claimedRange` is always `{ km, standard }` or `null`. `sources` lists only reviewed sources and never exposes reviewer identity.
- **Errors:** invalid query or path values, unknown parameters and tampered cursors return 400 `VALIDATION_ERROR` with per-field `fields`.

## Used EV marketplace
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/listings?type=&brand=&minPrice=&maxPrice=&city=&cursor=` | public | filtered public listings |
| GET | `/listings/{idOrSlug}` | public/owner | published detail; draft owner-only |
| POST | `/listings` | user/dealer | create draft listing |
| PATCH | `/listings/{id}` | listing creator only (dealer colleagues cannot edit content) | edit draft / version check |
| POST | `/listings/{id}/submit` | owner | submit for moderation |
| POST | `/listings/{id}/archive` | owner | remove from public results |
| POST | `/listings/{id}/mark-sold` | owner | mark sold (self-reported) |
| POST | `/media/presign` | authenticated | upload limited file with safe key |
| POST | `/listings/{id}/media` | owner | attach scanned media |
| POST | `/listings/{id}/enquiries` | user | private enquiry with consent |
| GET | `/me/enquiries` | buyer | own enquiries |
| GET | `/seller/enquiries` | seller/dealer | leads received |
| GET/POST/DELETE | `/me/favourites` | user | saved listings |
| GET | `/dealers/{id}` | public | approved dealer profile |

### Example create listing
```json
{
  "variantId": "uuid",
  "year": 2023,
  "odometerKm": 18000,
  "city": "Dharwad",
  "askingPricePaise": 145000000,
  "conditionNotes": "Service record available",
  "ownershipCount": 1
}
```
Server returns `DRAFT`, not `PUBLISHED`. Submit and moderation are separate actions.

## Admin and dealer operations
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/admin/listings?status=PENDING_REVIEW` | moderator | review queue |
| POST | `/admin/listings/{id}/approve` | moderator | publish + audit |
| POST | `/admin/listings/{id}/reject` | moderator | reason required |
| POST | `/admin/verifications/{id}/approve` | authorized verifier | approve evidence |
| GET | `/dealer/{dealerId}/inventory` | dealer member | scoped dealer inventory |
| GET | `/dealer/{dealerId}/enquiries` | dealer member | scoped lead inbox |
| GET | `/admin/audit-events` | admin | audit log, `AUDIT_ADMIN_ENABLED` (see below) |

## Accessories / checkout
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/products?category=&variantId=&cursor=` | public | active products |
| GET | `/products/{slug}` | public | product/compatibility |
| GET | `/cart` | user | current cart (no guest carts) |
| PUT | `/cart/items/{productId}` | user | set quantity |
| DELETE | `/cart/items/{productId}` | user | remove item |
| POST | `/checkout/quote` | user | stored server quote (address, lines, totals) |
| POST | `/checkout/orders/{id}/pay` | order owner | reserve stock and open the provider order |
| POST | `/payments/webhook` | `X-Razorpay-Signature` | deduplicated by body digest and `x-razorpay-event-id` |
| GET | `/orders`, `/orders/{id}` | order owner | own orders |
| POST | `/orders/{id}/cancel` | order owner | cancel |
| GET | `/admin/orders` | ADMIN | queue; no delivery address |
| GET | `/admin/orders/{id}` | ADMIN | one order with its delivery address; audited with the order id |
| POST | `/admin/orders/{id}/reconcile`, `/cancel`, `/refunds` | ADMIN | audited; `/cancel` also cancels a paid order whose refunds made outside EVONE cover the total, after asking the provider |
| POST | `/admin/refunds/{id}/decision` | a different ADMIN | approve or reject |

The `/checkout` and `/orders` routes above (not the cart) are off unless `CHECKOUT_ENABLED=true`. `/payments/webhook` is not gated by the flag: it answers whenever payments are configured, so turning checkout off does not lose payments in flight. Starting payment answers 409 after three orders in 24 hours that held stock and were never paid. Amounts are integer paise as strings.

## Calculators
| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/calculators/ev-savings` | public | deterministic estimate (pure service) |
| POST | `/calculators/emi` | public | `{principalPaise, annualRatePercent, months}`; off unless `FINANCE_LEADS_ENABLED=true` |

### Savings request / response
```json
{
  "monthlyKm": 1000,
  "fuelPriceInrPerLitre": 100,
  "iceKmPerLitre": 15,
  "evKwhPerKm": 0.15,
  "electricityInrPerKwh": 8,
  "purchasePriceDeltaPaise": 20000000
}
```
```json
{
  "data": {
    "iceMonthlyCostPaise": 666667,
    "evMonthlyCostPaise": 120000,
    "iceAnnualCostPaise": 8000000,
    "evAnnualCostPaise": 1440000,
    "monthlyEnergySavingsPaise": 546667,
    "annualEnergySavingsPaise": 6560000,
    "estimatedPaybackMonths": 37,
    "exclusions": ["maintenance", "depreciation", "charging losses", "finance"]
  }
}
```
**Implemented EV-048:** `POST /calculators/ev-savings` is public and stateless. It returns 200 in the normal `{ data, meta }` envelope, or 400 `VALIDATION_ERROR` with field errors. No auth, persistence, vehicle data or provider prices are needed. Request JSON is strict; numeric strings and unknown fields are rejected.

Validation: `monthlyKm` 0–20,000; fuel ₹/L 1–500; ICE km/L 1–100; EV kWh/km 0.01–1; electricity ₹/kWh 0–100. Each supports at most six decimal places. Optional `purchasePriceDeltaPaise` is an integer from −1,000,000,000 to 1,000,000,000 (EV price minus ICE price). Bounds are estimate-input safeguards, not observed market prices. The electricity input is the user's blended tariff; tariff mixing/charging-loss inputs are not accepted by this endpoint.

Arithmetic uses exact integer fractions from validated decimal inputs. Each money result is independently rounded once to nearest integer paise, with half-paise rounded away from zero. Annual costs/savings multiply exact monthly values by 12 before rounding, never rounded monthly displays. Consequently, separately rounded cost differences may differ from rounded exact savings by a paise.

Simple payback uses unrounded positive monthly energy savings and ceiling to whole months. Zero premium returns 0 (no extra purchase cost to recover, not a promise of savings); negative or absent premium, nonpositive savings for a positive premium, or an unrepresentable month count returns `null`. Negative premiums mean the EV is cheaper up front. A payback above `Number.MAX_SAFE_INTEGER` months is unrepresentable, not capped. Maintenance, depreciation, charging losses and finance remain excluded. All examples are illustrative; no saving is guaranteed.


## Charging
Off unless `CHARGING_ENABLED=true`. Production has no data source and answers 503.

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/charging/stations?city=&connector=&minKw=` | public, uncached | list |
| GET | `/charging/stations/{id}` | public, uncached | details and freshness |
| POST | `/charging/stations/{id}/reports` | signed in | report bad station information |
| GET | `/admin/charger-reports` | admin or moderator | triage queue |
| POST | `/admin/charger-reports/{id}/status` | admin or moderator | resolve or dismiss |

Availability is `UNKNOWN` unless the source reported it with a time in the last 15 minutes. Never silently translate null `availableCount` to 0 or status `AVAILABLE`.

## Articles, finance, communications
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/articles?category=&cursor=` | public | published article list |
| GET | `/articles/{slug}` | public | published article detail |
| POST | `/admin/articles` | editor | create draft |
| POST | `/admin/articles/{id}/review` | different admin | approve (publish) or reject |
| GET | `/finance/partners?purpose=` | public, limited per address (as is `/calculators/emi`) | approved partners |
| POST | `/finance/leads/loan`, `/finance/leads/insurance` | signed in, not guest | consented lead |
| GET | `/me/finance-leads` | user | own requests |
| POST | `/me/finance-leads/consents/{id}/withdraw` | user | withdraw one consent |
| GET | `/admin/finance-leads` | ADMIN | contact details only for the assigned admin |
| POST | `/admin/finance-leads/{id}/assign` | ADMIN | `{assigneeEmail \| null}` |
| GET | `/notifications` | user | status updates |

## Example lead data contract
```json
{
  "kind": "LOAN",
  "vehicleVariantId": "uuid",
  "contact": {"name": "Example User", "phoneE164": "+919999999999"},
  "consent": {"purpose": "Share my enquiry with Partner A for contact about EV financing", "partnerId": "partner-uuid", "privacyVersion": "v1"}
}
```
Legal review must approve fields/text. Do not collect PAN, Aadhaar or bank records in an MVP referral form.

## Security and acceptance notes
- Public browse endpoints return only published, visible resources; unpublished id access responds 404 for non-owner.
- A user cannot enumerate another user's leads, orders or listing drafts.
- Rate limit listing creation, enquiries, reviews, finance leads and auth callbacks.
- Admin activity is traceable; webhook routes never trust session/browser state.
- Partner integrations store encrypted credentials and verify response signatures/ACKs.

## OpenAPI generation
`packages/contracts` contains Zod schemas and shared enums. API code validates the same schemas; CI generates `openapi.json` and typed `packages/sdk` client. Breaking changes require API versioning and contract tests.

**Implemented (EV-018).** Health endpoints since EV-018; catalogue reads since EV-023 (see above).

To add or change an endpoint:
1. Define or extend strict Zod schemas in `packages/contracts/src` (`z.strictObject`, so undocumented fields fail). Register every exposed schema with `component(id, schema)` or `dataEnvelope(id, data)`.
2. Add the route to `routes` in `packages/contracts/src/routes.ts`, with every status code it returns.
3. Implement it in `apps/api`, typing responses with the contract types.
4. Run `pnpm build && pnpm contract:generate` and commit the regenerated `packages/contracts/openapi.json` and `packages/sdk/src/schema.ts`.

CI enforces all of this:
- `pnpm contract:check` fails if the generated files are stale.
- `apps/api/test/contract.integration.test.ts` (against PostgreSQL) fails if the API serves a route the registry lacks, lacks a route the registry lists, has no request for a documented status, or returns a body that does not parse with its schema.
- The API end-to-end tests call the built server through `@evone/sdk`.

Clients use `createEvoneClient({ origin })` from `@evone/sdk`. Types are compile-time only; responses are not re-validated at runtime.


## Implemented local authorization probe (EV-017, in progress)

`GET /auth/access/{scope}/{scopeId}` requires a verified EVONE session followed by app-owned authorization. `scope` is `account` or `dealer`; `scopeId` is a UUID, normalized to canonical lowercase for comparisons. Successful responses contain only `{ data: { authorized: true }, meta: { requestId } }`, without identity/grants/audit data.

| Condition | Result |
|---|---|
| Missing/invalid session or disabled auth | 401 UNAUTHENTICATED |
| Invalid scope/UUID | 400 VALIDATION_ERROR after authentication, no decision audit |
| Unknown/suspended user, absent/revoked/expired grant, cross-account/dealer scope | 403 FORBIDDEN, generic “Access denied”, committed denial audit |
| Exact authorized scope | 200, committed allow audit |
| DB/audit failure | Generic 500; no allow response |

All outcomes inherit no-store from the authentication guard. The session authenticates the actor. Server-side grants determine access. USER/ADMIN global grants authorize the actor's own account scope only; dealer roles require their exact database scope. These are scope-read probes, not permission to mutate arbitrary business resources. Future domain policies must resolve ownership from their own stored resources and audit actual mutations atomically.

Production sign-in is supported but off by default. Sign-in creates the account and `USER` grant only; there is no role-management endpoint (the operator runs `role:grant`). Live acceptance remains pending; native PostgreSQL integration passed in PR #14 CI.

## Implemented private media (EV-020, local only, in progress)

All routes are below `/api/v1` and return no-store responses. Media defaults disabled. Private media requires an EVONE session and storage: `r2-local` (development API, loopback fixture) or `r2` (HTTPS S3-compatible bucket, any environment). Mutations require the configured browser origin. An app-owned ACTIVE user with an active, unexpired GLOBAL USER or ADMIN grant can operate only its own media. ADMIN has no cross-owner bypass; dealer grants alone do not authorize personal media. Input never accepts filenames, object keys, owner IDs or remote URLs.

| Route | Request | 200 data |
|---|---|---|
| POST `/media/presign` | `{ contentType, sizeBytes }`, JPEG/PNG/WebP, 1–5242880 bytes | `{ id, uploadUrl, expiresAt, headers: { "Content-Type" } }` |
| POST `/media/{id}/complete` | `{}` after uploading bytes | `{ id, status: "READY" }` |
| GET `/media/{id}/read-url` | No body | `{ readUrl, expiresInSeconds: 60 }` |

Upload the exact declared bytes with the supplied Content-Type before the five-minute expiry. Content-Length and Content-Type are SigV4 signed; a browser supplies Content-Length itself. Real R2 enforcement and browser CORS await a bucket. URLs are bearer capabilities: do not log/cache/share them. Original objects are quarantine-only and never served through the read route. Completion checks actual length/type, image magic, bounded decoding (16 million pixels), non-animation, re-encodes to WebP at most 1200×1200 and strips metadata. This is not a malware-scanner claim. Reads sign only the committed sanitized object; retries of READY completion do not process a replacement original.

Responses: 400 validation/invalid image/expired or unready asset; 401 authentication; 403 unknown/suspended actor or missing grant; 404 missing/cross-owner resource (same result); 503 disabled mode, storage or DB/audit failure. DB/audit failures release no capability URL. Validation failures before policy evaluation produce no decision audit. Existing signed read URLs remain usable for up to 60 seconds after revocation; upload URLs may recreate private quarantine objects until expiry. Bucket lifecycle cleanup and public-access controls require live acceptance.

## Implemented catalogue editor (EV-022, local only, in progress)

All routes require a verified EVONE session and an ACTIVE app-owned account with an active/unexpired GLOBAL EDITOR or ADMIN grant. The session alone grants no permissions. GET list is paginated by UUID (`cursor`, 20 entries); editors see only their drafts, admins can read all. Unknown/cross-editor drafts share 404. Private responses inherit no-store.

| Method | Route | Body / purpose |
|---|---|---|
| GET | `/admin/catalogue/drafts?cursor=` | Role, summaries and next cursor |
| POST | `/admin/catalogue/drafts` | `{ document }`, or `{ change: "CORRECTION", modelId, note }`, or `{ change: "ARCHIVE_VARIANT", modelId, variantSlug, note }`; creates private revision 1 |
| GET | `/admin/catalogue/drafts/{id}` | Owned/admin-readable document, status, revision, last actor/time |
| PATCH | `/admin/catalogue/drafts/{id}` | `{ version, document }`; owner-only DRAFT/REJECTED save |
| POST | `/admin/catalogue/drafts/{id}/submit` | `{ version }`; owner-only saved DRAFT, citation coverage required |
| POST | `/admin/catalogue/drafts/{id}/review` | `{ version, decision, reviewedSources, reason? }`; a different ADMIN approves or requests changes |

Documents contain a brand/model and 1–5 distinct-slug variants with nullable specs and up to six citations each. Every stated spec requires a citation before submission/approval. Citations use credential-free HTTPS URLs, cited wording, source kind and optional effective date. The server supplies reviewer/time on approval; callers cannot set them. Availability/date remain UNKNOWN/null because model-level provenance is outside this local slice. Approval requires `reviewedSources: true`; rejection needs a reason of 10–500 characters. The UI blocks implicit approval when Enter is pressed in the rejection field.

Success uses 200. Errors: 400 malformed input/coverage/attestation; 401 missing/invalid auth; 403 missing catalogue role, non-owner mutation or self-review; 404 inaccessible/missing draft; 409 stale revision/state or publication slug conflict; 503 DB/audit failure. Saves/submissions/reviews increment the revision, and published snapshots cannot be edited. Concurrent approvals of different drafts with conflicting slugs yield one publication and an audited conflict. Actual publication and audit commit together; failure exposes no partial catalogue entry.

Corrections and archive requests use the same routes. A draft view adds `kind`, `baseDocument` (the published record a correction started from, else null) and `changeNote`; list items add `kind`. An ADMIN may propose a change to any published model; an EDITOR only to a model they published, otherwise 404 (also for unknown models). `note` is 10 to 500 characters and internal. A correction may change the model name, vehicle type, variant names, specifications and citations. An archive request cannot be edited, and a rejected one is final.

Extra 409 cases: the variant is not published; the published record cannot be expressed as a draft; a correction changes the brand, a slug or the list of variants, changes nothing, or started from a record that has since changed; an archive request's variant, or its model's name or type, has changed since the request was made; the vehicle type changes while a used listing on the model states a preferred type; a variant to archive still has published or pending used listings. Approval repeats the submit checks. `reviewedSources: true` is also required to approve an archive request, where it means the reviewer checked the request.

The web gateway forwards only the EVONE session cookie and JSON to the configured API, bounds request bytes and rejects conflicting origins; it is 404 unless sign-in and the feature flag are on. Publication with `NODE_ENV=production` creates real (`is_demo = false`) brand, model and variants; reusing a demo brand slug returns 409. Elsewhere publication is demo-flagged and production reads exclude it.

## Listing schema foundation (EV-027, local only, in progress)

Listing/media/review/history tables and SQL guards are implemented for individual-owned demo records. Public browse/detail (EV-029), the moderation queue (EV-032) and enquiry routes (EV-034) have since been implemented; see those sections, and EV-028 below for the owner draft writer. Trusted API writers derive the app actor from verified auth, set actor/request context transaction-locally and check expected revisions under a parent lock before a mutation/attachment batch. PostgreSQL context settings are not an authentication mechanism for arbitrary SQL clients. Database stale-version SQLSTATE 40001 maps to Prisma P2034 and becomes a safe 409 conflict response in the API.

READY media means the existing image-validation/re-encoding stage, not malware/inspection/licensing certification. Listing approval is a separate review decision and must not generate verification/battery badges. Future published reads must check seller activity and demo visibility as well as status. Dealer membership and public media policies remain their named later tasks. See `DATABASE.md` and EV-027 evidence for exact constraints and remaining acceptance.

## Implemented seller listing writer (EV-028, local only, in progress)

All routes are below `/api/v1`, require a verified EVONE session and an ACTIVE app-owned account with an active, unexpired GLOBAL `USER` or `ADMIN` grant. ADMIN has no cross-owner bypass (`404` on another seller's draft), and dealer-only grants (`DEALER_STAFF` / `DEALER_OWNER`) are refused (`403`). Every response inherits `Cache-Control: no-store`.

| Method | Route | Body / query | 200 data |
|---|---|---|---|
| GET | `/seller/listings?cursor=` | optional UUID `cursor` | `{ items, nextCursor }` (20 per page, own drafts only) |
| POST | `/listings` | `{}` or `{ dealerId }` | `SellerListing` (`DRAFT`, revision 1; slug `ev-{id}` and real in production, `demo-{id}` and demo elsewhere) |
| GET | `/listings/{id}` | — | `SellerListing` (owner only; `reviewReason` and `reviewDecision` `REJECT` or `TAKE_DOWN` while the latest decision still applies: a rejected listing and its draft, a taken-down listing and its draft) |
| PATCH | `/listings/{id}` | `{ version, fields }` | `SellerListing` (`DRAFT`/`REJECTED` → `DRAFT`, increments revision) |
| POST | `/listings/{id}/submit` | `{ version, sellerDeclaration: true }` | `SellerListing` (complete `DRAFT` + ≥1 photo → `PENDING_REVIEW`) |
| POST | `/listings/{id}/media` | `{ version, mediaAssetId, alt }` | `SellerListing` (attaches `READY` same-owner asset at lowest free slot 0–11) |
| PATCH | `/listings/{id}/media/{photoId}` | `{ version, alt }` | `SellerListing` (updates alt text and increments revision) |
| DELETE | `/listings/{id}/media/{photoId}` | `{ version }` | `SellerListing` (detaches photo and increments revision) |

`ListingFields` stores `preferredVehicleType`, `variantId`, `year`, `odometerKm`, `city`, `askingPricePaise` (positive bigint string), `ownershipCount` and `conditionNotes`. If `variantId` is set, the variant, model and brand must be `PUBLISHED` and match `preferredVehicleType` when both are present. Every allow/deny decision records `LISTING_ACCESS` or `LISTING_SUBMIT` in `audit_events` (including a fresh denial audit if a database trigger or serialization check aborts the transaction).

The `/sell/api/[[...path]]` web gateway (`LOCAL_SELL_ENABLED=true` with development or production sign-in) forwards only allowlisted seller, media and catalogue paths (and `GET dealer/me` when dealers are enabled) with the EVONE session cookie and JSON to the API; otherwise it returns `404` with `no-store`. In production, saving a demo variant, model or brand returns 400. See `04_Delivery/34_EV-028_sell_wizard_evidence.md`.

## Implemented public listing search and detail (EV-029, local only, in progress)

Public marketplace read endpoints are implemented under the owner-approved `EV-029` local-only prerequisite exception while `EV-027` awaits live auth acceptance:

| Operation | Method & Path | Purpose |
|---|---|---|
| `listPublicListings` | `GET /api/v1/listings` | Cursor-paginated search and filter over `PUBLISHED` listings (`PublicListingListResponse`). |
| `getPublicListing` | `GET /api/v1/used-evs/{slug}` | Single `PUBLISHED` listing detail by slug with ordered photo metadata and reviewed canonical spec provenance (`PublicListingDetailResponse`). |

**Deliberate deviations and invariants:**
- **Detail path `/api/v1/used-evs/{slug}` instead of `/api/v1/listings/{idOrSlug}`:** `GET /api/v1/listings/{id}` is already registered as the authenticated seller draft read route (`getOwnListing`). Serving public detail at `/api/v1/used-evs/{slug}` matches the canonical web URL `/used-evs/[slug]` (`SYSTEM_DESIGN.md`) and keeps public unauthenticated reads strictly separated from private seller draft routes.
- **Keyset pagination without timestamp truncation:** `GET /api/v1/listings` sorts by `PRICE_ASC` (default), `PRICE_DESC`, `YEAR_DESC`, or `ODOMETER_ASC` with UUID `id` as the deterministic tie-breaker. Using integer/bigint and UUID keysets avoids PostgreSQL `timestamptz(6)` to JavaScript millisecond truncation.
- **Query filters:** `vehicleType` (`CAR` | `SCOOTER`), `brandSlug`, `modelSlug`, `city` (case-insensitive exact match), `minPricePaise`, `maxPricePaise`, `minYear`, `maxYear`, `maxOdometerKm`, `sort`, `cursor`, and `limit` (1–50, default 20). Inverted ranges (`minPricePaise > maxPricePaise` or `minYear > maxYear`) and cursors reused across a different `sort` return `400 VALIDATION_ERROR`.
- **Visibility & privacy guards:** Only rows with `status = 'PUBLISHED'`, `published_at IS NOT NULL`, an `ACTIVE` seller holding an active unexpired global `USER` or `ADMIN` grant, and a `PUBLISHED` canonical variant/model/brand hierarchy are returned. In `NODE_ENV=production`, `isDemo: true` rows are excluded (`GET /listings` returns `[]` and `GET /used-evs/{slug}` returns `404`). Responses never expose `sellerUserId`, `mediaAssetId`, `objectKey`, signed URLs, unreviewed spec sources, or `reviewerId`. See `04_Delivery/35_EV-029_listing_search_api_evidence.md`.

### EV-031 local listing photo preview

`GET /api/v1/used-evs/{slug}` may include a relative `media[].previewPath` for a demo listing with a committed sanitized attachment. It is emitted only when `LOCAL_LISTING_PREVIEWS=true` on a loopback development/test API using `MEDIA_MODE=r2-local` and a loopback storage fixture. The default configuration omits the field. In `MEDIA_MODE=r2` it is also emitted, in any environment, for every publicly visible listing photo.

`GET /api/v1/used-evs/{slug}/photos/{photoId}` serves bounded `image/webp` bytes with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`. The photo ID is the listing attachment ID. The API rechecks listing, seller and catalogue visibility after reading the sanitized object. Disabled, unpublished, archived and mismatched resources return 404. Invalid path parameters return 400 and storage failures return 503. Errors use the standard JSON envelope. The preview endpoint exposes no raw uploads, storage keys or signed URLs.

### EV-016 local EVONE workspace session

The seller listing, catalogue editor, media and identity routes use the same verified EVONE session cookie. The Next.js gateways forward only the EVONE cookie. Mutations require the configured browser origin at both the gateway and API.

A valid session resolves to the existing identity issuer and subject pair. Account status, scopes, roles and resource ownership are evaluated in the existing domain services and audit transactions. The first verified sign-in creates the account and its `USER` grant; it restores no removed grant.

### EV-032 local listing moderation

The three planned `/admin/listings` routes, plus `GET /admin/listings/{id}`, are implemented. They require a verified EVONE session and an ACTIVE account with an active, unexpired GLOBAL `MODERATOR` or `ADMIN` grant. Decisions carry the reviewed `version` (stale or already decided: 409) and rejection requires a reason of 10–500 characters. A reviewer's own listings and never-reviewed drafts return 404. `POST /admin/listings/{id}/take-down` takes `{ version, reason }` (reason as for rejection) and removes a published listing. The queue is ordered oldest submission first; a cursor whose listing has left the queue returns the first page. See `04_Delivery/46_EV-032_admin_review_queue_evidence.md`.

## EV-033 listing badges

`GET /used-evs/{slug}` returns `badges`: `{ type, issuer, method, inspectedOn, expiresAt }[]`. An entry appears only while a `listing_verifications` record is `APPROVED`, its `expires_at` is in the future and it was issued for the listing's current variant and year. Evidence references and approver identity are never returned. Only `BATTERY_INSPECTED` exists. These records are written through the badge evidence routes below.

### Badge evidence administration (EV-033, EV-038)

Session auth, `MODERATOR` or `ADMIN`: `GET|POST /admin/verifications`, `POST /admin/verifications/{id}/approve|revoke`, `GET /admin/verification-listings/{slug}`, `GET /admin/inspection-partners`. `ADMIN` only: `POST /admin/inspection-partners`, `POST /admin/inspection-partners/{id}/status`. Submission takes the partner's signed report; vehicle, dates and issuer come from it. 409 when a rule refuses the change. See `04_Delivery/65_EV-033_badge_admin_evidence.md`.

## EV-034 enquiries

- `POST /listings/{id}/enquiries` with `{ message, consent: true }`; consent (version `v2`) covers sharing the message and the verified account email. Sending `phone` is a 400. Requires a session and an active GLOBAL USER or ADMIN grant. Returns `{ id, listingId, status, createdAt }`. 403 when the account has no verified email; 404 unless the listing is publicly visible; 409 on your own listing or when you already have an open enquiry on it; 429 after 10 enquiries in 24 hours, with `Retry-After`.
- `GET /me/enquiries` returns the buyer's newest 50 enquiries in the same shape. Contact details are never returned.
- Finance submission and staff routes are off unless `FINANCE_LEADS_ENABLED=true`; dispatch is automatic. Listing and withdrawing your own requests follow `ACCOUNT_ENABLED`.
- Seller email notices are sent by the worker, not by an API route (`04_Delivery/62_EV-034_email_notices_evidence.md`).

## Listing reports, take-down, audit log and later additions

| Operation | Method & path | Input |
|---|---|---|
| `takeDownListing` | `POST /admin/listings/{id}/take-down` | `{ version, reason }` (reason 10-500, as reject); closes the listing's open enquiries; returns the moderation view; errors as reject |
| `reportListing` | `POST /listings/{id}/reports` | signed in; `{ category, note? }`; category `SCAM_OR_FRAUD`, `WRONG_DETAILS`, `NOT_AVAILABLE`, `COPIED_PHOTOS` or `OTHER` (`OTHER` needs a note); note 10-500; 409 while you have an open report |
| `listAdminListingReports` | `GET /admin/listing-reports?status=&cursor=` | admin or moderator; `status` `OPEN` (default), `RESOLVED` or `DISMISSED`; listing id, slug and title, category, note and times, never the reporter |
| `decideAdminListingReport` | `POST /admin/listing-reports/{id}/status` | `{ status }`: `RESOLVED` or `DISMISSED`; 409 once closed |
| `listAuditEvents` | `GET /admin/audit-events?action=&outcome=&actorId=&resourceId=&from=&to=&cursor=&limit=` | admin; `from`/`to` are ISO 8601 UTC, `limit` at most 50; rows are `id`, `createdAt`, `action`, `outcome`, `actorId`, `resourceId`, `requestId` |
| `resolveOrderReviewFlag` | `POST /admin/orders/{id}/review-flags/{flagId}/resolve` | admin; `{ note }` 1-500; returns the admin order |

Changes to existing operations:

- `GET /admin/listings` takes `status` `PENDING_REVIEW` (default) or `PUBLISHED`; items may carry `status`. The detail view may carry `declaration` (`{ version, declaredAt }` or `null`) and up to five `possibleDuplicates`; `reviews[].decision` may be `TAKE_DOWN`.
- `GET /listings` takes `sellerType` (`INDIVIDUAL_OWNER` or `DEALER`); another value is 400.
- `GET /me/enquiries` rows may carry `message` and `listingSlug` (`null` while the listing is not public).
- `GET /me/export` may carry `listingReports`.
- `GET /admin/catalogue/drafts` and `GET /admin/articles` take `status`.
- `GET /dealer/{dealerId}/inventory` takes `status`. `GET /admin/dealers` and `GET /dealer/{dealerId}/enquiries` take `cursor` and `limit` (at most 50); `data` stays an array and `meta.nextCursor` carries the next cursor.
- `POST /admin/articles/{id}/submit` takes an optional `correctionNote` (1-500), echoed on the editor view; the public article may carry `correctionNote` (or `null`). `discard-correction` does not take it.
- `GET /articles` takes `q` (2-80 characters).
- Admin product photos may carry `previewUrl` (or `null`).
- A person's own finance consents may carry `consentText` (or `null`); staff views never do.
- Admin orders may carry `payments` and `reviewFlags`; customer orders may carry `paymentUnderReview`.
- `POST /admin/orders/{id}/refunds` requires an `Idempotency-Key` UUID header, scoped to the admin: the same key and body returns the same refund and never creates a second one, the same key with another body is 409, and a missing or malformed key is 400. The optional `paymentId` defaults to the order's own payment (404 if it is not on the order); only that payment can cancel the order.

`GET /admin/audit-events` is served while `AUDIT_ADMIN_ENABLED` allows it (unset means off in production, on elsewhere). It is `ADMIN` only and ordered by `createdAt` then id, newest first, 20 rows by default. `from` is inclusive and `to` exclusive. `actorId` is the internal user id stored on the audit row, not the `accountId` shown in the order and deletion queues, so those values do not work in this filter.

## Feature flags, limits and session cookie

- Each private workspace's routes exist only while its feature flag is on; otherwise they answer 404 `NOT_FOUND`. Flags: `ACCOUNT_`, `ARTICLE_EDITOR_`, `AUDIT_ADMIN_`, `CART_`, `CATALOGUE_EDITOR_`, `DEALERS_`, `DELETION_ADMIN_`, `ENQUIRIES_`, `LISTING_REVIEW_`, `LOCAL_SELL_`, `PRODUCT_ADMIN_` and `VERIFICATION_ADMIN_ENABLED`. Unset means off with `NODE_ENV=production`. `CHARGING_`, `CHECKOUT_` and `FINANCE_LEADS_ENABLED` are off in every environment unless set to `true`.
- The daily enquiry limit answers 429 with `Retry-After`.
- `GET /me/export` (5 per hour per user) and `POST`/`DELETE /me/delete-request` (10 per hour per user, shared) can answer 429 with `Retry-After`.
- `GET /admin/deletion-requests` and `POST /admin/deletion-requests/{id}/status` (60 per minute per user, shared) can answer 429 with `Retry-After`.
- The web sign-in relay `/auth/email/{operation}` refuses bodies over 4 KiB with 413.
- The session cookie is `__Secure-evone.session_token`. There is no role-management endpoint; the operator runs `role:grant` and `role:revoke`, and both are audited.

## Write rate limits

Every signed-in write, and every signed-in read that writes an audit row, returns 429 `RATE_LIMITED` with `Retry-After` (seconds) past its limit. `openapi.json` lists the 429 on each limited operation. Health checks and the payment webhook are not limited.

| Routes | Per user | Per address |
|---|---|---|
| Other signed-in writes and audited reads (one shared budget): listing save, status and photos, seller and dealer inbox and inventory, dealer team, consent withdrawal, media read URL, access check | 120 a minute | 2400 a minute |
| Other staff routes, reads included (one shared budget): listing review, dealer decisions, verification and inspection partners, products, catalogue drafts, articles, audit log | 60 a minute | 1200 a minute |
| Dealer application and invite acceptance (one shared budget) | 10 an hour | 200 an hour |
| Public charging station list and detail (no session) | none | 1200 a minute |

Enquiry create, listing create and submit, media presign and complete, favourites, cart writes, checkout and order writes, charger and listing reports, finance requests, account export and deletion, discard-correction (30 per user per hour, 600 per address) and some staff queues keep their own limits (`apps/api/src/common/rate-limit.ts`). Address limits apply only when `API_TRUSTED_PROXY_HOPS` is set. Limits fail open when Redis is down (`04_Delivery/61_EV-034_rate_limits_evidence.md`).

## EV-035 saved listings and seller inbox

All routes need a session and an active role. Web pages and gateways are gated by `ENQUIRIES_ENABLED`.

| Method | Path | Behaviour |
|---|---|---|
| GET | `/seller/enquiries` | 50 newest enquiries addressed to the caller, excluding `SPAM`/`BLOCKED`. Returns `email` (consent `v2`) or `phone` (`v1`); both are null once `CLOSED`, or for a dealer listing when the caller is no longer an active member or the dealer is not `APPROVED`. |
| POST | `/seller/enquiries/{id}/status` | `{ action }`: `ACKNOWLEDGE`, `CLOSE`, `SPAM`, `BLOCK`. 404 if not the caller's; 409 if not allowed from the current status. `BLOCK` covers all of that buyer's enquiries to this seller. |
| GET | `/me/favourites` | 100 newest saved listings that are still publicly visible. |
| POST | `/me/favourites` | `{ listingId }`, idempotent. 404 if the listing is not publicly visible. |
| DELETE | `/me/favourites/{id}` | Idempotent; only touches the caller's row. |

Reporting spam or blocking stops new enquiries from that buyer to that seller. Buyer-facing responses show both outcomes as `CLOSED`. Open and closed enquiries are capped at 50 each.

The dealer-scoped inbox is `GET /dealer/{dealerId}/enquiries` (see EV-066 below).

## EV-036 public seller and dealer profiles

| Method | Path | Behaviour |
|---|---|---|
| GET | `/sellers/{id}` | `id` is the seller's public ID, never the user ID. 50 newest visible listings not owned by a dealer. 404 if the seller is inactive or has none. |
| GET | `/dealers/{id}` | `APPROVED` dealers only, else 404. `verification` is null once `verified_until` has passed. |

Listing summaries report `sellerType` as `INDIVIDUAL_OWNER` or `DEALER`; listing detail adds `sellerProfile { kind, id }`. A dealer's listings are not public unless the dealer is `APPROVED`.

## EV-037 listing status changes (local-only)

`POST /listings/{id}/status` with `{ version, action }`. Owner only (dealer members use the dealer route in EV-066); another user's listing is 404; a stale version or a disallowed status is 409.

| Action | From | To |
|---|---|---|
| `ARCHIVE` | `PUBLISHED` | `ARCHIVED` |
| `MARK_SOLD` | `PUBLISHED` | `SOLD` (terminal) |
| `EDIT` | `PUBLISHED`, `ARCHIVED` | `DRAFT`; must be resubmitted and reviewed to go live again |

## EV-038 inspection report provenance

No route or response shape changes. A `BATTERY_INSPECTED` badge is returned only if the record's report verifies on that read; `issuer` is the registered partner's name.

The partner signs the exact UTF-8 bytes of the report JSON with Ed25519:

```json
{"v":1,"reportId":"...","partnerId":"uuid","publishedAt":"2026-12-16T09:00:00.000Z","listingId":"uuid","variantId":"uuid","year":2024,"method":"...","inspectedOn":"2026-01-10","expiresAt":"2026-12-17T00:00:00.000Z"}
```

All fields must equal the stored record, its partner and the listing's current `publishedAt` (millisecond precision), and `expiresAt` must be within 366 days of `inspectedOn`. No other keys are allowed.

## EV-040 product administration (local)

All routes are below `/api/v1`, require a verified EVONE session and an ACTIVE account with an active, unexpired GLOBAL `ADMIN` grant (otherwise `403`). Reads and writes are audited.

| Method | Path | Purpose |
|---|---|---|
| GET | `/admin/products?cursor=` | 20 products per page, plus categories |
| POST | `/admin/products` | create a product with zero stock |
| GET | `/admin/products/{id}` | fields, stock, photo descriptions, compatibility |
| POST | `/admin/products/{id}` | one change: `DETAILS`, `STOCK`, `COMPATIBILITY`, `ADD_PHOTO` or `REMOVE_PHOTO` |
| GET | `/admin/product-variants?q=` | up to 20 published vehicle variants by name |
| POST | `/admin/product-categories` | create a top-level category |

`DETAILS` carries the `updatedAt` it was read at and `STOCK` carries the inventory `version`; `COMPATIBILITY` carries the `expected` status and notes the admin was looking at (`null` for a new link); a stale value in any of the three returns `409`. Only published vehicles can be marked `CONFIRMED`, and the validator is taken from the session. A product holds at most 12 photos, and an upload is either a listing photo or a product photo, never both. See `04_Delivery/54_EV-040_product_admin_evidence.md`.

## EV-041 accessories browse

`GET /api/v1/products?category=&variantId=&cursor=&limit=` is public. It returns active products (demo rows excluded in production), the categories that have them and the published vehicle variants to filter by. `fit` is `null` without `variantId`; with one it is `CONFIRMED` only for a confirmed link without notes to that exact variant and `NOT_CHECKED` otherwise, and products marked `INCOMPATIBLE` for it are omitted. An unpublished or unknown `variantId` returns `400`. See `04_Delivery/55_EV-041_accessories_pages_evidence.md`.

## EV-042 accessory detail

`GET /api/v1/products/{slug}?variantId=` is public and returns one active product (404 otherwise, including demo products in production). `fit` is `null` without `variantId`; with one it is `CONFIRMED` (confirmed link to that exact variant, no notes), `INCOMPATIBLE`, or `UNCONFIRMED` for everything else. An unpublished or unknown `variantId` returns `400`. See `04_Delivery/56_EV-042_product_detail_evidence.md`.

## EV-043 cart

`GET /api/v1/cart`, `PUT /api/v1/cart/items/{productId}` with `{ "quantity": 1-10 }` and `DELETE /api/v1/cart/items/{productId}` require a session and return the whole cart with server-computed line totals and `subtotalPaise`. `PUT` sets the quantity (idempotent) and returns `409` when it exceeds available stock. There are no guest carts yet. See `04_Delivery/57_EV-043_cart_evidence.md`.

## Photos (EV-020, EV-031, EV-032)

`GET /products/{slug}/photos/{photoId}` returns the sanitized WebP of an active, publicly visible product's photo (400, 404, 503). Product detail adds `photos[{ id, alt, previewPath? }]`. `GET /used-evs/{slug}/photos/{photoId}` serves any publicly visible published listing in `MEDIA_MODE=r2`; the demo-only rules in EV-031 above apply to `r2-local`. Admin listing responses add optional `previewUrls` (60-second signed links). The web relays public photos at `/api/v1/{used-evs|products}/{slug}/photos/{photoId}`. See `04_Delivery/60_EV-020_live_media_evidence.md`.

## EV-055 / EV-056 articles

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/articles?category=&cursor=` | public | published list, 12 per page |
| GET | `/articles/{slug}` | public | published detail with citations |
| GET, POST | `/admin/articles` | editor/admin session | list (own; admin all), create |
| GET, PATCH | `/admin/articles/{id}` | owner or admin | read with revisions; owner saves |
| POST | `/admin/articles/{id}/submit` | owner | needs a citation |
| POST | `/admin/articles/{id}/review` | different admin | approve (publish) or reject |
| POST | `/admin/articles/{id}/unpublish` | owner or admin | reason required |
| POST | `/admin/articles/{id}/discard-correction` | owner or admin | drop a pending correction |

A published article stays live while it is corrected: the owner's save is stored as a pending correction, submitted and reviewed through the same endpoints by a different admin. The slug cannot change and an unchanged correction cannot be submitted. The admin view carries `correction` and `correctedAt`; public summaries carry `correctedAt`.

All mutations take the expected `version`; a stale one returns 409. Demo articles are hidden in production.

## EV-064 / EV-065 account data

Routes need a session and an EVONE user row (a suspended or role-less account may still use them). No route takes a user id. Withdrawing consent closes an open enquiry, which removes the email or phone from seller and dealer lists; the message is kept. The export lists what it leaves out in `notIncluded`. A deletion request only records the request: nothing is deleted until staff mark it `COMPLETED` (see below). It can be cancelled while `PENDING` or `IN_PROGRESS`. Consent is granted by `POST /listings/{id}/enquiries`. See `04_Delivery/67_EV-064_account_privacy_evidence.md`.

### Deletion request queue (EV-065)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/admin/deletion-requests?view=open\|closed&cursor=` | ADMIN | 20 per page |
| POST | `/admin/deletion-requests/{id}/status` | ADMIN, not their own request | `IN_PROGRESS`, `COMPLETED` or `REJECTED` |

`REJECTED` needs a reason of at least 10 characters. `COMPLETED` ends every finance consent and erases finance request contact details; nothing else is erased, anonymised or suspended. Reads and decisions are audited, including denials.

## EV-066 / EV-067 dealers

| Method | Path | Access |
|---|---|---|
| GET | `/dealer/me` | session |
| POST | `/dealer/applications`, `/dealer/invites/accept` | session |
| GET | `/dealer/{dealerId}/inventory`, `/dealer/{dealerId}/enquiries`, `/dealer/{dealerId}/team` | active member of the dealer |
| POST | `/dealer/{dealerId}/inventory/{listingId}/status`, `/dealer/{dealerId}/enquiries/{enquiryId}/status` | active member of the dealer |
| POST | `/dealer/{dealerId}/invites`, `/dealer/{dealerId}/invites/{inviteId}/revoke`, `/dealer/{dealerId}/members/{memberId}/remove` | dealer owner |
| GET | `/admin/dealers` | `ADMIN` |
| POST | `/admin/dealers/{dealerId}/decision` | `ADMIN`, never for their own dealership |

`POST /listings` accepts an optional `dealerId`. Access rests on an active `dealer_members` row for an `APPROVED` dealer. See `04_Delivery/66_EV-066_dealers_evidence.md`.
