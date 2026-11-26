# EVONE — REST API Contract (v1 planning specification)

**Base:** `/api/v1` · JSON over HTTPS · OpenAPI 3.1 generated from shared validation contracts · responses use UTC ISO-8601 timestamps, IDs UUID, amounts integer paise. This document is the **endpoint design**, not a claim that endpoints are implemented.

## Shared conventions
- Public GET endpoints do not require authentication unless personalization requested.
- Auth: managed identity provider access JWT verified by API (JWKS, issuer, audience); scopes/roles checked on every write.
- Requests validated with Zod schemas; unknown fields rejected for sensitive mutations.
- Pagination `?limit=20&cursor=...` with max limit 50; stable sort by `(createdAt,id)` or relevance.
- Mutating payment/order endpoints require `Idempotency-Key` UUID; retry-safe.
- `X-Request-ID` returned for troubleshooting; API logs redact PII.
- `429` includes `Retry-After`; `401` unauthenticated, `403` forbidden, `404` not found/visibility safe, `409` version conflict, `422` domain validation.

#### Implemented local authentication boundary (EV-016, in progress)

`GET /auth/session` returns `{ data: { authenticated: true }, meta: { requestId } }` only after a valid Clerk bearer token in the approved local mode. It does not expose the subject, profile, claims, roles or permissions. Missing/disabled/invalid authentication returns 401 `UNAUTHENTICATED`, `WWW-Authenticate: Bearer` and the normal envelope. Both success and failure use `Cache-Control: no-store`.

OpenAPI declares an HTTP bearer/JWT security scheme for this route only; public catalogue, health and savings endpoints retain public access. Cookies/query parameters do not authenticate API requests; duplicate Authorization headers are rejected. The guard attaches only a frozen, verified subject/issuer actor to the server request for future resource authorization. No role is derived from caller claims.

`AUTH_MODE` defaults to `disabled`. The sole enabled mode, `clerk-local`, requires development/test, a loopback API bind, a development Clerk issuer, exact audience/authorized party and a pinned RSA-2048 public key. Production configuration rejects this mode before listening. Key rotation is manual in this local stage; no immediate revocation promise or production JWKS flow is implemented. The protected status endpoint is not the future `/me` profile route. EV-005/EV-016 remain in progress; EV-017 owns scoped authorization.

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
| POST | `/me/consents` | user/guest | purpose-specific consent grant |
| POST | `/me/consents/{id}/withdraw` | user | withdraw future use where possible |
| POST | `/me/delete-request` | user | privacy deletion request |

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
| PATCH | `/listings/{id}` | listing owner or allowed dealer staff | edit draft / version check |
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
| GET | `/dealer/me/inventory` | dealer staff | scoped dealer inventory |
| GET | `/dealer/me/enquiries` | dealer staff | scoped lead inbox |
| GET | `/admin/audit` | admin | audited restricted access |

## Accessories / checkout
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/products?category=&variantId=&cursor=` | public | active products |
| GET | `/products/{slug}` | public | product/compatibility |
| GET | `/cart` | user/session | current cart |
| PUT | `/cart/items/{productId}` | user/session | set quantity |
| DELETE | `/cart/items/{productId}` | user/session | remove item |
| POST | `/checkout/quote` | user/session | price/tax/shipping server quote |
| POST | `/checkout/orders` | user | create immutable pending order |
| POST | `/checkout/payments` | user | provider order for valid order |
| POST | `/webhooks/razorpay` | verified provider | signature-checked event processing |
| GET | `/orders` | user | own orders |
| GET | `/orders/{id}` | order owner/admin | order details |
| POST | `/orders/{id}/cancel-request` | owner | request cancellation |
| POST | `/admin/orders/{id}/refund` | authorized ops | approved refund request |

## Calculators
| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/calculators/ev-savings` | public | deterministic estimate (pure service) |
| POST | `/calculators/emi` | public | deterministic EMI with assumption disclosure |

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
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/charging/stations?lat=&lng=&radiusKm=&connector=&acDc=` | public | authorized provider data normalized |
| GET | `/charging/stations/{sourceId}` | public | details and freshness |
| POST | `/charging/reports` | user/guest throttled | report bad station info |

Never silently translate null `availableCount` to 0 or status `AVAILABLE`.

## Articles, finance, communications
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/articles?category=&cursor=` | public | published article list |
| GET | `/articles/{slug}` | public | published article detail |
| POST | `/admin/articles` | editor | create draft |
| POST | `/admin/articles/{id}/publish` | editor/admin | publish with provenance |
| POST | `/finance/leads/loan` | user/guest | consented loan lead |
| POST | `/finance/leads/insurance` | user/guest | consented insurance lead |
| GET | `/me/finance-leads` | user | own lead status |
| GET | `/admin/finance-leads` | authorized ops | restricted queue |
| POST | `/admin/finance-leads/{id}/route` | authorized ops | approved partner dispatch |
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

