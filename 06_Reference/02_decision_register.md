# Decisions, Assumptions, and Open Questions

All undecided decisions have an owner/date and block relevant implementation. The team should not silently fill these gaps with guesses.

| ID | Decision | Current baseline | Owner / action | Gate |
|---|---|---|---|---|
| ADR-001 | Architecture | modular NestJS monolith, REST, Next.js web; owner approved 2026-11-03 | accepted; EV-009 exception recorded below | before scaffold |
| ADR-002 | Brand | EVONE **working name**, reference image EVONE | founder legal/trademark check | before public launch |
| ADR-003 | Authentication | EVONE-owned email sign-in and database sessions using Better Auth for the development spike | live sign-in, session revocation and authorization checks | before EV-016 acceptance |
| ADR-004 | MVP commerce merchant | first-party accessories | founder ops/tax/shipping review | before checkout |
| ADR-005 | Vehicle transaction | contact-only for used EVs | product/legal | locked MVP |
| ADR-006 | Charging source | licensed Places/CPO source; no assumed live coverage | provider/terms analysis | before EV-051 |
| ADR-007 | Finance/insurance | informational + consented leads only after legal/partner approval | lawyer/partner lead | before EV-059/060 |
| ADR-008 | Pilot cities | one city/region; Hubli–Dharwad an option | founder interviews | before ads/inventory |
| ADR-009 | Catalogue content | curated sourced data (no unreviewed auto scrape) | editor | before content launch |
| ADR-010 | Battery inspection badge | independent signed report only | partner QA | before P1 marketing |
| ADR-011 | Search | PostgreSQL FTS/trigram first | engineer measures | MVP |
| ADR-012 | Prisma/PostGIS | **accepted** 2026-11-03 (option A): Prisma 7.10.1, `Unsupported` geography + raw spatial SQL; host PostGIS unverified | verify deployment host PostGIS | before production migration |
| ADR-013 | App | website first, Expo later | founder revisit after pilot | P1 |
| ADR-014 | Pricing | experiment after evidence; no fixed listing subscription price | business lead | pilot |
| ADR-015 | Retention/privacy | define exact retention, breach and deletion policy with legal counsel | legal + security | production gate |
| ADR-016 | Payment gateway | Razorpay for accessories and future paid promotions | finance/engineering review | EV-045 |

### EV-003 — Software license

Date: 2026-12-23 | Status: proprietary, owner decision

EVONE is not an open-source project. All rights are reserved by Srujan Mirji. This replaces the MIT license added on 2026-11-05. Copies obtained while that license was published keep the rights it granted.

## Assumptions to validate
- Used EV supply and buyer intent exist in initial market.
- Buyers are willing to contact sellers through EVONE rather than direct platforms.
- Dealers will allow publication of accurate inventory photos and prices.
- Compatible accessories can be fulfilled reliably by an identifiable merchant.
- Third-party charger coverage is sufficient in launch geography.
- Loan/insurance partner arrangement can legally operate in intended form; otherwise **disable those journeys**.
- Brand EVONE is available; currently unverified.

## Decision record template
```markdown
### ADR-0XX — Title
Date: YYYY-MM-DD | Status: proposed/accepted/superseded
Context: ...
Options: A, B, C
Decision: ...
Why: ...
Consequences: ...
Revisit trigger: ...
```

### ADR-001 — Foundation architecture approval
Date: 2026-11-03 | Status: accepted
Context: The workspace contains the blueprint only. The owner approved the proposed visual direction and Next.js/NestJS architecture in chat.
Decision: Use Next.js App Router for the web and a modular NestJS API when EV-012 begins. Begin EV-009 with a limited exception to its EV-004 prerequisite. EV-004 remains open; this is not core-screen sign-off.
Consequences: Scaffold only the workspace and minimal buildable web consumer. Do not infer approval for vendor integrations or for EV-062, whose other dependencies remain unsatisfied. Keep the approved visual proposal in `04_Delivery/07_initialization_audit.md` as the foundation direction.
Implementation note (EV-014, 2026-11-04): the already-approved separate BullMQ worker uses a NestJS application-context entry in `apps/api`, reusing its build and dependencies; there is no new service beyond the approved API + worker architecture.
Revisit trigger: A proposed architecture change or completion of EV-004.

