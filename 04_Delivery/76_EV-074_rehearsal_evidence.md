# EV-074: local production rehearsal before the first staging deploy

Date: 2026-12-23. Branch `chore/EV-074-rehearsal`, from `origin/main` at `47a602d`.
Local only, with made-up values. Nothing was deployed and no provider CLI was run.

## Method

- **Image (Railway):** Docker is not installed. A copy of the tracked files, filtered
  to match `.dockerignore`, ran the Dockerfile's install, generate and build line,
  was made read-only, then ran `pnpm db:migrate:deploy` and both start commands
  with `NODE_ENV=production` and `pnpm_config_verify_deps_before_run=false`.
- **Web (Vercel):** a second clean copy ran the `vercel.json` install and build
  commands with `VERCEL=1`, with `engines.node` changed to 24.17.0 to stand in for
  Vercel choosing a different 24.x from the pinned one.
- **HTTPS and email:** a self-signed certificate, a rehearsal-only Node preload in
  place of the hosts' TLS edge, and a local SMTP server with STARTTLS.

## Results

| Check | Result |
|---|---|
| Image install, generate, build | Passed |
| Migrations on an empty database (PostGIS migration marked applied) | All applied |
| API, runbook section 3 settings only | `ready` 200; `live` 200 over IPv6 with `API_HOST=::` |
| Worker, section 4 settings only | `/health/ready` 200, stops cleanly |
| API with sign-in, R2 (fake), all ten workspaces | Starts, `ready` 200 |
| Worker with database, notices and R2 (fake) | Ready; two jobs completed |
| Sign-in: code sent over STARTTLS, verified through the web, session read | Passed |
| `grant-role-cli.js <email> ADMIN`, then the listing review page and its API | 200 |
| Web public pages, `/sitemap.xml`, `/robots.txt` | 200; `/cart` 404 (off) |
| `smoke.js` with an unreachable DSN | Exit 1, `telemetry.delivery_failed` |
| First deploy web (section 5 variables only) with the API | `/`, `/evs`, `/used-evs`, `/accessories` 200, their API calls 200; `/login` 404 |
| Old `turbo.json` with account settings set | Prerendered privacy page linked to `/login` (defect reproduced) |
| Empty `MEDIA_MODE`, `API_PORT` or `SENTRY_DSN` | Rejected at startup |
| `vercel.json` build before the fix | **Failed**, `ERR_PNPM_UNSUPPORTED_ENGINE` |
| `vercel.json` install and build after the fix | Passed |
| `node scripts/staging-secrets.mjs` values accepted by API and web | Passed |

The sign-in code was requested from the API directly, because the local SMTP
server held the web port; verifying it and reading the session went through the web.

## Commands

```sh
CI=true pnpm install --frozen-lockfile --filter "@evone/api..." && pnpm --filter @evone/db generate && pnpm --filter "@evone/api..." build
pnpm --filter @evone/db exec prisma migrate resolve --applied 20261103150159_enable_postgis
pnpm db:migrate:deploy
node apps/api/dist/main.js
node apps/api/dist/worker.js
pnpm install --frozen-lockfile --config.engine-strict=false   # in apps/web
cd ../.. && pnpm_config_engine_strict=false pnpm turbo run build --filter=@evone/web
next start -p 3320
pnpm format:check                        # passed
pnpm turbo run build lint typecheck test:unit   # 23 of 23 tasks passed
```

## Fixed

1. **Vercel build failed on any Node version other than 24.18.0.** Only the install
   command relaxed the engine check; `pnpm turbo run build` checked it again. The
   build command now sets `pnpm_config_engine_strict=false`.
2. **Static pages ignored the account settings.** The header reads `AUTH_ENABLED`,
   `AUTH_PUBLIC_ORIGIN` and `ACCOUNT_ENABLED`, but Turbo hid them from the build,
   so prerendered pages (privacy, terms, support, calculator and others) always
   linked to `/login`. They are now in the build `env` list in `turbo.json`.

## Added

- `infra/staging/{api,worker,web}.env.example`: variable names per service.
- `scripts/staging-secrets.mjs`: prints `AUTH_SECRET` and `AUTH_PROXY_SECRET`;
  writes nothing.

## Proposed runbook changes (`63_EV-074_staging_runbook.md`)

Applied on 2026-12-23 when the staging branches were combined.

- Section 5, step 2: both the install and the build command relax the engine check.
- Section 5, step 4, and 7.5: also redeploy the web after changing `AUTH_ENABLED`,
  `AUTH_PUBLIC_ORIGIN` or `ACCOUNT_ENABLED`; they are read at build time too.
- Point sections 3, 4, 5 and 7 to `infra/staging/*.env.example` and section 7.1 to
  `node scripts/staging-secrets.mjs`.
- Warn that an empty variable is not the same as an unset one: an empty
  `MEDIA_MODE`, `API_PORT` or `SENTRY_DSN` is rejected at startup.

## Not verified

- The image itself on Linux (OpenSSL, `sharp`, the `node` user). CI builds it.
- A real PostGIS database, managed Redis, Railway private networking, Vercel's
  build machine and Corepack, a real email provider, R2 and Sentry.
- `AUTH_CLIENT_IP_HEADER` overwrite behaviour (runbook 7.1).
