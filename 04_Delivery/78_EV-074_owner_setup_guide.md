# EV-074: staging setup guide for the owner

Click by click, in order, with a check after each step. Nothing here has been run
against a real provider. Provider facts were read in the providers' documentation
on 2026-12-23 and rechecked on 2026-12-27 ([sources](#sources)); **(unverified)** marks what was not
confirmed. Button names may differ slightly. The
[runbook](63_EV-074_staging_runbook.md) has the background.

## Read first

- **Railway Pro is not needed.** Below Pro, Railway blocks outbound SMTP, so
  EVONE sends email through Resend's HTTPS API. SMTP stays available if you move
  to Pro.
- **Use your existing Railway account, in a new project named EVONE.** Do not
  change its other projects. They share its plan, usage and bill.
- **Vercel Hobby is for personal, non-commercial use only.** EVONE is a commercial
  product, so plan on Vercel Pro.

| Service      | Used for              | Cost (USD, before tax)                                                                           |
| ------------ | --------------------- | ------------------------------------------------------------------------------------------------ |
| Domain + DNS | Web and email address | Depends on registrar and ending **(unverified)**                                                 |
| Railway      | API, worker, database | Your existing plan; usage by these four services is added to it                                  |
| Vercel Pro   | Web app               | $20 a month, includes one deploying seat and $20 of usage                                        |
| Resend       | Email                 | Free: 3,000 a month, 100 a day, 3 domains                                                        |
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

Staging holds fictional data and test email addresses only: with
`NODE_ENV=production` every record is treated as real. Never reuse or promote
its database.

## Step 1. Accounts and names

1. Sign in to your existing Railway account. Create accounts on Vercel,
   Cloudflare, Resend and Sentry, using the GitHub account that owns the
   repository where asked. Turn on two-factor sign-in on each.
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

1. Check the plan of the workspace: it must be **Hobby or higher**. EVONE needs
   four services; the Free plan allows three in a project, and the Trial is a
   one-time $5 credit for 30 days. Usage above the plan's included amount is
   billed to the shared workspace. In **Usage**, set an email alert. Be careful
   with a **hard limit**: reaching it takes everything in the workspace offline,
   including your other projects.
2. **New project**, named `EVONE`. Rename its environment to `staging`.
3. **+ New > Database > PostgreSQL**. Railway's Postgres image includes PostGIS;
   the first API deploy switches it on. Keep the service name `Postgres`.
4. **+ New > Database > Redis**. Keep the service name `Redis`.
5. Postgres volume, **Backups** tab: turn on Daily, Weekly and Monthly. Below
   Pro new databases start with no schedule. Backups are billed. Railway's own
   pages disagree on whether plans below Pro have them **(unverified)**; if the
   tab does not offer them, do the EV-075 restore drill with `pg_dump`
   ([restore runbook](71_EV-075_backup_restore_runbook.md)).
6. Set the database clock to UTC. Install the Railway CLI
   (`npm i -g @railway/cli`, then `railway login` and `railway link`) and `psql`
   on your computer. `railway connect` and `railway ssh` need an SSH key: create
   one with `ssh-keygen -t ed25519` if you have none, then run
   `railway ssh keys add`. In `railway link`, pick the `EVONE` project. Run
   `railway connect Postgres` (it tunnels over SSH when the database has no
   public address), then
   `ALTER DATABASE <name> SET timezone TO 'UTC';`
   (`SELECT current_database();` prints the name). Reconnect.

**Check:** `SHOW timezone;` prints `UTC`, and
`SELECT name FROM pg_available_extensions WHERE name = 'postgis';` returns one
row (none: redeploy the database to pull the current image; still none: stop).
`redis-cli` has no native Windows build, so run it inside the service:
`railway ssh -s Redis`, then `redis-cli -u "$REDIS_URL"` **(unverified)**.
`CONFIG GET maxmemory-policy` shows `noeviction`, which the job queue needs.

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

Also turn on **Wait for CI** in the service's source settings. Every merge to
`main` redeploys the service, and the `api` deploy runs migrations; without it
a commit whose checks fail can still go live.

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
Then run `railway ssh -s api` and
`node apps/api/dist/observability/smoke.js`. It exits 0, the `telemetry.test`
issue appears in Sentry and the alert email arrives.

## Step 5. Worker service (Railway)

Same repository again, service name `worker`, **no domain**. Settings (from
`infra/railway/worker.json`): no pre-deploy command; start command
`node apps/api/dist/worker.js`; healthcheck path `/health/ready`, timeout `120`;
restart On Failure, 5 retries. Turn on **Wait for CI** here too.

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

1. Choose **Pro**, then set a budget under **Spend Management**. A budget only
   notifies; to cap spending also turn on **Pause production deployments**, which
   takes the site offline when the budget is reached.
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

**Now do [step 10](#step-10-close-the-door)**, before sign-in and uploads are
switched on, then continue with step 7.

## Step 7. Email (Resend) and sign-in

1. Resend **Domains > Add domain**: `send.example.com`. Create at your DNS
   provider every record Resend shows. Wait until it says **Verified**.
2. **API Keys > Create**, twice: one key for the API, one for the worker, each
   with **Sending access** only, restricted to `send.example.com`. A key is shown
   once.
3. Railway, `api` variables:

| Name                   | Value                         | Secret |
| ---------------------- | ----------------------------- | ------ |
| `AUTH_ENABLED`         | `true`                        | No     |
| `AUTH_PUBLIC_ORIGIN`   | `https://staging.example.com` | No     |
| `AUTH_SECRET`          | From the secrets script       | Yes    |
| `AUTH_PROXY_SECRET`    | From the secrets script       | Yes    |
| `AUTH_EMAIL_TRANSPORT` | `resend`                      | No     |
| `AUTH_RESEND_API_KEY`  | The API's Resend key          | Yes    |
| `AUTH_RESEND_FROM`     | `no-reply@send.example.com`   | No     |

The sender is a bare address: `EVONE <no-reply@...>` is refused and the service
will not start.

4. Railway, `worker` variables:

| Name                     | Value                       | Secret |
| ------------------------ | --------------------------- | ------ |
| `EMAIL_NOTICES_ENABLED`  | `true`                      | No     |
| `NOTICE_EMAIL_TRANSPORT` | `resend`                    | No     |
| `NOTICE_RESEND_API_KEY`  | The worker's Resend key     | Yes    |
| `NOTICE_RESEND_FROM`     | `no-reply@send.example.com` | No     |

**Only if you move to Railway Pro and prefer SMTP:** leave the `*_EMAIL_TRANSPORT`
and `*_RESEND_*` names unset. On `api` set `AUTH_SMTP_HOST=smtp.resend.com`,
`AUTH_SMTP_PORT=465`, `AUTH_SMTP_TLS=implicit`, `AUTH_SMTP_FROM`,
`AUTH_SMTP_USER=resend` and `AUTH_SMTP_PASSWORD` (the key, **secret**); on
`worker` the same values under `NOTICE_SMTP_*`. Redeploy after upgrading.

5. Vercel: `AUTH_ENABLED=true`, the same `AUTH_PUBLIC_ORIGIN`, the same
   `AUTH_PROXY_SECRET` (**secret**, must match the API exactly), and
   `AUTH_CLIENT_IP_HEADER=x-real-ip`.
6. Redeploy `api`, `worker` and the web.

**Check:** open `https://staging.example.com/login`, enter your address, receive
the code and sign in. If no email arrives, look at Resend's log and the `api`
log. Then do the forged-address test in
[runbook section 7.1](63_EV-074_staging_runbook.md#71-sign-in) before anyone else
uses the site.

Leave `API_TRUSTED_PROXY_HOPS` unset (runbook section 7.2).

## Step 8. Roles and workspaces

1. In `railway ssh -s api`:
   `node apps/api/dist/identity/grant-role-cli.js <your-email> ADMIN`.
   Approvals need a second admin, so sign in with a second test address and
   grant it too.
2. Set the workspaces you want to `true` on **both** `api` (Railway) and the web
   (Vercel): `ACCOUNT_ENABLED`, `ARTICLE_EDITOR_ENABLED`,
   `CATALOGUE_EDITOR_ENABLED`, `DEALERS_ENABLED`, `DELETION_ADMIN_ENABLED`,
   `ENQUIRIES_ENABLED`, `LISTING_REVIEW_ENABLED`, `LOCAL_SELL_ENABLED`,
   `PRODUCT_ADMIN_ENABLED`, `VERIFICATION_ADMIN_ENABLED`. Leave `CART_ENABLED`
   and `CHECKOUT_ENABLED` unset (the pilot sells nothing), and also
   `CHARGING_ENABLED` and `FINANCE_LEADS_ENABLED`.
3. Redeploy both. Then, from the repository, listing the flags you set:
   `node scripts/staging-smoke.mjs https://staging.example.com <api-url> --enabled=AUTH,ACCOUNT_ENABLED,...`

**Check:** the smoke script ends in `OK`, and signed in as admin,
`/admin/products` opens and saving a fictional product works.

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

A partly filled set stops the service from starting. So does a `MEDIA_ENDPOINT`
with a trailing slash or a bucket name on the end.

6. Vercel: `MEDIA_ORIGIN` = the same address as `MEDIA_ENDPOINT`, no trailing
   slash. Redeploy the web (this value is read at build time), then `api` and
   `worker`.

**Check:** in `/admin/products`, upload a photo to the fictional product; it
completes without an error. Both Railway services stay healthy.

## Step 10. Close the door

Vercel **Settings > Deployment Protection**: Vercel Authentication for **All
Deployments** (no paid add-on needed). Standard Protection leaves your domain
public. After this, visitors must sign in to Vercel first. To run the smoke
script afterwards (step 8), create Vercel's "Protection Bypass for Automation"
secret and set it in your shell as `VERCEL_AUTOMATION_BYPASS_SECRET`, never in a
file. The script's http-to-https check sends no secret, and it has not been run
against a protected site **(unverified)**. The API address stays public; do not
share it.

When steps 7 to 9 are done, work through the
[acceptance checklist](77_EV-074_staging_acceptance_checklist.md).

**Check:** a private browser window on `https://staging.example.com` asks for a
Vercel sign-in.

To undo a bad deploy, see [Rollback](63_EV-074_staging_runbook.md#rollback).

## Sources

| Fact                                        | Page                                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------------------- |
| Railway SMTP only on Pro                    | https://docs.railway.com/networking/outbound-networking                               |
| Railway usage limits                        | https://docs.railway.com/reference/usage-limits                                       |
| Resend HTTPS API                            | https://resend.com/docs/api-reference/emails/send-email                               |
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
| Railway deploys on push, Wait for CI        | https://docs.railway.com/guides/github-autodeploys                                    |
| Railway SSH keys                            | https://docs.railway.com/cli/ssh                                                      |
| Railway project and service limits          | https://railway.com/pricing.md                                                        |
| Vercel budgets                              | https://vercel.com/docs/spend-management                                              |
| Resend key permissions                      | https://resend.com/docs/api-reference/api-keys/create-api-key                         |