### ADR-012 — Prisma with PostGIS
Date: 2026-11-03 | Status: accepted (owner approved option A in chat, 2026-11-03)
Context: EV-013 needs a pinned ORM with PostGIS for SRID 4326 charger points. `DATABASE.md` implied current Prisma had first-class PostGIS support. Spike evidence: `04_Delivery/11_ADR-012_prisma_postgis_spike.md`.
Options: A) Prisma 7.10.1 with `Unsupported("geography(Point, 4326)")` columns, GiST indexes in the schema, and spatial reads/writes via parameterised raw SQL. B) Drizzle ORM, which has native PostGIS column types, replacing Prisma throughout. C) Prisma for everything except a separate query builder for spatial tables.
Decision: A. Pin `prisma`, `@prisma/client` and `@prisma/adapter-pg` at 7.10.1 with the `postgresqlExtensions` preview feature.
Why: Migrations, drift detection, repeat deploys, GiST index use and coordinate round trips all passed against PostgreSQL 17.5 / PostGIS 3.5.2. Spatial code is confined to charging (gated by ADR-006), so a contained raw-SQL repository is cheaper than switching ORMs (B) or running two data layers (C).
Consequences: Geography columns must be nullable, because a required `Unsupported` column removes `create()` from the client. Spatial SQL lives in one charging repository, with integration tests against real PostGIS. Local databases are created from `template0` with only `postgis`, because extra extensions break `migrate dev`. Prisma 7 refuses agent-run `migrate reset` without explicit user consent; agents use fresh databases instead.
Open gate: confirm PostGIS 3.x is available on the chosen production Postgres host before the first production migration.
Revisit trigger: Prisma ships native PostGIS types or Prisma 8 goes stable; spatial queries spread beyond charging; host lacks PostGIS.


### ADR-003 — Historical Clerk development spike
Date: 2026-11-04 | Status: accepted for development spike; production acceptance pending
Context: The owner selected “Clerk development spike” and confirmed no development instance exists, authorizing local implementation/testing.
Decision: Use pinned Clerk SDKs for an isolated, opt-in development-only sign-in scaffold and local token verification tests. No account provisioning, paid plans, production auth guard or RBAC is included.
Evidence: `04_Delivery/26_EV-005_auth_decision.md`. Local tests use ephemeral synthetic keys and a loopback JWKS server, plus mocked UI sessions; no provider-issued identity is claimed.
Consequences: EV-005 remains in progress until live sign-in/session/claims acceptance succeeds. EV-017 remains pending. A later owner-approved exception permits EV-016 local work only, as recorded below. App-owned authorization stays in the EVONE API/database.
Revisit trigger: Real development-instance evidence, provider compatibility/cost/privacy issues, or production approval review.


### EV-016 — Local-only prerequisite exception
Date: 2026-11-04 | Status: owner approved
Context: EV-005 has a verified local Clerk spike but no development instance. The owner explicitly selected “Proceed with local-only EV-016 exception”.
Decision: Implement and test the API bearer guard, strict token validation and a protected status-only endpoint locally before EV-005 live acceptance. Production refuses enabled local auth, and neither EV-005 nor EV-016 is marked complete without remaining acceptance evidence.
Consequences: No accounts, role assignments, DB writes, global auth middleware, new service or production auth enablement. EV-017/RBAC is outside this EV-016 exception; a separate EV-017 exception is recorded below. Live sign-in/claims, revocation/rotation and web/API flow remain unverified.
Evidence: `04_Delivery/27_EV-016_local_auth_evidence.md`.
Revisit trigger: Real development instance and verified provider/web/API flow, or a proposed production rollout.


### EV-017 — Local-only RBAC/audit prerequisite exception
Date: 2026-11-04 | Status: owner approved
Context: The owner explicitly instructed: “Proceed with local-only EV-017, keep production auth disabled and live acceptance pending”. EV-005 and EV-016 still await real Clerk acceptance.
Decision: Add app-owned identity mappings and scoped grants, an audited scope-read probe and local/database integration tests. Keep production auth disabled and task completion pending unverified acceptance. No provisioning API, grant-management API, production rollout or business-domain mutation policy is included.
Consequences: New identity/grant/audit tables and Prisma's partialIndexes preview feature (supported by pinned 7.10.1) are required. All new tables start empty; no existing catalogue data is backfilled or changed. Dealer scopes are opaque grant UUIDs, not approved dealer profiles or the EV-066 membership lifecycle. Normal audit DML/TRUNCATE is blocked; database owners remain an operational trust boundary.
Evidence: `04_Delivery/28_EV-017_local_rbac_evidence.md`. Native PostgreSQL migration/drift/rollback and full CI passed on PR #14; live-provider acceptance remains pending. This exception does not authorize later tasks.
Revisit trigger: Passing database CI, real auth acceptance, or introduction of protected business mutations/production deployment.

