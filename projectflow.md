# TenderFlow — Project Flow & Architecture

TenderFlow is a full-stack Progressive Web App for managing the complete lifecycle of government tenders, site supervision, payments, agreements, work orders, completions, documents, reporting, backups, and optional Google Drive synchronization.

This document explains what the project does, how the pieces fit together, where data lives, which API routes power each feature, and how offline/PWA, migration, and backup flows work.

---

## 1. Project at a Glance

| Area | Current implementation |
| --- | --- |
| Application | Next.js 15 App Router + React 19 single-page dashboard |
| Runtime | Cloudflare Workers via `@opennextjs/cloudflare` / OpenNext |
| Primary database | Cloudflare D1 (SQLite) through Drizzle ORM |
| File storage | Private Cloudflare R2 bucket bound as `DOCUMENTS` |
| Authentication | Server-side D1 sessions, PBKDF2 password hashes, CSRF tokens, role-based permissions |
| Local browser storage | IndexedDB via Dexie for local artifacts, migration scanning, backup/restore, sync queue, and conflict records |
| Optional cloud sync | Google Drive OAuth, Drive folders, `appDataFolder` delta sync, ZIP backups |
| PWA | Web App Manifest, native Service Worker, install prompt, offline shell, Web Push support |
| Package version | `tenderflow-next` v2.0.0, schema version 4, Dexie app version 2.0.0 |

### Main business domains

- Tender register and 9-stage approval workflow
- Bank guarantees
- Fee / EMD payments and verification
- Security-deposit agreements
- Work orders and work completion inspections
- Project sites and supervisors
- Supervisor daily site updates
- Document center with R2 storage and generated documents
- Approvals, notifications, deadlines calendar, reports, and audit logs
- User administration and role management
- Cloud backup/restore and legacy migration
- Google Drive sync and conflict resolution
- PWA installation, offline shell, storage management, and push notifications

---

## 2. High-Level Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser / Installed PWA"]
        UI["Next.js React UI<br/>Dashboard, modules, settings"]
        SW["Service Worker<br/>public/sw.js v4.1.0"]
        IDB["IndexedDB / Dexie<br/>tenderflow_database"]
        LS["localStorage<br/>theme, device id, prefs"]
    end

    subgraph Worker["Cloudflare Worker / OpenNext"]
        APP["Next.js App Router<br/>pages + API routes"]
        AUTH["Auth & guards<br/>session, CSRF, RBAC, throttle"]
        API["REST API routes<br/>/api/*"]
        SVC["Services<br/>audit, calendar, storage"]
    end

    subgraph Cloudflare["Cloudflare bindings"]
        D1[("D1 database<br/>tenderflow-db-dev / tenderflow-prod")]
        R2[("R2 bucket<br/>tenderflow-documents")]
    end

    subgraph Google["Optional Google integration"]
        GAuth["Google OAuth<br/>accounts.google.com"]
        Drive["Google Drive<br/>user folders + appDataFolder"]
    end

    UI -->|"same-origin fetch + cookies + CSRF"| API
    UI --> SW
    SW -->|"cache-first / network-first / SWR"| UI
    UI --> IDB
    UI --> LS
    API --> AUTH
    API --> SVC
    SVC --> D1
    SVC --> R2
    API -->|"OAuth start/callback/token"| GAuth
    UI -->|"Drive API calls using access token"| Drive
    IDB -->|"queue, backup, delta sync"| Drive
    Drive -->|"ZIP backups / sync deltas"| IDB
