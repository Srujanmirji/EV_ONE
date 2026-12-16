# EV-032 — Admin listing review queue (local-only)

Status: **in progress**, 2026-12-16. Built under an owner-approved local-only prerequisite exception. Production auth stays off and `/admin/listings` returns 404 in production. Completed task count remains **16/87**.

## Scope

- API: `GET /api/v1/admin/listings`, `GET /api/v1/admin/listings/{id}`, `POST .../approve`, `POST .../reject`. Active global `MODERATOR` or `ADMIN` grant required. A reviewer's own listings are excluded and return 404.
- Decisions insert a `listing_reviews` row; the existing EV-027 triggers apply the state change and append immutable history. No migration.
- Moderators do not receive `DRAFT` history rows.
- Web: `/admin/listings`, enabled only in development with `LOCAL_EMAIL_AUTH_ENABLED=true` and `LISTING_REVIEW_ENABLED=true`.

## Verification

| Check | Result |
|---|---|
| API integration suite (12 files) | 253 pass, including 8 moderation cases and contract cases for all four endpoints |
| `pnpm test:unit` | 266 pass |
| `pnpm lint`, `pnpm typecheck` | Pass |
| Browser, 1280px | Signed in with a synthetic email, approved a fictional listing; confirmed `PUBLISHED`, review row and history in PostgreSQL |
| Browser, 375px | Rejected with a reason using Tab + Enter; visible focus, no horizontal overflow |

Integration tests ran on local PostgreSQL 18 with every migration except `enable_postgis` (the local PostGIS build does not load) and an isolated Redis. PostgreSQL 17/PostGIS and Playwright, including `tests/listing-review.spec.ts`, are left to hosted CI.

## Remaining

- Moderators see photo descriptions only; photo previews for review are not built.
- Live auth/RBAC acceptance for EV-005, EV-016 and EV-017.
