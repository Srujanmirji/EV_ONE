# EV-074 (part): staging configuration evidence

Branch `feat/EV-074-staging-config`, from `origin/docs/launch-scope`.
Configuration only. Nothing was deployed, signed up for or created externally.
**Docker is not installed locally: the image was not built. The new CI `image`
job has not run.** EV-074 stays open.

## Changed

- `Dockerfile`, `.dockerignore`: one image for API (default) and worker.
- `infra/railway/api.json` (pre-deploy `pnpm db:migrate:deploy`), `worker.json`.
- `apps/web/vercel.json`.
- `apps/web/lib/security-headers.ts` + test, wired in `next.config.ts`.
  `MEDIA_ORIGIN` is the only new variable (optional, build time).
- `turbo.json`: build env for `MEDIA_ORIGIN`, `PUBLIC_WEB_URL`, `VERCEL`.
- `.github/workflows/ci.yml`: `image` job (build, release step, API and worker
  readiness). No push, no secrets.
- Runbook `63_EV-074_staging_runbook.md`.

## Results

| Check | Result |
|---|---|
| `pnpm format:check`, `lint`, `typecheck`, `test:unit`, `build`, `contract:generate` | Pass; no generated-file diff |
| `pnpm test:integration` | **Fail**: db 52/52; API 544/545 (`listing-badges` "drops the badge the moment it expires", database error 23514). Rerun of that file alone: 24/26, also "not JSON" case. No API or DB code changed on this branch |
| `pnpm db:migrate:verify` | Not run (no migration added) |
| Dockerfile's install, generate and build commands, in a clean copy filtered by hand to mimic `.dockerignore` | Pass |
| `pnpm db:migrate:deploy` in that copy | Pass only with the PostGIS migration stubbed, see below; second run: no pending migrations |
| API and worker from that copy, `NODE_ENV=production` | Readiness 200; API answers on IPv4 and IPv6 with `API_HOST=::` |
| API with `LOCAL_EMAIL_AUTH_ENABLED=true` in production | Refuses to start, as intended |
| `pnpm install` with a mismatched Node pin | Fails strict; passes with `--config.engine-strict=false` |
| CSP in installed Google Chrome, `next start`, local and https-configured builds | Nine pages hydrate with no errors (`/auth-spike` is the expected 404); calculator server action returns 200; a blocked fetch is reported |

**Local PostGIS is broken:** `CREATE EXTENSION postgis` fails to load
`postgis-3.dylib` (missing symbol) on the Homebrew PostgreSQL 18.6. To check the
rest, the PostGIS migration was replaced with a comment in the scratch copy
only. My own databases `evone_deploy` therefore have the schema without PostGIS,
and integration tests ran against that. CI uses a PostGIS image.

`test:e2e` was not run (brief).

## Not done or not verified

- Image build, CI job, Railway and Vercel config on the real services.
- Upload and preview traffic under the CSP with a real storage origin.
- CSP keeps `'unsafe-inline'` for scripts and styles (no nonces).
- No security headers on the API itself; no API rate limiting (plan stage 1.5).
- No Sentry in the web app. Test alert needs the owner's Sentry project.
- Image keeps development dependencies and is not size-optimised; base image is
  pinned by tag, not digest.
- R2, production sign-in and email variables wait for their branches.

## Text for the integrator

`TASKS.md`, under EV-074 (leave unchecked):
"Staging configuration and runbook ready (04_Delivery/63); not deployed."

`06_Reference/02_decision_register.md`:
"Staging: Vercel (web), Railway (one Docker image for API and worker), managed
Postgres with PostGIS, managed Redis. Migrations run as the API's pre-deploy
step. Web CSP is static with `'unsafe-inline'`; revisit with nonces if
user-authored HTML or third-party scripts are added."

`API_CONTRACT.md`, `DATABASE.md`: no change.
