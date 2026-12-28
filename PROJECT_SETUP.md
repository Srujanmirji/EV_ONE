# Engineer Kickoff — From Planning Files to Running Repository

## EV-009 local foundation

The runnable workspace is now this directory; do not create a nested `evone` folder. Use Node `24.18.0` and pnpm `11.20.0`. The API needs PostgreSQL with PostGIS and Redis; Docker provides both locally. No provider credentials are needed.

```bash
pnpm install --frozen-lockfile
pnpm db:up
export REDIS_URL=redis://127.0.0.1:6379
export DATABASE_URL=postgresql://evone:evone_local_only@127.0.0.1:5432/evone
export SHADOW_DATABASE_URL=postgresql://evone:evone_local_only@127.0.0.1:5432/evone_shadow
pnpm build
pnpm db:migrate:deploy
pnpm dev
```

PowerShell has no `export`: set each variable above as `$env:NAME = "value"`. The Compose credentials are local-only placeholders. Database scripts: `db:migrate:dev`, `db:migrate:deploy`, `db:migrate:status`, `db:migrate:rollback --confirm <name>`, `db:migrate:verify` (needs an empty database and a role with CREATEDB), `db:seed:demo` (fictional catalogue, never production) and `test:integration` (API and database tests; needs a migrated database and Redis; tests that read the capture inbox fail on native Windows). The workflow and rollback strategy are in `DATABASE.md`.

The web preview runs at `http://127.0.0.1:3000` and the API at `http://127.0.0.1:4000/api/v1`. Root scripts dispatch through Turborepo. `pnpm start` serves the web build after `pnpm build`; `pnpm --filter @evone/api start` serves the built API.

API configuration is validated with Zod at startup (`apps/api/src/config/env.ts`); an invalid value stops the process with exit code 1 and names the variable without printing its value (no names are logged if any invalid variable is outside the allow-list in `apps/api/src/observability/telemetry.ts`). `DATABASE_URL` and `REDIS_URL` are required; other variables have local defaults; see `apps/api/.env.example`. `/health/live` never touches dependencies. `/health/ready` returns 503 when any registered `ReadinessCheck` fails or exceeds `API_READINESS_TIMEOUT_MS`, and from the moment shutdown begins. EV-013 and EV-014 register their Postgres and Redis checks to `READINESS_CHECKS`. Inject providers with explicit `@Inject(Token)`: it keeps dependency injection working whichever compiler runs (tsc for builds, SWC for dev and tests).

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm build
pnpm verify:gates
pnpm --filter @evone/web exec playwright install chromium
pnpm test:e2e
```

Browser evidence is written to `apps/web/test-results/`; failed tests retain a trace. Fonts are self-hosted from the pinned Fontsource packages (Inter and Manrope, SIL Open Font License), with no Google Fonts request at build or runtime. The web shell (EV-011) renders the header, footer and a page per sitemap section, all driven by `apps/web/lib/site.ts`. Add or rename sections there; a unit test fails if a link has no page. Search indexing stays off (`INDEXING_ENABLED = false`; `robots.txt` disallows all, and every page is `noindex, nofollow`) until publishing is approved under ADR-002. Set `PUBLIC_WEB_URL` for canonical and sitemap URLs. The `/evs` catalogue (EV-024) reads the API on the server: set `API_BASE_URL` (for example `http://127.0.0.1:4000`) for `pnpm dev` and `pnpm start`. Without it, or if the API is down, the page shows an "unavailable" state rather than failing. Web browser tests start the built API on port 4100 themselves and need `REDIS_URL` plus `DATABASE_URL` pointing at a migrated database with `pnpm db:seed:demo` applied. Web sign-in, selling, enquiry, account, cart, checkout and finance features stay off unless switched on (see `apps/web/.env.example`).

Unit tests use Vitest; put `*.test.ts` files beside the code they cover (`apps/mobile` uses Jest, with tests in `apps/mobile/test/`). API process tests live in `apps/api/test/*.e2e.test.ts` and run against `dist/`. Playwright specs live in `apps/web/tests/`. pnpm settings (`engineStrict`, `saveExact`, `allowBuilds`) live in `pnpm-workspace.yaml` because pnpm 11 ignores them in `.npmrc`, so installs on any Node other than 24.18.0 fail. In sandboxes whose preinstalled Chromium does not match the pinned Playwright, set `PW_CHROMIUM_EXECUTABLE` to that binary instead of installing another browser. `pnpm contract:generate` regenerates `openapi.json` and the SDK types from `packages/contracts`, and `pnpm contract:check` fails if the committed copies are stale (see `API_CONTRACT.md`, OpenAPI generation).

