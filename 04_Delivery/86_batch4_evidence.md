# Batch 4 evidence: audit, safety and staff tooling (2026-12-28)

Branch `feat/batch4-build`. Tasks touched: EV-017, EV-019, EV-020, EV-022, EV-025, EV-029, EV-030, EV-031, EV-032, EV-034, EV-035, EV-037, EV-040, EV-042, EV-044, EV-046, EV-047, EV-051, EV-052, EV-053, EV-054, EV-055, EV-056, EV-058, EV-059, EV-062, EV-064, EV-065, EV-066, EV-067, EV-068, EV-069, EV-070, EV-071, EV-073, EV-074, EV-075, EV-076, EV-077, EV-078, EV-085.
No task is marked done by this batch. Hosted, device, legal and partner acceptance is still outstanding.

## Local checks (Windows, 2026-12-28)

- `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm exec prettier --check --end-of-line auto .`: passed.
- `pnpm test:unit`: 902 passed.
- API contract integration test on a throwaway PostgreSQL 17 database without PostGIS: 768 passed.
- Not run locally: tests that need Redis, the worker end-to-end test and the browser journeys. CI covers them.

## Known gaps (low severity, from code review)

- The dealer approval list, and the listing moderation queue when the cursor listing is resubmitted between pages, can still skip rows: their sort key moves, so the cursor would have to carry it (a contract change). The deletion, charger and order queues are fixed; the finance list has no filter, so no row leaves it.
- A resolved order payment flag no longer returns when the provider reports the same refund again. A flag raised before `20261228120000_review_flag_refund` has no refund id and can return once.
- Focus is still lost after "Try again" on the sign-in check shared by the signed-in screens, on the email sign-in form, and on the finance requests section of the account page (found by reading the code). The other retries on the account and seller draft screens now keep focus.
- Per-address rate limits apply only once `API_TRUSTED_PROXY_HOPS` is set and the hosted proxy chain is verified.
- The unsaved-changes warning in the catalogue editor does not cover browser Back or Forward.
- Rejected photos depend on the one-day lifecycle rule on the quarantine prefix; confirm it before live use.

## Decisions left to the owner

Answered on 2026-12-28; see [the decision register](../06_Reference/02_decision_register.md). The legal questions are still open.

- EV-022: should the pilot include correcting a published vehicle and archiving a variant, using a second-admin approval like articles? Until then a wrong public specification needs a manual database change.
- CAT-02: does the pilot need new-vehicle prices? If yes, who supplies sourced prices by city with a checked date?
- EV-034: what daily limit on enquiries received by one seller do you want? Suggested start: 50. The EV-034 evidence lists this cap as required before production.
- EV-064: which profile fields may a person edit? Suggested: a display name only.
- EV-077: please approve the seller declaration wording, including the right to use the photos. The current wording will be recorded unchanged for now.
- EV-017: which roles may have the 'limited' audit view, and what may they see? Only ADMIN gets access for now.
- EV-030: should listing cards show photos? Full images can be up to 5 MiB each, so this probably needs a smaller stored copy first.
- EV-062: do you accept the illustrated homepage picture, do you want a city waitlist (it collects contact data and needs consent wording), and should PRD and UI_UX follow the approved image, where savings comes before new EVs?
- EV-046: what are the fulfilment steps after payment, and who enters the carrier and tracking number?
- EV-059 to EV-061 and EV-065: how long are finance details and closed accounts kept, what may be erased, and is field-level encryption required and who holds the key?
- EV-085: do you approve sign-in on the mobile app, and how long may a phone stay signed in? This needs an architecture decision record first.
- EV-072: should a code email that failed to send count toward the sign-in code limit?
- Can you provide a local or test DATABASE_URL with PostGIS and a Redis address? Without them, migration verification, rate-limit tests and browser journeys can only be proven in CI after a push.
