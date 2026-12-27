# TenderFlow — Database Reference (`db.md`)

Detailed column-level reference for the Cloudflare D1 (SQLite) schema. Source of truth: `src/db/schema/*.ts` (Drizzle ORM) and `src/db/migrations/0000`–`0005`. See [`database.md`](./database.md) for the high-level design guarantees and migration runbook.

## Conventions

- **IDs:** `text` primary keys (UUID-style strings generated in application code).
- **Timestamps:** `text` columns in ISO-8601 / UTC (`created_at`, `updated_at`, `last_seen_at`, …).
- **Dates:** `text` columns in `YYYY-MM-DD` form.
- **Money:** integer minor units — INR paise (`1 INR = 100 paise`), e.g. `amount_paise`.
- **Booleans:** `integer` `0`/`1` with `CHECK (col IN (0,1))`.
- **Soft delete:** `deleted_at` nullable timestamp; most list indexes are partial `WHERE deleted_at IS NULL`.
- **Audit stamps:** `created_by` / `updated_by` store actor display name snapshots.
- **Revision:** optimistic-concurrency counter `revision >= 1`.
- **Tenant scope:** every business row carries `org_id`; composite `(org_id, id)` unique indexes enable composite FKs so cross-org references are impossible.
- **Enums:** enforced via `CHECK` constraints (SQLite has no native enum).

## Record Status Vocabulary

Shared `RECORD_STATUS_SQL` enum used by `sites.status`, `supervisors.status`, `tenders.status`, `payments.payment_status`-adjacent fields, `sd_agreements.approval_status`, `work_orders.status`, `work_completions.*status`, `payments.verification_status`:

`'Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled'`

Workflow stage vocabulary (`WORKFLOW_STAGE_SQL`) used by `tenders.workflow_stage` and `approvals.stage`:

`'Draft','Submitted','Fee / EMD Verification','Tender Approval','SD Agreement','Work Order','Work Execution','Work Completion','Closed'`

---

## Auth & Tenancy

### `organizations`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK, non-empty check |
| `name` | TEXT | NOT NULL, non-empty |
| `slug` | TEXT | NOT NULL, UNIQUE, non-empty |
| `state` | TEXT | NOT NULL, default `'Gujarat'` |
| `created_at` | TEXT | NOT NULL |
| `updated_at` | TEXT | NOT NULL |

### `users`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `name` | TEXT | NOT NULL |
| `email` | TEXT | NOT NULL, non-empty |
| `password_hash` | TEXT | NOT NULL — PBKDF2-SHA256, 100k iterations |
| `role` | TEXT | NOT NULL, default `'Viewer'`; `IN ('Administrator','Supervisor','Viewer')` |
| `is_active` | INTEGER | NOT NULL, default `1`; `IN (0,1)` |
| `supervisor_id` | TEXT | nullable — links a Supervisor-role login to a `supervisors.id` row; validated app-level (must exist, same org, not soft-deleted) on create/update |
| `last_login_at` | TEXT | nullable |
| `created_at` / `updated_at` | TEXT | NOT NULL |
| `created_by` / `updated_by` | TEXT | nullable actor snapshots |

Indexes/UQ: UQ `(org_id, id)` (`users_org_id_uq`), UQ `(org_id, email)` (`users_org_email_uq`), `email` idx, `(org_id, role)` idx, partial `(org_id, supervisor_id)` where not null.

### `sessions`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `user_id` | TEXT | NOT NULL |
| `org_id` | TEXT | NOT NULL |
| `token_hash` | TEXT | NOT NULL, UNIQUE (SHA-256 of session token; raw token only in cookie) |
| `csrf_token` | TEXT | NOT NULL — double-submit CSRF token |
| `expires_at` | TEXT | NOT NULL |
| `remember` | INTEGER | NOT NULL, default `0`; `IN (0,1)` |
| `user_agent` | TEXT | nullable |
| `ip_hash` | TEXT | nullable — hashed client IP |
| `created_at` / `last_seen_at` | TEXT | NOT NULL |

