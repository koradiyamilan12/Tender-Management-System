# TenderFlow Database Reference (Schema v6)

## Overview

- **Database:** SQLite hosted on Cloudflare D1 (`DB` binding in `wrangler.jsonc`).
- **ORM / Migrations:** Drizzle ORM (`src/db/schema/`) + forward SQL migrations (`src/db/migrations/0000`–`0005`).
- **Document Storage:** Cloudflare R2 (`DOCUMENTS` binding) stores file binaries; D1 stores metadata and unique `object_key`.
- **Tables:** 22 normalized relational tables.
- **Schema Version:** `CURRENT_SCHEMA_VERSION = 6` (`src/lib/app-info.ts`).
- **Local Verification Suite:** `node scripts/verify-db-redesign.mjs` (isolated in-memory SQLite).

## Key Guarantees (Added in Migration `0004_redesign_integrity.sql`)

1. **Tenant Isolation via Composite Foreign Keys:**
   - Parent tables (`users`, `sites`, `supervisors`, `tenders`, `work_orders`, `documents`) expose `UNIQUE (org_id, id)`.
   - All child links use composite FKs `(org_id, parent_id) -> parent(org_id, id)`, preventing cross-organization references at the SQLite engine level.
2. **Closed Missing Foreign Keys:**
   - `work_completions (org_id, work_order_id) -> work_orders (org_id, id)` (`RESTRICT`)
   - `daily_updates (org_id, work_order_id) -> work_orders (org_id, id)` (`RESTRICT`)
   - `sd_agreements (org_id, document_id) -> documents (org_id, id)` (`RESTRICT`)
   - `work_orders (org_id, document_id) -> documents (org_id, id)` (`RESTRICT`)
3. **Append-Only History Protection:**
   - `approvals (org_id, tender_id) -> tenders (org_id, id)` changed from `CASCADE` to **`RESTRICT`**.
   - Removed mutable `revision` / `updated_at` from `approvals` and `updated_at` from `audit_logs`.
   - Retained explicit actor snapshots (`approvals.changed_by`, `payments.verified_by`, `audit_logs.user`).
4. **SQLite `CHECK` Constraints:**
   - Non-negative integer paise money columns (`>= 0`), `validity_days` (`1..3650`), `progress_percent` (`0..100`), `workers_present >= 0`, `safety_incidents >= 0`, `revision >= 1`.
   - Explicit enum `CHECK` constraints on `users.role`, `status`, `workflow_stage`, `guarantee_type`, `confirmation_status`, `payment_type`, `payment_status`, `documents.{source,upload_status,delete_status}`, `notifications.kind`, `backup_history.status`, `migration_imports.status`.
   - Date ordering on `bank_guarantees`: `expiry_date >= issue_date AND claim_expiry_date >= expiry_date`.
   - Boolean constraints (`IN (0, 1)`) on `users.is_active`, `sessions.remember`, `notifications.read`.
5. **Removed Redundant & Dead Columns:**
   - Current-relationship duplicates removed (now derived via single-query tenant-scoped `JOIN`s in `src/server/repositories/joined-queries.ts`): `supervisors.assigned_site_name`, `bank_guarantees.tender_name`, `payments.tender_name`, `sd_agreements.{tender_name,department}`, `work_orders.{tender_name,department,site_name}`, `work_completions.{site_name,supervisor_name}`, `daily_updates.{supervisor_name,site_name,work_order_number}`.
   - Dead legacy columns removed (0 non-null rows): `documents.{drive_file_id,drive_folder_id,drive_web_view_link}`, `payments.receipt_attachment`.
6. **Unique Partial R2 Object Key:**
   - `docs_object_key_uq` enforces global uniqueness of non-null `documents.object_key` while allowing multiple metadata-only `NULL` rows.
7. **Atomic Conditional D1 Batches:**
   - All conditional state changes + dependent approval/audit inserts use `WHERE changes() = 1` or `WHERE EXISTS (SELECT 1 FROM approvals WHERE id = ? AND org_id = ?)` inside a single `d1.batch()` call (`src/server/repositories/audit-sql.ts`). Losing concurrent updates write **zero** phantom approval or audit rows.
8. **Optimal Partial Active Indexes & Deterministic Tie-Breakers:**
   - All active list/filter indexes are partial (`WHERE deleted_at IS NULL`) and include `id` as the final tie-breaker key.
   - `notif_org_unread_idx (org_id, created_at) WHERE read = 0` provides a covering index for unread badge counts.

## Changes in Migration `0005_notification_read_state.sql` (Schema v6)

