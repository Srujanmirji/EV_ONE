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

## Results (2026-12-23, local)
| Command | Result |
|---|---|
| `pnpm format:check`, `lint`, `typecheck` | pass |
| `pnpm test:unit` | pass (api 142, web 123, contracts 33, ui 13, sdk 2) |
| `pnpm build`, `contract:generate` | pass |
| `pnpm test:integration`, fresh database, session timezone UTC | pass (api 551, db 52) |
| `pnpm db:migrate:verify` | rollback and re-deploy checks pass; 2 drift checks fail only on the stubbed `postgis` extension |
| `pnpm --filter @evone/api test:e2e` | 9 passed, `server.e2e` failed to load once; alone 8 of 8 pass |
| built worker, notices on, unreachable SMTP (run by hand) | starts, sweep runs, logs ids only, stops on SIGTERM |

The integration tests deliver notices over a loopback SMTP server: enquiry (refused once, then sent once), listing approved and listing rejected. No mail was delivered through the built worker process itself.

### Two problems on this machine
- **PostGIS does not load** (`postgis 3.7.0` against `postgresql@18.6`: missing symbol `_DatumGetHeapTupleHeader`). The `enable_postgis` migration (and for `migrate:verify` its `down.sql`) was replaced with `SELECT 1;` only while applying migrations locally, then restored; neither is in the diff. CI must confirm with real PostGIS.
- **Non-UTC database sessions shift timestamps.** The local server default is `Asia/Kolkata`; values written by Prisma then land 5.5 hours early. `listing-badges` "drops the badge the moment it expires" fails that way and passes with `?options=-c%20timezone%3DUTC`. Not caused by this branch (not run on the base branch). Staging and production should keep the database timezone at UTC, or the client should pin it. For notices, a non-UTC database shortens the 24-hour window.

## Not done or not verified
- No real SMTP provider and no real address. Playwright not run. The changed form and inbox were not looked at in a browser.
- Delivery is at least once: a crash between sending and recording sends the mail again (same `Message-ID`).
- A notice still unsent after 8 attempts, or older than 24 hours, is dropped with no replay tool. A seller with no verified email or an inactive account is logged as `notice.delivery_failed` on each attempt.
- Retry is database backoff inside a scheduled BullMQ job, not BullMQ job attempts. The schedule stays in Redis: a worker build without this change would fail those jobs every minute.
- `apps/api/src/notices/verified-email.ts` relies on the local sign-in issuer and `auth_spike_users`. If production sign-in changes either, enquiries return 403 and no notice sends, with no compile error. Check this when merging with the sign-in work.
- Not additive: `schema.prisma` (`contactPhone` nullable) and existing tests, including `contract.integration.test.ts`.
- No retention or deletion rule for the stored buyer email (needs legal input, with EV-065).
- Staging must run the worker with these settings for any mail to go out.

## Text for shared documents
**TASKS.md (EV-034, EV-035):** Email notices to sellers and email contact sharing built, disabled by default ([evidence](04_Delivery/62_EV-034_email_notices_evidence.md)). Live SMTP acceptance pending.

**Decision register:** Enquiries share the buyer's verified account email instead of an unverified phone number (owner approved). Consent version `v2`; `v1` enquiries keep their phone.

**API_CONTRACT.md:** `POST /listings/{id}/enquiries` with `{ message, consent: true }`; consent covers sharing the message and verified account email. 403 also when the account has no verified email. `GET /seller/enquiries` returns `email` (v2) or `phone` (v1); both null once `CLOSED` or when the dealer loses access.

**DATABASE.md:** `enquiries` stores exactly one of `contact_email` (consent v2) or `contact_phone` (v1). `email_notices(kind, ref_id, attempts, next_attempt_at, sent_at)` records notice delivery by id only. A retention period for buyer contact details is not decided.
