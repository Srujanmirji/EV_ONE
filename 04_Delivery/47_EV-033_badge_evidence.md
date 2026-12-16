# EV-033 — Badge evidence and expiry rules (local)

Status: in progress. Built and verified locally under the 2026-12-16 owner exception. Not enabled with real records.

## What exists
- Migration `20261216120000_listing_verifications` with reviewed `down.sql`.
- Public listing detail returns and renders a "Battery inspected" block: issuer, method, inspection date, valid-until date.

## Acceptance: no badge without an approved verification record
Covered by `apps/api/test/listing-badges.integration.test.ts`:

| Case | Result |
|---|---|
| No record, or pending record | no badge |
| Approved, unexpired | badge; no evidence reference or approver in response |
| Expiry passes | badge gone on the next read |
| Revoked | badge gone |
| Record issued for a different vehicle year | approval refused |
| Second approved record of the same type | refused |
| Listing leaves published (archive, re-review, sold) | records revoked; relisting shows no badge |
| Approval by seller, by non-moderator, or of an expired record | refused by database |
| Insert as approved, edit evidence, un-revoke, delete | refused by database |

## Checks
- API integration suite: 13 files, 262 tests pass (native PostgreSQL 18.6, without the PostGIS migration, database timezone UTC).
- Unit tests: 266 pass. Lint, typecheck, format check pass.
- `down.sql` then re-apply yields an identical `pg_dump -s` schema.
- Browser check on a fictional listing: badge renders at desktop and 375 px, no horizontal overflow.

## Not done
- No HTTP or admin UI for submitting, approving or revoking records.
- No evidence file storage or signature verification; `evidence_ref` is a private reference only.
- Identity Verified and Verified Dealer badges (need subject records and dealer orgs).
- Inspection partner process (EV-038) and live acceptance.
- Before a write endpoint ships: record who created each record and require a different approver, and agree a maximum validity period.
- Local runs pinned the database timezone to UTC; with a non-UTC session timezone the near-expiry approval test fails. Production databases must run in UTC.