FK: composite `(org_id, user_id)` → `users(org_id, id)` `CASCADE`. Indexes: `user_id`, partial `expires_at`.

### `login_attempts`

D1-backed login throttling (replaces external rate limiting).

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `key` | TEXT | NOT NULL, UNIQUE — throttle key (e.g. email+IP hash) |
| `count` | INTEGER | NOT NULL, default `0`; `>= 0` |
| `window_start` | TEXT | NOT NULL |
| `locked_until` | TEXT | nullable — partial index where not null |
| `updated_at` | TEXT | NOT NULL |

---

## Core Registers

### `sites`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `site_id` | TEXT | NOT NULL — human site code; UQ `(org_id, site_id)` |
| `name` | TEXT | NOT NULL |
| `department` | TEXT | NOT NULL |
| `address` | TEXT | NOT NULL, default `''` |
| `district` | TEXT | NOT NULL |
| `taluka` | TEXT | NOT NULL, default `''` |
| `city` | TEXT | NOT NULL |
| `state` | TEXT | NOT NULL, default `'Gujarat'` |
| `pin_code` | TEXT | NOT NULL, default `''` |
| `description` | TEXT | NOT NULL, default `''` |
| `status` | TEXT | NOT NULL, default `'Approved'`; RECORD_STATUS enum |
| `revision` | INTEGER | NOT NULL, default `1`; `>= 1` |
| `deleted_at` | TEXT | nullable soft-delete |
| `created_at` / `updated_at` / `created_by` / `updated_by` | TEXT | standard audit columns |

Partial active indexes: `(org_id, updated_at, id)`, `(org_id, status)`, `(org_id, district)` — all `WHERE deleted_at IS NULL`.

### `supervisors`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `supervisor_id` | TEXT | NOT NULL — human code; UQ `(org_id, supervisor_id)` |
| `name` / `mobile` / `email` | TEXT | NOT NULL |
| `designation` | TEXT | NOT NULL, default `'Site Supervisor'` |
| `assigned_site_id` | TEXT | nullable; composite FK `(org_id, assigned_site_id)` → `sites(org_id,id)` `RESTRICT` |
| `joining_date` | TEXT | NOT NULL |
| `status` | TEXT | NOT NULL, default `'Approved'`; RECORD_STATUS enum |
| `remarks` | TEXT | NOT NULL, default `''` |
| `revision`, `deleted_at`, audit cols | — | standard |

Note: `assigned_site_name` was removed — derived via join (`src/server/repositories/joined-queries.ts`).

### `tenders`

Central register — 9-stage lifecycle (`workflow_stage`) + record `status`.

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `tender_id` | TEXT | NOT NULL — human tender code; UQ `(org_id, tender_id)` |
| `tender_number` / `name` | TEXT | NOT NULL |
| `reference_number` | TEXT | NOT NULL, default `''` |
| `department` / `category` | TEXT | NOT NULL |
| `organization` | TEXT | NOT NULL, default `''` |
| `tender_type` | TEXT | NOT NULL, default `'Open Tender'` |
| `description` | TEXT | NOT NULL, default `''` |
| `application_date` / `submission_deadline` | TEXT | NOT NULL — ISO dates |
| `opening_date` | TEXT | NOT NULL, default `''` |
| `amount_paise` | INTEGER | NOT NULL, default `0`; `>= 0` — estimated tender value |
| `emd_amount_paise` | INTEGER | NOT NULL, default `0`; `>= 0` |
| `fee_amount_paise` | INTEGER | NOT NULL, default `0`; `>= 0` |
| `security_deposit_paise` | INTEGER | NOT NULL, default `0`; `>= 0` |
| `validity_days` | INTEGER | NOT NULL, default `120`; `1..3650` |
| `payment_mode` | TEXT | NOT NULL, default `'NEFT'` |
| `financial_remarks` | TEXT | NOT NULL, default `''` |
| `site_id` | TEXT | nullable; composite FK → `sites(org_id,id)` `RESTRICT` |
| `site_name` / `site_address` / `district` / `taluka` / `city` / `state` / `pin_code` | TEXT | site snapshot fields (kept even when `site_id` null / ad-hoc) |
| `supervisor_id` | TEXT | nullable; composite FK → `supervisors(org_id,id)` `RESTRICT` |
| `supervisor_name` / `site_contact` | TEXT | snapshot fields |
| `assigned_employee` | TEXT | NOT NULL |
| `notes` / `internal_remarks` | TEXT | NOT NULL, default `''` |
| `status` | TEXT | NOT NULL, default `'Draft'`; RECORD_STATUS enum |
| `workflow_stage` | TEXT | NOT NULL, default `'Draft'`; WORKFLOW_STAGE enum |
| `revision`, `deleted_at`, audit cols | — | standard |

