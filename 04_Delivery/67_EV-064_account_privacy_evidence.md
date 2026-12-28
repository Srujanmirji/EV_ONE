# EV-064 / EV-065 — Account page, consent, export and deletion request (local-only)

Date: 2026-12-23. Branch: `feat/EV-064-account`. Orders are out of scope (no order model yet), so EV-064 is **partially** done.

## What changed
- `/account` (web), on only with `ACCOUNT_ENABLED=true` plus local email auth in development. Production: 404, and no header link.
- Links to saved listings, buyer enquiries, own listings and cart, each only when that feature is on.
- Consent history: every enquiry the signed-in person sent, with date and terms version, and withdrawal with a second confirm.
- Data export: JSON download. Deletion request: create, view, cancel.
- API: `GET /me/consents`, `POST /me/consents/{id}/withdraw`, `GET /me/export`, `GET|POST|DELETE /me/delete-request`.
- Migration `20261224150000_account_privacy` (+ `down.sql`): `enquiries.consent_revoked_at` with a CHECK that a withdrawn enquiry cannot be open, and `account_deletion_requests` (one pending per user).

## Behaviour to know
- No route takes a user id. Every query is keyed on the session's user.
- Data rights need only an EVONE user row: a suspended or role-less account can still export, withdraw and ask for deletion.
- Withdrawing closes an open enquiry, so the seller's inbox stops showing the phone number. The message stays in the seller's inbox and in the database. A number already noted cannot be recalled.
- The export leaves out enquiries received (another person's message and phone), photo files (details only), sign-in secrets and session tokens, and moderation or editorial records about other people's content. The file says so in `notIncluded`.
- A buyer still sees `SPAM`/`BLOCKED` as `CLOSED`, in the list and in the export.

## Retention: needs legal input
**No retention period is decided and nothing is deleted or anonymised, automatically or by these endpoints.** Counsel must approve a retention matrix (accounts, enquiries and phone numbers, consent evidence, listings and history, audit events, backups) and legal-hold rules before any deletion is carried out (`03_Engineering/03_security_auth_privacy.md`).

## Admin path for deletion requests (runbook)
There is no admin screen. A database operator with production access does this.

1. List the queue:
   ```sql
   SELECT r.id, r.user_id, u.public_id, r.requested_at
   FROM account_deletion_requests r JOIN users u ON u.id = r.user_id
   WHERE r.status = 'PENDING' ORDER BY r.requested_at;
   ```
2. Confirm the requester's identity through their sign-in email.
3. Optional, reversible: stop marketplace use while it is reviewed with `UPDATE users SET status = 'SUSPENDED' WHERE id = '<user_id>';`.
4. **Do not delete rows until the retention matrix is approved.** Leave the request `PENDING` until then.
5. Close it:
   ```sql
   UPDATE account_deletion_requests
   SET status = 'REJECTED',   -- or 'COMPLETED' once erasure is really done
       resolved_at = now(), resolution_note = '<reason, no personal data>'
   WHERE id = '<request_id>' AND status = 'PENDING';
   ```
The person sees the status on `/account`, not the note.

## Results
| Command | Result |
|---|---|
| `pnpm format:check` | pass |
| `pnpm lint` | pass |
| `pnpm typecheck` | pass |
| `pnpm test:unit` | pass: api 142, web 124, contracts 33, ui 13, sdk 2 |
| `pnpm build` | pass |
| `pnpm contract:generate` | pass, generated files committed |
| `pnpm db:migrate:verify` | pass with the PostGIS workaround below: apply, rollback, re-apply, no drift |
| `pnpm test:integration` | **fail**: db 52/52; api 584/586. Both failures are in `listing-badges.integration.test.ts` (`Verification is expired or future-dated`), whose code and tables this branch does not change. Cause not investigated; not run on the base commit. |

Cross-account coverage is in `apps/api/test/account.integration.test.ts`: consents, export (buyer and seller), token absence, a slipped-in `userId`, withdrawing another person's consent, cancelling another person's request.

## Not done / not verified
- Orders in the dashboard; profile editing (`/me/profile`); standalone consent grant (`POST /me/consents`): consent is given only by sending an enquiry.
- Erasure, anonymisation, request notifications and an admin screen.
- No rate limit on export; export requests are not audit-logged (`AuditAction` has no value for it).
- Playwright was not run and the page was not checked in a browser (375px / 1280px, keyboard pass).
- **PostGIS does not load on this machine** (`postgis-3.dylib`: `Symbol not found: _DatumGetHeapTupleHeader`). Migration and integration runs used a temporary, uncommitted edit that emptied `20261103150159_enable_postgis` and `extensions = [postgis]`. CI must confirm with PostGIS.

## Text for shared docs
- `TASKS.md`: EV-065 checked after CI and legal review of retention; EV-064 stays open (orders, profile settings).
- `API_CONTRACT.md` (Identity and account): "Implemented (EV-065, local-only): `GET /me/consents`, `POST /me/consents/{id}/withdraw`, `GET /me/export`, `GET|POST|DELETE /me/delete-request`. Consent is granted by `POST /listings/{id}/enquiries`; `POST /me/consents` is not implemented."
- `DATABASE.md`: "`enquiries.consent_revoked_at` records withdrawal (CHECK: status is then `CLOSED`, `SPAM` or `BLOCKED`). `account_deletion_requests` holds requests only; one `PENDING` per user; nothing is deleted automatically."
- `06_Reference/02_decision_register.md`: "Open: retention periods, legal hold and erasure method need legal input before any account data is deleted."

## Display name (2026-12-28)

`GET|PATCH /me/profile` and a form on `/account` read and change an optional display name (at most 80 characters; empty removes it). It is in the data export and is not shown to anyone else. It is stored in `profiles`, which holds only this field. Completing a deletion request does not remove it; the person can, until a retention matrix is agreed. Not checked on a real phone or by keyboard.
