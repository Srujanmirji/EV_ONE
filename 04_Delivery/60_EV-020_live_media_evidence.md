# EV-020 / EV-031 / EV-032: real-bucket mode and photo serving

Plan Stage 1 item 4. No real bucket, account or secret was used.

## What changed

- `MEDIA_MODE=r2` with an HTTPS origin-only endpoint. Missing or malformed settings stop startup; the default stays `disabled`. `r2-local` is unchanged. No migration.
- One policy (`apps/api/src/media/public-photos.ts`): `r2` serves what the public repositories already show; `r2-local` serves demo rows only, outside production, with `LOCAL_LISTING_PREVIEWS=true`; `disabled` serves nothing.
- Only the sanitized `ready/<asset>/<uuid>.webp` object of a READY asset can be served. Visibility is checked again after the storage read. Responses are `private, no-store` and `nosniff`.
- New `GET /products/{slug}/photos/{photoId}`; product detail now returns `photos`.
- Moderator listing responses carry `previewUrls`: 60-second signed links, in photo order, only on the already authorised path.
- Web: galleries on used-EV and accessory pages, previews in `/admin/listings`, and a same-origin relay at `/api/v1/{used-evs|products}/{slug}/photos/{photoId}`, so the browser never needs the API address. This replaces the loopback-only image URL on the used-EV page.

## Results (2026-12-23, local)

| Command | Result |
|---|---|
| `pnpm format:check` | pass |
| `pnpm lint` | pass |
| `pnpm typecheck` | pass |
| `pnpm test:unit` | pass (API 144, web 125, contracts 33, UI 13, SDK 2) |
| `pnpm build` | pass |
| `pnpm contract:generate` | pass |
| `pnpm test:integration` | DB 52/52; API 561/563 |

The two API failures are in `test/listing-badges.integration.test.ts` ("drops the badge the moment it expires", "shows no badge when the report has something that is not JSON"): the database refuses the fixture with `Verification is expired or future-dated`. They fail the same way in isolation, and this branch changes no database code. Not investigated further.

Local setup note: the installed `postgis-3.dylib` does not load into the running PostgreSQL 18.6 (`Symbol not found: _DatumGetHeapTupleHeader`). In `evone_media` only, `20261103150159_enable_postgis` was marked applied with `prisma migrate resolve`, so PostGIS itself was not exercised here.

## Not done or not verified

- No real bucket: R2 signature enforcement, credentials and CORS are unverified. The bucket must stay private, and needs a CORS rule allowing `PUT` with `Content-Type` from the web origin for seller uploads.
- Playwright was not run (brief); the pages were not checked in a browser at 375px or 1280px.
- No thumbnails on listing or accessory cards.
- Listings are still database-constrained to `is_demo`, so none is visible in production until the real-data work lands. Production photo serving is proven with a non-demo product only.
- A moderator's signed link stays valid for up to 60 seconds after a status change.
- The relay buffers each photo (max 5 MiB) through the web server with no caching. Add a CDN or short cache if traffic needs it, accepting slower withdrawal.
- No malware scan (unchanged from EV-020). Public photo reads have no rate limit (plan item 5 covers writes).

## Text for shared documents

- `API_CONTRACT.md`: `GET /products/{slug}/photos/{photoId}` returns the sanitized WebP of an active, publicly visible product's photo (400, 404, 503). Product detail adds `photos[{id, alt, previewPath?}]`. `GET /used-evs/{slug}/photos/{photoId}` now serves any publicly visible published listing in `MEDIA_MODE=r2`. Admin listing responses add optional `previewUrls`.
- `TASKS.md` (EV-020): "`MEDIA_MODE=r2` and public photo serving implemented and tested against the local fixture; real bucket acceptance pending. Evidence 60." EV-031: photo delivery built. EV-032: moderator previews built. None is complete.
- Decision register: photos are relayed through the API from a private bucket; no public bucket URLs.