Partial active indexes: `(org_id, updated_at, id)`, `(org_id, status, submission_deadline, id)`, `(org_id, submission_deadline, id)`, `(org_id, workflow_stage)`, `(org_id, department)`, `(org_id, application_date, id)`, `(org_id, amount_paise, id)`, `(org_id, supervisor_id, updated_at, id)`, `(org_id, site_id)`.

### `approvals` (append-only)

Immutable workflow-gate history. FK `(org_id, tender_id)` → `tenders` `RESTRICT` — history survives tender deletion attempts; no `updated_at`/`revision`.

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `tender_id` | TEXT | NOT NULL; composite FK → `tenders(org_id,id)` `RESTRICT` |
| `stage` | TEXT | NOT NULL; WORKFLOW_STAGE enum |
| `previous_status` / `new_status` | TEXT | NOT NULL; RECORD_STATUS enums |
| `changed_by_user_id` | TEXT | nullable |
| `changed_by` | TEXT | NOT NULL — actor name snapshot |
| `remarks` | TEXT | NOT NULL |
| `supporting_document` | TEXT | nullable |
| `rejection_reason` | TEXT | nullable |
| `created_at` | TEXT | NOT NULL |

Indexes: `(org_id, tender_id, created_at, id)`, `(org_id, new_status)`, `(org_id, created_at, id)`.

---

## Finance

### `bank_guarantees`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `guarantee_id` | TEXT | NOT NULL — human code; UQ `(org_id, guarantee_id)` |
| `guarantee_number` | TEXT | NOT NULL; UQ `(org_id, guarantee_number)` |
| `tender_id` | TEXT | NOT NULL; composite FK → `tenders` `RESTRICT` |
| `guarantee_type` | TEXT | NOT NULL; `IN ('Bid Security','Performance','Advance Payment','Retention','Mobilization')` |
| `beneficiary` / `applicant` | TEXT | NOT NULL |
| `issuing_bank` / `bank_branch` | TEXT | NOT NULL |
| `guarantee_amount_paise` | INTEGER | NOT NULL, default `0`; `>= 0` |
| `currency` | TEXT | NOT NULL, default `'INR'`; CHECK `= 'INR'` |
| `issue_date` / `expiry_date` / `claim_expiry_date` | TEXT | NOT NULL; CHECK `expiry >= issue AND claim_expiry >= expiry` |
| `status` | TEXT | NOT NULL, default `'Active'`; `IN ('Active','Expiring Soon','Expired','Released','Cancelled','Claimed')` |
| `confirmation_status` | TEXT | NOT NULL, default `'Pending'`; `IN ('Pending','Confirmed','Rejected')` |
| `remarks` | TEXT | NOT NULL, default `''` |
| `revision`, `deleted_at`, audit cols | — | standard |

`bank_guarantees.tender_name` removed — derived via join.

