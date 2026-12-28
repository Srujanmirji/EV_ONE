# EV-005/016/017: accounts on sign-in and configurable production sign-in

Branch `feat/EV-005-live-signin`. Verified locally only. No live SMTP, hosting or HTTPS origin was used. Tasks stay `[~]`.

## What changed
- First verified email-code session creates an ACTIVE `User` with a GLOBAL `USER` grant (`databaseHooks` in `local-email-spike.ts`, `identity/accounts.ts`). Only when no account exists: suspended accounts and removed grants are left alone. A provisioning failure fails the sign-in.
- Operator grant of EDITOR, MODERATOR or ADMIN: `pnpm --filter @evone/api role:grant <email> <ROLE>` (build first). No HTTP route. Refuses unknown or suspended accounts.
- Production sign-in, off by default. API needs `NODE_ENV=production`, `AUTH_ENABLED=true`, `AUTH_PUBLIC_ORIGIN` (exact HTTPS origin), `AUTH_SECRET`, `AUTH_PROXY_SECRET`, `AUTH_SMTP_{HOST,PORT,TLS,FROM,USER,PASSWORD}` (TLS `starttls` or `implicit`). Web needs `AUTH_ENABLED`, `AUTH_PUBLIC_ORIGIN`, `AUTH_PROXY_SECRET`, `AUTH_CLIENT_IP_HEADER` and an HTTPS `API_BASE_URL`.
- Auth operations on the API answer only to the web server (proxy secret), which passes the client IP.
- Production rate limits are in Postgres (`auth_rate_limits`, migration `20261224100000` with `down.sql`): 10 code emails per IP and 5 per address per 15 minutes, 120 session reads per IP per minute. Development keeps the in-memory limits. Since 2026-12-28 a failed send is not counted against the address; all send attempts are capped at 5 per client for an address and 10 per address per 15 minutes.
- `/login` replaces the `/auth-spike/email` page. Web feature flags use one `authEnabled`. Development capture and test-SMTP modes are unchanged.

## Results
| Command | Result |
|---|---|
| `pnpm format:check`, `lint`, `typecheck`, `test:unit`, `build` | pass |
| `pnpm contract:generate`, `contract:check` | pass, no generated file changed |
| `pnpm test:integration` | db 52/52 pass; api 548/550, 2 fail in `listing-badges.integration.test.ts` (below) |
| `pnpm db:migrate:verify` | **fails**: local PostGIS library does not load (below) |
| `test:e2e` (Playwright) | not run, per the parallel-agent rule |

New negative tests (`local-auth-production.integration.test.ts`, config and web tests): expired, revoked, suspended, wrong origin, cross-account, missing or wrong proxy secret, rate limits across instances, removed grant not restored.

## Not verified
- PostGIS 3.7.0 does not load into the local PostgreSQL 18.6 (`_DatumGetHeapTupleHeader` missing). In `evone_identity` only, `20261103150159_enable_postgis` was marked applied so the other migrations could run. The new `down.sql` then `migration.sql` were run by hand with `psql`; `migrate diff` showed only the missing extension. CI must run `db:migrate:verify`.
- The two `listing-badges` failures are in a file this branch does not touch: one "expires" case fails on a 4-second window, and one "not JSON" case passed on the first run and then hit a unique constraint left by it.
- No browser check of `/login` at 375px or 1280px and no keyboard pass. The page reuses the earlier sign-in form and components.
- No real SMTP delivery or deployed cookie/origin behaviour. No independent security review.

## Not done and risks
- Media still requires `LOCAL_EMAIL_AUTH_ENABLED` (`media/config.ts`, owned by another agent): live storage must also accept production auth.
- Seller notices are still sent only to the development capture inbox.
- Turning `AUTH_ENABLED` on makes every session-protected API route live, including cart routes: `CART_ENABLED` hides only the web screens.
- The issuer (`urn:evone:local-email-spike`), cookie name, `auth_spike_*` tables and `/api/v1/dev/email-auth` path keep their spike names. Changing the issuer after real users exist needs a data migration.
- Sessions still last one hour without refresh.
- Role grants are not written to the audit table.
- Someone using two or more clients can use up another person's 5 codes, or their 10 attempts during a mail outage, and block their sign-in for 15 minutes.
- The client IP is only as trustworthy as the header named in `AUTH_CLIENT_IP_HEADER`: the host must overwrite it.

## Text for shared documents
**Decision register:** "First verified email sign-in creates an ACTIVE account with the GLOBAL USER role. This replaces 'new users are SUSPENDED' for identities created by sign-in. Existing accounts are never changed. EDITOR, MODERATOR and ADMIN are granted only by the operator script."

**TASKS.md (EV-005, EV-016, EV-017):** "Production sign-in is implemented behind `AUTH_ENABLED`, disabled by default; hosted acceptance open. [Evidence](04_Delivery/58_EV-005_live_signin_evidence.md)."

**DATABASE.md:** "`auth_rate_limits(id, key unique, count, last_request)`: disposable sign-in rate-limit counters."

**API_CONTRACT.md:** "In production the auth operations require `x-evone-proxy-secret` and `x-evone-client-ip` from the web server. They stay outside the public OpenAPI."
