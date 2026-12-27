# EV-070: privacy, authentication, authorization and security audit

Audited `origin/main` at `a929c3e` by reading the code, plus `pnpm audit`. This is a source review by one agent. It is not a penetration test, and nothing hosted was probed.

## Result

No critical or high severity issue was found in the application code. `pnpm audit` reported 2 critical, 5 high and 6 moderate advisories in transitive dependencies; after this change it reports 3 moderate.

## Findings

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Critical (tooling) | `vite` 8.3.5: a network-exposed dev server permits remote code execution. Pulled in by test tooling and the `better-auth` peer `vitest`; no EVONE process runs a Vite dev server. | Fixed: override to 8.3.7 |
| 2 | Critical and high (tooling) | `cross-spawn` 7.0.6 command and argument injection on Windows. Path is the Prisma CLI's dev tooling. | Fixed: 7.1.2 |
| 3 | High | `effect` ReDoS, `mysql2` SQL injection, `parse5` denial of service. Transitive; EVONE uses PostgreSQL and parses no user HTML. | Fixed: 3.22.6, 3.27.0, 8.1.1 |
| 4 | Medium | A moderator or admin who belongs to a dealer could submit, approve or revoke an inspection badge for that dealer's listings. Listing moderation already excluded this; badge administration only excluded the person's own listings. | Fixed, with a test |
| 5 | Medium | The public sign-in relay (`/auth-spike/email/*`, now `/auth/email/*`) read a request body of any size before forwarding it. | Fixed: 4 KiB cap, 413 |
| 6 | Medium | No write limit on the data export (reads every table holding the person's data) or on deletion request and cancel (each pair adds a row). | Fixed: 5 exports and 10 deletion changes per hour per user |
| 7 | Moderate | `glob` (one advisory) and `minimatch` (two) under `@sentry/node` build plugins and ESLint. The fixes are major upgrades and the patterns are not user input. | Open |
| 8 | Low | Signed-in writes other than those listed in `rate-limit.ts` are unlimited, and each authorised request writes an audit row, so one account can grow `audit_events` quickly. A general per-user write limit would bound it. | Open |
| 9 | Low | No per-user storage quota; abandoned uploads stay in `quarantine/`. A bucket lifecycle rule on that prefix fixes the second. | Open |
| 10 | Low | Web CSP allows inline scripts (noted in `security-headers.ts`). The API sends no `nosniff` on JSON responses. | Open |
| 11 | Low | `POST /calculators/ev-savings` is public and unlimited. It is pure arithmetic with a 100 KiB body limit. | Accepted |
| 12 | Low | CI actions are pinned by tag, not by commit SHA. | Open |

## Deployment conditions (configuration, not code)

- `NODE_ENV=production` must be set on API, worker and web. The default is `development`, which shows demo records.
- The API trusts `X-Forwarded-For` only as far as `API_TRUSTED_PROXY_HOPS` says, and the web gateway forwards the header it receives. The hop count must match the real chain, or a direct caller can choose the address the per-address limits count.
- `AUTH_CLIENT_IP_HEADER` must name a header the hosting platform overwrites.
- Write limits fail open while Redis is unreachable.

## Who can call what

Public, no session: `GET health/live`, `health/ready` (dependency names and up/down only), `brands`, `models`, `brands/:b/models/:m`, `variants/:id`, `compare`, `listings`, `used-evs/:slug`, photos of visible listings and products, `sellers/:id`, `dealers/:id`, `products`, `products/:slug`, `articles`, `articles/:slug`, `POST calculators/ev-savings`.

`/dev/email-auth/*` exists only when sign-in is configured. In production it also needs the proxy secret, so only the web server can call it.

Everything else runs `WorkspaceAuthGuard`: a valid session, and for every non-GET request an `Origin` equal to the web origin. The role is then read from the database inside each service.

| Routes | Who |
|---|---|
| `me/consents`, `me/export`, `me/delete-request` | Any account, own rows only (also when suspended) |
| `me/favourites`, `me/enquiries`, `listings/:id/enquiries`, `seller/enquiries`, `cart` | Active USER or ADMIN, own rows only |
| `seller/listings`, `listings/*`, `media/*` | Active USER or ADMIN, owner only; dealer listings also need current membership |
| `dealer/me`, `dealer/applications`, `dealer/invites/accept` | Active USER or ADMIN |
| `dealer/:id/*` | Member of that approved dealer; invites and removals need OWNER |
| `admin/dealers*` | ADMIN, not for their own dealer |
| `admin/listings*` | MODERATOR or ADMIN, not their own or their dealer's |
| `admin/verifications*`, `admin/verification-listings`, `admin/inspection-partners` | MODERATOR or ADMIN, not their own or their dealer's; partner register and activate need ADMIN, two people |
| `admin/products*`, `admin/product-*` | ADMIN |
| `admin/catalogue/drafts*`, `admin/articles*` | EDITOR (own drafts) or ADMIN; review needs a different ADMIN |
| `auth/session`, `auth/access/:scope/:id` | Signed in; access is checked per scope |

No HTTP route grants EDITOR, MODERATOR or ADMIN.

## Checked and found sound

- CSRF: API guard and both web relays compare `Origin` (and the web ones `Host`); session cookie is `__Secure-`, HttpOnly, SameSite=Lax.
- Web gateways forward only anchored method and path patterns.
- Injection: raw SQL uses tagged templates only; no `*Unsafe` calls. The one `dangerouslySetInnerHTML` (listing JSON-LD) escapes `<`. Stored source URLs must be `https` without credentials.
- Sign-in: code expiry, attempt and send limits, wrong-code cap, encrypted code storage, `next` allow-list.
- Logs: API telemetry keeps an allow-list of fields; request bodies, headers and error text are dropped. Web server logs hold error messages from public reads only.
- Secrets: a pattern scan of tracked files found no keys; only `.env.example` files are committed.
- Photos: size and type bound at signing, re-encoded before serving, originals never served.

## Text for the integrator

`API_CONTRACT.md`: `GET /me/export`, `POST /me/delete-request` and `DELETE /me/delete-request` can answer `429` with `Retry-After`.

`TASKS.md`, EV-070: "2026-12-23: source and dependency audit done; no open critical or high finding. Hosted checks (headers, TLS, proxy hops) remain for staging. [Evidence](04_Delivery/70_EV-070_security_evidence.md)."

## Commands and results

On macOS, Node 24.18.0, with other agents loading the machine (load average about 40). The PostGIS migration was stubbed for the local run and restored; CI runs real PostGIS.

| Command | Result |
|---|---|
| `pnpm format:check`, `lint`, `typecheck`, `build`, `contract:generate` | Pass |
| `pnpm test:unit --continue` | Pass: sdk 2, contracts 38, ui 13, api 153, web 159. A first run had one `ui` gallery test exceed its 5 s timeout under load. |
| API integration (`--testTimeout=60000`) | 845 of 846 passed; the failure was the fixture of the new dealer test, fixed, and that file then passed 3 of 3. |
| DB integration (`--testTimeout=60000`) | 52 of 52. A first run at default timeouts had two timeout failures. |
| `pnpm audit` | 3 moderate (was 2 critical, 5 high, 6 moderate) |

Not run: Playwright browser tests (another agent owns the browser), Docker image build.

No migration was needed.

## Dependency audit, 2026-12-27

This replaces the counts above, and reopens part of finding 3.

| Command | Result on 2026-12-27, repeated 2026-12-28 |
|---|---|
| `pnpm audit` | 1 high, 4 moderate. **Open** |
| `pnpm audit --prod --audit-level high` | Exit 0: no high or critical; the 4 moderate are reported |

- High: `parse5` 7 denial of service (GHSA-wp8c-jm64-5g84), back through `jest-expo` and `jsdom` in `apps/mobile`. Test tooling only.
- Moderate: four `glob` and `minimatch` advisories, under `@sentry/node` build plugins and Expo. These are in the production dependency tree.

CI now runs the `--prod` command in its own `audit` job (not yet run). It does not cover development dependencies, so the `parse5` advisory does not fail it.
