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

Locally, 22 tests passed in about 2 minutes, on a fresh schema and again on the same data. The first run of a Playwright session waits about 60 seconds once, because development sign-in allows three code emails a minute and the test waits it out. Earlier runs under a load average above 40 hit timeouts.

### One application change

Development sign-in limited session reads to 20 a minute, which the signed-in pages exceed: the sell page showed "EVONE sign-in is unavailable". It now uses the production value of 120 in both modes (`local-email-spike.ts`). Code-sending and code-guessing limits are unchanged.

## EV-068: accessibility

The journeys run axe (WCAG 2.0 to 2.2 A and AA), check for sideways scrolling and check 44px targets inside `main`, at 375px and 1280px, on: the wizard at every step, the six admin pages, seller workspace, enquiries, saved, used-EV and accessory detail, cart, account and dealer console. The wizard's continue and submit buttons are reached with Tab alone, at both widths, with a visible focus style required at each stop. The gallery's arrow keys and previous/next buttons are exercised at both widths.

No application defect was found by these checks. Dropdowns and file inputs are set by Playwright, not by keystrokes. **Screen reader QA has not been done**, so EV-068 cannot be signed off.

## EV-069: SEO and performance

### Changes

- Articles emit `Article` or `NewsArticle` JSON-LD (not for demo articles; `<` is escaped).
- The sitemap lists published, non-demo products.
- List pages and the accessory detail loading states now fill the screen, so the footer no longer jumps.

### Lab measurements

Production build, `next start`, local API and database, demo data, 375x812, 150ms latency, 1.6Mbps, 4x CPU slowdown, median of three loads. These are **not field Core Web Vitals**: there is no CDN, no real photographs and no real device, and INP was not measured.

| Page | LCP ms | CLS before | CLS after | Transfer KB |
|---|---|---|---|---|
| `/` | 572 | 0.012 | 0.012 | 248 |
| `/evs` | 876 | 0.254 | 0.001 | 249 |
| `/used-evs` | 872 | 0.267 | 0.001 | 267 |
| `/accessories` | 852 | 0.485 | 0.010 | 263 |
| `/news` | 868 | 0.319 | 0.006 | 246 |
| `/calculator` | 568 | 0.001 | 0.001 | 330 |
| `/compare` | 560 | 0.001 | 0.001 | 299 |
| `/sell` (disabled page) | 568 | 0.000 | 0.000 | 300 |
| model detail | 560 | not measured | **0.168** | 244 |
| variant detail | 568 | not measured | 0.006 | 293 |
| used-EV detail | 856 | not measured | **0.240** | 321 |
| accessory detail | 572 | not measured | 0.001 | 310 |

"Before" was measured with the API in production mode, which hides demo records; list pages were empty in that run.

### Open finding

Model detail and used-EV detail still shift above the 0.1 threshold. With web fonts blocked both measured no shift, so the cause is the font swap changing how headings and chips wrap. The fix is a metric-matched fallback font, which touches typography on every page and was left for a design decision. News article pages were not measured (no seeded article).

## Checks

`format:check`, `lint`, `typecheck`, `build` and `contract:generate` (no diff) passed. Unit: 366. Integration: 894. API e2e: 17. Web e2e: 280 passed, 4 skipped. PostGIS was stubbed locally; CI uses the real extension.

## Proposed TASKS.md text

- EV-073 stays open: `2026-12-23: automated local journeys added (evidence 74). Acceptance needs EV-067 and a UAT run on staging.`
- EV-068: `Automated checks extended to the wizard, admin pages and gallery (evidence 74). Screen reader QA outstanding.`
- EV-069: `Lab performance recorded; font-swap layout shift open on two detail pages; field CWV needs hosting (evidence 74).`
