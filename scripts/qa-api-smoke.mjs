#!/usr/bin/env node
/**
 * Live API smoke suite for TenderFlow against a running local dev server.
 *
 * Covers auth/RBAC negatives, list endpoints, a full create -> read -> update ->
 * delete chain for core modules, document upload/download/delete, and validation
 * failures. Run with the dev server already listening:
 *
 *   BASE_URL=http://localhost:3000 node scripts/qa-api-smoke.mjs
 */

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const results = [];
const created = {};

function record(name, ok, notes = "") {
  results.push({ name, ok, notes });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${notes ? ` :: ${notes}` : ""}`);
}

async function login(email, password) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE_URL },
    body: JSON.stringify({ email, password, remember: false }),
  });
  const json = await res.json().catch(() => null);
  const cookies = (res.headers.getSetCookie?.() ?? [])
    .map((c) => c.split(";")[0])
    .filter(Boolean)
    .join("; ");
  return { status: res.status, json, cookie: cookies, csrf: json?.data?.csrfToken ?? null };
}

async function api(ctx, path, { method = "GET", body, form } = {}) {
  const headers = { cookie: ctx?.cookie ?? "", origin: BASE_URL };
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }
  if (ctx?.csrf && !["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers["x-csrf-token"] = ctx.csrf;
  }
  const res = await fetch(`${BASE_URL}${path}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* binary or empty */
  }
  return { status: res.status, json, text, headers: res.headers };
}

function okJson(res) {
  return res.status >= 200 && res.status < 300 && res.json?.ok === true;
}