`GET /auth/access/{scope}/{scopeId}` requires the existing local Clerk bearer guard followed by app-owned authorization. `scope` is `account` or `dealer`; `scopeId` is a UUID, normalized to canonical lowercase for comparisons. Successful responses contain only `{ data: { authorized: true }, meta: { requestId } }`, without identity/grants/audit data.

| Condition | Result |
|---|---|
| Missing/invalid token or disabled auth | 401 UNAUTHENTICATED |
| Invalid scope/UUID | 400 VALIDATION_ERROR after authentication, no decision audit |
| Unknown/suspended user, absent/revoked/expired grant, cross-account/dealer scope | 403 FORBIDDEN, generic “Access denied”, committed denial audit |
| Exact authorized scope | 200, committed allow audit |
| DB/audit failure | Generic 500; no allow response |

All outcomes inherit no-store from the authentication guard. Token roles, organization IDs and metadata never grant permissions. USER/ADMIN global grants authorize the actor's own account scope only; dealer roles require their exact database scope. These are scope-read probes, not permission to mutate arbitrary business resources. Future domain policies must resolve ownership from their own stored resources and audit actual mutations atomically.

Production auth remains disabled under the approved local-only exception. No profile provisioning, role-management endpoint, dealer approval process or production rollout is implied. Live acceptance remains pending; native PostgreSQL integration passed in PR #14 CI.

## Implemented private media (EV-020, local only, in progress)

All routes are below `/api/v1` and return no-store responses. Media defaults disabled. The legacy development bearer mode requires local Clerk configuration. The opt-in EVONE cookie mode requires a development API and loopback fixture storage. In cookie mode, mutations require the expected loopback browser origin. An app-owned ACTIVE user with an active, unexpired GLOBAL USER or ADMIN grant can operate only its own media. ADMIN has no cross-owner bypass; dealer grants alone do not authorize personal media. Input never accepts filenames, object keys, owner IDs or remote URLs.

| Route | Request | 200 data |
|---|---|---|
| POST `/media/presign` | `{ contentType, sizeBytes }`, JPEG/PNG/WebP, 1–5242880 bytes | `{ id, uploadUrl, expiresAt, headers: { "Content-Type" } }` |
| POST `/media/{id}/complete` | `{}` after uploading bytes | `{ id, status: "READY" }` |
| GET `/media/{id}/read-url` | No body | `{ readUrl, expiresInSeconds: 60 }` |

Upload the exact declared bytes with the supplied Content-Type before the five-minute expiry. Content-Length and Content-Type are SigV4 signed; a browser supplies Content-Length itself. Real R2 enforcement and browser CORS await a bucket. URLs are bearer capabilities: do not log/cache/share them. Original objects are quarantine-only and never served through the read route. Completion checks actual length/type, image magic, bounded decoding (16 million pixels), non-animation, re-encodes to WebP at most 1200×1200 and strips metadata. This is not a malware-scanner claim. Reads sign only the committed sanitized object; retries of READY completion do not process a replacement original.

Responses: 400 validation/invalid image/expired or unready asset; 401 authentication; 403 unknown/suspended actor or missing grant; 404 missing/cross-owner resource (same result); 503 disabled mode, storage or DB/audit failure. DB/audit failures release no capability URL. Validation failures before policy evaluation produce no decision audit. Existing signed read URLs remain usable for up to 60 seconds after revocation; upload URLs may recreate private quarantine objects until expiry. Bucket lifecycle cleanup and public-access controls require live acceptance.

## Implemented catalogue editor (EV-022, local only, in progress)

All routes require the local Clerk bearer guard and an ACTIVE app-owned account with an active/unexpired GLOBAL EDITOR or ADMIN grant. Production refuses local auth. Cookies and token roles grant no permissions. GET list is paginated by UUID (`cursor`, 20 entries); editors see only their drafts, admins can read all. Unknown/cross-editor drafts share 404. Private responses inherit no-store.

| Method | Route | Body / purpose |
|---|---|---|
| GET | `/admin/catalogue/drafts?cursor=` | Role, summaries and next cursor |
| POST | `/admin/catalogue/drafts` | `{ document }`; creates private revision 1 |
| GET | `/admin/catalogue/drafts/{id}` | Owned/admin-readable document, status, revision, last actor/time |
| PATCH | `/admin/catalogue/drafts/{id}` | `{ version, document }`; owner-only DRAFT/REJECTED save |
| POST | `/admin/catalogue/drafts/{id}/submit` | `{ version }`; owner-only saved DRAFT, citation coverage required |
| POST | `/admin/catalogue/drafts/{id}/review` | `{ version, decision, reviewedSources, reason? }`; a different ADMIN approves or requests changes |

