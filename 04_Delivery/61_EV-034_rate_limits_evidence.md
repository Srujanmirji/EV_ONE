# EV-034 — Write rate limits (local)

Plan Stage 1 item 5, limits half. No migration, no new dependency. EV-034 stays in progress (seller email notices are a separate piece of work).

## What changed
`apps/api/src/common/rate-limit.ts`: a `@RateLimit` guard that runs after the session guard and counts in Redis on the queue's existing connection. Over the limit: 429 `RATE_LIMITED` with `Retry-After` in seconds.

| Writes | Per user | Per address |
|---|---|---|
| Enquiry create | 10 / 10 min | 200 / 10 min |
| Listing create and submit (shared) | 30 / hour | 600 / hour |
| Media presign and complete (shared) | 100 / 10 min | 2000 / 10 min |
| Favourite add and remove (shared) | 60 / min | 1200 / min |
| Cart set | 20 / hour and 100 / day | 400 / hour |
| Cart remove | 60 / 10 min | 1200 / 10 min |

- Counters are fixed windows, so a window edge allows up to twice a limit. Keys hold a hash of the account or address, not the value.
- A refused request from a limited account does not spend the address budget.
- The web gateway now passes `X-Forwarded-For` to the API and `Retry-After` back. The cart shows the 429 message.
- `main.ts` always turns limits on; there is no environment switch to turn them off. `createApp` leaves them off unless given a store, so other test suites do not share counters.

## When Redis is down
Writes are allowed (fail open), immediately when the connection is not ready and after the 2 s command timeout if it hangs.
- Limits are abuse control, not authorisation: session, permission, validation and the database's daily enquiry cap still apply.
- Refusing every write would turn a cache outage into a site outage. Readiness already reports Redis down, and the queue logs the lost connection (`rate_limit.unavailable` covers command errors).
- Cost: during an outage there is no flood or stock-probing limit. The cart is off in production.

## Per-address limits and the gateway
All browser writes reach the API from the web server, so without configuration "per address" means one shared bucket. That is why address limits are about 20 times the user limits. It also means about 20 abusive accounts could exhaust it for everyone.

`API_TRUSTED_PROXY_HOPS` (unset by default) tells the API how many proxies to believe. The gateway copies the incoming `X-Forwarded-For` as it is, so with the gateway as the only proxy a browser could choose its own address. Set it only if the web host's edge overwrites that header, count that edge in the number (Vercel plus Railway may be 2), and only if the API cannot be reached any other way. **Real client addresses are unverified until staging**; until then the address limit is one site-wide cap.

## Cart stock probing (risk in `57_EV-043_cart_evidence.md`)
Reduced, not removed. Finding one product's count below 10 takes about 4 cart writes, so one account can now learn about 5 products an hour and 25 a day. More accounts multiply that. A line already in the cart also reports `NOT_ENOUGH_STOCK` on `GET /cart`, which is not limited, so a held quantity can still be watched. Removing the leak needs the exact stock check moved to checkout (EV-044/EV-045).

## Results (local: PostgreSQL 18.6, Redis on port 6390 index 3)
| Command | Result |
|---|---|
| `pnpm format:check`, `lint`, `typecheck`, `test:unit`, `build`, `contract:generate`, `contract:check` | pass |
| `pnpm test:integration` | database package passes; API 1 failure in `listing-badges` in the turbo run, 2 when that suite is run directly (556 of 558 pass) |

The `listing-badges` failures ("drops the badge the moment it expires", "shows no badge when the report has something that is not JSON") reproduce with the same 2 failures on the untouched base `origin/docs/launch-scope`, with `Verification is expired or future-dated` from the database. They are not from this change and were not fixed.

`pnpm --filter @evone/api test:e2e` (vitest, boots `dist/main.js`): 17 of 17 pass. It does not itself trigger a limit.

New tests: `apps/api/test/rate-limit.integration.test.ts`, `apps/web/lib/private-api-gateway.test.ts`; the API contract test now covers each 429.

The local PostGIS library would not load (`_DatumGetHeapTupleHeader` missing), so `20261103150159_enable_postgis` was marked applied in the local test database only. No later migration uses PostGIS. CI must confirm a clean migrate.

## Not done
- Playwright not run. Its specs run the apps in production mode, where the write routes are disabled, so they should not reach the limits.
- Limits count attempts, including ones that then fail validation. Cart set is 20 an hour and every quantity change is one attempt; revisit before the cart is enabled. A refused "new draft" shows the sell page's generic retry message.
- Not limited: draft autosave (`PATCH /listings/{id}`), listing status, photo attach/edit/delete, seller enquiry actions, admin and catalogue writes, access check. Sign-in has its own limits.
- Requests without a valid session are rejected before counting.
- The existing daily enquiry cap in `enquiry.service.ts` still returns 429 without `Retry-After` (owned by another task).
- IPv6 addresses are not grouped by /64.

## Text for shared documents
`API_CONTRACT.md`: "Limited writes return 429 `RATE_LIMITED` with `Retry-After` (seconds). Limited: enquiry create, listing create and submit, media presign and complete, favourites, cart writes."

Decision register: "Write rate limits use Redis fixed windows and fail open when Redis is unavailable. `API_TRUSTED_PROXY_HOPS` is unset until the hosted proxy chain is verified."
