# EV-016 — Retire Clerk from the API

The Next.js and NestJS workspaces now use EVONE-owned Better Auth sessions. NestJS removed the legacy Clerk SDK, JWT verifier, bearer guard and configuration. The identity status and scoped-access probes use the same cookie guard as the seller, catalogue and private media routes. OpenAPI and the generated SDK describe the EVONE cookie security scheme. Public routes are unchanged.

The server checks the database session and then applies its existing account status, exact scopes, roles and resource ownership checks. Integration tests migrated from external bearer fixtures to disposable EVONE sessions. Real email-code HTTP tests continue to verify sign-in and revocation. Missing, malformed, expired and revoked sessions are denied, and invalid sessions cannot create authorization audit decisions.

## Verification

| Command | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Passed |
| `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test:unit && pnpm build` | Passed |
| `pnpm contract:check` | Passed |
| `pnpm test:integration` | 271 passed (52 database and 219 API) |
| `pnpm test:e2e` | 17 API and 260 browser tests passed, with four existing skips |
| `git diff --check` | Passed |

The real browser smoke passed seller and catalogue role isolation, private photo upload and preview, keyboard navigation, sign-out and axe checks at 375px and 1280px.

Local checks used disposable PostgreSQL 18 with the non-spatial migrations and disposable Redis. Remaining launch gates include live email transport, production session enablement and live private R2 acceptance. Current media configuration permits loopback fixtures only.
