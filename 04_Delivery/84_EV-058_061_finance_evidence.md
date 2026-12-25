# EV-058 to EV-061: EMI estimate and consented finance requests

Date: 2026-12-25. Branch `feat/EV-058-finance`. Built under the owner decision of 2026-12-25 to build deferred tasks behind off-by-default flags.

**Nothing here is approved for real use.** EV-007 (legal and partner review) is open. There is no real partner, rate or offer. Consent wording is a draft (`finance-draft-1`).

## What was built

| Task | Delivered |
| --- | --- |
| EV-058 | `calculateEmi` in `packages/contracts/src/finance.ts` (BigInt fraction, rounded once, halves up; totals from the unrounded instalment), `POST /calculators/emi`, calculator on `/finance`. Principal 0 to 10 crore rupees, rate 0 to 60% with four decimals, 1 to 120 months. |
| EV-059 | Separate loan and insurance forms. One unticked box per approved partner; the API requires a literal `true` per partner. One consent row per partner and purpose with version and time. Withdrawal from the account page. |
| EV-060 | `finance_consents` is the outbox. The worker sweeps each minute. At send time it re-checks approval, purpose, consent, account state and open deletion requests, holding row locks. Five attempts, waiting 1, 2, 4, 8 minutes, then `FAILED`. One append-only `finance_events` row per attempt. |
| EV-061 | `/admin/finance` and `GET /admin/finance-leads`. Contact details are in the response only for the active admin the request is assigned to. Another admin must assign it. Reads, assignments and refusals are logged. |

## Switch

`FINANCE_LEADS_ENABLED=true` on API, worker and web. Unset means off in **every** environment, unlike the other workspace flags. With `NODE_ENV=production` there is no partner adapter, so no partner is listed, no request is accepted and nothing is sent.

Local use: `pnpm --filter @evone/api finance:demo-partner` creates "DEMO partner (not a real company)". It refuses production.

## Data rights

- Export (`financeLeads`) holds contact details, amounts, consents and partner names. It omits which staff saw them, and says so.
- Withdrawing one consent stops a queued send. Withdrawing all of them erases the contact columns.
- An open deletion request stops sending and new requests. Marking it **completed** ends every consent and erases the contact columns. This is the only erasure the deletion queue performs.
- Consent and event rows are kept.
- Withdrawal and the list of requests sit under `ACCOUNT_ENABLED`, so they still work if the finance flag is turned off.

## Migration

`20261225220000_finance_leads`: four new tables and four new enums; no existing enum or table is altered. `down.sql` refuses once records exist. Verified locally: deploy, rollback, redeploy, and `migrate diff` shows only the PostGIS extension (which cannot load here). `migrate:verify` was **not** run: it needs an empty PostGIS database.

## Checks

Run on the final code, local PostgreSQL (no PostGIS) and Redis.

| Command | Result |
| --- | --- |
| `pnpm format:check` | pass |
| `pnpm exec turbo run lint typecheck test:unit build` | 23 of 23 tasks; unit tests: API 256, web 189, contracts 52, UI 13, SDK 3 |
| `pnpm contract:check` | pass, no drift |
| `pnpm test:integration` | API 935, database 52, all pass |

New tests: EMI (`finance.test.ts`), flag default (`features.test.ts`), submission, dispatch, withdrawal, export, deletion and staff access (`finance.integration.test.ts`), one request per documented status (`contract.integration.test.ts`), web forms (`finance.test.tsx`). After the last review fixes (wording, one production test) the turbo gate, format check, the contract, finance and account integration tests (587) and `pnpm --filter @evone/api test:e2e` (18) passed again. Browser journeys were not run. No test runs the finance job through the worker process: its routing and schedule are covered only by the type check.

## Security review fixes (2026-12-26)

A queued request whose partner no longer accepts its purpose is marked `FAILED`. Every request with a consent that has not been withdrawn is listed to its owner (history without one is capped at 100). The public estimate and partner list are limited to 600 per address per 10 minutes, which applies only when `API_TRUSTED_PROXY_HOPS` is set.

## Not done

- No browser run: 375px and 1280px layout, keyboard pass, contrast and `/impeccable polish` are unchecked. The UI only reuses `@evone/ui` and existing tokens.
- No field-level encryption of contact details (PRD FIN-03 says "encrypted"), and no retention period or expiry.
- No real partner adapter, partner approval screen, or partner acknowledgement. A partner is approved by writing its row.
- `POST /admin/finance-leads/{id}/route` is not built: dispatch is automatic once consent exists. A `FAILED` request has no manual retry.
- Guest requests are not supported: withdrawal needs an account.
- A withdrawal after sending is recorded but not forwarded to the partner.
- Privacy and terms pages do not describe this sharing yet.

## Risks

- The consent row stores the wording version and partner id, not the text. Renaming a partner would change what the record appears to say; `DATABASE.md` planned a text hash.
- Behaviour change outside the flag: completing a deletion request now runs the finance erasure, and the admin screen wording says so.
- Delivery is at least once. A crash between the send and the commit resends; a real partner must dedupe on the idempotency key, and needs its own timeout below the 15 second transaction limit.
- "Assigned by another admin" needs two admins. Two colluding admins can read any request; the log records it.

## Proposed edits to shared documents (not applied)

**TASKS.md:** mark EV-058 to EV-061 `[~]`: "Built 2026-12-25 behind `FINANCE_LEADS_ENABLED` with a fake partner. Blocked from release by EV-007. [Evidence](04_Delivery/84_EV-058_061_finance_evidence.md)."

**API_CONTRACT.md:** `POST /calculators/emi {principalPaise, annualRatePercent, months}`; `GET /finance/partners?purpose=`; `POST /finance/leads/{loan,insurance}` (signed in, not guest); `GET /me/finance-leads`; `POST /me/finance-leads/consents/{id}/withdraw`; `GET /admin/finance-leads`; `POST /admin/finance-leads/{id}/assign {assigneeEmail|null}`. Remove `/route`.

**DATABASE.md:** `finance_partners`, `finance_leads`, `finance_consents`, `finance_events` replace the planned `consent_records` link and `lead_delivery_attempts`. Lead states are `QUEUED`, `SENT`, `FAILED`, `CANCELLED`.

**Deletion runbook:** "Marking a request done erases finance request contact details automatically. Tell any partner a request was already sent to, by the agreed channel."