## EV-014 worker

After `pnpm db:up`, export `REDIS_URL` as above. Start the worker in a separate terminal:

```bash
pnpm --filter @evone/api worker:dev
# Or, after pnpm build:
pnpm --filter @evone/api worker:start
```

The worker shares the API package/build but is a separate NestJS process; it needs `REDIS_URL`; with `DATABASE_URL` it also runs scheduled database cleanup, plus email notices (`EMAIL_NOTICES_ENABLED=true`) and finance dispatch (`FINANCE_LEADS_ENABLED=true`) when switched on. From `evone-foundation` it consumes those scheduled jobs and `foundation.probe.v1` with `{ eventId: <UUID> }`. After each successful handler run, the heartbeat stores only the current ISO timestamp in Redis key `evone:worker:last-probe-at` before completing the job; repeated delivery remains safe. No public enqueue endpoint exists. Integration tests enqueue a real probe, simulate a transient handler failure and prove retry recovery. To run just worker checks against an isolated Redis and a migrated database (`DATABASE_URL`), after a root `pnpm build`:

```bash
pnpm --filter @evone/api build
pnpm --filter @evone/api exec vitest run --config vitest.integration.config.ts test/queue.integration.test.ts
pnpm --filter @evone/api exec vitest run --config vitest.e2e.config.ts test/worker.e2e.test.ts
```

Worker probes listen on `WORKER_HEALTH_HOST=127.0.0.1` and `WORKER_HEALTH_PORT=4010` by default. Use an IP literal for the host; port `0` selects an ephemeral listener (the actual port appears in `worker.ready`). Multiple workers on one host need separate ports. Keep this listener private; use an internal bind such as `0.0.0.0` only behind private networking/access controls. `GET /health/live` returns 200 independently of Redis. `GET /health/ready` returns 200 only while the worker is running, unpaused, both Redis connections are ready and a Redis read succeeds within two seconds; otherwise 503. Shutdown marks it unready, drains active work, closes the listener and flushes telemetry. These worker-only operational routes have no API prefix or API envelope.

The heartbeat is the last completed job, scheduled database jobs included, so it does not prove that probes are processed. To check that, an operator must enqueue a synthetic probe and confirm that the job reaches BullMQ's completed set; without `DATABASE_URL` an idle queue may legitimately have no heartbeat or an old value. Failed/invalid probes do not advance it. A failed heartbeat write retries the probe using the normal bounded policy. No customer data or payload is stored in the heartbeat.

The queue defaults to three attempts with exponential backoff (100ms base), retaining up to 100 completed and 100 failed probes. Exhausted jobs remain in BullMQ's failed set for inspection; there is no separate DLQ. Consumers reject unknown names and malformed payloads without retry. Retriable failures emit `worker.job_retrying` warning logs; only terminal failures (including immediate payload rejection) emit `worker.job_failed` error logs and optional Sentry events. Logs contain fixed lifecycle/failure messages, UUIDs and attempt counts, never payloads or connection errors. Live Sentry issue/alert acceptance remains pending under EV-019.

Local Compose uses Redis 8.10.3 with AOF persistence and `noeviction`; CI uses disposable Redis. Managed production Redis must use TLS (`rediss://`), private networking/access controls, persistence and no eviction. A probe's only side effect is replacing a monitoring timestamp; business outbox/idempotency/consent checks are added with business jobs. Producers must check Redis readiness before enqueueing: BullMQ can wait indefinitely for its first connection, even with its offline queue disabled. API readiness rejects immediately until connected, then verifies a real queue read.

## EV-019 observability (local implementation; live acceptance pending)

API/worker processes emit one JSON record per event. `http.completed`/`http.aborted` include status, duration, matched route template and request UUID; `http.failed` uses the same UUID. An invalid inbound ID is replaced. Correlation is passed explicitly per request, so concurrent requests cannot overwrite each other's IDs. No user or role fields are emitted.

