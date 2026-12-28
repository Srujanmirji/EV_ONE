# EVONE — PostgreSQL Data Architecture and Schema Contract

## Conventions
- All entities: `id UUID PRIMARY KEY`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`; soft delete only where explicitly needed (`deleted_at`).
- Money: `BIGINT` in **INR paise** (`price_paise`, `amount_paise`), never JS float money. All external pricing snapshot into order rows.
- Distance: `INTEGER odometer_km`; battery: decimal kWh; energy consumption: decimal kWh per km with explicitly recorded source; range: integer km + `range_standard` enum.
- Coordinates: PostGIS point in SRID 4326, with GiST index **only for permitted cached provider data**. Prisma version and PostGIS extension must be tested and pinned.
- Common status enums are server validated. Use distinct source/provenance fields for uncertain specs. Use partial unique indexes where appropriate and schema migrations not destructive in production.
- Personally identifying details are never included in public listing DTOs unless explicitly released; public ids are non-enumerable UUIDs/slugs.

## Core tables (ERD overview)
```mermaid
erDiagram
  USER ||--o{ PROFILE : owns
  USER ||--o{ LISTING : posts
  DEALER ||--o{ DEALER_MEMBER : employs
  DEALER ||--o{ LISTING : owns
  BRAND ||--o{ EV_MODEL : has
  EV_MODEL ||--o{ EV_VARIANT : has
  EV_VARIANT ||--o{ LISTING : described_by
  LISTING ||--o{ LISTING_MEDIA : contains
  LISTING ||--o{ ENQUIRY : receives
  USER ||--o{ ENQUIRY : submits
  LISTING ||--o{ LISTING_VERIFICATION : documents
  PRODUCT ||--o{ PRODUCT_COMPATIBILITY : has
  EV_VARIANT ||--o{ PRODUCT_COMPATIBILITY : matches
  USER ||--o{ CART : owns
  CART ||--o{ CART_ITEM : contains
  ORDER ||--o{ ORDER_ITEM : contains
  ORDER ||--o{ PAYMENT : paid_by
  CHARGE_STATION ||--o{ CONNECTOR_GROUP : offers
  USER ||--o{ FINANCE_LEAD : submits
  CONSENT_RECORD ||--o{ FINANCE_LEAD : authorizes
  ARTICLE ||--o{ ARTICLE_REVISION : revised_as
```

## Tables by bounded context
| Table | Essential fields | Index/constraint and notes |
|---|---|---|
| `users` | `auth_provider_id UNIQUE`, `email`, `phone_e164`, `status` | no password hash if managed auth |
| `profiles` | `user_id UNIQUE`, `display_name`, `city`, `notification_prefs` | user-private |

| `role_assignments` | `user_id`, `role`, `scope_type`, `scope_id`, `granted_by` | tenant-scoped roles |
| `consent_records` | `user_id nullable`, `purpose`, `partner_id nullable`, `privacy_version`, `consent_text_hash`, `ip_hash`, `granted_at`, `withdrawn_at` | immutable grant event + withdrawal event |
| `dealer_orgs` | `legal_name`, `display_name`, `city`, `approval_status` | no automatic badge |
| `dealer_members` | `dealer_id`, `user_id`, `role`, `status` | unique dealer/user |
| `verification_records` | `subject_type`, `subject_id`, `verification_type`, `verifier_id`, `evidence_key`, `expires_at`, `status` | private docs and approval history |
| `brands` | `name`, `slug`, `logo_key`, `status` | unique slug |
| `ev_models` | `brand_id`, `name`, `slug`, `vehicle_type`, `availability_status`, `release_date nullable` | composite brand/slug |
| `ev_variants` | `model_id`, `name`, `slug`, `battery_kwh`, `claimed_range_km`, `range_standard`, `motor_kw`, `charging_ac_kw`, `charging_dc_kw`, `warranty_text`, `data_status` | unique model/slug |
| `spec_sources` | `variant_id`, `field_name`, `value_text`, `source_url`, `effective_at`, `reviewed_at`, `reviewer_id` | cite per disputed claim |
| `vehicle_prices` | `variant_id`, `region_code`, `type`, `amount_paise`, `source_url`, `checked_at`, `valid_to` | price as-of locality/date |
| `listings` | `seller_user_id`, `dealer_id nullable`, `variant_id`, `slug`, `year`, `odometer_km`, `city`, `asking_price_paise`, `ownership_count`, `condition_notes`, `status`, `published_at` | indexes: status, location, variant, price |
| `listing_media` | `listing_id`, `object_key`, `position`, `alt`, `scan_status` | unique listing/position |
| `listing_history` | `listing_id`, `actor_id`, `before_json`, `after_json`, `action`, `reason` | audit; redact PII |
| `listing_verifications` | `listing_id`, `type`, `record_id`, `status`, `inspected_at`, `expires_at` | badge only approved/valid |
| `battery_inspections` | `listing_id`, `provider_id`, `soh_percent nullable`, `method`, `tested_at`, `report_object_key`, `confidence` | inspection vendor only; never approximate SOH |
| `enquiries` | `listing_id`, `buyer_user_id`, `seller_user_id`, `message`, `status`, `contact_share_consent_id`, `sent_at` | prevent duplicate spam |
| `favourites` | `user_id`, `listing_id`, `created_at` | unique pair |
| `products` | `sku UNIQUE`, `name`, `slug`, `category_id`, `description`, `price_paise`, `tax_class`, `active` | first-party merchant |
| `product_categories` | `name`, `slug`, `parent_id nullable` | indexed hierarchy |
| `product_media` | `product_id`, `object_key`, `position` | image optimization |
| `product_compatibility` | `product_id`, `variant_id`, `compatibility_status`, `notes`, `validated_at` | explicit verified mapping |
| `inventory` | `product_id UNIQUE`, `on_hand`, `reserved`, `version` | `on_hand >= reserved >=0` |
| `carts` | `user_id nullable`, `session_id nullable`, `status` | expires unused carts |
| `cart_items` | `cart_id`, `product_id`, `quantity` | server recomputes pricing |
| `orders` | `order_no UNIQUE`, `user_id`, `subtotal_paise`, `shipping_paise`, `tax_paise`, `total_paise`, `currency`, `status`, `address_snapshot_json` | immutable money snapshot |
| `order_items` | `order_id`, `sku`, `name_snapshot`, `quantity`, `unit_price_paise`, `tax_paise` | no pricing from client |
| `payments` | `order_id`, `provider`, `provider_order_id`, `provider_payment_id`, `amount_paise`, `status` | unique provider ids |
| `payment_webhook_events` | `event_id UNIQUE`, `payload_hash`, `processed_at`, `outcome` | idempotent handler |
| `shipments` | `order_id`, `carrier`, `tracking_number`, `status`, `shipped_at` | carrier optional |
| `refunds` | `order_id`, `payment_id`, `provider_refund_id`, `amount_paise`, `status` | approval process |
| `charge_stations` | `provider`, `provider_station_id`, `name`, `geom`, `address`, `metadata_source`, `metadata_checked_at` | retention only per license; source composite unique |
| `connector_groups` | `station_id`, `connector_type`, `charge_type`, `max_kw`, `count`, `available_count nullable`, `status_observed_at nullable` | explicit unknown if absent/stale |
| `charger_reports` | `station_ref`, `user_id nullable`, `issue_type`, `details`, `review_status` | do not auto-update source facts |
| `articles` | `slug UNIQUE`, `title`, `summary`, `body`, `category`, `author_id`, `status`, `published_at`, `canonical_url`, `feature_image_key` | publish workflow |
| `article_revisions` | `article_id`, `editor_id`, `body_snapshot`, `reason` | changelog |
| `partners` | `name`, `partner_type`, `status`, `legal_approval_at`, `api_config_ref` | active only if approved |
| `finance_leads` | `user_id nullable`, `kind LOAN/INSURANCE`, `status`, `vehicle_ref nullable`, `contact_name`, `email/phone`, `consent_record_id`, `partner_id nullable`, `sent_at` | sensitive restricted access, expiry |
| `lead_delivery_attempts` | `lead_id`, `partner_id`, `attempt_no`, `status`, `error_code`, `sent_at` | no plaintext PII in log |
| `notification_outbox` | `event_key UNIQUE`, `topic`, `payload_json`, `state`, `attempts` | event idempotency |
| `notifications` | `user_id`, `channel`, `template`, `status`, `delivered_at` | retries and preferences |
| `audit_events` | `actor_id`, `action`, `resource_type`, `resource_id`, `ip_hash`, `event_time`, `metadata_redacted` | append-only, restricted |
| `feature_flags` | `key UNIQUE`, `enabled`, `audience_json`, `updated_by` | kill switches |
| `support_tickets` | `requester_id`, `category`, `status`, `assigned_to`, `resolution` | support queues |

## Relationship rules
- `listings.variant_id` required after catalogue mapping; allow `OTHER` manual variant only with moderation and normalized brand/model fields during draft; no direct arbitrary brand string published without review.
- `dealer_id` optional; if present the creator must have active dealer membership and `MANAGE_INVENTORY` permission.
- `battery_inspections` only independently-issued records; no generic “good battery” badge based on seller self-report.
- `product_compatibility.compatibility_status` is `CONFIRMED|UNCONFIRMED|INCOMPATIBLE`; never infer confirmed from simple model name match.
- `finance_leads` cannot be delivered unless `consent_records` valid for kind/purpose/partner.
- `connector_groups.available_count` nullable; `0` means positively measured no free connectors, `NULL` means unknown.

## Suggested enums
`ListingStatus = DRAFT | PENDING_REVIEW | PUBLISHED | REJECTED | ARCHIVED | SOLD`
`DealerStatus = PENDING | APPROVED | REJECTED | SUSPENDED`
`OrderStatus = PENDING_PAYMENT | PAID | PROCESSING | SHIPPED | DELIVERED | CANCELLED | REFUNDED | PAYMENT_FAILED`
`LeadStatus = RECEIVED | CONSENT_VALIDATED | QUEUED | SENT | ACKNOWLEDGED | REJECTED | WITHDRAWN`
`ArticleStatus = DRAFT | REVIEW | PUBLISHED | ARCHIVED`
`AvailabilityState = AVAILABLE | UNAVAILABLE | UNKNOWN` (computed, not truthy boolean)

## Performance indexes and queries
- `listings(status,published_at DESC)`, `(status,asking_price_paise)`, `(variant_id,status)`, `(city,status)` plus GIN for full text/trigram.
- `enquiries(seller_user_id,status,created_at DESC)`.
- `orders(user_id,created_at DESC)`.
- `finance_leads(kind,status,created_at DESC)`.
- Charger GiST spatial index only if provider terms allow persistence; otherwise provider-native nearby API.
- Enforce DB constraints: price>0, year plausible, km>=0, nonnegative stock, `available_count <= count`, `soh_percent BETWEEN 0 AND 100` if present.

## Data governance and migrations
- Source URL + checked date on specs/prices; do not scrape copyrighted descriptions wholesale.
- Restrict private IDs and signed document access; short-lived object access and review-only permissions.
- Data retention policy approved by counsel; deletion/request workflows and backups policy.
- Migration flow: schema review → migration SQL → staging test → backup → prod deploy → post-migration verification; prefer expand/contract.
- Generate seed demo content with `demo=true` and conspicuous labels; never push staged fake verification into production.

## Catalogue implementation (EV-021)

Implemented in `packages/db` (migration `20261103152727_catalogue`).

- **Tables:** `brands`, `ev_models`, `ev_variants`, `spec_sources`.
- **Enums:** `PublishStatus`, `VehicleType` (SCOOTER, MOTORCYCLE, CAR, THREE_WHEELER), `ModelAvailability`, `RangeStandard` (MIDC, IDC, WLTP, NEDC, EPA, OEM_UNSPECIFIED), `SpecField`, `SourceKind`.
- **Unknown values:** a NULL spec means unknown and is shown as such, never as zero.

**Database-enforced rules:**
- Units must be positive.
- `claimed_range_km` and `range_standard` are both set or both NULL.
- Slugs are lowercase words joined by hyphens, unique per parent.
- Sources must be `https`, and `reviewed_at` and `reviewer_id` are set together.
- **Publish guard** (deferred to commit, so sources and status can change in one transaction): a variant can be `PUBLISHED` only if its model and brand are published and every non-NULL spec has a reviewed source. Once published, its sources cannot be deleted or un-reviewed, unsourced specs cannot be added, the variant cannot be deleted (archive it instead), and its model and brand cannot be unpublished.

**Deviations from the table above, deliberate:**
- `ev_variants.data_status` is not stored. The view `ev_variant_unsourced_specs` computes which stated specs lack a reviewed source, so the rule and the status cannot disagree.
- `spec_sources.reviewer_id` has no foreign key yet. It will reference `users` once identity exists (EV-016/017).
- `vehicle_prices` is not part of EV-021. It is added with the first task that shows prices.

**Demo data:** `pnpm db:seed:demo` creates the fictional "DEMO Motors (fictional)" brand. Every row has `is_demo = true`, every name starts with `DEMO`, and every source is on `example.com`. It is idempotent and refuses `NODE_ENV=production`. Public read endpoints (EV-023) must exclude `is_demo` rows in production.

## Migration workflow and rollback strategy (EV-013)

Implemented in `packages/db` (Prisma 7.10.1, ADR-012). Commands run from the repository root.

**Writing a migration**
1. Edit `packages/db/prisma/schema.prisma`, then run `pnpm db:migrate:dev --name <change>` against the local Compose database (`pnpm db:up`).
2. Review the generated `migration.sql`. Never edit a migration that has been applied anywhere shared.
3. Write `down.sql` beside it by hand. Prisma's `migrate diff` does not generate reliable down scripts: for the baseline it produced an empty script instead of dropping PostGIS. CI fails if any migration lacks `down.sql`, or if a `down.sql` has its own `BEGIN`/`COMMIT` (the rollback script owns the transaction).
4. `pnpm db:migrate:verify` (CI runs it on an empty database) proves that:
   - deploy is repeatable and a second deploy is a no-op;
   - the database matches `schema.prisma`;
   - rolling back the latest migration leaves exactly the system-catalog state of the earlier migrations;
   - re-deploying after the rollback restores the full schema.

**Shape changes to be reversible (expand/contract).** Add nullable columns, tables and indexes first (expand). Deploy code that writes both shapes, backfill, and switch reads. Only then remove the old shape (contract) in a later release. Each step stays backward compatible with the application version before it, so rolling back the app never needs a schema rollback. Large indexes use `CREATE INDEX CONCURRENTLY` in their own migration, which cannot run inside a transaction.

**Rollback order of preference**
1. **Roll back the application, keep the schema.** Expand-phase migrations are safe to leave in place. This is the default response to a bad release.
2. **Forward fix.** Write a new migration that corrects the problem. Production history only moves forward.
3. **Failed migration** (Prisma marks it failed and blocks further deploys): inspect the partial state, apply the needed parts of `down.sql` manually, then `prisma migrate resolve --rolled-back <name>`. Fix the migration and redeploy.
4. **Revert a successful migration:** `pnpm db:migrate:rollback --confirm <latest_migration_name>`. It only reverts the latest applied migration and refuses any other name. It runs `down.sql` and removes the history row in one transaction, so either both happen or neither does. In production this needs a fresh backup and an owner-approved incident ticket, because `down.sql` can drop data the newer release wrote.
5. **Restore from backup / point-in-time recovery** for destructive contract migrations or data corruption. The production host must provide PITR before launch (ADR-015 retention policy, production gate).

**Deploy sequence:** backup or confirm PITR → `prisma migrate deploy` (never `migrate dev` or `reset` outside local) → `/api/v1/health/ready` → application deploy → smoke test. Prisma 7 refuses agent-run `migrate reset` without explicit user consent; keep that guard.

**Local database rule:** create databases from `template0` with only `postgis`. The stock `postgis/postgis` image pre-installs `postgis_topology`, `postgis_tiger_geocoder` and `fuzzystrmatch`, and `migrate dev` treats those as drift. `infra/docker/docker-compose.yml` replaces the image's init script to prevent this.

## Prisma/PostGIS note
Tested 2026-11-03 (ADR-012, `04_Delivery/11_ADR-012_prisma_postgis_spike.md`): Prisma 7.10.1 still has **no native PostGIS types**. Declare spatial columns as nullable `Unsupported("geography(Point, 4326)")?` with `@@index([geom], type: Gist)` and the `postgresqlExtensions` preview feature; read and write them with parameterised raw SQL. Migrations, drift checks and GiST index use were verified on PostgreSQL 17.5 / PostGIS 3.5.2. Deployment-host PostGIS support is still unverified. Reference: https://www.prisma.io/docs/orm/extensions/postgis


## EV-017 — Local authorization foundation (in progress)

The new migration adds `users`, `role_assignments` and `audit_events` without modifying or backfilling catalogue data. Implemented users are minimal identity mappings only (UUID, issuer, provider subject, status and timestamps), not the full profile/contact model above. The column default is SUSPENDED with no role; an account created by a first verified sign-in is ACTIVE with a GLOBAL USER grant (existing accounts are never changed). Identity uniqueness is **issuer + provider subject**, preventing accidental cross-instance identity conflation. Spec-source reviewer UUIDs remain uncoupled until the editor/provisioning work can reconcile existing demo reviewers; no new reviewer foreign key is silently imposed.

Global USER/EDITOR/MODERATOR/ADMIN grants require a null scope ID. DEALER_STAFF/DEALER_OWNER grants require a dealer UUID. SQL CHECK constraints reject mixed combinations. Two partial unique indexes prevent duplicate global and per-dealer grants, and a full user-ID index supports unscoped actor/grant queries and foreign-key checks. Prisma 7.10.1's `partialIndexes` preview models these indexes explicitly for migration drift checks; see [official index documentation](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/indexes).

The current policy is deliberately narrow: USER or ADMIN permits reading only one's own account scope; DEALER_STAFF/DEALER_OWNER permits reading only its exact dealer scope. There is no ADMIN wildcard or inferred role from a JWT. EDITOR/MODERATOR and business mutations require later action-specific policies. Dealer scope UUID grants do not implement dealer approval or membership lifecycle (EV-066).

Access checks load active, unexpired database grants and write one allow/deny audit record in a RepeatableRead transaction. The guard rejects after a denied decision commits; audit failure prevents an allow response. Unknown identities can be denied with a null audit actor; no provider subject, email, token or arbitrary JSON is copied into evidence. Events record fixed ACCESS_CHECK action, scope UUID, outcome, request UUID and time. User foreign keys restrict actor removal; UPDATE/DELETE/TRUNCATE triggers protect ordinary DML. This is not protection from database owners/superusers who control DDL. No grant lifecycle mutation API is added. An admin-only audit read API (`GET /admin/audit-events`, off unless `AUDIT_ADMIN_ENABLED`) was added later.

`down.sql` removes these new tables and their evidence for disposable development rollback only; production must preserve audit data and use a reviewed forward repair. Integration tests wrap attempted destructive audit mutations in an always-rolled-back transaction, even if the protection regresses. Synthetic audit rows and their actors intentionally remain in the disposable test database. Native PostgreSQL/PostGIS migration, rollback and drift checks passed for EV-017 in [PR #14 CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41839062086). Supplemental PGlite SQL and API checks are recorded in `04_Delivery/28_EV-017_local_rbac_evidence.md`, including the socket-adapter limitation found while attempting the full database suite.

## Implemented private media foundation (EV-020, in progress)

`media_assets` references its owner with a restrictive user FK and stores declared MIME/size, upload expiry, PENDING/READY/REJECTED status and a private output key. SQL restricts input to JPEG/PNG/WebP and 1–5 MiB; READY requires an output key and other states prohibit one. No listing/public attachment or gallery data is backfilled.

Media actions are MEDIA_UPLOAD, MEDIA_COMPLETE and MEDIA_READ. Audit rows retain ACCOUNT scope plus nullable `resource_id` (media UUID, deliberately no FK so missing-resource denials remain recordable). Asset creation/transition and allow/deny evidence commit together. Complete locks the asset; each attempt uses a unique output key and only the winning committed key can be signed for reads. Failed transactions may leave private orphan objects, never a publicly accessible URL.

The new development down migration refuses rollback once media audit evidence exists; use a reviewed forward repair after use. Empty-schema down/reapply, constraints and retained audit targets have supplemental local PGlite coverage. Native PostgreSQL drift/rollback and concurrent integration passed in [PR #16 CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41846145951).

## Implemented catalogue drafts (EV-022, local only, in progress)

`catalogue_drafts` stores a strict API-validated JSON document separately from public brand/model/variant rows. It retains the owner, revision, DRAFT/IN_REVIEW/REJECTED/PUBLISHED state, reviewer/reason/time and resulting model FK. Owner/reviewer/model references use restrictive FKs with supporting indexes. SQL checks require positive versions, object documents, paired review metadata, a different reviewer, a meaningful rejection reason and a model only for PUBLISHED snapshots. Ordinary UPDATE/DELETE of published snapshots and table TRUNCATE are refused; database owners remain a DDL trust boundary.

The service locks before checking the expected revision. Editors can save only their own DRAFT/REJECTED entries and submit saved DRAFT entries with citation coverage; an ADMIN can review only another owner’s IN_REVIEW revision. Rejection returns it for owner edits. Approval creates/reuses a compatible published brand and creates a new model/variants/reviewed citations in one transaction with the immutable decision audit. Created catalogue rows are real in production and demo rows elsewhere. A new entry never edits an existing published model (see corrections and archiving below), and availability/release date remain unknown until model-level provenance exists. Existing EV-021 deferred SQL guards still apply.

CATALOGUE_READ/WRITE/SUBMIT/REVIEW audit actions retain request/resource UUIDs without storing tokens or arbitrary request JSON. Slug uniqueness races retry once to record the observed conflict; persistent DB conflicts fail closed. The development down migration refuses once catalogue audit/published evidence exists. Local native PostgreSQL 18.6 verifies non-spatial Prisma drift, catalog-equal down/reapply and evidence retention. Hosted PostgreSQL 17/PostGIS verification passed in [PR #18 CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41964485433).

### Corrections and archiving of published vehicles (EV-022)

Migration `20261229090000_catalogue_changes` adds `kind` (NEW, CORRECTION, ARCHIVE_VARIANT), `variant_id` (restrictive FK), `base_document` and `change_note` to `catalogue_drafts`. A published row stays immutable, so every correction or archive is a new row that names its model from the start. CHECK constraints tie `base_document` to corrections, `variant_id` to archive requests and a note of at least 10 characters to both. A trigger refuses any change to the owner, kind, target, base or note, to a change row's model, and to an archive row's document.

Approving a correction updates the model name and vehicle type and each variant's name and specifications in place, so variant ids, listing references and compare links keep working, and listings and comparisons show the corrected values. It deletes each variant's `spec_sources` and recreates them from the approved document, with the approving admin and time; earlier citation rows are not kept. Slugs, brand, availability, release date, status and demo flag are never written. Approving an archive sets only the variant's `status` to ARCHIVED and keeps its sources. Approval locks the model's variants, then the model, and repeats every submit check. The down migration refuses once any correction or archive row exists.

## Implemented listing foundation (EV-027, local only, in progress)

`listings` retains an immutable individual seller/slug and optional draft vehicle fields, positive integer INR paise, odometer/ownership bounds, version, publication time and demo status. Demo status is no longer SQL-constrained (migration `20261223053000_real_listings`): `is_demo` is set at creation from the environment and is immutable, as is `slug`. Partial drafts are allowed; submission/approval require complete fields, an ACTIVE seller, a published canonical variant/model/brand and at least one READY image owned by that seller. Canonical rows are share-locked during validation so archival cannot race publication. A reverse variant guard protects already-published listings. No public read or upload endpoint is introduced.

`listing_media` references existing private MediaAsset records rather than duplicating object keys or claiming a malware scan. Owner, READY state, nonempty alt text and unique asset/position (0–11) are enforced. Owners can change attachments only in DRAFT/REJECTED; every attachment change increments the parent version and writes history atomically. Linked asset identity/READY/key cannot change while attached. Dealer organisation/membership and photo licensing acceptance remain separate work.

`listing_reviews` records a different ACTIVE global MODERATOR/ADMIN, expected submitted version, decision/rejection reason, request UUID and a server-generated snapshot. Inserting a review transitions the listing and writes evidence in the same transaction. Direct status approval without its matching review is refused. Rejections require at least ten characters. Review rows cannot be updated, deleted or truncated.

`listing_history` retains actor/request UUIDs, every version/state and before/after snapshots. Snapshots whitelist canonical/asset IDs and numeric/state facts; prices are strings to preserve bigint precision. City, notes, alt text and storage URLs are excluded. INSERT validates current context/version and overwrites snapshots from the database; UPDATE/DELETE/TRUNCATE are refused. Any evidence failure rolls back the listing mutation. Used listings/history cannot be destructively rolled back.

All writers must use a transaction and set `evone.actor_id` and `evone.request_id` with `set_config(..., true)` after resolving a verified managed-auth identity to its ACTIVE app user. User/dealer/token metadata must never supply that actor ID. Guards check current database grants for each operation; owner mutations accept GLOBAL USER/ADMIN and reviews accept GLOBAL MODERATOR/ADMIN. These transaction settings do not authenticate arbitrary SQL clients; database credentials/DDL remain trusted operational boundaries. No runtime writer API is enabled by this migration.

The lifecycle matches `03_Engineering/02_domain_contracts.md`: DRAFT→PENDING_REVIEW→PUBLISHED/REJECTED; REJECTED→DRAFT; PUBLISHED→ARCHIVED/SOLD/PENDING_REVIEW; ARCHIVED→DRAFT. Submitted content/media is frozen. Sensitive published field edits move to pending review and clear publication time; photo edits require archive/relist. SOLD is terminal. Optimistic callers match the expected version and increment once; review/attachment triggers advance versions internally. Deletes are refused to retain evidence. Public APIs added later must filter seller activity and must not equate listing approval with an inspection/verification badge.

Deviations from the planning table are explicit: dealer IDs wait for real dealer relations; no duplicate object-key/scan-status column is stored; history is a typed redacted snapshot rather than arbitrary JSON request data. The local foundation stores no inspections or claims of verified seller/battery status. Native PostgreSQL 18.6 tests cover constraints, roles, both archival/approval race orders, forged evidence, stale reviews, rollback and non-spatial drift; hosted PostgreSQL 17/PostGIS verification passed in [PR #24 CI](https://github.com/Srujanmirji/EV_ONE/actions/runs/41971163719).

## Implemented local listing writer migration (EV-028, local only, in progress)

`20261105080000_local_listing_writer` extends `AuditAction` with `LISTING_ACCESS` and `LISTING_SUBMIT`, adds nullable `preferred_vehicle_type` (`VehicleType`) to `listings` so Step 1 can persist before a canonical variant is chosen, updates `evone_listing_snapshot` to include `preferredVehicleType`, and installs `evone_listing_preference_guard` (`listings_preference_guard`). The trigger share-locks the canonical variant/model to enforce that `preferred_vehicle_type` matches the selected variant's model vehicle type and requires `PENDING_REVIEW` if a published listing's preference changes. Its `down.sql` refuses rollback once any listing stores `preferred_vehicle_type` or any `LISTING_ACCESS`/`LISTING_SUBMIT` audit row exists. Hosted PostgreSQL 17/PostGIS migration, rollback, drift and integration checks passed in [run 43685509068](https://github.com/Srujanmirji/EV_ONE/actions/runs/43685509068).

## EV-033 listing verifications

`listing_verifications` stores listing-scoped evidence. A trigger enforces: rows are born `PENDING`; evidence columns are immutable; approval needs an active GLOBAL moderator/admin who is not the seller and an unexpired record; one approved record per listing and type; the only other transition is to `REVOKED` (stamped with actor and time); a listing leaving `PUBLISHED` revokes its records, so a relisted vehicle starts with none; deletes are refused. Expiry is evaluated at read time, so no job is needed to remove a badge. Identity and dealer verification (subject-scoped `verification_records`) wait for their own tasks.

## EV-034 enquiries

`enquiries` stores message, exactly one of `contact_email` (consent `v2`) or `contact_phone` (`v1`), consent version and time, buyer, seller and status. A partial unique index allows one open (`NEW`, `NOTIFIED`, `ACKNOWLEDGED`) enquiry per buyer and listing. The daily per-buyer cap is enforced in the API under a transaction-scoped advisory lock. `consent_revoked_at` records withdrawal (CHECK: status is then `CLOSED`, `SPAM` or `BLOCKED`). A retention period for buyer contact details is not decided.

## EV-035 favourites

`favourites (user_id, listing_id, created_at)`, primary key on the pair, `RESTRICT` foreign keys. Visibility is checked at read time, so an unpublished listing drops out without deleting the row. `down.sql` refuses to run while rows exist. The seller inbox adds no schema; it uses `enquiries.seller_user_id`.

## EV-036 seller and dealer profiles

- `users.public_id`: random UUID used in public profile URLs.
- `dealer_orgs`: a CHECK requires scope, check date and expiry before a row can be `APPROVED`.
- `dealer_members`: dealer/user pairs.
- `listings.dealer_id`: set only at insert, by an active member of an approved dealer; immutable afterwards (trigger `listings_dealer_guard`).
- `down.sql` refuses to run while any dealer exists.

## EV-038 inspection partners

`inspection_partners (name, public_key, status)`: Ed25519 public key as base64 SPKI DER. Only `status` can change; a new key or name is a new row. `listing_verifications` gains immutable `partner_id`, `report_payload`, `report_signature`; approval requires an `ACTIVE` partner, and `report_payload` is globally unique so a report is used once. PostgreSQL does not check the signature; the API does on every public read. `down.sql` refuses to run while partners exist.

## EV-039 product catalogue and inventory

Tables `product_categories`, `products`, `product_media`, `product_compatibility`, `inventory` (migration `20261216220000_products`). Enforced by the database: price above zero, unique SKU and slug, `on_hand >= reserved >= 0`, one inventory row per product, one compatibility row per product and variant. Compatibility defaults to `UNCONFIRMED`; `CONFIRMED` and `INCOMPATIBLE` require `validated_by` and `validated_at`. Products default to `active = false`. `down.sql` refuses to run once categories exist.

EV-040 adds no migration. Its writer locks the product row (`FOR UPDATE`) for every change and audits as `CATALOGUE_READ` / `CATALOGUE_WRITE`.

## Sessions and time zone

`createDbClient` runs `SET TIME ZONE 'UTC'` on every pooled connection, because the Prisma adapter sends timestamps without an offset. Migration tooling and `psql` do not use it: keep the database time zone at UTC.

## Records created in production

`NODE_ENV=production` writes `is_demo = false` for listings, catalogue rows, products and categories, dealer organisations and articles. Schema defaults stay `is_demo = true`, so a writer that forgets stays hidden. Existing rows are not reclassified. `down.sql` of `20261223053000_real_listings` fails once real listings exist.

## Sign-in counters and notices

- `auth_rate_limits(id, key unique, count, last_request)`: disposable sign-in rate-limit counters.
- `email_notices(kind, ref_id, attempts, next_attempt_at, sent_at)`: notice delivery by id only, no address or text.

## EV-055 articles

`articles(owner_id, slug UNIQUE, document JSONB, version, status, is_demo, review_reason, reviewer_id, reviewed_at, published_at)`; `article_revisions(article_id, version, action, editor_id, reason, document)`, append-only. `ArticleStatus = DRAFT | IN_REVIEW | REJECTED | PUBLISHED` (no `ARCHIVED`). Published text changes only by applying a submitted correction, enforced by trigger. `correction`, `correction_status` and `correction_reason` hold a pending correction; `corrected_at` is its public date. `article_revisions.is_correction` marks those steps, and the revision action `DISCARD` drops one.

## Badge evidence actors (EV-033, EV-038)

`listing_verifications.created_by` and `inspection_partners.created_by/approved_by/approved_at`. The approver differs from the creator and the seller; validity is at most 366 days; new partners start `SUSPENDED` until a second admin activates them.

## Dealer membership (EV-066)

`dealer_members.role` (OWNER/STAFF), `dealer_invites` (hashed single-use codes), append-only `dealer_reviews`, and `dealer_orgs.legal_name`, `contact_phone`, `review_reason`, `verified_by`. `evone_listing_guard` is widened so another active member of an approved dealer may move a live dealer listing to `ARCHIVED` or `SOLD`.

## Account privacy (EV-065)

`account_deletion_requests` holds requests only, one open (`PENDING` or `IN_PROGRESS`) per user. Admin reads and decisions are audited as `DELETION_READ`, `DELETION_START`, `DELETION_COMPLETE` and `DELETION_REJECT`. Completing a request erases the contact columns of `finance_leads`; nothing else is deleted or anonymised automatically.

## Sign-in identities and scheduled cleanup

Sign-in identities live in `auth_users`, `auth_sessions`, `auth_accounts` and `auth_verifications`; `users.auth_issuer` is `urn:evone:email`. `audit_events.action` includes `ROLE_GRANT` and `ROLE_REVOKE`. The worker removes `auth_rate_limits` rows idle for 48 hours and, when media is configured, `PENDING` `media_assets` older than 24 hours.

## Deferred features (2026-12-25)

These replace the planned `order_items`, `payments`, `payment_webhook_events`, `charge_stations`, `connector_groups`, `lead_delivery_attempts` and the finance link to `consent_records` above.

- Checkout (`20261225200000_checkout`): `orders` (quote and order in one row, frozen amounts and address), `order_lines`, `refunds` (requester and decider must differ), `payment_events` (replay keys and outcome only, never the payload). Its `down.sql` refuses once any order, payment, refund or related audit row exists.
- Charging (`20261225210000_charger_reports`): `charger_reports` holds provider, station id (the provider's, not a foreign key), reporter, category, note, status `OPEN|RESOLVED|DISMISSED`, triager and time; one open report per reporter and station. Stations are not stored.
- Finance (`20261225220000_finance_leads`): `finance_partners`, `finance_leads`, `finance_consents` (the dispatch outbox) and append-only `finance_events`. Lead delivery states are `QUEUED`, `SENT`, `FAILED`, `CANCELLED`. `down.sql` refuses once records exist. Contact details are not field-encrypted and have no retention period.

## Wave 1 additions (2026-12-27)

Seven additive migrations. Nothing is renamed or dropped, and no existing table gains a `NOT NULL` column. Each `down.sql` except the takedown rules refuses once the objects it would drop hold evidence.

- **Enum values** (`20261227100000_enum_values`, separate because PostgreSQL cannot use a new value in the transaction that adds it): `audit_events.action` gains `LISTING_TAKE_DOWN`, `LISTING_REPORT_READ`, `LISTING_REPORT_DECIDE`, `ACCOUNT_SUSPEND`, `ACCOUNT_REACTIVATE`, `DEALER_INVITE_CREATE`, `DEALER_INVITE_REVOKE`, `DEALER_MEMBER_REMOVE`, `DEALER_LEAD_UPDATE`, `AUDIT_READ` and `ORDER_REVIEW_RESOLVE`; `listing_reviews.decision` gains `TAKE_DOWN`. New index `audit_events(created_at, id)`.
- **Staff takedown** (`20261227110000_listing_takedown`): a `TAKE_DOWN` review needs a reason of at least 10 characters, the current version of a `PUBLISHED` listing, and an active `MODERATOR` or `ADMIN` who is neither the seller nor an active member of the listing's dealer (whatever the dealer's status). Inserting it moves the listing to `ARCHIVED` with content unchanged; verification badges are revoked by the existing trigger. There is no hidden status: `ARCHIVED` can only return to `DRAFT`, and publishing again needs a separate review. The service closes the listing's open enquiries in the same transaction, so the seller and dealer team lose the buyers' contact details. Owner and dealer-colleague archive and sold are unchanged. Rolling back restores the old rules and keeps the review rows.
- **Listing reports** (`20261227120000_listing_reports`): `listing_reports` holds listing, reporter, category (`SCAM_OR_FRAUD|WRONG_DETAILS|NOT_AVAILABLE|COPIED_PHOTOS|OTHER`), note (500), status (`OPEN|RESOLVED|DISMISSED`), triager and time. One open report per reporter and listing.
- **Seller declarations** (`20261227130000_listing_declarations`): `listing_declarations` is keyed by listing and listing version and holds the declaration wording version, declarer and time. Update, delete and truncate are refused. Nothing is backfilled.
- **Correction notes** (`20261227140000_article_correction_note`): `articles.correction_note` (500, pending) exists only while `correction` does; `articles.corrected_note` (500, public) exists only while `corrected_at` does. Applying a correction must copy the reviewed pending note to `corrected_note`; no other update may set or change it. Unpublishing clears it with `corrected_at`.
- **Consent wording** (`20261227150000_finance_consent_text`): `finance_consents.consent_text` (2000) is immutable like the rest of the consent. Earlier rows stay null and are never reconstructed.
- **Profiles** (`20261228090000_profiles`): `profiles` holds one optional display name per user. `down.sql` refuses while any name is saved.
- **Order payments** (`20261227160000_order_payments`): `order_payments` holds one row per provider payment id (`ORDER|EXTRA|MISMATCH`, amount, currency, `recorded_at` = when the row was written, not the capture time; a backfilled flag's `created_at` is likewise the migration time, not when the problem happened). `order_review_flags` holds order, optional payment, reason and, set together or not at all, resolver, time and note. `refunds` gains nullable `payment_id` and `idempotency_key` (unique per requester). A flag or refund can only name a payment of its own order. Existing `orders.provider_payment_id` values (stored only when amount and currency matched) were copied as `ORDER` payments, and existing `review_reason` values as open flags; the order columns stay. `down.sql` refuses unless every new row can be rebuilt from `orders`. A refund the provider later reports as failed raises a `REFUND_FAILED` flag, because another refund processed since does not mean this one arrived; staff close it. A refund made outside EVONE has no `refunds` row, so cancelling a paid order with an `UNKNOWN_REFUND` flag asks the provider and goes ahead only if its processed refunds cover the total; `refundedPaise` stays as EVONE recorded it.
- **Refund of a review flag** (`20261228120000_review_flag_refund`): `order_review_flags` gains nullable `provider_refund_id`, set for a flag raised by one provider refund, so a resolved flag is not raised again when the provider repeats that refund. `down.sql` drops the column, and refuses while any flag holds a refund id.
