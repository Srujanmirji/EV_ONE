# EV-034 — Enquiry capture, status and anti-spam (local)

Status: in progress. Built and verified locally under the 2026-12-16 owner exception. Off unless `ENQUIRIES_ENABLED=true` in development.

## Acceptance
Covered by `apps/api/test/enquiries.integration.test.ts`:

| Case | Result |
|---|---|
| Consented enquiry | stored with consent version; status `NOTIFIED` |
| Seller notice (local capture inbox) | contains the listing ID only; no phone or message |
| Consent false or missing, bad phone, short message, extra fields | 400, nothing stored |
| No session / foreign origin / no buyer role | 401 / 403 / 403 |
| Unpublished or unknown listing | 404 |
| Own listing; second enquiry on the same listing | 409 |
| 8 simultaneous duplicates | exactly 1 stored |
| 16 simultaneous enquiries on 16 listings, one buyer | 10 stored, 6 refused with 429 |
| Buyer's own list | own rows only, no phone numbers |

Also covered: a failed seller notice is retried on the buyer's next attempt; a `SPAM` or `BLOCKED` enquiry prevents a new one.

## Also checked
- Browser, 375 px: signed in with a fictional address, completed and sent the form by keyboard; row stored as `NOTIFIED`.
- `down.sql` then re-apply.

## Not done
- Seller inbox and acknowledge/close actions (EV-035).
- Real seller notification (email/SMS/push) and retry of notices that failed. In SMTP mode enquiries stay `NEW`.
- Abuse from many accounts is not limited; there is a per-buyer cap and, since 2026-12-28, a cap of 50 enquiries a day per seller account. The seller cap counts the account, not the dealer organisation, and five buyer accounts can use it up.
- Phone retention period, deletion flow and legal review of the consent text.

## Required before production
- OTP-verify that the phone number belongs to the buyer. Today a buyer could enter someone else's number.
- Per-phone daily caps.
- An API-side feature flag. `ENQUIRIES_ENABLED` gates only the web app; the API is closed in production only because local auth is.
- Non-blocking buyer lock, so parallel requests from one account cannot hold pool connections.
