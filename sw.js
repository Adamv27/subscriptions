// Service worker: makes the app installable and lets it open without a connection.
// Network-first, so a new deploy shows up on the next load. The cache is used when the
// network fails or is slow. Supabase requests are never touched.

const PREFIX = 'subscriptions-';
const CACHE = `${PREFIX}v1`;
const SLOW_MS = 3000;
const SHELL = [
  './',
  './css/styles.css',
  './js/app.js',
  './js/brands.js',
  './js/bubble.js',
  './js/config.js',
  './js/format.js',
  './js/image.js',
  './js/schedule.js',
  './js/vendor/supabase.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // GitHub Pages sites share one origin, so only clear this app's own old caches.
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(respond(event, req));
});

async function respond(event, req) {
  const cache = await caches.open(CACHE);
  // 'no-cache' revalidates with the server so a fresh deploy is never masked.
  const network = fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res.ok) event.waitUntil(cache.put(req, res.clone()));
    return res;
  });
  network.catch(() => {});

  const cached = await cache.match(req, { ignoreSearch: true })
    ?? (req.mode === 'navigate' ? await cache.match('./') : undefined);
  if (!cached) return network;

  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS, cached));
  return Promise.race([network.catch(() => cached), slow]);
}
