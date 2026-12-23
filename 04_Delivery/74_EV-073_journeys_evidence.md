# EV-073 journeys, with EV-068 and EV-069 follow-ups

Status: **preparation complete, not accepted**, 2026-12-23. All data is fictional. Nothing was deployed or published.

## EV-073: browser journeys

`pnpm --filter @evone/web test:journeys` runs `apps/web/playwright.journeys.config.ts`: the API, `next dev` (local email sign-in only exists in development) and the S3 stand-in from the API tests. It needs a migrated, demo-seeded database and Redis. The production suite (`test:e2e`) is unchanged.

| Who | Journey |
|---|---|
| All five accounts | Sign in with an emailed code read from the local inbox. Staff roles come from the `role:grant` command |
| Seller | Nine wizard steps with two photo uploads, submit, then see and act on the enquiry |
| Moderator | Review and publish |
| Buyer | Find by city, gallery by keyboard, save, enquire, add an accessory to the cart |
| Dealer | Apply, sell as the dealership, inventory, leads and team tabs, mark sold |
| Admin | Create and stock an accessory, approve a dealer, open every admin page |

The journeys stop where the product stops: there is no checkout or finance step. Catalogue editing, article publishing and badge evidence pages are opened and audited, but their write flows are only covered by the integration tests.

The CI workflow has a new `journeys` job. It has **not run on GitHub**: nothing was pushed.

Locally, the committed journeys passed 22 of 22 twice in a row, about 2.5 minutes each, against a database already holding records from earlier runs. An earlier version also passed on a fresh schema. The first run of a Playwright session waits about 60 seconds once, because development sign-in allows three code emails a minute and the test waits it out. Earlier runs under a load average above 40 hit timeouts.

### One application change

Development sign-in limited session reads to 20 a minute, which the signed-in pages exceed: the sell page showed "EVONE sign-in is unavailable". It now uses the production value of 120 in both modes (`apps/api/src/identity/local-email-spike.ts`). Code-sending and code-guessing limits are unchanged. The change has no test of its own; the existing integration tests passed with it.

## EV-068: accessibility

The journeys run axe (WCAG 2.0 to 2.2 A and AA), check for sideways scrolling and check 44px targets inside `main`, at 375px and 1280px, on: the wizard at every step, the six admin pages, seller workspace, enquiries, saved, used-EV and accessory detail, cart, account and dealer console. Each wizard step from 1 to 7 is first submitted empty: the error summary must take focus and pass the same checks. The wizard's continue and submit buttons are reached with Tab alone, at 1280px in the seller journey and 375px in the dealer journey. Every stop passed through on the way, from the last filled field, must look different focused than unfocused; this check was confirmed to fail when focus rings are removed. The gallery's arrow keys and previous/next buttons are exercised at both widths.

No application defect was found by these checks. Dropdowns, text fields and file inputs are set by Playwright, not by keystrokes, and controls before the last filled field are not tabbed through. Save-failure and conflict states were not rendered. **Screen reader QA has not been done**, so EV-068 cannot be signed off.

## EV-069: SEO and performance

### Changes

- Articles emit `Article` or `NewsArticle` JSON-LD (not for demo articles; `<` is escaped).
- The sitemap lists published, non-demo products.
- List pages and the accessory detail loading states now fill the screen, so the footer no longer jumps.

### Lab measurements

Production build, `next start`, local API and database, demo data, 150ms latency, 1.6Mbps, 4x CPU slowdown, median of three loads. These are **not field Core Web Vitals**: there is no CDN, no real photographs and no real device, and INP was not measured. Server response times of 3 to 20ms show the added latency did not reach the document request, so LCP and FCP are optimistic.

LCP and transfer size at 375x812:

| Page | LCP ms | Transfer KB |
|---|---|---|
| `/` | 572 | 248 |
| `/evs` | 876 | 249 |
| `/used-evs` | 872 | 267 |
| `/accessories` | 852 | 263 |
| `/news` | 868 | 246 |
| `/calculator` | 568 | 330 |
| `/compare` | 560 | 299 |
| `/sell` (disabled page) | 568 | 300 |
| model detail | 560 | 244 |
| variant detail | 568 | 293 |
| used-EV detail | 856 | 321 |
| accessory detail | 572 | 310 |

CLS before and after the loading-state change, same data and conditions:

| Page | 375 before | 375 after | 1280 before | 1280 after |
|---|---|---|---|---|
| `/evs` | 0.586 | 0.001 | 0.093 | 0.000 |
| `/used-evs` | 0.586 | 0.001 | 0.180 | 0.001 |
| `/accessories` | 0.595 | 0.010 | 0.062 | 0.027 |
| `/news` | 0.319 | 0.006 | 0.065 | 0.098 |
| accessory detail | 0.001 | 0.001 | 0.000 | 0.000 |

`/news` at 1280px got slightly worse (0.065 to 0.098, still under 0.1): with no articles the page is short, and the footer still moves. With the API hiding demo records (empty lists), `/evs`, `/used-evs`, `/accessories` and `/news` measured 0.254, 0.267, 0.485 and 0.319 at 375px before, and 0.044, 0.028, 0.010 and 0.006 after; at 1280px 0.040, 0.180, 0.057 and 0.065 before, and 0.028, 0.000, 0.029 and 0.098 after.

### Open finding

At 375px, model detail (0.168) and used-EV detail (0.240) shift above the 0.1 threshold. With web fonts blocked both measured no shift, so the cause is the font swap changing how headings and chips wrap. A metric-matched fallback font would address it; it touches typography on every page and was left for a design decision. News article pages were not measured (no seeded article), and the two detail pages were not measured at 1280px.

## Checks

`format:check`, `lint`, `typecheck`, `build` and `contract:generate` (no diff) passed. Unit: 366. Integration: 894. API e2e: 17. Web e2e: 280 passed, 4 skipped. PostGIS was stubbed locally; CI uses the real extension. These totals are from the run before the last edits to the journey tests and the article JSON-LD author field; after those, only the journeys, formatting, lint and typecheck were rerun. `verify:gates` was not run.

## Not checked

- The `journeys` CI job on GitHub.
- Screen reader QA and a UAT run on staging.
- Save-failure and conflict states in the wizard.
- CLS on news articles, and on model and used-EV detail at 1280px.
- `verify:gates`.

## Proposed TASKS.md text

- EV-073 stays open: `2026-12-23: automated local journeys added (evidence 74). Acceptance needs EV-067 and a UAT run on staging.`
- EV-068: `Automated checks extended to the wizard, admin pages and gallery (evidence 74). Screen reader QA outstanding.`
- EV-069: `Lab performance recorded; font-swap layout shift open on two detail pages; field CWV needs hosting (evidence 74).`
