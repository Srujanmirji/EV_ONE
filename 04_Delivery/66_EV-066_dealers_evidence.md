# EV-066 / EV-067 (and EV-036 gaps) — Dealer membership, console and review (local)

Status: in progress. Built and tested locally with fictional data. Web pages are off unless
`DEALERS_ENABLED=true` with local email sign-in; the API refuses local sign-in in production.

## What changed
- Migration `20261224140000_dealer_membership`: `dealer_members.role` (OWNER/STAFF), dealer
  application fields, `dealer_invites` (hashed single-use codes), append-only `dealer_reviews`,
  and `evone_listing_guard` replaced so another active member of an approved dealer may move a
  live dealer listing to ARCHIVED or SOLD. `down.sql` restores the previous function body.
- API: `/dealer/me`, `/dealer/applications`, `/dealer/invites/accept`,
  `/dealer/{dealerId}/{inventory,enquiries,team,invites,members}`, `/admin/dealers`,
  `/admin/dealers/{dealerId}/decision`. `POST /listings` accepts an optional `dealerId`.
- Access rule: active `dealer_members` row on an `APPROVED` dealer. `DEALER_OWNER` /
  `DEALER_STAFF` role grants (read by `/auth/access`) exist only for active members of an
  approved dealer.
- A former or suspended member can no longer read or edit the dealer's listings, or act on its
  enquiries from the personal inbox.
- Admin review is ADMIN only, never of a dealership the admin belongs to. Approval requires what
  was checked, the date and the expiry. No claim is returned once the check expires.
- Web: `/dealer`, `/admin/dealers`, and a "Sell as" choice before starting a draft.

## Results
| Command | Result |
|---|---|
| `pnpm format:check` (excluding `.claude/`) | pass |
| `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm contract:generate` | pass |
| `pnpm test:unit` | pass (api 142, web 125, contracts 33, ui 13, sdk 2) |
| `pnpm test:integration` | pass (db 52, api 636) with the DB session time zone set to UTC, clean database |
| `pnpm db:migrate:verify` | **fail**: PostGIS cannot load on this machine |

`apps/api/test/dealers.integration.test.ts` covers every dealer endpoint: no session, another
dealer's owner, stranger, removed member, staff on owner actions, own dealer id with a foreign
child id, pending and suspended dealers.

## Environment problems found (not caused by this change)
- Homebrew `postgis-3.dylib` does not match the running PostgreSQL 18.6 (`Symbol not found:
  _DatumGetHeapTupleHeader`), so `20261103150159_enable_postgis` fails. It was marked applied in
  `evone_dealers` only. No migration or code uses spatial types yet. As a stand-in for
  `db:migrate:verify`, apply / `down.sql` / re-apply of the new migration was compared through the
  system catalog on the shadow database: no differences.
- With the database time zone at `Asia/Kolkata`, `listing-badges` "drops the badge the moment it
  expires" fails. It passes with UTC. A second `listing-badges` case fails on a re-used database
  (constant report payload).

## Not done
- Colleagues cannot edit another member's listing content or photos; only archive or mark sold.
- Dealer leads offer "in progress" and "close" only. Spam and block stay in the creator's inbox.
- A removed member's listings stay hidden from buyers; there is no reassignment.
- No email delivery of invites, no self-service "leave dealership", no reapplication limit after
  rejection beyond one pending application per account.
- No browser check (375 px, 1280 px, keyboard) and no Playwright run: fixed ports are shared
  with other agents.

## Merge notes
- The migration replaces `evone_listing_guard` as a whole. Another branch replacing the same
  function would overwrite this change without a git conflict.
- `DEALERS_ENABLED` gates the web only, like the cart. App-created dealers keep `is_demo = true`,
  which hides their public profile and listings in production.

## Required before production
- A staffed verification process, approved "Verified dealer" wording, and legal review that the
  enquiry consent covers all staff of the dealer.

## Text for shared documents
- `TASKS.md`: EV-066 and EV-067 to `[~]` (local implementation; live acceptance pending).
- `06_Reference/02_decision_register.md`: "Dealer membership is the authority for dealer access.
  Invites are single-use codes (7 days), no invitee email stored. Any active member may archive or
  mark sold a live dealer listing; content edits stay with its creator."
- `API_CONTRACT.md`: replace `/dealer/me/inventory` and `/dealer/me/enquiries` with
  `/dealer/{dealerId}/inventory` and `/dealer/{dealerId}/enquiries`; add the routes above.
- `DATABASE.md`: add `dealer_members.role`, `dealer_invites`, `dealer_reviews`, the four new
  `dealer_orgs` columns, and the widened listing guard.