async function expect(name, fn) {
  try {
    const notes = await fn();
    record(name, true, notes ?? "");
    return true;
  } catch (error) {
    record(name, false, error instanceof Error ? error.message : String(error));
    return false;
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const admin = await login("admin@tenderflow.local", "TenderFlow@2026");
assert(admin.status === 200 && admin.json?.ok && admin.csrf, `admin login failed: HTTP ${admin.status}`);
const viewer = await login("viewer@tenderflow.local", "Viewer@2026");
assert(viewer.status === 200 && viewer.json?.ok, `viewer login failed: HTTP ${viewer.status}`);
const supervisor = await login("supervisor@tenderflow.local", "Supervisor@2026");
assert(supervisor.status === 200 && supervisor.json?.ok, `supervisor login failed: HTTP ${supervisor.status}`);

await expect("GET /api/health is public", async () => {
  const res = await api(null, "/api/health");
  assert(res.status === 200, `HTTP ${res.status}`);
});

await expect("Unauthenticated /api/tenders returns 401", async () => {
  const res = await api(null, "/api/tenders?page=1&pageSize=1");
  assert(res.status === 401, `HTTP ${res.status}`);
});

await expect("Invalid login returns 401", async () => {
  const res = await login(`missing-${stamp}@example.com`, "WrongPass123");
  assert(res.status === 401, `HTTP ${res.status}`);
});

const getEndpoints = [
  "/api/dashboard",
  "/api/calendar",
  "/api/reports",
  "/api/approvals",
  "/api/audit-logs",
  "/api/notifications?countOnly=1",
  "/api/settings",
  "/api/users",
  "/api/tenders?page=1&pageSize=5",
  "/api/payments?page=1&pageSize=5",
  "/api/bank-guarantees?page=1&pageSize=5",
  "/api/agreements?page=1&pageSize=5",
  "/api/work-orders?page=1&pageSize=5",
  "/api/completions?page=1&pageSize=5",
  "/api/sites?page=1&pageSize=5",
  "/api/supervisors?page=1&pageSize=5",
  "/api/daily-updates?page=1&pageSize=5",
  "/api/documents?page=1&pageSize=5",
  "/api/backups",
  "/api/backups/export",
];
for (const path of getEndpoints) {
  await expect(`GET ${path}`, async () => {
    const res = await api(admin, path);
    assert(okJson(res), `HTTP ${res.status} ${res.json?.error?.code ?? res.text.slice(0, 120)}`);
  });
}

await expect("GET /api/push/config returns public config shape", async () => {
  const res = await api(admin, "/api/push/config");
  assert(res.status === 200 && typeof res.json?.configured === "boolean", `HTTP ${res.status}`);
});

await expect("RBAC: viewer cannot create site", async () => {
  const res = await api(viewer, "/api/sites", { method: "POST", body: { siteId: `X-${stamp}` } });
  assert(res.status === 403 || res.status === 400, `HTTP ${res.status}`);
});
await expect("RBAC: viewer cannot manage users", async () => {
  const res = await api(viewer, "/api/users");
  assert(res.status === 403, `HTTP ${res.status}`);
});
await expect("RBAC: supervisor cannot create site", async () => {
  const res = await api(supervisor, "/api/sites", { method: "POST", body: { siteId: `X-${stamp}` } });
  assert(res.status === 403 || res.status === 400, `HTTP ${res.status}`);
});
await expect("CSRF: mutation without token is rejected", async () => {
  const noCsrf = { cookie: admin.cookie, csrf: null };
  const res = await api(noCsrf, "/api/sites", { method: "POST", body: { siteId: `CSRF-${stamp}` } });
  assert(res.status === 403, `HTTP ${res.status}`);
});

// Core CRUD chain
await expect("POST /api/sites creates site", async () => {
  const body = {
    siteId: `SITE-QA-${stamp}`,
    name: `QA Site ${stamp}`,
    department: "Public Works",
    address: "1 QA Road, Ahmedabad",
    district: "Ahmedabad",
    city: "Ahmedabad",
    state: "Gujarat",
    pinCode: "380001",
    description: "QA smoke site",
    status: "Approved",
  };
  const res = await api(admin, "/api/sites", { method: "POST", body });
  assert(okJson(res) && res.json.data.item?.id, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
  created.site = res.json.data.item;
});

await expect("PATCH /api/sites/:id updates site", async () => {
  assert(created.site, "site missing");
  const res = await api(admin, `/api/sites/${created.site.id}`, {
    method: "PATCH",
    body: {
      siteId: created.site.siteId,
      name: `QA Site ${stamp} Updated`,
      department: "Public Works",
      address: "2 QA Road, Ahmedabad",
      district: "Ahmedabad",
      city: "Ahmedabad",
      state: "Gujarat",
      pinCode: "380001",
      description: "QA smoke site updated",
      status: "Approved",
      expectedRevision: created.site.revision,
    },
  });
  assert(okJson(res), `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
  created.site = res.json.data.item;
});

await expect("POST /api/supervisors creates supervisor", async () => {
  assert(created.site, "site missing");
  const body = {
    supervisorId: `SUP-QA-${stamp}`,
    name: `QA Supervisor ${stamp}`,
    mobile: "9876501234",
    email: `qa-sup-${stamp}@example.com`,
    designation: "Site Supervisor",
    assignedSiteId: created.site.id,
    joiningDate: "2026-01-01",
    status: "Approved",
    remarks: "QA smoke supervisor",
  };
  const res = await api(admin, "/api/supervisors", { method: "POST", body });
  assert(okJson(res) && res.json.data.item?.id, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
  created.supervisor = res.json.data.item;
});

await expect("POST /api/tenders creates draft tender", async () => {
  assert(created.site && created.supervisor, "site/supervisor missing");
  const body = {
    tenderId: `TND-QA-${stamp}`,
    tenderNumber: `TND-QA-${stamp}`,
    name: `QA Tender ${stamp}`,
    department: "Public Works",
    category: "Works",
    applicationDate: "2026-01-01",
    submissionDeadline: "2026-02-01",
    amount: 100000,
    emdAmount: 5000,
    feeAmount: 1000,
    siteId: created.site.id,
    siteName: created.site.name,
    district: "Ahmedabad",
    supervisorId: created.supervisor.id,
    supervisorName: created.supervisor.name,
    submit: false,
  };
  const res = await api(admin, "/api/tenders", { method: "POST", body });
  assert(okJson(res) && res.json.data.item?.id, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 240)}`);
  created.tender = res.json.data.item;
});

await expect("GET /api/tenders/:id returns created tender", async () => {
  assert(created.tender, "tender missing");
  const res = await api(admin, `/api/tenders/${created.tender.id}`);
  assert(okJson(res), `HTTP ${res.status}`);
});

await expect("POST /api/tenders/:id/workflow records approval", async () => {
  assert(created.tender, "tender missing");
  const res = await api(admin, `/api/tenders/${created.tender.id}/workflow`, {
    method: "POST",
    body: { outcome: "Under Review", remarks: "QA workflow review", expectedRevision: created.tender.revision },
  });
  assert(okJson(res) && res.json.data.approval?.id, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 240)}`);
  created.tender = res.json.data.tender ?? created.tender;
});

await expect("RBAC: viewer cannot decide tender workflow", async () => {
  assert(created.tender, "tender missing");
  const res = await api(viewer, `/api/tenders/${created.tender.id}/workflow`, {
    method: "POST",
    body: { outcome: "Under Review", remarks: "should fail" },
  });
  assert(res.status === 403, `HTTP ${res.status}`);
});

await expect("PATCH /api/tenders/:id updates tender", async () => {
  assert(created.tender, "tender missing");
  const res = await api(admin, `/api/tenders/${created.tender.id}`, {
    method: "PATCH",
    body: {
      tenderId: created.tender.tenderId,
      tenderNumber: created.tender.tenderNumber,
      name: `${created.tender.name} Updated`,
      department: "Public Works",
      category: "Works",
      applicationDate: "2026-01-01",
      submissionDeadline: "2026-02-01",
      amount: 110000,
      emdAmount: 5500,
      feeAmount: 1100,
      siteId: created.site.id,
      siteName: created.site.name,
      district: "Ahmedabad",
      supervisorId: created.supervisor.id,
      supervisorName: created.supervisor.name,
      expectedRevision: created.tender.revision,
    },
  });
  assert(okJson(res), `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 240)}`);
  created.tender = res.json.data.item;
});

await expect("POST /api/payments creates payment", async () => {
  assert(created.tender, "tender missing");
  const body = {
    paymentId: `PAY-QA-${stamp}`,
    tenderId: created.tender.id,
    feeAmount: 1100,
    emdAmount: 5500,
    paymentType: "Combined",
    paymentMode: "NEFT",
    transactionNumber: `TXN-${stamp}`,
    receiptNumber: `RCP-${stamp}`,
    paymentDate: "2026-01-05",
    bankName: "QA Bank",
    paymentStatus: "Pending Verification",
    remarks: "QA smoke payment",
  };
  const res = await api(admin, "/api/payments", { method: "POST", body });
  assert(okJson(res) && res.json.data.item?.id, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 240)}`);
  created.payment = res.json.data.item;
});

