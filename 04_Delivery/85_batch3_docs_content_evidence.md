# Batch 3 docs and content: EV-076, EV-057, EV-075

Date: 2026-12-25. Branch: `docs/batch3-content`, from `fefad50`. **All three tasks stay open.** No app code changed; one script fix.

## EV-076: policy drafts

`05_Operations/policies/{privacy,terms,support}.md`, marked DRAFT and needing legal sign-off, with bracketed placeholders. They were checked against the code at `fefad50`. Nothing was published and the web pages were not edited.

Differences from the current `/privacy`, `/terms` and `/support` pages, for whoever updates them:

- Photos upload directly from the browser to storage, and private previews load from it, so the storage provider receives those users' IP addresses. Published photos are served through the website and API.
- Sign-out removes the sign-in record; there is no scheduled removal of expired sign-in records (which hold IP addresses).
- Older enquiries may hold a phone number. Dealer invitations are stored.
- What notice emails contain.
- A table of the providers named in `infra/staging/*.env.example` (Vercel, Railway, Cloudflare R2, Resend, Sentry), to be confirmed.
- Company, address, contact and grievance officer placeholders, and a list for counsel.
- Support: three tries per code and the wrong-code limit.

The drafts go stale if a later branch switches on checkout, payments, finance or insurance leads, analytics, a new sign-in method or a new provider. Recheck against the merged code before sign-off.

## EV-057: eight article drafts

`05_Operations/articles/`. Drafts for editorial review, not published or seeded, no reviews and no first-hand claims. Sources are government pages, fetched 2026-12-25 and listed per article. "Before you buy" paragraphs are advice, not sourced facts. Gaps an editor must close are in the folder's README, mainly the current GST rate and the 2024 charging guidelines. The task needs eight **published** articles, so it is not done.

## EV-075: local backup and restore drill

PostgreSQL 18.6 server, `pg_dump` 18.6 client tools (`PG_BIN`), local database with fictional data, no PostGIS. Dumps were written outside the repository and deleted afterwards.

Bug found and fixed in `scripts/backup.sh`: when the manifest query failed after a successful `pg_dump` (reproduced on a database without `_prisma_migrations`), the run exited non-zero but left the dump, a partial manifest and the `.ok` marker. An exit trap now removes them. `restore-verify.sh` needed no change.

| Check | Result |
|---|---|
| Backup and restore-verify, catalogue seed and 50 fictional accounts only (most tables empty) | `VERIFIED 37 tables` |
| Repeated after the integration tests filled the database (202 listings, 868 history rows, 14 articles, 725 audit events; 33 of 37 tables non-empty) | `VERIFIED 37 tables`; row hashes identical in all 37 |
| Default 16.15 client against the 18.6 server | refused, `pg_dump failed`, exit 1 |
| Manifest failure, before and after the fix | three files left before; none after |
| `pg_dump` replaced by a stub that fails | exit 1, no files |
| Output directory with a space | verified |
| One byte of the dump flipped | checksum failed, exit 1 |
| Manifest row count edited | `VERIFY FAILED`, exit 1 |
| Restore target already exists | exit 1, existing database and its table kept |
| Unfinished migration row | `VERIFY FAILED`, exit 1 |
| Three backups while rows were being inserted | all verified |
| Row hashes on the first, sparse data, six non-empty tables | identical |
| Schema-only dump, source against restored copy | same apart from how PostgreSQL rewrites four check constraints and the `public` schema header |

Not proven, needs staging: restoring the PostGIS extension and spatial data, a managed server's permissions under `--exit-on-error`, TLS, running on Linux (`shasum`), real data size and timing, photo storage recovery, encryption and off-site copies, scheduling and alerts, and an API working against a restored database. The manifest compares counts, not contents.

## Proposed text for shared docs

`TASKS.md`, all left unchecked:

- EV-057: "2026-12-25: eight sourced drafts in `05_Operations/articles/`; editorial review and publishing open. Evidence 85."
- EV-075: "2026-12-25: local drill repeated, partial-file bug in `backup.sh` fixed; staging drill open. Evidence 85."
- EV-076: "2026-12-25: policy drafts in `05_Operations/policies/`; legal sign-off and company details open. Evidence 85."

No change to `API_CONTRACT.md`, `DATABASE.md` or the decision register.

## Checks

`pnpm format:check`, `bash -n scripts/backup.sh`, `pnpm build`, `pnpm test:integration` (db 52 passed, API 877 passed) and the drill above. Lint, typecheck, unit tests and contract generation were not run: no application code changed. No test or CI step called the backup scripts then; CI has since added a restore drill.
