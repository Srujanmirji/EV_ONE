# EV-074: staging acceptance checklist (evidence 77)

Covers all 37 tasks marked `[~]` in `TASKS.md` on 2026-12-23. Nothing here has
been run on staging. Set staging up with
[the runbook](63_EV-074_staging_runbook.md), then work down the stages in order:
each builds the data the next one needs.

**Proves** = the step meets "Done when" on staging. **CI+** = the criterion says
"in tests", so CI is the proof and staging is a spot check. **Part** = staging
proves some of it; see "What staging cannot prove".

## Before the sitting

1. **Owner decision, required before stage 2.** The decision register
   ("Open: scope of the local-only exceptions") says not to set the flags for
   EV-033, 036, 055, 056 and 064–067 on a hosted service with real data. Record
   that staging holds only fictional data, or stop after stage 1.
2. Records created on staging are stored as real (`is_demo = false`) and cannot
   be reclassified. Use names starting `STAGING TEST`, your own test inboxes and
   invented phone numbers. Never promote this database to production.
3. Accounts, each in its own browser profile: admin A, admin B, editor,
   moderator, seller, buyer, dealer owner, dealer staff. Production sign-in
   sends at most **10 codes per network address, 5 per email and 3 per email
   from one address, per 15 minutes**. Sessions last one hour, and approvals
   need a second person's account. So in stage 2 sign in only the seller, buyer
   and the four staff (6 codes, plus 2 for the EV-005 expiry and reuse tries),
   sign in the two dealer accounts in stage 5, and after an expiry sign in
   again only the account the next step needs. When a send is refused, wait 15
   minutes; do not retry.
4. Have ready: 3 licence-free photos you took, one file over the upload limit,
   one non-image renamed `.jpg`, one `https` source URL for a specification.
5. Record in a new note per sitting: date, deployed commit SHA, CI run link for
   that SHA, tester, and per step pass/fail with a screenshot or output. Blur
   emails, phone numbers and staging URLs. Never record codes, cookies or keys.

## Stage 0: CI on the deployed commit (10 minutes)

Open the CI run for the deployed SHA. `verify`, `journeys` and `image` must be
green; save the link and test counts. Stages below refer to this as **CI**. CI
runs real PostGIS, which the local machine cannot.

## Stage 1: deployed, no flags, empty database

Run both of these first. `<web>` and `<api>` are the bare origins.

```sh
node scripts/staging-smoke.mjs <web> <api>
```

If Vercel Deployment Protection is on, set `VERCEL_AUTOMATION_BYPASS_SECRET` in
your shell (never in a file). Expected: exit 0 and `OK`.

| Task and "Done when" | Do | Expect and record | Result kind |
|---|---|---|---|
| **EV-074** "Separate env, SSL, scoped secrets and observability." | Smoke run. In Railway and Vercel, check the project is staging only and each variable sits only on the services the runbook lists. | Smoke output; screenshot of variable **names**; database backups on. | Part |
| **EV-070** "No critical/high severity issue unresolved." | Smoke run (headers, TLS, disabled routes 404). `pnpm audit` on the SHA. Runbook 7.1 client-IP header test (after stage 2). Leave `API_TRUSTED_PROXY_HOPS` unset. | Smoke and audit output; the 429 seen; a second network not blocked. | Proves |
| **EV-019** "PII redaction and test alert confirmed." | Runbook section 6. Then request `<api>/api/v1/nope?email=a%40example.test` and open the API logs. | Exit 0, Sentry issue and alert received; log line has no query, email, cookie or body; response has `X-Request-ID` matching the log. | Proves |
| **EV-056** "Responsive editorial layout, metadata and SEO." | `/news` empty state at 375px and 1280px. | Screenshots. Article page is in stage 5. | Proves with stage 5 |
| **EV-030** "Desktop sidebar, mobile sheet, states and sorting." | `/used-evs` empty state at both widths; `?sort=nonsense` for the invalid state. | Screenshots. Rest in stage 4. | Proves with stage 4 |