### `payments`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `payment_id` | TEXT | NOT NULL; UQ `(org_id, payment_id)` |
| `tender_id` | TEXT | NOT NULL; composite FK → `tenders` `RESTRICT` |
| `fee_amount_paise` / `emd_amount_paise` | INTEGER | NOT NULL, default `0`; `>= 0` |
| `payment_type` | TEXT | NOT NULL; `IN ('Tender Fee','EMD','Combined')` |
| `payment_mode` | TEXT | NOT NULL |
| `transaction_number` / `receipt_number` | TEXT | NOT NULL |
| `payment_date` | TEXT | NOT NULL |
| `bank_name` | TEXT | NOT NULL |
| `payment_status` | TEXT | NOT NULL, default `'Pending Verification'`; `IN ('Not Paid','Paid','Pending Verification','Verified','Rejected','Refunded')` |
| `verification_status` | TEXT | NOT NULL, default `'Pending'`; RECORD_STATUS enum |
| `verified_by` | TEXT | nullable — verifier name snapshot |
| `verified_by_user_id` | TEXT | nullable |
| `verification_date` | TEXT | nullable |
| `remarks` | TEXT | NOT NULL, default `''` |
| `revision`, `deleted_at`, audit cols | — | standard |

`payments.tender_name` and `payments.receipt_attachment` removed. Partial active indexes on `tender_id`, `payment_status`, `verification_status`, `(payment_date, id)`, `updated_at`.

### `sd_agreements`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `agreement_id` | TEXT | NOT NULL; UQ `(org_id, agreement_id)` |
| `tender_id` | TEXT | NOT NULL; composite FK → `tenders` `RESTRICT` |
| `agreement_number` / `agreement_date` | TEXT | NOT NULL |
| `security_deposit_paise` | INTEGER | NOT NULL, default `0`; `>= 0` |
| `start_date` / `end_date` | TEXT | NOT NULL |
| `contractor_name` | TEXT | NOT NULL |
| `approval_status` | TEXT | NOT NULL, default `'Pending'`; RECORD_STATUS enum |
| `remarks` | TEXT | NOT NULL, default `''` |
| `document_id` | TEXT | nullable; composite FK `(org_id, document_id)` → `documents(org_id,id)` `RESTRICT` |
| `revision`, `deleted_at`, audit cols | — | standard |

`sd_agreements.{tender_name,department}` removed — derived via join.

---

## Execution

### `work_orders`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `work_order_id` | TEXT | NOT NULL; UQ `(org_id, work_order_id)` |
| `work_order_number` | TEXT | NOT NULL |
| `tender_id` | TEXT | NOT NULL; composite FK → `tenders` `RESTRICT` |
| `contractor_name` | TEXT | NOT NULL |
| `order_date` / `start_date` / `expected_completion_date` | TEXT | NOT NULL |
| `amount_paise` | INTEGER | NOT NULL, default `0`; `>= 0` |
| `description` / `remarks` | TEXT | NOT NULL, default `''` |
| `supervisor_name` | TEXT | NOT NULL, default `''` — free-text (form accepts name directly) |
| `status` | TEXT | NOT NULL, default `'Not Started'`; RECORD_STATUS enum |
| `document_id` | TEXT | nullable; composite FK → `documents` `RESTRICT` |
| `revision`, `deleted_at`, audit cols | — | standard |

`work_orders.{tender_name,department,site_name}` removed — derived via join.

### `work_completions`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `completion_id` | TEXT | NOT NULL; UQ `(org_id, completion_id)` |
| `tender_id` | TEXT | NOT NULL; composite FK → `tenders` `RESTRICT` |
| `work_order_id` | TEXT | NOT NULL; composite FK → `work_orders(org_id,id)` `RESTRICT` |
| `work_start_date` / `actual_completion_date` | TEXT | NOT NULL |
| `approved_amount_paise` | INTEGER | NOT NULL, default `0`; `>= 0` |
| `description` | TEXT | NOT NULL, default `''` |
| `inspection_date` / `inspection_status` | TEXT | NOT NULL / default `'Pending'`; RECORD_STATUS enum |
| `certificate_number` / `certificate_date` | TEXT | NOT NULL |
| `status` | TEXT | NOT NULL, default `'Under Review'`; RECORD_STATUS enum |
| `remarks` | TEXT | NOT NULL, default `''` |
| `revision`, `deleted_at`, audit cols | — | standard |

