# EV-005 — Local email-code authentication spike

EVONE selected first-party authentication with Better Auth inside the application. This spike uses Better Auth 1.7.28 with the existing Prisma client and isolated PostgreSQL tables. The capture callback holds synthetic codes in test memory. The handler rejects all addresses outside `example.test` and refuses production initialization. It has no registered server route or browser screen.

The handler accepts only the fixed loopback origin and the four operations exercised by the test harness. It sends one sign-in code, verifies the code, checks a session cookie or signs out. Responses carry minimal status data and never include the code or session token in JSON. The secure, HTTP-only session cookie represents a revocable database session. Better Auth telemetry and logging are disabled for the spike.

## Run the spike

On a migrated, disposable PostgreSQL database, set `DATABASE_URL` and run:

```bash
pnpm --filter @evone/db generate
pnpm --filter @evone/db build
pnpm --filter @evone/api test:integration test/local-email-spike.integration.test.ts
```

The test uses the actual Better Auth request handler and verifies one session from concurrent code submissions, code expiry, failed-attempt and resend limits, response and cookie attributes, session expiry and revocation, and rejection of cross-origin and non-synthetic requests. It supplies cookies in HTTP requests and does not verify browser cookie handling.

## Local verification

- `pnpm install --frozen-lockfile` passed.
- `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test:unit && pnpm build` passed.
- `pnpm test:integration` passed 268 tests (52 database and 216 API) against disposable PostgreSQL 18 and Redis. The focused spike suite passed all seven tests.
- Applied, rolled back and reapplied the migration on the disposable cluster. Rollback refused to drop populated auth tables. The live database matched the Prisma schema with only the PostGIS extension declaration omitted from the temporary comparison schema. The existing integration database ran all non-spatial migrations.
- `git diff --check` passed.

EV-005 remains in progress. The next implementation boundary is the same-origin browser flow and the NestJS authorization integration. Marketplace routes still use the existing development guard, and real email delivery remains unverified.
