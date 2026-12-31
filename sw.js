/**
 * 纸飞机校园墙（四校联校版）Service Worker
 * - 静态资源优先走本地缓存（二次打开 < 20ms 瞬开），同时后台静默拉取新版更新缓存
 * - 云端 API (/api/sb/* 与 *.supabase.co) 与外部游戏永远直连网络不拦截
 */
// 分开存放源码页与合并脚本版，切换构建类型时不污染仍在工作的旧缓存。
const CACHE_NAME = 'campus-wall-source-v2.19.4';
const ASSETS = [
  './manifest.webmanifest',
  './admin-manifest.webmanifest',
  './glass/liquid-glass.css?v=2.19.4',
  './glass/liquid-glass.js?v=2.19.4',
  './styles/app.css?v=2.19.4',
  './styles/confirmation.css?v=2.19.4',
  './styles/invites.css?v=2.19.4',
  './icons/invite-flight.webp',
  './styles/landing.css?v=2.19.4',
  './styles/admin.css?v=2.19.4',
  './js/config.js?v=2.19.4',
  './js/invite-link.js?v=2.19.4',
  './js/feedback.js?v=2.19.4',
  './js/moderation.js?v=2.19.4',
  './js/supabase-client.js?v=2.19.4',
  './js/data.js?v=2.19.4',
  './js/confirmation.js?v=2.19.4',
  './js/app/core.js?v=2.19.4',
  './js/app/shell.js?v=2.19.4',
  './js/app/motion.js?v=2.19.4',
  './js/app/motion-pack.js?v=2.19.4',
  './js/app/navigation.js?v=2.19.4',
  './js/app/live-list.js?v=2.19.4',
  './js/app/notifications.js?v=2.19.4',
  './js/app/feed.js?v=2.19.4',
  './js/app/tabs.js?v=2.19.4',
  './js/app/compose.js?v=2.19.4',
  './js/app/posts.js?v=2.19.4',
  './js/app/social.js?v=2.19.4',
  './js/vendor/qrcode-generator.js?v=2.19.4',
  './js/app/share-card.js?v=2.19.4',
  './js/app/invites.js?v=2.19.4',
  './js/app/account.js?v=2.19.4',
  './js/app/settings.js?v=2.19.4',
  './js/app/ai-chat.js?v=2.19.4',
  './js/app/trial-wallet.js?v=2.19.4',
  './js/app/redeem.js?v=2.19.4',
  './js/app/mute.js?v=2.19.4',
  './js/app/checkin.js?v=2.19.4',
  './js/app/compose-photos.js?v=2.19.4',
  './js/app/chat-images.js?v=2.19.4',
  './js/app/mentions.js?v=2.19.4',
  './js/app/ai-subscription.js?v=2.19.4',
  './js/app/alerts.js?v=2.19.4',
  './js/app/sync.js?v=2.19.4',
  './js/app/discovery.js?v=2.19.4',
  './js/app/game.js?v=2.19.4',
  './js/app/chem-lab.js?v=2.19.4',
  './js/app/events.js?v=2.19.4',
  './js/app/ny2027.js?v=2.19.4',
  './js/app/main.js?v=2.19.4',
  './js/landing.js?v=2.19.4',
  './js/admin-invites.js?v=2.19.4',
  './js/admin-redeem.js?v=2.19.4',
  './js/admin-moderation.js?v=2.19.4',
  './js/admin.js?v=2.19.4',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/school-zihua.png',
  './icons/school-sancai.png',
  './icons/school-yichu.png',
  './icons/school-sichu.png',
  './icons/blue-fat-fish.png?v=2.7.1',
];

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// 点击后台系统通知栏提醒时，自动拉起纸飞机页面并通知前端跳转到对应私信/通知
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const payload = (event.notification && event.notification.data) || {};
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url && client.url.includes(self.location.origin)) {
          client.focus();
          client.postMessage({ type: 'OPEN_ALERT_TARGET', data: payload });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('./app.html');
      }
    })
  );
});

const APP_PAGE = new URL('./app.html', self.registration.scope);
const APP_ROUTE = new URL('./app', self.registration.scope);
function isAppPage(url) {
  return url.origin === APP_PAGE.origin && (url.pathname === APP_PAGE.pathname || url.pathname === APP_ROUTE.pathname);
}

// 静态托管的回退页面可能对丢失的 JS / CSS 也返回 200。安装和后台刷新均不能用它覆盖有效资源。
function validAsset(url, response) {
  if (response.status !== 200) return false;
  if (!/\.(?:js|css)(?:[?#]|$)/i.test(url)) return true;
  const mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  return mime !== 'text/html' && mime !== 'application/xhtml+xml' && response.headers.get('content-length') !== '0';
}

// 首次访问还没有受控页面，升级时旧缓存又会被清理。切换前必须准备好同一版的公开入口。
async function installAppShell() {
  const response = await fetch(APP_PAGE.href, { credentials: 'omit', mode: 'same-origin', cache: 'reload' });
  if (response.status !== 200 || !isAppPage(new URL(response.url))) throw new Error('校园墙入口暂不可用');
  const html = await response.text();
  // 源码页与 www 打包页各自只有一个主入口。精确匹配版本，避免把 .30 当作 .3。
  const main = ASSETS.find((path) => path.startsWith('./js/app.bundle.js?') || path.startsWith('./js/app/main.js?'));
  if (!main || !html.includes('src="' + main.slice(2) + '"')) throw new Error('入口页面与资源版本不一致');

  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    ASSETS.map((url) =>
      fetch(url, { credentials: 'omit', mode: 'same-origin', cache: 'reload' }).then((res) => {
        if (!validAsset(url, res)) throw new Error(`预缓存失败: ${url}`);
        return cache.put(url, res);
      })
    )
  );
  // 静态站可能把 /app.html 重定向到 /app。导航离线回退需要没有重定向标记的响应。
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.set('content-type', 'text/html; charset=utf-8');
  await cache.put(APP_PAGE.href, new Response(html, { headers }));
  await self.skipWaiting();
}

self.addEventListener('install', (event) => {
  event.waitUntil(installAppShell());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('campus-wall-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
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

  // HTML 页面导航请求走 Network-First：确保网页版与官网「只要刷新 1 次就立即用上最新版」，断网时优雅回退本地缓存
  const isHtmlNav =
    req.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html') ||
    url.pathname === '/app' ||
    url.pathname === '/admin';

  if (isHtmlNav) {
    if (isAppPage(url)) {
      // 分享链接等查询参数只用于当前导航，离线时统一使用安装时验证过的静态入口。
      event.respondWith(fetch(req).catch(() => caches.match(APP_PAGE.href, { cacheName: CACHE_NAME })));
      return;
    }
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && !res.redirected && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => caches.match(req, { cacheName: CACHE_NAME }))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { cacheName: CACHE_NAME }).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          // 跳过 Cloudflare Pages Pretty URLs 的 308 重定向响应，避免导航模式报错
          if (res && !res.redirected && res.type === 'basic' && validAsset(url.pathname, res)) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);

      // 带版本号的静态资源命中缓存 < 20ms 瞬返，同时后台静默刷新
      if (cached && !cached.redirected) {
        return cached;
      }
      return networkFetch;
    })
  );
});
