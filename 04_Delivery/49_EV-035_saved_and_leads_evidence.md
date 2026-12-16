# EV-035 — Saved listings and seller lead inbox (local)

Status: in progress. Built and verified locally under the 2026-12-16 owner exception. Off unless `ENQUIRIES_ENABLED=true` in development.

## Acceptance
Covered by `apps/api/test/enquiries.integration.test.ts`:

| Case | Result |
|---|---|
| Owner opens inbox | sees message and consented phone number |
| Any other user opens inbox | empty; no role 403; no session 401 |
| Non-owner acts on an enquiry | 404, row unchanged |
| Acknowledge, then close | allowed once each; repeat is 409; phone hidden after close |
| Report spam | leaves the inbox |
| Block buyer | all that buyer's enquiries to this seller leave the inbox; new ones are refused |
| Report spam, buyer tries another listing of the same seller | refused |
| Buyer reads their own list after being blocked or reported | sees `CLOSED` only |
| Open lead behind 50 newer closed ones | still in the inbox |
| Save twice, list, remove | one row; visible to its owner only; another user's delete changes nothing |
| Save an unpublished listing; saved listing is archived | 404; drops out of the list |

## Also checked
- Browser, 375 px, fictional accounts: saved a listing, sent an enquiry, saw it in the seller inbox, closed it, number disappeared. The test enquiry's `seller_user_id` was pointed at the signed-in fictional seller by SQL.

## Not done
- Dealer-scoped inbox (needs dealer membership).
- Undo for spam/block; unblocking a buyer.
- Links to `/saved` and `/seller/enquiries` from an account menu (there is no account area yet).

## Required before production
- Everything listed in the EV-034 evidence, including OTP verification of buyer phone numbers.
