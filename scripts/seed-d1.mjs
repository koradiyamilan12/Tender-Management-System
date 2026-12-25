#!/usr/bin/env node
/**
 * Seed TenderFlow D1 databases.
 *
 * Local:
 *   node scripts/seed-d1.mjs --local
 *
 * Production:
 *   Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD,
 *   then run:
 *   node scripts/seed-d1.mjs --remote
 *
 * Security:
 *   - Production requires explicit admin credentials.
 *   - Demo data is prohibited in production.
 *   - Passwords use PBKDF2-SHA256 with 100,000 iterations.
 */

import { execFileSync } from "node:child_process";
import { writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = new Set(process.argv.slice(2));
const isRemote = args.has("--remote");
const withDemoData = args.has("--with-demo-data") || !isRemote;

if (isRemote && args.has("--local")) {
  console.error("Choose either --local or --remote, not both.");
  process.exit(1);
}

if (isRemote && args.has("--with-demo-data")) {
  console.error("Refusing to seed demo accounts into remote D1.");
  process.exit(1);
}

const ADMIN_EMAIL =
  process.env.BOOTSTRAP_ADMIN_EMAIL ||
  (isRemote ? "" : "admin@tenderflow.local");

const ADMIN_NAME =
  process.env.BOOTSTRAP_ADMIN_NAME || "System Administrator";

const ADMIN_PASSWORD =
  process.env.BOOTSTRAP_ADMIN_PASSWORD ||
  (isRemote ? "" : "TenderFlow@2026");

if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error(
    "Missing BOOTSTRAP_ADMIN_EMAIL or BOOTSTRAP_ADMIN_PASSWORD env vars.",
  );
  process.exit(1);
}

async function hashPassword(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: 100_000,
    },
    key,
    256,
  );

  const toB64 = (buf) =>
    Buffer.from(buf)
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

  return `pbkdf2_sha256$100000$${toB64(salt)}$${toB64(new Uint8Array(bits))}`;
}

function esc(val) {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "number") return String(val);
  if (typeof val === "boolean") return val ? "1" : "0";
  return `'${String(val).replace(/'/g, "''")}'`;
}

function isoDays(offset) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

