# Batch 3 leftovers: disclosure wording, layout shift, discard-correction limit (2026-12-25)

## Changes

- `PREVIEW_DISCLOSURE` (footer and default meta description) now reads "This is a preview: no purchases or payments are possible yet."
- `POST /admin/articles/{id}/discard-correction` is rate limited: policy `articleDiscard`, 30 per user per hour, 600 per address per hour. Added to the contract's `rateLimited` set; `openapi.json` and the SDK schema regenerated.
- Layout shift on `/news` and `/calculator`, below.

## Layout shift

Production build, `next start`, local API, demo seed (no published articles), median of 3 loads. Throttled means 150 ms latency, 1.6 Mbps, 4x CPU. Lab only, not field data; macOS Chromium only.

| Page, throttled | 1280 before | 1280 after | 375 before | 375 after |
|---|---|---|---|---|
| `/news` | 0.090 | 0.000 | 0.005 | 0.000 |
| `/calculator` | 0.015 (brief: 0.034) | 0.000 | 0.000 | 0.000 |

Causes, from the layout-shift entries' sources:

- `/news`, 0.054: not a font. `loading.tsx` fills the screen, the empty list does not, so the footer moved up into view. The page now has `min-h-svh` too.
- `/news`, 0.036: font related. The hero paragraph was `max-w-prose` (65ch), and `ch` changed from the fallback to Inter (690 to 738 px). It now has a fixed width, `max-w-2xl`.
- `/calculator`: also font related, contrary to the brief. The label "Petrol / diesel efficiency (km/L) (required)" wrapped to two lines only in Inter. It now says "mileage", which stays on one line. **Copy change for the owner to accept.**

Rechecked after the fix with a 1600 px tall viewport at 1280 px: `/news`, `/calculator`, `/finance` and the 404 page all read 0.000. The longer footer sentence wraps the same with and without the web font at 375 and 1280 px.

Still open: at 375 px, with a tall viewport, `/calculator` reads 0.004. The EV energy hint ("0.15 kWh/km equals ...") takes two lines in the fallback font and one in Inter. It is below the first screen on a 812 px phone and was left.

The brief's 0.034 for `/calculator` did not reproduce (0.015 here, at 900 px height). The difference is unexplained.

The font results were measured with Arial available. Linux and Android use other fallback fonts and were not measured.

`tests/layout-shift.spec.ts` checks that the empty news list keeps the footer below the fold. It assumes no published articles in the e2e data. The two font fixes have no automated check.

The article editor shows the API's message on 429 (the gateway passes the status and `Retry-After` through). This was read in the code, not tried in a browser.

## Proposed TASKS.md text

- EV-069: `2026-12-25: /news and /calculator layout shift at 1280px fixed in the lab; calculator hint still shifts 0.004 at 375px (evidence 80).`

## Proposed API_CONTRACT.md text

- `POST /admin/articles/{id}/discard-correction`: owner or admin. Limited to 30 per user per hour (600 per address); 429 with `Retry-After`.

## Checks

- `format:check`, `lint`, `typecheck`, `build`, `contract:generate` (no further diff): passed.
- Unit: API 251, web 182, other packages passed. Integration: API 878, database 52.
- Web e2e on the fresh build: 280 passed, 4 skipped. Run on ports 3200/4200 with a temporary copy of `playwright.config.ts`, because another project on this machine was holding 3100/4100.
- An earlier e2e run under a load average of about 50 had 31 failures, mostly 30 s timeouts, and 1 integration timeout (`product-admin`, 877 of 878); the runs above, at load about 10, had none.
- Red first: the rate limit test got 400 instead of 429, and the footer test got 683 px instead of at least 900.
- PostGIS was stubbed locally (`migrate resolve`); CI runs the real extension. `verify:gates` was not run.
