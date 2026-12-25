/* eslint-disable no-restricted-globals */
/**
 * TenderFlow Lightweight Service Worker (Online-First PWA)
 *
 * Strategy matrix:
 *  - Precache (install): manifest, favicons, icons
 *  - Cache First: Versioned /_next/static/* immutable chunks, icons, fonts, images
 *  - Network First: manifest requests (never caches private HTML or API data)
 *
 * Security invariants:
 *  - NEVER caches /api/*, authenticated dashboard HTML, private documents, or session data
 *  - NEVER caches cross-origin requests
 *  - NEVER calls skipWaiting() automatically — waits for explicit UI confirmation
 */

const SW_VERSION = "5.0.0";
const CACHE_PREFIX = "tenderflow-";
const PRECACHE_NAME = `${CACHE_PREFIX}precache-v${SW_VERSION}`;
const STATIC_CACHE_NAME = `${CACHE_PREFIX}static-v${SW_VERSION}`;

const ALL_CACHES = new Set([PRECACHE_NAME, STATIC_CACHE_NAME]);

const PRECACHE_URLS = [
  "/manifest.webmanifest",
  "/favicon.svg",
  "/icons/icon-192x192.png",
  "/icons/favicon-32x32.png",
];

const NEVER_CACHE_PATHS = [
  "/api/",
  "/oauth",
  "/auth/",
  "/_next/data/",
  "/settings/",
];

const IMMUTABLE_EXT_RE = /\.(?:woff2?|ttf|otf|eot|png|jpe?g|webp|gif|svg|ico)$/i;

function isSensitiveOrUnsafeRequest(request, url) {
  if (request.method !== "GET") return true;
  if (url.origin !== self.location.origin) return true;
  if (request.headers.has("authorization")) return true;
  if (request.headers.has("range")) return true;
  for (const prefix of NEVER_CACHE_PATHS) {
    if (url.pathname.startsWith(prefix)) return true;
  }
  return false;
}

function isCacheableResponse(response) {
  if (!response || !response.ok) return false;
  if (response.type !== "basic") return false;
  const cacheControl = (response.headers.get("cache-control") || "").toLowerCase();
  if (cacheControl.includes("no-store") || cacheControl.includes("private")) {
    return false;
  }
  return true;
}

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error("Network timeout"));
    }, timeoutMs);
    fetch(request, { signal: controller.signal })
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

// ---------- Install: Precache Brand Icons & Manifest ----------
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(PRECACHE_NAME).then((cache) =>
      Promise.allSettled(
        PRECACHE_URLS.map(async (url) => {
          try {
            const response = await fetch(new Request(url, { cache: "reload" }));
            if (isCacheableResponse(response)) {
              await cache.put(url, response.clone());
            }
          } catch {
            /* Individual precache miss should not block SW install */
          }
        }),
      ),
    ),
  );
});

// ---------- Activate: Remove Obsolete Cache Versions ----------
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && !ALL_CACHES.has(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// ---------- Fetch Routing ----------
self.addEventListener("fetch", (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (isSensitiveOrUnsafeRequest(request, url)) {
    return;
  }

  // 1. Cache First: Next.js immutable static chunks, icons, fonts, images
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/favicon.ico" ||
    url.pathname === "/favicon.svg" ||
    IMMUTABLE_EXT_RE.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (isCacheableResponse(response)) {
            const copy = response.clone();
            caches.open(STATIC_CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
    return;
  }

  // 2. Manifest: Network First with precache fallback
  if (url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      fetchWithTimeout(request, 4000)
        .then((response) => {
          if (isCacheableResponse(response)) {
            const copy = response.clone();
            caches.open(PRECACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match("/manifest.webmanifest")),
    );
  }
});

// ---------- Message API (Controlled Update & Static Cache Clear) ----------
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (data.type === "GET_VERSION" && event.ports?.[0]) {
    event.ports[0].postMessage({ version: SW_VERSION });
    return;
  }

  if (data.type === "CLEAR_STATIC_CACHE" && event.ports?.[0]) {
    const port = event.ports[0];
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith(CACHE_PREFIX)).map((k) => caches.delete(k)),
        ),
      )
      .then(() => port.postMessage({ ok: true }))
      .catch(() => port.postMessage({ ok: false }));
  }
});

// ---------- Web Push Notifications (Optional; requires server-side VAPID sender) ----------
self.addEventListener("push", (event) => {
  let payload = {
    title: "TenderFlow Alert",
    body: "You have a new notification in TenderFlow.",
    url: "/notifications",
    tag: "tenderflow-general",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || payload.body,
        url: typeof parsed.url === "string" && parsed.url.startsWith("/") ? parsed.url : "/notifications",
        tag: parsed.tag || payload.tag,
        category: parsed.category,
      };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192x192.png",
      badge: "/icons/favicon-32x32.png",
      tag: payload.tag,
      renotify: false,
      data: { url: payload.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    event.notification?.data?.url &&
    typeof event.notification.data.url === "string" &&
    event.notification.data.url.startsWith("/")
      ? event.notification.data.url
      : "/notifications";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (new URL(client.url).origin === self.location.origin) {
            client.navigate(targetUrl).catch(() => {});
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
