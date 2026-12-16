# EV-005 — Development SMTP delivery evidence

The development sign-in page can send email codes through an SMTP relay. File capture remains the default. SMTP sends to one approved test address configured on the API. The public OpenAPI contract stays unchanged.

The API requires authenticated TLS for an external relay. The loopback-only SMTP test mode accepts synthetic sender and recipient addresses and refuses credentials. The existing development and origin guards apply to both transports. The browser receives only the transport name and session status. If the relay rejects a message, the gateway returns 503 and the form shows a retry message without exposing relay diagnostics.

## Verification

| Command | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Passed |
| `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test:unit && pnpm build` | Passed |
| `pnpm --filter @evone/api test:unit env.test.ts` | 21 passed |
| `pnpm --filter @evone/api test:integration local-email` | 9 passed |
| `pnpm test:integration` | 272 passed |
| `pnpm test:e2e` | 17 API tests and 260 browser tests passed. Four existing browser skips. |
| `pnpm contract:check` | Passed with no OpenAPI or SDK drift |
| `git diff --check` | Passed |

Integration ran against disposable PostgreSQL 18 with the non-spatial migrations and Redis. The SMTP test starts a loopback relay and exercises the actual NestJS endpoints. It verifies address restrictions on code requests and submissions, code delivery to the approved recipient, session creation and sign-out, and a sanitized error on delivery failure.

A separate Chromium smoke test used the real Next.js and NestJS development servers and a loopback relay at 375px and 1280px. It verified keyboard focus and submission, recovery from a rejected delivery, code entry, cookie persistence on reload, sign-out, and zero axe WCAG A/AA findings in the code-entry state. Screenshots confirmed the existing layout fits both widths. The Impeccable detector reported zero findings in the changed UI.

EV-005 remains open. Live acceptance requires a relay account, a verified sender and one approved test inbox. Production sign-in still requires separate acceptance. [Setup](../PROJECT_SETUP.md#send-development-codes-over-smtp).