Logs and Sentry events use a strict allowlist: request/event UUIDs, method, matched route, numeric status/duration/attempt/failure counts and worker health port. Config variable **names** appear only in startup logs. Headers, concrete paths/query strings, bodies, user/contact data, connection details, raw errors/stacks and SDK breadcrumbs/context are excluded. This limits diagnostics to event category and correlation metadata. Nest's default logger/automatic Sentry integrations are disabled to keep raw exception data out of alternate log paths; fatal process handlers emit sanitized records and exit 1.

`SENTRY_DSN` is optional, private to backend processes and absent by default. To configure later, place the approved project's HTTPS DSN in `apps/api/.env` or the deployment secret environment (never in source, chat, browser variables or logs). `NODE_ENV` labels events as development/test/production. HTTP DSNs are accepted only on loopback for local transport tests. No real project is configured by this task.

```bash
pnpm build
# With SENTRY_DSN configured securely:
pnpm --filter @evone/api telemetry:smoke
```

The smoke command sends only `telemetry.test`. Exit 0 means the SDK request received a successful HTTP ingestion response; it does **not** prove an issue was stored or an alert delivered. Rejected responses, network errors and flush timeouts fail the command and emit `telemetry.delivery_failed` without endpoint details. API/worker failures continue to log when telemetry is unavailable; this observability dependency does not change API readiness. Shutdown drains resources, captures cleanup failures and flushes Sentry with a two-second bound.

Live acceptance remaining: create/select the EVONE Sentry project, approve its retention/access and alert destination, configure the DSN, run the smoke command, confirm the issue and actual alert receipt, then attach evidence and complete EV-019. Until then, leave its task in progress.

Local checks requiring neither a database nor a Sentry account (run a root `pnpm build` once first):

```bash
pnpm --filter @evone/api test:unit
pnpm --filter @evone/api build
pnpm --filter @evone/api exec vitest run --config vitest.e2e.config.ts test/telemetry.e2e.test.ts
```

## Stage 1 — later setup prerequisites
- GitHub repo with team access and required review.
- Node LTS, pnpm, Docker, Postgres/PostGIS, Redis, provider sandbox accounts.
- Decisions: map provider rights/cost, accessories seller-of-record, finance legal gate.
- This documentation pack and `AGENTS.md` for coding agents live at the repository root.

## Stage 2 — original blueprint scaffold target (historical)
```bash
mkdir evone && cd evone
git init
# Use the checked-in pnpm workspace/Turborepo template created in EV-009.
# Do NOT run package installs from this documentation alone until the repo exists.
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```
EV-009 uses the existing root instead of duplicating this directory. Follow the runnable instructions above. Future application/service commands are added only with their tasks.

## Stage 3 — build order
1. EV-009–EV-020 scaffold, auth, contracts, schema.
2. EV-021–EV-037 model catalogue + real used-vehicle seller/buyer journey.
3. EV-039–EV-050 accessories first-party commerce and calculators.
4. EV-051–EV-067 charging/editorial/finance/account/dashboard.
5. EV-068–EV-078 QA and controlled deployment.
6. EV-079–EV-080 pilot learning before P1/P2 scale.

## Required local scripts once repo exists
- `pnpm dev`: run web (including `/admin`) and API; start dependencies (`pnpm db:up`) and the worker (`worker:dev`) separately.
- `pnpm lint`, `typecheck`, `test`, `test:integration`, `test:e2e`, `build`.
- `pnpm db:migrate:dev`, `db:migrate:deploy`, `db:seed:demo` (seed safely labelled demo only).
- `pnpm contract:generate` and `contract:check`.

## Demo data boundary
Development/demo stage may use fabricated EV listing entries **only if visibly tagged `DEMO / FICTIONAL`**. Production uses real seller permission and reliable specs. Do not mix production environments with seeded test IDs.

## What's not included in this repository
API keys, licensed stock imagery, regulator approvals, partner agreements, and verified real inventory.

## EV-049 calculator

Set `API_BASE_URL=http://127.0.0.1:4000` in the web environment and run the API/web as above. Open `/calculator`, enter values or use the labeled illustrative example, then Calculate estimate. The Server Action calls `POST /api/v1/calculators/ev-savings` through the generated SDK with a five-second timeout and validates the response. The API needs no data for this pure endpoint. Production API readiness still depends on its configured database/Redis services.

