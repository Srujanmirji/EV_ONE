# EV-074 (staging slice): staging setup runbook

Nothing here has been run against a real provider. Every step is for the owner.
Never paste a secret into the repository, an issue, a PR or a chat.

## What staging can show today

Public read-only pages, health checks, migrations and one test alert.

- Sign-in works only in development, so every signed-in workspace stays off.
- Photo storage accepts only a localhost fixture, so media stays disabled.
- The demo seed refuses to run with `NODE_ENV=production`, and demo rows are
  hidden there, so lists are empty.
- The API has no rate limiting yet. Do not publish the staging URLs.

Do not set `LOCAL_EMAIL_AUTH_ENABLED=true` or `MEDIA_MODE=r2-local` on a hosted
service: the API refuses to start.

## 1. Accounts to create

| Account | Used for | Needed now |
|---|---|---|
| Vercel | Web app | Yes |
| Railway | API and worker services | Yes |
| Managed Postgres with PostGIS (Railway PostGIS template, or another provider that allows `CREATE EXTENSION postgis`) | Database | Yes |
| Managed Redis (Railway Redis is enough) | Queue | Yes |
| Sentry | API and worker errors, test alert | Yes |
| Cloudflare with an R2 bucket | Photo storage | After the storage work merges |
| Email sending provider | Sign-in codes and notices | After the sign-in work merges |
| Domain registrar and DNS | Sender domain, custom URLs | With the email provider |

Turn on two-factor sign-in for each. Check each plan's terms (some free tiers
forbid commercial use) and set a spending limit and alert.

## 2. Database and Redis (Railway)

1. Create a project with a `staging` environment.
2. Add Postgres **with PostGIS**. Railway's plain Postgres does not include it.
   Turn on backups.
3. Add Redis. BullMQ needs the eviction policy `noeviction`; check it with
   `redis-cli CONFIG GET maxmemory-policy`.

## 3. API service (Railway)

1. New service from this GitHub repository. Name it `api`. Leave the root
   directory empty.
2. Settings, config-as-code file path: `/infra/railway/api.json`.
3. Variables:

| Name | What to set |
|---|---|
| `DATABASE_URL` | Reference to the Postgres service |
| `REDIS_URL` | Reference to the Redis service (no query string) |
| `API_HOST` | `::` (all interfaces; the default is loopback) |
| `API_PORT` | A port number |
| `PORT` | The same number, so Railway's health check finds the API |
| `SENTRY_DSN` | From step 6 |
| `API_READINESS_TIMEOUT_MS` | Optional |

`NODE_ENV=production` is already in the image.

4. Generate a public domain (HTTPS). Vercel calls the API through it.
5. Deploy. The pre-deploy step runs `pnpm db:migrate:deploy`; if it fails, the
   new version does not go live. Check `GET /api/v1/health/ready` returns 200.

## 4. Worker service (Railway)

Same repository. Name it `worker`, config file `/infra/railway/worker.json`,
no public domain.

| Name | What to set |
|---|---|
| `REDIS_URL` | Same Redis reference |
| `WORKER_HEALTH_HOST` | `::` |
| `WORKER_HEALTH_PORT` | A port number |
| `PORT` | The same number |
| `SENTRY_DSN` | Same as the API |

If either service cannot reach Redis or Postgres over Railway's private network,
check the environment's private networking supports the address family in use.

## 5. Web (Vercel)

1. Import the repository. Set Root Directory to `apps/web` and keep "include
   files outside the root directory" on. `apps/web/vercel.json` sets the
   install and build commands.
2. Node.js version 24.x. The repository pins 24.18.0; the install command
   relaxes the engine check for Vercel only, because Vercel picks the minor.
3. Variables (Preview and Production of this staging project):

| Name | What to set |
|---|---|
| `API_BASE_URL` | The API's public HTTPS origin, no path |
| `PUBLIC_WEB_URL` | This web app's HTTPS origin |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1`, so Vercel uses the pinned pnpm |
| `MEDIA_ORIGIN` | Leave unset until storage is live; then the bare HTTPS origin the upload and preview URLs use |

Leave these unset (off): `LOCAL_EMAIL_AUTH_ENABLED`, `CATALOGUE_EDITOR_ENABLED`,
`LOCAL_SELL_ENABLED`, `LISTING_REVIEW_ENABLED`, `ENQUIRIES_ENABLED`,
`PRODUCT_ADMIN_ENABLED`, `CART_ENABLED`.

4. Turn on Deployment Protection, then deploy. The content security policy and
   canonical URL are fixed at build time: redeploy after changing
   `PUBLIC_WEB_URL` or `MEDIA_ORIGIN`.
5. Check the home, `/evs`, `/used-evs` and `/accessories` pages with the browser
   console open: no content security policy errors.

## 6. Sentry and one test alert

1. Create a Node.js project. Put its DSN in `SENTRY_DSN` on both Railway services.
2. Add an alert rule: notify you on a new issue.
3. In the API service shell (`railway ssh`):
   `node apps/api/dist/observability/smoke.js`. It exits 0 when delivered.
4. Confirm the `telemetry.test` issue and the notification arrived. Record the
   date and a redacted screenshot as EV-019 evidence.

The web app does not report to Sentry.

## 7. Later, after other branches merge

Variable names for production sign-in, R2 and email are decided in those
branches. Read `apps/api/.env.example` after merging and add them here. The
`LOCAL_EMAIL_*` and `MEDIA_*` names on this branch are development-only:
`LOCAL_EMAIL_AUTH_SECRET`, `LOCAL_EMAIL_AUTH_INBOX`,
`LOCAL_EMAIL_AUTH_TRANSPORT`, `LOCAL_EMAIL_SMTP_HOST`,
`LOCAL_EMAIL_SMTP_PORT`, `LOCAL_EMAIL_SMTP_TLS`, `LOCAL_EMAIL_SMTP_FROM`,
`LOCAL_EMAIL_SMTP_TEST_RECIPIENT`, `LOCAL_EMAIL_SMTP_USER`,
`LOCAL_EMAIL_SMTP_PASSWORD`, `MEDIA_MODE`, `MEDIA_ENDPOINT`, `MEDIA_BUCKET`,
`MEDIA_ACCESS_KEY_ID`, `MEDIA_SECRET_ACCESS_KEY`, `LOCAL_LISTING_PREVIEWS`.
The R2 bucket will also need a CORS rule allowing `PUT` from the web origin.

## Rollback

Redeploy the previous version in Railway or Vercel. Migrations are not rolled
back by a redeploy, so keep them backward compatible. Restore the database from
backup rather than running `down.sql` against data you want to keep.
