# EVONE — Master Implementation Task File

**Status key:** `[ ]` not started, `[~]` in progress (use `- [x]` when complete). EV-009, EV-010, EV-011, EV-012, EV-013, EV-015, EV-018, EV-021, EV-023, EV-024, EV-025 and EV-026 are verified locally and in hosted CI. EV-014 also passed hosted CI ([run](https://github.com/Srujanmirji/EV_ONE/actions/runs/41700672277)); EV-048 and EV-049 also passed [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41768218016); EV-019 remains in progress pending a live Sentry alert. Effort is relative: S ≤ 1–2 dev days; M 3–5; L 6–10+ (estimates, not commitments).

Task IDs reference the specs in `PRD.md`, `UI_UX.md`, `DATABASE.md`, `API_CONTRACT.md`. Dependencies are hard unless owner records an approved exception.

**Execution rule:** claim one task, create branch `feat/EV-###-slug`, record tests/screenshots/proof in PR, update this checklist and the decision log. Do not take a P1 task before its P0 dependency.


## Discovery (8 tasks)

- [ ] **EV-001** · P0 · S · **Interview 10 dealers and 15 buyers**  
  Depends: `-` · **Done when:** Interview notes and top 5 recurring pain points documented.
- [ ] **EV-002** · P0 · S · **Obtain permission for real seed listing inventory**  
  Depends: `-` · **Done when:** At least 20 seller-consented real listing leads documented or launch scope revised.
- [ ] **EV-003** · P0 · S · **Confirm domain brand and IP checks**  
  Depends: `-` · **Done when:** Brand decision and trademark risk review recorded.
  Licensing (2026-12-23): the repository is proprietary. Reference-image reuse rights, brand/domain and trademark review remain unresolved.
- [ ] **EV-004** · P0 · M · **Approve final UI reference and sitemap**  
  Depends: `-` · **Done when:** Desktop/mobile homepage and core screens signed off.
- [~] **EV-005** · P0 · S · **Agree authentication implementation model**
  Depends: `-` · **Done when:** Email sign-in, session verification and sign-out spike completed.
  Owner chose EVONE-owned auth using Better Auth for the development spike. Verify email code expiry and single-use, session cookies and revocation, and continuity of app-owned permissions. The local synthetic email flow, browser cookies and app-owned permission checks passed. Clerk has been removed from the web and API. Opt-in SMTP delivery passed against a local relay. Live email and production session acceptance remain open. [SMTP evidence](04_Delivery/45_EV-005_local_smtp_delivery_evidence.md). [Browser evidence](04_Delivery/40_EV-005_local_email_browser_evidence.md). [ADR-003](06_Reference/02_decision_register.md#adr-003--evone-owned-authentication).
  2026-12-23: production sign-in is supported behind `AUTH_ENABLED`, off by default, at `/login`; hosted acceptance open. [Evidence](04_Delivery/58_EV-005_live_signin_evidence.md).
- [ ] **EV-006** · P0 · M · **Validate charging data provider and map terms**  
  Depends: `-` · **Done when:** Coverage, pricing, caching and attribution permitted in writing.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
- [ ] **EV-007** · P0 · M · **Get legal assessment of finance/insurance lead model**  
  Depends: `-` · **Done when:** Partner contracts/approved wording and go/no-go documented.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
- [ ] **EV-008** · P0 · S · **Lock first-party accessories fulfillment process**  
  Depends: `-` · **Done when:** Stock ownership, shipping, returns and support rules approved.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**

## Foundation (12 tasks)

- [x] **EV-009** · P0 · S · **Create pnpm Turborepo monorepo**
  Depends: `EV-004` · **Done when:** apps and packages install/build under CI.
  Owner-approved prerequisite exception: accepted ADR-001 (2026-11-03); EV-004 stays open. Workspace/web preview implemented; frozen install, lint, formatting, strict typecheck, production build and 8 browser tests pass locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41651932287). [Files, commands and evidence](04_Delivery/08_EV-009_foundation_evidence.md).
- [x] **EV-010** · P0 · S · **Set lint, typecheck, format and unit tooling**
  Depends: `EV-009` · **Done when:** CI fails invalid types and formatting.
  Vitest added; `pnpm verify:gates` proves typecheck, format, lint and unit tests reject broken probes, and Node 24.18.0 is now enforced at install. Passes locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41655114949). [Files, commands and evidence](04_Delivery/09_EV-010_tooling_evidence.md).
- [x] **EV-011** · P0 · M · **Create Next.js web app shell and routes**
  Depends: `EV-009` · **Done when:** Nav/footer, basic SEO and responsive shell work.
  Header with mobile menu, footer, honest "not available yet" page per sitemap section, title template/descriptions/canonicals, robots.txt and sitemap.xml with indexing off until ADR-002; one registry (`apps/web/lib/site.ts`). 52 browser checks at four widths, mutation-tested; passing locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41669888052). Follows the planned sitemap; EV-004 sign-off still open. [Evidence](04_Delivery/16_EV-011_web_shell_evidence.md).
- [x] **EV-012** · P0 · M · **Create NestJS API and health endpoints**
  Depends: `EV-009` · **Done when:** Startup config, liveness and readiness tests pass.
  `apps/api` (NestJS 12, ESM) with Zod-validated startup config and `/api/v1/health/{live,ready}`; 18 unit and 2 built-process tests pass locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41657126777). Postgres and Redis readiness checks registered by EV-013/EV-014. [Files, commands and evidence](04_Delivery/10_EV-012_api_health_evidence.md).
- [x] **EV-013** · P0 · M · **Provision Postgres+PostGIS and migrations**
  Depends: `EV-012` · **Done when:** Migrations repeatable and rollback strategy documented.
  `packages/db` (Prisma 7.10.1 per accepted ADR-012) with PostGIS baseline, reviewed `down.sql`, confirm-guarded rollback and `db:migrate:verify` (repeat deploy, drift, catalog-checked rollback, redeploy) passing locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41660702823). Strategy in `DATABASE.md`; production host PostGIS/PITR unverified. [Evidence](04_Delivery/12_EV-013_database_evidence.md).