## Stage 2: sign-in and roles

Do runbook 7.1 to 7.5 (all flags except `CART_ENABLED`, on API, web, and the
worker's notice and media variables), redeploy, then:

```sh
node scripts/staging-smoke.mjs <web> <api> --enabled=AUTH,ACCOUNT_ENABLED,ARTICLE_EDITOR_ENABLED,CATALOGUE_EDITOR_ENABLED,DEALERS_ENABLED,DELETION_ADMIN_ENABLED,ENQUIRIES_ENABLED,LISTING_REVIEW_ENABLED,LOCAL_SELL_ENABLED,PRODUCT_ADMIN_ENABLED,VERIFICATION_ADMIN_ENABLED
```

| Task and "Done when" | Do | Expect and record | Result kind |
|---|---|---|---|
| **EV-005** "Email sign-in, session verification and sign-out spike completed." | Sign in as the seller from a real inbox. Enter one wrong code first. Reload. Sign out. Try the used code again; let another code pass 5 minutes. | Wrong, reused and expired codes refused; cookie `__Secure-evone.session_token` is Secure, HttpOnly, SameSite=Lax; signed out after sign-out. | Proves |
| **EV-016** "Invalid, expired and revoked sessions are rejected server-side." | Sign in as buyer now (expiry check at the end). In devtools copy the `/saved/api` request as cURL. Replay with one cookie character changed. Sign out, replay the original. After 60 minutes replay an untouched session from another profile. | All three answer 401. Record status codes only. | Proves |
| **EV-017** "Cross-account and cross-dealer access blocked in tests." | CI (`authorization`, `dealers` integration tests). After the four staff accounts have signed in, grant ADMIN, ADMIN, EDITOR, MODERATOR with `grant-role-cli.js`. As buyer open `/admin/listings`, `/admin/catalogue`, `/admin/products` and use each. | CI link; every admin action refused; grant commands' output without emails. | CI+ |

## Stage 3: catalogue, then photos and selling

A listing needs a published variant, so the catalogue comes first.

| Task and "Done when" | Do | Expect and record | Result kind |
|---|---|---|---|
| **EV-022** "Editors create drafts, admin approves publish." | Editor at `/admin/catalogue`: New draft with a fictional `STAGING TEST` brand, model and two variants, one with a blank specification; Submit for review. Editor tries to approve. Admin A rejects, editor fixes, admin A approves. Add a second model the same way. | Editor cannot approve; appears on `/evs` only after approval; blank value shows "Not stated"; no "Demo data" label. | Proves |
| **EV-020** "Presigned uploads, type/size checks and access controls." | Seller at `/sell`: upload a photo; then the oversize file and the renamed non-image. Open the bucket object URL without a signature. | Good photo previews; both bad files refused; direct object URL denied; no CSP or CORS errors in the console. | Proves |
| **EV-028** "Draft, autosave, image upload, preview, submit flow." | Seller completes all nine steps, reloading halfway. Two photos. Submit. Create a second listing and leave it as a draft. | Values survive reload; preview correct; status is in review. Note: the page still says "Local demo wizard" (see risks). | Proves |
| **EV-027** "State transitions and ownership constraints enforced." | As buyer, open the seller's `/sell?draft=<id>`. Seller tries to edit while in review. CI (`listing-*` tests) for database constraints. | Refused both ways; CI link. | CI+ |
| **EV-032** "Approve/reject reason and immutable moderation audit." | Moderator at `/admin/listings`: check photos load; Reject with a reason. Seller fixes and resubmits; Approve and publish. Then check `audit_events` and `listing_reviews` with a read-only query, and try `UPDATE audit_events SET outcome = outcome;`. | Seller sees the reason; both decisions recorded; update refused by the database. | Proves |

## Stage 4: marketplace

| Task and "Done when" | Do | Expect and record | Result kind |
|---|---|---|---|
| **EV-029** "URL filters/cursor pagination/secure published reads." | `GET <api>/api/v1/listings` with `city`, `brandSlug`, `maxPriceInr`, each `sort`; `limit=1` then follow `nextCursor` (approve a second listing first). Request the draft's slug. | Filters apply; next page differs; draft is 404; no seller email, phone or storage key in any body. | Proves |
| **EV-030** (continued) | `/used-evs`: desktop sidebar, mobile bottom sheet, each sort, a filter with no results, reload a filtered URL. | Screenshots at 375px and 1280px. | Proves |
| **EV-031** "Gallery, sourced specs, price, seller and contact CTA." | Open the listing signed out, both widths; arrow through the gallery. | All five present; specs show source and date. | Proves |
| **EV-036** "Claims and seller type accurately displayed." | Open the seller profile from the listing; open a dealer profile after stage 5. | Individual and dealer labelled correctly; no verified claim without a record. | Part (badge wording) |
| **EV-034** "Consent and seller notification; flood tests pass." | Buyer enquires without ticking consent, then with it. Seller checks inbox mail. Replay the enquiry request (devtools "copy as fetch") 11 times within 10 minutes. CI (`enquiries`, `rate-limit`, `email-notices`). | Blocked without consent; one email arrives; a replay gets 429 with `Retry-After`; CI link. | CI+ (per-address part open) |
| **EV-035** "Only owner/dealer scoped leads visible." | Buyer saves the listing and checks `/saved`. Seller marks the lead in progress. Dealer staff opens `/seller/enquiries`. | Only the owner sees the lead. Dealer half in stage 5. | Proves |
| **EV-033** "No badge without approved verification record." | Admin A at `/admin/verifications` registers a fictional partner with a test key (below); admin B activates it. Admin A submits a signed report; check the public page; admin B approves; check; revoke; check. | Badge only while approved; submitter cannot approve. | Proves the rule |
| **EV-038** "Signed report provenance and expiration verified." | With the same partner: submit a report with one byte changed; submit one expiring within minutes, approve, wait. | Tampered report refused; badge disappears at expiry. Mechanics only. | Part (no partner) |
| **EV-037** "State changes authorized and tracked." | Seller edits, archives one listing and marks another sold. Buyer replays the seller's status request. | Sold and archived leave search; replay refused; history rows exist. | Proves |

Test partner key and signature, run on your laptop. Delete the key afterwards.

```sh
node -e 'const c=require("crypto"),k=c.generateKeyPairSync("ed25519");require("fs").writeFileSync("partner-test.pem",k.privateKey.export({type:"pkcs8",format:"pem"}),{mode:0o600});console.log(k.publicKey.export({type:"spki",format:"der"}).toString("base64"))'
node -e 'const c=require("crypto"),fs=require("fs");console.log(c.sign(null,fs.readFileSync("payload.json"),fs.readFileSync("partner-test.pem")).toString("base64"))'
```

`payload.json` must be byte for byte what you paste into "Signed report".

## Stage 5: dealer, accessories, editorial, home, account

| Task and "Done when" | Do | Expect and record | Result kind |
|---|---|---|---|
| **EV-066** "Cross-dealer access denied in automated tests." | CI (`dealers`). Dealer owner applies at `/dealer`; admin A records a check and approves at `/admin/dealers`; owner invites staff. Buyer opens `/dealer`. | CI link; staff sees this dealership only; buyer sees none. | CI+ |
| **EV-067** "Scoped CRUD and statuses working." | Owner lists a vehicle with "Sell as" the dealership; moderator approves; buyer enquires; staff works the Inventory, Leads and Team tabs, marks sold. Apply for a second dealership from the dealer staff or another account and try the first one's inventory URL. | Statuses change; second dealer gets nothing of the first. | Proves |
| **EV-039** "Nonnegative stock, compatibility status represented." | At `/admin/products` create a category and three products; save stock `-1`. CI (`product-schema`). | Negative refused; CI link. | Proves |
| **EV-040** "Price, stock, media and compatibility editable." | Change price and stock, attach and remove a photo, set the three products to confirmed, unconfirmed and incompatible for a variant; mark Active. | Each change shows publicly after reload. | Proves |
| **EV-041** "Vehicle filters and no false compatibility claims." | `/accessories`: filter by the variant and by category, both widths. | Only true statuses claimed; nothing claimed for an unchecked variant. | Proves |
| **EV-042** "CONFIRMED/UNCONFIRMED/INCOMPATIBLE distinctly labeled." | Open each product and pick the variant; also view in greyscale. | Three different text labels, not colour alone. | Proves |
| **EV-043** "Server validates stock and recalculates totals." | Confirm `/cart` is 404 (smoke does this). CI (`cart`). | CI link. The cart stays off: pilot decision. | Cannot (CI only) |
| **EV-055** "Roles, preview, revision and citation fields work." | Editor at `/admin/articles`: draft with citations, preview, submit. Admin A approves. Correct the published article; admin B approves the correction. | Editor cannot self-publish; revisions listed; citations shown. | Proves |
| **EV-056** (continued) | Open the article at both widths; view source. | Title, description, canonical, `Article` JSON-LD; `noindex` remains. | Proves |
| **EV-062** "Matches approved reference, no fake metrics." | `/` at 375px and 1280px next to `assets/approved_ui_reference.png`; run all three searches. | Owner signs or rejects the no-photo hero; no counts, badges or prices that are not from records. | Part (owner, photo) |
| **EV-063** "Hierarchy preserved; modules navigate correctly." | Click every preview and call to action on `/`. | Each reaches the named record or section. | Proves |
| **EV-064** "Favourites, enquiries, orders and settings work." | Buyer at `/account`: favourites, enquiries, links. | Own rows only. Orders and profile settings do not exist. | Part |
| **EV-065** "Revocation and export path documented/tested." | Buyer withdraws consent (seller inbox closes), downloads data, requests deletion, cancels, requests again; admin A works it at `/admin/deletion-requests`. | Export holds only the buyer's data; nothing erased, and the page says so. | Proves the path |

## Stage 6: quality pass over the filled site

| Task and "Done when" | Do | Expect and record | Result kind |
|---|---|---|---|
| **EV-068** "Keyboard, contrast, errors and screen reader QA signed." | Without a mouse: sign-in, sell, enquiry, moderation. Submit each form empty. With VoiceOver (Safari on macOS and iOS) repeat sign-in, search, enquiry, sell. Run axe in the browser on the pages visited. | Visible focus at every stop, errors announced; signed note listing defects. | Proves if signed |
| **EV-069** "Canonical/meta/sitemap and CWV results documented." | Smoke covers canonical and sitemap origin. Lighthouse mobile on `/`, `/evs`, `/used-evs`, one listing, one model, one article. Watch layout shift on model and listing detail (known above 0.1). | Scores and LCP/CLS table. SEO score drops for `noindex`; expected. Lab only. | Part (field CWV) |
| **EV-073** "Complete flows pass using safe non-production fixtures." | Stages 2 to 5 are the buyer, seller, dealer and admin UAT. CI `journeys` covers the cart step. | All rows above passing, with defects listed. Needs EV-067 passed. | Proves |

## Stage 7: separate sitting, breaks staging on purpose

**EV-072** "Email and storage outages fail gracefully." (Proves.) Change one
thing, redeploy, observe, restore, and run the smoke script again at the end.

| Break | Expect |
|---|---|
| `AUTH_SMTP_PORT` wrong | "The code couldn't be delivered. Try again." Three failures lock that address for 15 minutes. |
| `NOTICE_SMTP_PORT` wrong on the worker | Enquiry still saved; mail arrives after the fix. |
| `MEDIA_SECRET_ACCESS_KEY` wrong | Upload offers "Try upload again"; photos show "This photo is unavailable." |
| Stop Redis | Writes still work; `/api/v1/health/ready` is 503. |
| Stop the API | Public pages show their unavailable states; signed-in areas say to retry. |

Do the EV-075 backup drill in the same sitting
([runbook](71_EV-075_backup_restore_runbook.md); EV-075 is `[ ]`).

## What staging cannot prove

| Task | Missing | Why | Needs |
|---|---|---|---|
| EV-043 | The whole criterion on a host | `CART_ENABLED` stays off (pilot sells nothing) | Owner: accept CI, or keep `[~]` until checkout |
| EV-064 | Orders, profile settings | Orders deferred (EV-044–047); settings not built | Owner scope cut or build |
| EV-038 | A real inspection partner and its QA sign-off | A test key proves only the mechanics | Partner (ADR-010) |
| EV-033 | Real verification records, agreed validity period | 366 days is a placeholder | Partner |
| EV-036 | Approved badge and dealer wording, staffed verification | No approved text or process | Legal, owner |
| EV-065 | Retention periods and erasure | Nothing is deleted | Legal |
| EV-062 | A licensed vehicle photo; design acceptance | No licensed image | Content, owner |
| EV-069 | Field Core Web Vitals, INP | No real traffic | Public launch |
| EV-074 | Production environment and custom domains | This is staging only | Owner |
| EV-034 | Per-address flood limits | `API_TRUSTED_PROXY_HOPS` is unset because the API has its own public domain | Private API networking, then runbook 7.2 |
| EV-022 | Real sourced specifications (not in its criterion, needed for launch) | Staging uses fictional data | Content |

## Smoke script: local results (2026-12-23)

Production builds on 127.0.0.1:3330 and 4330, database `evone_media` (PostGIS
migration marked applied, not run).

| Run | Result |
|---|---|
| Nothing listening on the web port | One `FAIL` naming the cause, exit 1 |
| Flags off | 120 passed, 0 failed, exit 0 |
| API in development mode, web pointed at a dead API | 99 passed, 21 failed, exit 1 |
| All flags on including cart, `--enabled=AUTH,...` | 127 passed, 5 failed: the three cart checks (correct, cart must stay off), and `/auth/email/session` 503 twice over, because a production web app refuses the plain-http local API |
| Those servers, without `--enabled` | 84 passed, 36 failed: every workspace API route, gateway and page, cart included, exit 1 |
| Hosted-only branch forced on for loopback (before the gateway path fix) | Fails on http, no redirect, CSP upgrade and loopback, as intended |

**`--enabled` mode has never exited 0 anywhere.** It has never run against a real https host, so the hosted-only checks have not
been seen to pass, and the Vercel bypass header is untested. The script checks status
codes and markers, not page content: it does not replace stages 2 to 6. Its
demo-record check says nothing on an empty database.

## Risks found while preparing this

- `/sell` still says "Local demo wizard. ... No vehicle purchase or public
  listing is enabled" on a hosted service, where approved listings are public
  (`apps/web/app/sell/page.tsx`). Fix before production.
- The web app returns 200 with an unavailable message when it cannot reach the
  API, so uptime monitoring must not rely on page status.

## Text for the integrator

`TASKS.md`, under EV-074: "2026-12-23: read-only staging smoke script
(`scripts/staging-smoke.mjs`) and
[acceptance checklist](04_Delivery/77_EV-074_staging_acceptance_checklist.md)
ready; nothing deployed."

Runbook, after section 5 and again after section 7: "Run
`node scripts/staging-smoke.mjs <web> <api>` (after section 7 add
`--enabled=AUTH,<flags set>`)."

`06_Reference/02_decision_register.md`, for the owner to accept or reject:
"Staging may run with the EV-033, 036, 055, 056 and 064–067 flags on, holding
only fictional data and test addresses, with its database never reused."
