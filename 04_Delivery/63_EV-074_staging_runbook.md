# EV-074 (staging slice): staging setup runbook

Nothing here has been run against a real provider. Every step is for the owner.
Never paste a secret into the repository, an issue, a PR or a chat.
For the click-by-click order, follow the
[owner setup guide](78_EV-074_owner_setup_guide.md).

## What staging can show

Updated after the wave 1 integration (2026-12-23). Public pages, health checks, migrations and one test alert. With the settings in section 7: email sign-in, photo storage, seller email notices and, per web flag, the signed-in workspaces. None of this has run on a real host.

- A new environment has no data: the demo seed refuses `NODE_ENV=production`.
- Records created on a service with `NODE_ENV=production` are real (not demo). Use fictional content and test addresses only, and do not publish the staging URLs.
- The 2026-12-23 decision register entry keeps several workspaces local-only with fictional data.

`NODE_ENV=production` is **required** on the API, worker and web. Without it the API refuses `AUTH_ENABLED=true`, and listings are created as demo data, which cannot be changed later.

Do not set `LOCAL_EMAIL_AUTH_ENABLED=true` or `MEDIA_MODE=r2-local` on a hosted service: the API refuses to start.

## 1. Accounts to create

| Account | Used for | Needed now |
|---|---|---|
| Vercel | Web app | Yes |
| Railway | API and worker services | Yes |
| Managed Postgres with PostGIS (Railway Postgres, or another provider that allows `CREATE EXTENSION postgis`) | Database | Yes |
| Managed Redis (Railway Redis is enough) | Queue | Yes |
| Sentry | API and worker errors, test alert | Yes |
| Cloudflare with an R2 bucket | Photo storage | For photos |
| Resend (or an SMTP provider on Railway Pro) | Sign-in codes and notices | For sign-in and notices |
| Domain registrar and DNS | Sender domain, custom URLs | With the email provider |

Turn on two-factor sign-in for each. Check each plan's terms (some free tiers
forbid commercial use) and set a spending alert.

The owner uses an existing Railway account that is not on Pro: create a new
project for EVONE there and touch no other project. A Railway hard usage limit
takes everything in the workspace offline, including those other projects, so
prefer the email alert.

Variable names per service are listed in `infra/staging/api.env.example`,
`worker.env.example` and `web.env.example`. An empty variable is not the same as
an unset one: an empty `MEDIA_MODE`, `API_PORT` or `SENTRY_DSN` stops the
service at startup, so leave unused names out.

Staging holds fictional data and test addresses only, and its database is never
reused.

## 2. Database and Redis (Railway)

1. Create a new project, `EVONE`, with a `staging` environment.
2. Add Postgres. Railway's Postgres image includes PostGIS; the first
   migration switches it on. Turn on backup schedules by hand: they start off
   below Pro (availability on your plan is **unverified**).
   Set the database time zone to **UTC** (`ALTER DATABASE <name> SET timezone TO 'UTC';`)
   and confirm with `SHOW timezone` on a new connection. The application pins its
   own sessions, but migrations and hand-run SQL do not.
3. Add Redis. BullMQ needs the eviction policy `noeviction`; check it with
   `redis-cli CONFIG GET maxmemory-policy`.

## 3. API service (Railway)

1. New service from this GitHub repository. Name it `api`. Leave the root
   directory empty.
2. Type the values of `infra/railway/api.json` into the service settings
   (pre-deploy command, start command, healthcheck path and timeout, restart
   policy). Railway has deprecated config files: new services cannot use them
   and they stop being read on 2027-01-01. See the guide, step 4.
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

`NODE_ENV=production` is already in the image; do not override it.

4. Generate a public domain (HTTPS). Vercel calls the API through it.
5. Deploy. The pre-deploy step runs `pnpm db:migrate:deploy`; if it fails, the
   new version does not go live. Check `GET /api/v1/health/ready` returns 200.

## 4. Worker service (Railway)

Same repository. Name it `worker`, no public domain. Type the values of
`infra/railway/worker.json` into the service settings (start command,
healthcheck path and timeout, restart policy; see section 3).

| Name | What to set |
|---|---|
| `REDIS_URL` | Same Redis reference |
| `DATABASE_URL` | Reference to the Postgres service. Without it there is no cleanup and no email |
| `MEDIA_MODE`, `MEDIA_ENDPOINT`, `MEDIA_BUCKET`, `MEDIA_ACCESS_KEY_ID`, `MEDIA_SECRET_ACCESS_KEY` | The API's values, once photos are on (7.3), so abandoned uploads are removed |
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
2. Node.js version 24.x. The repository pins 24.18.0; the install and build
   commands relax the engine check for Vercel only, because Vercel picks the minor.
