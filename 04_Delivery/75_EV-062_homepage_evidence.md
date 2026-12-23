# EV-062 / EV-063 — Homepage evidence

## Built (`/`, owner-approved design)

Order: graphite hero with one primary action (Explore Used EVs); frosted search bar overlapping it (Used EVs / New EVs / Accessories); shortcuts; used EVs; new EVs from the catalogue; savings teaser (unchanged); accessories; news; closing dark banner.

- Search: three plain GET forms to `/used-evs` (`brandSlug`, `vehicleType`, `city`, `maxPriceInr`), `/evs` (`brandId`, `vehicleType`) and `/accessories` (`variantId`, `category`). Native radios switch panels with CSS, so it works without JavaScript and with arrow keys.
- Server Components only; no new client code. Each section has its own Suspense skeleton, empty state and error state. Option lists that fail to load are left out and the search stays usable.
- `/` is now rendered per request (`ƒ /` in the build output).
- `ModelCard` and `ProductCard` gained an optional `heading` prop; `ModelCard` and `ListingCard` title links are now at least 44px tall.
- The tab-order cap in `apps/web/tests/preview.spec.ts` rose from 25 to 60.

## Deliberate differences from UX-01 / UI_UX.md

- No vehicle photo (no licensed image), no counts or badges, no charging or finance blocks (deferred), no city waitlist.
- Headed "Used EVs", not "Featured": there is no curation flag. It shows three listings, newest model year first.
- The glass is 75% white so ink labels stay readable over both the hero and the page background. The existing sticky header keeps its own translucency.

## Results

| Check | Result |
|---|---|
| `format:check`, `lint`, `typecheck`, `build`, `contract:generate` | pass, no contract diff |
| `test:unit` | first run: 13 web tests in existing client components timed out at 5 s (machine load about 46); web rerun 163/163 |
| `test:integration` (db `evone_realdata`, PostGIS migration stubbed locally) | db 52/52; api 841/842, the one rate-limit test passed 5/5 when its file was rerun |
| Playwright `preview` and `shell` specs on ports 3310/4310 | 56 passed, 4 skipped, all four viewports |
| Playwright `preview`, `used-evs`, `catalogue` and `detail` specs after the card title change | 92 passed |
| Web `test:unit` after the card title change | 163/163 |
| Scripted browser check at 375px and 1280px, API up | no console errors, no horizontal overflow, axe WCAG 2.2 AA no violations (at 1280px axe left 4 colour-contrast nodes undecided; ink on the bar is about 11:1 in the worst case by calculation), no target under 44px, visible focus on every stop up to the savings link, all three searches load without an error |
| Same with the API stopped | page returns 200, four section error states, no console errors, axe no violations |

## Not done / risks

- Full Playwright suite not run (only `preview` and `shell`).
- No screen-reader pass (EV-068) and no Core Web Vitals measurement (EV-069).
- The page makes several API calls per request and caches nothing.
- The search bar is shown before option lists load; a tab choice or text typed in that moment is lost when they arrive.
- Searches submit empty fields as empty URL parameters, as the existing filter forms do.

## Proposed TASKS.md text

EV-062: `[x]` once the owner accepts the no-photo hero. "Homepage and search built; see 04_Delivery/75_EV-062_homepage_evidence.md."
EV-063: `[x]` "Used, new, accessories and news previews and CTAs built. Charging and finance omitted (deferred)."
