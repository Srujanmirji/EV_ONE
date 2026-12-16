# EV-020 — Private seller media with EVONE sessions

The local seller photo wizard now uses EVONE's session cookie to request an upload URL, validate the uploaded image, attach the sanitized asset and request its private preview. The existing media service still checks the current account and its active role, requires asset ownership, validates and re-encodes images to WebP, and records audit decisions. Session mode takes precedence over the legacy bearer path and requires loopback fixture storage.

## Verification

| Command or check | Result |
| --- | --- |
| `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test:unit && pnpm build` | Passed |
| `pnpm test:integration` | 270 tests passed, including session-authenticated media upload, sanitization, owner-only completion/preview, attachment, public draft denial and sign-out |
| `pnpm test:e2e` | 17 API and 260 browser tests passed, with four existing skips |
| `git diff --check` | Passed |

Disposable PostgreSQL 18 ran the non-spatial migrations. The browser check used real Next.js and NestJS development servers and the loopback S3-shaped fixture with Clerk disabled. At 375px and 1280px it verified keyboard controls, CORS upload of a synthetic PNG, decoded preview, draft persistence and axe WCAG 2.2 AA. No new preview URL could be obtained after sign-out.

- [375px seller photo step](evidence/EV-020/private-photo-375.png)
- [1280px seller photo step](evidence/EV-020/private-photo-1280.png)

The fixture does not validate Cloudflare R2 signatures or bucket ACLs. Previously issued preview URLs can remain usable for their 60-second lifetime. Production enablement and live R2 acceptance remain open. EV-020 stays in progress.
