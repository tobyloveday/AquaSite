// AquaSite service worker: lets the app open with no signal.
// - App code, fonts and images: kept once downloaded (file names change on
//   every release, so old copies are never wrong).
// - Pages: always fetched fresh when there's signal; the last copy is used
//   when there isn't. Project and visit pages use ?id=, so one copy of each
//   page works for every project and visit.
// - Photos: kept once viewed.
// - API data and uploads are handled by the app itself.

const STATIC = "aquasite-static-v1";
const PAGES = "aquasite-pages-v1";
const PHOTOS = "aquasite-photos-v1";
const KEEP = [STATIC, PAGES, PHOTOS];
const APP_PAGES = ["/dashboard", "/projects", "/project", "/visit", "/map", "/account"];
const PAGE_TIMEOUT_MS = 8000;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("aquasite-") && !KEEP.includes(name)) await caches.delete(name);
      }
      await self.clients.claim();
    })()
  );
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

async function cacheFirst(cacheName, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === "basic") await cache.put(request, res.clone());
  return res;
}

const pageKey = (url) => url.origin + url.pathname;

function offlinePage() {
  return new Response(
    `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>No signal – AquaSite</title></head>
<body style="font-family:system-ui,sans-serif;padding:24px;color:#124B6C;background:#f8fafc">
<h1 style="font-size:22px">No signal</h1>
<p style="color:#334155">This page hasn't been opened on this phone before, so it can't be shown offline.</p>
<p><a href="/projects" style="color:#124B6C">Go to projects</a></p>
</body></html>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

async function page(request) {
  const url = new URL(request.url);
  const cache = await caches.open(PAGES);
  try {
    const res = await withTimeout(fetch(request), PAGE_TIMEOUT_MS);
    if (res.ok && !res.redirected && res.type === "basic") await cache.put(pageKey(url), res.clone());
    return res;
  } catch {
    return (
      (await cache.match(pageKey(url), { ignoreVary: true })) ||
      // The app's front door: open the dashboard when there's no signal.
      (url.pathname === "/" ? await cache.match(url.origin + "/dashboard", { ignoreVary: true }) : undefined) ||
      offlinePage()
    );
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;

  if (
    path.startsWith("/_next/static/") ||
    path.startsWith("/fonts/") ||
    path.startsWith("/brand/") ||
    /^\/icon-\d+\.png$/.test(path) ||
    path === "/manifest.json"
  ) {
    event.respondWith(cacheFirst(STATIC, request));
    return;
  }
  if (/^\/api\/photos\/[^/]+$/.test(path)) {
    event.respondWith(cacheFirst(PHOTOS, request));
    return;
  }
  if (path.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(page(request));
    return;
  }
  // In-app page changes: with no signal, fail quickly so the app loads the
  // full page instead (which comes from the copy above).
  if (request.headers.get("RSC") === "1") {
    event.respondWith(withTimeout(fetch(request), PAGE_TIMEOUT_MS).catch(() => Response.error()));
  }
});

// Fetch the main pages and the code they need, so they open offline even if
// they haven't been visited yet.
async function warm() {
  const pages = await caches.open(PAGES);
  const assets = new Set();
  for (const path of APP_PAGES) {
    try {
      const res = await fetch(path, { credentials: "same-origin" });
      if (!res.ok || res.redirected) continue;
      const html = await res.clone().text();
      await pages.put(self.location.origin + path, res);
      for (const m of html.matchAll(/\/_next\/static\/[^"'\s)\\]+/g)) assets.add(m[0]);
      for (const m of html.matchAll(/static\/(?:chunks|css|media)\/[^"'\s)\\]+/g)) assets.add("/_next/" + m[0]);
    } catch {
      return; // signal dropped
    }
  }
  const stat = await caches.open(STATIC);
  for (const a of assets) {
    if (await stat.match(a)) continue;
    try {
      const res = await fetch(a);
      if (res.ok) await stat.put(a, res);
    } catch {
      return;
    }
  }
}

// Code the page loaded before this service worker took charge.
async function keep(urls) {
  const stat = await caches.open(STATIC);
  for (const u of urls) {
    const url = new URL(u, self.location.origin);
    if (url.origin !== self.location.origin || !url.pathname.startsWith("/_next/static/")) continue;
    if (await stat.match(url.href)) continue;
    try {
      const res = await fetch(url.href);
      if (res.ok) await stat.put(url.href, res);
    } catch {
      return;
    }
  }
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "warm") event.waitUntil(warm());
  if (event.data?.type === "keep" && Array.isArray(event.data.urls)) event.waitUntil(keep(event.data.urls));
  if (event.data?.type === "clear") {
    event.waitUntil(Promise.all(KEEP.filter((n) => n !== STATIC).map((n) => caches.delete(n))));
  }
});