### EV-020 — Local-only media foundation, no R2 bucket
Date: 2026-11-04 | Status: owner approved
Context: The owner answered “No bucket yet; implement and test locally”. EV-012 is complete; local identity/RBAC has passed hosted CI, with live Clerk acceptance still pending.
Decision: Implement private image upload signing, owner-specific action checks, bounded validation/re-encoding and temporary owner read URLs against a synthetic local S3 HTTP fixture. Default media mode remains disabled; enabled mode refuses production/non-loopback API binds and requires local Clerk mode. No cloud provisioning, public gallery publishing, production rollout or scan-provider integration is authorized.
Consequences: Add MediaAsset state and nullable audit resource UUID; actual mutations/audit append commit together. Use distinct output keys per completion attempt so expired transactions cannot overwrite a committed object. The approved R2 stack uses AWS SDK SigV4; Sharp is already installed through Next and becomes an explicit API dependency. Decoding/re-encoding is not AV certification. Bucket privacy, CORS, signed-header enforcement, expiry, lifecycle cleanup and live auth require later evidence; task remains in progress.
Evidence: `04_Delivery/29_EV-020_local_media_evidence.md`.

### EV-022 — Local-only catalogue editor prerequisite exception
Date: 2026-11-04 | Status: owner approved; local checks recorded 2026-11-05
Context: The owner selected “Proceed with local-only EV-022 exception”. EV-021 is complete and the local auth/RBAC foundation has passed hosted CI; live Clerk acceptance remains pending.
Decision: Add new-entry catalogue drafts and forms, owner-controlled save/submit, a different admin’s explicit source review, rejection/resubmission and atomic publication as demo data. Keep production auth disabled and task completion pending remaining acceptance. Drafts never edit public rows; approved snapshots are immutable and version checks reject stale actions. No existing published model editing, public provisioning or role-management UI is included.
Consequences: One draft table with restricted owner/reviewer/model FKs, state constraints and snapshot retention; fixed catalogue audit actions. Existing SQL provenance/publish guards remain authoritative. Concurrent slug conflicts retry once so a policy-conflict denial can be audited. Availability/date remain UNKNOWN/null until model-level provenance is added. Reuse the local Clerk configuration and existing UI system; the editor page requires its own development-only opt-in. No service or project dependency is added. Temporary native PostgreSQL tooling and browser fixtures live outside the repository.
Evidence: `04_Delivery/31_EV-022_catalogue_editor_evidence.md` and the scoped plan. Hosted PostgreSQL 17/PostGIS CI passed on PR #18; live sign-in/session acceptance remains pending. This exception does not authorize other later tasks or production rollout.


### EV-014 / EV-019 — Preserve PR #22 monitoring behavior

Date: 2026-11-05 | Status: owner authorized
Context: The owner requested adapting the three useful PR #22 additions to current main, testing them and closing the superseded PR, while preserving local changes and avoiding assistant commit attribution.
Decision: Keep the existing NestJS worker entry and telemetry allowlist. Add a private worker health listener, one timestamp outside BullMQ's job namespace, and retry warnings distinct from terminal error reports. No new workspace packages, dependencies, public API or customer data are introduced. Failed-job retention stays bounded. No external Sentry project is configured; EV-019 remains in progress pending real issue/alert acceptance.
Evidence: `04_Delivery/33_EV-014_worker_monitoring_evidence.md`. Implementation and tests use an isolated clone; the original working tree is not modified.

