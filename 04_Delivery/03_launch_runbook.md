# Production Launch, Pilot Operations, and Incident Runbook

## T-minus gate checklist (go/no-go sheet)

Status on 2026-12-28: **no gate has passed.** Local tests and drills are listed as groundwork; they do not pass a hosted, legal or partner gate. To pass a line, replace `Open` with `Passed`, the date and a link to the evidence.

| Gate | Status | Groundwork so far | Owner |
|---|---|---|---|
| UI baseline signed off; no fabricated inventory, ratings, partners or metrics | Open | [Homepage](75_EV-062_homepage_evidence.md); claims audit below, not run on a hosted database | Owner |
| Public claims audit passes on the launch database (see below) | Open | Command exists | Owner |
| Agreements on seller listings and photos; domain, support inbox, business contact | Open | None | Owner |
| Sign-in configured on the real web origin and sender domain (EVONE email codes; no outside auth vendor) | Open | [Local only](58_EV-005_live_signin_evidence.md); setup in [runbook 63](63_EV-074_staging_runbook.md) 7.1 | Owner |
| Charging data source, attribution and caching permissions reviewed | Open; flag off | [Fictional stations only](83_EV-051-054_charging_evidence.md) | Owner |
| Loan and insurance features legally reviewed; off if not approved | Open (EV-007 deferred); flag off | [Fake partner only](84_EV-058_061_finance_evidence.md) | Owner, legal adviser |
| Consent, privacy, terms, refunds and shipping policies approved and reachable | Open | [Drafts awaiting legal review](72_EV-076_policy_pages_evidence.md) | Owner, legal adviser |
| Accessibility, SEO and performance tested; no broken CTAs | Open | [Local browser journeys](74_EV-073_journeys_evidence.md); no hosted performance measurement | Owner |
| Secure upload, moderation and fraudulent listing reporting operational | Open | Integration tests; [staging steps](77_EV-074_staging_acceptance_checklist.md) not run | Owner |
| Razorpay production account, webhook signature and reconciliation tested | Open; checkout off | [Never run against Razorpay](82_EV-044_checkout_evidence.md) | Owner |
| Production database migrated, indexes and backups verified, restore rehearsed | Open | [Local drill](85_batch3_docs_content_evidence.md); [restore runbook](71_EV-075_backup_restore_runbook.md) | Owner |
| Sentry alert or on-call receiver tested; provider quotas and budgets set | Open | [Local only](22_EV-019_observability_evidence.md) | Owner |
| Payment pending, refund and support playbook exists | Open | None written | Owner |
| Feature flags disable payments, finance, leads and charger status independently | Open until the smoke script passes on the host | Table under Rollback | Owner |

**Claims audit.** Build `@evone/db`, set `DATABASE_URL` in the shell to the launch database, then run `pnpm audit:claims` (read-only). Exit 0 means no violations; lines starting `note` are expired or inactive-partner badges, which public pages already hide. Exit 1 means violations, or that the command failed (the message says which).

## Release day
1. Check DB backup and deployment tag.
2. Apply safe migration in staged sequence.
3. Deploy backend and worker, smoke `/health` and authenticated routes.
4. Deploy web/admin, validate metadata, assets, robot/sitemap.
5. Run live non-financial smoke: search, listing view, save, create draft, moderation.
6. Controlled low-value live accessory test with refund in authorized business environment; no false test purchases with third parties.
7. Confirm email, outbox and logs redacted; verify role boundaries.
8. Open traffic gradually; watch errors, map spend, payment recon and enquiry spam.

## On-call dashboard
HTTP error rate, API p95, failed auth rate, DB connections, jobs queued/DLQ, payment mismatch count, partner lead sends, charging provider quota/errors, unusual listing reports, support queue.

## Rollback
Disable dangerous integration by feature flag immediately; roll back app deployments to last known-good tag; DB schema backwards-compatible per expand/contract; notify customers for transactional errors and reconcile payment status. Never delete payment evidence to “fix” mismatch.

### Feature flags

A flag is on only when its value is exactly `true`. To switch off, set `false` on every service in the second column, then restart the API and worker and redeploy the web (a changed variable does not reach a running service). The API's value is what stops the data; set it first.

"Smoke" means `node scripts/staging-smoke.mjs <web> <api> [--enabled=AUTH,...]` ([runbook 63](63_EV-074_staging_runbook.md) 7.5) ends in `OK` with this name left out of `--enabled`. It sends GET requests only and cannot see the worker.