3. Variables (Production only; previews are not part of staging):

| Name | What to set |
|---|---|
| `API_BASE_URL` | The API's public HTTPS origin, no path |
| `PUBLIC_WEB_URL` | This web app's HTTPS origin |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1`, so Vercel uses the pinned pnpm |
| `MEDIA_ORIGIN` | Leave unset until storage is live; then the bare HTTPS origin the upload and preview URLs use |

Leave every feature flag unset until section 7.

4. Deploy, check steps 5 and 6, then turn on Deployment Protection (guide step 10). The content security policy and
   canonical URL are fixed at build time, and static pages read the account
   settings then too: redeploy after changing `PUBLIC_WEB_URL`, `MEDIA_ORIGIN`,
   `AUTH_ENABLED`, `AUTH_PUBLIC_ORIGIN` or `ACCOUNT_ENABLED`.
5. Check the home, `/evs`, `/used-evs` and `/accessories` pages with the browser
   console open: no content security policy errors.
6. Run `node scripts/staging-smoke.mjs <web> <api>`: it must end in `OK`.

## 6. Sentry and one test alert

1. Create a Node.js project. Put its DSN in `SENTRY_DSN` on both Railway services.
2. Add an alert rule: notify you on a new issue.
3. In the API service shell (`railway ssh`):
   `node apps/api/dist/observability/smoke.js`. It exits 0 when delivered.
4. Confirm the `telemetry.test` issue and the notification arrived. Record the
   date and a redacted screenshot as EV-019 evidence.

The web app does not report to Sentry.

## 7. Sign-in, photos and email

Names come from `apps/api/.env.example` and `apps/web/.env.example`. Enter secrets in the hosts' settings only.

### 7.1 Sign-in

Email goes through Resend's HTTPS API, because Railway allows outbound SMTP only
on Pro and above ([details](79_EV-074_email_api_evidence.md)). Verify a sending
domain in Resend first, and create one API key for the API and another for the
worker. The sender is a bare address, without a display name. Make
`AUTH_SECRET` and `AUTH_PROXY_SECRET` with `node scripts/staging-secrets.mjs`.

API service (all required together):

| Name | What to set |
|---|---|
| `AUTH_ENABLED` | `true` |
| `AUTH_PUBLIC_ORIGIN` | The web app's exact HTTPS origin, no trailing slash |
| `AUTH_SECRET` | 43-128 base64url characters |
| `AUTH_PROXY_SECRET` | A different 43-128 base64url characters |
| `AUTH_EMAIL_TRANSPORT` | `resend` |
| `AUTH_RESEND_API_KEY` | The API's Resend key |
| `AUTH_RESEND_FROM` | Bare address on the verified domain |

SMTP alternative (Railway Pro and above; redeploy after upgrading): leave those
three unset and set `AUTH_SMTP_HOST`, `AUTH_SMTP_PORT`, `AUTH_SMTP_TLS`
(`starttls` or `implicit`), `AUTH_SMTP_FROM`, `AUTH_SMTP_USER` and
`AUTH_SMTP_PASSWORD`.

Web (Vercel): `AUTH_ENABLED=true`, the same `AUTH_PUBLIC_ORIGIN` and `AUTH_PROXY_SECRET`, `AUTH_CLIENT_IP_HEADER` (for example `x-real-ip` on Vercel), and `API_BASE_URL` as an HTTPS origin.

**Verify `AUTH_CLIENT_IP_HEADER`.** The host must overwrite this header; the web app trusts its last entry, and sign-in limits are keyed on it. From one machine, send more than 120 `GET <web origin>/auth/email/session` requests within a minute, on the `AUTH_PUBLIC_ORIGIN` host (the route is 404 elsewhere), each with a different made-up but valid IP address in that header, such as `203.0.113.1` upwards (anything else returns 503). They must end in 429. If they never do, the header can be forged: do not use it. Then confirm a second network is not blocked.

To grant the first staff roles, sign in once, then in the API service shell:
`node apps/api/dist/identity/grant-role-cli.js <email> ADMIN` (also `EDITOR`, `MODERATOR`). Approvals need a second admin.

### 7.2 Per-address write limits: `API_TRUSTED_PROXY_HOPS`