### EV-027 — Local-only listing/media/review schema exception
Date: 2026-11-05 | Status: owner approved
Context: The owner selected “Proceed with local-only EV-027 exception”. EV-021 is complete; local identity/RBAC/media foundations have passed hosted CI but live Clerk/R2 acceptance remains pending.
Decision: Implement a database-only foundation for individual-owned demo listings, private validated-media references, lifecycle/version constraints, separate moderator review and immutable evidence. Keep production auth disabled; add no public listing API/UI, live object integration, dealer membership, badges or vehicle checkout. EV-027 remains in progress until remaining acceptance.
Consequences: Four tables and SQL guards enforce owner/global-role checks, current submitted reviews, ready same-owner media and atomic redacted history. Trusted future server writers must resolve an authenticated identity before setting actor/request UUIDs transaction-locally; PostgreSQL settings are not independent identity verification or an RLS guarantee. Database owners retain DDL control. Canonical share locks prevent approval/archival races; direct history inserts cannot occupy future versions or preserve arbitrary JSON. All listing rows are constrained to demo data. Dealer-only grants are refused until dealer organisation/membership work (EV-036/EV-066). Photo changes after publication require archive→draft relisting; numeric/content changes can use PUBLISHED→PENDING_REVIEW. New public reads must also hide inactive sellers.
Evidence: `04_Delivery/32_EV-027_listing_schema_evidence.md`. Native PostgreSQL 18.6 local tests and hosted PostgreSQL 17/PostGIS CI passed on PR #24; live identity acceptance remains pending. A separate EV-028 exception is recorded below.

### EV-028 — Local-only sell-your-EV wizard prerequisite exception
Date: 2026-11-15 | Status: owner approved
Context: The owner explicitly selected “Approve a local-only EV-028 exception: record it in the decision register, then add the /sell Playwright test, evidence doc and doc updates. Production auth stays off; the task stays in progress”. EV-027 and EV-020 remain in progress pending live Clerk and R2 bucket acceptance.
Decision: Implement and verify the local-only individual-seller listing writer API, contracts/SDK, database preference/audit migration and 9-step `/sell` draft/autosave/photo/preview/submit wizard. Keep production auth and `/sell` wizard disabled in production (`/sell` renders the honest ComingSoon section page; `/sell/api/*` returns 404 with `no-store`). Do not mark EV-028 complete until live Clerk and R2 acceptance are verified.
Consequences: Adds `preferred_vehicle_type` on `listings` with `evone_listing_preference_guard` and `LISTING_ACCESS`/`LISTING_SUBMIT` audit actions (`20261105080000_local_listing_writer`). Eight bearer-guarded seller endpoints enforce strict owner-only access (no ADMIN cross-owner wildcard; dealer-only grants refused), optimistic version checks, published canonical variant validation, READY same-owner photo attachment (up to 12) and submission to `PENDING_REVIEW` only (never direct publication). No public listing browse/search API, moderation UI, badge claim or vehicle payment is enabled.
Evidence: `04_Delivery/34_EV-028_sell_wizard_evidence.md`.
Revisit trigger: Live Clerk sign-in/session/claims and live R2 bucket upload/read/CORS verification, or a proposed production enablement.

### EV-029 — Local-only listing search/filter API prerequisite exception
Date: 2026-11-15 | Status: owner approved
Context: The owner explicitly selected “Proceed with EV-029 (Implement listing search/filter API) under a local-only prerequisite exception while EV-027 awaits live Clerk acceptance; return published demo listings only outside production and hide inactive sellers”.
Decision: Implement and verify the public listing search/filter and detail read endpoints (`GET /listings` and `GET /used-evs/{slug}`), OpenAPI/SDK contracts and repository visibility guards before EV-027 live Clerk acceptance is complete. Keep demo listings excluded in production (`NODE_ENV=production`) and keep EV-029 in progress until EV-027 live auth acceptance is verified.
Consequences: `GET /listings` supports URL filters (`vehicleType`, `brandSlug`, `modelSlug`, `city` case-insensitive exact match, `minPricePaise`, `maxPricePaise`, `minYear`, `maxYear`, `maxOdometerKm`) and deterministic keyset cursor pagination on `PRICE_ASC` (default), `PRICE_DESC`, `YEAR_DESC` and `ODOMETER_ASC` with UUID tie-breaker. `GET /used-evs/{slug}` serves public listing detail on the canonical web slug path so it does not collide with the bearer-guarded `GET /listings/{id}` seller draft endpoint. Both endpoints enforce `status = 'PUBLISHED'`, `published_at IS NOT NULL`, active seller with an active global `USER` or `ADMIN` grant, and a `PUBLISHED` canonical variant/model/brand hierarchy, while omitting `sellerUserId`, `mediaAssetId`, `objectKey`, signed URLs and `reviewerId`.
Evidence: `04_Delivery/35_EV-029_listing_search_api_evidence.md`.
Revisit trigger: Live Clerk sign-in/session/claims verification for EV-027, or introduction of real seller-consented production inventory (EV-002/EV-077).

