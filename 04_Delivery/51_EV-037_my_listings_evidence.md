# EV-037 — My listings: edit, take down, mark sold (local)

Status: in progress. Built and verified locally with fictional data under the 2026-12-16 owner exception.

No migration: the lifecycle trigger from EV-027 already enforces the transitions and writes `listing_history`.

## Acceptance
Covered by `apps/api/test/enquiries.integration.test.ts` and `apps/web/components/sell/workspace.test.tsx`:

| Case | Result |
|---|---|
| Take down, mark sold, or edit a live listing | new status recorded in history with the seller as actor; public page returns 404 |
| Edit a taken-down listing | returns to draft |
| Any action on a sold listing | 409; the UI offers none |
| Status change on a draft, or with a stale version | 409 |
| Unknown action | 400 |
| Another user / no seller role | 404 / 403 |
| Edit or mark sold with open enquiries | enquiries are closed and buyers' phone numbers hidden |
| Removed dealer member acts on the dealer's listing | 403, unchanged |
| Each action in the UI | asks for confirmation and states the consequence first |

## Also checked
- Browser, 375 px, fictional seller: marked a live listing as sold; history shows `PUBLISHED -> SOLD`.

## Not done
- Withdrawing a listing while it is in review (the lifecycle does not allow it).
- A takedown can deadlock with a simultaneous badge approval (opposite lock order). Postgres aborts one; the seller can retry.
