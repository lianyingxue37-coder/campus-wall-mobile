/**
 * 纸飞机校园墙（子华 × 三彩）Service Worker v1.8.0（Cache-First + Stale-While-Revalidate 极致秒开）
 * - 静态资源优先走本地缓存（二次打开 < 20ms 瞬开），同时后台静默拉取新版更新缓存
 * - 云端 API (/api/sb/* 与 *.supabase.co) 与外部游戏永远直连网络不拦截
 */
const CACHE_NAME = 'campus-wall-v2.7.1';
const ASSETS = [
  './manifest.webmanifest',
  './glass/liquid-glass.css?v=2.7.1',
  './glass/liquid-glass.js?v=2.7.1',
  './styles/app.css?v=2.7.1',
  './styles/landing.css',
  './styles/admin.css?v=2.7.0',
  './js/config.js?v=2.7.1',
  './js/feedback.js?v=2.7.1',
  './js/moderation.js?v=2.7.1',
  './js/supabase-client.js?v=2.7.1',
  './js/data.js?v=2.7.1',
  './js/app.js?v=2.7.1',
  './js/landing.js',
  './js/admin.js?v=2.7.0',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/school-zihua.png',
  './icons/school-sancai.png',
  './icons/blue-fat-fish.png?v=2.7.1',
];

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // API 请求与跨域资源直接走网络，绝不走静态缓存
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          // 跳过 Cloudflare Pages Pretty URLs 的 308 重定向响应，避免导航模式报错
          if (res && res.status === 200 && !res.redirected && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);

      // 命中非重定向缓存直接瞬返（< 20ms），后台静默更新；首次无缓存则走网络
      if (cached && !cached.redirected) {
        return cached;
      }
      return networkFetch;
    })
  );
});