### EV-030 — Local-only used EV listing/search UI prerequisite exception
Date: 2026-11-15 | Status: owner approved
Context: The owner explicitly selected “Proceed with EV-030 (Build used EV listing/search screens at /used-evs) under a local-only prerequisite exception while EV-029/EV-027 await live Clerk acceptance; merge PR #28 once CI finishes”.
Decision: Implement and verify the server-rendered `/used-evs` listing and search screen (`UX-02`) backed by the `GET /brands` and `GET /listings` SDK endpoints before `EV-029`/`EV-027` live Clerk acceptance is complete. Keep `EV-030` in progress until live auth acceptance is verified.
Consequences: `/used-evs` renders a desktop filter/sort sidebar (`>= 1024px`) and mobile bottom sheet (`< 1024px` using native `<dialog>`), URL-persistent GET filters (`sort`, `brandSlug`, `vehicleType`, `city`, `maxPriceInr`, `minYear`, `maxOdometerKm`, plus deep-linked `modelSlug`/`minPriceInr`/`maxYear`), 12-per-page keyset pagination, loading skeleton, empty states (`No listings match these filters` with `Clear filters` and `No used listings have been published yet`), invalid-filter recovery and API-unavailable recovery. Cards show only moderation-approved listing facts, sourced canonical battery/range with test standard (`Not stated` when absent), `Individual seller`, `Demo data` when `isDemo` is true, and an explicit `Enquiry only (sale happens off-platform)` notice—never invented verification badges or direct checkout. In production (`NODE_ENV=production`), the API returns no demo rows so `/used-evs` honestly shows `No used listings have been published yet`.
Evidence: `04_Delivery/36_EV-030_used_ev_search_ui_evidence.md`.
Revisit trigger: Live Clerk sign-in/session/claims verification for `EV-027`/`EV-029`, or consented production listing inventory (`EV-002`/`EV-077`).

### EV-031 — Local synthetic listing photo previews
Date: 2026-11-26 | Status: owner approved for local testing

Decision: Add an opt-in preview endpoint and connect it to the existing listing gallery. Enable it only on an authenticated-development-mode loopback API backed by a loopback storage fixture. Use synthetic demo listings and sanitized WebP outputs. Reuse the published listing visibility rules on each photo request and after storage I/O. Keep original uploads private.

Consequences: The application streams preview bytes with `private, no-store`. The metadata path is scoped to its listing attachment and contains no object key or signed storage URL. Previously delivered bytes may still be retained by the viewer. The feature stays disabled by default and refuses production enablement. Live storage, licensing and moderation acceptance remain open.

Evidence: `04_Delivery/38_EV-031_local_photo_preview_evidence.md`.

### ADR-003 — EVONE-owned authentication

Date: 2026-11-26 | Status: direction approved for EV-005 development spike

Decision: Use Better Auth as an application library for email sign-in and database-backed sessions. EVONE owns the sign-in experience, accounts and sessions. Next.js provides the sign-in UI at the same browser origin as the session endpoints. NestJS handles session verification and keeps the existing app-owned active-account, roles and resource-ownership checks. PostgreSQL stores sessions and supports revocation. The email provider will deliver messages. Provider selection for delivery is open.

Implementation sequence:

1. Prove one email-code sign-in and sign-out flow with synthetic addresses and a local capture transport. Verify single-use code expiry, rate limits, safe browser cookie settings and session revocation.
2. Adapt the NestJS identity boundary to supply the existing principal and role checks from an EVONE session. Verify cross-account denial and suspension before reconnecting seller, media and moderation paths.
3. Remove obsolete Clerk UI, configuration, SDK dependencies and contract assumptions once equivalent coverage passes. Verify an actual development email delivery before acceptance.

The historical Clerk evidence applies to the previous spike. Existing marketplace data and app roles stay in the current PostgreSQL model. The direction decision adds no live service or dependency by itself. EV-005 and downstream live authentication acceptance remain open.

#### ADR-003 implementation decision — Development SMTP transport

Date: 2026-11-26 | Status: local implementation

Use Nodemailer for SMTP inside the existing API so the team can use an existing relay. Use `smtp-server` as a test-only dependency for the local delivery check. The default file capture remains available for synthetic tests. SMTP delivery is opt-in for one configured development recipient. External SMTP requires authenticated TLS. Unencrypted SMTP is limited to IPv4 loopback with synthetic addresses and no credentials. The test suite uses a disposable local SMTP server. EVONE continues to own accounts, codes, sessions and permissions. Sender verification, live delivery acceptance and production enablement remain open.