- [x] **EV-014** · P0 · S · **Provision Redis+BullMQ worker**
  Depends: `EV-012` · **Done when:** Queued test event handled with retries.
  Follow-up monitoring: private worker health routes, a persisted probe timestamp and distinct retry/terminal-failure events; [verification and scope](04_Delivery/33_EV-014_worker_monitoring_evidence.md). Separate NestJS worker entry in `apps/api` (shared build), BullMQ 6.5.4, Redis 8.10.3 local/CI services, validated private configuration and Redis API readiness. Real Redis tests prove transient retry recovery, three-attempt exhaustion, payload rejection and graceful drain; built-process tests prove job processing and SIGTERM. Locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41700672277) verified. [Evidence and limits](04_Delivery/21_EV-014_worker_evidence.md).
- [x] **EV-015** · P0 · M · **Build global design tokens and components**
  Depends: `EV-011` · **Done when:** Tokens, buttons, inputs, cards, modals, empty/error states.
  `@evone/ui`: UI_UX.md tokens, Button, TextField/SelectField/Checkbox, Card, native-dialog Modal, EmptyState/ErrorState/Skeleton; shell migrated; `/ui-kit` reference (noindex). axe WCAG 2.2 AA clean on every page at four widths; two real a11y defects fixed; mutation-tested. Muted text kept at `#596170` because the spec's `#747B87` fails AA. Passing locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41672655002). [Evidence](04_Delivery/17_EV-015_ui_evidence.md).
- [~] **EV-016** · P0 · M · **Integrate EVONE auth with API**
  Depends: `EV-005,EV-012` · **Done when:** Invalid, expired and revoked sessions are rejected server-side.
  **Owner-approved local-only prerequisite exception (2026-11-04):** implement/test while EV-005 live sign-in is pending; production auth stays disabled, neither task marked complete. Local Clerk guard and status-only `/auth/session` added with strict claims, bearer-only/no-store responses, public-route preservation and startup refusal for production/non-loopback enablement. [Hosted CI passed](https://github.com/Srujanmirji/EV_ONE/actions/runs/41774522945): 245 unit, 65 integration, 16 process and 216 browser checks (four expected skips). Historical Clerk spike evidence remains available. [Evidence](04_Delivery/27_EV-016_local_auth_evidence.md).
  EVONE cookie sessions now back all protected local routes and the generated API contract. Production acceptance remains open. Private media support is tracked under EV-020. [Workspace evidence](04_Delivery/41_EV-016_local_workspace_auth_evidence.md).
  2026-12-23: production sign-in is supported behind `AUTH_ENABLED`, off by default, at `/login`; hosted acceptance open. [Evidence](04_Delivery/58_EV-005_live_signin_evidence.md).
  2026-12-23: sign-in issuer, cookie, table, path and module names made permanent; `role:grant` and new `role:revoke` are audited. Hosted acceptance open. [Evidence](04_Delivery/69_EV-016_auth_names_evidence.md).
- [~] **EV-017** · P0 · M · **Implement scoped RBAC and audit middleware**
  Depends: `EV-016` · **Done when:** Cross-account and cross-dealer access blocked in tests.
  **Owner-approved local-only exception (2026-11-04):** proceed with scoped RBAC/audit while production auth stays disabled and live acceptance remains pending. Minimal identity/grant schema, transactional allow/deny audit, scope-read guard and typed endpoint implemented. [Hosted CI passed](https://github.com/Srujanmirji/EV_ONE/actions/runs/41839062086): native PostgreSQL migration/drift/rollback, 263 unit, 86 integration, 16 process and 216 browser checks (four expected skips). Live provider acceptance remains pending, so this task stays in progress. [Evidence](04_Delivery/28_EV-017_local_rbac_evidence.md).
  2026-12-23: production sign-in is supported behind `AUTH_ENABLED`, off by default, at `/login`; hosted acceptance open. [Evidence](04_Delivery/58_EV-005_live_signin_evidence.md).
- [x] **EV-018** · P0 · M · **Create contracts and SDK generation pipeline**
  Depends: `EV-012` · **Done when:** OpenAPI and TS SDK generated from validated schemas.
  `packages/contracts` (strict Zod → OpenAPI 3.1 `openapi.json`) and `packages/sdk` (generated types + `createEvoneClient`); `contract:check`, API route/schema contract test and SDK-driven API e2e all mutation-tested and passing locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41663040938). [Evidence](04_Delivery/13_EV-018_contracts_evidence.md).
- [~] **EV-019** · P0 · S · **Set up Sentry, structured logging, request IDs**
  Depends: `EV-012` · **Done when:** PII redaction and test alert confirmed.
  Local implementation: JSON logs with an allowlist, correlated HTTP request IDs, optional privacy-filtered Sentry SDK reporting for API/worker errors, fatal-process capture and a smoke command. Local ingestion, rejection, network failure, cleanup and privacy tests pass. User confirmed no Sentry project exists and authorized local implementation/testing; **leave in progress until a hosted issue and alert receipt are confirmed**. [Evidence and remaining acceptance](04_Delivery/22_EV-019_observability_evidence.md).
- [~] **EV-020** · P0 · S · **Configure R2 uploads and media validation**
  Depends: `EV-012` · **Done when:** Presigned uploads, type/size checks and access controls.
  **Owner authorized local implementation/testing with no R2 bucket (2026-11-04).** Private presign/complete/read routes, active owner grants, bounded image decoding/re-encoding, transactional media/audit storage and generated SDK implemented. Production media/auth remain disabled. [Hosted CI passed](https://github.com/Srujanmirji/EV_ONE/actions/runs/41846145951): 275 unit, 113 native integration, 16 process and 216 browser checks (four expected skips), including migration drift/rollback/reapply and concurrent completion. Real bucket privacy/signatures/CORS and live auth acceptance remain pending. No public publishing or malware-scan certification. [Evidence](04_Delivery/29_EV-020_local_media_evidence.md).
  The private seller photo flow now uses EVONE sessions in loopback fixture mode. Hosted R2 stays outside that mode. [Session media evidence](04_Delivery/42_EV-020_local_session_media_evidence.md).
  2026-12-23: `MEDIA_MODE=r2` and public photo serving implemented and tested against the local fixture; real bucket acceptance open. [Evidence](04_Delivery/60_EV-020_live_media_evidence.md).

## Catalogue (6 tasks)

- [x] **EV-021** · P0 · M · **Create brand/model/variant schema and seeds**
  Depends: `EV-013` · **Done when:** Schema supports source-referenced real specs.
  Catalogue tables with `spec_sources`; the database refuses to publish a stated spec without a reviewed https source (deferred triggers, 18 mutation-tested PostgreSQL integration tests). Fictional `DEMO` seed, never production. Passing locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41665429328). Deviations (computed coverage view instead of `data_status`; prices deferred; vehicle types to confirm) in `DATABASE.md`. [Evidence](04_Delivery/14_EV-021_catalogue_evidence.md).
- [~] **EV-022** · P0 · M · **Build catalogue editor forms and permissions**
  Depends: `EV-021` · **Done when:** Editors create drafts, admin approves publish.
  **Owner-approved local-only prerequisite exception (2026-11-04):** proceed using tested auth/RBAC while live Clerk acceptance remains pending; production auth stays disabled. New-entry drafts, owner edits/submission, separate-admin review/rejection, optimistic revisions and atomic demo publication with provenance/audit implemented. [Hosted CI passed](https://github.com/Srujanmirji/EV_ONE/actions/runs/41964485433): 292 unit, 159 native integration, 16 process and 220 browser checks (four expected skips), plus PostgreSQL/PostGIS migration drift/rollback/reapply. Live Clerk acceptance remains pending; task stays in progress. [Evidence](04_Delivery/31_EV-022_catalogue_editor_evidence.md).
  2026-12-23: records created with `NODE_ENV=production` are real (`is_demo = false`); hosted acceptance open. [Evidence](04_Delivery/59_EV-028_real_records_evidence.md).
  2026-12-27: Clerk was removed (ADR-003); the pending live Clerk acceptance is now hosted sign-in acceptance.
  2026-12-28: correcting a published vehicle and archiving a variant, approved by a second admin, built; hosted acceptance open. [Evidence](04_Delivery/87_EV-022_catalogue_changes_evidence.md).
- [x] **EV-023** · P0 · M · **Implement catalogue read endpoints**
  Depends: `EV-021,EV-018` · **Done when:** Pagination, published-only and schema contract tests.
  `GET /brands`, `/models` (keyset pagination on name+id), `/brands/{brandSlug}/models/{modelSlug}`, `/variants/{id}` with reviewed provenance; published-only and demo-hidden-in-production; contract test covers every documented status. Mutation-tested; passing locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41668025897). Path and sort deviations in `API_CONTRACT.md`. [Evidence](04_Delivery/15_EV-023_catalogue_api_evidence.md).
- [x] **EV-024** · P0 · M · **Build EV catalogue listing UI**
  Depends: `EV-015,EV-023` · **Done when:** Responsive filters and source-aware cards.
  `/evs`: server-rendered via SDK; URL-persistent GET filters (sidebar, bottom sheet on mobile); cards with battery, range per test standard, "Not stated", demo label and reviewed-source count/date (additive API `specSummary`); loading/empty/invalid/unavailable states; 12-per-page pagination. Browser tests against real API + PostgreSQL at four widths with axe; mutation-tested; passing locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41676438270). [Evidence](04_Delivery/18_EV-024_catalogue_ui_evidence.md).
