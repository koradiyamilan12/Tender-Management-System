# TenderFlow API Reference

Comprehensive reference for all **44 Next.js App Router API route handlers** under `src/app/api/`. All routes run dynamically (`export const dynamic = "force-dynamic"`) on **Cloudflare Workers (OpenNext)** backed by **Cloudflare D1 (SQLite / Drizzle ORM)** and private **Cloudflare R2** object storage.

For database tables, constraints, and migrations, see [`database.md`](./database.md) (design guarantees) and [`db.md`](./db.md) (column-level reference).

---

## Table of Contents

1. [Conventions & Response Envelope](#conventions--response-envelope)
2. [Authentication, CSRF & Rate Limiting](#authentication-csrf--rate-limiting)
3. [Authorization & RBAC Matrix](#authorization--rbac-matrix)
4. [Error Codes](#error-codes)
5. [Pagination, Sorting & Filtering](#pagination-sorting--filtering)
6. [Shared Validation Enums & Rules](#shared-validation-enums--rules)
7. [Endpoints Overview](#endpoints-overview)
8. [Endpoint Reference](#endpoint-reference)
   - [Health](#health)
   - [Authentication](#authentication)
   - [Dashboard, Calendar & Reports](#dashboard-calendar--reports)
   - [Tenders & Workflow](#tenders--workflow)
   - [Approvals](#approvals)
   - [Bank Guarantees](#bank-guarantees)
   - [Payments (Fee / EMD)](#payments-fee--emd)
   - [SD Agreements](#sd-agreements)
   - [Work Orders](#work-orders)
   - [Work Completions](#work-completions)
   - [Sites](#sites)
   - [Supervisors](#supervisors)
   - [Supervisor Daily Updates](#supervisor-daily-updates)
   - [Documents (R2)](#documents-r2)
   - [Notifications](#notifications)
   - [Web Push (VAPID)](#web-push-vapid)
   - [Audit Logs](#audit-logs)
   - [Settings](#settings)
   - [Users & Roles](#users--roles)
   - [Backups & Restore](#backups--restore)
9. [Browser Client & Verification Scripts](#browser-client--verification-scripts)

---

## Conventions & Response Envelope

- **Base URL:** Same-origin relative paths (`/api/...`). Local dev: `http://localhost:3000`. Cloudflare preview: `http://localhost:8787`.
- **Money Units:** API request and response payloads use **INR rupees** (`number`, e.g. `125000.5`). D1 stores integer paise (`amount_paise`), converted via `rupeesToPaise()` / `paiseToRupees()` in `src/lib/money.ts`.
- **Dates & Timestamps:** Calendar dates use `YYYY-MM-DD` strings; `createdAt`, `updatedAt`, `expiresAt`, `uploadedAt`, `verificationDate`, and `lastLoginAt` use ISO-8601 UTC timestamps.
- **Caching:** Every JSON response sets `Cache-Control: no-store, no-cache, must-revalidate, private` (health/push config omit `private`). Binary downloads set `Cache-Control: private, no-store, max-age=0`.
- **Request Tracing:** Every route generates or forwards a validated `x-request-id` / `cf-ray` header (`^[a-zA-Z0-9._:-]{6,64}$`), otherwise `crypto.randomUUID()`, returned in the `X-Request-Id` response header and JSON body.
- **Optimistic Concurrency:** Editable business records maintain a monotonic integer `revision` (starts at `1`). Pass `expectedRevision` on `PATCH` or workflow/verify `POST` requests to guard against concurrent writes (`409 REVISION_CONFLICT` / `WORKFLOW_CONFLICT`). When omitted, the server checks against the revision read at the start of the request.
- **Soft Deletes:** Deleting business records sets `deleted_at` (never hard-deletes rows) and appends an audit log atomically inside a D1 batch using `WHERE changes() = 1` so losing/missing deletes emit zero audit rows.
- **Tenant Isolation:** Every query and mutation is scoped strictly to `session.user.orgId`.

### Success Envelope

```json
{
  "ok": true,
  "data": { ... },
  "requestId": "550e8400-e29b-41d4-a716-446655440000"
}
```

### Error Envelope

```json
{
  "ok": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the submitted fields and try again.",
    "details": { ... }
  },
  "requestId": "550e8400-e29b-41d4-a716-446655440000"
}
```

> **Exceptions to the envelope:** `GET /api/health` and `GET /api/push/config` return raw JSON objects without `data` / `requestId`. `GET /api/documents/[id]/file` streams raw binary bytes on `200` and returns the standard error envelope on failure.

---

## Authentication, CSRF & Rate Limiting

### Session Cookies

| Cookie | Flags | TTL | Purpose |
| --- | --- | --- | --- |
| `tf_session` | `HttpOnly`, `SameSite=Lax`, `Secure` (prod), `Path=/` | 24h (default) or 30d (`remember: true`) | Opaque random token (32 bytes); SHA-256 hash stored in D1 `sessions` |
| `tf_csrf` | `SameSite=Lax`, `Secure` (prod), `Path=/` (JS-readable) | Matches `tf_session` | Double-submit CSRF token (24 bytes) |

### CSRF & Origin Protection

All state-changing requests (`POST`, `PATCH`, `DELETE`) on authenticated routes enforce `assertCsrfToken()` (`src/server/auth/csrf.ts`):

1. **Origin / Referer check** (`assertSameOrigin`): `Origin` (or `Referer` if present) must match the request's origin or `x-forwarded-proto` + `x-forwarded-host`/`host`.
2. **Header check:** Must send `X-CSRF-Token` matching `session.csrfToken` (constant-time comparison).

Public auth endpoints `POST /api/auth/login` and `POST /api/auth/logout` enforce `assertSameOrigin()` only (no CSRF token required yet). `DELETE /api/auth/login` clears the session without checking `Origin` or CSRF.

### Login Throttling

`src/server/auth/throttle.ts` enforces D1-backed throttling (`login_attempts` table):

- **Window:** 15 minutes
- **Lockout duration:** 15 minutes (`429 LOGIN_THROTTLED`)
- **Thresholds:** **5** failed attempts per email hash; **20** failed attempts per client IP (`cf-connecting-ip` → first `x-forwarded-for` → `"local"`).
- Successful login clears the email failure counter.

### Password Policy

- PBKDF2-SHA256 (100,000 iterations) in `src/server/auth/password.ts`.
- User creation/update requires `8–200` characters containing at least **one ASCII letter** and **one digit**.

---

## Authorization & RBAC Matrix

Permissions are server-enforced via `requirePermission(request, permission)` (`src/server/auth/guards.ts`, `src/server/auth/permissions.ts`).

| Permission | Administrator | Supervisor | Viewer |
| --- | :---: | :---: | :---: |
| `tenders:read`, `approvals:read`, `payments:read`, `bankGuarantees:read`, `agreements:read`, `workOrders:read`, `completions:read`, `sites:read`, `supervisors:read`, `dailyUpdates:read`, `documents:read`, `notifications:read`, `reports:read`, `settings:read` | Yes | Yes* | Yes |
| `tenders:write`, `tenders:delete` | Yes | No | No |
| `approvals:decide` | Yes | No | No |
| `payments:write`, `payments:verify`, `payments:delete` | Yes | No | No |
| `bankGuarantees:write`, `bankGuarantees:delete` | Yes | No | No |
| `agreements:write`, `agreements:delete` | Yes | No | No |
| `workOrders:write`, `completions:write`, `dailyUpdates:write`, `documents:write`, `notifications:write` | Yes | Yes* | No |
| `workOrders:delete`, `completions:delete`, `dailyUpdates:delete`, `documents:delete` | Yes | No | No |
| `sites:write`, `sites:delete`, `supervisors:write`, `supervisors:delete` | Yes | No | No |
| `auditLogs:read`, `settings:write`, `users:manage`, `backups:manage`, `migration:run`† | Yes | No | No |

\* **Supervisor scoping:** When `role === "Supervisor"` and `user.supervisorId` is non-null:
- `GET /api/tenders` and `GET /api/dashboard` (tender stats/deadlines/stages) scope tenders to `tenders.supervisorId === user.supervisorId`.
- `GET /api/tenders/[id]` returns `403 FORBIDDEN` if the tender is assigned to a different supervisor.
- `GET /api/daily-updates` scopes rows to `dailyUpdates.supervisorId === user.supervisorId`.
- `POST /api/daily-updates` and `PATCH /api/daily-updates/[id]` reject records belonging to another supervisor (`403 FORBIDDEN`).

† `migration:run` is declared in `ROLE_PERMISSIONS` but currently has no route handler wired to it.

---

## Error Codes

| HTTP | Code | Meaning |
| ---: | --- | --- |
| `400` | `VALIDATION_ERROR` | Zod validation failed (`error.details` contains `error.flatten()`) |
| `400` | `INVALID_JSON` | Request body is not valid JSON |
| `400` | `INVALID_CONTENT_TYPE` | Document upload did not use `multipart/form-data` |
| `400` | `MISSING_FILE` | Multipart form lacked a `file` entry |
| `400` | `EMPTY_FILE` | Uploaded file is 0 bytes |
| `400` | `INVALID_SITE` / `INVALID_SUPERVISOR` / `INVALID_DOCUMENT` / `INVALID_WORK_ORDER` / `INVALID_REFERENCE` | Referenced record does not exist or is soft-deleted in the org |
| `400` | `WORK_ORDER_TENDER_MISMATCH` | Work completion's `workOrderId` belongs to a different tender |
| `400` | `WORK_ORDER_SITE_MISMATCH` | Daily update's `workOrderId` belongs to a work order whose tender site differs from `siteId` |
| `400` | `INVALID_STATUS` | `paymentStatus: "Verified"` sent outside the `/verify` flow |
| `400` | `ALREADY_CLOSED` | Attempted to approve a tender already in `Closed` stage |
| `400` | `SELF_DEACTIVATE` / `SELF_DEMOTE` | Admin attempted to deactivate or demote themselves |
| `401` | `UNAUTHORIZED` | Missing, expired, or inactive session |
| `401` | `INVALID_CREDENTIALS` | Wrong email or password |
| `403` | `FORBIDDEN` | Authenticated user lacks required permission or supervisor assignment |
| `403` | `CSRF_INVALID` | Missing or mismatched `X-CSRF-Token` header |
| `403` | `CSRF_ORIGIN_MISMATCH` | Cross-origin `Origin` / `Referer` header rejected |
| `403` | `ORG_MISMATCH` | Backup restore `sourceOrgId` differs from active org |
| `404` | `NOT_FOUND` | Requested record not found (or soft-deleted / other org) |
| `404` | `TENDER_NOT_FOUND` / `WORK_ORDER_NOT_FOUND` | Referenced parent record not found or inactive |
| `404` | `BINARY_UNAVAILABLE` | Document metadata exists but `objectKey` is null or `uploadStatus !== "ready"` |
| `404` | `OBJECT_MISSING` | Object key missing from R2 (document marked `uploadStatus = "missing"`) |
| `409` | `DUPLICATE_RECORD` | SQLite `UNIQUE` constraint violation |
| `409` | `DUPLICATE_EMAIL` | User email already exists in the organization |
| `409` | `REFERENCE_CONSTRAINT` | SQLite `FOREIGN KEY` constraint violation |
| `409` | `REVISION_CONFLICT` | Optimistic concurrency mismatch (`expectedRevision` stale) |
| `409` | `WORKFLOW_CONFLICT` | Concurrent tender workflow update detected |
| `409` | `WORKFLOW_GATE_BLOCKED` | Prerequisite missing for advancing workflow stage |
| `409` | `WORK_ORDER_IN_USE` | Work order's `tenderId` cannot change while active completions reference it |
| `409` | `DOCUMENT_IN_USE` | Document is linked to an active SD agreement or work order |
| `409` | `AMBIGUOUS_ACCOUNT` | Email matches active users in multiple organizations |
| `413` | `FILE_TOO_LARGE` | File exceeds runtime or org `maxUploadBytes` limit |
| `415` | `UNSUPPORTED_FILE_TYPE` | File extension not in allowed extensions list |
| `429` | `LOGIN_THROTTLED` | Too many failed sign-in attempts |
| `500` | `INTERNAL_ERROR` | Unhandled server error (SQL details never leaked) |
| `502` | `STORAGE_UPLOAD_FAILED` / `STORAGE_DELETE_FAILED` | Cloudflare R2 operation failed |
| `503` | `STORAGE_UNAVAILABLE` | `DOCUMENTS` R2 binding missing |
| `503` | `PUSH_NOT_CONFIGURED` | VAPID env vars not configured |

---

## Pagination, Sorting & Filtering

List endpoints share `paginationQuerySchema` (`src/server/validation/schemas.ts`):

| Query Param | Type | Default | Limits |
| --- | --- | --- | --- |
| `page` | integer | `1` | `>= 1` |
| `pageSize` | integer | `25` (`30` audit-logs, `100` sites/supervisors) | `1..100` |
| `search` | string | `""` | max `200` chars (SQL `LIKE %...%`) |
| `sortBy` | string | `"updatedAt"` | Only applied by `GET /api/tenders` |
| `sortDir` | `"asc" \| "desc"` | `"desc"` | Only applied by `GET /api/tenders` |

Standard paginated response fields inside `data`:

```json
{
  "items": [ ... ],
  "total": 42,
  "page": 1,
  "pageSize": 25,
  "pageCount": 2,
  "hasNextPage": true
}
```

---

## Shared Validation Enums & Rules

Defined in `src/server/validation/schemas.ts` and `src/types/domain.ts`:

- **Role:** `"Administrator" | "Supervisor" | "Viewer"`
- **RecordStatus:** `"Not Started" | "Draft" | "Pending" | "Under Review" | "Approved" | "Rejected" | "Completed" | "On Hold" | "Submitted" | "In Progress" | "Assigned" | "Cancelled"`
- **WorkflowStage (ordered 9-stage lifecycle):**
  1. `"Draft"`
  2. `"Submitted"`
  3. `"Fee / EMD Verification"`
  4. `"Tender Approval"`
  5. `"SD Agreement"`
  6. `"Work Order"`
  7. `"Work Execution"`
  8. `"Work Completion"`
  9. `"Closed"`
- **DocumentCategory:** `"Tender Documents" | "Application Forms" | "Fee Receipts" | "EMD Receipts" | "Approval Letters" | "SD Agreements" | "Work Orders" | "Work Completion Certificates" | "Site Photographs" | "Inspection Reports" | "Other Documents"`
- **Default Upload Limits:** `DEFAULT_MAX_UPLOAD_BYTES = 52428800` (50 MB); `DEFAULT_ALLOWED_EXTENSIONS = ["pdf", "doc", "docx", "xls", "xlsx", "csv", "jpg", "jpeg", "png", "webp", "txt"]`
- **Inline Previewable MIME Types:** `application/pdf`, `image/jpeg`, `image/png`, `image/webp`, `text/plain`, `text/csv`
- **Blocked Rename Extensions:** `html`, `htm`, `svg`, `js`, `mjs`, `cjs`, `php`, `exe`, `sh`, `bat`, `cmd`

---

## Endpoints Overview

| Route | Methods | Auth / Permission | Purpose |
| --- | --- | --- | --- |
| `/api/health` | `GET`, `HEAD` | Public | D1 & R2 readiness check |
| `/api/auth/login` | `POST`, `DELETE` | Public | Sign in (`POST`) / sign out (`DELETE`) |
| `/api/auth/logout` | `POST` | Public (Origin checked) | Sign out & clear cookies |
| `/api/auth/session` | `GET` | Public | Current session & CSRF token |
| `/api/dashboard` | `GET` | `tenders:read` | Aggregated KPIs, deadlines, charts, activity |
| `/api/calendar` | `GET` | `tenders:read` | Derived cross-module calendar events |
| `/api/reports` | `GET` | `reports:read` | Filtered tender report & dept breakdown |
| `/api/tenders` | `GET`, `POST` | `tenders:read` / `tenders:write` | List/filter tenders; create draft or submit |
| `/api/tenders/[id]` | `GET`, `PATCH`, `DELETE` | `tenders:read` / `write` / `delete` | Tender detail + child records; update; soft-delete |
| `/api/tenders/[id]/workflow` | `POST` | `approvals:decide` | Advance/reject/review workflow stage with gates |
| `/api/tenders/bulk-delete` | `POST` | `tenders:delete` | Bulk soft-delete up to 100 tenders |
| `/api/approvals` | `GET` | `approvals:read` | Paginated approval history joined with tenders |
| `/api/bank-guarantees` | `GET`, `POST` | `bankGuarantees:read` / `write` | List/create bank guarantees |
| `/api/bank-guarantees/[id]` | `PATCH`, `DELETE` | `bankGuarantees:write` / `delete` | Update/soft-delete bank guarantee |
| `/api/payments` | `GET`, `POST` | `payments:read` / `write` | List/create Fee & EMD payments |
| `/api/payments/[id]` | `PATCH`, `DELETE` | `payments:write` / `delete` | Update/soft-delete payment |
| `/api/payments/[id]/verify` | `POST` | `payments:verify` | Explicitly verify or reject payment |
| `/api/agreements` | `GET`, `POST` | `agreements:read` / `write` | List/create SD agreements |
| `/api/agreements/[id]` | `PATCH`, `DELETE` | `agreements:write` / `delete` | Update/soft-delete SD agreement |
| `/api/work-orders` | `GET`, `POST` | `workOrders:read` / `write` | List/create work orders |
| `/api/work-orders/[id]` | `PATCH`, `DELETE` | `workOrders:write` / `delete` | Update/soft-delete work order |
| `/api/completions` | `GET`, `POST` | `completions:read` / `write` | List/create work completions |
| `/api/completions/[id]` | `PATCH`, `DELETE` | `completions:write` / `delete` | Update/soft-delete work completion |
| `/api/sites` | `GET`, `POST` | `sites:read` / `write` | List/create sites |
| `/api/sites/[id]` | `PATCH`, `DELETE` | `sites:write` / `delete` | Update/soft-delete site |
| `/api/supervisors` | `GET`, `POST` | `supervisors:read` / `write` | List/create supervisors |
| `/api/supervisors/[id]` | `PATCH`, `DELETE` | `supervisors:write` / `delete` | Update/soft-delete supervisor |
| `/api/daily-updates` | `GET`, `POST` | `dailyUpdates:read` / `write` | List/create daily site updates |
| `/api/daily-updates/[id]` | `PATCH`, `DELETE` | `dailyUpdates:write` / `delete` | Update/soft-delete daily site update |
| `/api/documents` | `GET` | `documents:read` | List documents or check SHA-256 duplicate |
| `/api/documents/upload` | `POST` | `documents:write` | Upload file (`multipart/form-data`) to R2 |
| `/api/documents/[id]` | `GET`, `PATCH`, `DELETE` | `documents:read` / `write` / `delete` | Metadata get, rename, soft-delete + R2 delete |
| `/api/documents/[id]/file` | `GET` | `documents:read` | Stream binary from R2 (`inline` / `attachment`) |
| `/api/notifications` | `GET`, `POST` | `notifications:read` / `write` | List / unread count / mark / regenerate |
| `/api/push/config` | `GET` | Public | Web Push VAPID configuration status |
| `/api/push/subscribe` | `POST`, `DELETE` | `notifications:write` | Save or remove Web Push subscription |
| `/api/audit-logs` | `GET` | `auditLogs:read` | Searchable append-only audit trail |
| `/api/settings` | `GET`, `PATCH` | `settings:read` / `write` | Read/update org settings & org name |
| `/api/users` | `GET`, `POST` | `users:manage` | List/create user accounts |
| `/api/users/[id]` | `PATCH`, `DELETE` | `users:manage` | Update/deactivate user & revoke sessions |
| `/api/backups` | `GET` | `settings:read` | List last 50 backup history records |
| `/api/backups/export` | `GET` | `backups:manage` | Export full org JSON snapshot + checksums |
| `/api/backups/history` | `POST` | `backups:manage` | Record client-assembled backup history row |
| `/api/backups/restore` | `POST` | `backups:manage` | Idempotent bounded-batch restore (max 100/req) |

> **Note:** Only `tenders` and `documents` expose `GET /api/<resource>/[id]`. Other CRUD resources expose collection `GET`/`POST` and item `PATCH`/`DELETE` only.

---

## Endpoint Reference

### Health

#### `GET /api/health`
Public liveness/readiness check. Queries D1 (`SELECT 1 AS ok`) and checks `env.DOCUMENTS` binding presence. Returns **raw JSON** (no envelope).

- **200** (`healthy`) or **503** (`degraded`):
```json
{
  "ok": true,
  "status": "healthy",
  "checks": { "database": "ok", "storage": "ok" },
  "timestamp": "2026-12-26T16:18:31.000Z"
}
```

#### `HEAD /api/health`
Always returns `200` with empty body and `Cache-Control: no-store, no-cache, must-revalidate`.

---

### Authentication

#### `POST /api/auth/login`
Public (Origin checked, login throttled). Verifies credentials, creates D1 session + CSRF token, sets `tf_session` and `tf_csrf` cookies, appends audit log.

- **Body:** `{ "email": "string", "password": "string", "remember": false }`
- **Response `200`:**
  ```json
  {
    "user": { "id": "...", "orgId": "...", "name": "...", "email": "...", "role": "Administrator", "supervisorId": null },
    "csrfToken": "...",
    "expiresAt": "2026-12-27T16:18:31.000Z"
  }
  ```
- **Errors:** `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `403 CSRF_ORIGIN_MISMATCH`, `409 AMBIGUOUS_ACCOUNT`, `429 LOGIN_THROTTLED`.

#### `DELETE /api/auth/login`
Legacy sign-out handler. Destroys active session if present, logs audit event, clears cookies. Returns `{ "signedOut": true }`.

#### `POST /api/auth/logout`
Public (Origin checked). Destroys active session in D1, logs audit event if signed in, clears `tf_session` and `tf_csrf`. Returns `{ "signedOut": true }`.

#### `GET /api/auth/session`
Public. Never returns `401`; falls back to `{ authenticated: false }` on errors. Note: `demoMode` is always `false` when `APP_ENV === "production"`.

- **Response `200` (authenticated):** `{ "authenticated": true, "user": { ... }, "csrfToken": "...", "expiresAt": "...", "demoMode": false }`
- **Response `200` (unauthenticated):** `{ "authenticated": false, "user": null, "csrfToken": null, "demoMode": false }`

---

### Dashboard, Calendar & Reports

#### `GET /api/dashboard`
Permission: `tenders:read`. Tender totals, stage distribution, and deadlines are supervisor-scoped when applicable; approval/payment/work-order/activity aggregates are org-scoped.

- **Response `200`:**
  - `total`, `active`, `overdue`, `totalValue` (INR), `pendingApprovals`
  - `nextDeadlines`: up to 6 upcoming active tenders (`{ id, name, tenderId, deadline, daysLeft }`)
  - `stageDistribution`: `[{ stage, count }]`
  - `paymentSummary`: `{ verifiedCount, pendingCount, rejectedCount, verifiedAmount, pendingAmount }`
  - `workProgress`: `{ total, inProgress, completed, notStarted }`
  - `recentActivity`: latest 8 `AuditLog` entries

#### `GET /api/calendar`
Permission: `tenders:read`. Builds cross-module calendar events from org data via `buildCalendarEvents()`.

- **Response `200`:** `{ "events": CalendarEvent[] }`

#### `GET /api/reports`
Permission: `reports:read`. Returns up to `500` matching tenders ordered by `applicationDate DESC, id DESC`.

- **Query params:** `department`, `status`, `from` (`YYYY-MM-DD`, on `applicationDate`), `to` (`YYYY-MM-DD`, on `applicationDate`).
- **Response `200`:**
  - `items`: `[{ id, tenderId, name, department, siteName, amount, status, applicationDate }]`
  - `summary`: `{ matched, totalAmount, approved, pending }`
  - `byDepartment`: `[{ department, count, value }]`
  - `departments`: sorted distinct departments across org
  - `statuses`: sorted distinct statuses across org
  - `truncated`: `boolean` (`true` if `summary.matched > 500`)

---

### Tenders & Workflow

#### `GET /api/tenders`
Permission: `tenders:read` (supervisor-scoped).

- **Query params:** `page`, `pageSize`, `search` (matches `tenderId`, `tenderNumber`, `name`, `department`, `siteName`, `supervisorName`), `sortBy` (`tenderId | name | department | amount | submissionDeadline | workflowStage | status | siteName | supervisorName | applicationDate | updatedAt`), `sortDir`, `status`, `department`, `stage`, `from`, `to` (date bounds on `applicationDate`).
- **Response `200`:** `{ items: Tender[], total, page, pageSize, pageCount, hasNextPage, departments: string[] }`

#### `POST /api/tenders`
Permission: `tenders:write`. Creates a tender (`Draft` / stage `"Draft"`, or `Submitted` / stage `"Fee / EMD Verification"` when `submit: true`). Atomically inserts audit log.

- **Required body fields:** `tenderId`, `name`, `department`, `category`, `applicationDate`, `submissionDeadline` (`>= applicationDate`), `amount` (`> 0`), `siteName`, `district`.
- **Optional fields:** `tenderNumber`, `referenceNumber`, `organization` (defaults `"Gujarat Public Works Authority"`), `tenderType` (`"Open Tender"`), `description`, `openingDate`, `emdAmount` (`0`), `feeAmount` (`0`), `securityDeposit` (defaults to 5% of `amount`), `validityDays` (`1..3650`, default `120`), `paymentMode` (`"NEFT"`), `financialRemarks`, `siteId` (resolved to active site; fallback looks up by `siteName`), `siteAddress`, `taluka`, `city`, `state` (`"Gujarat"`), `pinCode`, `supervisorId`, `supervisorName`, `siteContact`, `assignedEmployee`, `notes`, `internalRemarks`, `submit`.
- **Response `201`:** `{ item: Tender }`
- **Errors:** `400 INVALID_SITE`, `400 INVALID_SUPERVISOR`, `409 DUPLICATE_RECORD`.

#### `GET /api/tenders/[id]`
Permission: `tenders:read` (returns `403` if assigned to another supervisor). Loads tender and all linked child collections in one D1 batch.

- **Query params:** `includeActivity=1` to populate `activityLogs` (latest 100 audit logs for `recordId = id`; otherwise `[]`).
- **Response `200`:** `{ item, approvals, payments, agreements, workOrders, completions, documents, activityLogs }`

#### `PATCH /api/tenders/[id]`
Permission: `tenders:write`. Uses full `tenderInputSchema` + optional `expectedRevision`.
- **Nullable links:** `siteId` / `supervisorId` accept `null` (or `""`) to clear the link; omitting the field preserves it. Site/supervisor snapshot columns (`siteAddress`, `city`, `state`, `pinCode`, `supervisorName`, `siteContact`) refresh from the linked record and are cleared when the link changes to an ad-hoc value.
- **Workflow invariant:** Editing a progressed tender never resets `status` or `workflowStage`. `submit: true` only promotes a tender currently in `"Draft"` → `"Submitted"` / `"Fee / EMD Verification"`.
- Computes field-level audit diff (`changedFields`) via `appendAuditLog()`.
- **Response `200`:** `{ item: Tender }`
- **Errors:** `404 NOT_FOUND`, `409 REVISION_CONFLICT`.

#### `DELETE /api/tenders/[id]`
Permission: `tenders:delete`. Soft-deletes tender and conditionally inserts audit log.
- **Response `200`:** `{ id, deleted: true }`

#### `POST /api/tenders/bulk-delete`
Permission: `tenders:delete`. Deduplicates IDs, soft-deletes in one D1 batch; audit rows written only for rows actually updated (`WHERE changes() = 1`).
- **Body:** `{ "ids": string[] }` (`1..100` non-empty IDs)
- **Response `200`:** `{ "deletedCount": number }`

#### `POST /api/tenders/[id]/workflow`
Permission: `approvals:decide`. Advances, rejects, or marks `"Under Review"` in a single atomic D1 batch. Approval and audit rows are strictly guarded by `WHERE changes() = 1` / `EXISTS(approval)` so concurrent conflicts write zero phantom history.

- **Body:** `{ "outcome": "Approved" | "Rejected" | "Under Review", "remarks": "string (required)", "supportingDocument"?: "string", "expectedRevision"?: number }`
- **Transition rules:**
  - `outcome !== "Approved"` keeps `workflowStage` unchanged and sets `status = outcome`.
  - `outcome === "Approved"` advances one stage in `workflowOrder`. Resulting `status`: `"Completed"` at `"Closed"`, `"In Progress"` at `"Work Execution"`, otherwise `"Pending"`.
- **Server-enforced approval gates (`409 WORKFLOW_GATE_BLOCKED`):**

| Current Stage | Required Active Record (same `orgId`) |
| --- | --- |
| `Fee / EMD Verification` | ≥ 1 payment with `paymentStatus = "Verified"` |
| `SD Agreement` | ≥ 1 SD agreement with `approvalStatus = "Approved"` |
| `Work Order` | ≥ 1 active work order |
| `Work Completion` | ≥ 1 work completion with `inspectionStatus = "Approved"` |

- **Response `200`:** `{ tender: Tender, approval: Approval }`
- **Errors:** `400 ALREADY_CLOSED`, `404 NOT_FOUND`, `409 WORKFLOW_CONFLICT`, `409 WORKFLOW_GATE_BLOCKED`.

---

### Approvals

#### `GET /api/approvals`
Permission: `approvals:read`. Append-only approval history inner-joined with `tenders` (no N+1 lookups).

- **Query params:** `page`, `pageSize`, `search` (matches `stage`, `changedBy`, `remarks`, `tenders.tenderId`, `tenders.name`).
- **Response `200`:** `{ items: Array<Approval & { tenderCode, tenderName, tenderDbId }>, total, page, pageSize, pageCount, hasNextPage }`

---

### Bank Guarantees

#### `GET /api/bank-guarantees`
Permission: `bankGuarantees:read`.
- **Query params:** `page`, `pageSize`, `status`, `search` (matches `guaranteeId`, `guaranteeNumber`, `tenderName`, `issuingBank`, `applicant`, `beneficiary`).
- **Response `200`:** paginated `{ items: BankGuarantee[], ... }`.

#### `POST /api/bank-guarantees`
Permission: `bankGuarantees:write`.
- **Required fields:** `guaranteeId`, `guaranteeNumber`, `tenderId`, `guaranteeType` (`"Bid Security" | "Performance" | "Advance Payment" | "Retention" | "Mobilization"`), `beneficiary`, `applicant`, `issuingBank`, `bankBranch`, `guaranteeAmount` (`> 0`), `issueDate`, `expiryDate` (`>= issueDate`), `claimExpiryDate` (`>= expiryDate`), `status` (`"Active" | "Expiring Soon" | "Expired" | "Released" | "Cancelled" | "Claimed"`), `confirmationStatus` (`"Pending" | "Confirmed" | "Rejected"`).
- **Optional:** `remarks`.
- **Response `201`:** `{ item: BankGuarantee }`.

#### `PATCH /api/bank-guarantees/[id]`
Permission: `bankGuarantees:write`. Full schema + optional `expectedRevision`. Returns `200 { item }`.

#### `DELETE /api/bank-guarantees/[id]`
Permission: `bankGuarantees:delete`. Soft-delete. Returns `200 { id, deleted: true }`.

---

### Payments (Fee / EMD)

#### `GET /api/payments`
Permission: `payments:read`.
- **Query params:** `page`, `pageSize`, `search` (matches `paymentId`, `tenderName`, `transactionNumber`, `receiptNumber`, `bankName`).
- **Response `200`:** paginated `{ items: Payment[], ... }`.

#### `POST /api/payments`
Permission: `payments:write`. **Cannot self-verify:** `verificationStatus` is forced to `"Pending"` and `verifiedBy` / `verificationDate` to `null`.
- **Required fields:** `paymentId`, `tenderId`, `feeAmount` (`>= 0`), `emdAmount` (`>= 0`, and `feeAmount > 0 || emdAmount > 0`), `paymentType` (`"Tender Fee" | "EMD" | "Combined"`), `paymentMode`, `transactionNumber`, `receiptNumber`, `paymentDate`, `bankName`.
- **Optional:** `paymentStatus` (`"Not Paid" | "Paid" | "Pending Verification" | "Rejected" | "Refunded"`, default `"Pending Verification"`; `"Verified"` is rejected with `400 INVALID_STATUS` — use `/verify`).
- **Response `201`:** `{ item: Payment }`.

#### `PATCH /api/payments/[id]`
Permission: `payments:write`. Full schema + optional `expectedRevision`. Preserves `"Verified"` status if already verified; sending `paymentStatus: "Verified"` for an unverified payment is rejected with `400 INVALID_STATUS` (must use `/verify` to change verification state). Returns `200 { item }`.

#### `DELETE /api/payments/[id]`
Permission: `payments:delete`. Soft-delete. Returns `200 { id, deleted: true }`.

#### `POST /api/payments/[id]/verify`
Permission: `payments:verify`. Atomically sets `paymentStatus` (`"Verified"` or `"Rejected"`), `verificationStatus` (`"Approved"` or `"Rejected"`), `verifiedBy`, `verifiedByUserId`, `verificationDate`, and writes audit log guarded by `WHERE changes() = 1`.
- **Body:** `{ "approved": boolean, "remarks"?: string, "expectedRevision"?: number }`
- **Response `200`:** `{ item: Payment }`
- **Errors:** `404 NOT_FOUND`, `409 REVISION_CONFLICT`.

---

### SD Agreements

#### `GET /api/agreements`
Permission: `agreements:read`. Search matches `agreementId`, `agreementNumber`, `tenderName`, `contractorName`. Returns paginated `{ items: Agreement[], ... }`.

#### `POST /api/agreements`
Permission: `agreements:write`. Validates active `tenderId` and optional active `documentId`.
- **Required fields:** `agreementId`, `tenderId`, `agreementNumber`, `agreementDate`, `securityDeposit` (`>= 0`), `startDate`, `endDate` (`>= startDate`), `contractorName`.
- **Optional:** `approvalStatus` (`RecordStatus`, default `"Pending"`), `remarks`, `documentId`.
- **Response `201`:** `{ item: Agreement }`.

#### `PATCH /api/agreements/[id]`
Permission: `agreements:write`. Full schema + optional `expectedRevision`. Returns `200 { item }`.

#### `DELETE /api/agreements/[id]`
Permission: `agreements:delete`. Soft-delete. Returns `200 { id, deleted: true }`.

---

### Work Orders

#### `GET /api/work-orders`
Permission: `workOrders:read`. Search matches `workOrderId`, `workOrderNumber`, `tenderName`, `siteName`, `contractorName`. Returns paginated `{ items: WorkOrder[], ... }`.

#### `POST /api/work-orders`
Permission: `workOrders:write`. Validates active `tenderId` and optional active `documentId`.
- **Required fields:** `workOrderId`, `workOrderNumber`, `tenderId`, `contractorName`, `orderDate`, `startDate`, `expectedCompletionDate` (`>= startDate`), `amount` (`>= 0`), `description`, `supervisorName`.
- **Optional:** `status` (default `"Not Started"`), `remarks`, `documentId`.
- **Response `201`:** `{ item: WorkOrder }`.

#### `PATCH /api/work-orders/[id]`
Permission: `workOrders:write`. Full schema + optional `expectedRevision`. Changing `tenderId` is rejected with `409 WORK_ORDER_IN_USE` while active work completions reference the work order (would break the completion↔tender consistency rule). Returns `200 { item }`.

#### `DELETE /api/work-orders/[id]`
Permission: `workOrders:delete`. Soft-delete. Returns `200 { id, deleted: true }`.

---

### Work Completions

#### `GET /api/completions`
Permission: `completions:read`. Search matches `completionId`, `certificateNumber`, `siteName`, `workOrderId`. Returns paginated `{ items: WorkCompletion[], ... }`.

#### `POST /api/completions`
Permission: `completions:write`. Validates active `tenderId`, active `workOrderId`, and verifies `workOrder.tenderId === tender.id` (`400 WORK_ORDER_TENDER_MISMATCH`).
- **Required fields:** `completionId`, `tenderId`, `workOrderId`, `workStartDate`, `actualCompletionDate` (`>= workStartDate`), `approvedAmount` (`>= 0`), `description`, `inspectionDate`, `certificateNumber`, `certificateDate`.
- **Optional:** `inspectionStatus` (default `"Pending"`), `status` (default `"Under Review"`), `remarks`.
- **Response `201`:** `{ item: WorkCompletion }`.

#### `PATCH /api/completions/[id]`
Permission: `completions:write`. Same FK & cross-tender check + optional `expectedRevision`. Returns `200 { item }`.

#### `DELETE /api/completions/[id]`
Permission: `completions:delete`. Soft-delete. Returns `200 { id, deleted: true }`.

---

### Sites

#### `GET /api/sites`
Permission: `sites:read`. Default `pageSize=100`. Search matches `siteId`, `name`, `department`, `district`, `city`. Returns paginated `{ items: Site[], ... }`.

#### `POST /api/sites`
Permission: `sites:write`.
- **Required fields:** `siteId`, `name`, `department`, `address`, `district`, `city`, `pinCode`.
- **Optional:** `taluka`, `state` (default `"Gujarat"`), `description`, `status` (default `"Approved"`).
- **Response `201`:** `{ item: Site }`.

#### `PATCH /api/sites/[id]`
Permission: `sites:write`. Full schema + optional `expectedRevision`. Returns `200 { item }`.

#### `DELETE /api/sites/[id]`
Permission: `sites:delete`. Soft-delete. Returns `200 { id, deleted: true }`.

---

### Supervisors

#### `GET /api/supervisors`
Permission: `supervisors:read`. Default `pageSize=100`. Search matches `supervisorId`, `name`, `email`, `mobile`, `designation`. Returns paginated `{ items: Supervisor[], ... }`.

#### `POST /api/supervisors`
Permission: `supervisors:write`. Validates optional active `assignedSiteId`.
- **Required fields:** `supervisorId`, `name`, `mobile` (exact 10 digits `/^\d{10}$/`), `email`, `designation`, `joiningDate`.
- **Optional:** `assignedSiteId`, `status` (default `"Approved"`), `remarks`.
- **Response `201`:** `{ item: Supervisor }`.

#### `PATCH /api/supervisors/[id]`
Permission: `supervisors:write`. Full schema + optional `expectedRevision`. Returns `200 { item }`.

#### `DELETE /api/supervisors/[id]`
Permission: `supervisors:delete`. Soft-delete. Returns `200 { id, deleted: true }`.

---

### Supervisor Daily Updates

#### `GET /api/daily-updates`
Permission: `dailyUpdates:read` (supervisor-scoped when applicable).
- **Query params:** `page`, `pageSize`, `date` (`YYYY-MM-DD`), `siteId`, `supervisorId` (ignored for scoped supervisors), `search` (matches `reportId`, `siteName`, `supervisorName`, `workCompleted`, `issues`).
- **Order:** `reportDate DESC, createdAt DESC, id DESC`.
- **Response `200`:** paginated `{ items: SupervisorDailyUpdate[], ... }`.

#### `POST /api/daily-updates`
Permission: `dailyUpdates:write`. Scoped supervisors may only submit under their own `supervisorId`. Validates active `supervisorId`, `siteId`, and optional `workOrderId`. When `workOrderId` is set, the work order's tender site must match `siteId` — compared via `tenders.site_id`, falling back to `tenders.site_name` vs `sites.name` for ad-hoc sites (`400 WORK_ORDER_SITE_MISMATCH`). Auto-generates `reportId` (`SUP-DAY-...`) if omitted.
- **Required fields:** `reportDate`, `supervisorId`, `siteId`, `workCompleted`, `progressPercent` (`0..100` int), `workersPresent` (`0..100000` int).
- **Optional:** `reportId`, `workOrderId`, `materialsUsed`, `issues`, `nextDayPlan`, `safetyIncidents` (`0..10000`, default `0`), `status` (`"On Track" | "Delayed" | "Blocked"`, default `"On Track"`).
- **Response `201`:** `{ item: SupervisorDailyUpdate }`.

#### `PATCH /api/daily-updates/[id]`
Permission: `dailyUpdates:write`. Scoped supervisors may only edit their own records and cannot reassign `supervisorId` to another supervisor (`403 FORBIDDEN`). Same work-order↔site consistency check as POST (`400 WORK_ORDER_SITE_MISMATCH`). Full schema + optional `expectedRevision`. Returns `200 { item }`.

#### `DELETE /api/daily-updates/[id]`
Permission: `dailyUpdates:delete`. Soft-delete. Returns `200 { id, deleted: true }`.

---

### Documents (R2)

#### `GET /api/documents`
Permission: `documents:read`.
- **Duplicate check mode:** Passing `?sha256=<hex>` short-circuits and returns `{ "duplicate": { id, title, fileName, documentId } | null }`.
- **List mode query params:** `page`, `pageSize`, `category`, `uploadStatus` (`"pending" | "uploading" | "ready" | "failed" | "missing"`), `tenderId`, `search` (matches `documentId`, `title`, `fileName`, `originalFileName`).
- **Response `200`:** `{ items: ManagedDocument[], total, totalBytes, page, pageSize, pageCount, hasNextPage }`

#### `POST /api/documents/upload`
Permission: `documents:write`. Uploads binary to private R2 using an explicit D1 state machine (`uploading` → `ready` or `failed`) so no DB transaction spans R2 I/O.

- **Content-Type:** `multipart/form-data`
- **Form fields:**
  - `file` *(required)*: file binary (`> 0` bytes, `<= min(env MAX_UPLOAD_BYTES, org maxUploadBytes)`, extension allowed)
  - `category`: `DocumentCategory` (invalid values fall back to `"Other Documents"`)
  - `title`: defaults to `file.name`
  - `description`: optional
  - `tenderId`: optional active tender ID (verified in org)
  - `source`: `"Upload"` (default) or `"Generated"`
  - `documentId`: optional business ID (auto-generated `DOC-...`)
  - `legacyId`: optional explicit row `id` (defaults to UUID)
- **R2 object key format:** `documents/<orgId>/<YYYY>/<MM>/<documentId>-<sanitizedFileName>`
- **Response `201`:** `{ item: ManagedDocument, duplicate: { id, documentId, fileName, title } | null }` (duplicates are reported as a warning without blocking upload).
- **Errors:** `400 INVALID_CONTENT_TYPE | MISSING_FILE | EMPTY_FILE`, `404 TENDER_NOT_FOUND`, `413 FILE_TOO_LARGE`, `415 UNSUPPORTED_FILE_TYPE`, `502 STORAGE_UPLOAD_FAILED`, `503 STORAGE_UNAVAILABLE`.

#### `GET /api/documents/[id]`
Permission: `documents:read`. Returns `{ item: ManagedDocument }` (metadata only).

#### `PATCH /api/documents/[id]`
Permission: `documents:write`. Renames metadata in D1 without copying/moving the R2 object.
- **Body:** `{ "title": "string", "fileName": "string (safe extension)", "description"?: "string", "category"?: DocumentCategory }`
- **Response `200`:** `{ item: ManagedDocument }`

#### `DELETE /api/documents/[id]`
Permission: `documents:delete`. Rejects with `409 DOCUMENT_IN_USE` while an active SD agreement or work order references the document (unlink it first). Otherwise transitions `deleteStatus` to `"pending_delete"`, deletes the R2 object if no other active document shares `objectKey`, then sets `deletedAt` and `deleteStatus = "deleted"`.
- **Response `200`:** `{ id, deleted: true, r2Deleted: boolean }`
- **Errors:** `404 NOT_FOUND`, `409 DOCUMENT_IN_USE`, `502 STORAGE_DELETE_FAILED` (row remains `pending_delete` for cleanup).

#### `GET /api/documents/[id]/file`
Permission: `documents:read`. Streams the binary directly from R2 (`object.body`).
- **Query params:** `download=1` forces `Content-Disposition: attachment`; otherwise inline-previewable MIME types use `inline`.
- **Response headers:** `Content-Type`, `Content-Disposition` (RFC 5987 safe), `Content-Length`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store, max-age=0`, `X-Request-Id`, `X-Content-SHA256` (if recorded).
- **Errors:** `404 NOT_FOUND | BINARY_UNAVAILABLE | OBJECT_MISSING`, `503 STORAGE_UNAVAILABLE`.

---

### Notifications

#### `GET /api/notifications`
Permission: `notifications:read`.
- **Visibility:** broadcast rows (`user_id` null) are returned to every org user; targeted rows (`user_id` set) only to that user.
- **Read state:** per-user via `notification_user_state`, falling back to the legacy `notifications.read` flag when the user has no state row. `read` in each item and `unreadCount` reflect the requesting user only.
- **Count-only mode (`?countOnly=1`):** `{ "unreadCount": number }`.
- **Full mode:** `{ "items": Notification[], "unreadCount": number }` (latest 200 rows).

#### `POST /api/notifications`
Permission: `notifications:read` for `mark` / `markAllRead` (any role may update its own read state); `notifications:write` required for `regenerate`. Discriminated union body on `action`:
- `{ "action": "mark", "id": "string", "read": boolean }` — upserts the caller's `notification_user_state` row (`404` if the notification is not visible to the caller).
- `{ "action": "markAllRead" }` — inserts read-state rows for all of the caller's visible unread notifications in one statement.
- `{ "action": "regenerate" }` — recomputes calendar-based broadcast notifications and batch-upserts in chunks of 50 (does not touch per-user read state).
- **Response `200`:** `{ "unreadCount": number }`

---

### Web Push (VAPID)

#### `GET /api/push/config`
Public. Returns **raw JSON** (no envelope) without exposing `VAPID_PRIVATE_KEY`:
```json
{
  "configured": false,
  "publicKey": undefined,
  "message": "Remote Web Push is not configured ..."
}
```

#### `POST /api/push/subscribe`
Permission: `notifications:write`. Returns `503 PUSH_NOT_CONFIGURED` if VAPID keys are unset. Upserts subscription keyed by `endpoint`.
- **Body:** `{ "endpoint": "https://...", "expirationTime"?: number | null, "keys": { "p256dh": "string (>=10)", "auth": "string (>=6)" }, "categories"?: Record<string, boolean> }`
- **Response `201`:** `{ "subscribed": true }`

#### `DELETE /api/push/subscribe`
Permission: `notifications:write`. Deletes subscription matching `endpoint` for the current user & org.
- **Body:** `{ "endpoint"?: "string" }`
- **Response `200`:** `{ "unsubscribed": true }`

---

### Audit Logs

#### `GET /api/audit-logs`
Permission: `auditLogs:read`. Append-only trail ordered by `createdAt DESC, id DESC`. Default `pageSize=30`.
- **Query params:** `page`, `pageSize`, `search` (matches `action`, `module`, `description`, `user`, `recordId`).
- **Response `200`:** paginated `{ items: AuditLog[], ... }`.

---

### Settings

#### `GET /api/settings`
Permission: `settings:read`. Merges org settings stored under key `org_app_settings` with defaults and `organizations.name`.
- **Response `200`:**
  ```json
  {
    "organizationName": "Gujarat Public Works Authority",
    "autoBackupEnabled": false,
    "autoBackupIntervalMinutes": 60,
    "autoSyncEnabled": false,
    "maxUploadBytes": 52428800,
    "allowedExtensions": ["pdf", "doc", "docx", "xls", "xlsx", "csv", "jpg", "jpeg", "png", "webp", "txt"],
    "schemaVersion": 6
  }
  ```

#### `PATCH /api/settings`
Permission: `settings:write`. Updates `organizations.name` (when `organizationName` provided) and merges remaining keys into `org_app_settings`.
- **Body (all optional):** `autoBackupEnabled`, `autoBackupIntervalMinutes` (`15..1440`), `autoSyncEnabled`, `maxUploadBytes` (`1 MB..100 MB`), `allowedExtensions` (max 40 entries, 1..12 chars each), `organizationName` (`2..200` chars).
- **Response `200`:** `{ "settings": { ... } }` (contains the stored JSON object without `organizationName`).

---

### Users & Roles

#### `GET /api/users`
Permission: `users:manage`. Lists all users in the org ordered by `createdAt DESC` (`passwordHash` is never returned).
- **Response `200`:** `{ "items": Array<{ id, orgId, name, email, role, isActive, supervisorId, lastLoginAt, createdAt, updatedAt }> }`

#### `POST /api/users`
Permission: `users:manage`. Creates user with PBKDF2-SHA256 hash and atomic audit log.
- **Body:** `{ "name", "email", "password" (8+, letter + digit), "role", "supervisorId"?, "isActive"?: true }`
- **Response `201`:** `{ "user": { id, orgId, name, email, role, isActive, supervisorId, createdAt, updatedAt } }`
- **Errors:** `409 DUPLICATE_EMAIL`, `400 INVALID_SUPERVISOR` (`supervisorId` must reference an active supervisor in the same org).

#### `PATCH /api/users/[id]`
Permission: `users:manage`. Revokes all active sessions if `isActive === false`, `password` changed, or `role` changed.
- **Body (all optional):** `name`, `role`, `isActive`, `supervisorId`, `password`.
- **Self-protection:** `400 SELF_DEACTIVATE` / `400 SELF_DEMOTE`.
- **Errors:** `400 INVALID_SUPERVISOR` (`supervisorId` must reference an active supervisor in the same org).
- **Response `200`:** `{ id, updatedAt }`

#### `DELETE /api/users/[id]`
Permission: `users:manage`. Soft-deactivates user (`isActive = false`) and revokes all active sessions (cannot deactivate self).
- **Response `200`:** `{ id, deactivated: true }`

---

### Backups & Restore

#### `GET /api/backups`
Permission: `settings:read`. Lists the latest 50 rows from `backup_history` ordered by `createdAt DESC`.
- **Response `200`:** `{ "items": BackupHistoryRow[] }`

#### `GET /api/backups/export`
Permission: `backups:manage`. Snapshots all 13 org collections in a single D1 batch, computes per-collection SHA-256 checksums, logs a `backup_history` entry (`kind: "local-zip"`), and returns the snapshot for client-side ZIP assembly.
- **Response `200`:** `{ backupId, orgId, exportedAt, schemaVersion, appVersion, collectionChecksums, collections }`

#### `POST /api/backups/history`
Permission: `backups:manage`. Records a backup history row (`onConflictDoNothing`).
- **Body:** `{ "backupId", "kind", "fileName", "sizeBytes"?: 0, "sha256"?: "", "recordCount"?: 0, "attachmentCount"?: 0, "schemaVersion"?: 6, "notes"?: string, "status"?: "completed" | "failed" | "in_progress" }`
- **Response `201`:** `{ "id": "..." }`

#### `POST /api/backups/restore`
Permission: `backups:manage`. Idempotent, resumable, bounded-batch restore supporting v1–v5 archives. Rejects cross-org archives (`403 ORG_MISMATCH`). Processes chunks of 25 records in D1 batches with automatic per-record fallback on constraint errors, tracking progress in `migration_imports`.
- **Body:**
  - `batchId`: string (`1..120`)
  - `entityType`: `"sites" | "supervisors" | "tenders" | "approvals" | "bankGuarantees" | "payments" | "agreements" | "workOrders" | "completions" | "dailyUpdates"`
  - `schemaVersion`?: integer (`1..6`)
  - `sourceOrgId`?: string
  - `mode`: `"skip-existing"` (default) or `"merge"`
  - `records`: array of objects (max **100** per request)
- **Response `200`:** `{ batchId, entityType, imported, skipped, errors: Array<{ recordId, message }> }`

---

## Browser Client & Verification Scripts

- **Typed Browser Client:** [`src/lib/api/client.ts`](./src/lib/api/client.ts) exports `apiGet`, `apiPost`, `apiPatch`, `apiDelete`, `apiFetch`, `setCsrfToken`, `getCsrfToken`, and `ApiClientError`. It sends `credentials: "same-origin"`, attaches `X-CSRF-Token` on mutations, sets `Content-Type: application/json` for non-`FormData` bodies, and redirects to `/login?from=<path>` on `401` (unless `skipAuthRedirect: true`).
- **API Smoke & Contract Tests** (run against a live server on `BASE_URL`, default `http://localhost:3000`):
  ```bash
  BASE_URL=http://localhost:3000 node scripts/qa-api-smoke.mjs
  BASE_URL=http://localhost:3000 node scripts/verify-api-contracts.mjs
  ```
