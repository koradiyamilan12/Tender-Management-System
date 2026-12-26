#!/usr/bin/env node
/**
 * Browser smoke suite for TenderFlow using system Chrome via playwright-core.
 *
 * Usage:
 *   node scripts/qa-browser-smoke.mjs
 *   BASE_URL=http://localhost:3000 node scripts/qa-browser-smoke.mjs
 */

import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const CHROME_PATH = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const OUT_DIR = path.join(process.cwd(), ".audit", "qa", "screenshots");
const results = [];

function slugify(value) {
  return value.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "page";
}

async function waitForApp(page) {
  await page.waitForLoadState("domcontentloaded");
  await page.waitForSelector("main, [role='main'], form", { timeout: 15000 }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(300);
}

async function checkPage(page, route, label, viewportName) {
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const badResponses = [];

  const onConsole = (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  };
  const onPageError = (err) => pageErrors.push(String(err));
  const onRequestFailed = (req) => {
    if (req.url().startsWith(BASE_URL) || req.url().includes("localhost:3000")) {
      failedRequests.push(`${req.method()} ${req.url()} :: ${req.failure()?.errorText ?? "failed"}`);
    }
  };
  const onResponse = (res) => {
    const url = res.url();
    if ((url.includes("/api/") || url.endsWith(".tsx") || url.includes("/_next/")) && res.status() >= 400) {
      badResponses.push(`${res.status()} ${res.request().method()} ${url}`);
    }
  };

  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("requestfailed", onRequestFailed);
  page.on("response", onResponse);

  const started = Date.now();
  let status = "pass";
  let notes = [];
  try {
    const response = await page.goto(`${BASE_URL}${route}`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await waitForApp(page);
    const metrics = await page.evaluate(() => {
      const text = document.body?.innerText ?? "";
      return {
        title: document.title,
        textLength: text.trim().length,
        hasMain: Boolean(document.querySelector("main, [role='main']")),
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      };
    });
    if (!response || response.status() >= 400) {
      status = "fail";
      notes.push(`HTTP ${response?.status() ?? "none"}`);
    }
    if (metrics.textLength < 40) {
      status = "fail";
      notes.push("Page body is empty or too short");
    }
    if (viewportName === "mobile" && metrics.horizontalOverflow) {
      status = "fail";
      notes.push(`Horizontal overflow ${metrics.scrollWidth}px > ${metrics.innerWidth}px`);
    }
    const seriousFailedRequests = failedRequests.filter(
      (line) => !line.includes("net::ERR_ABORTED") && !line.includes("hot-update.js"),
    );
    const seriousBadResponses = badResponses.filter((line) => {
      const statusCode = Number(line.split(" ", 1)[0]);
      return statusCode >= 500 || statusCode === 401 || statusCode === 403 || statusCode === 400;
    });
    const hydrationErrors = consoleErrors.filter((line) => line.includes("hydrated but some attributes"));
    const otherConsoleErrors = consoleErrors.filter((line) => !line.includes("hydrated but some attributes"));
    if (hydrationErrors.length) notes.push(`hydration-mismatch x${hydrationErrors.length}`);
    if (otherConsoleErrors.length) notes.push(`console-errors x${otherConsoleErrors.length}`);
    if (pageErrors.length || seriousFailedRequests.length || seriousBadResponses.length) {
      status = "fail";
      notes.push("serious browser/network errors detected");
    }
  } catch (error) {
    status = "fail";
    notes.push(error instanceof Error ? error.message : String(error));
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
    page.off("requestfailed", onRequestFailed);
    page.off("response", onResponse);
  }

  if (status === "fail") {
    mkdirSync(OUT_DIR, { recursive: true });
    const shot = path.join(OUT_DIR, `${viewportName}-${slugify(label)}.png`);
    await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
    notes.push(`screenshot=${shot}`);
  }

  results.push({
    viewport: viewportName,
    route,
    label,
    status,
    durationMs: Date.now() - started,
    notes,
    consoleErrors,
    pageErrors,
    failedRequests,
    badResponses,
  });
}

async function login(context) {
  const response = await context.request.post(`${BASE_URL}/api/auth/login`, {
    data: { email: "admin@tenderflow.local", password: "TenderFlow@2026", remember: true },
    headers: { Origin: BASE_URL, "Content-Type": "application/json" },
  });
  if (!response.ok()) {
    throw new Error(`Login failed: HTTP ${response.status()} ${await response.text()}`);
  }
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "domcontentloaded" });
  await waitForApp(page);
  return page;
}

const browser = await chromium.launch({
  executablePath: CHROME_PATH,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await login(context);

  const tenderId = await page.evaluate(async () => {
    const res = await fetch("/api/tenders?page=1&pageSize=1", { credentials: "same-origin" });
    const json = await res.json();
    return json?.data?.items?.[0]?.id ?? null;
  });

  const routes = [
    ["/dashboard", "Dashboard"],
    ["/calendar", "Calendar"],
    ["/reports", "Reports"],
    ["/tenders", "Tenders"],
    ["/approvals", "Approvals"],
    ["/bank-guarantees", "Bank Guarantees"],
    ["/payments", "Payments"],
    ["/sd-agreements", "Security Deposits"],
    ["/work-orders", "Work Orders"],
    ["/work-completion", "Work Completion"],
    ["/sites", "Sites"],
    ["/supervisors", "Supervisors"],
    ["/supervisor-updates", "Daily Site Reports"],
    ["/documents", "Documents"],
    ["/notifications", "Notifications"],
    ["/audit-logs", "Activity History"],
    ["/settings", "Settings & Backup"],
    ["/settings/users", "Users & Roles"],
    ["/settings/pwa", "App Settings"],
    ["/tenders/new", "Register Tender"],
    ...(tenderId ? [
      [`/tenders/${tenderId}`, "Tender Detail"],
      [`/tenders/${tenderId}/edit`, "Edit Tender"],
    ] : []),
  ];

  for (const [route, label] of routes) {
    await checkPage(page, route, label, "desktop");
  }

  await context.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mobilePage = await login(mobileContext);
  const mobileRoutes = [
    ["/dashboard", "Dashboard"],
    ["/tenders", "Tenders"],
    ["/documents", "Documents"],
    ["/settings", "Settings & Backup"],
    ["/tenders/new", "Register Tender"],
  ];
  for (const [route, label] of mobileRoutes) {
    await checkPage(mobilePage, route, label, "mobile");
  }
  await mobileContext.close();
} finally {
  await browser.close();
}

const failures = results.filter((r) => r.status === "fail");
console.log(JSON.stringify({ baseUrl: BASE_URL, total: results.length, failures: failures.length, results }, null, 2));
if (failures.length) process.exitCode = 1;