- [x] **EV-025** · P0 · M · **Build EV detail and variant page**
  Depends: `EV-023` · **Done when:** Correct spec units, source-date, gallery and unknown states.
  `/evs/[brand]/[model]` and `/evs/[brand]/[model]/[variant]`: specs with units, test standard in full, per-value reviewed source with effective/checked dates, "Not stated" unknowns, real 404s (soft-404 defect fixed). Accessible `Gallery` component built and tested; **vehicle pages show its empty state because no licensed photos or media pipeline exist yet (EV-020, AGENTS rules 6/9; owner agreed)**. Passing locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41680514294). [Evidence](04_Delivery/19_EV-025_detail_evidence.md).
- [x] **EV-026** · P0 · S · **Build compare 2–3 EV variants**
  Depends: `EV-025` · **Done when:** Missing fields handled; mobile comparison usable.
  API `GET /compare` (2–3 distinct, ordered, all-or-nothing 404) and `/compare` page: shareable URL, "—"/"Not stated" unknowns, differences view, mixed-test-standard warning, add-to-comparison tray; table scrolls inside a focusable region on phones without page overflow (real overflow defect fixed, mutation-tested). Passing locally and in [hosted CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41684765959). [Evidence](04_Delivery/20_EV-026_compare_evidence.md).

## Marketplace (12 tasks)