`work_completions.{site_name,supervisor_name}` removed — derived via join.

### `daily_updates` (site supervisor daily reports)

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `report_id` | TEXT | NOT NULL; UQ `(org_id, report_id)` |
| `report_date` | TEXT | NOT NULL |
| `supervisor_id` | TEXT | NOT NULL; composite FK → `supervisors` `RESTRICT` |
| `site_id` | TEXT | NOT NULL; composite FK → `sites` `RESTRICT` |
| `work_order_id` | TEXT | nullable; composite FK → `work_orders` `RESTRICT` |
| `work_completed` | TEXT | NOT NULL |
| `progress_percent` | INTEGER | NOT NULL, default `0`; `0..100` |
| `workers_present` | INTEGER | NOT NULL, default `0`; `>= 0` |
| `materials_used` / `issues` / `next_day_plan` | TEXT | NOT NULL, default `''` |
| `safety_incidents` | INTEGER | NOT NULL, default `0`; `>= 0` |
| `status` | TEXT | NOT NULL, default `'On Track'`; `IN ('On Track','Delayed','Blocked')` |
| `revision`, `deleted_at`, audit cols | — | standard |

`daily_updates.{supervisor_name,site_name,work_order_number}` removed — derived via join.

App-level consistency rule (API-enforced, not a DB constraint): when `work_order_id` is set, the work order's tender site must match `site_id` (via `tenders.site_id`, falling back to `tenders.site_name` vs `sites.name` for ad-hoc sites). Scoped Supervisor users cannot reassign `supervisor_id` on create or edit.

---

## System

### `documents` (R2 metadata)

File binaries live in private R2 (`DOCUMENTS` binding); D1 holds metadata + `object_key`.

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `document_id` | TEXT | NOT NULL; UQ `(org_id, document_id)` |
| `tender_id` | TEXT | nullable; composite FK → `tenders` `RESTRICT` |
| `title` / `original_file_name` / `file_name` | TEXT | NOT NULL |
| `object_key` | TEXT | nullable; **global partial UQ** `docs_object_key_uq WHERE object_key IS NOT NULL` |
| `mime_type` | TEXT | NOT NULL |
| `size_bytes` | INTEGER | NOT NULL, default `0`; `>= 0` |
| `sha256` | TEXT | nullable checksum of binary |
| `category` | TEXT | NOT NULL |
| `source` | TEXT | NOT NULL, default `'Upload'`; `IN ('Upload','Generated')` |
| `description` | TEXT | NOT NULL, default `''` |
| `upload_status` | TEXT | NOT NULL, default `'pending'`; `IN ('pending','uploading','ready','failed','missing')` |
| `delete_status` | TEXT | NOT NULL, default `'active'`; `IN ('active','pending_delete','deleted')` |
| `upload_error` | TEXT | nullable |
| `uploaded_at` | TEXT | nullable |
| `revision`, `deleted_at`, audit cols | — | standard |

Indexes: `(org_id, created_at, id)`, `(org_id, tender_id)` partial, `(org_id, category)`, `(org_id, sha256)` partial, `(org_id, upload_status)`, `(org_id, delete_status) WHERE delete_status='pending_delete'`.

Removed dead columns: `drive_file_id`, `drive_folder_id`, `drive_web_view_link` (Google Drive sync removed).