| Flag | Set on | Turns off | Still running or visible when off | Proof it is off |
|---|---|---|---|---|
| `AUTH_ENABLED` | API, web | Email sign-in and every signed-in page | Public pages and listings, payment webhook, worker jobs. Turn the workspace flags off too, or their API routes answer 401 instead of 404 | Smoke with no `--enabled`: `/login` and `/auth/email/session` are 404 |
| `LOCAL_EMAIL_AUTH_ENABLED` | Development only | Local sign-in | Never set on a hosted service; the web ignores it in production | The name is absent from every hosted service |
| `ACCOUNT_ENABLED` | API, web | Account page, consent history and withdrawal, data export, deletion request | Filed deletion requests stay. Handle data requests by hand while off | Smoke |
| `ARTICLE_EDITOR_ENABLED` | API, web | Article editor | Published articles stay public and cannot be unpublished | Smoke |
| `AUDIT_ADMIN_ENABLED` | API, web | Reading the audit log | Audit rows are still written | Smoke |
| `CART_ENABLED` | API, web | Cart | Stored cart rows. Keep off: the pilot sells nothing | Smoke (cannot be listed as on) |
| `CATALOGUE_EDITOR_ENABLED` | API, web | Catalogue drafts and review | The published catalogue stays public | Smoke |
| `CHARGING_ENABLED` | API, web | Station list and pages, error reports, staff queue | Stored stations and reports | Smoke (also checks that `/charging` says it is not available) |
| `CHECKOUT_ENABLED` | API, web, worker | Quote, payment, order pages, staff cancel, refund and reconcile | The payment webhook answers while the `PAYMENT_*` settings are complete and valid ([evidence 82](82_EV-044_checkout_evidence.md)). The worker still expires unpaid orders, and asks the provider first when it has those settings. Refunds must be made in the provider's dashboard | Smoke (cannot be listed as on). The webhook: an unsigned `POST /api/v1/payments/webhook` answers 404 when unconfigured, 400 when configured |
| `DEALERS_ENABLED` | API, web | Dealer console and dealer review | Public dealer profiles and listings | Smoke |
| `DELETION_ADMIN_ENABLED` | API, web | Deletion request queue | People can still file requests while accounts are on; nobody can work them | Smoke |
| `ENQUIRIES_ENABLED` | API, web | New enquiries, saved listings, seller inbox | Stored enquiries; the worker can still email notices for recent ones | Smoke |
| `EMAIL_NOTICES_ENABLED` | Worker | Enquiry, listing review and order emails | Sign-in codes (sent by the API). Events older than 24 hours are never mailed later | The worker's value is not `true` after restart, and `SELECT max(sent_at) FROM email_notices;` stops advancing |
| `FINANCE_LEADS_ENABLED` | API, web, worker | EMI estimate, partner list, lead forms, staff queue, dispatch | Stored leads and consents; consent can still be withdrawn from the account page while accounts are on. Dispatch continues until the worker is off too | Smoke (also checks `/finance`), and the worker's value is not `true` after restart |
| `LISTING_REVIEW_ENABLED` | API, web | Moderation queue, take-down, public listing reports | Published listings stay public and **cannot be reported or taken down**. To remove a listing, keep this on | Smoke |
| `LOCAL_SELL_ENABLED` | API, web | Seller create, edit, submit and status changes | Published listings stay public; individual sellers cannot mark them sold or withdraw them | Smoke |
| `PRODUCT_ADMIN_ENABLED` | API, web | Product admin | Published products stay public and cannot be hidden | Smoke |
| `VERIFICATION_ADMIN_ENABLED` | API, web | Badge and inspection partner admin | Approved badges stay shown until they expire and cannot be revoked | Smoke |

Search indexing (`INDEXING_ENABLED`) is a constant in `apps/web/lib/site.ts`, not a setting; changing it needs a code release.

## Incident response
Capture incident ID, owner, impact, start/end, affected data, mitigation, external notification obligations and postmortem; avoid PII in public status updates. Report suspected privacy breach to designated legal/security lead immediately.

To stop one account, run `node apps/api/dist/identity/suspend-account-cli.js <email>` in the API service shell (locally `pnpm --filter @evone/api account:suspend <email>`, which needs `DATABASE_URL` and a built API). It ends every session, hides the account's public listings and writes `ACCOUNT_SUSPEND`; a repeat changes nothing. `--reactivate` (or `account:reactivate`) restores access; sessions ended by the suspension stay ended. A suspended person can still sign in and use their data rights.

## Pilot rhythm
Daily review seller approval, enquiry response, accessory orders, stuck payments, support and charger reports. Weekly team review funnels, actual supply by region, content quality, data source staleness, partner performance and cost.