Leave it **unset** for now. `apps/api/.env.example` allows it only if the web host's edge overwrites `X-Forwarded-For` and the API cannot be reached any other way, and section 3 gives the API a public domain. While unset, no per-address limit applies; the per-user limits still do, and the public charging reads have none.

Before ever setting it: make the API reachable only through the web app, count the proxies, set the number, then send limited writes with different made-up `X-Forwarded-For` values and confirm they still count as one address, and that a second network counts separately.

### 7.3 Photos (R2)

Keep the bucket private. API service:

| Name | What to set |
|---|---|
| `MEDIA_MODE` | `r2` |
| `MEDIA_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| `MEDIA_BUCKET`, `MEDIA_ACCESS_KEY_ID`, `MEDIA_SECRET_ACCESS_KEY` | From Cloudflare, scoped to this bucket |

In the bucket settings:

- CORS: allow `PUT` with `Content-Type` from the web origin only.
- Lifecycle rule: delete objects under the prefix `quarantine/` after 1 day. Uploads expire after five minutes, so anything older is abandoned. Never apply the rule to `ready/`, which holds the published photos.

On Vercel set `MEDIA_ORIGIN` to the same origin as `MEDIA_ENDPOINT` (the client uses path-style URLs) and redeploy.

### 7.4 Email notices (worker service)

| Name | What to set |
|---|---|
| `EMAIL_NOTICES_ENABLED` | `true` |
| `DATABASE_URL` | Reference to the Postgres service |
| `NOTICE_EMAIL_TRANSPORT` | `resend` |
| `NOTICE_RESEND_API_KEY` | The worker's Resend key |
| `NOTICE_RESEND_FROM` | Bare address on the verified domain |

SMTP alternative (Pro and above): leave the three `NOTICE_EMAIL_TRANSPORT` and
`NOTICE_RESEND_*` names unset and set `NOTICE_SMTP_HOST`, `NOTICE_SMTP_PORT`,
`NOTICE_SMTP_TLS` (`starttls` or `implicit`), `NOTICE_SMTP_FROM`,
`NOTICE_SMTP_USER` and `NOTICE_SMTP_PASSWORD`.

### 7.5 Web feature flags

Each needs `true` and sign-in (7.1): `CATALOGUE_EDITOR_ENABLED`, `LOCAL_SELL_ENABLED`, `LISTING_REVIEW_ENABLED`, `ENQUIRIES_ENABLED`, `PRODUCT_ADMIN_ENABLED`, `VERIFICATION_ADMIN_ENABLED`, `ARTICLE_EDITOR_ENABLED`, `ACCOUNT_ENABLED`, `DEALERS_ENABLED`, `DELETION_ADMIN_ENABLED` (the deletion-request queue; marking a request complete erases the contact details on that person’s loan and insurance requests, and nothing else), `AUDIT_ADMIN_ENABLED` (read-only audit log). Keep `CART_ENABLED` and `CHECKOUT_ENABLED` off (the pilot sells nothing; the smoke script refuses both in `--enabled`), and `FINANCE_LEADS_ENABLED` off until EV-007 is approved. What each switch leaves running is in the [launch runbook](03_launch_runbook.md), under Rollback. The worker needs the API's `PAYMENT_*` and `RAZORPAY_*` values only when checkout is used. Set every enabled name on **both the API and the web**: the API serves a workspace's routes only when its flag is exactly `true` (unset means off with `NODE_ENV=production`), and the web flag alone gives pages that get 404s. The worker also runs an hourly cleanup when `DATABASE_URL` is set; give it the API's `MEDIA_*` values if it should remove abandoned uploads.

After section 7, redeploy all three and run
`node scripts/staging-smoke.mjs <web> <api> --enabled=AUTH,<flags you set>`.

### 7.6 Development-only names

Never set on a hosted service: `LOCAL_EMAIL_AUTH_ENABLED`, `LOCAL_EMAIL_AUTH_SECRET`, `LOCAL_EMAIL_AUTH_INBOX`, `LOCAL_EMAIL_AUTH_TRANSPORT`, `LOCAL_EMAIL_SMTP_*`, `LOCAL_LISTING_PREVIEWS`, `SHADOW_DATABASE_URL`.

## Rollback

Redeploy the previous version in Railway or Vercel. Migrations are not rolled
back by a redeploy, so keep them backward compatible. Restore the database from
backup rather than running `down.sql` against data you want to keep.
