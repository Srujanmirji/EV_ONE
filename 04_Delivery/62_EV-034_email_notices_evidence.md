# EV-034 / EV-035 evidence: seller email notices and email contact sharing

Plan Stage 1 item 5, email half. Branch `feat/EV-034-email-notices`.

## What changed
- **Email notices** (new enquiry, listing approved, listing rejected with the reason), sent by the BullMQ worker. Off unless `EMAIL_NOTICES_ENABLED=true`.
  - The database is the outbox. A repeatable job (every 60 s) picks up enquiries and listing reviews from the last 24 hours that have no sent marker in `email_notices`. The job payload is empty, so no address or text passes through Redis. The API does not need Redis or SMTP for this.
  - Retry: up to 8 attempts, waiting 1, 2, 4 ... 128 minutes. One conditional update claims a notice, so two workers cannot send it together.
  - Recipient is read at send time: active account with a verified email. Mail about an enquiry carries only the listing id. Failures log `notice.delivery_failed` with a UUID only.
  - Own sender module `apps/api/src/notices/`; `identity/` files are unchanged.
- **Contact sharing (owner-approved product change):** the buyer's verified account email replaces the phone number. `POST /listings/{id}/enquiries` takes `{ message, consent: true }`; sending `phone` is now a 400. Consent version `v2`, new checkbox text. Seller inbox shows a `mailto:` link. Older `v1` enquiries keep showing their phone and never gain an email.
- Migration `20261224110000_email_notices`: `contact_email`, nullable `contact_phone`, exactly one of the two, `email_notices` table. `down.sql` refuses once an email-contact enquiry exists.
- Without a capture inbox the API no longer logs `enquiry.notification_failed`; the enquiry stays `NEW` until the worker sends.

## Settings (worker)
`EMAIL_NOTICES_ENABLED`, `DATABASE_URL`, `NOTICE_SMTP_HOST`, `_PORT`, `_TLS` (`starttls`, `implicit`, `loopback`), `_FROM`, `_USER`, `_PASSWORD`. `loopback` allows only 127.0.0.1, no credentials, and `@example.test` recipients.

## Results (2026-12-23, local; machine load average above 40)
| Command | Result |
|---|---|
| `pnpm format:check`, `lint`, `typecheck` | pass |
| `pnpm test:unit` | pass (api 142, web 123, contracts 33, ui 13, sdk 2) |
| `pnpm build`, `contract:generate` | pass |
| `pnpm test:integration` | 548 passed, 1 failed: `listing-badges` "drops the badge the moment it expires" |
| `pnpm db:migrate:verify` | rollback and re-deploy checks pass; 2 drift checks fail only on the stubbed `postgis` extension |
| `pnpm --filter @evone/api test:e2e` | 9 passed, `server.e2e` failed to load once; alone 8 of 8 pass |
| built worker, notices on, unreachable SMTP | starts, sweep runs, logs ids only, stops on SIGTERM |

- **PostGIS does not load on this machine** (`postgis 3.7.0` against `postgresql@18.6`: missing symbol `_DatumGetHeapTupleHeader`). The `enable_postgis` migration and its `down.sql` were replaced with `SELECT 1;` only while applying migrations locally, then restored; they are not in the diff. CI must confirm with real PostGIS.
- The badge test gives a verification 4 seconds to live; here it expired before approval, alone and in the full run. This branch does not touch verifications. Re-running that file on a used database also hits a unique constraint on its fixture.

## Not done or not verified
- No real SMTP provider and no real address. Playwright not run. The changed form and inbox were not looked at in a browser.
- Delivery is at least once: a crash between sending and recording sends the mail again (same `Message-ID`).
- A notice still unsent after 8 attempts, or older than 24 hours, is dropped with no replay tool.
- No retention or deletion rule for the stored buyer email (needs legal input, with EV-065).
- Staging must run the worker with these settings for any mail to go out.

## Text for shared documents
**TASKS.md (EV-034, EV-035):** Email notices to sellers and email contact sharing built, disabled by default ([evidence](04_Delivery/62_EV-034_email_notices_evidence.md)). Live SMTP acceptance pending.

**Decision register:** Enquiries share the buyer's verified account email instead of an unverified phone number (owner approved). Consent version `v2`; `v1` enquiries keep their phone.

**API_CONTRACT.md:** `POST /listings/{id}/enquiries` with `{ message, consent: true }`; consent covers sharing the message and verified account email. 403 also when the account has no verified email. `GET /seller/enquiries` returns `email` (v2) or `phone` (v1); both null once `CLOSED` or when the dealer loses access.

**DATABASE.md:** `enquiries` stores exactly one of `contact_email` (consent v2) or `contact_phone` (v1). `email_notices(kind, ref_id, attempts, next_attempt_at, sent_at)` records notice delivery by id only. A retention period for buyer contact details is not decided.
