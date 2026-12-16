# EV-038 — Independent battery inspection partner process (local)

Status: in progress. Built and verified locally with a fictional partner and generated test keys under the 2026-12-16 owner exception.

## What exists
- Migration `20261216200000_inspection_partners` with `down.sql`.
- The public listing read verifies the partner's Ed25519 signature before showing the badge. With no registered partner, no badge can appear.

## Acceptance: signed report provenance and expiration verified
Covered by `apps/api/test/listing-badges.integration.test.ts`:

| Case | Result |
|---|---|
| Valid report from an active partner | badge, issuer is the partner's registered name |
| No report | approval refused |
| Report signed for another partner, or for an earlier publication of the listing | no badge |
| Report signed for another listing, variant, year, method, date or expiry | no badge |
| Signed with a different key, unknown version, or not JSON | no badge |
| Validity over 366 days, or expired | no badge |
| Partner suspended | existing badges gone on the next read; new approvals refused |
| Same report used twice | refused by database |
| Partner key or name edited, report swapped during approval | refused by database |

## Also checked
- `down.sql` then re-apply yields an identical schema; no drift from `schema.prisma`.
- Browser, fictional listing: badge shown, then absent after suspending the partner.

## Not done
- Blocked: choosing and onboarding a real partner, and their QA sign-off (ADR-010).
- No HTTP or admin UI to register partners or submit reports.
- The report binds to listing, variant and year. It carries no VIN or battery serial, so it cannot prove which physical vehicle was tested.
- The 366-day maximum is a placeholder until agreed with a partner.
