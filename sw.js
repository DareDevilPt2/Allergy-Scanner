// Service worker: lets the app open without a connection (it then shows the
// offline message). Product lookups always go to the network and are never
// cached, so results are never stale.
// Bump VERSION whenever you change any app file, so phones pick up the update.
const VERSION = 'v1.0.0';
const CACHE = `allergen-scanner-${VERSION}`;
const SHELL = [
  './',
  './index.html',
  './css/style.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './js/app.js',
  './js/allergens.js',
  './js/matcher.js',
  './js/barcode.js',
  './js/off-api.js',
  './js/alternatives.js',
  './js/store-links.js',
  './js/store-config.js',
  './js/app-config.js',
  './js/analytics.js',
  './js/scanner.js',
  './js/storage.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('allergen-scanner-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Same-origin app files: network first (so updates show up), cache as fallback.
// Everything else (Open Food Facts, jsDelivr, GoatCounter, stores): not touched.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))),
  );
});
