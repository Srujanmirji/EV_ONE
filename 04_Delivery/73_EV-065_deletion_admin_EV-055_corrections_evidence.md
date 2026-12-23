# EV-065 (deletion request admin) and EV-055 (article corrections) — local only

Date: 2026-12-23. Branch: `feat/EV-065-deletion-admin`. Migration: `20261225120000_deletion_admin_corrections` (+ `down.sql`).

## Deletion request queue (EV-065)
- `/admin/deletion-requests`, on only with `DELETION_ADMIN_ENABLED=true` plus sign-in. API: `GET /admin/deletion-requests?view=open|closed&cursor=`, `POST /admin/deletion-requests/{id}/status`.
- ADMIN only. An admin cannot handle their own request.
- `IN_PROGRESS` (from waiting), `COMPLETED` or `REJECTED` (from waiting or in progress). Rejection needs a reason of 10+ characters. The note is shown to admins only.
- Audit actions `DELETION_READ`, `DELETION_START`, `DELETION_COMPLETE`, `DELETION_REJECT`, including denied attempts.
- **Nothing is erased, anonymised or suspended.** Retention periods need legal input. "Done" only records that a person finished the work by hand.
- The list shows the account id, account status and sign-in email (when this server holds it).
- The person sees "being reviewed" on `/account` and can still cancel while in progress.
- This replaces the SQL runbook in evidence 67 for listing and closing requests.

## Corrections to published articles (EV-055)
- The published text stays live. The owner's save on a published article is stored as a pending correction, then submitted and approved or rejected by a different admin (the existing endpoints).
- `POST /admin/articles/{id}/discard-correction` (owner or admin).
- The web address cannot change in a correction, and an unchanged correction cannot be submitted.
- On approval the public page and news list show "Corrected <date>"; article `modifiedTime` and the sitemap date follow.
- The database trigger allows published text to change only by applying a submitted correction with a new `corrected_at`; the existing constraint keeps reviewer and owner different.
- Unpublishing drops a pending correction (its text stays in revisions) and clears the correction date; republishing gets a new publication date.

## Results
| Command | Result |
|---|---|
| `pnpm format:check`, `lint`, `typecheck`, `build`, `contract:generate` | pass |
| `pnpm test:unit` | pass: api 153, web 159, contracts 38, ui 13, sdk 2 |
| `pnpm test:integration` | pass: db 52, api 865 |
| `pnpm db:migrate:verify` | pass (apply, rollback, re-apply, no drift) |

PostGIS does not load on this machine, so migration and integration runs used a temporary, uncommitted stub of the PostGIS migration and extension. CI must confirm with PostGIS.

## Not done / not verified
- No browser check or Playwright run: 375px / 1280px and the keyboard pass are open for both admin screens and the public correction date.
- No public note explaining what was corrected; only the date.
- No erasure, notifications to the requester, or retention rules.
- No rate limit on the new admin endpoints. (Update 2026-12-23: the two deletion-admin endpoints are now limited; `discard-correction` still is not.)

## Text for shared docs
- `TASKS.md`: EV-065 and EV-055 stay `[~]`; add this evidence link.
- `API_CONTRACT.md`: add the three endpoints above; `ArticleView` gains `correction` and `correctedAt`, public article summaries gain `correctedAt`.
- `DATABASE.md`: "`articles.correction`, `correction_status`, `correction_reason` hold a pending correction of a published article; `corrected_at` is its public date. `article_revisions.is_correction` marks those steps; action `DISCARD` added. `DeletionRequestStatus` gains `IN_PROGRESS`; one open request per user."
- Decision register: "2026-12-23: published articles are corrected in place after a second admin approves. Deletion requests are tracked by admins; erasure still needs a legal retention matrix."