async function main() {
  const now = new Date().toISOString();
  const orgId = "org-default";
  const adminHash = await hashPassword(ADMIN_PASSWORD);

  const lines = [
    `INSERT OR IGNORE INTO organizations
      (id, name, slug, state, created_at, updated_at)
      VALUES (
        ${esc(orgId)},
        'Gujarat Public Works Authority',
        'default',
        'Gujarat',
        ${esc(now)},
        ${esc(now)}
      );`,

    `INSERT OR IGNORE INTO users
      (id, org_id, name, email, password_hash, role,
       is_active, is_demo, created_at, updated_at)
      VALUES (
        'user-admin',
        ${esc(orgId)},
        ${esc(ADMIN_NAME)},
        ${esc(ADMIN_EMAIL.toLowerCase())},
        ${esc(adminHash)},
        'Administrator',
        1,
        ${isRemote ? 0 : 1},
        ${esc(now)},
        ${esc(now)}
      );`,
  ];

  if (withDemoData) {
    const supHash = await hashPassword("Supervisor@2026");
    const viewerHash = await hashPassword("Viewer@2026");

    lines.push(
      `INSERT OR IGNORE INTO users
        (id, org_id, name, email, password_hash, role,
         is_active, supervisor_id, is_demo, created_at, updated_at)
        VALUES (
          'user-supervisor', ${esc(orgId)}, 'Amit Patel',
          'supervisor@tenderflow.local', ${esc(supHash)},
          'Supervisor', 1, 'supervisor-1', 1,
          ${esc(now)}, ${esc(now)}
        );`,

      `INSERT OR IGNORE INTO users
        (id, org_id, name, email, password_hash, role,
         is_active, is_demo, created_at, updated_at)
        VALUES (
          'user-viewer', ${esc(orgId)}, 'Viewer Auditor',
          'viewer@tenderflow.local', ${esc(viewerHash)},
          'Viewer', 1, 1, ${esc(now)}, ${esc(now)}
        );`,
    );

    const sites = [
      ["site-1", "SIT-001", "Kheda Rural Road Corridor", "Public Works Division", "Kheda", "Kheda", "Nadiad"],
      ["site-2", "SIT-002", "Civil Hospital Campus", "District Health Society", "Ahmedabad", "Daskroi", "Ahmedabad"],
      ["site-3", "SIT-003", "Vastrapur Water Works", "Water Resources Division", "Ahmedabad", "Daskroi", "Ahmedabad"],
      ["site-4", "SIT-004", "Sardar School Campus", "Education Infrastructure Board", "Vadodara", "Vadodara", "Vadodara"],
      ["site-5", "SIT-005", "Navrangpura Drainage Zone", "Municipal Engineering Cell", "Ahmedabad", "Daskroi", "Ahmedabad"],
    ];

    for (const [id, siteId, name, dept, district, taluka, city] of sites) {
      lines.push(
        `INSERT OR IGNORE INTO sites
          (id, org_id, site_id, name, department, address,
           district, taluka, city, state, pin_code, description,
           status, revision, created_at, updated_at)
          VALUES (
            ${esc(id)}, ${esc(orgId)}, ${esc(siteId)},
            ${esc(name)}, ${esc(dept)}, ${esc(`${city}, Gujarat`)},
            ${esc(district)}, ${esc(taluka)}, ${esc(city)},
            'Gujarat', '380001',
            ${esc(`Government project site at ${name}.`)},
            'Approved', 1, ${esc(now)}, ${esc(now)}
          );`,
      );
    }

    const supervisors = [
      ["supervisor-1", "SUP-001", "Amit Patel", "9810000001", "amit.patel@tenderdemo.local", "Site Supervisor", "site-1", "Kheda Rural Road Corridor"],
      ["supervisor-2", "SUP-002", "Neha Shah", "9810000002", "neha.shah@tenderdemo.local", "Assistant Site Engineer", "site-2", "Civil Hospital Campus"],
      ["supervisor-3", "SUP-003", "Rakesh Kumar", "9810000003", "rakesh.kumar@tenderdemo.local", "Site Supervisor", "site-3", "Vastrapur Water Works"],
    ];

    for (const [id, supId, name, mobile, email, desig, siteId, siteName] of supervisors) {
      lines.push(
        `INSERT OR IGNORE INTO supervisors
          (id, org_id, supervisor_id, name, mobile, email,
           designation, assigned_site_id, assigned_site_name,
           joining_date, status, remarks, revision, created_at, updated_at)
          VALUES (
            ${esc(id)}, ${esc(orgId)}, ${esc(supId)}, ${esc(name)},
            ${esc(mobile)}, ${esc(email)}, ${esc(desig)},
            ${esc(siteId)}, ${esc(siteName)}, '2024-04-01',
            'Approved', '', 1, ${esc(now)}, ${esc(now)}
          );`,
      );
    }

    const tenders = [
      ["tender-1", "GTD/2026/001", "Village Road Strengthening Package", "Public Works Division", "Road & Bridge", 18500000, 370000, 15000, "Approved", "Work Order", "site-1", "Kheda Rural Road Corridor", "Kheda", "supervisor-1", "Amit Patel", 12],
      ["tender-2", "GTD/2026/002", "District Hospital Ward Renovation", "District Health Society", "Building & Civil", 9400000, 188000, 10000, "Under Review", "Tender Approval", "site-2", "Civil Hospital Campus", "Ahmedabad", "supervisor-2", "Neha Shah", 5],
      ["tender-3", "GTD/2026/003", "Urban Water Supply Augmentation", "Water Resources Division", "Water Supply", 24200000, 484000, 20000, "Submitted", "Fee / EMD Verification", "site-3", "Vastrapur Water Works", "Ahmedabad", "supervisor-3", "Rakesh Kumar", -3],
      ["tender-4", "GTD/2026/004", "Smart Classroom Infrastructure Upgrade", "Education Infrastructure Board", "Building & Civil", 6800000, 136000, 8000, "Draft", "Draft", "site-4", "Sardar School Campus", "Vadodara", "supervisor-1", "Amit Patel", 22],
      ["tender-5", "GTD/2026/005", "Stormwater Drainage Improvement Works", "Municipal Engineering Cell", "Civil Works", 13100000, 262000, 12000, "Pending", "SD Agreement", "site-5", "Navrangpura Drainage Zone", "Ahmedabad", "supervisor-2", "Neha Shah", 18],
    ];

    for (const [
      id, tid, name, dept, cat, amt, emd, fee, status, stage,
      siteId, siteName, district, supId, supName, dueOffset,
    ] of tenders) {
      lines.push(
        `INSERT OR IGNORE INTO tenders
          (id, org_id, tender_id, tender_number, name, department,
           organization, category, tender_type, description,
           application_date, submission_deadline, opening_date,
           amount_paise, emd_amount_paise, fee_amount_paise,
           security_deposit_paise, validity_days, payment_mode,
           site_id, site_name, district, state, supervisor_id,
           supervisor_name, assigned_employee, status, workflow_stage,
           revision, created_at, updated_at, created_by)
          VALUES (
            ${esc(id)}, ${esc(orgId)}, ${esc(tid)}, ${esc(tid)},
            ${esc(name)}, ${esc(dept)}, 'Gujarat Public Works Authority',
            ${esc(cat)}, 'Open Tender', ${esc(`${name} under ${dept}.`)},
            ${esc(isoDays(-20))}, ${esc(isoDays(dueOffset))},
            ${esc(isoDays(dueOffset + 4))}, ${amt * 100},
            ${emd * 100}, ${fee * 100}, ${Math.round(amt * 5)},
            120, 'NEFT', ${esc(siteId)}, ${esc(siteName)},
            ${esc(district)}, 'Gujarat', ${esc(supId)}, ${esc(supName)},
            'Procurement Desk', ${esc(status)}, ${esc(stage)}, 1,
            ${esc(now)}, ${esc(now)}, 'user-admin'
          );`,
      );
    }

    lines.push(
      `INSERT OR IGNORE INTO payments
        (id, org_id, payment_id, tender_id, tender_name,
         fee_amount_paise, emd_amount_paise, payment_type,
         payment_mode, transaction_number, receipt_number,
         payment_date, bank_name, payment_status, verification_status,
         verified_by, verified_by_user_id, verification_date, remarks,
         revision, created_at, updated_at)
        VALUES (
          'pay-1', ${esc(orgId)}, 'PAY-2026-001', 'tender-1',
          'Village Road Strengthening Package', 1500000, 37000000,
          'Combined', 'NEFT', 'UTR-GTD-001', 'RCP-001',
          ${esc(isoDays(-15))}, 'State Bank of India', 'Verified',
          'Approved', 'System Administrator', 'user-admin', ${esc(now)},
          'Verified against bank statement', 1, ${esc(now)}, ${esc(now)}
        );`,

      `INSERT OR IGNORE INTO payments
        (id, org_id, payment_id, tender_id, tender_name,
         fee_amount_paise, emd_amount_paise, payment_type,
         payment_mode, transaction_number, receipt_number,
         payment_date, bank_name, payment_status, verification_status,
         remarks, revision, created_at, updated_at)
        VALUES (
          'pay-2', ${esc(orgId)}, 'PAY-2026-002', 'tender-3',
          'Urban Water Supply Augmentation', 2000000, 48400000,
          'Combined', 'RTGS', 'UTR-GTD-003', 'RCP-003',
          ${esc(isoDays(-2))}, 'Bank of Baroda', 'Pending Verification',
          'Pending', 'Awaiting finance officer review', 1,
          ${esc(now)}, ${esc(now)}
        );`,

      `INSERT OR IGNORE INTO bank_guarantees
        (id, org_id, guarantee_id, guarantee_number, tender_id,
         tender_name, guarantee_type, beneficiary, applicant,
         issuing_bank, bank_branch, guarantee_amount_paise, currency,
         issue_date, expiry_date, claim_expiry_date, status,
         confirmation_status, remarks, revision, created_at, updated_at)
        VALUES (
          'bg-1', ${esc(orgId)}, 'BG-2026-001', 'SBI/BG/2026/0041',
          'tender-1', 'Village Road Strengthening Package',
          'Performance', 'Public Works Division', 'InfraBuild Pvt Ltd',
          'State Bank of India', 'Gandhinagar Main', 92500000, 'INR',
          ${esc(isoDays(-10))}, ${esc(isoDays(180))},
          ${esc(isoDays(210))}, 'Active', 'Confirmed',
          'Performance BG lodged', 1, ${esc(now)}, ${esc(now)}
        );`,

      `INSERT OR IGNORE INTO sd_agreements
        (id, org_id, agreement_id, tender_id, tender_name,
         agreement_number, agreement_date, security_deposit_paise,
         start_date, end_date, contractor_name, department,
         approval_status, remarks, revision, created_at, updated_at)
        VALUES (
          'agr-1', ${esc(orgId)}, 'SDA-2026-001', 'tender-1',
          'Village Road Strengthening Package', 'AGR/PWD/2026/01',
          ${esc(isoDays(-12))}, 92500000, ${esc(isoDays(-10))},
          ${esc(isoDays(180))}, 'InfraBuild Pvt Ltd',
          'Public Works Division', 'Approved', 'Signed and archived',
          1, ${esc(now)}, ${esc(now)}
        );`,

      `INSERT OR IGNORE INTO work_orders
        (id, org_id, work_order_id, work_order_number, tender_id,
         tender_name, department, site_name, contractor_name,
         order_date, start_date, expected_completion_date,
         amount_paise, description, supervisor_name, status,
         remarks, revision, created_at, updated_at)
        VALUES (
          'wo-1', ${esc(orgId)}, 'WO-2026-001', 'WO/PWD/2026/001',
          'tender-1', 'Village Road Strengthening Package',
          'Public Works Division', 'Kheda Rural Road Corridor',
          'InfraBuild Pvt Ltd', ${esc(isoDays(-8))}, ${esc(isoDays(-5))},
          ${esc(isoDays(90))}, 1850000000,
          'Resurfacing and shoulder strengthening along Kheda corridor',
          'Amit Patel', 'In Progress', 'Mobilized on site',
          1, ${esc(now)}, ${esc(now)}
        );`,

      `INSERT OR IGNORE INTO daily_updates
        (id, org_id, report_id, report_date, supervisor_id,
         supervisor_name, site_id, site_name, work_order_id,
         work_order_number, work_completed, progress_percent,
         workers_present, materials_used, issues, next_day_plan,
         safety_incidents, status, revision, created_at, updated_at)
        VALUES (
          'dup-1', ${esc(orgId)}, 'SUP-DAY-001', ${esc(isoDays(0))},
          'supervisor-1', 'Amit Patel', 'site-1',
          'Kheda Rural Road Corridor', 'wo-1', 'WO/PWD/2026/001',
          'Completed sub-base compaction for chainage 0+000 to 0+850.',
          32, 28, 'Aggregate GSB 140 MT, water tanker 4 trips',
          'None', 'Proceed with WMM layer laying.', 0, 'On Track',
          1, ${esc(now)}, ${esc(now)}
        );`,

      `INSERT OR IGNORE INTO approvals
        (id, org_id, tender_id, stage, previous_status, new_status,
         changed_by_user_id, changed_by, remarks, revision,
         created_at, updated_at)
        VALUES (
          'apr-1', ${esc(orgId)}, 'tender-2', 'Tender Approval',
          'Pending', 'Under Review', 'user-admin', 'System Administrator',
          'Technical committee review in progress.', 1,
          ${esc(now)}, ${esc(now)}
        );`,

      `INSERT OR IGNORE INTO audit_logs
        (id, org_id, log_id, action, module, record_id, description,
         actor_user_id, user, created_at, updated_at)
        VALUES (
          'aud-1', ${esc(orgId)}, 'AUD-SEED-001', 'System initialized',
          'System', 'org-default',
          'TenderFlow D1 database seeded with sample Gujarat tender records.',
          'user-admin', 'System Administrator', ${esc(now)}, ${esc(now)}
        );`,

      `INSERT OR IGNORE INTO notifications
        (id, org_id, notification_id, title, message, kind, read,
         tender_id, due_date, created_at, updated_at)
        VALUES (
          'notif-1', ${esc(orgId)}, 'NTF-001',
          'Overdue: Urban Water Supply Augmentation',
          'Submission deadline for GTD/2026/003 has passed.',
          'deadline', 0, 'tender-3', ${esc(isoDays(-3))},
          ${esc(now)}, ${esc(now)}
        );`,

      `INSERT OR IGNORE INTO notifications
        (id, org_id, notification_id, title, message, kind, read,
         tender_id, due_date, created_at, updated_at)
        VALUES (
          'notif-2', ${esc(orgId)}, 'NTF-002',
          'Due soon: District Hospital Ward Renovation',
          'GTD/2026/002 submission deadline is in 5 days.',
          'deadline', 0, 'tender-2', ${esc(isoDays(5))},
          ${esc(now)}, ${esc(now)}
        );`,
    );
  }

  const sqlPath = path.join(
    tmpdir(),
    `tenderflow-seed-${crypto.randomUUID()}.sql`,
  );

  try {
    writeFileSync(sqlPath, `${lines.join("\n")}\n`, {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });

    const targetFlag = isRemote ? "--remote" : "--local";

    // Remote must use the production D1 binding.
    const wranglerArgs = [
      "wrangler",
      "d1",
      "execute",
      "DB",
      targetFlag,
      ...(isRemote ? ["--env", "production"] : []),
      "--file",
      sqlPath,
    ];

    execFileSync("npx", wranglerArgs, {
      stdio: "inherit",
    });

    console.log(
      `Seed completed (${targetFlag}, demoData=${withDemoData}).`,
    );

    if (!isRemote && withDemoData) {
      console.log("Local dev accounts:");
      console.log(`  Admin:      ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}`);
      console.log("  Supervisor: supervisor@tenderflow.local / Supervisor@2026");
      console.log("  Viewer:     viewer@tenderflow.local / Viewer@2026");
    }
  } finally {
    try {
      unlinkSync(sqlPath);
    } catch {
      /* Ignore cleanup errors. */
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});