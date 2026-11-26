# EV-005 — Local browser sign-in and authorization evidence

The opt-in flow runs at `http://127.0.0.1:3000/auth-spike/email`. It uses the existing EVONE form components and the loopback API. The browser sends requests to a same-origin Next.js handler. The handler passes the session cookie to the development-only NestJS endpoint and builds its own JSON response from status fields. It forwards only the spike's cookie headers and retry timing. The code goes to a private local file. The API refuses production or a non-loopback bind, and both web routes return 404 unless enabled in development.

The session adapter resolves a verified Better Auth session to the existing `issuer + subject` identity pair. Tests pass this principal to the existing account, listing and catalogue services. An unprovisioned identity is denied. A global USER can list its own seller records and has no catalogue admin access. An explicit ADMIN grant enables catalogue access. Cross-account access and suspended accounts are denied. Sign-in creates no EVONE role or marketplace account automatically.

## Verification

| Command | Result |
| --- | --- |
| `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test:unit && pnpm build` | Passed |
| `pnpm test:integration` | 269 passed, including eight Better Auth integration checks |
| `pnpm --filter @evone/web test:e2e` | 260 passed and four existing skips |
| `git diff --check` | Passed |

The integration database ran the non-spatial migrations on PostgreSQL 18 with disposable Redis. A separate Chromium pass ran both real development servers at 375px and 1280px, verified keyboard focus, invalid code recovery, same-origin cookie persistence on reload, sign-out deletion, cross-origin denial and axe WCAG 2.2 AA. Screenshots contain synthetic email addresses and no codes.

- [390px sign-in error state](evidence/EV-005/local-email-390.png)
- [1280px code entry](evidence/EV-005/local-email-1280.png)

EV-005 remains open for live email delivery and a production-ready session integration. Existing marketplace HTTP endpoints still use their current guard.

The dependency audit flagged Next.js 16.4.4. Upgrade to a patched release before production session rollout. The local gateway builds its own response and forwards no upstream framing headers. [Next.js advisory](https://github.com/advisories/GHSA-pc58-hwjq-p385).

## Next.js patch verification

Updated `next` and `eslint-config-next` from 16.4.4 to 16.4.6. The [November security release](https://nextjs.org/blog/november-2026-security-release) identifies 16.4.5 as the first patched release.

- `pnpm install --frozen-lockfile` passed and `pnpm --filter @evone/web exec next --version` reported 16.4.6.
- `pnpm audit --prod --json` reports zero Next.js advisories. Three advisories remain across the Sentry and Prisma dependency trees.
- `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test:unit && pnpm build` passed.
- `pnpm test:integration` passed 269 tests. `pnpm test:e2e` passed 17 API tests and 260 browser tests with four existing skips. Both used disposable PostgreSQL and Redis. PostgreSQL ran all non-spatial migrations.
- Repeated the enabled loopback email flow at 375px and 1280px on Next.js 16.4.6. Code delivery, keyboard focus, cookie reload, sign-out, cross-origin denial and axe checks passed.