- [~] **EV-027** · P0 · M · **Create listings/media/review schema**
  Depends: `EV-021,EV-017` · **Done when:** State transitions and ownership constraints enforced.
  **Owner-approved local-only exception (2026-11-05):** implement/test the schema with production auth disabled and no public listings/live media integration. Individual-owner listings, private READY-media links, versioned lifecycle, separate moderator reviews and immutable redacted history implemented. Local native PostgreSQL passes 16 new cases, 175 full integration checks and five migration/drift/rollback checks; [hosted CI passed](https://github.com/Srujanmirji/EV_ONE/actions/runs/41971163719). Live auth acceptance remains pending, so this task stays in progress. No public listing UI/API, dealer membership, badges or checkout is enabled. [Evidence](04_Delivery/32_EV-027_listing_schema_evidence.md).
  2026-12-27: public listing reads (`GET /listings`, `/used-evs`) have since been built (EV-029, EV-030); the dealer, badge-admin and checkout workspaces are behind flags, off by default in production.
- [~] **EV-028** · P0 · L · **Build sell-your-EV multi-step form**
  Depends: `EV-027,EV-020` · **Done when:** Draft, autosave, image upload, preview, submit flow.
  **Owner-approved local-only prerequisite exception (2026-11-15):** implement and verify the local-only `/sell` 9-step wizard, owner-only listing writer API, contracts/SDK and preference/audit migration while EV-027 and EV-020 await live Clerk/R2 acceptance. Production auth and `/sell` wizard remain disabled in production (`/sell` shows the ComingSoon page; `/sell/api/*` returns 404). [Hosted CI passed](https://github.com/Srujanmirji/EV_ONE/actions/runs/43685509068). Live Clerk sign-in/session and live R2 bucket acceptance remain pending, so this task stays in progress. [Evidence](04_Delivery/34_EV-028_sell_wizard_evidence.md).
  2026-12-23: records created with `NODE_ENV=production` are real (`is_demo = false`); hosted acceptance open. [Evidence](04_Delivery/59_EV-028_real_records_evidence.md).
  2026-12-27: Clerk was removed (ADR-003); the pending live Clerk acceptance is now hosted sign-in acceptance. `/sell` is no longer fixed off in production: it needs `LOCAL_SELL_ENABLED=true` with sign-in.
- [~] **EV-029** · P0 · M · **Implement listing search/filter API**
  Depends: `EV-027` · **Done when:** URL filters/cursor pagination/secure published reads.
  **Owner-approved local-only prerequisite exception (2026-11-15):** implement and verify `GET /listings` (URL filters, `PRICE_ASC`/`PRICE_DESC`/`YEAR_DESC`/`ODOMETER_ASC` keyset pagination) and `GET /used-evs/{slug}` (published detail with reviewed provenance and photo metadata), contracts/SDK, unit tests and PostgreSQL integration/contract tests while EV-027 awaits live Clerk acceptance. Published demo listings are returned only outside production, inactive/suspended sellers are hidden, and private seller/storage fields are excluded. [Hosted CI passed](https://github.com/Srujanmirji/EV_ONE/actions/runs/43689797802). Live Clerk acceptance for EV-027 remains pending, so this task stays in progress. [Evidence](04_Delivery/35_EV-029_listing_search_api_evidence.md).
  2026-12-27: Clerk was removed (ADR-003); the pending live Clerk acceptance for EV-027 is now hosted sign-in acceptance.
- [~] **EV-030** · P0 · L · **Build used EV listing/search screens**
  Depends: `EV-029,EV-015` · **Done when:** Desktop sidebar, mobile sheet, states and sorting.
  **Owner-approved local-only prerequisite exception (2026-11-15):** implement and verify `/used-evs` (`UX-02`) with desktop filter/sort sidebar, mobile bottom sheet, URL-persistent GET filters (`sort`, `brandSlug`, `vehicleType`, `city`, `maxPriceInr`, `minYear`, `maxOdometerKm`), 12-per-page keyset pagination, loading/empty/invalid/unavailable states, and truthful cards (`Demo data`, `Individual seller`, `Enquiry only`, sourced battery/range with test standard) while EV-029/EV-027 await live Clerk acceptance. Live Clerk acceptance remains pending, so this task stays in progress. [Evidence](04_Delivery/36_EV-030_used_ev_search_ui_evidence.md).
  2026-12-27: Clerk was removed (ADR-003); the pending live Clerk acceptance is now hosted sign-in acceptance.
- [~] **EV-031** · P0 · M · **Build used EV detail screen**
  Depends: `EV-029` · **Done when:** Gallery, sourced specs, price, seller and contact CTA.
  Built locally, including synthetic photo previews. Photo delivery and EV-029 acceptance remain open. [Evidence](04_Delivery/37_EV-031_used_ev_detail_evidence.md). [Preview evidence](04_Delivery/38_EV-031_local_photo_preview_evidence.md).
  2026-12-23: photo delivery for publicly visible listings built; real bucket acceptance open. [Evidence](04_Delivery/60_EV-020_live_media_evidence.md).
- [~] **EV-032** · P0 · M · **Build admin review queue**
  Depends: `EV-028,EV-017` · **Done when:** Approve/reject reason and immutable moderation audit.
  **Owner-approved local-only prerequisite exception (2026-12-16):** moderation API and `/admin/listings` queue implemented and verified locally; production stays disabled. Moderator photo previews and live auth/RBAC acceptance remain open. [Evidence](04_Delivery/46_EV-032_admin_review_queue_evidence.md).
  2026-12-23: moderator photo previews built; hosted acceptance open. [Evidence](04_Delivery/60_EV-020_live_media_evidence.md).
  2026-12-27: `/admin/listings` can be enabled in production with `LISTING_REVIEW_ENABLED=true` and sign-in; hosted acceptance open.
- [~] **EV-033** · P0 · S · **Implement badge evidence and expiry rules**  
  Depends: `EV-032` · **Done when:** No badge without approved verification record.
  2026-12-23: two-person badge evidence API and `/admin/verifications` built, off by default; no real partner, hosted acceptance open. [Evidence](04_Delivery/65_EV-033_badge_admin_evidence.md).
  Local-only exception (2026-12-16). [Local evidence](04_Delivery/47_EV-033_badge_evidence.md).
- [~] **EV-034** · P0 · M · **Build enquiry capture/status/anti-spam**  
  Depends: `EV-031,EV-017` · **Done when:** Consent and seller notification; flood tests pass.
  2026-12-23: Redis write rate limits and seller email notices built (notices off by default); real client addresses and live SMTP unverified. [Rate limit evidence](04_Delivery/61_EV-034_rate_limits_evidence.md). [Email evidence](04_Delivery/62_EV-034_email_notices_evidence.md).
  Local-only exception (2026-12-16). [Local evidence](04_Delivery/48_EV-034_enquiries_evidence.md).
- [~] **EV-035** · P0 · S · **Build saved vehicles and seller lead inbox**  
  Depends: `EV-034` · **Done when:** Only owner/dealer scoped leads visible.
  2026-12-23: the buyer's verified account email replaces the phone number for new enquiries (consent `v2`); hosted acceptance open. [Evidence](04_Delivery/62_EV-034_email_notices_evidence.md).
  Local-only exception (2026-12-16). [Local evidence](04_Delivery/49_EV-035_saved_and_leads_evidence.md).
- [~] **EV-036** · P0 · S · **Build seller and verified dealer profiles**  
  Depends: `EV-032` · **Done when:** Claims and seller type accurately displayed.
  2026-12-23: dealer application and admin review built; no staffed verification process or approved badge wording yet. [Evidence](04_Delivery/66_EV-066_dealers_evidence.md).
  Local-only exception (2026-12-16). [Local evidence](04_Delivery/50_EV-036_seller_profiles_evidence.md).
- [~] **EV-037** · P0 · S · **Build my listings edit/archive/mark sold**  
  Depends: `EV-028` · **Done when:** State changes authorized and tracked.
  Local-only exception (2026-12-16). [Local evidence](04_Delivery/51_EV-037_my_listings_evidence.md).
- [~] **EV-038** · P1 · L · **Add independent battery inspection partner process**  
  Depends: `EV-033` · **Done when:** Signed report provenance and expiration verified.
  2026-12-23: two-person badge evidence API and `/admin/verifications` built, off by default; no real partner, hosted acceptance open. [Evidence](04_Delivery/65_EV-033_badge_admin_evidence.md).
  Local-only exception (2026-12-16). [Local evidence](04_Delivery/52_EV-038_inspection_provenance_evidence.md).

## Commerce (9 tasks)

- [~] **EV-039** · P0 · M · **Create product/inventory/catalogue schema**  
  Depends: `EV-013,EV-017` · **Done when:** Nonnegative stock, compatibility status represented.
  Local-only exception (2026-12-16). [Local evidence](04_Delivery/53_EV-039_product_schema_evidence.md).
- [~] **EV-040** · P0 · M · **Build product CMS and inventory admin**  
  Depends: `EV-039` · **Done when:** Price, stock, media and compatibility editable.
  2026-12-23: records created with `NODE_ENV=production` are real (`is_demo = false`); hosted acceptance open. [Evidence](04_Delivery/59_EV-028_real_records_evidence.md).
  Local-only exception (2026-12-16). [Local evidence](04_Delivery/54_EV-040_product_admin_evidence.md).
- [~] **EV-041** · P0 · M · **Build accessories category/product pages**  
  Depends: `EV-039,EV-015` · **Done when:** Vehicle filters and no false compatibility claims.
  Local-only exception (2026-12-16). [Local evidence](04_Delivery/55_EV-041_accessories_pages_evidence.md).
- [~] **EV-042** · P0 · S · **Build product detail and compatibility checker**  
  Depends: `EV-041` · **Done when:** CONFIRMED/UNCONFIRMED/INCOMPATIBLE distinctly labeled.
  Local-only exception (2026-12-16). [Local evidence](04_Delivery/56_EV-042_product_detail_evidence.md).
- [~] **EV-043** · P0 · M · **Build cart and persisted user cart**  
  Depends: `EV-039,EV-016` · **Done when:** Server validates stock and recalculates totals.
  Local-only exception (2026-12-16). [Local evidence](04_Delivery/57_EV-043_cart_evidence.md).
- [~] **EV-044** · P0 · M · **Build checkout address/shipping/tax quote**  
  Depends: `EV-043,EV-008` · **Done when:** Total shown before payment and persisted snapshot.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `CHECKOUT_ENABLED=true`; local and sandbox only, fake payment provider, draft rules (EV-008). Go-live blocker: extra or mismatched payments cannot be refunded in the app. No hosted evidence. [Evidence](04_Delivery/82_EV-044_checkout_evidence.md).
- [~] **EV-045** · P0 · L · **Integrate Razorpay order/payment webhook**  
  Depends: `EV-044` · **Done when:** Signature, amount, currency and replay tests pass.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `CHECKOUT_ENABLED=true`; local and sandbox only, fake payment provider, draft rules (EV-008). Go-live blocker: extra or mismatched payments cannot be refunded in the app. No hosted evidence. [Evidence](04_Delivery/82_EV-044_checkout_evidence.md).
  2026-12-27: `/payments/webhook` is not behind `CHECKOUT_ENABLED`; it answers whenever the payment configuration is complete and valid. The Razorpay adapter has never been run against Razorpay, sandbox included.
- [~] **EV-046** · P0 · M · **Build order history/status/email**  
  Depends: `EV-045` · **Done when:** Only trusted payments show paid; customer sees status.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `CHECKOUT_ENABLED=true`; local and sandbox only, fake payment provider, draft rules (EV-008). Go-live blocker: extra or mismatched payments cannot be refunded in the app. No hosted evidence. [Evidence](04_Delivery/82_EV-044_checkout_evidence.md).
- [~] **EV-047** · P0 · M · **Implement refunds/cancellations admin flow**  
  Depends: `EV-046` · **Done when:** Reconciliation and role approvals recorded.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `CHECKOUT_ENABLED=true`; local and sandbox only, fake payment provider, draft rules (EV-008). Go-live blocker: extra or mismatched payments cannot be refunded in the app. No hosted evidence. [Evidence](04_Delivery/82_EV-044_checkout_evidence.md).

## Savings (3 tasks)

- [x] **EV-048** · P0 · S · **Implement exact EV energy savings formula**
  Depends: `EV-018` · **Done when:** Golden tests and realistic validation bounds pass.
  BigInt rational engine with strict shared input schema, one-time half-away paise rounding, independently computed annual costs/savings and unrounded payback. Stateless POST endpoint, OpenAPI JSON-body support and generated SDK. Locally verified: golden/negative/zero/tiny-savings tests, boundary contracts and real SDK→HTTP validation. [Hosted CI passed](https://github.com/Srujanmirji/EV_ONE/actions/runs/41767123619). [Evidence](04_Delivery/23_EV-048_savings_evidence.md).
- [x] **EV-049** · P0 · M · **Build calculator UI/results/chart**
  Depends: `EV-048,EV-015` · **Done when:** Units, caveats and inputs accessible on mobile.
  Working `/calculator`: server-action/SDK integration, explicit units and optional rupee premium, cost chart, monthly/yearly amounts, loading/empty/error/negative/zero states, preserved values and keyboard focus. Illustrative example is labeled. 40 local browser checks pass at 375/768/1280/1920, axe clean in tested states; polish fixed focus/header overlap and shared control-boundary contrast. [Hosted CI passed](https://github.com/Srujanmirji/EV_ONE/actions/runs/41768218016) after fixing a submission/focus race. [Evidence](04_Delivery/24_EV-049_calculator_evidence.md).
- [x] **EV-050** · P0 · S · **Build homepage savings teaser**
  Depends: `EV-049` · **Done when:** No fake guarantee; links to calculator.
  Compact graphite homepage teaser, explicit energy-only exclusions and no guaranteed savings; keyboard-accessible CTA opens the blank calculator. 16 browser checks pass at four widths, including homepage axe; build, lint, typecheck and web unit tests pass. Locally verified; [hosted CI passed](https://github.com/Srujanmirji/EV_ONE/actions/runs/41769516354): 153 unit, 63 integration, 13 process and 212 browser checks (four expected skips). [Evidence](04_Delivery/25_EV-050_home_teaser_evidence.md).

## Charging (4 tasks)

- [~] **EV-051** · P0 · M · **Implement licensed charger data adapter**  
  Depends: `EV-006,EV-018` · **Done when:** Source, update time, unknown status preserved.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `CHARGING_ENABLED=true`; fictional DEMO data; licensed source and map open. No hosted evidence. [Evidence](04_Delivery/83_EV-051-054_charging_evidence.md).
- [~] **EV-052** · P0 · M · **Create charging map/list and filters**  
  Depends: `EV-051` · **Done when:** Map/list parity, error/degraded states and attribution.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `CHARGING_ENABLED=true`; fictional DEMO data; licensed source and map open. No hosted evidence. [Evidence](04_Delivery/83_EV-051-054_charging_evidence.md).
- [~] **EV-053** · P0 · S · **Build charger detail screen**  
  Depends: `EV-052` · **Done when:** Connectors, kW, last updated, navigate CTA.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `CHARGING_ENABLED=true`; fictional DEMO data; licensed source and map open. No hosted evidence. [Evidence](04_Delivery/83_EV-051-054_charging_evidence.md).
- [~] **EV-054** · P0 · S · **Build user station error reports**  
  Depends: `EV-052` · **Done when:** Spam limited and admin triage possible.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `CHARGING_ENABLED=true`; fictional DEMO data; licensed source and map open. No hosted evidence. [Evidence](04_Delivery/83_EV-051-054_charging_evidence.md).

## Editorial (3 tasks)

- [~] **EV-055** · P0 · M · **Create article drafts/publish workflow**  
  Depends: `EV-017` · **Done when:** Roles, preview, revision and citation fields work.
  2026-12-23: editorial workflow and `/news` implemented; works under development or production sign-in; hosted acceptance open. EV-057 content is untouched. [Evidence](04_Delivery/64_EV-055_articles_evidence.md).
  2026-12-23: published articles can be corrected in place after a different admin approves; browser checks open. [Evidence](04_Delivery/73_EV-065_deletion_admin_EV-055_corrections_evidence.md).
  2026-12-27: a browser journey now covers article corrections in the CI `journeys` job.
- [~] **EV-056** · P0 · M · **Build journal and article screens**  
  Depends: `EV-055,EV-015` · **Done when:** Responsive editorial layout, metadata and SEO.
  2026-12-23: editorial workflow and `/news` implemented; works under development or production sign-in; hosted acceptance open. EV-057 content is untouched. [Evidence](04_Delivery/64_EV-055_articles_evidence.md).
- [ ] **EV-057** · P0 · S · **Curate launch content editorially**  
  Depends: `EV-056` · **Done when:** ≥8 genuine attributed useful articles; no fictional reviews.
  2026-12-25: eight sourced drafts in `05_Operations/articles/`; editorial review and publishing open. [Evidence](04_Delivery/85_batch3_docs_content_evidence.md).
  2026-12-27: sources rechecked and six drafts corrected or better sourced; nine Press Information Bureau releases still need a person to open them, and nothing is published.

## Finance (4 tasks)

- [~] **EV-058** · P0 · S · **Build EMI calculator and tests**  
  Depends: `EV-007,EV-018` · **Done when:** Zero-interest edge and rounding validated.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `FINANCE_LEADS_ENABLED=true`; fake partner only; blocked from release by EV-007. No hosted evidence. [Evidence](04_Delivery/84_EV-058_061_finance_evidence.md).
- [~] **EV-059** · P0 · M · **Build separate loan/insurance lead forms**  
  Depends: `EV-058,EV-017` · **Done when:** Purpose/partner consent explicit and logged.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `FINANCE_LEADS_ENABLED=true`; fake partner only; blocked from release by EV-007. No hosted evidence. [Evidence](04_Delivery/84_EV-058_061_finance_evidence.md).
- [~] **EV-060** · P0 · M · **Implement partner lead dispatch queue**  
  Depends: `EV-059,EV-014` · **Done when:** Only approved partner and valid consent; retries audited.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `FINANCE_LEADS_ENABLED=true`; fake partner only; blocked from release by EV-007. No hosted evidence. [Evidence](04_Delivery/84_EV-058_061_finance_evidence.md).
- [~] **EV-061** · P0 · S · **Create admin finance queue with restricted views**  
  Depends: `EV-060` · **Done when:** Only assigned authorized staff see PII.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `FINANCE_LEADS_ENABLED=true`; fake partner only; blocked from release by EV-007. No hosted evidence. [Evidence](04_Delivery/84_EV-058_061_finance_evidence.md).

## Home (2 tasks)

- [~] **EV-062** · P0 · M · **Build cinematic homepage/search/shortcuts**  
  Depends: `EV-015,EV-030,EV-025` · **Done when:** Matches approved reference, no fake metrics.
  2026-12-23: homepage and search built locally; owner acceptance of the no-photo hero open. [Evidence](04_Delivery/75_EV-062_homepage_evidence.md).
- [~] **EV-063** · P0 · M · **Build curated previews/CTAs**  
  Depends: `EV-062,EV-041,EV-050,EV-056` · **Done when:** Hierarchy preserved; modules navigate correctly.
  2026-12-23: used, new, accessories and news previews and CTAs built; charging and finance omitted (deferred). [Evidence](04_Delivery/75_EV-062_homepage_evidence.md).

## Accounts (2 tasks)

- [~] **EV-064** · P0 · M · **Build buyer/seller account dashboard**  
  Depends: `EV-016,EV-035` · **Done when:** Favourites, enquiries, orders and settings work.
  2026-12-23: `/account` built, off unless `ACCOUNT_ENABLED=true` with sign-in. Orders and profile settings are not built. [Evidence](04_Delivery/67_EV-064_account_privacy_evidence.md).
  2026-12-27: an orders page now exists at `/orders`, off unless `CHECKOUT_ENABLED=true` with sign-in; `/account` links to it under the same condition. Profile settings are still not built.
  2026-12-28: an optional display name can be changed on `/account`; no other profile setting exists.
- [~] **EV-065** · P0 · S · **Build consent, privacy and deletion request UI**  
  Depends: `EV-016` · **Done when:** Revocation and export path documented/tested.
  2026-12-23: consent withdrawal, data export and deletion request built. Retention periods and erasure need legal input; nothing is deleted. [Evidence](04_Delivery/67_EV-064_account_privacy_evidence.md).
  2026-12-23: admin deletion-request queue at `/admin/deletion-requests`, off unless `DELETION_ADMIN_ENABLED=true` with sign-in; it erases nothing. [Evidence](04_Delivery/73_EV-065_deletion_admin_EV-055_corrections_evidence.md).
  2026-12-27: completing a deletion request now ends finance consents and erases the stored finance enquiry details; other account data is not erased.

## Dealer (2 tasks)

- [~] **EV-066** · P0 · M · **Create dealer membership and staff authorization**  
  Depends: `EV-036,EV-017` · **Done when:** Cross-dealer access denied in automated tests.
  2026-12-23: implemented and tested with fictional data, off unless `DEALERS_ENABLED=true` with sign-in; browser checks and hosted acceptance open. [Evidence](04_Delivery/66_EV-066_dealers_evidence.md).
  2026-12-27: a dealer browser journey (apply, approval, listing, mark sold) runs in the CI `journeys` job; hosted acceptance open.
- [~] **EV-067** · P0 · M · **Build dealer inventory and leads console**  
  Depends: `EV-066` · **Done when:** Scoped CRUD and statuses working.
  2026-12-23: implemented and tested with fictional data, off unless `DEALERS_ENABLED=true` with sign-in; browser checks and hosted acceptance open. [Evidence](04_Delivery/66_EV-066_dealers_evidence.md).
  2026-12-27: the dealer browser journey opens the inventory, Leads and Team views and marks a listing sold, in the CI `journeys` job; hosted acceptance open.

## Quality (6 tasks)

- [~] **EV-068** · P0 · M · **Run accessibility audits on all P0 flows**  
  Depends: `EV-063` · **Done when:** Keyboard, contrast, errors and screen reader QA signed.
  2026-12-23: Automated checks extended to the wizard, admin pages and gallery (evidence 74). Screen reader QA outstanding.
- [~] **EV-069** · P0 · M · **Run SEO, perf and image checks**  
  Depends: `EV-063` · **Done when:** Canonical/meta/sitemap and CWV results documented.
  2026-12-23: Lab performance recorded; font-swap layout shift fixed in two labs only: macOS Chromium (Arial fallbacks) and one Android emulator (API 37, Chrome 159, Roboto fallbacks; under an emulated 375px viewport model detail 0.182 to 0, used-EV detail 0.256 to 0; home at the native 426px 0.139 to 0). Physical and OEM phones, older Android and Safari untested; field CWV needs hosting (evidence 74).
  2026-12-25: /news and /calculator layout shift at 1280px fixed in the lab; calculator hint still shifts 0.004 at 375px. [Evidence](04_Delivery/80_EV-069_EV-055_leftovers_evidence.md).
- [~] **EV-070** · P0 · M · **Run privacy, auth, CSRF and security checks**  
  Depends: `-` · **Done when:** No critical/high severity issue unresolved.
  2026-12-23: source and dependency audit done, no open critical or high finding; API workspace flags added. Hosted checks (headers, TLS, proxy hops) remain for staging. [Evidence](04_Delivery/70_EV-070_security_evidence.md). [API flags](04_Delivery/68_EV-070_api_flags_evidence.md).
- [~] **EV-071** · P0 · M · **Test payment webhook retries/refunds/reconciliation**  
  Depends: `EV-045` · **Done when:** Duplicate events do not duplicate fulfilment.
  **Deferred until after the pilot launch (owner decision 2026-12-23).**
  2026-12-25: built on the owner's decision, off unless `CHECKOUT_ENABLED=true`; local and sandbox only, fake payment provider, draft rules (EV-008). Go-live blocker: extra or mismatched payments cannot be refunded in the app. No hosted evidence. [Evidence](04_Delivery/82_EV-044_checkout_evidence.md).
- [~] **EV-072** · P0 · M · **Test external service outage states**  
  Depends: `EV-020,EV-034` · **Done when:** Email and storage outages fail gracefully.
  2026-12-23: email, storage, Redis and API outages handled and tested locally; not yet exercised on staging. [Evidence](04_Delivery/71_EV-072_outage_evidence.md).
- [~] **EV-073** · P0 · M · **End-to-end buyer/seller/dealer/admin UAT**  
  Depends: `EV-067` · **Done when:** Complete flows pass using safe non-production fixtures.
  2026-12-23: Automated local journeys added (evidence 74). Acceptance needs EV-067 and a UAT run on staging.

## Launch (5 tasks)

- [~] **EV-074** · P0 · M · **Provision production/staging with secrets and domains**  
  Depends: `EV-073` · **Done when:** Separate env, SSL, scoped secrets and observability.
  2026-12-23: staging configuration and [runbook](04_Delivery/63_EV-074_staging_runbook.md) ready; nothing deployed and the image has not been built. [Evidence](04_Delivery/63_EV-074_staging_config_evidence.md).
  2026-12-23: staging preparation integrated, nothing deployed: [owner guide](04_Delivery/78_EV-074_owner_setup_guide.md), [rehearsal](04_Delivery/76_EV-074_rehearsal_evidence.md), read-only smoke script (`scripts/staging-smoke.mjs`) and [acceptance checklist](04_Delivery/77_EV-074_staging_acceptance_checklist.md). Resend HTTPS email transport built and tested with a fake; account, domain and live send pending ([evidence](04_Delivery/79_EV-074_email_api_evidence.md)). Staging uses fictional data only.
  2026-12-27: CI now builds the API/worker image and runs the release step, API and worker from it; nothing is deployed.
- [ ] **EV-075** · P0 · S · **Verify backups and restore drill**  
  Depends: `EV-074` · **Done when:** Recoverable staging backup demonstrated.
  2026-12-23: backup and restore-verify scripts and [runbook](04_Delivery/71_EV-075_backup_restore_runbook.md) ready, local drill only; staging drill open.
  2026-12-25: local drill repeated, partial-file bug in `backup.sh` fixed; staging drill open. [Evidence](04_Delivery/85_batch3_docs_content_evidence.md).
- [ ] **EV-076** · P0 · S · **Publish terms/privacy/support pages**  
  Depends: `EV-074` · **Done when:** Legal sign-off, correct contact and policies.
  2026-12-23: draft pages prepared (noindex); awaiting legal review and contact details. [Evidence](04_Delivery/72_EV-076_policy_pages_evidence.md).
  2026-12-25: policy drafts in `05_Operations/policies/`; legal sign-off and company details open. [Evidence](04_Delivery/85_batch3_docs_content_evidence.md).
- [ ] **EV-077** · P0 · S · **Seed permissioned live content and audit claims**  
  Depends: `EV-002,EV-073` · **Done when:** No fake seller or ratings; listing source recorded.
- [ ] **EV-078** · P0 · S · **Go/no-go review and pilot release**  
  Depends: `EV-075,EV-076,EV-077` · **Done when:** Owner signoff and rollback runbook ready.

## Pilot (2 tasks)

- [ ] **EV-079** · P0 · M · **Track pilot KPIs and response times weekly**  
  Depends: `EV-078` · **Done when:** Dashboard includes supply, lead quality and complaints.
- [ ] **EV-080** · P0 · M · **Run 20-user usability and trust review**  
  Depends: `EV-079` · **Done when:** Findings prioritized and shipped to backlog.

## Scale (7 tasks)

- [ ] **EV-081** · P1 · M · **Pilot dealer subscriptions and pricing**  
  Depends: `EV-079` · **Done when:** Business metrics and refund policy evaluated.
- [ ] **EV-082** · P1 · L · **Add independent battery diagnostics pipeline**  
  Depends: `EV-079` · **Done when:** Partner QA and claims policy signed.
- [ ] **EV-083** · P1 · L · **Add operator-backed near-real-time charger status**  
  Depends: `EV-052` · **Done when:** Contracts, freshness SLA and fallback monitored.
- [ ] **EV-084** · P1 · M · **Dealer CSV bulk inventory import**  
  Depends: `EV-067` · **Done when:** Validation, duplicate checks, import summary.
- [~] **EV-085** · P1 · L · **Build mobile Expo app with shared SDK**  
  Depends: `EV-079` · **Done when:** Core buyer flows and auth accepted by QA.
  2026-12-25: public buyer flows built in `apps/mobile`, never run on a device or simulator; native sign-in, enquiry and store setup open. [Evidence](04_Delivery/81_EV-085_mobile_app_evidence.md).
- [ ] **EV-086** · P2 · L · **Explore third-party accessory marketplace**  
  Depends: `EV-079` · **Done when:** Operational/legal feasibility before payout build.
- [ ] **EV-087** · P2 · M · **Explore owner garage and reminders**  
  Depends: `EV-079` · **Done when:** Validated demand and privacy first.

## Release blocking tasks
All relevant P0 tasks EV-001 through EV-078 must pass for release, subject to explicit scope cuts. The pilot launch excludes EV-006–008, EV-044–047, EV-051–054, EV-058–061 and EV-071 (2026-12-23), leaving 61 launch tasks. The 2026-12-25 decision builds the excluded features behind off-by-default flags; it does not add them to the launch scope. EV-079 and EV-080 are **post-launch pilot** tasks; P1/P2 scale tasks are later. Discovery legal/provider gates cannot be deferred without feature removal.

## Current progress
Recounted from the checkboxes above on 2026-12-25.
- Total: **87 tasks** across 16 phases.
- Completed `[x]`: **16 / 87** (18.4% by task count): EV-009, EV-010, EV-011, EV-012, EV-013, EV-014, EV-015, EV-018, EV-021, EV-023, EV-024, EV-025, EV-026, EV-048, EV-049, EV-050.
- In progress `[~]`: **51**: EV-005, EV-016, EV-017, EV-019, EV-020, EV-022, EV-027, EV-028, EV-029, EV-030, EV-031, EV-032, EV-033, EV-034, EV-035, EV-036, EV-037, EV-038, EV-039, EV-040, EV-041, EV-042, EV-043, EV-044, EV-045, EV-046, EV-047, EV-051, EV-052, EV-053, EV-054, EV-055, EV-056, EV-058, EV-059, EV-060, EV-061, EV-062, EV-063, EV-064, EV-065, EV-066, EV-067, EV-068, EV-069, EV-070, EV-071, EV-072, EV-073, EV-074, EV-085. None of these has hosted acceptance. EV-019 still needs a live Sentry project and alert confirmation.
- Not started `[ ]`: **20**.
- Not complete: **71 tasks**. Task count is not an estimate of remaining effort.
- By phase: Discovery: **0 / 8** done, 1 in progress, Foundation: **8 / 12** done, 4 in progress, Catalogue: **5 / 6** done, 1 in progress, Marketplace: **0 / 12** done, 12 in progress, Commerce: **0 / 9** done, 9 in progress, Savings: **3 / 3** done, 0 in progress, Charging: **0 / 4** done, 4 in progress, Editorial: **0 / 3** done, 2 in progress, Finance: **0 / 4** done, 4 in progress, Home: **0 / 2** done, 2 in progress, Accounts: **0 / 2** done, 2 in progress, Dealer: **0 / 2** done, 2 in progress, Quality: **0 / 6** done, 6 in progress, Launch: **0 / 5** done, 1 in progress, Scale: **0 / 7** done, 1 in progress. Nothing started: Pilot.
- Local-only and prerequisite exceptions are recorded per task above and in `06_Reference/02_decision_register.md`.
- Discovery EV-001–EV-008 remains open; EV-004 was not completed by the scaffold exception.

## When something changes
Update PRD acceptance criteria → screen spec → database/API contract → impacted task dependencies → tests. Maintain one source of truth; never implement a design-only assumption as backend truth.
