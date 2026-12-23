# EV-055 / EV-056 — editorial articles (local only)

Date: 2026-12-23. Branch: `feat/EV-055-articles`. Migration: `20261224120000_articles`.

## What changed

- Tables `articles` and `article_revisions`; four `ARTICLE_*` audit actions.
- Workflow copied from the catalogue drafts: an EDITOR or ADMIN writes and submits their
  own article; a different ADMIN approves or rejects. The owner or an ADMIN can unpublish
  (reason required); the article returns to draft. Published text is frozen (service and
  database trigger). Every change writes an append-only revision with a full snapshot.
- Fields: slug, title, summary, type (NEWS, GUIDE, OPINION, REVIEW), author name, body,
  citations (title, publisher, https URL, date checked). Submission needs one citation.
- Plain text only. No HTML or markdown is interpreted; blank lines make paragraphs.
- Public `GET /articles`, `GET /articles/{slug}`; web `/news` and `/news/[slug]` with
  canonical, description and article Open Graph metadata. Demo rows are hidden in production.
- `/admin/articles` behind `ARTICLE_EDITOR_ENABLED=true` plus local email auth; off in
  production. Unsaved-form preview and the latest 10 revisions.
- No article content was written. Test data is fictional and demo-flagged.

## Results

| Command | Result |
| --- | --- |
| `pnpm format:check` | pass |
| `pnpm lint` | pass |
| `pnpm typecheck` | pass |
| `pnpm test:unit` | pass |
| `pnpm build` | pass |
| `pnpm contract:generate` | pass |
| `pnpm test:integration` | pass (db 5 files, api 20 files) with the session time zone forced to UTC |
| `pnpm db:migrate:verify` | **could not run** (see below) |

Migration checked by hand instead: deploy, rollback, redeploy, rollback, redeploy;
catalog snapshots matched. The only `migrate diff` drift was the missing `postgis` extension.

Public pages looked at in Chrome at 375px and 1280px: no horizontal overflow, missing
slug returns 404.

## Local environment problems (not caused by this branch)

- PostGIS 3.7.0 does not load into the installed PostgreSQL 18.6
  (`Symbol not found: _DatumGetHeapTupleHeader`). On this machine's database the PostGIS
  migration was marked applied with `prisma migrate resolve`. No later migration uses it.
- With an `Asia/Kolkata` session, `listing-badges` "drops the badge the moment it expires"
  fails; it passes in UTC. `listing-badges` also cannot rerun on a used database (fixed
  report payload hits a unique key).

## Not done / not verified

- Playwright not run (CI). `/news` is now a live section for the shell and axe specs.
- Editor workspace not tried in a real browser (component test only): no keyboard or
  375px pass there.
- No sitemap entries per article and no JSON-LD (indexing is off; EV-069).
- No images (`feature_image_key`), no scheduling, no search. Admin list has forward paging only.
- A published article must be unpublished to correct it, so it is offline during review.
- Articles are created as demo data. Real publication needs the production-data change
  (plan stage 1.3) to set `is_demo = false`.
- EV-057 (real articles) is untouched.

## Integrator notes

- `down.sql` rebuilds `AuditAction` from the labels present, so it does not drop labels
  added by other branches. Earlier migrations' `down.sql` files are unchanged.

## Text for the shared documents

**TASKS.md** (EV-055, EV-056): mark `[~]`. "Local-only implementation; live sign-in and
hosted acceptance pending. Evidence: 04_Delivery/64_EV-055_articles_evidence.md."

**Decision register:** "2026-12-23: editorial workflow is local only. Publishing needs a
different admin. Unpublish (owner or admin, with reason) returns the article to draft.
Article text is plain text."

**API_CONTRACT.md:**

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/articles?category=&cursor=` | public | published list, 12 per page |
| GET | `/articles/{slug}` | public | published detail with citations |
| GET, POST | `/admin/articles` | editor/admin session | list (own; admin all), create |
| GET, PATCH | `/admin/articles/{id}` | owner or admin | read with revisions; owner saves |
| POST | `/admin/articles/{id}/submit` | owner | needs a citation |
| POST | `/admin/articles/{id}/review` | different admin | approve (publish) or reject |
| POST | `/admin/articles/{id}/unpublish` | owner or admin | reason required |

All mutations take the expected `version`; a stale one returns 409.

**DATABASE.md:** `articles(owner_id, slug UNIQUE, document JSONB, version, status, is_demo,
review_reason, reviewer_id, reviewed_at, published_at)`;
`article_revisions(article_id, version, action, editor_id, reason, document)`, append-only.
`ArticleStatus = DRAFT | IN_REVIEW | REJECTED | PUBLISHED` (no `ARCHIVED`).