Documents contain a brand/model and 1–5 distinct-slug variants with nullable specs and up to six citations each. Every stated spec requires a citation before submission/approval. Citations use credential-free HTTPS URLs, cited wording, source kind and optional effective date. The server supplies reviewer/time on approval; callers cannot set them. Availability/date remain UNKNOWN/null because model-level provenance is outside this local slice. Approval requires `reviewedSources: true`; rejection needs a reason of 10–500 characters. The UI blocks implicit approval when Enter is pressed in the rejection field.

Success uses 200. Errors: 400 malformed input/coverage/attestation; 401 missing/invalid auth; 403 missing catalogue role, non-owner mutation or self-review; 404 inaccessible/missing draft; 409 stale revision/state or publication slug conflict; 503 DB/audit failure. Saves/submissions/reviews increment the revision, and published snapshots cannot be edited. Concurrent approvals of different drafts with conflicting slugs yield one publication and an audited conflict. Actual publication and audit commit together; failure exposes no partial catalogue entry.

The development-only web gateway forwards explicit bearer/JSON only to a configured loopback API, bounds request bytes and rejects conflicting origins. Its production route is 404 even if enabled. No catalogue data becomes production inventory: new publication is demo-flagged and existing production reads exclude it.

## Listing schema foundation (EV-027, local only, in progress)

Listing/media/review/history tables and SQL guards are implemented for individual-owned demo records. Public browse/detail, moderation queue and enquiry routes in the planning tables above remain unimplemented; see EV-028 below for the local-only owner draft writer. Trusted API writers derive the app actor from verified auth, set actor/request context transaction-locally and check expected revisions under a parent lock before a mutation/attachment batch. PostgreSQL context settings are not an authentication mechanism for arbitrary SQL clients. Database stale-version SQLSTATE 40001 maps to Prisma P2034 and becomes a safe 409 conflict response in the API.

READY media means the existing image-validation/re-encoding stage, not malware/inspection/licensing certification. Listing approval is a separate review decision and must not generate verification/battery badges. Future published reads must check seller activity and demo visibility as well as status. Dealer membership and public media policies remain their named later tasks. See `DATABASE.md` and EV-027 evidence for exact constraints and remaining acceptance.

## Implemented seller listing writer (EV-028, local only, in progress)