The form's optional purchase premium is **rupees** with up to two decimals; it is validated and converted to integer paise server-side. Six-decimal precision applies to other inputs. No inputs/results are saved in browser storage, database or request logs. Errors preserve controlled field values. No tariff defaults, vehicle prices or guarantee of savings is implied. A single effective home/public electricity tariff is entered; no automatic tariff-mix calculation or charging-loss assumption is added.

Run unit tests with `pnpm test:unit`; the normal CI/database setup runs new calculator browser tests with `pnpm --filter @evone/web exec playwright test tests/calculator.spec.ts`. They cover keyboard-only calculation, input errors, negative/zero results, loading, transport failure/retry, stale-result clearing and axe at four viewport widths. Evidence and local fixture details: `04_Delivery/24_EV-049_calculator_evidence.md`.

## EV-005 — Browser authentication

The web app uses EVONE email sign-in for local development. Follow the [local email setup](#ev-005-local-evone-email-sign-in) below. When enabled, the sign-in page is `/login`. The [original decision packet](04_Delivery/26_EV-005_auth_decision.md) preserves the historical Clerk experiment.

## EV-016 — Local API session guard

Use the [EVONE email setup](#ev-005-local-evone-email-sign-in). The API accepts the HTTP-only EVONE session cookie on local identity, catalogue, seller and private media routes. Enabling local auth requires a loopback development API. Public reads remain available when auth is disabled. A missing, expired or revoked session returns 401 from `/api/v1/auth/session`. Account status and app roles are checked independently on domain requests. The API retains no browser bearer fallback.

## EV-017 — Local scoped permissions and decision audit (in progress)

Apply the new migration only to a disposable local/staging database using the existing reviewed migration workflow. A first email sign-in creates an `ACTIVE` app user with a `GLOBAL` `USER` grant; signing in never reactivates an existing account. `EDITOR`, `MODERATOR` and `ADMIN` are granted by the operator CLI (`role:grant` / `role:revoke`); no HTTP route grants them. Dealer grants follow dealer approval and membership; do not treat signed token metadata as authorization.

`GET /api/v1/auth/access/account/{userUuid}` and `/api/v1/auth/access/dealer/{scopeUuid}` use the EV-016 local session configuration, then read the app-owned user/grants and persist an audit outcome. No token or identity is printed in the response. Production still refuses local auth mode.

| Scope probe | Grant required | Boundary |
|---|---|---|
| Account | Active global USER or ADMIN | Exact mapped user's own UUID; no wildcard ADMIN bypass |
| Dealer | Active DEALER_STAFF or DEALER_OWNER | Exact granted dealer scope UUID |

Suspended identities and expired/inactive grants are denied. Each request rereads database state; transactionally written audit evidence must succeed before access is returned. Denied checks also persist evidence. This foundation covers scope reads; later feature mutations need per-action/ownership policies. No dealer verification or EV-066 membership flow is claimed.

Run unit checks now with `pnpm test:unit`. Real database checks use `pnpm db:migrate:verify` on an empty disposable verification DB, `pnpm db:migrate:deploy`, then `pnpm test:integration` with the normal migrated PostgreSQL/Redis environment. The new schema uses Prisma's supported partial-index preview feature and requires drift/rollback confirmation in CI. Retained synthetic audit rows are intentional; tests must never point at a production database. Audit UPDATE/DELETE/TRUNCATE tests always roll back their transaction even if protection fails.

Historical (2026-11-04): the local host then lacked Docker/native PostgreSQL tools. Supplemental checks using Prisma’s already-installed PGlite dependency passed 14 SQL assertions and six API integration tests. The attempted full database suite hit socket-adapter error recovery failures, so native checks were left to CI. Hosted CI has since passed the native PostgreSQL migration, drift, rollback and integration checks (`TASKS.md`, EV-017). Hosted sign-in acceptance is still open, so do not mark EV-017 complete. See `04_Delivery/28_EV-017_local_rbac_evidence.md`.

## EV-022 local catalogue workspace

Follow [EVONE sessions in local seller and catalogue workspaces](#evone-sessions-in-local-seller-and-catalogue-workspaces). Use separate synthetic editor and admin accounts and explicit active grants in the disposable development database.

Open `/admin/catalogue`: create a new brand/model/variant draft, add spec citations, save, submit, then sign in as a different admin and open the submitted entry. Open each cited source, compare its wording/value, explicitly attest and approve; alternatively request changes with a reason. The owner can edit/resubmit rejected entries. Stale revisions require reload; errors retain form values. New publication is marked demo. Availability/date remain unknown.

To correct or archive a published vehicle, set the status filter to Published, open the entry and use "Change this published vehicle" with a note. A correction is edited, saved and submitted like a draft; brand, slugs and the list of variants are read-only. An archive request is only submitted. In both cases a different admin approves. Restoring an archived variant has no screen and needs a manual database change.

See [local workspace evidence](04_Delivery/41_EV-016_local_workspace_auth_evidence.md) for the EVONE session flow.

## EV-027 database-only listing foundation

`/sell`, `/used-evs`, `GET /api/v1/listings` and `GET /api/v1/used-evs/{slug}` have since been built. Production sign-in is off unless `AUTH_ENABLED=true` and has no hosted acceptance. Apply the new reviewed migration only to a disposable development database. It created individual-owner demo-only listings (later migrations allow non-demo and dealer listings), private media links, reviews and immutable history. Do not insert real inventory, contacts or private documents.

Future trusted server writers must resolve the verified issuer/subject to an ACTIVE app-owned user, then within one transaction set `evone.actor_id` to that UUID and `evone.request_id` to the validated request UUID using parameterized `SELECT set_config('evone.actor_id', $1, true), set_config('evone.request_id', $2, true)`. Both settings are transaction-local. Never accept an actor UUID or roles from a client body/token metadata, and never use persistent `SET` on a pooled connection. The database checks active/unexpired global roles again on each mutation. The settings themselves are not authentication for untrusted SQL access.

Use expected-version matching under a parent row lock before listing/media batches and increment ordinary updates once. Media attachments and review inserts update the parent version automatically. A review must name its current submitted version, a different moderator/admin and the same context request UUID; its supplied snapshot is overwritten from server evidence. Stored media stays private; the API serves a published listing's sanitized WebP copy only with `MEDIA_MODE=r2`, or for demo rows outside production with `r2-local` and `LOCAL_LISTING_PREVIEWS=true`. Published photo edits require owner archive/relist; no approval creates an inspection badge or starts a used-vehicle payment.

Development rollback refuses after listing/review/history evidence exists. Preserve it and use a reviewed forward repair. Native test harness details and remaining hosted/live acceptance are in `04_Delivery/32_EV-027_listing_schema_evidence.md`.

## EV-028 local sell-your-EV wizard

The `/sell` wizard is off unless `LOCAL_SELL_ENABLED=true` and sign-in is on (in production that means `AUTH_ENABLED=true` with an HTTPS `AUTH_PUBLIC_ORIGIN`; no hosted acceptance yet). When off, `/sell` renders the ComingSoon section page and `/sell/api/*` returns `404`. For local development, follow the [EVONE workspace setup](#evone-sessions-in-local-seller-and-catalogue-workspaces) and [photo fixture setup](#private-seller-photos-with-evone-sessions).

Sign in with a synthetic development account; it needs an `ACTIVE` database user with an active, unexpired `GLOBAL` `USER` or `ADMIN` grant, which a first sign-in creates. A dealer grant (`DEALER_STAFF` / `DEALER_OWNER`) alone is refused; members of an approved dealer who also meet that requirement can choose "Sell as" when `DEALERS_ENABLED=true`. Open `/sell` to create or resume private drafts across the nine steps, attach 1–12 validated private photos, review the owner-only `Demo data` preview, confirm the revision-bound seller declaration and submit for moderation (`PENDING_REVIEW`). Submission never publishes a listing directly. See `04_Delivery/34_EV-028_sell_wizard_evidence.md`.

## EV-005 local EVONE email sign-in

This development flow accepts synthetic addresses ending in `@example.test` and captures codes in a private directory on the API machine. The capture directory check always fails on native Windows (PowerShell or Git Bash), so capture needs Linux, macOS or WSL; on Windows use the [SMTP transport](#send-development-codes-over-smtp) with a local sink. The commands below use POSIX shell syntax (in PowerShell set each variable with `$env:NAME = "value"` first). On a migrated disposable database with Redis available, run the API from the repository root:

```bash
export LOCAL_EMAIL_AUTH_INBOX="$(mktemp -d)"
export LOCAL_EMAIL_AUTH_SECRET="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64url"))')"
NODE_ENV=development LOCAL_EMAIL_AUTH_ENABLED=true API_HOST=127.0.0.1 pnpm --filter @evone/api dev
```

In a second terminal, use `LOCAL_EMAIL_AUTH_ENABLED=true API_BASE_URL=http://127.0.0.1:4000 pnpm --filter @evone/web dev --port 3000`. Open `http://127.0.0.1:3000/login`. Enter a synthetic address, open its private inbox file and use the six-digit code within five minutes. The inbox filename is the SHA-256 digest of the lowercase email followed by `.txt`. Remove the disposable inbox when the test ends. Use the exact `127.0.0.1` origin so the gateway and cookie use the same host.

The browser flow creates a test auth session, and a first sign-in also creates the app account with its `USER` grant in PostgreSQL; other roles are provisioned separately. Production use and real mail delivery require later acceptance. See [browser evidence](04_Delivery/40_EV-005_local_email_browser_evidence.md).

### Send development codes over SMTP

Set `LOCAL_EMAIL_AUTH_TRANSPORT=smtp` in the API environment. Keep the loopback API, auth secret and web command from the setup above. SMTP uses these API-only settings.

| Variable | Value |
| --- | --- |
| `LOCAL_EMAIL_SMTP_HOST` and `LOCAL_EMAIL_SMTP_PORT` | Relay hostname and port |
| `LOCAL_EMAIL_SMTP_TLS` | `starttls` for a relay that requires a STARTTLS upgrade or `implicit` for a relay that starts with TLS |
| `LOCAL_EMAIL_SMTP_FROM` | Sender address verified by your relay |
| `LOCAL_EMAIL_SMTP_TEST_RECIPIENT` | One approved test inbox you can access |
| `LOCAL_EMAIL_SMTP_USER` and `LOCAL_EMAIL_SMTP_PASSWORD` | Relay credentials in the private API environment |

Open the same sign-in page, enter the approved email and use the code from its inbox. A rejected relay delivery shows a retry message in the form. For a synthetic local SMTP sink use `loopback`, host `127.0.0.1`, synthetic `@example.test` sender and recipient, and unset both credential variables. The default transport is `capture` and uses the private directory above. The setup remains development-only.

### EVONE sessions in local seller and catalogue workspaces

Follow the local email setup above. Add `LOCAL_SELL_ENABLED=true` and `CATALOGUE_EDITOR_ENABLED=true` to the **web** development environment to enable the existing workspaces. Use the sign-in link at `/sell` or `/admin/catalogue` to return to that workspace after entering the code.

A first sign-in creates the EVONE account (`ACTIVE`) with a global `USER` grant, which is enough to sell. Catalogue editing and administration also need an `EDITOR` or `ADMIN` grant: after that sign-in, run `pnpm build`, then `pnpm --filter @evone/api role:grant <email> <EDITOR|ADMIN>` with `DATABASE_URL` set. The private photo flow can also use this session with loopback fixture storage. See [local workspace evidence](04_Delivery/41_EV-016_local_workspace_auth_evidence.md).


### Private seller photos with EVONE sessions

Use the opt-in email and seller workspace setup above, with EVONE email enabled on the API. In a separate terminal, start the synthetic storage fixture (POSIX shell syntax; the `\` continuation fails in PowerShell):

```bash
pnpm --filter @evone/api exec node --import @swc-node/register/esm-register --input-type=module \
  -e 'import { mediaFixture } from "./test/media-fixture.ts"; const fixture = await mediaFixture("http://127.0.0.1:3000"); console.log(fixture.endpoint);'
```

Set `MEDIA_MODE=r2-local` and set `MEDIA_ENDPOINT` to the loopback origin printed by the fixture. Use `MEDIA_BUCKET=local-media`, `MEDIA_ACCESS_KEY_ID=synthetic-key` and `MEDIA_SECRET_ACCESS_KEY=synthetic-secret` with this fixture. Use synthetic images only. Sign in as a provisioned test seller, open a private draft, and add a photo at step 5. The fixture supports browser CORS and stores disposable bytes in memory. Live R2 signature, bucket privacy and CORS acceptance remain open.
