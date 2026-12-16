# EV-005 — Retire Clerk from the web app

EVONE email sign-in is the sole web auth flow. The seller and catalogue workspaces require explicit development and EVONE sign-in flags. Their same-origin gateways accept the EVONE HTTP-only cookie, strip unrelated cookies and bearer headers, and reject mismatched or missing origins for mutations. The old sign-in URL redirects to the email screen only when local sign-in is enabled. The retired browser token probe returns 404.

The web package has zero Clerk dependencies. NestJS still includes its separate legacy bearer fixture and auth probes while API coverage migrates. Production auth and live email acceptance remain open. Existing role and ownership policies continue to run in NestJS.

## Verification

| Command or check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Passed |
| `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test:unit && pnpm build` | Passed |
| Focused web gateway tests | 13 passed |
| `pnpm test:integration` | 270 passed |
| `pnpm test:e2e` | 17 API and 260 browser tests passed, with four existing browser skips |
| `git diff --check` | Passed |

The disposable PostgreSQL database ran all non-spatial migrations. A separate real-browser test used the opt-in EVONE development web/API servers and the loopback photo fixture. Seller draft creation, admin role denial, catalogue admin access, private photo upload and preview, keyboard controls, and sign-out denial passed on mobile and desktop. The old entry returned 307 to the local email screen in development. Production checks verified that the entry and retired probe remained inaccessible.
