#!/usr/bin/env node
/**
 * Seed every TenderFlow D1 table with 10 realistic rows.
 *
 *   node scripts/seed-all-tables.mjs --local
 *   node scripts/seed-all-tables.mjs --remote
 *
 * Local demo login created by this script:
 *   seed.admin@tenderflow.local / SeedDemo@2026
 *
 * The script is idempotent: deterministic seed IDs make reruns safe.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = new Set(process.argv.slice(2));
const isRemote = args.has("--remote");

if (!args.has("--local") && !isRemote) {
  console.error("Pass --local or --remote.");
  process.exit(1);
}

if (args.has("--local") && isRemote) {
  console.error("Choose either --local or --remote, not both.");
  process.exit(1);
}

const ORG_ID = "org-default";
const SEED_USER_ID = "user-seed-01";
const SEED_USER_NAME = "Seed Administrator";
const SEED_EMAIL = "seed.admin@tenderflow.local";
const SEED_PASSWORD = "SeedDemo@2026";
const ROW_COUNT = 10;

function pad(n) {
  return String(n).padStart(2, "0");
}

function sid(prefix, n) {
  return `${prefix}-seed-${pad(n)}`;
}

function businessId(prefix, n) {
  return `${prefix}-2026-${pad(n)}`;
}

function esc(val) {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "number") return String(val);
  if (typeof val === "boolean") return val ? "1" : "0";
  return `'${String(val).replace(/'/g, "''")}'`;
}

function sha256(value) {
  return createHash("sha256").update(String(value)).digest("hex");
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

function insert(lines, table, columns, rows) {
  const values = rows
    .map((row) => `  (${row.map(esc).join(", ")})`)
    .join(",\n");

  lines.push(
    `INSERT OR IGNORE INTO ${table}\n  (${columns.join(", ")})\nVALUES\n${values};`,
  );
}

async function main() {
  const now = new Date();
  const seedPassword = isRemote ? process.env.SEED_ADMIN_PASSWORD : SEED_PASSWORD;

  if (isRemote && !seedPassword) {
    console.error("Remote seeding requires SEED_ADMIN_PASSWORD to be set.");
    process.exit(1);
  }

  const passwordHash = await hashPassword(seedPassword);

  const day = (offset = 0) => {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString().slice(0, 10);
  };

  const hoursAgo = (hours = 0) =>
    new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString();

  const lines = [];

  // ---------------------------------------------------------------------------
  // Auth / tenant foundation
  // ---------------------------------------------------------------------------

  const organizationRows = [
    [ORG_ID, "Gujarat Public Works Authority", "default", "Gujarat"],
    ["org-seed-02", "Surat Municipal Infrastructure Corporation", "surat-municipal-seed", "Gujarat"],
    ["org-seed-03", "Vadodara Urban Development Authority", "vadodara-urban-seed", "Gujarat"],
    ["org-seed-04", "Rajkot Municipal Corporation", "rajkot-municipal-seed", "Gujarat"],
    ["org-seed-05", "Gandhinagar District Panchayat", "gandhinagar-district-seed", "Gujarat"],
    ["org-seed-06", "Bharuch Port & Road Department", "bharuch-port-road-seed", "Gujarat"],
    ["org-seed-07", "Bhavnagar Water Supply Board", "bhavnagar-water-seed", "Gujarat"],
    ["org-seed-08", "Jamnagar Industrial Estate Authority", "jamnagar-industrial-seed", "Gujarat"],
    ["org-seed-09", "Junagadh Rural Development Agency", "junagadh-rural-seed", "Gujarat"],
    ["org-seed-10", "Anand Agricultural Infrastructure Board", "anand-agri-seed", "Gujarat"],
  ].map(([id, name, slug, state], i) => [
    id,
    name,
    slug,
    state,
    hoursAgo((ROW_COUNT - i) * 30),
    hoursAgo((ROW_COUNT - i) * 5),
  ]);

  insert(lines, "organizations", ["id", "name", "slug", "state", "created_at", "updated_at"], organizationRows);

  const userData = [
    ["Seed Administrator", "seed.admin@tenderflow.local", "Administrator", null],
    ["Seed Program Manager", "seed.pm@tenderflow.local", "Administrator", null],
    ["Seed Site Engineer", "seed.engineer@tenderflow.local", "Supervisor", "supervisor-seed-03"],
    ["Seed Quality Officer", "seed.quality@tenderflow.local", "Supervisor", "supervisor-seed-04"],
    ["Seed Finance Auditor", "seed.finance@tenderflow.local", "Viewer", null],
    ["Seed Document Controller", "seed.documents@tenderflow.local", "Viewer", null],
    ["Seed Readonly User", "seed.viewer@tenderflow.local", "Viewer", null],
    ["Seed Deputy Director", "seed.deputy@tenderflow.local", "Administrator", null],
    ["Seed District Engineer", "seed.district@tenderflow.local", "Supervisor", "supervisor-seed-09"],
    ["Seed Compliance Reviewer", "seed.audit@tenderflow.local", "Viewer", null],
  ];

  const userRows = userData.map(([name, email, role, supervisorId], i) => {
    const n = i + 1;
    return [
      sid("user", n),
      ORG_ID,
      name,
      email,
      passwordHash,
      role,
      1,
      supervisorId,
      n === 1 ? null : hoursAgo(n * 7),
      hoursAgo((ROW_COUNT - n) * 24),
      hoursAgo((ROW_COUNT - n) * 4),
      n === 1 ? null : SEED_USER_ID,
      n === 1 ? null : SEED_USER_ID,
    ];
  });

  insert(
    lines,
    "users",
    [
      "id", "org_id", "name", "email", "password_hash", "role", "is_active",
      "supervisor_id", "last_login_at", "created_at", "updated_at", "created_by", "updated_by",
    ],
    userRows,
  );

  const userAgents = [
    "Mozilla/5.0 (X11; Linux x86_64) TenderFlow Seed",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X) TenderFlow Seed",
    "TenderFlow Mobile PWA Seed",
    "PostmanRuntime/7.32 Seed",
  ];

  const sessionRows = userRows.map((user, i) => {
    const n = i + 1;
    return [
      sid("sess", n),
      user[0],
      ORG_ID,
      sha256(`seed-session-token-${n}`),
      sha256(`seed-csrf-${n}`),
      hoursAgo(-24 * 14),
      n % 2 === 0 ? 1 : 0,
      userAgents[i % userAgents.length],
      sha256(`seed-ip-${n}`),
      hoursAgo(n * 11),
      hoursAgo(n * 2),
    ];
  });

  insert(
    lines,
    "sessions",
    [
      "id", "user_id", "org_id", "token_hash", "csrf_token", "expires_at",
      "remember", "user_agent", "ip_hash", "created_at", "last_seen_at",
    ],
    sessionRows,
  );

  const attemptCounts = [0, 1, 2, 4, 5, 3, 0, 2, 1, 0];
  const loginAttemptRows = userRows.map((user, i) => {
    const n = i + 1;
    const count = attemptCounts[i];
    return [
      sid("login-attempt", n),
      `${user[3]}:203.0.113.${10 + n}`,
      count,
      hoursAgo(count * 9 + 2),
      count >= 5 ? hoursAgo(-2) : null,
      hoursAgo(n),
    ];
  });

  insert(
    lines,
    "login_attempts",
    ["id", "key", "count", "window_start", "locked_until", "updated_at"],
    loginAttemptRows,
  );

  // ---------------------------------------------------------------------------
  // Core master data
  // ---------------------------------------------------------------------------

  const siteData = [
    ["SEED-SIT-001", "Sanand Logistics Corridor", "Public Works Division", "Sanand Bypass to Sanand GIDC", "Sanand", "Sanand", "Sanand", "382110", "Approved", "Primary freight corridor serving Sanand industrial cluster."],
    ["SEED-SIT-002", "Surat Civil Hospital Expansion", "District Health Society", "Near City Civil Hospital, Varachha Road", "Surat", "Chorasi", "Surat", "395010", "Approved", "Adds ICU, ward block, and emergency access improvements."],
    ["SEED-SIT-003", "Vadodara Smart School Campus", "Education Infrastructure Board", "Waghodiya Road, Savli", "Vadodara", "Savli", "Vadodara", "390007", "Approved", "Smart classrooms, laboratory fit-out, and boundary wall repair."],
    ["SEED-SIT-004", "Rajkot Bus Stand Redevelopment", "Municipal Engineering Cell", "Station Road, Rajkot", "Rajkot", "Rajkot", "Rajkot", "360001", "Approved", "Bus bays, passenger shelter, drainage, and lighting works."],
    ["SEED-SIT-005", "Gandhinagar Secretariat Annex", "Public Works Division", "Sector 10, Gandhinagar", "Gandhinagar", "Gandhinagar", "Gandhinagar", "382010", "Approved", "Office annex with conference facilities and service ducts."],
    ["SEED-SIT-006", "Bharuch Port Access Road", "Port & Road Department", "Nhava Sheva approach corridor", "Bharuch", "Bharuch", "Bharuch", "392001", "Approved", "Heavy-haul road strengthening for port logistics movement."],
    ["SEED-SIT-007", "Bhavnagar Water Treatment Upgrade", "Water Resources Division", "Ghogha Road, Bhavnagar", "Bhavnagar", "Bhavnagar", "Bhavnagar", "364001", "Approved", "Filtration capacity expansion and clear water reservoir repair."],
    ["SEED-SIT-008", "Jamnagar Industrial Estate Roads", "Industrial Infrastructure Board", "Dhebar Road Estate Phase II", "Jamnagar", "Jamnagar", "Jamnagar", "361001", "Approved", "Internal roads, stormwater drains, and street lighting for estate units."],
    ["SEED-SIT-009", "Junagadh Rural Market Complex", "Rural Development Agency", "Bhesan Agricultural Market Yard", "Junagadh", "Bhesan", "Junagadh", "362001", "Pending", "Market sheds, weighing bridges, and farmer waiting facilities."],
    ["SEED-SIT-010", "Anand Agriculture Market Yard", "Agricultural Infrastructure Board", "Anand Agricultural University Road", "Anand", "Anand", "Anand", "388001", "Approved", "Cold storage yard, grading floor, and boundary fencing."],
  ];

  const siteRows = siteData.map((site, i) => {
    const n = i + 1;
    return [
      sid("site", n),
      ORG_ID,
      site[0],
      site[1],
      site[2],
      site[3],
      site[4],
      site[5],
      site[6],
      "Gujarat",
      site[7],
      site[9],
      site[8],
      1,
      hoursAgo((ROW_COUNT - n) * 26),
      hoursAgo((ROW_COUNT - n) * 5),
      SEED_USER_ID,
      SEED_USER_ID,
    ];
  });

  insert(
    lines,
    "sites",
    [
      "id", "org_id", "site_id", "name", "department", "address", "district",
      "taluka", "city", "state", "pin_code", "description", "status", "revision",
      "created_at", "updated_at", "created_by", "updated_by",
    ],
    siteRows,
  );

  const supervisorData = [
    ["Arjun Mehta", "9822010001", "arjun.mehta@tenderflow.local", "Site Supervisor", "2023-04-11", "Approved", ""],
    ["Priya Nair", "9822010002", "priya.nair@tenderflow.local", "Assistant Site Engineer", "2023-06-19", "Approved", ""],
    ["Ketan Desai", "9822010003", "ketan.desai@tenderflow.local", "Site Supervisor", "2022-11-02", "Approved", "Handles corridor progress and utility coordination."],
    ["Meera Joshi", "9822010004", "meera.joshi@tenderflow.local", "Quality Engineer", "2024-01-15", "Approved", ""],
    ["Nilesh Trivedi", "9822010005", "nilesh.trivedi@tenderflow.local", "Project Engineer", "2023-09-04", "Approved", ""],
    ["Pooja Shah", "9822010006", "pooja.shah@tenderflow.local", "Site Supervisor", "2024-03-22", "Approved", ""],
    ["Vikram Solanki", "9822010007", "vikram.solanki@tenderflow.local", "Assistant Site Engineer", "2022-08-30", "Approved", ""],
    ["Hema Patel", "9822010008", "hema.patel@tenderflow.local", "Site Supervisor", "2023-02-17", "Approved", ""],
    ["Jaydeep Rana", "9822010009", "jaydeep.rana@tenderflow.local", "Site Supervisor", "2024-05-06", "Under Review", "Probation review scheduled."],
    ["Divya Chauhan", "9822010010", "divya.chauhan@tenderflow.local", "Quality Engineer", "2023-12-01", "Approved", ""],
  ];

  const supervisorRows = supervisorData.map((sup, i) => {
    const n = i + 1;
    return [
      sid("supervisor", n),
      ORG_ID,
      `SUP-SEED-${pad(n)}`,
      sup[0],
      sup[1],
      sup[2],
      sup[3],
      sid("site", n),
      sup[4],
      sup[5],
      sup[6],
      1,
      hoursAgo((ROW_COUNT - n) * 25),
      hoursAgo((ROW_COUNT - n) * 5),
      SEED_USER_ID,
      SEED_USER_ID,
    ];
  });

  insert(
    lines,
    "supervisors",
    [
      "id", "org_id", "supervisor_id", "name", "mobile", "email", "designation",
      "assigned_site_id", "joining_date", "status", "remarks", "revision",
      "created_at", "updated_at", "created_by", "updated_by",
    ],
    supervisorRows,
  );

  const contractorNames = [
    "InfraBuild Pvt Ltd",
    "Suraksha Constructions",
    "Navkar Engineering Works",
    "Golden Span Infra",
    "Metroline Civil Contractors",
    "Coastal Road Developers",
    "AquaFlow Technologies",
    "Jamnagar Buildtech",
    "Gramin Infra Services",
    "Anand Agro Infra",
  ];

  const tenderData = [
    {
      name: "Sanand Logistics Corridor Road Upgradation",
      reference: "REF/GWA/2026/101",
      department: "Public Works Division",
      category: "Road & Bridge",
      tenderType: "Open Tender",
      description: "Four-lane freight corridor strengthening, junction improvement, and street lighting along Sanand Bypass.",
      amount: 48500000,
      fee: 15000,
      validityDays: 120,
      paymentMode: "NEFT",
      status: "Approved",
      stage: "Work Order",
      appOffset: -85,
      deadlineOffset: -35,
      assignedEmployee: "Procurement Desk",
      financialRemarks: "EMD and tender fee verified against bank statement.",
      notes: "Priority package for industrial freight movement.",
    },
    {
      name: "Surat Civil Hospital ICU Block Renovation",
      reference: "REF/DHS/2026/102",
      department: "District Health Society",
      category: "Building & Civil",
      tenderType: "Limited Tender",
      description: "ICU block refurbishment, medical gas routing, fire safety upgrade, and ward partitioning.",
      amount: 32750000,
      fee: 12000,
      validityDays: 150,
      paymentMode: "RTGS",
      status: "Under Review",
      stage: "Tender Approval",
      appOffset: -75,
      deadlineOffset: -25,
      assignedEmployee: "Health Projects Cell",
      financialRemarks: "",
      notes: "Clinical operations team requested phased execution.",
      internalRemarks: "Verify equipment shutdown windows before approval.",
    },
    {
      name: "Vadodara Smart School Digital Infrastructure",
      reference: "REF/EIB/2026/103",
      department: "Education Infrastructure Board",
      category: "Building & Civil",
      tenderType: "E-Tender",
      description: "Smart classroom AV fit-out, server room, structured cabling, and furniture replacement.",
      amount: 21900000,
      fee: 18000,
      validityDays: 120,
      paymentMode: "NEFT",
      status: "Submitted",
      stage: "Fee / EMD Verification",
      appOffset: -65,
      deadlineOffset: -15,
      assignedEmployee: "Education Projects Desk",
      financialRemarks: "EMD receipt pending branch confirmation.",
      notes: "Academic calendar deadline is strict.",
    },
    {
      name: "Rajkot Bus Stand Passenger Facility Redevelopment",
      reference: "REF/MC/2026/104",
      department: "Municipal Engineering Cell",
      category: "Civil Works",
      tenderType: "Open Tender",
      description: "Bus bays, passenger shelter, drainage network, toilets, and LED street lighting.",
      amount: 15400000,
      fee: 10000,
      validityDays: 90,
      paymentMode: "Cheque",
      status: "Pending",
      stage: "SD Agreement",
      appOffset: -55,
      deadlineOffset: 5,
      assignedEmployee: "Municipal Works Desk",
      financialRemarks: "Security deposit demand note issued.",
      notes: "Coordinate with traffic police for bay markings.",
    },
    {
      name: "Gandhinagar Secretariat Annex Construction",
      reference: "REF/PWD/2026/105",
      department: "Public Works Division",
      category: "Building & Civil",
      tenderType: "Open Tender",
      description: "G+3 office annex with conference hall, service ducts, and external landscaping.",
      amount: 27300000,
      fee: 20000,
      validityDays: 180,
      paymentMode: "RTGS",
      status: "In Progress",
      stage: "Work Execution",
      appOffset: -120,
      deadlineOffset: 15,
      assignedEmployee: "Building Projects Desk",
      financialRemarks: "Progress-linked payment schedule approved.",
      notes: "Monsoon-proofing and expansion joints are critical.",
    },
    {
      name: "Bharuch Port Access Heavy-Haul Road",
      reference: "REF/PRD/2026/106",
      department: "Port & Road Department",
      category: "Road & Bridge",
      tenderType: "Open Tender",
      description: "Sub-base strengthening, WMM overlay, culvert repair, and axle-load signage.",
      amount: 64200000,
      fee: 25000,
      validityDays: 180,
      paymentMode: "NEFT",
      status: "In Progress",
      stage: "Work Execution",
      appOffset: -140,
      deadlineOffset: 25,
      assignedEmployee: "Port Logistics Desk",
      financialRemarks: "Mobilization advance secured by bank guarantee.",
      notes: "Night-time closure permissions required.",
    },
    {
      name: "Bhavnagar Water Treatment Plant Augmentation",
      reference: "REF/WRS/2026/107",
      department: "Water Resources Division",
      category: "Water Supply",
      tenderType: "Open Tender",
      description: "Filter bed expansion, clear water reservoir waterproofing, and pump house automation.",
      amount: 8900000,
      fee: 5000,
      validityDays: 120,
      paymentMode: "UPI",
      status: "Completed",
      stage: "Work Completion",
      appOffset: -160,
      deadlineOffset: -10,
      assignedEmployee: "Water Supply Desk",
      financialRemarks: "Final bill certified after inspection.",
      notes: "Water quality test reports archived.",
    },
    {
      name: "Jamnagar Industrial Estate Internal Roads",
      reference: "REF/IIB/2026/108",
      department: "Industrial Infrastructure Board",
      category: "Civil Works",
      tenderType: "Limited Tender",
      description: "Internal roads, stormwater drains, street lighting, and utility corridor dressing.",
      amount: 41600000,
      fee: 22000,
      validityDays: 150,
      paymentMode: "RTGS",
      status: "On Hold",
      stage: "Work Execution",
      appOffset: -110,
      deadlineOffset: 45,
      assignedEmployee: "Industrial Estates Desk",
      financialRemarks: "On hold pending land possession clarification.",
      internalRemarks: "Do not release next running account until possession is confirmed.",
    },
    {
      name: "Junagadh Rural Market Complex Development",
      reference: "REF/RDA/2026/109",
      department: "Rural Development Agency",
      category: "Civil Works",
      tenderType: "Open Tender",
      description: "Market sheds, weighing bridges, parking apron, and boundary wall.",
      amount: 12750000,
      fee: 8000,
      validityDays: 90,
      paymentMode: "NEFT",
      status: "Cancelled",
      stage: "Closed",
      appOffset: -95,
      deadlineOffset: 60,
      assignedEmployee: "Rural Markets Desk",
      financialRemarks: "EMD refund initiated after cancellation.",
      notes: "Cancelled due to revised site alignment.",
    },
    {
      name: "Anand Agriculture Market Yard Modernization",
      reference: "REF/AIB/2026/110",
      department: "Agricultural Infrastructure Board",
      category: "Civil Works",
      tenderType: "E-Tender",
      description: "Cold storage yard, grading floor, internal roads, and farmer amenities.",
      amount: 18200000,
      fee: 16000,
      validityDays: 120,
      paymentMode: "NEFT",
      status: "Draft",
      stage: "Draft",
      appOffset: -30,
      deadlineOffset: 75,
      assignedEmployee: "Agriculture Infrastructure Desk",
      financialRemarks: "",
      notes: "Awaiting final BOQ approval from agriculture department.",
      internalRemarks: "Include cold-chain power backup in revised estimate.",
    },
  ];

  const tenderRows = tenderData.map((tender, i) => {
    const n = i + 1;
    const site = siteData[i];
    const supervisor = supervisorData[i];
    const amountPaise = Math.round(tender.amount * 100);
    const emdPaise = Math.round(tender.amount * 0.02 * 100);
    const feePaise = tender.fee * 100;
    const securityDepositPaise = Math.round(tender.amount * 0.05 * 100);

    return [
      sid("tender", n),
      ORG_ID,
      businessId("GTD-SEED", n),
      `TN/SEED/2026/${pad(n)}`,
      tender.name,
      tender.reference,
      tender.department,
      "Gujarat Government",
      tender.category,
      tender.tenderType,
      tender.description,
      day(tender.appOffset),
      day(tender.deadlineOffset),
      day(tender.deadlineOffset + 5),
      amountPaise,
      emdPaise,
      feePaise,
      securityDepositPaise,
      tender.validityDays,
      tender.paymentMode,
      tender.financialRemarks,
      sid("site", n),
      site[1],
      `${site[3]}, ${site[6]}, Gujarat`,
      site[4],
      site[5],
      site[6],
      "Gujarat",
      site[7],
      sid("supervisor", n),
      supervisor[0],
      supervisor[1],
      tender.assignedEmployee,
      tender.notes ?? "",
      tender.internalRemarks ?? "",
      tender.status,
      tender.stage,
      n === 1 ? 1 : n % 3 + 1,
      hoursAgo((ROW_COUNT - n) * 22),
      hoursAgo((ROW_COUNT - n) * 6),
      SEED_USER_ID,
      n % 2 === 0 ? "user-seed-02" : SEED_USER_ID,
    ];
  });

  insert(
    lines,
    "tenders",
    [
      "id", "org_id", "tender_id", "tender_number", "name", "reference_number",
      "department", "organization", "category", "tender_type", "description",
      "application_date", "submission_deadline", "opening_date", "amount_paise",
      "emd_amount_paise", "fee_amount_paise", "security_deposit_paise",
      "validity_days", "payment_mode", "financial_remarks", "site_id", "site_name",
      "site_address", "district", "taluka", "city", "state", "pin_code",
      "supervisor_id", "supervisor_name", "site_contact", "assigned_employee",
      "notes", "internal_remarks", "status", "workflow_stage", "revision",
      "created_at", "updated_at", "created_by", "updated_by",
    ],
    tenderRows,
  );

  // ---------------------------------------------------------------------------
  // Documents and approval history
  // ---------------------------------------------------------------------------

  const documentData = [
    ["Tender Notice and corrigendum", "Tender_Notice_GTDS2026.pdf", "application/pdf", "Tender Document", "Upload", "ready", null, "Corrigendum extends site visit by two days."],
    ["Bill of Quantities and Specifications", "BOQ_Sanand_Corridor.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Technical Document", "Upload", "ready", null, "Final BOQ approved by district estimate cell."],
    ["Tender Fee Payment Receipt", "Fee_Receipt_Vadodara.pdf", "application/pdf", "Payment Receipt", "Generated", "ready", null, "Generated from verified payment record."],
    ["Bid Document Checklist", "Bid_Checklist_Rajkot.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Bid Document", "Upload", "ready", null, "Pre-submission checklist signed by bidder."],
    ["Security Deposit Agreement Draft", "SD_Agreement_Gandhinagar.pdf", "application/pdf", "Agreement", "Generated", "ready", null, "Draft agreement awaiting final signatures."],
    ["Work Order - Bharuch Port Access", "Work_Order_Bharuch.pdf", "application/pdf", "Work Order", "Generated", "ready", null, "Issued after agreement execution."],
    ["Work Order - Bhavnagar Water Works", "Work_Order_Bhavnagar.pdf", "application/pdf", "Work Order", "Generated", "ready", null, "Issued after agreement execution."],
    ["Work Completion Certificate", "Completion_Certificate_Bhavnagar.pdf", "application/pdf", "Completion Certificate", "Generated", "ready", null, "Certificate uploaded after final inspection."],
    ["Site Inspection Photo Report", "Site_Inspection_Jamnagar.zip", "application/zip", "Site Document", "Upload", "ready", null, "Progress photos with GPS tags."],
    ["Tender Cancellation Order", "Cancellation_Order_Anand.pdf", "application/pdf", "Legal Document", "Upload", "failed", "R2 upload timed out after 3 retries.", "Cancellation order pending document upload."],
  ];

  const documentRows = documentData.map((doc, i) => {
    const n = i + 1;
    const ext = doc[1].split(".").pop();
    return [
      sid("doc", n),
      ORG_ID,
      `DOC-SEED-${pad(n)}`,
      sid("tender", n),
      doc[0],
      doc[1],
      `seed-doc-${pad(n)}.${ext}`,
      doc[5] === "ready" ? `${ORG_ID}/documents/${sid("doc", n)}/${doc[1]}` : null,
      doc[2],
      18000 + n * 7400,
      doc[6] === null ? sha256(`seed-document-${n}`) : null,
      doc[3],
      doc[4],
      doc[7] ?? "",
      doc[5],
      "active",
      doc[6],
      doc[5] === "ready" ? hoursAgo(n * 9) : null,
      1,
      hoursAgo((ROW_COUNT - n) * 20),
      hoursAgo((ROW_COUNT - n) * 7),
      SEED_USER_ID,
      SEED_USER_ID,
    ];
  });

  insert(
    lines,
    "documents",
    [
      "id", "org_id", "document_id", "tender_id", "title", "original_file_name",
      "file_name", "object_key", "mime_type", "size_bytes", "sha256", "category",
      "source", "description", "upload_status", "delete_status", "upload_error",
      "uploaded_at", "revision", "created_at", "updated_at", "created_by", "updated_by",
    ],
    documentRows,
  );

  const approvalPrevious = ["Draft", "Pending", "Submitted", "Under Review", "Approved", "In Progress", "Completed", "On Hold", "Submitted", "Draft"];
  const approvalRemarks = [
    "Technical and financial scrutiny completed.",
    "Estimate cell requested revised BOQ.",
    "Fee and EMD proof forwarded to finance.",
    "Security deposit demand note issued to selected bidder.",
    "Work execution monitoring delegated to site team.",
    "Mobilization advance approved against BG.",
    "Final bill certified after joint inspection.",
    "Progress review kept on hold pending possession.",
    "Tender cancelled after site alignment revision.",
    "Draft saved pending department approval.",
  ];

  const approvalRows = tenderRows.map((tender, i) => {
    const n = i + 1;
    const tenderStatus = tender[35];
    const rejectionReason = tenderStatus === "Cancelled" ? "Site alignment revised by department." : null;
    return [
      sid("approval", n),
      ORG_ID,
      tender[0],
      tender[36],
      approvalPrevious[i],
      tenderStatus,
      SEED_USER_ID,
      n % 2 === 0 ? "Seed Program Manager" : SEED_USER_NAME,
      approvalRemarks[i],
      n === 5 ? sid("doc", 5) : null,
      rejectionReason,
      hoursAgo((ROW_COUNT - n) * 15),
    ];
  });

  insert(
    lines,
    "approvals",
    [
      "id", "org_id", "tender_id", "stage", "previous_status", "new_status",
      "changed_by_user_id", "changed_by", "remarks", "supporting_document",
      "rejection_reason", "created_at",
    ],
    approvalRows,
  );

  // ---------------------------------------------------------------------------
  // Notifications
  // ---------------------------------------------------------------------------

  const notificationData = [
    ["Deadline approaching: Sanand Logistics Corridor", "Submission deadline has passed; evaluation is open.", "deadline", 0, "tender-seed-01", -35],
    ["Approval required: Surat Hospital ICU Block", "Tender approval is waiting for technical committee sign-off.", "approval", 0, "tender-seed-02", -25],
    ["Payment verification pending", "EMD and tender fee for Vadodara smart school are awaiting verification.", "payment", 0, "tender-seed-03", -15],
    ["Agreement draft ready", "Security deposit agreement draft is ready for review.", "agreement", 1, "tender-seed-04", 5],
    ["Work started: Gandhinagar Secretariat Annex", "Contractor mobilization reported for office annex works.", "work", 1, "tender-seed-05", 15],
    ["Daily progress update submitted", "Bharuch port access road daily report is available.", "work", 0, "tender-seed-06", 25],
    ["Completion certificate issued", "Bhavnagar water treatment completion certificate was generated.", "work", 1, "tender-seed-07", -10],
    ["Work on hold: Jamnagar Industrial Estate", "Progress payment is paused pending land possession proof.", "approval", 0, "tender-seed-08", 45],
    ["Tender cancelled: Junagadh Rural Market", "Cancellation order issued and EMD refund initiated.", "deadline", 1, "tender-seed-09", 60],
    ["Draft tender created: Anand Agri Market Yard", "New tender draft saved and assigned to agriculture desk.", "approval", 0, "tender-seed-10", 75],
  ];

  const notificationRows = notificationData.map((notif, i) => {
    const n = i + 1;
    return [
      sid("notif", n),
      ORG_ID,
      `NTF-SEED-${pad(n)}`,
      i % 3 === 0 ? null : sid("user", n),
      notif[0],
      notif[1],
      notif[2],
      notif[3],
      notif[4] === "tender-seed-10" ? sid("tender", 10) : sid("tender", Math.min(n, ROW_COUNT)),
      day(notif[5]),
      hoursAgo((ROW_COUNT - n) * 8),
      hoursAgo((ROW_COUNT - n) * 3),
    ];
  });

  insert(
    lines,
    "notifications",
    [
      "id", "org_id", "notification_id", "user_id", "title", "message", "kind",
      "read", "tender_id", "due_date", "created_at", "updated_at",
    ],
    notificationRows,
  );

  const notificationStateRows = notificationRows.map((notif, i) => {
    const n = i + 1;
    const read = notif[7] === 1;
    return [
      ORG_ID,
      notif[0],
      sid("user", n),
      read ? 1 : 0,
      read ? hoursAgo(n * 4) : null,
      hoursAgo((ROW_COUNT - n) * 8),
      hoursAgo((ROW_COUNT - n) * 3),
    ];
  });

  insert(
    lines,
    "notification_user_state",
    ["org_id", "notification_id", "user_id", "read", "read_at", "created_at", "updated_at"],
    notificationStateRows,
  );

  // ---------------------------------------------------------------------------
  // Finance and execution records
  // ---------------------------------------------------------------------------

  const bankNames = [
    "State Bank of India",
    "Bank of Baroda",
    "HDFC Bank",
    "ICICI Bank",
    "Axis Bank",
    "Punjab National Bank",
    "Canara Bank",
    "Union Bank of India",
    "Kotak Mahindra Bank",
    "IDFC FIRST Bank",
  ];
  const branches = ["Gandhinagar Main", "Surat Ring Road", "Vadodara Alkapuri", "Rajkot Race Course", "Bharuch Station Road"];
  const guaranteeTypes = ["Bid Security", "Performance", "Advance Payment", "Retention", "Mobilization"];
  const guaranteeStatuses = ["Active", "Expiring Soon", "Released", "Cancelled", "Claimed", "Active", "Expiring Soon", "Active", "Released", "Active"];
  const confirmationStatuses = ["Confirmed", "Pending", "Confirmed", "Pending", "Confirmed", "Pending", "Confirmed", "Rejected", "Confirmed", "Pending"];

  const guaranteeRows = tenderRows.map((tender, i) => {
    const n = i + 1;
    const issueOffset = -i * 6 - 12;
    const expiryOffset = issueOffset + 180 + i * 7;
    const amountPaise = Math.round(tender[14] * 0.03);
    return [
      sid("bg", n),
      ORG_ID,
      businessId("BG-SEED", n),
      `${bankNames[i].split(" ")[0].toUpperCase()}/BG/2026/SEED-${pad(n)}`,
      tender[0],
      guaranteeTypes[i % guaranteeTypes.length],
      tender[6],
      contractorNames[i],
      bankNames[i],
      branches[i % branches.length],
      amountPaise,
      "INR",
      day(issueOffset),
      day(expiryOffset),
      day(expiryOffset + 30),
      guaranteeStatuses[i],
      confirmationStatuses[i],
      `Guarantee linked to ${tender[4]}.`,
      n % 2 + 1,
      hoursAgo((ROW_COUNT - n) * 18),
      hoursAgo((ROW_COUNT - n) * 5),
      SEED_USER_ID,
      SEED_USER_ID,
    ];
  });

  insert(
    lines,
    "bank_guarantees",
    [
      "id", "org_id", "guarantee_id", "guarantee_number", "tender_id",
      "guarantee_type", "beneficiary", "applicant", "issuing_bank", "bank_branch",
      "guarantee_amount_paise", "currency", "issue_date", "expiry_date",
      "claim_expiry_date", "status", "confirmation_status", "remarks", "revision",
      "created_at", "updated_at", "created_by", "updated_by",
    ],
    guaranteeRows,
  );

  const paymentTypes = ["Combined", "Tender Fee", "EMD", "Combined", "Combined", "Tender Fee", "EMD", "Combined", "Combined", "Tender Fee"];
  const paymentModes = ["NEFT", "RTGS", "UPI", "Cheque", "NEFT", "RTGS", "NEFT", "Cheque", "UPI", "NEFT"];
  const paymentStatuses = ["Verified", "Pending Verification", "Verified", "Paid", "Pending Verification", "Verified", "Paid", "Refunded", "Rejected", "Not Paid"];
  const verificationStatuses = ["Approved", "Pending", "Approved", "Approved", "Pending", "Approved", "Approved", "Approved", "Rejected", "Pending"];

  const paymentRows = tenderRows.map((tender, i) => {
    const n = i + 1;
    const type = paymentTypes[i];
    const fee = type === "EMD" ? 0 : tender[16];
    const emd = type === "Tender Fee" ? 0 : tender[15];
    const verified = verificationStatuses[i] === "Approved";
    return [
      sid("payment", n),
      ORG_ID,
      businessId("PAY-SEED", n),
      tender[0],
      fee,
      emd,
      type,
      paymentModes[i],
      `UTR-SEED-${pad(n)}`,
      `RCP-SEED-${pad(n)}`,
      day(-n * 3 - 1),
      bankNames[(i + 3) % bankNames.length],
      paymentStatuses[i],
      verificationStatuses[i],
      verified ? "Seed Finance Auditor" : null,
      verified ? "user-seed-05" : null,
      verified ? hoursAgo(n * 6) : null,
      `Payment record for ${tender[4]}.`,
      n % 2 + 1,
      hoursAgo((ROW_COUNT - n) * 16),
      hoursAgo((ROW_COUNT - n) * 5),
      SEED_USER_ID,
      verified ? "user-seed-05" : SEED_USER_ID,
    ];
  });

  insert(
    lines,
    "payments",
    [
      "id", "org_id", "payment_id", "tender_id", "fee_amount_paise",
      "emd_amount_paise", "payment_type", "payment_mode", "transaction_number",
      "receipt_number", "payment_date", "bank_name", "payment_status",
      "verification_status", "verified_by", "verified_by_user_id", "verification_date",
      "remarks", "revision", "created_at", "updated_at", "created_by", "updated_by",
    ],
    paymentRows,
  );

  const agreementStatuses = ["Approved", "Pending", "Under Review", "Approved", "In Progress", "Approved", "Completed", "On Hold", "Cancelled", "Draft"];
  const agreementRows = tenderRows.map((tender, i) => {
    const n = i + 1;
    const agreementOffset = -n * 7 - 5;
    return [
      sid("agreement", n),
      ORG_ID,
      businessId("SDA-SEED", n),
      tender[0],
      `AGR/GWA/2026/SEED-${pad(n)}`,
      day(agreementOffset),
      tender[17],
      day(agreementOffset + 2),
      day(agreementOffset + 184),
      contractorNames[i],
      agreementStatuses[i],
      n === 5 ? "Agreement draft generated from approved tender." : "Security deposit terms under review.",
      n === 5 ? sid("doc", 5) : null,
      1,
      hoursAgo((ROW_COUNT - n) * 17),
      hoursAgo((ROW_COUNT - n) * 5),
      SEED_USER_ID,
      SEED_USER_ID,
    ];
  });

  insert(
    lines,
    "sd_agreements",
    [
      "id", "org_id", "agreement_id", "tender_id", "agreement_number",
      "agreement_date", "security_deposit_paise", "start_date", "end_date",
      "contractor_name", "approval_status", "remarks", "document_id", "revision",
      "created_at", "updated_at", "created_by", "updated_by",
    ],
    agreementRows,
  );

  const workOrderStatuses = ["Not Started", "In Progress", "In Progress", "Completed", "On Hold", "In Progress", "Completed", "Completed", "Cancelled", "Not Started"];
  const workOrderDocumentIds = [null, null, null, null, null, sid("doc", 6), sid("doc", 7), null, null, null];

  const workOrderRows = tenderRows.map((tender, i) => {
    const n = i + 1;
    const orderOffset = -n * 8 - 12;
    const site = siteData[i];
    const supervisor = supervisorData[i];
    return [
      sid("work-order", n),
      ORG_ID,
      businessId("WO-SEED", n),
      `WO/GWA/2026/SEED-${pad(n)}`,
      tender[0],
      contractorNames[i],
      day(orderOffset),
      day(orderOffset + 4),
      day(orderOffset + 150 + n * 10),
      tender[14],
      `${tender[4]} execution at ${site[1]}.`,
      supervisor[0],
      workOrderStatuses[i],
      i === 8 ? "Work suspended after cancellation order." : "Mobilization and site handover tracked.",
      workOrderDocumentIds[i],
      n % 2 + 1,
      hoursAgo((ROW_COUNT - n) * 19),
      hoursAgo((ROW_COUNT - n) * 5),
      SEED_USER_ID,
      SEED_USER_ID,
    ];
  });

  insert(
    lines,
    "work_orders",
    [
      "id", "org_id", "work_order_id", "work_order_number", "tender_id",
      "contractor_name", "order_date", "start_date", "expected_completion_date",
      "amount_paise", "description", "supervisor_name", "status", "remarks",
      "document_id", "revision", "created_at", "updated_at", "created_by", "updated_by",
    ],
    workOrderRows,
  );

  const completionInspectionStatuses = ["Pending", "Under Review", "Approved", "Approved", "Pending", "Completed", "Completed", "Approved", "Rejected", "Draft"];
  const completionStatuses = ["Under Review", "Pending", "Approved", "Completed", "Under Review", "Approved", "Completed", "Completed", "Rejected", "Draft"];
  const completionRows = workOrderRows.map((wo, i) => {
    const n = i + 1;
    const tender = tenderRows[i];
    const startOffset = -n * 8 - 8;
    const approvedPercent = [10, 25, 45, 80, 35, 60, 100, 100, 50, 0][i];
    return [
      sid("completion", n),
      ORG_ID,
      businessId("WC-SEED", n),
      tender[0],
      wo[0],
      day(startOffset),
      day(-n * 3 - 1),
      Math.round(tender[14] * approvedPercent / 100),
      `Final measurement and quality check for ${tender[4]}.`,
      day(-n * 2),
      completionInspectionStatuses[i],
      `CC-SEED-${pad(n)}`,
      day(-n * 2 + 1),
      completionStatuses[i],
      n === 9 ? "Certificate withheld pending rectification." : "Inspection remarks recorded.",
      n % 2 + 1,
      hoursAgo((ROW_COUNT - n) * 14),
      hoursAgo((ROW_COUNT - n) * 4),
      SEED_USER_ID,
      SEED_USER_ID,
    ];
  });

  insert(
    lines,
    "work_completions",
    [
      "id", "org_id", "completion_id", "tender_id", "work_order_id",
      "work_start_date", "actual_completion_date", "approved_amount_paise",
      "description", "inspection_date", "inspection_status", "certificate_number",
      "certificate_date", "status", "remarks", "revision", "created_at", "updated_at",
      "created_by", "updated_by",
    ],
    completionRows,
  );

  const dailyWork = [
    "Completed earthwork and sub-base compaction for first 850 metres.",
    "Poured grade slab for ward block and cured first panel.",
    "Laid structured cabling and fitted six smart classrooms.",
    "Constructed passenger shelter bays and drainage inlets.",
    "Cast G+2 floor and started MEP routing.",
    "Paved 2.4 km of heavy-haul carriageway.",
    "Commissioned clear water reservoir and tested pump automation.",
    "Installed street lights and completed 60 percent drainage.",
    "Paused works after site demarcation dispute.",
    "Prepared quantity survey and material reconciliation.",
  ];
  const materials = [
    "GSB 140 MT, bitumen emulsion 12 drum",
    "Ready mix concrete 85 cum, reinforcement 4.2 MT",
    "CAT6 cable 3200 m, AV panels 24 nos",
    "PCC 45 cum, TMT bars 2.8 MT",
    " shuttering material, cement 120 bags",
    "WMM 210 MT, bituminous binder 9 KL",
    "PVC pipes 800 m, alum 600 sqm",
    "LED luminaires 140 nos, HDPE pipes 1.1 km",
    "Safety barricades, survey equipment",
    "As-built drawings, QA test kits",
  ];
  const nextPlans = [
    "Proceed with WMM layer and joint sealing.",
    "Continue slab curing and MEP chase cutting.",
    "Install server racks and test classroom displays.",
    "Complete remaining bus bay markings.",
    "Start roofing work after structural inspection.",
    "Repair two damaged culverts and resume paving.",
    "Submit trial-run water quality report.",
    "Finish drainage connections before monsoon review.",
    "Attend site coordination meeting with department.",
    "Prepare measurement book extract for billing.",
  ];
  const dailyStatuses = ["On Track", "On Track", "Delayed", "On Track", "On Track", "On Track", "On Track", "Delayed", "Blocked", "On Track"];
  const progressValues = [5, 15, 30, 55, 70, 85, 100, 100, 40, 0];
  const workerCounts = [6, 10, 14, 18, 22, 26, 30, 28, 12, 0];
  const safetyCounts = [0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

  const dailyRows = tenderRows.map((tender, i) => {
    const n = i + 1;
    const issues = [
      "",
      "",
      "Two classrooms pending furniture delivery.",
      "",
      "",
      "Utility diversion approval delayed by one day.",
      "",
      "Material supply gap for HDPE pipes.",
      "Land possession boundary disputed by adjacent owner.",
      "",
    ][i];
    return [
      sid("daily-update", n),
      ORG_ID,
      businessId("SUP-DAY-SEED", n),
      day(-n),
      sid("supervisor", n),
      sid("site", n),
      sid("work-order", n),
      dailyWork[i],
      progressValues[i],
      workerCounts[i],
      materials[i],
      issues,
      nextPlans[i],
      safetyCounts[i],
      dailyStatuses[i],
      n % 2 + 1,
      hoursAgo((ROW_COUNT - n) * 10),
      hoursAgo((ROW_COUNT - n) * 3),
      SEED_USER_ID,
      SEED_USER_ID,
    ];
  });

  insert(
    lines,
    "daily_updates",
    [
      "id", "org_id", "report_id", "report_date", "supervisor_id", "site_id",
      "work_order_id", "work_completed", "progress_percent", "workers_present",
      "materials_used", "issues", "next_day_plan", "safety_incidents", "status",
      "revision", "created_at", "updated_at", "created_by", "updated_by",
    ],
    dailyRows,
  );

  // ---------------------------------------------------------------------------
  // System tables
  // ---------------------------------------------------------------------------

  const auditRows = [
    [sid("audit", 1), "Created", "Tenders", sid("tender", 1), "Seed tender package created for Sanand corridor.", "user-seed-01", SEED_USER_NAME, "req-seed-001", null, null, null],
    [sid("audit", 2), "Updated", "Sites", sid("site", 2), "Surat hospital site address corrected.", "user-seed-02", "Seed Program Manager", "req-seed-002", '{"address":"Old address"}', '{"address":"Near City Civil Hospital, Varachha Road"}', '["address"]'],
    [sid("audit", 3), "Submitted", "Payments", sid("payment", 3), "Vadodara tender fee and EMD submitted for verification.", "user-seed-03", "Seed Site Engineer", "req-seed-003", null, null, null],
    [sid("audit", 4), "Approved", "Agreements", sid("agreement", 4), "Rajkot bus stand security deposit agreement approved.", "user-seed-02", "Seed Program Manager", "req-seed-004", null, null, null],
    [sid("audit", 5), "Updated", "Work Orders", sid("work-order", 5), "Gandhinagar annex work order start date revised.", "user-seed-04", "Seed Quality Officer", "req-seed-005", '{"start_date":"2026-12-20"}', '{"start_date":"2026-12-22"}', '["start_date"]'],
    [sid("audit", 6), "Verified", "Payments", sid("payment", 6), "Bharuch mobilization payment verified against RTGS advice.", "user-seed-05", "Seed Finance Auditor", "req-seed-006", null, null, null],
    [sid("audit", 7), "Completed", "Work Completions", sid("completion", 7), "Bhavnagar water treatment completion marked completed.", "user-seed-06", "Seed Document Controller", "req-seed-007", null, null, null],
    [sid("audit", 8), "On Hold", "Tenders", sid("tender", 8), "Jamnagar industrial roads placed on hold.", "user-seed-07", "Seed Readonly User", "req-seed-008", '{"status":"In Progress"}', '{"status":"On Hold"}', '["status"]'],
    [sid("audit", 9), "Cancelled", "Tenders", sid("tender", 9), "Junagadh rural market tender cancelled.", "user-seed-08", "Seed Deputy Director", "req-seed-009", '{"status":"Pending"}', '{"status":"Cancelled"}', '["status"]'],
    [sid("audit", 10), "Created", "Documents", sid("doc", 10), "Cancellation order upload attempted.", "user-seed-10", "Seed Compliance Reviewer", "req-seed-010", null, null, null],
  ];

  const auditLogRows = auditRows.map((row, i) => [
    row[0],
    ORG_ID,
    `AUD-SEED-${pad(i + 1)}`,
    row[1],
    row[2],
    row[3],
    row[4],
    row[5],
    row[6],
    row[7],
    row[8],
    row[9],
    row[10],
    hoursAgo((ROW_COUNT - i) * 13),
  ]);

  insert(
    lines,
    "audit_logs",
    [
      "id", "org_id", "log_id", "action", "module", "record_id", "description",
      "actor_user_id", "user", "request_id", "previous_value", "new_value",
      "changed_fields_json", "created_at",
    ],
    auditLogRows,
  );

  const settingsRows = [
    ["set-seed-01", "tender.defaultValidityDays", "120"],
    ["set-seed-02", "tender.allowedCategories", JSON.stringify(["Road & Bridge", "Building & Civil", "Civil Works", "Water Supply", "IT Services", "Renewable Energy"])],
    ["set-seed-03", "payment.allowedModes", JSON.stringify(["NEFT", "RTGS", "UPI", "Cheque"])],
    ["set-seed-04", "emd.calculationPercent", "2"],
    ["set-seed-05", "securityDeposit.calculationPercent", "5"],
    ["set-seed-06", "document.maxUploadMb", "50"],
    ["set-seed-07", "notification.deadlineReminderDays", JSON.stringify([7, 3, 1])],
    ["set-seed-08", "workflow.requiredApprovals", JSON.stringify(["Finance", "Technical", "Administration"])],
    ["set-seed-09", "backup.retentionDays", "90"],
    ["set-seed-10", "reports.fiscalYearStart", '"04-01"'],
  ].map(([id, key, value], i) => [
    id,
    ORG_ID,
    key,
    value,
    hoursAgo((ROW_COUNT - i) * 12),
    i === 0 ? SEED_USER_ID : "user-seed-02",
  ]);

  insert(lines, "settings", ["id", "org_id", "key", "value_json", "updated_at", "updated_by"], settingsRows);

  const backupRows = Array.from({ length: ROW_COUNT }, (_, i) => {
    const n = i + 1;
    return [
      sid("backup", n),
      ORG_ID,
      businessId("BKP-SEED", n),
      n === 4 ? "scheduled" : n === 8 ? "pre-migration" : "manual",
      `tenderflow-backup-seed-${pad(n)}.zip`,
      `${ORG_ID}/backups/tenderflow-backup-seed-${pad(n)}.zip`,
      240000 + n * 18000,
      sha256(`seed-backup-${n}`),
      180 + n * 12,
      8 + n,
      6,
      "3.0.0",
      ["completed", "completed", "completed", "failed", "completed", "completed", "completed", "completed", "in_progress", "completed"][i],
      n === 4 ? "Nightly backup failed checksum verification." : "Verified local D1 export.",
      SEED_USER_ID,
      hoursAgo(n * 21),
      hoursAgo(n * 5),
    ];
  });

  insert(
    lines,
    "backup_history",
    [
      "id", "org_id", "backup_id", "kind", "file_name", "object_key",
      "size_bytes", "sha256", "record_count", "attachment_count",
      "schema_version", "app_version", "status", "notes", "created_by",
      "created_at", "updated_at",
    ],
    backupRows,
  );

  const migrationRows = [
    ["tender", sid("tender", 1), "imported", null],
    ["site", sid("site", 2), "imported", null],
    ["supervisor", sid("supervisor", 3), "imported", null],
    ["user", "user-seed-04", "skipped", "Duplicate email found in legacy export."],
    ["payment", sid("payment", 5), "imported", null],
    ["document", sid("doc", 6), "imported", null],
    ["agreement", sid("agreement", 7), "failed", "Checksum mismatch during legacy import."],
    ["work_order", sid("work-order", 8), "imported", null],
    ["notification", sid("notif", 9), "skipped", "Notification already exists in target batch."],
    ["audit_log", sid("audit", 10), "imported", null],
  ].map(([entityType, cloudId, status, error], i) => [
    sid("migration", i + 1),
    ORG_ID,
    "BATCH-SEED-2026-001",
    entityType,
    `LEG-SEED-${pad(i + 1)}`,
    cloudId,
    sha256(`seed-migration-${i + 1}`),
    status,
    error,
    SEED_USER_ID,
    hoursAgo((ROW_COUNT - i) * 11),
    hoursAgo((ROW_COUNT - i) * 4),
  ]);

  insert(
    lines,
    "migration_imports",
    [
      "id", "org_id", "batch_id", "entity_type", "legacy_id", "cloud_id",
      "checksum", "status", "error_message", "imported_by", "created_at", "updated_at",
    ],
    migrationRows,
  );

  const pushRows = userRows.map((user, i) => {
    const n = i + 1;
    return [
      sid("push", n),
      ORG_ID,
      user[0],
      `https://push.example.com/subscriptions/seed-${pad(n)}`,
      null,
      sha256(`seed-p256dh-${n}`).slice(0, 88),
      sha256(`seed-auth-${n}`).slice(0, 24),
      JSON.stringify([["deadline", "approval", "payment", "agreement", "work"][i % 5]]),
      hoursAgo(n * 13),
      hoursAgo(n * 3),
    ];
  });

  insert(
    lines,
    "push_subscriptions",
    [
      "id", "org_id", "user_id", "endpoint", "expiration_time", "p256dh",
      "auth", "categories_json", "created_at", "updated_at",
    ],
    pushRows,
  );

  const sqlPath = path.join(
    tmpdir(),
    `tenderflow-seed-all-${crypto.randomUUID()}.sql`,
  );

  try {
    writeFileSync(sqlPath, `${lines.join("\n\n")}\n`, {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });

    const targetFlag = isRemote ? "--remote" : "--local";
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

    console.log(`Seed completed (${targetFlag}).`);
    console.log(`  Rows per table: ${ROW_COUNT}`);
    console.log(
      isRemote
        ? `  Admin login: ${SEED_EMAIL} / <SEED_ADMIN_PASSWORD>`
        : `  Admin login: ${SEED_EMAIL} / ${SEED_PASSWORD}`,
    );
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
