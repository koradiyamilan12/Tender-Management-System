#!/usr/bin/env node
/** UI login regression: submits the real login form and verifies redirect without credentials in the URL. */
import { chromium } from "playwright-core";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const CHROME_PATH = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const email = process.env.QA_EMAIL ?? "admin@tenderflow.local";
const password = process.env.QA_PASSWORD ?? "TenderFlow@2026";

const browser = await chromium.launch({
  executablePath: CHROME_PATH,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
  await page.fill("#login-email", email);
  await page.fill("#login-password", password);
  await page.click("button[type='submit']");
  try {
    await page.waitForFunction(() => window.location.pathname === "/dashboard", null, { timeout: 15000 });
  } catch (error) {
    const bodyText = await page.locator("body").innerText().catch(() => "");
    console.log(JSON.stringify({ ok: false, url: page.url(), bodyText: bodyText.slice(0, 1000), errors, error: String(error) }, null, 2));
    process.exitCode = 1;
    await context.close();
    process.exit(1);
  }
  const url = page.url();
  const leaked = url.includes("password=") || url.includes("email=");
  console.log(JSON.stringify({ ok: !leaked && errors.length === 0, url, errors }, null, 2));
  process.exitCode = leaked || errors.length ? 1 : 0;
  await context.close();
} finally {
  await browser.close();
}
