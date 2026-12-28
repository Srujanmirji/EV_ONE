# EV-072 (email and storage outages) and EV-075 preparation

Date: 2026-12-23. Scope: sign-in email, notice email, photo upload, photo serving, Redis down, API down. Outages were simulated in tests; no real mail or storage provider was used and no browser run was made.

## Behaviour and tests

| Outage | What a person sees | Test |
|---|---|---|
| Sign-in mail server refuses or is unreachable | "The code couldn't be delivered. Try again." and Send code retries | `local-email-smtp.integration`, `local-email-form.test` |
| Notice mail server down | Nothing; the enquiry is saved and stays in the inbox, mail is retried with backoff | `email-notices.integration` |
| Storage down during upload | "Photo storage is unavailable..." with **Try upload again** (seller and accessory admin) | `sell/photos.test`, `media.integration` (asset stays PENDING) |
| Storage down when serving | "This photo is unavailable." with **Try again**; listing review has the same | `components.test`, `public-photos.integration` (503, no detail) |
| Redis down | Requests work: write limits fail open and readiness reports it. Notice mail pauses, because the sweep is scheduled through Redis; events older than 24 hours are never sent | `rate-limit.integration`, `redis-outage.test` |
| API down or hung | Public pages show their unavailable states; signed-in areas get "Private API is unavailable. Retry shortly." | `private-api-gateway.test`, existing loader tests, `sdk/index.test` |

## Changes

- `apps/web/lib/upload-photo.ts`: one upload path for both photo screens. Before, an unreachable bucket showed the browser's "Failed to fetch" or "Service unavailable".
- `packages/sdk`: server-side API calls now give up after 8 s. Before, a hung API hung the public page.
- `packages/ui` gallery and the listing review preview: retry for a failed photo.

No API behaviour, contract, migration or configuration change.

## Results

- `build`, `lint`, `typecheck`, `test:unit`, `contract:generate` (no diff): pass. Unit: contracts 38, ui 13, sdk 3, web 162, api 154.
- `test:integration`, PostGIS stubbed locally: db 52 passed; api 841 of 843, with two 20 s timeouts (`removeFavourite 403`, moderator photo links) while the machine's load average was about 50. Rerun of those files with the two email files: 507 of 507.
- Not run: Playwright, real PostGIS (CI does that), a look at the new buttons in a browser.

## EV-075 local drill

`scripts/backup.sh` and `scripts/restore-verify.sh` against local `evone_deploy` (PostgreSQL 18.6, test data left by the integration run, PostGIS stubbed so **the extension was not exercised**).

- Backup: 1.6 s, 443 KB.
- Restore: `VERIFIED 37 tables in 2s` (378 constraints, 109 indexes, 37 triggers).
- Refused as intended: pg_dump 16 against server 18, an existing database name, a manifest mismatch, a corrupted dump.
- The restore created a third local database, `evone_deploy_shadow_restore`, beyond the two assigned, and dropped it afterwards.

Row counts and object counts are compared, not row contents. Small local data says nothing about staging restore time. See the [runbook](71_EV-075_backup_restore_runbook.md).

## Not done and risks

- EV-075 staging drill, scheduling, encryption, off-site copies and photo bucket backup.
- 2026-12-28 (owner decision): failed code emails no longer count towards the 3-per-client or 5-per-address limits. Attempts are still capped per 15 minutes at 5 per client for an address, 10 per address and 10 per IP. A send that times out may still arrive, so a person could get up to 10 code emails in that window.
- Notice mail gives up after 8 attempts, about four hours; older notices are not resent.
- Railway checks `/health/ready` when deploying, so a deploy during a Redis outage would fail although the running site keeps working.
- The 8 s limit is set on the request rather than in fetch options, intended to keep Next.js sharing identical fetches between a page and its metadata; not measured.

## Text for TASKS.md (integrator)

- EV-072: `[~]` 2026-12-23: email, storage, Redis and API outages handled and tested locally ([evidence](04_Delivery/71_EV-072_outage_evidence.md)); not yet exercised on staging.
- EV-075: `[ ]` 2026-12-23: scripts and [runbook](04_Delivery/71_EV-075_backup_restore_runbook.md) ready, local drill only; staging drill open.