await expect("POST /api/payments/:id/verify verifies payment", async () => {
  assert(created.payment, "payment missing");
  const res = await api(admin, `/api/payments/${created.payment.id}/verify`, {
    method: "POST",
    body: { approved: true, remarks: "QA verified", expectedRevision: created.payment.revision },
  });
  assert(okJson(res), `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 240)}`);
  created.payment = res.json.data.item ?? created.payment;
});

await expect("POST /api/bank-guarantees creates guarantee", async () => {
  assert(created.tender, "tender missing");
  const body = {
    guaranteeId: `BG-QA-${stamp}`,
    guaranteeNumber: `BG-${stamp}`,
    tenderId: created.tender.id,
    guaranteeType: "Performance",
    beneficiary: "QA Beneficiary",
    applicant: "QA Applicant",
    issuingBank: "QA Bank",
    bankBranch: "Main Branch",
    guaranteeAmount: 50000,
    issueDate: "2026-01-01",
    expiryDate: "2027-01-01",
    claimExpiryDate: "2027-02-01",
    status: "Active",
    confirmationStatus: "Pending",
    remarks: "QA smoke guarantee",
  };
  const res = await api(admin, "/api/bank-guarantees", { method: "POST", body });
  assert(okJson(res) && res.json.data.item?.id, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 240)}`);
  created.guarantee = res.json.data.item;
});

await expect("POST /api/agreements creates SD agreement", async () => {
  assert(created.tender, "tender missing");
  const body = {
    agreementId: `AGR-QA-${stamp}`,
    tenderId: created.tender.id,
    agreementNumber: `AGR-${stamp}`,
    agreementDate: "2026-01-10",
    securityDeposit: 5000,
    startDate: "2026-01-15",
    endDate: "2027-01-14",
    contractorName: "QA Contractor",
    approvalStatus: "Approved",
    remarks: "QA smoke agreement",
  };
  const res = await api(admin, "/api/agreements", { method: "POST", body });
  assert(okJson(res) && res.json.data.item?.id, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 240)}`);
  created.agreement = res.json.data.item;
});

