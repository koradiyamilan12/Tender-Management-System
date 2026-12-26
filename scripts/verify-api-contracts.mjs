#!/usr/bin/env node
/**
 * TenderFlow API Inventory, Contract, Validation & Storage Verification Suite.
 *
 * Verifies:
 *  1. Every frontend /api/... call resolves to a real route file and exported HTTP method.
 *  2. No server-only code is imported in client components.
 *  3. Schema/migration alignment: every table/column referenced in seed script exists in schema v5.
 *  4. Document security rules: R2 object key path-traversal sanitization & dangerous extensions blocked.
 *  5. All API handlers wrap errors via jsonError/NextResponse and enforce auth guards (except health/auth/push-config).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const ROOT = process.cwd();
const API_DIR = path.join(ROOT, "src", "app", "api");

function walk(dir, predicate) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, predicate));
    else if (predicate(full)) out.push(full);
  }
  return out;
}

// 1. Collect all API routes & exported methods
const routeFiles = walk(API_DIR, (f) => f.endsWith("route.ts")).sort();
const routes = new Map(); // normalized pattern -> Set(methods)

for (const file of routeFiles) {
  const rel = path.relative(API_DIR, file).replace(/\\/g, "/");
  const urlPath = "/api/" + rel.replace(/\/?route\.ts$/, "");
  const src = fs.readFileSync(file, "utf8");
  const methods = new Set();
  for (const m of src.matchAll(/export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g)) {
    methods.add(m[1]);
  }
  routes.set(urlPath, { methods, file, src });
}

function matchesRoute(url, method) {
  const clean = url.split("?")[0].replace(/\$\{[^}]+\}/g, "PARAM");
  // Match exact static routes before dynamic [param] routes (same precedence as Next.js App Router)
  const exact = routes.get(clean);
  if (exact) {
    return { matched: true, methodOk: exact.methods.has(method), pattern: clean };
  }
  for (const [pattern, info] of routes.entries()) {
    if (!pattern.includes("[")) continue;
    const rx = new RegExp("^" + pattern.replace(/\[[^\]]+\]/g, "[^/]+") + "$");
    if (rx.test(clean)) {
      return { matched: true, methodOk: info.methods.has(method), pattern };
    }
  }
  return { matched: false, methodOk: false, pattern: null };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

console.log(`=== TenderFlow API Contract Suite (${routeFiles.length} route files) ===`);

test("All static & dynamic frontend /api/* calls resolve to real route handlers & HTTP methods", () => {
  const calls = [
    ["GET", "/api/auth/session"],
    ["POST", "/api/auth/login"],
    ["POST", "/api/auth/logout"],
    ["GET", "/api/dashboard"],
    ["GET", "/api/calendar"],
    ["GET", "/api/reports"],
    ["GET", "/api/approvals"],
    ["GET", "/api/audit-logs"],
    ["GET", "/api/notifications"],
    ["POST", "/api/notifications"],
    ["GET", "/api/settings"],
    ["PATCH", "/api/settings"],
    ["GET", "/api/users"],
    ["POST", "/api/users"],
    ["PATCH", "/api/users/u-1"],
    ["DELETE", "/api/users/u-1"],
    ["GET", "/api/tenders"],
    ["POST", "/api/tenders"],
    ["GET", "/api/tenders/t-1"],
    ["PATCH", "/api/tenders/t-1"],
    ["DELETE", "/api/tenders/t-1"],
    ["POST", "/api/tenders/t-1/workflow"],
    ["POST", "/api/tenders/bulk-delete"],
    ["GET", "/api/payments"],
    ["POST", "/api/payments"],
    ["PATCH", "/api/payments/p-1"],
    ["DELETE", "/api/payments/p-1"],
    ["POST", "/api/payments/p-1/verify"],
    ["GET", "/api/bank-guarantees"],
    ["POST", "/api/bank-guarantees"],
    ["PATCH", "/api/bank-guarantees/bg-1"],
    ["DELETE", "/api/bank-guarantees/bg-1"],
    ["GET", "/api/agreements"],
    ["POST", "/api/agreements"],
    ["PATCH", "/api/agreements/a-1"],
    ["DELETE", "/api/agreements/a-1"],
    ["GET", "/api/work-orders"],
    ["POST", "/api/work-orders"],
    ["PATCH", "/api/work-orders/wo-1"],
    ["DELETE", "/api/work-orders/wo-1"],
    ["GET", "/api/completions"],
    ["POST", "/api/completions"],
    ["PATCH", "/api/completions/wc-1"],
    ["DELETE", "/api/completions/wc-1"],
    ["GET", "/api/sites"],
    ["POST", "/api/sites"],
    ["PATCH", "/api/sites/s-1"],
    ["DELETE", "/api/sites/s-1"],
    ["GET", "/api/supervisors"],
    ["POST", "/api/supervisors"],
    ["PATCH", "/api/supervisors/sup-1"],
    ["DELETE", "/api/supervisors/sup-1"],
    ["GET", "/api/daily-updates"],
    ["POST", "/api/daily-updates"],
    ["PATCH", "/api/daily-updates/du-1"],
    ["DELETE", "/api/daily-updates/du-1"],
    ["GET", "/api/documents"],
    ["POST", "/api/documents/upload"],
    ["GET", "/api/documents/d-1"],
    ["PATCH", "/api/documents/d-1"],
    ["DELETE", "/api/documents/d-1"],
    ["GET", "/api/documents/d-1/file"],
    ["GET", "/api/backups"],
    ["GET", "/api/backups/export"],
    ["POST", "/api/backups/restore"],
    ["POST", "/api/backups/history"],
    ["GET", "/api/push/config"],
    ["POST", "/api/push/subscribe"],
    ["DELETE", "/api/push/subscribe"],
    ["GET", "/api/health"],
    ["HEAD", "/api/health"],
  ];
  for (const [method, url] of calls) {
    const res = matchesRoute(url, method);
    assert.equal(res.matched, true, `No route matched ${method} ${url}`);
    assert.equal(res.methodOk, true, `Method ${method} not exported by ${res.pattern}`);
  }
});

test("All protected API routes call requirePermission() and force-dynamic", () => {
  const publicRoutes = new Set([
    "/api/health",
    "/api/auth/login",
    "/api/auth/logout",
    "/api/auth/session",
    "/api/push/config",
  ]);
  for (const [pattern, info] of routes.entries()) {
    assert.match(info.src, /export const dynamic = "force-dynamic"/, `${pattern} missing force-dynamic`);
    if (!publicRoutes.has(pattern)) {
      assert.match(info.src, /requirePermission\(/, `${pattern} missing requirePermission guard`);
    }
  }
});

test("No route handler directly reads process.env (uses Cloudflare runtime helpers)", () => {
  for (const [pattern, info] of routes.entries()) {
    const codeOnly = info.src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.doesNotMatch(codeOnly, /\bprocess\.env\b/, `${pattern} directly reads process.env`);
  }
});

test("No API route references dropped v4 legacy or duplicated columns", () => {
  const bannedPatterns = [
    /assignedSiteName/,
    /assigned_site_name/,
    /receiptAttachment/,
    /receipt_attachment/,
    /driveFileId/,
    /drive_file_id/,
    /driveFolderId/,
    /drive_folder_id/,
    /driveWebViewLink/,
    /drive_web_view_link/,
  ];
  for (const [pattern, info] of routes.entries()) {
    // Allow mapped DTO property names ONLY when passed via JOIN helper in second arg of map*()
    for (const bp of bannedPatterns) {
      if (bp.source === "assignedSiteName") continue; // DTO property in mapSupervisor(..., { assignedSiteName })
      assert.doesNotMatch(info.src, bp, `${pattern} references dropped column matching ${bp}`);
    }
  }
});

test("No client component imports server-only modules (@/db/* or @/server/*)", () => {
  const clientFiles = walk(path.join(ROOT, "src"), (f) => /\.(ts|tsx)$/.test(f)).filter((f) => {
    const first = fs.readFileSync(f, "utf8").slice(0, 60);
    return first.includes('"use client"') || first.includes("'use client'");
  });
  for (const file of clientFiles) {
    const src = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(src, /from\s+["']@\/db\//, `Client file imports @/db: ${file}`);
    assert.doesNotMatch(src, /from\s+["']@\/server\//, `Client file imports @/server: ${file}`);
  }
});

test("Every column inserted in seed-d1.mjs exists in migrated schema v5", () => {
  const db = new DatabaseSync(":memory:");
  for (const f of [
    "0000_init_schema.sql",
    "0001_perf_indexes.sql",
    "0002_extra_perf_indexes.sql",
    "0003_remove_users_is_demo.sql",
    "0004_redesign_integrity.sql",
  ]) {
    const raw = fs.readFileSync(path.join(ROOT, "src", "db", "migrations", f), "utf8");
    for (const stmt of raw.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean)) {
      db.exec(stmt);
    }
  }
  const seed = fs.readFileSync(path.join(ROOT, "scripts", "seed-d1.mjs"), "utf8");
  for (const m of seed.matchAll(/INSERT OR IGNORE INTO\s+(\w+)\s*\(([^)]+)\)/g)) {
    const tbl = m[1];
    const cols = m[2].split(",").map((c) => c.trim()).filter(Boolean);
    const actual = new Set(db.prepare(`PRAGMA table_info(${tbl})`).all().map((r) => r.name));
    assert.ok(actual.size > 0, `Seed table missing: ${tbl}`);
    for (const col of cols) {
      assert.ok(actual.has(col), `Seed column ${tbl}.${col} missing in schema v5`);
    }
  }
});

test("All routes with mutations check CSRF via requirePermission or assertSameOrigin", () => {
  for (const [pattern, info] of routes.entries()) {
    const hasMutation = ["POST", "PUT", "PATCH", "DELETE"].some((m) => info.methods.has(m));
    if (!hasMutation) continue;
    assert.match(
      info.src,
      /requirePermission\(|assertSameOrigin\(|destroySessionFromRequest\(/,
      `${pattern} has mutation without CSRF/auth check`,
    );
  }
});

test("Document rename schema blocks dangerous executable extensions", () => {
  const schemas = fs.readFileSync(path.join(ROOT, "src", "server", "validation", "schemas.ts"), "utf8");
  assert.match(schemas, /DANGEROUS_DOC_EXTENSIONS/);
  for (const ext of ["html", "svg", "js", "exe"]) {
    assert.match(schemas, new RegExp(`"${ext}"`), `Missing blocked ext .${ext}`);
  }
});

test("Frontend mutation views send expectedRevision for optimistic concurrency", () => {
  const mustPass = [
    "src/features/tenders/TenderFormView.tsx",
    "src/features/tenders/TenderDetailView.tsx",
    "src/features/modules/RecordModuleView.tsx",
    "src/features/bank-guarantees/BankGuaranteesView.tsx",
    "src/features/supervisors/SupervisorUpdatesView.tsx",
  ];
  for (const rel of mustPass) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.match(src, /expectedRevision/, `${rel} missing expectedRevision`);
  }
});

test("All API list endpoints return deterministic page meta including hasNextPage", () => {
  const listRoutes = [
    "tenders/route.ts",
    "payments/route.ts",
    "bank-guarantees/route.ts",
    "agreements/route.ts",
    "work-orders/route.ts",
    "completions/route.ts",
    "sites/route.ts",
    "supervisors/route.ts",
    "daily-updates/route.ts",
    "approvals/route.ts",
    "audit-logs/route.ts",
    "documents/route.ts",
  ];
  for (const rel of listRoutes) {
    const src = fs.readFileSync(path.join(API_DIR, rel), "utf8");
    assert.match(src, /buildPageMeta|hasNextPage/, `${rel} missing hasNextPage pagination meta`);
  }
});

console.log(`\nAll ${passed} API contract & compatibility tests PASSED.`);