### `notifications`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `CASCADE` |
| `notification_id` | TEXT | NOT NULL; UQ `(org_id, notification_id)` |
| `user_id` | TEXT | nullable — targeted user; null = broadcast to org |
| `title` / `message` | TEXT | NOT NULL |
| `kind` | TEXT | NOT NULL; `IN ('deadline','approval','payment','agreement','work')` |
| `read` | INTEGER | NOT NULL, default `0`; `IN (0,1)` — legacy org-wide flag; per-user state lives in `notification_user_state` |
| `tender_id` | TEXT | nullable; composite FK → `tenders` `RESTRICT` |
| `due_date` | TEXT | nullable |
| `created_at` / `updated_at` | TEXT | NOT NULL |

Indexes/UQ: UQ `(org_id, notification_id)` (`notif_org_notif_id_uq`), UQ `(org_id, id)` (`notif_org_id_uq`, parent key for `notification_user_state`), `(org_id, created_at, id)`, partial unread `(org_id, created_at) WHERE read = 0` (legacy flag only — badge counts now join `notification_user_state`), `(org_id, kind)`, partial `(org_id, due_date)`.

Read semantics: `user_id IS NULL` = broadcast to every org user; `user_id` set = visible only to that user. Effective per-user read state = `notification_user_state.read` when a row exists, else the legacy `notifications.read` flag.

### `notification_user_state` (per-user notification read state)

| Column | Type | Constraints / Notes |
|---|---|---|
| `org_id` | TEXT | NOT NULL; part of PK & composite FKs |
| `notification_id` | TEXT | NOT NULL — references `notifications.id` (surrogate PK, not the human `notification_id` code) |
| `user_id` | TEXT | NOT NULL — references `users.id` |
| `read` | INTEGER | NOT NULL, default `0`; `IN (0,1)` |
| `read_at` | TEXT | nullable timestamp of last mark-read |
| `created_at` / `updated_at` | TEXT | NOT NULL |

PK `(org_id, notification_id, user_id)`. Composite FKs `(org_id, notification_id) → notifications(org_id, id)` and `(org_id, user_id) → users(org_id, id)`, both `ON DELETE CASCADE`. Added in migration `0005` — rows are created lazily on first mark read/unread; broadcast notifications keep working for users without a row via the `notifications.read` fallback.

### `audit_logs` (append-only)

No `updated_at`, no `revision`, no mutable fields — insert-only.

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `RESTRICT` |
| `log_id` | TEXT | NOT NULL |
| `action` / `module` | TEXT | NOT NULL |
| `record_id` | TEXT | NOT NULL |
| `description` | TEXT | NOT NULL |
| `actor_user_id` | TEXT | nullable |
| `user` | TEXT | NOT NULL — actor name snapshot |
| `request_id` | TEXT | nullable — correlates API request |
| `previous_value` / `new_value` | TEXT | nullable JSON snapshots |
| `changed_fields_json` | TEXT | nullable JSON list of changed fields |
| `created_at` | TEXT | NOT NULL |

Indexes: `(org_id, created_at, id)`, `(org_id, record_id, created_at)`, `(org_id, module, created_at)`.

### `settings`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `CASCADE` |
| `key` | TEXT | NOT NULL; UQ `(org_id, key)` |
| `value_json` | TEXT | NOT NULL — JSON-encoded setting value |
| `updated_at` | TEXT | NOT NULL |
| `updated_by` | TEXT | nullable |

### `backup_history`

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `CASCADE` |
| `backup_id` | TEXT | NOT NULL; UQ `(org_id, backup_id)` |
| `kind` / `file_name` | TEXT | NOT NULL |
| `object_key` | TEXT | nullable — R2 key of backup ZIP |
| `size_bytes` / `record_count` / `attachment_count` | INTEGER | NOT NULL, default `0`; each `>= 0` |
| `sha256` | TEXT | NOT NULL, default `''` |
| `schema_version` | INTEGER | NOT NULL, default `5` |
| `app_version` | TEXT | NOT NULL, default `'3.0.0'` |
| `status` | TEXT | NOT NULL, default `'completed'`; `IN ('completed','failed','in_progress')` |
| `notes` / `created_by` | TEXT | nullable |
| `created_at` / `updated_at` | TEXT | NOT NULL |