### EV-032 — Local-only admin listing review queue prerequisite exception

Date: 2026-12-16.
Context: EV-028 and EV-017 await live acceptance. Asked whether to build EV-032 ahead of them, the owner selected “Push, then EV-032”, described as building it local-only with production off and recording the exception.
Decision: Implement and verify the moderation API and `/admin/listings` behind development-only flags, reusing the EV-027 review triggers. Do not mark EV-032 complete until live auth/RBAC acceptance. This does not authorize other later tasks.
Evidence: `04_Delivery/46_EV-032_admin_review_queue_evidence.md`.

## EV-033 local-only exception (2026-12-16)

The owner directed work to continue to the next task ("push and do next") while EV-032's live acceptance is open. EV-033 is authorized for local implementation and testing with fictional records only. No inspection partner is integrated, no real verification record may be created, and production enablement stays blocked on the partner process (EV-038) and live acceptance.

## EV-034 local-only exception (2026-12-16)

The owner directed work to continue to the next task ("Done next") after EV-033. EV-034 is authorized for local implementation and testing with fictional buyers, sellers and phone numbers only. No real contact data may be collected. Production enablement stays blocked on live auth acceptance, a real seller notification channel and approved privacy/consent wording.

## EV-035 local-only exception (2026-12-16)

The owner directed work to continue to the next task ("Next") after EV-034. EV-035 is authorized for local implementation and testing with fictional accounts and phone numbers only. Production enablement stays blocked on the EV-034 gates.

## EV-036 local-only exception (2026-12-16)

The owner directed work to continue to the next task ("Start next") after EV-035. EV-036 is authorized for local implementation and testing with fictional sellers and dealers only. No real dealer may be shown as verified until the onboarding check in `05_Operations/01_moderation_dealer_ops.md` is staffed and legally approved.

## EV-037 local-only exception (2026-12-16)

The owner directed work to continue to the next task ("Okey go next") after EV-036. EV-037 is authorized for local implementation and testing with fictional sellers and listings only.

## EV-038 local-only exception (2026-12-16)

The owner directed work to continue to the next task ("Yes fo next", in reply to merging EV-037 and starting EV-038). EV-038 is authorized for local implementation and testing with a fictional partner and fictional keys only. Onboarding a real inspection partner remains blocked on partner selection and QA (ADR-010).

## EV-039 local-only exception (2026-12-16)

The owner directed work to continue to the next task ("Merge and continue", in reply to merging EV-038 and starting EV-039). EV-039 is authorized for local schema implementation and testing with fictional products only. No selling, tax treatment or payment is enabled.

## EV-040 local-only exception (2026-12-16)

The owner directed work to continue to the next task ("Merge and continue", in reply to merging EV-039 and starting EV-040). EV-040 is authorized for local implementation and testing of product administration with fictional products only. No selling, tax treatment or payment is enabled.

## EV-041 local-only exception (2026-12-16)

The owner directed work to continue to the next task ("Merge and continue", in reply to merging EV-040 and starting EV-041). EV-041 is authorized for local implementation and testing of accessories browsing with fictional products only. No selling, tax treatment or payment is enabled.

## EV-042 local-only exception (2026-12-16)

The owner directed work to continue to the next task ("Merge and continue", in reply to merging EV-041 and starting EV-042). EV-042 is authorized for local implementation and testing of product detail and compatibility display with fictional products only. No selling, tax treatment or payment is enabled.

## EV-043 local-only exception (2026-12-16)

The owner directed work to continue to the next task ("Merge and continue", in reply to merging EV-042 and starting EV-043). EV-043 is authorized for local implementation and testing of a signed-in cart with fictional products only, behind a default-off flag. No ordering, stock reservation or payment is enabled.

## Pilot launch scope and parallel delivery (2026-12-23)

Owner decisions:

1. Make existing local features work on real sign-in and storage before adding more.
2. Charging (EV-006, EV-051–054) and finance/insurance (EV-007, EV-058–061) move to after the pilot launch.
3. The pilot sells nothing. EV-008, EV-044–047 and EV-071 are deferred. Accessories are browse-only and `CART_ENABLED` stays off in production.
4. A staging slice of EV-074 may be built before EV-073, because live acceptance needs a hosted environment.
5. Work runs in parallel agents. The integrator reviews, merges and pushes. This replaces the one-branch-at-a-time rule.

