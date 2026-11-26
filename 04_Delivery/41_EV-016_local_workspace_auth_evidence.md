# EV-016 — Opt-in EVONE sessions for local workspaces

The local seller and catalogue workspaces now use EVONE's Better Auth cookie when both development servers enable the local email flow. The sign-in screen offers a return link to the originating workspace. The Next.js gateways forward the EVONE cookie only, and both servers require the loopback origin for writes. NestJS resolves the database-backed session to the same actor format used by the existing permission services.

## Verification

| Check | Result |
| --- | --- |
| `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test:unit && pnpm build` | Passed |
| `pnpm test:integration` | 270 passed (52 database, 218 API) |
| `pnpm test:e2e` | 17 API tests and 260 browser tests passed, with four existing browser skips |
| `git diff --check` | Passed |

The new NestJS HTTP test signs in two synthetic users, denies an unprovisioned session and a legacy bearer in session mode, rejects missing and foreign origins, checks seller draft ownership, confirms exact catalogue grants and rejects suspended and signed-out requests. Local PostgreSQL 18 ran all non-spatial migrations. Redis and all test data were disposable.

A separate Chromium pass used the real opt-in development web/API servers. A seller signed in at 375px, created a draft and was denied access to catalogue admin. An admin signed in at 1280px, loaded the catalogue and could not read the seller's draft. Sign-out cleared the cookie and denied both private gateways. Keyboard focus, horizontal overflow and axe WCAG 2.2 AA checks passed.

- [Seller at 375px](evidence/EV-016/local-seller-375.png)
- [Catalogue admin at 1280px](evidence/EV-016/local-admin-1280.png)

Production auth, live email delivery and private media are outside this opt-in slice. The legacy development bearer path remains for fixtures and routes that have yet to migrate. EV-016 remains in progress.
