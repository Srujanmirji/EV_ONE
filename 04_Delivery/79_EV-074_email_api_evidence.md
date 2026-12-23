# EV-074: email over Resend's HTTPS API

Date: 2026-12-23. Branch `feat/EV-074-email-api`. Sign-in codes and seller email notices can be sent through Resend instead of SMTP. SMTP is unchanged and stays the default. **Nothing was sent: every test used a fake `fetch`, and no Resend account or key exists for this work.**

## Why (checked 2026-12-23)

[Railway, outbound networking](https://docs.railway.com/networking/outbound-networking): SMTP is available only on the Pro plan and above. Free, Trial and Hobby services have it disabled and must use an email service with an HTTPS API. After an upgrade to Pro the service must be redeployed.

## Settings

API and worker are separate services, so each has its own names.

| Service | Name | Value |
|---|---|---|
| API | `AUTH_EMAIL_TRANSPORT` | `resend` (unset means `smtp`) |
| API | `AUTH_RESEND_API_KEY` | Resend API key, secret |
| API | `AUTH_RESEND_FROM` | Bare address on the verified domain, no display name |
| Worker | `NOTICE_EMAIL_TRANSPORT` | `resend` (unset means `smtp`) |
| Worker | `NOTICE_RESEND_API_KEY` | Resend API key, secret |
| Worker | `NOTICE_RESEND_FROM` | Bare address on the verified domain |

`AUTH_ENABLED`, the other `AUTH_*` sign-in settings, `EMAIL_NOTICES_ENABLED` and `DATABASE_URL` are still required as before. With `resend`, the `*_SMTP_*` names are ignored and can be left out. An unknown transport, or a missing, empty or malformed key or sender, stops the service at startup. The API's failure log names the setting, never its value; the worker logs only `worker.start_failed`, as for SMTP. The web app needs no change. Local sign-in (`LOCAL_EMAIL_AUTH_*`) has no Resend option.

## Owner steps

1. Create the Resend account yourself.
2. Add a sending domain you control at `resend.com/domains`, create the DNS records shown, and wait until it is verified. Without this Resend refuses (403) every recipient except your own address.
3. Create an API key for the API and another for the worker, so either can be revoked alone. Choose sending-only access if offered. Enter each only in Railway's variable settings.
4. Set the three API names and the three worker names above, then redeploy both.
5. Request a sign-in code for your own address, then for a second address. Create one enquiry and check the seller's mail arrives within about a minute.
6. If a send fails, look in Resend's logs: EVONE deliberately logs no status or provider message.

## What is sent

`POST https://api.resend.com/emails` with `Authorization: Bearer <key>`, `Content-Type: application/json`, `User-Agent: evone-api` (Resend rejects requests without one) and the body `{ from, to: [address], subject, text }`. Success means a 2xx reply with an `id`. References: [send email](https://resend.com/docs/api-reference/emails/send-email), [introduction](https://resend.com/docs/api-reference/introduction), [errors](https://resend.com/docs/api-reference/errors), [idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys).

- Every other outcome (400 and 422 invalid request, 401 and 403 key or domain, 409 idempotency, 429 rate or quota, 5xx, network error, redirect, 8 s timeout) becomes the same `Email delivery is unavailable`, with no cause, status or response text.
- One attempt per send. Sign-in shows the same 503 "couldn't be delivered" as SMTP. Notices follow the same sweep rules: 8 attempts with 1, 2, 4 ... 128 minute waits.
- Notices send `Idempotency-Key: <kind>-<id>`, so Resend drops a repeat of a mail it already accepted within 24 hours. Sign-in codes send none, since each body differs.

## Results

Local, database `evone_identity`, PostGIS migration marked applied without running (CI runs real PostGIS).

- `build`, `lint`, `typecheck`, `format:check`, `contract:generate` (no diff): pass.
- `test:unit`: contracts, ui, sdk, api 250 and web 175 passed.
- API `test:integration`: 874 of 874 passed, including a Resend retry through the real sweep.
- After a final test and formatting tidy-up: API lint, typecheck, the config and email unit tests (60) and the email notice integration file (9) rerun and passed.

## Not done and risks

- Not run against Resend or on Railway. Deliverability, the sender domain and the account's quota are unchecked.
- Resend's default limit is 10 requests a second per team, shared by both services. The sweep sends up to 50 notices one after another; a 429 costs that notice one attempt.
- If a notice's recipient, text or sender changes between a send Resend accepted and a retry, Resend answers 409 until the key expires, and the notice can be dropped. Resend's docs do not say whether a key from a failed request is remembered; if it is, fixing `NOTICE_RESEND_FROM` would not rescue notices already tried.
- A timeout does not prove Resend did not send. Notices are covered by the key; a person may receive a sign-in code after being told it failed.
- As with SMTP, failed code sends count towards the three-per-15-minutes limit, so test the domain before opening sign-in.
- Resend processes recipient addresses and message text: the privacy notice and processor list need it named.

## Proposed text for shared documents

**Staging runbook (section 7):** On Railway Free, Trial or Hobby, set `AUTH_EMAIL_TRANSPORT=resend` with `AUTH_RESEND_API_KEY` and `AUTH_RESEND_FROM` on the API, and `NOTICE_EMAIL_TRANSPORT=resend` with `NOTICE_RESEND_API_KEY` and `NOTICE_RESEND_FROM` on the worker, instead of the SMTP names ([details](79_EV-074_email_api_evidence.md)).

**TASKS.md (EV-074):** 2026-12-23: Resend HTTPS email transport built and tested with a fake; account, domain and live send pending ([evidence](04_Delivery/79_EV-074_email_api_evidence.md)).

**Decision register:** Transactional email on hosts that block SMTP goes through Resend's HTTPS API; needs owner approval of Resend as a processor.