PRD P0 items for charging, finance and checkout are superseded for the pilot by this entry.

Local-only exceptions, implementation and tests with fictional data only, live acceptance still required before any task is complete: EV-033 (admin records), EV-036, EV-055, EV-056, EV-064, EV-065, EV-066, EV-067.

## Wave 1 integration decisions (2026-12-23)

Recorded from evidence 58–67 and checked against the integrated code. Nothing here has hosted acceptance. Only the contact-sharing change is stated in the evidence as owner approved.

### Accounts and roles
The first verified email sign-in creates an ACTIVE account with the GLOBAL `USER` role. This replaces "new users are SUSPENDED" for identities created by sign-in. Existing accounts are never changed. `EDITOR`, `MODERATOR` and `ADMIN` are granted only by the operator script (`role:grant`). [Evidence](../04_Delivery/58_EV-005_live_signin_evidence.md).

### Real and demo records
Demo status follows the environment that creates the record: `NODE_ENV=production` writes real records (listings, catalogue, products and categories, dealer organisations, articles). Existing rows are never reclassified. [Evidence](../04_Delivery/59_EV-028_real_records_evidence.md).

### Database time zone
Application database sessions are forced to UTC (`createDbClient`), because the Prisma adapter sends timestamps without an offset. Keep the database time zone at UTC as well: `migrate deploy` and hand-run SQL do not use that client.

### Photos
Photos are relayed through the API from a private bucket; there are no public bucket URLs. [Evidence](../04_Delivery/60_EV-020_live_media_evidence.md).

### Write rate limits
Write rate limits use Redis fixed windows and fail open when Redis is unavailable. `API_TRUSTED_PROXY_HOPS` stays unset until the hosted proxy chain is verified. [Evidence](../04_Delivery/61_EV-034_rate_limits_evidence.md).

### Contact sharing (owner approved)
Enquiries share the buyer's verified account email instead of an unverified phone number. Consent version `v2`; `v1` enquiries keep their phone. [Evidence](../04_Delivery/62_EV-034_email_notices_evidence.md).

### Staging
Vercel (web), Railway (one Docker image for API and worker), managed Postgres with PostGIS, managed Redis. Migrations run as the API's pre-deploy step. The web CSP is static with `'unsafe-inline'`; revisit with nonces if user-authored HTML or third-party scripts are added. [Evidence](../04_Delivery/63_EV-074_staging_config_evidence.md).

### Editorial
Publishing needs a different admin. Unpublish (owner or admin, with reason) returns the article to draft. Article text is plain text. [Evidence](../04_Delivery/64_EV-055_articles_evidence.md).

### Badge evidence
Badge evidence needs two people at each gate (partner activation and record approval). The 366-day maximum stays a placeholder until agreed with a partner. [Evidence](../04_Delivery/65_EV-033_badge_admin_evidence.md).

### Dealers
Dealer membership is the authority for dealer access. Invites are single-use codes (7 days) and no invitee email is stored. Any active member may archive or mark sold a live dealer listing; content edits stay with its creator. [Evidence](../04_Delivery/66_EV-066_dealers_evidence.md).

### Open: retention and erasure
Retention periods, legal hold and the erasure method need legal input before any account data is deleted. [Evidence](../04_Delivery/67_EV-064_account_privacy_evidence.md).

### Open: scope of the "local-only" exceptions
The 2026-12-23 pilot entry grants EV-033, EV-036, EV-055, EV-056 and EV-064–067 local-only exceptions with fictional data. The integrated code also enables these workspaces under production sign-in when their flags are set. The exception still governs: do not set those flags on a hosted service with real data until the owner decides otherwise.

### Permanent sign-in names
The sign-in issuer (`urn:evone:email`), cookie and table names were made permanent before the first real user. Changing the issuer later needs a data migration. [Evidence](../04_Delivery/69_EV-016_auth_names_evidence.md).

### API workspace flags
The API serves each private workspace only while its flag is on; unset means off in production. The web and API hosts must set the same names. [Evidence](../04_Delivery/68_EV-070_api_flags_evidence.md).

### Corrections and deletion requests
Published articles are corrected in place after a second admin approves. Deletion requests are tracked by admins; erasure still needs a legal retention matrix. [Evidence](../04_Delivery/73_EV-065_deletion_admin_EV-055_corrections_evidence.md).