await expect("POST /api/work-orders creates work order", async () => {
  assert(created.tender, "tender missing");
  const body = {
    workOrderId: `WO-QA-${stamp}`,
    workOrderNumber: `WON-${stamp}`,
    tenderId: created.tender.id,
    contractorName: "QA Contractor",
    orderDate: "2026-01-15",
    startDate: "2026-01-16",
    expectedCompletionDate: "2026-12-31",
    amount: 100000,
    description: "QA smoke work order",
    supervisorName: created.supervisor.name,
    status: "In Progress",
    remarks: "QA",
  };
  const res = await api(admin, "/api/work-orders", { method: "POST", body });
  assert(okJson(res) && res.json.data.item?.id, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 240)}`);
  created.workOrder = res.json.data.item;
});

await expect("POST /api/completions creates work completion", async () => {
  assert(created.tender && created.workOrder, "tender/work order missing");
  const body = {
    completionId: `WC-QA-${stamp}`,
    tenderId: created.tender.id,
    workOrderId: created.workOrder.id,
    workStartDate: "2026-01-16",
    actualCompletionDate: "2026-06-30",
    approvedAmount: 100000,
    description: "QA smoke completion",
    inspectionDate: "2026-06-30",
    inspectionStatus: "Approved",
    certificateNumber: `CERT-${stamp}`,
    certificateDate: "2026-06-30",
    status: "Completed",
    remarks: "QA",
  };
  const res = await api(admin, "/api/completions", { method: "POST", body });
  assert(okJson(res) && res.json.data.item?.id, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 240)}`);
  created.completion = res.json.data.item;
});

await expect("POST /api/daily-updates creates daily update", async () => {
  assert(created.site && created.supervisor && created.workOrder, "refs missing");
  const body = {
    reportId: `DUP-QA-${stamp}`,
    reportDate: "2026-12-26",
    supervisorId: created.supervisor.id,
    siteId: created.site.id,
    workOrderId: created.workOrder.id,
    workCompleted: "QA work completed",
    progressPercent: 50,
    workersPresent: 10,
    materialsUsed: "Cement",
    issues: "None",
    nextDayPlan: "Continue",
    safetyIncidents: 0,
    status: "On Track",
  };
  const res = await api(admin, "/api/daily-updates", { method: "POST", body });
  assert(okJson(res) && res.json.data.item?.id, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 240)}`);
  created.dailyUpdate = res.json.data.item;
});

await expect("POST /api/notifications regenerate uses calendar data", async () => {
  const res = await api(admin, "/api/notifications", { method: "POST", body: { action: "regenerate" } });
  assert(okJson(res), `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
});

await expect("POST /api/documents/upload uploads text file to R2", async () => {
  const form = new FormData();
  const blob = new Blob([`TenderFlow QA text upload ${stamp}\nLine 2\n`], { type: "text/plain" });
  form.append("file", blob, `qa-upload-${stamp}.txt`);
  form.append("category", "Other Documents");
  form.append("title", `QA Upload ${stamp}`);
  form.append("description", "API smoke text upload");
  form.append("tenderId", created.tender?.id ?? "");
  form.append("source", "Upload");
  const res = await api(admin, "/api/documents/upload", { method: "POST", form });
  assert(okJson(res) && res.json.data.item?.id, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 240)}`);
  created.document = res.json.data.item;
});

await expect("GET /api/documents/:id/file downloads uploaded text", async () => {
  assert(created.document, "document missing");
  const res = await api(admin, `/api/documents/${created.document.id}/file`);
  assert(res.status === 200 && res.text.includes("TenderFlow QA text upload"), `HTTP ${res.status}`);
});

await expect("PATCH /api/documents/:id renames document", async () => {
  assert(created.document, "document missing");
  const res = await api(admin, `/api/documents/${created.document.id}`, {
    method: "PATCH",
    body: { title: `QA Upload ${stamp} Renamed`, fileName: `qa-renamed-${stamp}.txt`, category: "Other Documents" },
  });
  assert(okJson(res), `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
  created.document = res.json.data.item ?? created.document;
});

