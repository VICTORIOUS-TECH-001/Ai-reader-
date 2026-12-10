const CACHE = "fire-counsel-ai-reader-v3";
const SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/brand/fire-counsel-192.png",
  "/brand/fire-counsel-512.png",
  "/brand/fire-counsel-logo.png",
  "/brand/fire-counsel-flame.png",
  "/brand/dark-ai-background.jpg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function isHashedAsset(pathname) {
  // Vite emits content-hashed files under /assets/; they are immutable.
  return pathname.startsWith("/assets/");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  // The Admin Studio is a separate, always-online HTML entry point. Never
  // serve it from the reader's offline shell cache.
  if (url.pathname === "/admin.html" || url.pathname.startsWith("/admin/")) return;

  if (request.mode === "navigate") {
    // Network-first navigation with an offline shell fallback.
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          void caches.open(CACHE).then((cache) => cache.put("/index.html", copy));
          return response;
        })
        .catch(() => caches.match("/index.html")),
    );
    return;
  }

  if (isHashedAsset(url.pathname)) {
    // Content-hashed build assets are immutable: cache-first is safe.
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok && response.type === "basic") {
              const copy = response.clone();
              void caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  // Everything else (manifest, logos, SVG, favicon) is mutable with a stable
  // URL: go to the network first so deploys take effect immediately, and fall
  // back to the cache when offline.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          void caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request)),
  );
});
