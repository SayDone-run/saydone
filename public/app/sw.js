/* SayDone iPhone PWA Service Worker — dual-base safe (works at /app/ and /<repo>/app/) */
const CACHE_NAME = "saydone-pwa-0.3.0";

self.addEventListener("install", (event) => {
  const scopeUrl = self.registration.scope;
  const precache = [
    scopeUrl,
    new URL("manifest.webmanifest", scopeUrl).href,
    new URL("icon-180.png", scopeUrl).href,
    new URL("icon-192.png", scopeUrl).href,
    new URL("icon-512.png", scopeUrl).href,
  ];
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(precache.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: network-first, fall back to cached /app/ shell for offline reload
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const direct = await cache.match(req, { ignoreSearch: true });
          if (direct) return direct;
          const shell = await cache.match(self.registration.scope, { ignoreSearch: true });
          return shell || Response.error();
        })
    );
    return;
  }

  // Static assets (Next.js chunks, CSS, fonts, icons): cache-first with background refresh
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req);
      const netPromise = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            cache.put(req, res.clone());
          }
          return res;
        })
        .catch(() => cached || Response.error());
      return cached || netPromise;
    })
  );
});