await expect("PATCH /api/settings accepts valid settings payload", async () => {
  const res = await api(admin, "/api/settings", {
    method: "PATCH",
    body: { autoBackupEnabled: false, autoBackupIntervalMinutes: 60, organizationName: "Gujarat Public Works Authority" },
  });
  assert(okJson(res), `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
});

await expect("POST /api/users creates then PATCH/DELETE deactivates user", async () => {
  const email = `qa-user-${stamp}@example.com`;
  const create = await api(admin, "/api/users", {
    method: "POST",
    body: { name: `QA User ${stamp}`, email, password: "QaPass123", role: "Viewer", isActive: true },
  });
  assert(okJson(create) && create.json.data.user?.id, `create HTTP ${create.status} ${JSON.stringify(create.json).slice(0, 200)}`);
  const id = create.json.data.user.id;
  const patch = await api(admin, `/api/users/${id}`, { method: "PATCH", body: { name: `QA User ${stamp} Updated` } });
  assert(okJson(patch), `patch HTTP ${patch.status}`);
  const del = await api(admin, `/api/users/${id}`, { method: "DELETE" });
  assert(okJson(del), `delete HTTP ${del.status}`);
});

await expect("POST /api/backups/history records backup metadata", async () => {
  const res = await api(admin, "/api/backups/history", {
    method: "POST",
    body: {
      backupId: `QA-BACKUP-${stamp}`,
      kind: "manual",
      fileName: `qa-backup-${stamp}.json`,
      sizeBytes: 128,
      sha256: "",
      recordCount: 1,
      attachmentCount: 0,
      schemaVersion: 5,
      notes: "API smoke backup history",
      status: "completed",
    },
  });
  assert(okJson(res), `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
});

await expect("Validation: POST /api/sites rejects missing name", async () => {
  const res = await api(admin, "/api/sites", { method: "POST", body: { siteId: `BAD-${stamp}` } });
  assert(res.status === 400, `HTTP ${res.status}`);
});
await expect("Validation: POST /api/payments rejects unknown tender", async () => {
  const res = await api(admin, "/api/payments", {
    method: "POST",
    body: {
      paymentId: `BAD-${stamp}`,
      tenderId: crypto.randomUUID(),
      feeAmount: 1,
      emdAmount: 0,
      paymentType: "Tender Fee",
      paymentMode: "NEFT",
      transactionNumber: `BAD-${stamp}`,
      receiptNumber: `BAD-${stamp}`,
      paymentDate: "2026-01-01",
      bankName: "QA Bank",
    },
  });
  assert([400, 404].includes(res.status), `HTTP ${res.status}`);
});
await expect("POST /api/tenders/bulk-delete ignores unknown ids", async () => {
  const res = await api(admin, "/api/tenders/bulk-delete", {
    method: "POST",
    body: { ids: [crypto.randomUUID()] },
  });
  assert(okJson(res) && res.json.data.deletedCount === 0, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
});
await expect("Validation: upload rejects dangerous extension", async () => {
  const form = new FormData();
  form.append("file", new Blob(["x"], { type: "application/octet-stream" }), `evil-${stamp}.exe`);
  form.append("category", "Other Documents");
  const res = await api(admin, "/api/documents/upload", { method: "POST", form });
  assert([400, 415].includes(res.status), `HTTP ${res.status}`);
});

// Cleanup in dependency-safe reverse order
const deletes = [
  ["daily-updates", created.dailyUpdate],
  ["completions", created.completion],
  ["work-orders", created.workOrder],
  ["agreements", created.agreement],
  ["bank-guarantees", created.guarantee],
  ["payments", created.payment],
  ["documents", created.document],
  ["tenders", created.tender],
  ["supervisors", created.supervisor],
  ["sites", created.site],
];
for (const [module, item] of deletes) {
  if (!item?.id) continue;
  await expect(`DELETE /api/${module}/${item.id}`, async () => {
    const res = await api(admin, `/api/${module}/${item.id}`, { method: "DELETE" });
    assert(okJson(res), `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
  });
}

const failures = results.filter((r) => !r.ok);
console.log(JSON.stringify({ baseUrl: BASE_URL, stamp, total: results.length, failures: failures.length, results }, null, 2));
process.exitCode = failures.length ? 1 : 0;
