# EV-016 follow-up: sign-in naming and role-change audit

No real users exist yet, so the temporary names were replaced now. Sign-in behaviour is unchanged.

## Renames

| Was | Now |
| --- | --- |
| Issuer `urn:evone:local-email-spike` | `urn:evone:email` |
| Cookie `__Secure-evone-email-spike.session_token` | `__Secure-evone.session_token` |
| Tables `auth_spike_{users,sessions,accounts,verifications}` | `auth_{users,sessions,accounts,verifications}` |
| Internal Better Auth path `/api/evone-auth-spike` | `/api/evone-auth` |
| Web relay `/auth-spike/email/{operation}` | `/auth/email/{operation}` |
| `apps/web/{components,lib}/auth-spike` | `apps/web/{components,lib}/auth` |
| `identity/local-email-spike.ts`, `createLocalEmailSpike` | `identity/email-auth.ts`, `createEmailAuth` |

The `/auth-spike` redirect page and its browser spec were removed; `/login` is the sign-in page.

Not renamed (they do not say "spike"): `LOCAL_EMAIL_*` variables, `/api/v1/dev/email-auth`, `LocalEmail*` classes and files.

Migration `20261225100000_auth_names` renames tables, constraints and indexes and updates `users.auth_issuer`. Rows are kept. `down.sql` reverses it, and refuses once role audit rows exist.

Effect on deploy: existing browser sessions are signed out once because the cookie name changed. The API and web app must be deployed together with the migration.

## Role audit and revoke

- `role:grant` now writes a `ROLE_GRANT` row to `audit_events` in the same transaction as the grant.
- New `role:revoke <email> <EDITOR|MODERATOR|ADMIN>` sets the grant inactive and writes `ROLE_REVOKE`. It works on suspended accounts and fails if the role is not held.
- Audit row: `actor_user_id` null (operator CLI), `scope` ACCOUNT, `scope_id` the target user, `resource_id` the role assignment (which names the role).
- The CLI does not record which person ran it.

## Text for shared documents (not edited here)

DATABASE.md: "Sign-in identities live in `auth_users`, `auth_sessions`, `auth_accounts` and `auth_verifications`; `users.auth_issuer` is `urn:evone:email`. `audit_events.action` includes `ROLE_GRANT` and `ROLE_REVOKE`."

API_CONTRACT.md: "The session cookie is `__Secure-evone.session_token`. There is no role-management endpoint; the operator runs `role:grant` and `role:revoke`, and both are audited."

Decision register: "Sign-in issuer, cookie and table names were made permanent before the first real user. Changing the issuer later needs a data migration."

## Verification

Run locally on 2026-12-23 with PostgreSQL (`evone_identity`) and Redis index 2:

- `pnpm format:check lint typecheck build contract:generate`: passed.
- `pnpm test:unit`: first run had two web timeouts (5 s limit, machine shared with other agents) in `account.test.tsx` and `article-editor/workspace.test.tsx`. A rerun of the web suite passed 158/158. API 153, contracts 38, UI 13, SDK 2 passed.
- `pnpm test:integration`: database 52/52, API 843/843, including the new grant/revoke audit test.
- Data preservation: inserted a user, session and account row under the old names, deployed, rolled back and redeployed. Rows stayed and the issuer switched both ways.
- `migrate:verify`: rollback and catalog-equality checks passed. The two schema drift checks failed only on the missing `postgis` extension, which was stubbed locally (PostGIS cannot load on this machine). CI is the check for those.

Not done: Playwright was not run (not the browser agent); `apps/web/tests/local-email.spec.ts` uses the new paths. Hosted acceptance stays open, so EV-016 stays in progress.
