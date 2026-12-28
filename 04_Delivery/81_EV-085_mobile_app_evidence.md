# EV-085: Expo mobile app (buyer flows)

Date: 2026-12-25. Branch: `feat/EV-085-mobile`. State: **in progress**, not accepted. It has never been run on a simulator, emulator or phone.

## Built

`apps/mobile`: Expo SDK 58 (React Native 0.88.2, React 19.3.0, Expo Router), using `@evone/sdk` and `@evone/contracts`.

- Home, with a separate loading, error and empty state per section.
- Used EVs: list with type, brand, sort, city and maximum price filters, load more; detail with photos, seller-declared facts, inspection badge and specifications.
- New EVs: list with type and brand filters; model; variant with a source link per figure.
- Accessories: list with category and vehicle fit filters; detail. Browse only.
- News: list with category filter; article with sources.
- Savings calculator against `POST /calculators/ev-savings`.
- Colours mirror `packages/ui/src/tokens.css` (a test keeps them equal); Manrope and Inter; controls at least 44px; accessibility labels and roles. Demo records are labelled "Demo data".

Formatting, specification rows and calculator fields are imported from `apps/web/lib` (type-only dependencies) so both clients word things the same. The app's `turbo.json` adds those files to its cache inputs.

## Run

Copy `apps/mobile/.env.example` to `apps/mobile/.env`, set `EXPO_PUBLIC_API_URL`, then `pnpm --filter "@evone/mobile^..." build` and `pnpm --filter @evone/mobile start`. The Android emulator reaches the Mac at `10.0.2.2`.

The app follows the web tokens, as tasked, not the unapproved proposal in `02_UI_UX/09_mobile_app/`; `@evone/ui` renders HTML, so the components are native ones. ADR-013 said "Expo later"; this was built on the owner's 2026-12-25 decision to build everything left.

## Sign-in and enquiry: left out

`WorkspaceAuthGuard` accepts only a session cookie, and requires the `Origin` header to equal the web origin on every write. A native client could pass only by forging `Origin`, which would turn the check into a formality, so the app sets neither header (unit-tested with a mocked fetch; the device network stack was not observed) and offers no enquiry. In production the email-code routes also require `AUTH_PROXY_SECRET`, which must never ship inside an app.

The API would need, without changing the cookie path:

1. A native email-code sign-in route that needs no proxy secret, with its own rate limits keyed on the client IP from trusted proxy hops, keeping the existing per-address caps.
2. A bearer session token returned by that route, and a guard branch that accepts `Authorization: Bearer` only on requests carrying no `Cookie`. Cookie requests keep the `Origin` rule.
3. A session lifetime and rotation suited to a phone (today: one hour, no refresh), server-side revocation, and storage on the device in `expo-secure-store`.
4. Negative tests: cookie without `Origin` still refused; web session token not usable as bearer unless intended; revoked and expired tokens refused.
5. In-app account deletion before any store release that has accounts.

With those, `POST /listings/{id}/enquiries` can be used as it is, including its consent fields.

## Results (this Mac, at `23362d1`; later commits change only this file)

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile`, `format:check` | pass |
| `pnpm lint`, `typecheck`, `build` (`--force`) | pass |
| `pnpm test:unit --force` | pass: mobile 15, web 182, api 251, contracts 38, ui 13, sdk 3 (also passed three times in a row) |
| `pnpm contract:check` | pass, no diff |
| `pnpm test:integration` | pass: db 52, api 877 |
| `pnpm verify:gates` (now includes mobile) | every gate rejects its bad input |
| `expo export` for iOS and Android | both Metro bundles built (3.4 MB each) |
| Docker image install and build without `apps/web` and `apps/mobile` | pass as a host simulation; Docker is not installed here |

Also checked: `expo install --check` reports dependencies up to date, and the app's `src/lib/api.ts`, run in Node against a local API on 4185, returned brands, models, a model, a variant, a listing, a product, an article, a savings estimate and a 404 as expected.

One earlier full run, on a heavily loaded machine, had a single 5s timeout in an existing web test (`catalogue-editor/workspace.test.tsx`). It did not recur.

## Not done

- **No simulator or emulator run, no screenshots, no visual polish pass, no screen reader check.** The only cached Expo Go is SDK 57, which cannot open an SDK 58 app; getting a newer one is a download that was not approved, and a native build was not attempted. The connected Android phone was not touched.
- Sign-in, enquiry, saved, sell, cart, compare, seller and dealer profiles.
- App icon, splash screen, bundle identifiers, EAS or store setup. A release build also needs an HTTPS API.

## Risks

- Layout, fonts, `Intl` formatting on Hermes, image loading and keyboard behaviour are unverified on a device. Screen tests cover only news and calculator validation.
- `apps/mobile` imports from `apps/web/lib`; a web-only import added there would break the mobile bundle, which CI now builds for iOS and Android.
- The Vercel install now fetches the mobile dependencies too, so it is slower. Vercel itself was not run.
- CI time is not measured on GitHub. Locally the mobile lint, typecheck and tests take about 10 seconds warm and Jest took up to 2 minutes cold under load; the install of about 1,400 more packages is the unknown against the 15-minute job cap.
- The lockfile resolves `next` with `babel-plugin-react-compiler` present as an optional peer. The web app does not enable the compiler.
- One `allowBuilds` entry added: `@parcel/watcher: false`.

## Proposed `TASKS.md` text

`[~]` **EV-085**: public buyer flows built in `apps/mobile` (evidence 81). Remaining: device run and QA, native sign-in (API work above), enquiry, store setup.
