# EV-022 evidence: correcting and archiving published vehicles (2026-12-28)

Branch `feat/ev022-catalogue-changes`. EV-022 stays `[~]`.

## Built

- Migration `20261229090000_catalogue_changes`: each correction or archive request is a new `catalogue_drafts` row with a fixed owner and target.
- API: the existing create, save, submit and review routes handle both, with every submit check repeated under row locks at approval.
- Editor at `/admin/catalogue`: start a change from a published draft, read before and after values, submit, and review by a second admin.
- Public pages: an unavailable comparison now empties the visitor's compare tray, and a model with no published variants no longer says "yet".

## Local checks (Windows, 2026-12-28)

- `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm contract:check`: passed.
- `pnpm test:unit`: passed (web 426, API 359, contracts 75 tests).
- `prettier --check --end-of-line auto` on the changed TypeScript and Markdown: passed.
- On a throwaway PostgreSQL 17 database without PostGIS: database integration tests 68 passed; API catalogue, contract, real-record and account integration tests 853 passed; both approval-race tests fail when the model lock is removed.

## Not run

- `pnpm db:migrate:verify` (needs PostGIS), the full API integration suite and API end-to-end tests.
- Web end-to-end tests and browser journeys, including the new correction and archive steps in `catalogue.journey.ts`.
- No browser check of the new editor screens at 375px or 1280px, or by keyboard. The journey's `audit()` calls cover axe, overflow and target size once CI runs it.

## Limits

- Brand name, slugs, the set of variants, availability and release date cannot be corrected.
- An archived variant can only be restored by a manual database change.
- Approving a correction replaces a variant's citation rows; earlier ones are not kept.
- Public pages show no correction notice, and nobody is notified.
- How the mobile app and accessory pages show an archived variant was not checked.