- **New table `notification_user_state`:** per-user read state for notifications, keyed `(org_id, notification_id, user_id)` with composite FKs to `notifications(org_id, id)` and `users(org_id, id)` (`ON DELETE CASCADE`).
- **New unique index `notif_org_id_uq`** on `notifications(org_id, id)` — parent key for the composite FK.
- Broadcast notifications (`notifications.user_id IS NULL`) are now read/unread **per user**; the legacy `notifications.read` flag remains as a fallback for users without a state row. Targeted notifications (`user_id` set) are visible only to that user. Additive only — no existing rows are modified and no data migration is required.

## Tables Summary

| Group | Table | Key Unique / FK Rules |
| --- | --- | --- |
| Auth | `organizations` | PK `id`, UQ `slug`, non-empty checks |
| Auth | `users` | UQ `(org_id, id)`, UQ `(org_id, email)`, role/is_active checks |
| Auth | `sessions` | UQ `token_hash`, composite FK `(org_id, user_id) -> users` `CASCADE` |
| Auth | `login_attempts` | UQ `key`, `count >= 0` |
| Core | `sites` | UQ `(org_id, id)`, UQ `(org_id, site_id)` |
| Core | `supervisors` | UQ `(org_id, id)`, UQ `(org_id, supervisor_id)`, FK `(org_id, assigned_site_id) -> sites` |
| Core | `tenders` | UQ `(org_id, id)`, UQ `(org_id, tender_id)`, FKs to `sites` & `supervisors` |
| Core | `approvals` | Append-only; FK `(org_id, tender_id) -> tenders` `RESTRICT` |
| Finance | `bank_guarantees` | UQ `(org_id, guarantee_id)`, UQ `(org_id, guarantee_number)`, FK to `tenders`, date order check |
| Finance | `payments` | UQ `(org_id, payment_id)`, FK to `tenders`, money/status checks |
| Finance | `sd_agreements` | UQ `(org_id, agreement_id)`, FKs to `tenders` & `documents` |
| Execution | `work_orders` | UQ `(org_id, id)`, UQ `(org_id, work_order_id)`, FKs to `tenders` & `documents` |
| Execution | `work_completions` | UQ `(org_id, completion_id)`, FKs to `tenders` & `work_orders` |
| Execution | `daily_updates` | UQ `(org_id, report_id)`, FKs to `supervisors`, `sites` & `work_orders` |
| System | `documents` | UQ `(org_id, id)`, UQ `(org_id, document_id)`, partial UQ `object_key`, FK to `tenders` |
| System | `notifications` | UQ `(org_id, notification_id)`, UQ `(org_id, id)`, FK to `tenders`, partial unread index |
| System | `notification_user_state` | PK `(org_id, notification_id, user_id)`; composite FKs → `notifications`, `users` `CASCADE` |
| System | `audit_logs` | Append-only; `(org_id, created_at, id)`, `(org_id, record_id, created_at)` |
| System | `settings` | UQ `(org_id, key)` |
| System | `backup_history` | UQ `(org_id, backup_id)`, non-negative count/size checks |
| System | `migration_imports` | UQ `(org_id, entity_type, legacy_id)` |
| System | `push_subscriptions` | UQ `endpoint`, scoped by `(org_id, user_id)` |

## Production Migration Checklist (Manual Approval Required)

1. **Preflight read-only audit** on remote D1 (verify 0 orphans, 0 cross-org mismatches, 0 non-null legacy columns, 0 duplicate `object_key`s, 0 invalid statuses/dates).
2. **Back up remote D1 & R2:**
   - Download verified ZIP backup via **Settings → Backup & Restore**.
   - Export SQL snapshot: `npx wrangler d1 export DB --remote --env production --output backup-pre-0004.sql`.
3. **Apply migration** (only after explicit approval):
   - `npx wrangler d1 migrations apply DB --remote --env production`
4. **Deploy Worker** (only after explicit approval):
   - `npm run cf:deploy:prod`
5. **Post-deploy smoke checks:** `/api/health`, sign in, `/dashboard`, `/tenders`, tender workflow gate, payment verify, document upload/preview/delete, backup export.
6. **Recovery:** Use D1 Time Travel (`wrangler d1 time-travel restore`) or `backup-pre-0004.sql` if needed.

### Migration `0005` notes

`0005_notification_read_state.sql` is purely additive (one new table + one unique index). No preflight data audit is required; it cannot fail on existing data. Apply with the same command: `npx wrangler d1 migrations apply DB --remote --env production` (explicit approval required).
