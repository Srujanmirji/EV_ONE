# EV-044, 045, 046, 047, 071 — Checkout, payment, orders and refunds (local, sandbox)

Status: in progress. Built and tested locally under the owner decision of 2026-12-25, with a fake payment provider and fictional data. Nothing has been sent to Razorpay. Off unless `CHECKOUT_ENABLED` is exactly `true`, in every environment.

## Draft, not approved (EV-008)

`apps/api/src/checkout/draft-rules.ts` holds placeholders, labelled in code, in the API (`draftRules`, `returnsNote`) and on screen:

- delivery INR 99, free from INR 1,999; every PIN code is accepted;
- prices include GST at 18% for every tax class;
- returns and cancellation rules: none.

These are not business, tax or legal advice.

## Acceptance

| Task | Done when | How it is shown (`apps/api/test/checkout.integration.test.ts`) |
| --- | --- | --- |
| EV-044 | Total shown before payment; persisted snapshot | Quote stores address, lines and totals; a later price change refuses payment and leaves the stored total |
| EV-045 | Signature, amount, currency, replay | HMAC over the raw body; bad, missing and altered bodies are 400; wrong amount or currency is not paid and is flagged; the signed body and the event id are both replay keys |
| EV-046 | Only trusted payments show paid; customer sees status | Only `applyCapture` sets PAID, from a signed webhook or a server-to-server fetch; no client route does. History page and one email per paid, cancelled or refunded event |
| EV-047 | Reconciliation and role approvals recorded | ADMIN only, every call audited including refusals; one admin requests a refund, another approves; "Check with provider" reconciles |
| EV-071 | Duplicate events do not duplicate fulfilment | Concurrent `payment.captured` and `order.paid` deduct stock once; duplicate and late refund events do not restock twice |

## Behaviour

- Starting payment reserves stock for 30 minutes. One waiting order per account. The worker's hourly cleanup, each new quote and each payment start release expired holds. A request gives the provider 2 seconds and leaves the rest to the worker. A hold the provider refuses to be asked about is kept and flagged `PROVIDER_REJECTED` until staff cancel the order.
- Money arriving for a cancelled or expired order never revives it: it is flagged `PAID_AFTER_CLOSE` for refund.
- Cancelling a paid order is a full refund with "cancel"; stock returns only when the provider confirms the refund.
- A refund call with no answer stays APPROVED and can be sent again with the same idempotency key.

- A correctly signed webhook is always acknowledged with 200, even when EVONE cannot use it (recorded as `UNREADABLE` or `IGNORED`), because repeated failures make Razorpay disable the webhook. Only a bad signature or missing event id is 400.

## For the integrator

- The migration rewrites the `email_notices_values` list. Another branch that changes it must merge both lists; a missing kind stops all notice mail.
- `rawBody: true` in `createApp` applies to every route.

## Configuration

`CHECKOUT_ENABLED`, `PAYMENT_PROVIDER` (`fake` or `razorpay`), `PAYMENT_WEBHOOK_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`. Outside production only `rzp_test_` keys are accepted. Production with checkout on refuses to start unless the provider is Razorpay with a live key **and** the rules are marked APPROVED. They are not, so checkout cannot currently run in production. The worker needs the same values, to ask the provider before a hold expires.

Razorpay shapes checked against its documentation on 2026-12-25: [create order](https://razorpay.com/docs/api/orders/create/), [order payments](https://razorpay.com/docs/api/orders/fetch-payments/), [webhook signature and event id](https://razorpay.com/docs/webhooks/validate-test/), [payment events](https://razorpay.com/docs/webhooks/payloads/payments/), [refund events](https://razorpay.com/docs/webhooks/payloads/refunds/), [normal refund and idempotency header](https://razorpay.com/docs/api/refunds/create-normal/).

## Go-live blocker

A second or mismatched payment for an order is flagged for review but **cannot be refunded in the app**: refunds act on the order's one recorded payment. Staff would have to refund it in the provider's dashboard. Checkout must not take real money until this is built.

## Security review fixes (2026-12-26)

- Payment is refused after three orders in 24 hours that held stock and were never paid; a new quote first releases expired holds. A cancel that races the provider call leaves no provider order id and is not counted.
- The webhook is gated on payment configuration, not on `CHECKOUT_ENABLED`. Production still accepts only a live Razorpay key with approved rules. This replaces "turning the flag off stops webhooks" below: removing the payment values does.
- Staff lists and actions no longer return the delivery address. `GET /admin/orders/{id}` does, and audits the order id.

## Not done

- No payment page: `checkout.js` is not loaded and no CSP change was made, so a real customer cannot pay. The web says so.
- `RazorpayProvider` has never been run against Razorpay, sandbox included.
- No browser or Playwright run; the pages have component tests only, so the 375px, 1280px and keyboard checks and the design polish pass are still to do.
- No shipped or delivered states, invoices, GST breakup, serviceability or customer-requested returns (EV-008).
- A review flag (amount mismatch, extra payment, refund made outside EVONE) has no "resolved" action; only `PAID_AFTER_CLOSE` clears, on full refund.
- No navigation link to `/orders` except from checkout.
- The order export omits the staff refund reason. Retention of orders after account deletion needs legal input.

## Risks

- A production webhook needs a public HTTPS URL. Removing the payment configuration stops webhooks being accepted (Razorpay retries for 24 hours), so reconcile afterwards.
- Under heavy machine load (load average above 40), four simultaneous deliveries once exceeded Prisma's default transaction time and returned 503. Nothing is recorded in that case, so the delivery is retried.
- A crash between opening the provider order and storing its id leaves a held order that expires by itself.

## Proposed text (files not edited)

`TASKS.md`: mark EV-044, EV-045, EV-046, EV-047 and EV-071 `[~]` with "Local, sandbox only (2026-12-25). Evidence: `04_Delivery/82_EV-044_checkout_evidence.md`."

`API_CONTRACT.md`: "Checkout (off unless `CHECKOUT_ENABLED`): `POST /checkout/quote`, `POST /checkout/orders/{id}/pay`, `GET /orders`, `GET /orders/{id}`, `POST /orders/{id}/cancel`, `GET /admin/orders`, `POST /admin/orders/{id}/reconcile|cancel|refunds`, `POST /admin/refunds/{id}/decision`, and `POST /payments/webhook` (authenticated by `X-Razorpay-Signature`, deduplicated by body digest and `x-razorpay-event-id`). Amounts are integer paise as strings."

`DATABASE.md`: "`orders` (quote and order in one row, frozen amounts and address), `order_lines`, `refunds` (requester and decider must differ), `payment_events` (replay keys and outcome only, never the payload). Migration `20261225200000_checkout`; its `down.sql` refuses once any order, payment, refund or related audit row exists."

## Commands

Run on 2026-12-25 against local PostgreSQL (no PostGIS) and Redis, on this branch alone.

- `pnpm format:check`, `lint`, `typecheck`, `build`, `contract:generate`: pass.
- `pnpm test:unit`: pass (API 294, web 188, contracts 38, UI 13, SDK 3).
- `pnpm test:integration`: database 52 pass; API 974 pass in 30 files, before the last webhook change; after it the checkout file (24) and contract file passed again.
- API `test:e2e`: 18 pass. `pnpm verify:gates`: pass.
- Not run: `pnpm db:migrate:verify` (needs PostGIS, which cannot load here) and web Playwright.
- `down.sql`: rolled back and re-applied on an empty database; it refused on one holding test orders.

No hosted CI run, browser run or independent security review yet.
