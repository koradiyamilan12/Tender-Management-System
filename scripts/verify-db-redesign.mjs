#!/usr/bin/env node
/**
 * Comprehensive verification & benchmark suite for TenderFlow schema v6 (migrations 0000-0005).
 * Runs purely against isolated in-memory SQLite (node:sqlite) — never touches production or local state.
 *
 * Usage:
 *   node scripts/verify-db-redesign.mjs
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const MIG_DIR = path.join(process.cwd(), "src", "db", "migrations");
const MIGRATIONS = [
  "0000_init_schema.sql",
  "0001_perf_indexes.sql",
  "0002_extra_perf_indexes.sql",
  "0003_remove_users_is_demo.sql",
  "0004_redesign_integrity.sql",
  "0005_notification_read_state.sql",
];

function applyAllMigrations(db) {
  db.exec("PRAGMA foreign_keys = ON;");
  for (const file of MIGRATIONS) {
    const raw = fs.readFileSync(path.join(MIG_DIR, file), "utf8");
    const stmts = raw
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of stmts) {
      db.exec(stmt);
    }
  }
}

function expectThrows(fn, label, match) {
  let threw = false;
  try {
    fn();
  } catch (err) {
    threw = true;
    if (match && !match.test(String(err.message))) {
      throw new Error(`${label}: expected error matching ${match}, got "${err.message}"`);
    }
  }
  assert.equal(threw, true, `Expected failure for: ${label}`);
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

const now = "2026-12-26T12:00:00.000Z";
const d1 = "2026-12-26";
const d2 = "2027-01-15";
const d3 = "2027-02-15";

console.log("=== TenderFlow Schema v6 Verification Suite ===");

const db = new DatabaseSync(":memory:");
applyAllMigrations(db);

// Seed two isolated organizations
db.exec(`
  INSERT INTO organizations VALUES ('org-a', 'Org A', 'org-a', 'Gujarat', '${now}', '${now}');
  INSERT INTO organizations VALUES ('org-b', 'Org B', 'org-b', 'Gujarat', '${now}', '${now}');
  INSERT INTO users (id, org_id, name, email, password_hash, role, is_active, created_at, updated_at)
    VALUES ('u-a', 'org-a', 'Admin A', 'a@test.local', 'hash', 'Administrator', 1, '${now}', '${now}'),
           ('u-b', 'org-b', 'Admin B', 'b@test.local', 'hash', 'Administrator', 1, '${now}', '${now}');
  INSERT INTO sites (id, org_id, site_id, name, department, address, district, taluka, city, state, pin_code, description, status, revision, created_at, updated_at)
    VALUES ('site-a', 'org-a', 'S-1', 'Site A', 'PWD', '', 'Kheda', '', 'Nadiad', 'Gujarat', '', '', 'Approved', 1, '${now}', '${now}'),
           ('site-b', 'org-b', 'S-1', 'Site B', 'PWD', '', 'Surat', '', 'Surat', 'Gujarat', '', '', 'Approved', 1, '${now}', '${now}');
  INSERT INTO supervisors (id, org_id, supervisor_id, name, mobile, email, designation, assigned_site_id, joining_date, status, remarks, revision, created_at, updated_at)
    VALUES ('sup-a', 'org-a', 'SUP-1', 'Sup A', '9999999991', 'sa@test.local', 'Eng', 'site-a', '${d1}', 'Approved', '', 1, '${now}', '${now}'),
           ('sup-b', 'org-b', 'SUP-1', 'Sup B', '9999999992', 'sb@test.local', 'Eng', 'site-b', '${d1}', 'Approved', '', 1, '${now}', '${now}');
  INSERT INTO tenders (id, org_id, tender_id, tender_number, name, department, category, application_date, submission_deadline, amount_paise, site_id, site_name, district, supervisor_id, assigned_employee, status, workflow_stage, revision, created_at, updated_at)
    VALUES ('t-a', 'org-a', 'T-1', 'T-1', 'Tender A', 'PWD', 'Civil', '${d1}', '${d2}', 100000, 'site-a', 'Site A', 'Kheda', 'sup-a', 'Desk', 'Draft', 'Draft', 1, '${now}', '${now}'),
           ('t-b', 'org-b', 'T-1', 'T-1', 'Tender B', 'PWD', 'Civil', '${d1}', '${d2}', 200000, 'site-b', 'Site B', 'Surat', 'sup-b', 'Desk', 'Draft', 'Draft', 1, '${now}', '${now}');
  INSERT INTO documents (id, org_id, document_id, tender_id, title, original_file_name, file_name, object_key, mime_type, size_bytes, category, source, upload_status, delete_status, revision, created_at, updated_at)
    VALUES ('doc-a', 'org-a', 'DOC-1', 't-a', 'Doc A', 'a.pdf', 'a.pdf', 'documents/org-a/a.pdf', 'application/pdf', 100, 'Other Documents', 'Upload', 'ready', 'active', 1, '${now}', '${now}'),
           ('doc-b', 'org-b', 'DOC-1', 't-b', 'Doc B', 'b.pdf', 'b.pdf', 'documents/org-b/b.pdf', 'application/pdf', 100, 'Other Documents', 'Upload', 'ready', 'active', 1, '${now}', '${now}');
  INSERT INTO work_orders (id, org_id, work_order_id, work_order_number, tender_id, contractor_name, order_date, start_date, expected_completion_date, amount_paise, status, revision, created_at, updated_at)
    VALUES ('wo-a', 'org-a', 'WO-1', 'WO/1', 't-a', 'Builder A', '${d1}', '${d1}', '${d2}', 50000, 'Not Started', 1, '${now}', '${now}'),
           ('wo-b', 'org-b', 'WO-1', 'WO/1', 't-b', 'Builder B', '${d1}', '${d1}', '${d2}', 50000, 'Not Started', 1, '${now}', '${now}');
`);

test("Integrity check passes after migrations", () => {
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
});

test("Composite FK blocks cross-org session", () => {
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO sessions VALUES ('s-x', 'u-b', 'org-a', 'tok-x', 'csrf', '${d2}', 0, NULL, NULL, '${now}', '${now}')`,
      ),
    "cross-org session",
    /FOREIGN KEY/i,
  );
});

test("Composite FK blocks cross-org supervisor site assignment", () => {
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO supervisors (id, org_id, supervisor_id, name, mobile, email, assigned_site_id, joining_date, status, revision, created_at, updated_at)
         VALUES ('sup-x', 'org-a', 'SUP-X', 'X', '1', 'x@t', 'site-b', '${d1}', 'Approved', 1, '${now}', '${now}')`,
      ),
    "cross-org supervisor->site",
    /FOREIGN KEY/i,
  );
});

test("Composite FK blocks cross-org payment tender reference", () => {
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO payments (id, org_id, payment_id, tender_id, fee_amount_paise, emd_amount_paise, payment_type, payment_mode, transaction_number, receipt_number, payment_date, bank_name, payment_status, verification_status, revision, created_at, updated_at)
         VALUES ('p-x', 'org-a', 'PAY-X', 't-b', 100, 0, 'Tender Fee', 'NEFT', 'TX', 'RX', '${d1}', 'SBI', 'Pending Verification', 'Pending', 1, '${now}', '${now}')`,
      ),
    "cross-org payment->tender",
    /FOREIGN KEY/i,
  );
});

test("Composite FK blocks cross-org & missing work_completion work_order_id", () => {
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO work_completions (id, org_id, completion_id, tender_id, work_order_id, work_start_date, actual_completion_date, approved_amount_paise, inspection_date, inspection_status, certificate_number, certificate_date, status, revision, created_at, updated_at)
         VALUES ('wc-x', 'org-a', 'WC-X', 't-a', 'wo-b', '${d1}', '${d2}', 100, '${d2}', 'Pending', 'C-1', '${d2}', 'Under Review', 1, '${now}', '${now}')`,
      ),
    "cross-org wc->wo",
    /FOREIGN KEY/i,
  );
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO work_completions (id, org_id, completion_id, tender_id, work_order_id, work_start_date, actual_completion_date, approved_amount_paise, inspection_date, inspection_status, certificate_number, certificate_date, status, revision, created_at, updated_at)
         VALUES ('wc-y', 'org-a', 'WC-Y', 't-a', 'missing-wo', '${d1}', '${d2}', 100, '${d2}', 'Pending', 'C-2', '${d2}', 'Under Review', 1, '${now}', '${now}')`,
      ),
    "missing wc->wo",
    /FOREIGN KEY/i,
  );
});

test("Composite FK blocks cross-org daily_update work_order_id", () => {
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO daily_updates (id, org_id, report_id, report_date, supervisor_id, site_id, work_order_id, work_completed, status, revision, created_at, updated_at)
         VALUES ('du-x', 'org-a', 'R-X', '${d1}', 'sup-a', 'site-a', 'wo-b', 'work', 'On Track', 1, '${now}', '${now}')`,
      ),
    "cross-org daily_update->wo",
    /FOREIGN KEY/i,
  );
});

test("Composite FK blocks cross-org sd_agreement document_id", () => {
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO sd_agreements (id, org_id, agreement_id, tender_id, agreement_number, agreement_date, security_deposit_paise, start_date, end_date, contractor_name, approval_status, document_id, revision, created_at, updated_at)
         VALUES ('agr-x', 'org-a', 'A-X', 't-a', 'AN-1', '${d1}', 100, '${d1}', '${d2}', 'C', 'Pending', 'doc-b', 1, '${now}', '${now}')`,
      ),
    "cross-org agreement->doc",
    /FOREIGN KEY/i,
  );
});

test("Approvals FK uses RESTRICT (blocks hard-deleting tender with workflow history)", () => {
  db.exec(
    `INSERT INTO approvals (id, org_id, tender_id, stage, previous_status, new_status, changed_by_user_id, changed_by, remarks, created_at)
     VALUES ('apr-1', 'org-a', 't-a', 'Draft', 'Draft', 'Submitted', 'u-a', 'Admin A', 'Submit', '${now}')`,
  );
  expectThrows(
    () => db.exec(`DELETE FROM tenders WHERE id = 't-a'`),
    "delete tender with approval history",
    /FOREIGN KEY/i,
  );
});

test("CHECK constraints enforce valid money, progress, dates, enums, and booleans", () => {
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO tenders (id, org_id, tender_id, tender_number, name, department, category, application_date, submission_deadline, amount_paise, site_name, district, assigned_employee, status, workflow_stage, revision, created_at, updated_at)
         VALUES ('t-neg', 'org-a', 'T-NEG', 'T-NEG', 'Neg', 'PWD', 'Civil', '${d1}', '${d2}', -5, 'S', 'D', 'E', 'Draft', 'Draft', 1, '${now}', '${now}')`,
      ),
    "negative tender amount",
    /CHECK/i,
  );
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO daily_updates (id, org_id, report_id, report_date, supervisor_id, site_id, work_completed, progress_percent, status, revision, created_at, updated_at)
         VALUES ('du-p', 'org-a', 'R-P', '${d1}', 'sup-a', 'site-a', 'w', 101, 'On Track', 1, '${now}', '${now}')`,
      ),
    "progress > 100",
    /CHECK/i,
  );
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO bank_guarantees (id, org_id, guarantee_id, guarantee_number, tender_id, guarantee_type, beneficiary, applicant, issuing_bank, bank_branch, guarantee_amount_paise, currency, issue_date, expiry_date, claim_expiry_date, status, confirmation_status, revision, created_at, updated_at)
         VALUES ('bg-d', 'org-a', 'BG-D', 'BG/D', 't-a', 'Performance', 'B', 'A', 'SBI', 'Br', 100, 'INR', '${d2}', '${d1}', '${d3}', 'Active', 'Pending', 1, '${now}', '${now}')`,
      ),
    "BG expiry < issue",
    /CHECK/i,
  );
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO users (id, org_id, name, email, password_hash, role, is_active, created_at, updated_at)
         VALUES ('u-role', 'org-a', 'Bad', 'bad@t', 'h', 'SuperAdmin', 1, '${now}', '${now}')`,
      ),
    "invalid user role",
    /CHECK/i,
  );
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO notifications (id, org_id, notification_id, title, message, kind, read, created_at, updated_at)
         VALUES ('n-bad', 'org-a', 'N-1', 'T', 'M', 'deadline', 2, '${now}', '${now}')`,
      ),
    "invalid boolean read=2",
    /CHECK/i,
  );
});

test("notification_user_state gives per-user read state with FK enforcement", () => {
  db.exec(
    `INSERT INTO users (id, org_id, name, email, password_hash, role, is_active, created_at, updated_at)
     VALUES ('u-a2', 'org-a', 'Viewer A2', 'a2@test.local', 'hash', 'Viewer', 1, '${now}', '${now}')`,
  );
  db.exec(
    `INSERT INTO notifications (id, org_id, notification_id, title, message, kind, read, created_at, updated_at)
     VALUES ('n-1', 'org-a', 'N-1', 'T', 'M', 'deadline', 0, '${now}', '${now}')`,
  );
  db.exec(
    `INSERT INTO notification_user_state (org_id, notification_id, user_id, read, read_at, created_at, updated_at)
     VALUES ('org-a', 'n-1', 'u-a', 1, '${now}', '${now}', '${now}')`,
  );

  const effectiveRead = (uid) =>
    db
      .prepare(
        `SELECT coalesce((SELECT s.read FROM notification_user_state s
           WHERE s.org_id = n.org_id AND s.notification_id = n.id AND s.user_id = ?), n.read) AS r
         FROM notifications n WHERE n.id = 'n-1'`,
      )
      .get(uid).r;
  assert.equal(effectiveRead("u-a"), 1, "u-a state row marks notification read");
  assert.equal(effectiveRead("u-a2"), 0, "u-a2 without state row still sees it unread");

  // Cross-org notification reference is rejected by the composite FK.
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO notification_user_state (org_id, notification_id, user_id, read, created_at, updated_at)
         VALUES ('org-b', 'n-1', 'u-b', 1, '${now}', '${now}')`,
      ),
    "cross-org notification state",
    /FOREIGN KEY/i,
  );
  // Cross-org user reference is rejected too.
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO notification_user_state (org_id, notification_id, user_id, read, created_at, updated_at)
         VALUES ('org-a', 'n-1', 'u-b', 1, '${now}', '${now}')`,
      ),
    "cross-org user state",
    /FOREIGN KEY/i,
  );
  // Upsert (mark read -> unread -> read) works on the composite PK.
  db.exec(
    `INSERT INTO notification_user_state (org_id, notification_id, user_id, read, read_at, created_at, updated_at)
     VALUES ('org-a', 'n-1', 'u-a', 0, NULL, '${now}', '${now}')
     ON CONFLICT(org_id, notification_id, user_id)
     DO UPDATE SET read = excluded.read, read_at = excluded.read_at, updated_at = excluded.updated_at`,
  );
  assert.equal(effectiveRead("u-a"), 0, "state row overrides legacy flag back to unread");
});

test("documents.object_key is unique for non-null values and allows multiple NULLs", () => {
  expectThrows(
    () =>
      db.exec(
        `INSERT INTO documents (id, org_id, document_id, title, original_file_name, file_name, object_key, mime_type, size_bytes, category, source, upload_status, delete_status, revision, created_at, updated_at)
         VALUES ('doc-dup', 'org-b', 'DOC-DUP', 'Dup', 'a.pdf', 'a.pdf', 'documents/org-a/a.pdf', 'application/pdf', 1, 'Other Documents', 'Upload', 'ready', 'active', 1, '${now}', '${now}')`,
      ),
    "duplicate R2 object_key",
    /UNIQUE/i,
  );
  db.exec(
    `INSERT INTO documents (id, org_id, document_id, title, original_file_name, file_name, object_key, mime_type, size_bytes, category, source, upload_status, delete_status, revision, created_at, updated_at)
     VALUES ('doc-n1', 'org-a', 'DOC-N1', 'Meta1', 'm1.txt', 'm1.txt', NULL, 'text/plain', 0, 'Other Documents', 'Generated', 'pending', 'active', 1, '${now}', '${now}'),
            ('doc-n2', 'org-a', 'DOC-N2', 'Meta2', 'm2.txt', 'm2.txt', NULL, 'text/plain', 0, 'Other Documents', 'Generated', 'pending', 'active', 1, '${now}', '${now}')`,
  );
});

test("Conditional atomic batch writes ZERO approval/audit rows on stale revision", () => {
  function runWorkflowBatch(expectedRev, aprId, audId) {
    db.exec("BEGIN");
    const u = db
      .prepare(
        `UPDATE tenders SET status='Submitted', workflow_stage='Fee / EMD Verification', revision=revision+1, updated_at=?, updated_by='u-a'
         WHERE id='t-a' AND org_id='org-a' AND revision=? AND deleted_at IS NULL`,
      )
      .run(now, expectedRev);
    db.prepare(
      `INSERT INTO approvals (id, org_id, tender_id, stage, previous_status, new_status, changed_by_user_id, changed_by, remarks, created_at)
       SELECT ?, 'org-a', 't-a', 'Draft', 'Draft', 'Submitted', 'u-a', 'Admin A', 'OK', ?
       WHERE changes() = 1`,
    ).run(aprId, now);
    db.prepare(
      `INSERT INTO audit_logs (id, org_id, log_id, action, module, record_id, description, actor_user_id, user, created_at)
       SELECT ?, 'org-a', ?, 'Workflow stage approved', 'Approvals', 't-a', 'Moved', 'u-a', 'Admin A', ?
       WHERE EXISTS (SELECT 1 FROM approvals WHERE id = ? AND org_id = 'org-a')`,
    ).run(audId, audId, now, aprId);
    db.exec("COMMIT");
    return u.changes;
  }

  // Winner: revision 1 -> 2
  assert.equal(runWorkflowBatch(1, "apr-win", "aud-win"), 1);
  // Stale concurrent loser: revision 1 -> 0 changes
  assert.equal(runWorkflowBatch(1, "apr-lose", "aud-lose"), 0);

  assert.equal(db.prepare("SELECT count(*) c FROM approvals WHERE id='apr-win'").get().c, 1);
  assert.equal(db.prepare("SELECT count(*) c FROM audit_logs WHERE id='aud-win'").get().c, 1);
  assert.equal(db.prepare("SELECT count(*) c FROM approvals WHERE id='apr-lose'").get().c, 0);
  assert.equal(db.prepare("SELECT count(*) c FROM audit_logs WHERE id='aud-lose'").get().c, 0);
});

test("Deterministic pagination with identical updated_at timestamps has no duplicates or gaps", () => {
  const ins = db.prepare(
    `INSERT INTO sites (id, org_id, site_id, name, department, district, city, status, revision, created_at, updated_at)
     VALUES (?, 'org-a', ?, ?, 'PWD', 'Kheda', 'Nadiad', 'Approved', 1, '${now}', '${now}')`,
  );
  for (let i = 1; i <= 10; i++) ins.run(`tie-site-${String(i).padStart(2, "0")}`, `TIE-${i}`, `Tie Site ${i}`);

  const p1 = db
    .prepare(
      `SELECT id FROM sites WHERE org_id='org-a' AND deleted_at IS NULL ORDER BY updated_at DESC, id DESC LIMIT 5 OFFSET 0`,
    )
    .all()
    .map((r) => r.id);
  const p2 = db
    .prepare(
      `SELECT id FROM sites WHERE org_id='org-a' AND deleted_at IS NULL ORDER BY updated_at DESC, id DESC LIMIT 5 OFFSET 5`,
    )
    .all()
    .map((r) => r.id);
  const overlap = p1.filter((id) => p2.includes(id));
  assert.equal(overlap.length, 0);
});

// Benchmark & EXPLAIN QUERY PLAN with realistic larger dataset
console.log("\n=== Benchmark & Query Plans (2,000 tenders / 4,000 payments / 5,000 audit logs) ===");
const bench = new DatabaseSync(":memory:");
applyAllMigrations(bench);
bench.exec("BEGIN");
bench.exec(`
  INSERT INTO organizations VALUES ('org-1', 'Benchmark Org', 'bench', 'Gujarat', '${now}', '${now}');
  INSERT INTO sites VALUES ('s-1', 'org-1', 'S-1', 'Main Site', 'PWD', '', 'Ahmedabad', '', 'Ahmedabad', 'Gujarat', '', '', 'Approved', 1, NULL, '${now}', '${now}', NULL, NULL);
  INSERT INTO supervisors VALUES ('sup-1', 'org-1', 'SUP-1', 'Lead', '9800000000', 'lead@t', 'Eng', 's-1', '2024-01-01', 'Approved', '', 1, NULL, '${now}', '${now}', NULL, NULL);
`);
const insT = bench.prepare(
  `INSERT INTO tenders (id, org_id, tender_id, tender_number, name, department, category, application_date, submission_deadline, amount_paise, site_id, site_name, district, supervisor_id, assigned_employee, status, workflow_stage, revision, deleted_at, created_at, updated_at)
   VALUES (?, 'org-1', ?, ?, ?, ?, 'Civil', ?, ?, ?, 's-1', 'Main Site', 'Ahmedabad', 'sup-1', 'Desk', ?, ?, 1, ?, ?, ?)`,
);
const statuses = ["Draft", "Submitted", "Pending", "Approved", "Completed", "Rejected"];
const stages = ["Draft", "Fee / EMD Verification", "Tender Approval", "Work Order", "Closed", "Draft"];
const depts = ["PWD", "Health", "Water", "Education", "Municipal"];
for (let i = 0; i < 2000; i++) {
  const m = String((i % 12) + 1).padStart(2, "0");
  const day = String((i % 28) + 1).padStart(2, "0");
  const del = i % 10 === 0 ? now : null;
  const ts = `2026-${m}-${day}T10:00:00.000Z`;
  insT.run(`t-${i}`, `T-${i}`, `T-${i}`, `Tender ${i}`, depts[i % 5], `2026-${m}-${day}`, `2027-${m}-${day}`, (i + 1) * 100000, statuses[i % 6], stages[i % 6], del, ts, ts);
}
const insP = bench.prepare(
  `INSERT INTO payments (id, org_id, payment_id, tender_id, fee_amount_paise, emd_amount_paise, payment_type, payment_mode, transaction_number, receipt_number, payment_date, bank_name, payment_status, verification_status, revision, deleted_at, created_at, updated_at)
   VALUES (?, 'org-1', ?, ?, 10000, 50000, 'Combined', 'NEFT', ?, ?, '2026-06-01', 'SBI', ?, 'Pending', 1, NULL, '${now}', '${now}')`,
);
for (let i = 0; i < 4000; i++) {
  insP.run(`p-${i}`, `P-${i}`, `t-${i % 2000}`, `TX-${i}`, `RCP-${i}`, i % 3 === 0 ? "Verified" : "Pending Verification");
}
const insA = bench.prepare(
  `INSERT INTO audit_logs (id, org_id, log_id, action, module, record_id, description, user, created_at)
   VALUES (?, 'org-1', ?, 'Updated', 'Tender Management', ?, 'Desc', 'Admin', ?)`,
);
for (let i = 0; i < 5000; i++) {
  const m = String((i % 12) + 1).padStart(2, "0");
  const day = String((i % 28) + 1).padStart(2, "0");
  insA.run(`a-${i}`, `AUD-${i}`, `t-${i % 2000}`, `2026-${m}-${day}T10:00:00.000Z`);
}
bench.exec("COMMIT");

const planQueries = [
  [
    "Tenders list (active, sorted updated_at DESC, id DESC, page 1)",
    `SELECT id, tender_id, name, amount_paise FROM tenders WHERE org_id='org-1' AND deleted_at IS NULL ORDER BY updated_at DESC, id DESC LIMIT 25 OFFSET 0`,
  ],
  [
    "Upcoming tender deadlines (active, status filter)",
    `SELECT id, tender_id, name, submission_deadline FROM tenders WHERE org_id='org-1' AND deleted_at IS NULL AND status='Pending' AND submission_deadline >= '2026-12-26' ORDER BY submission_deadline ASC, id ASC LIMIT 6`,
  ],
  [
    "Payments joined with tender (active, sorted updated_at DESC, id DESC)",
    `SELECT p.id, t.name FROM payments p INNER JOIN tenders t ON t.org_id=p.org_id AND t.id=p.tender_id WHERE p.org_id='org-1' AND p.deleted_at IS NULL ORDER BY p.updated_at DESC, p.id DESC LIMIT 25`,
  ],
  [
    "Dashboard payment totals aggregate",
    `SELECT payment_status, count(*), coalesce(sum(fee_amount_paise + emd_amount_paise),0) FROM payments WHERE org_id='org-1' AND deleted_at IS NULL GROUP BY payment_status`,
  ],
  [
    "Audit logs list (sorted created_at DESC, id DESC)",
    `SELECT id, action, module FROM audit_logs WHERE org_id='org-1' ORDER BY created_at DESC, id DESC LIMIT 30 OFFSET 0`,
  ],
  [
    "Unread notifications badge count (partial index)",
    `SELECT count(*) FROM notifications WHERE org_id='org-1' AND read = 0`,
  ],
];

for (const [label, q] of planQueries) {
  const plan = bench.prepare("EXPLAIN QUERY PLAN " + q).all().map((r) => r.detail).join(" | ");
  const t0 = performance.now();
  for (let r = 0; r < 20; r++) bench.prepare(q).all();
  const avgMs = ((performance.now() - t0) / 20).toFixed(3);
  console.log(`  ${label}\n    avg: ${avgMs} ms | plan: ${plan}`);
}

console.log(`\nAll ${passed} integrity & concurrency tests PASSED.`);