Index: `(org_id, created_at, id)`.

### `migration_imports`

Idempotent/resumable import ledger for legacy Dexie/JSON/ZIP backups.

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `CASCADE` |
| `batch_id` | TEXT | NOT NULL — one import run |
| `entity_type` / `legacy_id` / `cloud_id` | TEXT | NOT NULL |
| `checksum` | TEXT | nullable |
| `status` | TEXT | NOT NULL, default `'imported'`; `IN ('imported','skipped','failed')` |
| `error_message` / `imported_by` | TEXT | nullable |
| `created_at` / `updated_at` | TEXT | NOT NULL |

UQ `(org_id, entity_type, legacy_id)` (`mig_org_entity_legacy_uq`); index `(org_id, batch_id)`.

### `push_subscriptions` (Web Push / VAPID)

| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | TEXT | PK |
| `org_id` | TEXT | NOT NULL → `organizations.id` `CASCADE` |
| `user_id` | TEXT | nullable |
| `endpoint` | TEXT | NOT NULL, UNIQUE — push service endpoint |
| `expiration_time` | INTEGER | nullable |
| `p256dh` / `auth` | TEXT | NOT NULL — VAPID subscription keys |
| `categories_json` | TEXT | nullable JSON — subscribed notification kinds |
| `created_at` / `updated_at` | TEXT | NOT NULL |

Index: `(org_id, user_id)`.

---

## Entity Relationship Summary

```
organizations
 ├── users ──────────────── sessions (org_id,user_id) CASCADE
 ├── sites ──────────────── supervisors.assigned_site_id (RESTRICT)
 │                        └── daily_updates.site_id (RESTRICT)
 ├── supervisors ────────── tenders.supervisor_id (RESTRICT)
 │                        ├── users.supervisor_id (app-level)
 │                        └── daily_updates.supervisor_id (RESTRICT)
 ├── tenders ────────────── approvals (RESTRICT, append-only)
 │                        ├── bank_guarantees.tender_id (RESTRICT)
 │                        ├── payments.tender_id (RESTRICT)
 │                        ├── sd_agreements.tender_id (RESTRICT)
 │                        ├── work_orders.tender_id (RESTRICT)
 │                        ├── work_completions.tender_id (RESTRICT)
 │                        ├── daily_updates.* (via work_orders/supervisors/sites)
 │                        ├── documents.tender_id (RESTRICT)
 │                        └── notifications.tender_id (RESTRICT)
 ├── documents ──────────── sd_agreements.document_id (RESTRICT)
 │                        └── work_orders.document_id (RESTRICT)
 ├── work_orders ────────── work_completions.work_order_id (RESTRICT)
 │                        └── daily_updates.work_order_id (RESTRICT)
 ├── notifications ──────── org CASCADE on org delete
 │                        └── notification_user_state (CASCADE on notification/user delete)
 ├── settings ───────────── org CASCADE; UQ (org_id,key)
 ├── backup_history ─────── org CASCADE
 ├── migration_imports ──── org CASCADE
 └── push_subscriptions ─── org CASCADE
```

All cross-table business FKs are composite `(org_id, parent_id)` → `parent(org_id, id)` with `ON DELETE RESTRICT`, except org-level cascade children (`sessions`, `notifications`, `settings`, `backup_history`, `migration_imports`, `push_subscriptions`) which cascade on organization deletion.

## Related Files

- Schema source: `src/db/schema/{auth,tenders,operations,system,index}.ts`
- Migrations: `src/db/migrations/0000_init_schema.sql` … `0005_notification_read_state.sql`
- Design guarantees & migration runbook: [`database.md`](./database.md)
- REST API surface: [`api.md`](./api.md)
- Verification: `npm run typecheck`, `node scripts/verify-db-redesign.mjs`
