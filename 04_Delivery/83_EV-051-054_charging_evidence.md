# EV-051 to EV-054: charging stations

2026-12-25. Built behind `CHARGING_ENABLED` with fictional DEMO data only. No real
provider, key, account or partner data is used.

## What exists

| Task | Done | Not done |
| --- | --- | --- |
| EV-051 adapter | `ChargerProvider` interface, validation of every record, source and update time preserved, `UNKNOWN` when a reading is missing, unrecognised, future-dated or older than 15 minutes | No licensed source. The acceptance criterion "licensed" is not met |
| EV-052 list | `/charging` with city, connector and minimum-power filters, loading, empty and error states, attribution on every card | **No map.** The page says so. A map needs a tile source whose terms allow our use |
| EV-053 detail | `/charging/{id}` with connectors, kW, availability, source, last updated and a Google Maps directions link (no key) | |
| EV-054 reports | Signed-in report form, one open report per person and station, 5 an hour and 20 a day, triage at `/admin/charger-reports` for admins and moderators | No notification to staff; triage does not change station data |

## Safety decisions

- Off unless `CHARGING_ENABLED=true`, on the API and the web, in every environment.
- The only provider is fictional. With `NODE_ENV=production` the API has no
  provider and every station route answers 503, even with the flag on. A hosted
  staging API runs in production mode, so it cannot show the demo either.
- No station is stored. `charger_reports` holds only the provider id and station id,
  until a real provider's caching terms are checked.
- The admin view carries nothing that identifies the reporter. Triage is recorded
  on the report row (who and when), not in `audit_events`.
- A person's own reports are included in their account data export.
- `/charging` still shows the "coming soon" page while the flag is off.

## Commands and results

Local run, database `evone_realdata`, Redis index 10, on the code of this branch.

| Command | Result |
| --- | --- |
| `pnpm format:check` | passed |
| `pnpm lint` | passed |
| `pnpm typecheck` | passed |
| `pnpm test:unit` | passed: contracts 38, ui 13, sdk 3, web 188, api 266 |
| `pnpm build` | passed |
| `pnpm contract:generate` | passed, no diff afterwards |
| `pnpm test:integration` | passed: db 52, api 914 |

`migrate deploy` applied an earlier form of `20261225210000_charger_reports`,
without the `reporter_id` index. That index was then added to the file and
created by hand, so the checksum recorded in `evone_realdata` no longer matches.
The committed file has run only inside a rolled-back transaction (`down.sql`, then
`migration.sql`). `migrate diff` against `schema.prisma` shows only the PostGIS
extension.
`pnpm --filter @evone/db migrate:verify` was not run: it needs PostGIS.

## Before a real provider

Licence and caching terms, server-side quota, timeout, backoff and circuit
breaker, pagination and source-side filtering, a map decision, and browser checks
of these pages at 375 px and 1280 px with keyboard only.

Two limits to revisit then. The rate limiter fails open when Redis is down, and
"one open report per station" stops bounding anything once there are thousands of
stations; add a database cap. Station ids must be lowercase slugs of at most 64
characters, which a real provider's ids may not fit.

## Not verified

No browser, Playwright or local server run (another agent owns those), so the
visual polish pass, axe, focus order and 375 px layout are open. PostGIS does not
load locally; CI runs the real extension. Hosted behaviour is untested.

## Proposed text for shared documents

`TASKS.md` (keep EV-051 and EV-052 unchecked):

> EV-051 `[~]`, EV-052 `[~]`, EV-053 `[~]`, EV-054 `[~]`: 2026-12-25: built with
> fictional DEMO data, off unless `CHARGING_ENABLED=true`; licensed source, map and
> browser checks open. [Evidence](04_Delivery/83_EV-051-054_charging_evidence.md).

`API_CONTRACT.md`:

> Charging (off unless `CHARGING_ENABLED=true`): `GET /charging/stations`
> (`city`, `connector`, `minKw`) and `GET /charging/stations/{id}` are public and
> uncached; availability is `UNKNOWN` unless the source reported it with a time in
> the last 15 minutes. `POST /charging/stations/{id}/reports` needs a session.
> `GET /admin/charger-reports` and `POST /admin/charger-reports/{id}/status` need
> the admin or moderator role. Production has no data source and answers 503.

`DATABASE.md`:

> `charger_reports`: provider, station id (the provider's, not a foreign key),
> reporter, category, note, status `OPEN|RESOLVED|DISMISSED`, triager and time. One
> open report per reporter and station. Stations are not stored.
