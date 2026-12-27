# TenderFlow — Government Tender & Site Supervision ERP

TenderFlow is a lean, online-only Government Tender & Site Supervision Management System built on **Next.js 15 App Router**, **React 19**, **strict TypeScript**, **Cloudflare Workers (OpenNext)**, **Cloudflare D1 (Drizzle ORM)**, and **private Cloudflare R2** object storage.

Google Drive synchronization, Dexie/IndexedDB browser databases, client-side sync queues, and all offline fallback machinery (service-worker offline page, connectivity banners, `/offline` route) have been removed. Cloudflare D1 is the single authoritative business database, private R2 stores all document binaries, and the app requires an active network connection at all times.

---

## Architecture

- **Framework:** Next.js 15.5 (App Router), React 19, TypeScript (strict mode)
- **Runtime:** Cloudflare Workers via `@opennextjs/cloudflare`
- **Database:** Cloudflare D1 (SQLite) with Drizzle ORM — 21 normalized tables across 5 additive SQL migrations (`src/db/schema/*`, `src/db/migrations/0000`–`0004`), schema v5 with composite tenant-scoped FKs and append-only audit/approval history. See [`database.md`](./database.md) for the full schema reference and [`db.md`](./db.md) for the column-level table reference.
- **Document Storage:** Private Cloudflare R2 bucket (`DOCUMENTS`) with streamed downloads, SHA-256 checksums, and `Cache-Control: private, no-store`
- **Auth & Security:** Server-side D1 sessions (`tf_session` HttpOnly/SameSite/Secure cookie), PBKDF2-SHA256 (100,000 iterations), CSRF double-submit + Origin validation, D1-backed login throttling, server-enforced RBAC & organization isolation
- **Exports & Archives:** Dynamic client-side imports for `jspdf`, `docx`, `xlsx`, `jszip`, and `cmdk`; verified ZIP cloud backups assembled in browser memory
- **PWA:** Installable manifest, controlled service worker updates, optional Web Push (VAPID), and immutable static-asset caching — online-only, no offline business data

---

## Modules

| Area | Route(s) | Contents |
|---|---|---|
| Overview | `/dashboard`, `/calendar`, `/reports` | KPIs, deadline calendar, analytics & exports |
| Tenders & Finance | `/tenders`, `/approvals`, `/bank-guarantees`, `/payments`, `/sd-agreements` | Tender register & 9-stage lifecycle, approval gates, BG/fee/EMD/SD tracking |
| Execution & Sites | `/work-orders`, `/work-completion`, `/sites`, `/supervisors`, `/supervisor-updates` | Work orders, completion certificates, site & supervisor registers, daily site reports |
| Documents & System | `/documents`, `/notifications`, `/audit-logs`, `/settings/*` | R2 document center (upload/generate/preview), notifications, audit trail, user management, backups, PWA settings |

Global features: ⌘K command palette (pages, actions, live tender search), quick-create menu, dark theme, installable PWA, and CSV/Excel/PDF/print exports across registers.

---

## Roles & Permissions (Server-Enforced)

| Action | Administrator | Supervisor | Viewer |
|---|:---:|:---:|:---:|
| Read tenders, reports, calendar, docs | Yes | Yes (scoped where assigned) | Yes |
| Create / edit tenders & financial records | Yes | No | No |
| Approve / reject workflow gates | Yes | No | No |
| Verify / reject Fee & EMD payments | Yes | No | No |
| Submit / edit daily site updates | Yes | Yes (own assignment) | No |
| Upload / rename documents (R2) | Yes | Yes | No |
| Delete records / R2 documents | Yes | No | No |
| Audit logs, backups, users & settings | Yes | No | No |

---

## Commands

```bash
# Install dependencies
npm install

# Copy env templates
cp .env.example .env.local
cp .dev.vars.example .dev.vars
# Set a 32-byte random SESSION_SECRET in .dev.vars: openssl rand -base64 32

# Apply D1 migrations locally & seed dev data
npm run db:migrate:local
npm run db:seed:local          # --remote for production, --with-demo-data to force demo accounts

# Development (http://localhost:3000, local D1 + R2 via Miniflare)
npm run dev

# Verification
npm run typecheck
npm run lint
node scripts/verify-db-redesign.mjs   # in-memory SQLite schema/constraint suite
npm run build

# Cloudflare Workers (OpenNext) build, preview & deploy (http://localhost:8787)
npm run cf:build
npm run cf:preview
npm run cf:deploy                  # deploy to dev worker (tenderflow)
npm run cf:deploy:prod             # deploy to production worker (tenderflow-prod)
```

> Do **not** run `npm run db:migrate:remote` or `npm run cf:deploy:prod` without explicit approval.

### QA & smoke scripts (require a running dev server on :3000)

```bash
BASE_URL=http://localhost:3000 node scripts/qa-api-smoke.mjs      # REST API + RBAC checks
BASE_URL=http://localhost:3000 node scripts/qa-browser-smoke.mjs # Playwright route/page smoke
BASE_URL=http://localhost:3000 node scripts/qa-login-ui.mjs      # Login UI flow
BASE_URL=http://localhost:3000 node scripts/verify-api-contracts.mjs
```

---

## Environment Variables

Set in `.env.local` (public/`NEXT_PUBLIC_*`), `.dev.vars` (Worker secrets/vars for Wrangler), or via `wrangler secret put` / `wrangler.jsonc` `vars` for deployed environments.

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Yes | Public base URL used by the app and smoke scripts |
| `SESSION_SECRET` | Yes (Worker) | Session/CSRF signing secret, ≥32 random bytes (`openssl rand -base64 32`) |
| `APP_ENV` | Yes | `development` or `production` |
| `DEMO_MODE` | No | `true` only in isolated local demo setups; always `false` in production |
| `MAX_UPLOAD_BYTES` | No | Upload size limit (default 50 MB) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | No | Web Push (VAPID) configuration |
| `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_NAME` / `BOOTSTRAP_ADMIN_PASSWORD` | Seed only | Initial admin credentials for `scripts/seed-d1.mjs` |
| `TOKEN_ENCRYPTION_KEY` | Legacy | Present in env templates but currently unused by the app |

---

## Local Dev Accounts

Seeded by `npm run db:seed:local` (demo data, local only — never seeded to production):

| Role | Email | Password |
|---|---|---|
| Administrator | `admin@tenderflow.local` | `TenderFlow@2026` |
| Supervisor | `supervisor@tenderflow.local` | `Supervisor@2026` |
| Viewer | `viewer@tenderflow.local` | `Viewer@2026` |

Override via `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_NAME` / `BOOTSTRAP_ADMIN_PASSWORD` env vars when seeding.