### Open: policy pages
Operator identity and contacts, grievance officer, retention periods, and removal of rejected and detached photo files are undecided. Idle rate-limit rows and unfinished uploads are removed by the worker. [Evidence](../04_Delivery/72_EV-076_policy_pages_evidence.md).

## Staging preparation (2026-12-23)

### Staging data
Staging holds fictional data and test addresses only, and its database is never reused or promoted. Records there are stored as real (`NODE_ENV=production`), so names start with `STAGING TEST`. Because there is no real data, the workspace flags covered by "Open: scope of the local-only exceptions" may be set on staging; that entry still applies to any service with real data.

### Staging host
EVONE runs in its own new project on the owner's existing Railway account, which is not on Pro. Outbound SMTP is blocked below Pro, so staging sends email over an HTTPS API.

### Proposed: Resend for transactional email (needs owner approval as a processor)
Sign-in codes and seller notices go through Resend's HTTPS API; SMTP remains for Railway Pro or another host. Resend processes recipient addresses and message text. The privacy page names it in draft wording, awaiting legal review. [Evidence](../04_Delivery/79_EV-074_email_api_evidence.md).

## Deferred features behind flags (2026-12-25)

### Owner decision
The owner asked to build everything left, including the tasks deferred on 2026-12-23 (EV-044–047, EV-051–054, EV-058–061, EV-071) and EV-085 ahead of ADR-013's "Expo later". Deferred web and API features are built behind flags that are off in every environment unless exactly `true` (`CHECKOUT_ENABLED`, `CHARGING_ENABLED`, `FINANCE_LEADS_ENABLED`), with fake or sandbox provider adapters only: no real provider calls, keys, accounts or partner data. Legal and partner wording is a marked draft. This does not change the pilot launch scope or close EV-006, EV-007 or EV-008. Do not set these flags on a service with real data until the owner decides otherwise. One exception to the switch: the payment webhook answers whenever payment values are configured, even with `CHECKOUT_ENABLED` off, so payments in flight still report; production accepts only a live provider with approved rules. Evidence: [checkout](../04_Delivery/82_EV-044_checkout_evidence.md), [charging](../04_Delivery/83_EV-051-054_charging_evidence.md), [finance](../04_Delivery/84_EV-058_061_finance_evidence.md), [mobile](../04_Delivery/81_EV-085_mobile_app_evidence.md).

### Deletion requests and finance data
Marking a deletion request completed now ends every finance consent and erases the contact details on finance requests, whether or not the finance flag is on. It is the only automatic erasure. If a request was already sent to a partner, tell the partner by the agreed channel.

## Batch 4 owner decisions (2026-12-28)

The owner accepted the suggested answers to the questions in [the batch 4 evidence](../04_Delivery/86_batch4_evidence.md). Recording a decision does not mean it is built, and none of this is legal advice.

### To build after PR #79 merges
- EV-022: published vehicles can be corrected and variants archived, with a second admin's approval, as articles are.
- EV-034: a seller receives at most 50 enquiries a day.
- EV-064: a person may edit only their display name.
- EV-062: keep the illustrated homepage picture, add no city waitlist, and bring PRD and UI_UX into line with the approved image.
- EV-072: a code email that failed to send does not count toward the sign-in code limit, provided a separate limit still caps send attempts.

Built by 2026-12-28: EV-034, EV-064 (both merged), EV-062 and EV-072. EV-022 corrections and archiving are built on a branch ([evidence](../04_Delivery/87_EV-022_catalogue_changes_evidence.md)); not yet merged.

Defaults applied to EV-022 until the owner says otherwise: editors (for models they published) and admins may propose; a variant with published or pending used listings cannot be archived; a model whose last variant is archived keeps its page; the correction note is internal. Open legal question: must anyone who relied on a wrong specification be told? No notification is built.

### Unchanged or deferred
- EV-017: only ADMIN has the limited audit view.
- CAT-02: no new-vehicle prices until someone supplies sourced, dated prices by city.
- EV-030: no photos on listing cards until a smaller copy is stored.
- EV-046: fulfilment and tracking wait for a supplier and courier; ordering stays off.
- EV-085: no mobile sign-in until after the pilot.
- CI covers the PostGIS and Redis tests, so no local or shared database is being provided.

### Still open: needs a lawyer
- EV-077: the current seller declaration wording is for testing only. A lawyer must approve it, including photo rights, before launch.
- EV-059 to EV-061 and EV-065: retention periods, erasure and encryption must be set before real finance data is collected.