```

### Important architectural distinction

- **Primary online application data** is stored in Cloudflare D1 and module views call authenticated `/api/*` endpoints.
- **IndexedDB/Dexie** stores local artifacts needed for offline shell features, legacy migration scanning, local ZIP backups, sync queues, sync conflicts, and Google Drive delta sync.
- **R2** stores uploaded/generated document binaries behind private object keys.
- **Google Drive** is optional and does not replace D1/R2 as the source of truth.

---

## 3. Technology Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 15.5.31, React 19.1.1, TypeScript strict mode |
| Styling/UI | Tailwind CSS v4, Radix UI primitives, lucide-react icons, custom app shell |
| State | Zustand stores (`useAppStore`, `usePwaStore`, `useSyncStore`) |
| Forms/validation | React Hook Form + Zod |
| Tables | TanStack Table |
| Server ORM | Drizzle ORM over D1/SQLite |
| Local DB | Dexie 4.4.7 over IndexedDB |
| Documents/export | jsPDF, docx, xlsx, jszip |
| Auth primitives | Web Crypto PBKDF2-SHA256, SHA-256 session token hashes, AES-256-GCM for Google OAuth session cookie |
| Cloudflare | Wrangler, OpenNext Cloudflare, D1, R2, Workers runtime |
| Tests/tooling | Vitest, Playwright-core smoke script, ESLint, TypeScript |

Key configuration files:

- `wrangler.jsonc` — Cloudflare environments, D1/R2 bindings, assets, observability
- `next.config.ts` — security headers, CSP, image config, OpenNext dev integration
- `open-next.config.ts` — intentionally avoids caching dynamic authenticated views in ISR
- `drizzle.config.ts` — Drizzle schema/migration configuration
- `src/db/schema/*.ts` — D1 schema definitions
- `src/lib/db/*.ts` — Dexie local database, schema, repositories, migrations

---

## 4. Repository Layout

```text
tenderflow-next/
├── src/
│   ├── app/
│   │   ├── (auth)/login/                 # Login page
│   │   ├── (dashboard)/                  # Authenticated module pages
│   │   │   ├── dashboard/
│   │   │   ├── tenders/                  # list, new, [id], [id]/edit
│   │   │   ├── approvals/
│   │   │   ├── bank-guarantees/
│   │   │   ├── payments/
│   │   │   ├── sd-agreements/
│   │   │   ├── work-orders/
│   │   │   ├── work-completion/
│   │   │   ├── sites/
│   │   │   ├── supervisors/
│   │   │   ├── supervisor-updates/
│   │   │   ├── documents/
│   │   │   ├── calendar/
│   │   │   ├── reports/
│   │   │   ├── notifications/
│   │   │   ├── audit-logs/
│   │   │   └── settings/                 # users, cloud, migration, pwa
│   │   ├── api/                          # Route handlers for all backend operations
│   │   ├── offline/                      # Offline fallback page
│   │   └── page.tsx                      # redirects to /dashboard
│   ├── components/                       # shared UI, layout, forms, loading states
│   ├── features/                         # feature views by module
│   ├── hooks/                            # API-backed data hooks
│   ├── lib/
│   │   ├── api/                          # typed browser API client
│   │   ├── backup/                       # ZIP backup creation/verification/restore
│   │   ├── db/                           # Dexie database, repositories, migrations
│   │   ├── google-drive/                 # OAuth, client, folders, upload/download, sync backup
│   │   ├── pwa/                          # connectivity, storage, notifications
│   │   ├── storage/                      # file validation and local blob helpers
│   │   └── sync/                         # queue, retry, sync engine, conflicts
│   ├── server/
│   │   ├── auth/                         # session, CSRF, guards, permissions, password, throttle
│   │   ├── cloudflare/                   # env/runtime helpers
│   │   ├── http/                         # API response/error helpers
│   │   ├── repositories/                 # D1 row → domain mappers
│   │   ├── services/                     # audit + calendar data services
│   │   ├── storage/                      # R2 helpers
│   │   └── validation/                   # Zod schemas
│   ├── db/schema/                        # Drizzle D1 tables
│   ├── store/                            # Zustand stores
│   ├── types/                            # shared domain/sync types
│   └── utils/                            # export, calendar, money, crypto, format helpers
├── public/
│   ├── sw.js                             # Service Worker v4.1.0
│   └── manifest.webmanifest              # PWA manifest
├── docs/                                 # deployment, sync, backup, PWA, parity docs
├── scripts/seed-d1.mjs                   # D1 seed/bootstrap script
└── tests/                                # smoke/e2e helpers
```

---

## 5. Application Boot & Authentication Flow

### 5.1 Browser boot

1. User opens `/` → redirected to `/dashboard`.
2. `AppShell` hydrates `useAppStore`.
3. Client calls `GET /api/auth/session`.
4. Server validates the `tf_session` cookie and returns:
   - `authenticated`
   - `user`
   - `csrfToken`
   - `demoMode`
5. If unauthenticated, the shell redirects to `/login?from=<current path>`.
6. If authenticated, the app loads unread notification count and organization settings, then renders module pages.

### 5.2 Login

`POST /api/auth/login` performs:

1. Same-origin check via `Origin`/`Referer`.
2. Zod validation of email/password/remember.
3. Login throttle check against `login_attempts`.
4. User lookup by email.
5. Demo account block when running in production.
6. PBKDF2-SHA256 password verification.
7. Session creation in D1 `sessions` table.
8. Audit log entry for sign-in.
9. Response sets:
   - `tf_session` — httpOnly session cookie
   - `tf_csrf` — readable CSRF cookie used by the browser client

Sessions:

- Standard session: 24 hours
- Remember-me session: 30 days
- Session token is stored only as a SHA-256 hash in D1
- Session contains a CSRF token and expiry metadata
- Logout clears cookies and destroys the session

### 5.3 Request protection

All API routes are dynamic (`force-dynamic`) and follow this pattern:

```text
Request
  → same-origin / CSRF validation for mutations
  → session lookup from tf_session cookie
  → role permission check, e.g. tenders:write
  → Zod input validation
  → org-scoped D1 query/mutation
  → audit log for important changes
  → standardized JSON envelope { ok, data } or { ok:false, error }
```

RBAC permissions are centralized in `src/server/auth/permissions.ts`.

| Role | Capability summary |
| --- | --- |
| Administrator | Full access: create/edit/delete all modules, approve workflow stages, verify payments, manage users, settings, backups, migration, documents, audit logs, reports |
| Supervisor | Read most modules; write work orders, completions, daily updates, documents, notifications; scoped to assigned supervisor records where enforced |
| Viewer | Read-only access to tenders, approvals, payments, guarantees, agreements, work orders, completions, sites, supervisors, updates, documents, notifications, reports, settings |

Supervisor scoping is enforced on tenders and daily updates: a Supervisor can only see or create records tied to their `supervisorId`.

---

## 6. Main User Flows

### 6.1 Tender lifecycle

```mermaid
flowchart TD
    A["Create tender draft<br/>/tenders/new"] --> B{"Submit?"}
    B -->|"No"| C["Draft"]
    B -->|"Yes"| D["Submitted"]
    D --> E["Fee / EMD Verification"]
    E --> F{"Payment verified?<br/>payments.paymentStatus = Verified"}
    F -->|"No"| E
    F -->|"Yes"| G["Tender Approval"]
    G --> H{"Approved?"}
    H -->|"Rejected / Under Review"| G
    H -->|"Approved"| I["SD Agreement"]
    I --> J{"Approved SD agreement exists?"}
    J -->|"No"| I
    J -->|"Yes"| K["Work Order"]
    K --> L{"Work order exists?"}
    L -->|"No"| K
    L -->|"Yes"| M["Work Execution"]
    M --> N["Work Completion"]
    N --> O{"Approved inspection exists?"}
    O -->|"No"| N
    O -->|"Yes"| P["Closed / Completed"]
```

Workflow stages:

```text
Draft
→ Submitted
→ Fee / EMD Verification
→ Tender Approval
→ SD Agreement
→ Work Order
→ Work Execution
→ Work Completion
→ Closed
```

Workflow endpoint:

- `POST /api/tenders/[id]/workflow`
- Requires `approvals:decide`
- Accepts `Approved`, `Rejected`, or `Under Review`
- Supports `expectedRevision` optimistic concurrency
- Enforces stage gates server-side:
  - Fee/EMD stage requires a verified payment
  - SD Agreement stage requires an approved agreement
  - Work Order stage requires a work order
  - Work Completion stage requires an approved inspection
- Updates tender status/stage, inserts an approval history row, and writes an audit log in one atomic D1 batch

Important invariants:

- Editing a progressed tender does **not** reset `status` or `workflowStage`.
- Only a Draft tender can transition to `Submitted` through the normal PATCH submit path.
- Soft-deleted records are excluded with `deletedAt IS NULL`.
- Most mutable records use integer `revision`; mismatched `expectedRevision` returns `409 REVISION_CONFLICT` or `WORKFLOW_CONFLICT`.

### 6.2 Tender register

Pages:

- `/tenders` — searchable/filterable/paginated register
- `/tenders/new` — create draft or submit tender
- `/tenders/[id]` — tender detail with approvals, payments, agreements, work orders, completions, documents, optional activity
- `/tenders/[id]/edit` — edit tender

API:

- `GET /api/tenders` — paginated list, search, status/department/stage/date filters, sort options, supervisor scoping
- `POST /api/tenders` — create tender; duplicate `tenderId` returns `409 DUPLICATE_TENDER_ID`
- `GET /api/tenders/[id]` — aggregate tender detail; optional `includeActivity=1`
- `PATCH /api/tenders/[id]` — update tender with revision check
- `DELETE /api/tenders/[id]` — soft delete
- `POST /api/tenders/bulk-delete` — bulk soft delete up to 100 IDs

Notable create behavior:

- Resolves site and supervisor names/details from D1 when IDs are provided.
- `securityDeposit` defaults to 5% of tender amount when omitted.
- Monetary values are converted from rupees to integer paise before storage.

### 6.3 Operational modules

These modules use the shared record-module pattern:

- List endpoint with pagination/search/filters
- Create endpoint
- Update/delete endpoints by record ID
- Zod validation
- Permission checks
- Soft delete through `deletedAt`
- Audit logging on mutations
- Revision checks where supported

| Module | Page | Main API | Core purpose |
| --- | --- | --- | --- |
| Bank Guarantees | `/bank-guarantees` | `/api/bank-guarantees` | Track guarantee IDs/numbers, bank, beneficiary, applicant, amount, issue/expiry/claim dates, status, confirmation |
| Payments | `/payments` | `/api/payments`, `/api/payments/[id]/verify` | Record tender fee/EMD payments; separate verification action marks Verified/Rejected |
| SD Agreements | `/sd-agreements` | `/api/agreements` | Track security-deposit agreements, contractor, dates, approval status |
| Work Orders | `/work-orders` | `/api/work-orders` | Create and track work orders, contractor, dates, amount, supervisor, status |
| Work Completion | `/work-completion` | `/api/completions` | Record inspection, certificate, approved amount, completion status |
| Sites | `/sites` | `/api/sites` | Maintain project site master data |
| Supervisors | `/supervisors` | `/api/supervisors` | Maintain supervisor profiles and site assignments |
| Daily Updates | `/supervisor-updates` | `/api/daily-updates` | Supervisor field reports: progress, workers, materials, issues, next-day plan, safety incidents |

Payment verification is deliberately separate:

- `POST /api/payments` always creates `verificationStatus: "Pending"`.
- `PATCH /api/payments/[id]` preserves verified state.
- `POST /api/payments/[id]/verify` requires `payments:verify` and sets `paymentStatus` to Verified/Rejected, `verificationStatus` to Approved/Rejected, plus verifier/date.

### 6.4 Approvals, notifications, calendar, reports, audit

| Feature | Page | API | What it does |
| --- | --- | --- | --- |
| Approvals | `/approvals` | `GET /api/approvals` | Lists append-only approval history joined with tender code/name |
| Notifications | `/notifications` | `GET/POST /api/notifications` | Lists org notifications, mark read/all, regenerate calendar notifications |
| Deadline Calendar | `/calendar` | `GET /api/calendar` | Builds calendar events from tenders, payments, agreements, work orders, completions, daily updates |
| Reports | `/reports` | `GET /api/reports` | Filtered tender report by department/status/date; totals, department breakdown; CSV/XLSX/PDF/print exports |
| Dashboard | `/dashboard` | `GET /api/dashboard` | KPIs, overdue/active counts, total value, pending approvals, deadlines, stage distribution, payment summary, work progress, recent audit activity |
| Audit Logs | `/audit-logs` | `GET /api/audit-logs` | Paginated/searchable audit trail |

Calendar event types include:

- Tender Deadline
- Tender Opening
- Payment
- Agreement start/end
- Work Order start/due
- Work Completion inspection
- Supervisor Update

Notifications are generated from overdue/due-soon calendar events and can be manually marked read or regenerated.

### 6.5 Document Center

Page: `/documents`

Features:

- Register/search/filter documents by category, upload status, tender, and sync state
- Pagination at 25 records per page
- Upload files through `POST /api/documents/upload`
- Preview PDF/images inline and text/CSV as text
- Download through `GET /api/documents/[id]/file?download=1`
- Rename metadata through `PATCH /api/documents/[id]`
- Delete through `DELETE /api/documents/[id]` — Administrator only in UI, API requires `documents:delete`
- Generate draft documents from tender data and save them into the document center

Upload pipeline:

```mermaid
sequenceDiagram
    participant U as Browser
    participant API as /api/documents/upload
    participant D1 as Cloudflare D1
    participant R2 as Cloudflare R2

    U->>API: multipart file + metadata
    API->>API: validate size, extension, category
    API->>API: SHA-256 hash file bytes
    API->>D1: insert document row uploadStatus=uploading
    API->>R2: put object under org/date/document key
    alt R2 succeeds
        API->>D1: update uploadStatus=ready
        API-->>U: document metadata + duplicate warning if SHA-256 exists
    else R2 fails
        API->>D1: update uploadStatus=failed
        API-->>U: STORAGE_UPLOAD_FAILED
    end
```

Storage details:

- Object keys look like `documents/<org>/<YYYY>/<MM>/<document-id>-<safe-file-name>`.
- Metadata stores `objectKey`, `sha256`, MIME type, size, category, source, upload/delete status.
- Upload is marked `ready` only after R2 succeeds.
- File downloads stream the R2 object body directly; they are not buffered fully in Worker memory.
- Responses use `Cache-Control: private, no-store` and safe `Content-Disposition`.
- Inline preview is limited to PDF, JPEG, PNG, WebP, plain text, and CSV.
- Delete first marks `deleteStatus=pending_delete`, removes the unique R2 object when no other document references it, then soft-deletes the D1 row.

Document categories:

```text
Tender Documents
Application Forms
Fee Receipts
EMD Receipts
Approval Letters
SD Agreements
Work Orders
Work Completion Certificates
Site Photographs
Inspection Reports
Other Documents
```

Allowed upload extensions:

```text
.pdf .doc .docx .xls .xlsx .csv .jpg .jpeg .png .webp .txt
```

Default max upload size is 50 MB, configurable through `MAX_UPLOAD_BYTES` / settings.

Generated documents:

- `Tender Application Document`
- `Fee / EMD Payment Receipt`
- `Tender Approval Letter`
- `SD Agreement`
- `Work Order`
- `Work Completion Certificate`
- `Site Inspection Report`
- `General Tender Information Report`

Generation uses lazy-loaded `jspdf` for PDF and `docx` for Word. Generated files are downloaded locally and also uploaded to the Document Center with `source="Generated"`.

Export helpers:

- `downloadCsv` — dependency-free CSV with BOM
- `downloadXlsx` — lazy `xlsx`
- `printPage` — browser print flow
- `generatePdfBlob` / `generateDocxBlob` — document templates

---

## 7. Data Model

### 7.1 Cloudflare D1 schema

Schema files live under `src/db/schema/`.

#### Auth and organization

| Table | Purpose |
| --- | --- |
| `organizations` | Tenant/organization record; current default org is `org-default` |
| `users` | User accounts, role, active flag, optional supervisor link, PBKDF2 password hash |
| `sessions` | Hashed session tokens, CSRF token, expiry, remember flag, user agent/IP hash |
| `login_attempts` | Login throttle counters and lockout windows |

#### Core tender/site data

| Table | Purpose |
| --- | --- |
| `sites` | Project/site master records |
| `supervisors` | Supervisor profiles and assigned site |
| `tenders` | Main tender register with financials, dates, site/supervisor denormalization, status, workflow stage, revision, soft delete |
| `approvals` | Append-only approval/workflow history |

#### Operations

| Table | Purpose |
| --- | --- |
| `bank_guarantees` | Bank guarantee records |
| `payments` | Fee/EMD payment records and verification fields |
| `sd_agreements` | Security-deposit agreements |
| `work_orders` | Work order records |
| `work_completions` | Completion/inspection/certificate records |
| `daily_updates` | Supervisor daily progress reports |

#### System

| Table | Purpose |
| --- | --- |
| `documents` | Document metadata, R2 object key, checksum, upload/delete status, optional Drive references |
| `notifications` | In-app notifications |
| `audit_logs` | Append-only audit trail with actor, action, module, record, request ID, previous/new values |
| `settings` | Organization settings JSON |
| `backup_history` | Backup/restore history |
| `migration_imports` | Idempotency ledger for legacy imports |
| `push_subscriptions` | Web Push endpoints and keys |

Common conventions:

- `orgId` scoping on tenant data
- `createdAt`, `updatedAt`, `createdBy`, `updatedBy`
- `revision` for optimistic concurrency
- `deletedAt` soft deletes
- Monetary values stored as integer paise (`amount_paise`, `fee_amount_paise`, etc.)
- Unique business IDs per org, e.g. `tenderId`, `paymentId`, `agreementId`

### 7.2 IndexedDB / Dexie schema

Database name: `tenderflow_database`

Dexie version: 2

Entity stores:

```text
tenders
bankGuarantees
approvals
payments
sdAgreements
workOrders
workCompletions
sites
supervisors
dailyUpdates
documents
notifications
auditLogs
users
```

Infrastructure stores:

```text
attachments          # attachment metadata
attachmentBlobs      # binary Blob payloads
syncQueue            # persistent Drive upload queue
backupHistory        # local/cloud backup history
appMetadata          # schema/settings/cursors/folder map
syncConflicts        # unresolved cross-device conflicts
```

Dexie records include sync metadata such as:

- `revision`
- `deviceId`
- `checksum`
- `syncStatus`: `local-only`, `pending`, `uploading`, `synced`, `failed`, `conflict`
- `lastSyncedAt`
- `driveFileId`
- `driveParentId`
- `deleted` tombstone flag

Legacy migrations can move old `localStorage` and `tenderflow_attachments` data into Dexie automatically.

---

## 8. Backup, Restore & Migration

### 8.1 Cloud backup export

Settings page: `/settings`

Administrator flow:

1. `GET /api/backups/export` (`backups:manage`) exports all non-deleted D1 collections with per-collection counts and SHA-256 checksums.
2. Browser builds a `tenderflow-zip-v1` ZIP using `jszip`.
3. For each synced document, the browser fetches `/api/documents/[id]/file?download=1` and bundles the binary under `attachments/`.
4. `manifest.json` stores schema version, app version, collection checksums, attachment metadata, and manifest checksum.
5. ZIP is downloaded locally.
6. `POST /api/backups/history` records backup history in D1.

### 8.2 Cloud restore

Restore accepts `.zip` or legacy `.json`:

1. ZIP is verified by `inspectAndVerifyZipBackup`.
2. Manifest format and schema version are checked.
3. Collection and attachment SHA-256 checksums are verified.
4. Records are imported in dependency order:

```text
sites → supervisors → tenders → approvals → bankGuarantees → payments →
agreements → workOrders → completions → dailyUpdates
```

5. `POST /api/migration/import` (`migration:run`) imports chunks of up to 100 records using `skip-existing` mode.
6. `migration_imports` ledger makes imports idempotent/resumable.
7. Backup history is updated after restore.

### 8.3 Local IndexedDB backup

PWA settings (`/settings/pwa`) can create a local `tenderflow-zip-v1` archive from Dexie data and attachment blobs. This is separate from the D1 cloud backup and is intended for local/offline artifacts and migration safety.

Google Drive backup can also upload ZIP archives into:

- `TenderFlow/Backups/Full-Backup`
- `TenderFlow/Backups/Daily-Backup`

### 8.4 Legacy migration wizard

Page: `/settings/migration`

Administrator-only flow:

1. Scan browser IndexedDB (`tenderflow_database`) and legacy localStorage.
2. Download a local safety ZIP backup.
3. Run idempotent migration:
   - records are sent to `/api/migration/import` in chunks
   - attachment binaries are uploaded through `/api/documents/upload`
   - local data is never auto-deleted
4. Report imported/skipped/files/errors.

`GET /api/migration/status` returns migration ledger summaries by entity type/status.

---

## 9. PWA & Offline Architecture

### 9.1 PWA assets

- `public/manifest.webmanifest` — installable app manifest
- `public/sw.js` — Service Worker v4.1.0
- `/offline` — offline fallback page
- Icons/favicons under `public/`

The app shell supports:

- Install prompt handling (`beforeinstallprompt`)
- Standalone/installed detection
- Platform detection
- Service Worker registration/status/version
- Controlled update flow: new worker waits, user applies update explicitly
- Connectivity verification through `/api/health`
- Persistent storage request
- Runtime cache clearing without touching IndexedDB business data
- Database integrity checks across Dexie tables
- Notification preferences and Web Push subscription

### 9.2 Service Worker behavior

Cache buckets are prefixed with `tenderflow-`:

| Cache | Strategy | Contents |
| --- | --- | --- |
| Precache | Installed on SW install | `/offline`, `/login`, manifest, icons |
| Static | Cache-first | `/_next/static`, immutable assets |
| Pages | Network-first with timeout | same-origin navigations, fallback to cache/offline |
| Runtime | Stale-while-revalidate | safe same-origin assets |

The Service Worker explicitly avoids caching:

- `/api/*`
- `/oauth`, `/auth/`
- `/_next/data/*`
- `/settings/*`
- cross-origin requests
- requests with `Authorization` or `Range`
- non-GET requests
- `no-store`/`private` responses

It also supports:

- `GET_CACHE_STATS` and `CLEAR_RUNTIME_CACHE` messages
- Background Sync tag `tenderflow-drive-sync`
- Push notification display and notification click navigation

### 9.3 Offline reality in current code

The PWA provides an offline shell, cached pages/assets, offline page, local storage diagnostics, and IndexedDB-backed local artifacts. However, the main module views load and mutate records through authenticated D1 APIs, and `AppShell` explicitly warns that live writes to D1/R2 require internet. Treat offline mode as a resilient shell/local-artifact layer rather than a full offline CRUD database in the current implementation.

---

## 10. Google Drive Integration

Google Drive is optional and configured through environment variables.

### 10.1 OAuth flow

Routes:

- `GET /api/auth/google/start`
- `GET /api/auth/google/callback`
- `POST /api/auth/google/token`
- `POST /api/auth/google/logout`
- `GET /api/auth/google/session`

Flow:

1. User clicks Connect in `/settings/cloud`.
2. Server builds a Google OAuth URL with offline access and scopes:
   - `openid`
   - `email`
   - `profile`
   - `drive.file`
   - `drive.appdata`
3. OAuth state is stored in a short-lived httpOnly cookie.
4. Callback validates state, exchanges the code, fetches user info, encrypts the Google session with AES-256-GCM, and stores it in `tf_google_session`.
5. Client receives only short-lived access tokens through `/api/auth/google/token`; refresh tokens remain server-side.

### 10.2 Drive folders

`ensureTenderFlowFolders()` creates/reuses:

```text
TenderFlow/
├── Backups/
│   ├── Full-Backup/
│   └── Daily-Backup/
├── Tenders/
├── Reports/
├── Generated-Documents/
└── System/
```

Tender documents can be placed under `Tenders/<tender-code>/<category-folder>` using `ensureTenderSubfolder()`.

Category folder mapping examples:

- Tender Documents/Application Forms → `Registration`
- Fee/EMD Receipts → `Payments`
- SD Agreements/Approval Letters → `Agreements`
- Work Orders → `Work-Orders`
- Inspection Reports/Completion Certificates → `Inspections`
- Others → `Attachments`

### 10.3 Metadata sync

`syncMetadataIncremental()` syncs Dexie collections through Google Drive `appDataFolder`:

- Delta file: `tenderflow-sync-deltas-v2.json`
- Legacy snapshot: `tenderflow-sync-snapshot-v1.json`
- Tracks `deviceId`, `revision`, `updatedAt`, checksum, soft-delete tombstones
- Reconciles records without blindly overwriting divergent device changes
- Saves conflicts to `syncConflicts` for manual resolution in `/settings/cloud`
- Pushes a delta batch only when there are no unresolved conflicts
- Advances the sync cursor only after local commit/upload succeeds
- Compacts delta batches when the log grows beyond 50 batches

### 10.4 Document upload queue

The sync engine supports persistent `syncQueue` jobs:

- Job types/statuses include document upload, pending, uploading, completed, failed, conflict, cancelled
- Dedupes pending uploads by entity/checksum
- Uses multipart upload for smaller files and resumable chunked upload for larger files
- Stores resumable URI and progress in IndexedDB
- Retries failed jobs with exponential backoff and jitter
- Registers Background Sync tag `tenderflow-drive-sync` where supported
- Falls back to foreground processing because SW cannot safely maintain OAuth state

Cloud Sync UI (`/settings/cloud`) shows:

- Google account connect/disconnect
- Drive quota/storage usage
- Sync conflicts with side-by-side local/cloud comparison and Keep Local/Cloud resolution
- Drive file browser
- Backup/restore history
- Sync queue stats and manual Process Queue / retry actions

---

## 11. Users, Roles & Settings

### 11.1 Users API

Routes:

- `GET /api/users`
- `POST /api/users`
- `PATCH /api/users/[id]`
- `DELETE /api/users/[id]`

Rules:

- Requires `users:manage` (Administrator).
- Passwords are hashed with PBKDF2-SHA256.
- Duplicate email returns `409 DUPLICATE_EMAIL`.
- Users cannot deactivate or demote themselves.
- Deactivation, password change, or role change revokes active sessions.
- Delete is a soft deactivate plus session revocation.

Page: `/settings/users`

### 11.2 Settings API

Routes:

- `GET /api/settings`
- `PATCH /api/settings`

Permissions:

- Read: `settings:read`
- Write: `settings:write`

Stores organization name and `org_app_settings` JSON, including schema version and operational preferences such as upload limits/extensions, auto backup/sync flags, and UI defaults.

### 11.3 Push subscriptions

Routes:

- `GET /api/push/config`
- `POST /api/push/subscribe`
- `DELETE /api/push/subscribe`

- `/api/push/config` reports whether VAPID keys are configured and returns the public key.
- Subscribe requires `notifications:write` and configured VAPID keys.
- Subscription endpoint, p256dh, auth, and category preferences are upserted in `push_subscriptions`.
- If VAPID is not configured, the UI falls back to local browser notifications and the in-app notification center.

---

## 12. API Surface Map

### Auth

```text
GET                   /api/auth/session
POST                  /api/auth/login
DELETE                /api/auth/login        # alternate logout handler
POST                  /api/auth/logout
GET                   /api/auth/google/start
GET                   /api/auth/google/callback
POST                  /api/auth/google/token
POST                  /api/auth/google/logout
GET                   /api/auth/google/session
```

### Tenders and workflow

```text
GET/POST              /api/tenders
GET/PATCH/DELETE      /api/tenders/[id]
POST                  /api/tenders/[id]/workflow
POST                  /api/tenders/bulk-delete
```

### Operational modules

```text
GET/POST              /api/bank-guarantees
PATCH/DELETE          /api/bank-guarantees/[id]

GET/POST              /api/payments
PATCH/DELETE          /api/payments/[id]
POST                  /api/payments/[id]/verify

GET/POST              /api/agreements
PATCH/DELETE          /api/agreements/[id]

GET/POST              /api/work-orders
PATCH/DELETE          /api/work-orders/[id]

GET/POST              /api/completions
PATCH/DELETE          /api/completions/[id]

GET/POST              /api/sites
PATCH/DELETE          /api/sites/[id]

GET/POST              /api/supervisors
PATCH/DELETE          /api/supervisors/[id]

GET/POST              /api/daily-updates
PATCH/DELETE          /api/daily-updates/[id]
```

### Documents

```text
GET                   /api/documents
POST                  /api/documents/upload
GET/PATCH/DELETE      /api/documents/[id]
GET                   /api/documents/[id]/file
```

### Operations/system

```text
GET                   /api/approvals
GET/POST              /api/notifications
GET                   /api/dashboard
GET                   /api/calendar
GET                   /api/reports
GET                   /api/audit-logs
GET/PATCH             /api/settings
GET/POST              /api/users
PATCH/DELETE          /api/users/[id]
GET                   /api/backups
GET                   /api/backups/export
POST                  /api/backups/history
POST                  /api/migration/import
GET                   /api/migration/status
GET                   /api/push/config
POST/DELETE           /api/push/subscribe
GET                   /api/health
```

All API responses use a consistent envelope:

```json
{ "ok": true, "data": { } }
```

Errors return structured details:

```json
{
  "ok": false,
  "error": {
    "code": "REVISION_CONFLICT",
    "message": "This tender was modified by another user.",
    "details": {}
  },
  "requestId": "..."
}
```

---

## 13. Security Model

### Authentication

- Passwords: PBKDF2-SHA256, 100,000 iterations, per-user salt, timing-safe comparison.
- Session tokens: random token stored as SHA-256 hash in D1.
- Cookies: `tf_session` httpOnly, SameSite=Lax, Secure in production; `tf_csrf` readable by client.
- Session revocation on logout, user deactivation, password change, or role change.
- Login throttling by hashed email/IP: 5 email failures or 20 IP failures in a 15-minute window trigger a 15-minute lockout (`429 LOGIN_THROTTLED`).

### CSRF and origin checks

- Mutating requests require `X-CSRF-Token` matching the session CSRF token.
- Constant-time comparison is used.
- `assertSameOrigin` validates Origin/Referer against the request origin and forwarded host/proto headers.

### Authorization

- Every API route calls `requireAuth` or `requirePermission`.
- Permissions are role-based and module/action-specific.
- Organization scoping is applied to D1 queries.
- Supervisor users are scoped to their assigned supervisor ID for tenders/daily updates.
- Viewer role is read-only.

### Headers and transport

`next.config.ts` adds:

- Content Security Policy
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy`
- `/sw.js` no-cache and `Service-Worker-Allowed`

### File handling

- Extension and size validation before upload.
- SHA-256 checksums stored for documents/attachments.
- R2 object keys are sanitized and org-scoped.
- Downloads use safe content disposition and no-store caching.
- Inline preview restricted to safe MIME types.

### Google OAuth tokens

- Refresh tokens stay in encrypted server-side cookie.
- AES-256-GCM with `TOKEN_ENCRYPTION_KEY`.
- Access tokens remain in browser memory only.
- `/api/auth/google/token` returns short-lived access tokens and refreshes as needed.

---

## 14. Configuration & Deployment

### Wrangler environments

`wrangler.jsonc` defines:

- Worker name: `tenderflow`
- Main worker: `.open-next/worker.js`
- Compatibility: `nodejs_compat`, `global_fetch_strictly_public`
- Static assets: `.open-next/assets`
- Observability: 10% sampling

Development binding:

- `APP_ENV=development`
- `MAX_UPLOAD_BYTES=52428800`
- D1: `tenderflow-db-dev` with `remote:false`
- R2: `tenderflow-documents-dev` with `remote:false`

Production binding:

- D1: `tenderflow-prod`, ID `9bb972fc-d509-4858-9813-2e80132dc9c7`
- R2: `tenderflow-documents`

### Environment variables

Public/client:

- `NEXT_PUBLIC_APP_URL`
- `NEXT_PUBLIC_MAX_UPLOAD_BYTES`
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`

Server:

- `APP_ENV`
- `DEMO_MODE`
- `SESSION_SECRET`
- `BOOTSTRAP_ADMIN_EMAIL`
- `BOOTSTRAP_ADMIN_PASSWORD`
- `BOOTSTRAP_ADMIN_NAME`
- `TOKEN_ENCRYPTION_KEY`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT`
- `MAX_UPLOAD_BYTES`

See `.env.example` and `.dev.vars.example` for the canonical list.

### Useful commands

```bash
npm run dev                  # Next.js dev server
npm run build                # production Next build
npm run typecheck            # TypeScript check
npm run lint                 # ESLint
npm run test                 # Vitest
npm run test:e2e             # smoke script
npm run cf:build             # OpenNext Cloudflare build
npm run cf:preview           # build + local preview
npm run cf:deploy            # build + deploy
npm run cf:deploy:prod       # build + production deploy
npm run db:migrate:local     # apply D1 migrations locally
npm run db:migrate:remote    # apply D1 migrations remotely
npm run db:seed:local        # seed local D1
node scripts/seed-d1.mjs --local --with-demo-data
```

Seed script behavior:

- Local seed creates org `org-default` and admin user.
- Default local admin: `admin@tenderflow.local` / `TenderFlow@2026` unless env overrides are set.
- `--with-demo-data` creates demo supervisor/viewer users and sample sites, supervisors, tenders, payments, guarantees, agreements, work orders, completions, and updates.
- Remote production seed requires explicit `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`.
- Remote seed refuses demo data.

---

## 15. Documentation Map

Detailed docs already exist in `docs/`:

- `docs/DEPLOYMENT_CLOUDFLARE.md` — Cloudflare deployment guide
- `docs/DATABASE_AND_SYNC.md` — D1/Dexie schema, ZIP backup format, sync architecture
- `docs/PWA_AND_OFFLINE.md` — PWA, Service Worker, offline, push details
- `docs/BACKUP_AND_RECOVERY.md` — backup/restore procedures
- `docs/GOOGLE_DRIVE_SETUP.md` — Google OAuth and Drive setup
- `docs/FEATURE_PARITY_AND_AUDIT.md` — feature parity/audit notes
- `README.md` — project overview and setup

---

## 16. End-to-End Feature Map

| User goal | Flow |
| --- | --- |
| Sign in | `/login` → `/api/auth/login` → D1 session + CSRF cookies → `/dashboard` |
| Register tender | `/tenders/new` → `POST /api/tenders` → D1 tender row + audit log |
| Advance tender | Tender detail → `POST /api/tenders/[id]/workflow` → gate checks → atomic tender/approval/audit update |
| Verify payment | `/payments` → `POST /api/payments/[id]/verify` → payment status/verification updated |
| Upload evidence | `/documents` → `POST /api/documents/upload` → D1 metadata + R2 binary |
| Generate document | Document Center → jsPDF/docx → download + upload generated file to R2/D1 |
| Track deadlines | `/calendar` and `/notifications` built from D1 records |
| Review reports | `/reports` → `/api/reports` → CSV/XLSX/PDF/print |
| Audit activity | `/audit-logs` → `/api/audit-logs` |
| Manage users | `/settings/users` → `/api/users` |
| Backup cloud data | `/settings` → `/api/backups/export` → verified ZIP → `/api/backups/history` |
| Restore data | `/settings` → ZIP/JSON → `/api/migration/import` chunks → D1 |
| Migrate legacy browser data | `/settings/migration` → scan Dexie/localStorage → D1 + R2 |
| Connect Drive | `/settings/cloud` → OAuth → encrypted server session → Drive folders/sync |
| Use offline shell | Install PWA → Service Worker caches shell/assets → `/offline` fallback |
| Manage PWA | `/settings/pwa` → updates, storage, integrity, notifications, local ZIP backup |

---

## 17. Current Implementation Notes

- The app is multi-tenant by `orgId`, though the seeded/default organization is `org-default`.
- Most list endpoints return `{ items, total, page, pageSize, pageCount }`.
- Deletes are generally soft deletes (`deletedAt`) rather than physical row removal.
- Documents are the exception for binaries: D1 metadata is soft-deleted while the R2 object is removed when safe.
- Monetary values must remain integer minor units in D1; UI formats them as INR.
- Dynamic authenticated views are intentionally not ISR-cached.
- Google Drive sync and IndexedDB backup/migration are browser-side subsystems; D1/R2 remain the authoritative online store.
- Some UI copy still references IndexedDB for document storage, but the current upload implementation stores binaries in private R2 and metadata in D1.
