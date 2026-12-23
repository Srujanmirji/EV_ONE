# EV-074: staging setup guide for the owner

Click by click, in order, with a check after each step. Nothing here has been run
against a real provider. Provider facts were read in the providers' documentation
on 2026-12-23 ([sources](#sources)); **(unverified)** marks what was not
confirmed. Button names may differ slightly. The
[runbook](63_EV-074_staging_runbook.md) has the background.

## Read first: two things that cost money or time

- **Sign-in emails need Railway Pro.** EVONE sends email over SMTP, and Railway
  allows SMTP only on Pro and above.
- **Vercel Hobby is for personal, non-commercial use only.** EVONE is a commercial
  product, so plan on Vercel Pro.

| Service      | Used for              | Cost (USD, before tax)                                                                           |
| ------------ | --------------------- | ------------------------------------------------------------------------------------------------ |
| Domain + DNS | Web and email address | Depends on registrar and ending **(unverified)**                                                 |
| Railway Pro  | API, worker, database | $20 a month, includes $20 of usage; more usage is billed                                         |
| Vercel Pro   | Web app               | $20 a month, includes one deploying seat and $20 of usage                                        |
| Resend       | Email (SMTP)          | Free: 3,000 a month, 100 a day, 3 domains                                                        |
| Cloudflare R2 | Photos               | Free each month: 10 GB, 1 million writes, 10 million reads. Needs an R2 subscription at checkout |
| Sentry       | Error alerts          | Free Developer plan: one user, 5,000 errors                                                      |

R2 storage above the free amount costs $0.0185 per GB-month for subscriptions
started on or after 2027-01-01 ($0.015 before that, until 2027-03-15).

## Where secrets go

A value marked **secret** is typed or pasted only into the provider's settings
page. Never put it in the repository, a file you commit, a chat, an issue, a PR
or a screenshot. In Railway you can **Seal** a variable (3-dot menu; it can never
be shown again). In Vercel, store it as a sensitive variable. Keep your own copy
in a password manager.

`node scripts/staging-secrets.mjs` (run on your computer, in the repository)
prints new random secrets for `AUTH_SECRET` and `AUTH_PROXY_SECRET`. Run it
once, copy the values into the provider settings, then clear the terminal.

The files `infra/staging/*.env.example` list the variable names per service. Fill
them in **on the provider's page**, not in the file.

Use fictional content and test email addresses only: with
`NODE_ENV=production` every record is treated as real.

## Step 1. Accounts and names

1. Create accounts on Railway, Vercel, Cloudflare, Resend and Sentry, using the
   GitHub account that owns the repository where asked. Turn on two-factor
   sign-in on each.
2. Buy a domain (any registrar; Cloudflare is one). Write down three names, used
   below with `example.com` standing for yours:
   - web: `staging.example.com`
   - email: `send.example.com`
   - sender address: `no-reply@send.example.com`
3. Know where its DNS records are edited. If that is Cloudflare, keep every
   record below on **DNS only** (grey cloud), so that Vercel sees visitors'
   addresses and not Cloudflare's.

**Check:** you can open the DNS records page for your domain.

## Step 2. Database and Redis (Railway)

1. Choose the **Pro** plan. In **Usage**, set a spending limit and alert
   **(unverified: page name)**.
2. New project. Rename its environment to `staging`.
3. **+ New > Database > PostgreSQL**. Railway's Postgres image includes PostGIS;
   the first API deploy switches it on. Keep the service name `Postgres`.
4. **+ New > Database > Redis**. Keep the service name `Redis`.
5. Postgres volume, **Backups** tab: confirm Daily, Weekly and Monthly are on
   (the default for new databases on Pro). Backups are billed.
6. Set the database clock to UTC. Install the Railway CLI
   (`npm i -g @railway/cli`, then `railway login` and `railway link`) and the
   `psql` and `redis-cli` programs on your computer. Run
   `railway connect Postgres` (it tunnels over SSH when the database has no
   public address), then
   `ALTER DATABASE <name> SET timezone TO 'UTC';`
   (`SELECT current_database();` prints the name). Reconnect.

**Check:** `SHOW timezone;` prints `UTC`, and
`SELECT name FROM pg_available_extensions WHERE name = 'postgis';` returns one
row (none: redeploy the database to pull the current image; still none: stop).
In `railway connect Redis`, `CONFIG GET maxmemory-policy` shows `noeviction`,
which the job queue needs.

## Step 3. Sentry

1. Create the organization. Choose US or EU data storage; it cannot be changed.
2. Create a **Node.js** project.
3. **Monitors > Alerts**: an email alert when "a new issue is created".
4. Project **Settings > Client Keys (DSN)**: keep the DSN at hand (**secret**
   here, although Sentry says it cannot read your data).

**Check:** the alert is listed. It is tested in step 4.

## Step 4. API service (Railway)

Do **not** set a "config file path". Railway has deprecated that feature, new
services cannot use it, and it stops being read on 2027-01-01. Type the settings
from `infra/railway/api.json` yourself:

1. **+ New > GitHub Repo**, this repository. Rename the service `api`. Root
   directory stays `/`. Railway builds the root `Dockerfile` on its own.
2. Service **Settings**:

| Setting              | Value                                               |
| -------------------- | --------------------------------------------------- |
| Pre-deploy command   | `pnpm db:migrate:deploy`                            |
| Start command        | `node apps/api/dist/main.js`                        |
| Healthcheck path     | `/api/v1/health/ready`                              |
| Healthcheck timeout  | `120`                                               |
| Restart policy       | On Failure, 5 retries                               |

3. **Variables**:

| Name          | Value                        | Secret |
| ------------- | ---------------------------- | ------ |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` | Yes    |
| `REDIS_URL`   | `${{Redis.REDIS_URL}}`       | Yes    |
| `API_HOST`    | `::`                         | No     |
| `API_PORT`    | `4000`                       | No     |
| `PORT`        | `4000`                       | No     |
| `SENTRY_DSN`  | From step 3                  | Yes    |

`NODE_ENV=production` is already in the image. Do not override it.

4. Deploy. Then **Settings > Networking > Generate Domain** (port 4000). Below,
   `<api-url>` is that `https://` address.

**Check:** the deploy log shows the migrations applied, and
`<api-url>/api/v1/health/ready` answers 200 (database and Redis both reachable).
Then run `railway ssh` for the `api` service and
`node apps/api/dist/observability/smoke.js`. It exits 0, the `telemetry.test`
issue appears in Sentry and the alert email arrives.

## Step 5. Worker service (Railway)

Same repository again, service name `worker`, **no domain**. Settings (from
`infra/railway/worker.json`): no pre-deploy command; start command
`node apps/api/dist/worker.js`; healthcheck path `/health/ready`, timeout `120`;
restart On Failure, 5 retries.

| Name                 | Value                        | Secret |
| -------------------- | ---------------------------- | ------ |
| `REDIS_URL`          | `${{Redis.REDIS_URL}}`       | Yes    |
| `DATABASE_URL`       | `${{Postgres.DATABASE_URL}}` | Yes    |
| `WORKER_HEALTH_HOST` | `::`                         | No     |
| `WORKER_HEALTH_PORT` | `4010`                       | No     |
| `PORT`               | `4010`                       | No     |
| `SENTRY_DSN`         | Same as the API              | Yes    |

Without `DATABASE_URL` the worker starts but runs no cleanup and sends no email.
Photo cleanup also needs `MEDIA_*` values (step 9).

**Check:** the deploy is healthy and the log contains `worker.ready`.

## Step 6. Web (Vercel)

1. Choose **Pro**, then set a spend limit under **Spend Management**
   **(unverified: page name)**.
2. **Add New > Project**, import the repository.
3. **Root Directory** `apps/web`, with "Include files outside the root directory
   in the Build Step" on. `apps/web/vercel.json` sets install and build.
4. Set the **Node.js Version** to **24.x**. New projects default to a newer one.
5. Environment variables, Production:

| Name                           | Value                         | Secret |
| ------------------------------ | ----------------------------- | ------ |
| `API_BASE_URL`                 | `<api-url>`, no path          | No     |
| `PUBLIC_WEB_URL`               | `https://staging.example.com` | No     |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1`                           | No     |

6. Deploy. Then project **Settings > Domains**, add `staging.example.com`, and
   create at your DNS provider exactly the record Vercel shows (a CNAME for a
   subdomain). Wait until Vercel marks it valid.

**Check:** `https://staging.example.com`, `/evs`, `/used-evs` and `/accessories`
open with no content security policy errors in the browser console. From the
repository:
`node scripts/staging-smoke.mjs https://staging.example.com <api-url>` passes.
A new database is empty, so empty lists are expected.

## Step 7. Email (Resend) and sign-in

1. Resend **Domains > Add domain**: `send.example.com`. Create at your DNS
   provider every record Resend shows. Wait until it says **Verified**.
2. **API Keys > Create**, sending access only **(unverified)**. It is shown once.
3. Railway, `api` variables:

| Name                 | Value                         | Secret |
| -------------------- | ----------------------------- | ------ |
| `AUTH_ENABLED`       | `true`                        | No     |
| `AUTH_PUBLIC_ORIGIN` | `https://staging.example.com` | No     |
| `AUTH_SECRET`        | From the secrets script       | Yes    |
| `AUTH_PROXY_SECRET`  | From the secrets script       | Yes    |
| `AUTH_SMTP_HOST`     | `smtp.resend.com`             | No     |
| `AUTH_SMTP_PORT`     | `465`                         | No     |
| `AUTH_SMTP_TLS`      | `implicit`                    | No     |
| `AUTH_SMTP_FROM`     | `no-reply@send.example.com`   | No     |
| `AUTH_SMTP_USER`     | `resend`                      | No     |
| `AUTH_SMTP_PASSWORD` | The Resend API key            | Yes    |

The sender is a bare address: `EVONE <no-reply@...>` is refused and the service
will not start.

4. Railway, `worker` variables: `EMAIL_NOTICES_ENABLED=true`,
   `NOTICE_SMTP_HOST`, `NOTICE_SMTP_PORT`, `NOTICE_SMTP_TLS`, `NOTICE_SMTP_FROM`,
   `NOTICE_SMTP_USER` and `NOTICE_SMTP_PASSWORD` (**secret**), same values as the
   `AUTH_SMTP_*` rows.
5. Vercel: `AUTH_ENABLED=true`, the same `AUTH_PUBLIC_ORIGIN`, the same
   `AUTH_PROXY_SECRET` (**secret**, must match the API exactly), and
   `AUTH_CLIENT_IP_HEADER=x-real-ip`.
6. Redeploy `api`, `worker` and the web. If you upgraded to Pro after deploying,
   this redeploy is what opens SMTP.

**Check:** open `https://staging.example.com/login`, enter your address, receive
the code and sign in. If no email arrives, look at Resend's log and the `api`
log. Then do the forged-address test in
[runbook section 7.1](63_EV-074_staging_runbook.md#71-sign-in) before anyone else
uses the site.

Leave `API_TRUSTED_PROXY_HOPS` unset (runbook section 7.2).

## Step 8. Roles and workspaces

1. In `railway ssh` on `api`:
   `node apps/api/dist/identity/grant-role-cli.js <your-email> ADMIN`.
   Approvals need a second admin, so sign in with a second test address and
   grant it too.
2. Set the workspaces you want to `true` on **both** `api` (Railway) and the web
   (Vercel): `ACCOUNT_ENABLED`, `ARTICLE_EDITOR_ENABLED`,
   `CATALOGUE_EDITOR_ENABLED`, `DEALERS_ENABLED`, `DELETION_ADMIN_ENABLED`,
   `ENQUIRIES_ENABLED`, `LISTING_REVIEW_ENABLED`, `LOCAL_SELL_ENABLED`,
   `PRODUCT_ADMIN_ENABLED`, `VERIFICATION_ADMIN_ENABLED`. Leave `CART_ENABLED`
   unset (the pilot sells nothing).
3. Redeploy both.

**Check:** signed in as admin, `/admin/products` opens and saving a fictional
product works.

## Step 9. Photos (Cloudflare R2)

1. Cloudflare **R2 object storage**, add the subscription, **Create bucket**.
   Keep it private (no public access, no custom domain) and do not pick a
   jurisdiction.
2. Bucket **Settings > CORS Policy**:

```json
[
  {
    "AllowedOrigins": ["https://staging.example.com"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"]
  }
]
```

3. Bucket **Settings > Object Lifecycle Rules > Add rule**: delete objects with
   prefix `quarantine/` after 1 day. Never use it on `ready/`, which holds the
   published photos.
4. Create an R2 API token: **Object Read & Write**, limited to this bucket. The
   secret is shown once.
5. Railway, set on **both** `api` and `worker`:

| Name                      | Value                                           | Secret |
| ------------------------- | ----------------------------------------------- | ------ |
| `MEDIA_MODE`              | `r2`                                            | No     |
| `MEDIA_ENDPOINT`          | `https://<account-id>.r2.cloudflarestorage.com` | No     |
| `MEDIA_BUCKET`            | Bucket name                                     | No     |
| `MEDIA_ACCESS_KEY_ID`     | From the token                                  | Yes    |
| `MEDIA_SECRET_ACCESS_KEY` | From the token                                  | Yes    |

A partly filled set stops the service from starting.

6. Vercel: `MEDIA_ORIGIN` = the same address as `MEDIA_ENDPOINT`, no trailing
   slash. Redeploy the web (this value is read at build time), then `api` and
   `worker`.

**Check:** in `/admin/products`, upload a photo to the fictional product; it
completes without an error. Both Railway services stay healthy.

## Step 10. Close the door

Vercel **Settings > Deployment Protection**: Vercel Authentication for **All
Deployments** (no paid add-on needed). Standard Protection leaves your domain
public. After this, visitors must sign in to Vercel first, and the smoke script
is expected to be blocked at the web address, so run it (step 6) before this, or
switch protection back to Standard while you test. The API address stays
public; do not share it.

**Check:** a private browser window on `https://staging.example.com` asks for a
Vercel sign-in.

To undo a bad deploy, see [Rollback](63_EV-074_staging_runbook.md#rollback).

## Sources

| Fact                                        | Page                                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------------------- |
| Railway SMTP only on Pro                    | https://docs.railway.com/reference/outbound-networking                                |
| Railway plans and prices                    | https://docs.railway.com/reference/pricing/plans                                      |
| Config as code deprecated                   | https://docs.railway.com/infrastructure-as-code                                       |
| PostGIS in Railway Postgres                 | https://docs.railway.com/guides/postgresql                                            |
| Backups                                     | https://docs.railway.com/volumes/backups                                              |
| Railway CLI database shell                  | https://docs.railway.com/cli/connect                                                  |
| Dockerfile detection, domains, Redis        | https://docs.railway.com/builds/dockerfiles, https://docs.railway.com/guides/public-networking, https://docs.railway.com/databases/redis |
| R2 subscription                             | https://developers.cloudflare.com/r2/get-started/                                     |
| Vercel sensitive variables                  | https://vercel.com/docs/environment-variables/sensitive-environment-variables          |
| Variable references, sealing                | https://docs.railway.com/guides/variables                                             |
| Pre-deploy, healthcheck, restart            | https://docs.railway.com/deployments/pre-deploy-command, https://docs.railway.com/deployments/healthchecks, https://docs.railway.com/deployments/restart-policy |
| Vercel Hobby non-commercial                 | https://vercel.com/legal/terms                                                        |
| Vercel Pro price                            | https://vercel.com/docs/plans/pro-plan                                                |
| Node.js versions, monorepo build, Corepack  | https://vercel.com/docs/functions/runtimes/node-js/node-js-versions, https://vercel.com/docs/builds/configure-a-build |
| Deployment protection                       | https://vercel.com/docs/deployment-protection                                         |
| Vercel client address headers, domains      | https://vercel.com/docs/headers/request-headers, https://vercel.com/docs/domains/working-with-domains/add-a-domain |
| Resend SMTP, quotas, domains                | https://resend.com/docs/send-with-smtp, https://resend.com/docs/knowledge-base/account-quotas-and-limits, https://resend.com/docs/dashboard/domains/introduction |
| R2 price, tokens, CORS, lifecycle           | https://developers.cloudflare.com/r2/pricing/, https://developers.cloudflare.com/r2/api/tokens/, https://developers.cloudflare.com/r2/buckets/cors/, https://developers.cloudflare.com/r2/buckets/object-lifecycles/ |
| Sentry plan, region, DSN, alerts            | https://sentry.io/pricing/, https://docs.sentry.io/organization/data-storage-location/, https://docs.sentry.io/concepts/key-terms/dsn-explainer/, https://docs.sentry.io/product/monitors-and-alerts/alerts/create-alerts/ |
| Queue needs `noeviction`                    | https://docs.bullmq.io/guide/going-to-production                                      |
