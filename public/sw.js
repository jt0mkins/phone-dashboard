// Service worker: makes the dashboard installable and lets it start with no Wi-Fi.
// - The page and config: network first (so updates arrive), cached copy when offline.
// - Built assets (hashed file names, never change): cache first.
// - Other sites' APIs (weather, Google, Spotify…) are not touched: the app caches its own data.

const CACHE = 'dash-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './config.example.json', './icons/icon-192.png'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  const fresh = req.mode === 'navigate' || /\.(html|json|webmanifest)$/.test(url.pathname) || url.pathname.endsWith('/');
  if (fresh) {
    // Network first; fall back to the cached copy (or the cached page for any navigation).
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./') : undefined)))
        .then((res) => res || new Response('Offline', { status: 503 })),
    );
    return;
  }

  // Cache first for everything else on this site (hashed JS/CSS/fonts, icons).
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
