import { defineCloudflareConfig } from "@opennextjs/cloudflare";

/**
 * OpenNext Cloudflare configuration.
 *
 * We intentionally omit an R2 ISR cache bucket here because TenderFlow's
 * dashboard routes are dynamic, authenticated, per-user views that must NEVER
 * be cached in a shared cache. Keeping R2 strictly for private document
 * binaries (`DOCUMENTS`) avoids unnecessary cache bucket setup and charges.
 */
export default defineCloudflareConfig({});