All routes are below `/api/v1`, require the local Clerk bearer guard (`ClerkGuard`) and an ACTIVE app-owned account with an active, unexpired GLOBAL `USER` or `ADMIN` grant. Production refuses local auth. ADMIN has no cross-owner bypass (`404` on another seller's draft), and dealer-only grants (`DEALER_STAFF` / `DEALER_OWNER`) are refused (`403`). Every response inherits `Cache-Control: no-store`.

| Method | Route | Body / query | 200 data |
|---|---|---|---|
| GET | `/seller/listings?cursor=` | optional UUID `cursor` | `{ items, nextCursor }` (20 per page, own drafts only) |
| POST | `/listings` | `{}` | `SellerListing` (`DRAFT`, revision 1, `demo-{id}` slug) |
| GET | `/listings/{id}` | — | `SellerListing` (owner only, with latest rejection reason if `REJECTED`) |
| PATCH | `/listings/{id}` | `{ version, fields }` | `SellerListing` (`DRAFT`/`REJECTED` → `DRAFT`, increments revision) |
| POST | `/listings/{id}/submit` | `{ version, sellerDeclaration: true }` | `SellerListing` (complete `DRAFT` + ≥1 photo → `PENDING_REVIEW`) |
| POST | `/listings/{id}/media` | `{ version, mediaAssetId, alt }` | `SellerListing` (attaches `READY` same-owner asset at lowest free slot 0–11) |
| PATCH | `/listings/{id}/media/{photoId}` | `{ version, alt }` | `SellerListing` (updates alt text and increments revision) |
| DELETE | `/listings/{id}/media/{photoId}` | `{ version }` | `SellerListing` (detaches photo and increments revision) |

`ListingFields` stores `preferredVehicleType`, `variantId`, `year`, `odometerKm`, `city`, `askingPricePaise` (positive bigint string), `ownershipCount` and `conditionNotes`. If `variantId` is set, the variant, model and brand must be `PUBLISHED` and match `preferredVehicleType` when both are present. Every allow/deny decision records `LISTING_ACCESS` or `LISTING_SUBMIT` in `audit_events` (including a fresh denial audit if a database trigger or serialization check aborts the transaction).

The development-only `/sell/api/[[...path]]` web gateway (`LOCAL_SELL_ENABLED=true` in development) forwards only allowlisted seller, media and catalogue paths with explicit bearer/JSON to the loopback API. In production `/sell/api/*` returns `404` with `no-store`. See `04_Delivery/34_EV-028_sell_wizard_evidence.md`.

## Implemented public listing search and detail (EV-029, local only, in progress)

Public marketplace read endpoints are implemented under the owner-approved `EV-029` local-only prerequisite exception while `EV-027` awaits live Clerk acceptance:

| Operation | Method & Path | Purpose |
|---|---|---|
| `listPublicListings` | `GET /api/v1/listings` | Cursor-paginated search and filter over `PUBLISHED` listings (`PublicListingListResponse`). |
| `getPublicListing` | `GET /api/v1/used-evs/{slug}` | Single `PUBLISHED` listing detail by slug with ordered photo metadata and reviewed canonical spec provenance (`PublicListingDetailResponse`). |

**Deliberate deviations and invariants:**
- **Detail path `/api/v1/used-evs/{slug}` instead of `/api/v1/listings/{idOrSlug}`:** `GET /api/v1/listings/{id}` is already registered as the bearer-guarded seller draft read route (`getOwnListing`). Serving public detail at `/api/v1/used-evs/{slug}` matches the canonical web URL `/used-evs/[slug]` (`SYSTEM_DESIGN.md`) and keeps public unauthenticated reads strictly separated from private seller draft routes.
- **Keyset pagination without timestamp truncation:** `GET /api/v1/listings` sorts by `PRICE_ASC` (default), `PRICE_DESC`, `YEAR_DESC`, or `ODOMETER_ASC` with UUID `id` as the deterministic tie-breaker. Using integer/bigint and UUID keysets avoids PostgreSQL `timestamptz(6)` to JavaScript millisecond truncation.
- **Query filters:** `vehicleType` (`CAR` | `SCOOTER`), `brandSlug`, `modelSlug`, `city` (case-insensitive exact match), `minPricePaise`, `maxPricePaise`, `minYear`, `maxYear`, `maxOdometerKm`, `sort`, `cursor`, and `limit` (1–50, default 20). Inverted ranges (`minPricePaise > maxPricePaise` or `minYear > maxYear`) and cursors reused across a different `sort` return `400 VALIDATION_ERROR`.
- **Visibility & privacy guards:** Only rows with `status = 'PUBLISHED'`, `published_at IS NOT NULL`, an `ACTIVE` seller holding an active unexpired global `USER` or `ADMIN` grant, and a `PUBLISHED` canonical variant/model/brand hierarchy are returned. In `NODE_ENV=production`, `isDemo: true` rows are excluded (`GET /listings` returns `[]` and `GET /used-evs/{slug}` returns `404`). Responses never expose `sellerUserId`, `mediaAssetId`, `objectKey`, signed URLs, unreviewed spec sources, or `reviewerId`. See `04_Delivery/35_EV-029_listing_search_api_evidence.md`.

### EV-031 local listing photo preview

`GET /api/v1/used-evs/{slug}` may include a relative `media[].previewPath` for a demo listing with a committed sanitized attachment. It is emitted only when `LOCAL_LISTING_PREVIEWS=true` on a loopback development/test API using `MEDIA_MODE=r2-local` and a loopback storage fixture. Production and the default development configuration omit the field.

`GET /api/v1/used-evs/{slug}/photos/{photoId}` serves bounded `image/webp` bytes with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`. The photo ID is the listing attachment ID. The API rechecks listing, seller and catalogue visibility after reading the sanitized object. Disabled, unpublished, archived and mismatched resources return 404. Invalid path parameters return 400 and storage failures return 503. Errors use the standard JSON envelope. The preview endpoint exposes no raw uploads, storage keys or signed URLs.

### EV-016 local EVONE workspace session

The existing seller listing and catalogue editor routes accept a verified Better Auth session cookie when the loopback API explicitly enables `LOCAL_EMAIL_AUTH_ENABLED=true` in development. This mode takes precedence over the legacy bearer guard on these routes. The Next.js gateways forward only the EVONE session cookie. Mutations require the expected loopback browser origin at both the gateway and API.

A valid session resolves to the existing identity issuer and subject pair. Account status, scopes, roles and resource ownership still determine access in the same domain services and audit transactions. Sign-in does not provision app grants. The public OpenAPI continues to describe the existing bearer mode. The same cookie guard applies to private media routes with loopback fixture storage. The legacy identity probe retains bearer authentication.
