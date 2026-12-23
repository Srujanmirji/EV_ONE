# EV-076 (preparation) — draft terms, privacy and support pages

Date: 2026-12-23. Branch: `feat/EV-076-policy-pages`. **EV-076 stays open**: it needs legal sign-off and real contact details, and depends on EV-074.

## What changed
- `/terms`, `/privacy`, `/support`, each with a "Draft, awaiting legal review" notice and `noindex, nofollow`. The noindex is hard-coded, so turning on `INDEXING_ENABLED` does not index the drafts.
- A second footer list, "Policies and help", links them. They are not in the header or `sitemap.xml`.
- Unit tests in `apps/web/lib/policy-pages.test.tsx`.
- No API, database, contract or dependency change.

## Where the privacy text comes from
It was written from the code on this base. If any of these change, change the page:
- Sign-in, session and rate limits: `apps/api/src/identity/email-auth.ts`, `apps/api/src/common/rate-limit.ts`. Better Auth's limiter stores the client IP unhashed in `auth_rate_limits` when production sign-in is on.
- Enquiries, dealer visibility, withdrawal, export, deletion request: `marketplace/enquiry.service.ts`, `marketplace/dealer.service.ts`, `account/account.service.ts`.
- Photos: `media/media.service.ts`, `media/image.ts`.
- Logs and error reports: `observability/telemetry.ts`, `observability/http.ts`.
- Browser storage: `apps/web/components/compare/tray.ts`.

## Placeholders the owner or counsel must fill
Company legal name; registered postal address; privacy contact email; support email, phone, hours and response time; grievance officer; service provider names and locations; legal disclosure policy; what hosting providers log and for how long; retention periods; time limit for privacy requests; suspension and appeal process; minimum age and eligibility; rights in uploaded content; warranties and liability; governing law and disputes; changes to terms and effective date.

The "Proposed rules for users" and every other sentence also need legal review. Nothing here is approved wording.

## Gaps the text states plainly (decide before publishing)
- No retention period, scheduled deletion or erasure. Sign-in rate-limit rows, which hold IP addresses, are pruned after two idle days by the worker (only when it has `DATABASE_URL`).
- Files from rejected photo uploads, and photos removed from a listing, stay in storage. Unfinished uploads are removed after 24 hours when the worker has the `MEDIA_*` values.
- Updated at wave 2 integration to match the merged cleanup job and deletion-request queue.
- No "report this listing" control.
- The account page (consent, export, deletion request) is flag-gated and may be off on a given deployment.
- Unknown: what hosting providers log (placeholder on the page), where data is stored, backups.

## Results
| Command | Result |
|---|---|
| `pnpm build` | pass; the three pages prerender as static |
| `pnpm format:check`, `lint`, `typecheck` | pass |
| `pnpm test:unit` | pass on the second run: api 153, web 162, contracts 38, ui 13, sdk 2. The first run had one failure in `apps/api/src/observability/http.test.ts` (concurrent log correlation), a file this branch does not change; cause not investigated |
| `pnpm contract:generate` | pass, no diff |
| `pnpm test:integration`, `db:migrate:verify` | not run: no API or database change |

Not done: no browser or Playwright run (per brief), so 375px/1280px layout, keyboard pass and rendered contrast are unverified.

## Text for shared docs
- `TASKS.md`, under EV-076 (leave unchecked): "Draft pages prepared (04_Delivery/72); awaiting legal review and contact details."
- `06_Reference/02_decision_register.md`: "Open for EV-076: operator identity and contacts, grievance officer, retention periods, pruning of sign-in rate-limit records and unused photo files."
- `API_CONTRACT.md`, `DATABASE.md`: no change.
