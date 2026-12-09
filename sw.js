const CACHE_NAME = 'campus-wall-v1.5.0';
const ASSETS = [
  './',
  './index.html',
  './app.html',
  './manifest.webmanifest',
  './glass/liquid-glass.css',
  './glass/liquid-glass.js',
  './styles/app.css',
  './styles/landing.css',
  './js/config.js',
  './js/moderation.js',
  './js/supabase-client.js',
  './js/data.js',
  './js/app.js',
  './js/landing.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
