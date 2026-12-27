# EV-033 / EV-038 — Badge evidence API and admin UI (local)

Status: in progress. Local only, with fictional partners and generated test keys. Off by default.

## What changed

- API (`/api/v1/admin`): list, submit, approve and revoke verification records; look up what a partner must sign for a listing; list, register, activate and suspend inspection partners.
- Web: `/admin/verifications`, shown only with `VERIFICATION_ADMIN_ENABLED=true` and local email auth.
- Migration `20261224130000_verification_admin` with `down.sql`: `created_by` on records and partners, partner `approved_by`/`approved_at`, eight audit actions, and stricter guards.

## Rules now enforced by the database

- Every new record and partner stores its creator. A record with no actor is refused.
- The approver of a record must differ from its creator and from the seller. A seller cannot submit evidence for their own listing.
- A record cannot be valid for more than 366 days after its inspection date (the existing placeholder, not agreed with a partner).
- A new partner starts inactive. A second admin, not the one who registered it, must activate it. Registering, activating and suspending need ADMIN.
- Records submitted before this migration have no creator and can only be revoked. Partners already `ACTIVE` stay active; a pre-migration partner cannot be reactivated.
- Unchanged: the public badge needs an approved, unexpired record with a valid partner signature.

Each API call by a signed-in user that reaches the service writes an `audit_events` row (allowed or denied). Requests rejected by the session guard or by input validation are not audited, as with the other admin routes.

## Results

`pnpm format:check`, `lint`, `typecheck`, `test:unit`, `build`, `contract:generate` and `test:integration` exit 0 (2026-12-23).

Test counts: @evone/db integration: 52 passed (52); @evone/api integration: 598 passed (598); @evone/ui unit: 13 passed (13); @evone/sdk unit: 2 passed (2); @evone/contracts unit: 33 passed (33); @evone/api unit: 142 passed (142); @evone/web unit: 125 passed (125).

Host notes:

- The installed PostGIS library does not load with the installed PostgreSQL 18.6 (`Symbol not found: _DatumGetHeapTupleHeader`). The PostGIS migration was marked applied for tests and set aside for `db:migrate:verify`. Its two "matches schema.prisma" checks fail only because the `postgis` extension is absent; every other check passes.
- The test database timezone was set to UTC (known issue from evidence 47).

## Not done

- No browser check of the new page (375 px, desktop, keyboard) and no Playwright spec.
- Changed files under `apps/api/test` include the existing badge tests, which now create records and partners as a named actor.
- No evidence file storage. `evidenceRef` is a private free-text reference.
- Account ids, not names, are shown for creator and approver.
- Partner list is unpaged (first 100). Record list is paged by id, not by date.
- Real partner onboarding and QA sign-off (ADR-010). Identity Verified and Verified Dealer badges.

## Partner ID (2026-12-27)

`/admin/verifications` now shows each partner's ID. A signed report must carry it, and the screen did not show it before. A component test covers it, and `verification.journey.ts` reads the ID from the screen to sign its report.

## Text for shared documents

API_CONTRACT.md:

> Badge evidence (local only, session auth, `MODERATOR` or `ADMIN`): `GET|POST /api/v1/admin/verifications`, `POST /api/v1/admin/verifications/{id}/approve|revoke`, `GET /api/v1/admin/verification-listings/{slug}`, `GET /api/v1/admin/inspection-partners`; `ADMIN` only: `POST /api/v1/admin/inspection-partners`, `POST /api/v1/admin/inspection-partners/{id}/status`. Submission takes the partner's signed report; vehicle, dates and issuer come from it. 409 when a rule refuses the change.

DATABASE.md:

> `listing_verifications.created_by` and `inspection_partners.created_by/approved_by/approved_at`. The approver differs from the creator and seller; validity is at most 366 days; new partners start `SUSPENDED` until a second admin activates them.

02_decision_register.md:

> Badge evidence needs two people at each gate (partner activation and record approval). The 366-day maximum stays a placeholder until agreed with a partner.

TASKS.md: add this evidence link to EV-033 and EV-038. Both stay `[~]`.
