const CACHE_NAME = "panel-board-builder-v27";

const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./po.js",
  "./admin.js",
  "./db.js",
  "./data.js",
  "./busbars.js",
  "./assemblies.js",
  "./seed_extra.js",
  "./box_seed.js",
  "./manifest.json",
  "./icons/jn-pwa-icon-192.png",
  "./icons/jn-pwa-icon-512.png",
  "./icons/jn-pwa-icon-maskable-512.png"
];

// 1. INSTALL: Cache app shell & activate immediately
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

// 2. ACTIVATE: Purge old cache versions instantly
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// 3. FETCH: network first, so a new version is used on the very next load.
//    Offline (or if the network is very slow) the cached copy is used instead.
self.addEventListener("fetch", (event) => {
  // Only intercept standard GET requests
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  // Skip caching cross-origin requests or browser extensions
  if (url.origin !== self.location.origin) return;

  event.respondWith(networkFirst(event.request));
});

function networkFirst(request) {
  const cached = caches.match(request, { ignoreSearch: true });
  const network = fetch(request, { cache: "no-cache" }).then((response) => {
    if (response && response.status === 200) {
      const copy = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
    }
    return response;
  });

  return new Promise((resolve) => {
    let settled = false;
    const finish = (response) => {
      if (settled || !response) return false;
      settled = true;
      clearTimeout(timer);
      resolve(response);
      return true;
    };
    // A slow connection should not block the app: after 4s fall back to the
    // cached copy (the network request keeps going and refreshes the cache).
    const timer = setTimeout(() => { cached.then((c) => finish(c)); }, 4000);
    network.then(
      (response) => finish(response),
      () => cached.then((c) => { if (!finish(c)) { settled = true; clearTimeout(timer); resolve(Response.error()); } })
    );
  });
}
