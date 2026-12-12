// 用临时本地服务器安装旧版，更新后立即离线重开。仅测试合成响应，不连接项目后端。
// 环境同 feedback-browser.mjs。运行 node tests/pwa-offline.mjs [新版网站目录] [旧版网站目录]。
// 省略旧版目录时，用当前网页和不同的缓存名模拟上一版。提供真实旧版时建议使用 v2.12.6。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const root = path.resolve(process.argv[2] || fileURLToPath(new URL('../', import.meta.url)));
const previous = process.argv[3] ? path.resolve(process.argv[3]) : root;
const version = source => fs.readFileSync(path.join(source, 'sw.js'), 'utf8').match(/CACHE_NAME = '([^']+)'/)[1];
const nextCache = version(root);
const oldCache = previous === root ? 'campus-wall-previous' : version(previous);
assert.notEqual(oldCache, nextCache);
const browserPath = [
  process.env.BROWSER_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(p => p && fs.existsSync(p));
const browser = await chromium.launch({
  executablePath: browserPath,
  headless: true,
  args: ['--disable-background-networking', '--host-resolver-rules=EXCLUDE 127.0.0.1, MAP * ~NOTFOUND'],
});
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.html': 'text/html',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
};
async function trial({ upgrade, pretty, breakInstall = false }) {
  let old = upgrade;
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' || req.headers.host !== '127.0.0.1:' + server.address().port) {
      res.writeHead(403).end();
      return;
    }
    const { pathname } = new URL(req.url, 'http://127.0.0.1/');
    if (pretty && pathname === '/app.html') {
      res.writeHead(308, { location: '/app' }).end();
      return;
    }
    if (pathname.startsWith('/api/')) {
      res.writeHead(200, { 'content-type': 'application/json' }).end('[]');
      return;
    }
    const base = old ? previous : root;
    const file = path.resolve(base, '.' + (pathname === '/app' ? '/app.html' : pathname));
    if (!file.startsWith(base + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
      res.writeHead(404).end();
      return;
    }
    if (!old && breakInstall === 'css' && pathname === '/styles/confirmation.css') {
      res.writeHead(503).end();
      return;
    }
    let data = fs.readFileSync(file);
    if (!old && breakInstall === 'html' && file.endsWith('app.html'))
      data = data.toString().replace('js/app/main.js?v=', 'js/app/main.js?v=old-');
    if (pathname === '/js/config.js') data = 'window.CAMPUS_BACKEND_CONFIG = {};';
    if (pathname === '/sw.js' && old && previous === root) data = data.toString().replace(nextCache, oldCache);
    res.writeHead(200, {
      'content-type': types[path.extname(file)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(data);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
  try {
    const page = await ctx.newPage(),
      errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const url = origin + (pretty ? '/app' : '/app.html');
    page.setDefaultTimeout(8000);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    if (upgrade) {
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForFunction(async name => (await caches.keys()).includes(name), oldCache);
      old = false;
      const changed = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        const result = new Promise(resolve => {
          navigator.serviceWorker.addEventListener('controllerchange', () => resolve('activated'), { once: true });
          reg.addEventListener(
            'updatefound',
            () => {
              const worker = reg.installing;
              worker.addEventListener('statechange', () => {
                if (worker.state === 'redundant') resolve('redundant');
              });
            },
            { once: true },
          );
          setTimeout(() => resolve('timeout'), 6000);
        });
        await reg.update();
        return await result;
      });
      assert.equal(changed, breakInstall ? 'redundant' : 'activated');
    }
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    const name = breakInstall ? oldCache : nextCache;
    await page.waitForFunction(async key => (await caches.keys()).includes(key), name);
    const cached = await page.evaluate(async name => {
      const cache = await caches.open(name);
      await fetch('/api/private-test');
      return { keys: await caches.keys(), files: (await cache.keys()).map(k => new URL(k.url).pathname) };
    }, name);
    assert.ok(!cached.files.some(k => k.startsWith('/api/')));
    if (!breakInstall) {
      assert.ok(cached.files.includes('/js/confirmation.js') && cached.files.includes('/styles/confirmation.css'));
      assert.ok(!cached.keys.includes(oldCache));
    }
    assert.ok(cached.files.includes('/app.html') || (breakInstall && cached.files.includes('/app')));
    await ctx.setOffline(true);
    const offline = await ctx.newPage();
    offline.on('pageerror', e => errors.push(e.message));
    const target = !breakInstall && pretty ? origin + '/app.html?post=local-preview' : url;
    const response = await offline.goto(target, { waitUntil: 'domcontentloaded', timeout: 8000 });
    assert.equal(response?.status(), 200);
    assert.equal(response.fromServiceWorker(), true);
    assert.ok(await offline.evaluate(() => typeof renderFeed === 'function'));
    if (!breakInstall) {
      const result = await offline.evaluate(() => {
        const sheet = Array.from(document.styleSheets).some(s => s.href?.includes('/styles/confirmation.css'));
        return { sheet, fn: typeof confirmCampusAction, version: APP_VERSION };
      });
      assert.deepEqual(result, { sheet: true, fn: 'function', version: nextCache.split('-v').at(-1) });
      if (pretty) {
        const canonical = await offline.goto(origin + '/app', { waitUntil: 'domcontentloaded', timeout: 8000 });
        assert.equal(canonical?.status(), 200);
        assert.equal(canonical.fromServiceWorker(), true);
        assert.ok(await offline.evaluate(() => typeof confirmCampusAction === 'function'));
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      breakInstall === 'html'
        ? '入口与脚本版本不一致时继续使用旧版'
        : breakInstall
          ? '资源缺失时继续使用旧版'
          : upgrade
            ? '升级后立即断网重开'
            : '首次安装后立即断网重开',
      pretty ? '/app' : '/app.html',
    );
  } finally {
    await ctx.close();
    server.close();
    server.closeAllConnections();
  }
}
let failed = 0;
try {
  for (const scenario of [
    { upgrade: false, pretty: false },
    { upgrade: false, pretty: true },
    { upgrade: true, pretty: false },
    { upgrade: true, pretty: true },
    { upgrade: true, pretty: true, breakInstall: 'css' },
    { upgrade: true, pretty: true, breakInstall: 'html' },
  ]) {
    try {
      await trial(scenario);
    } catch (err) {
      failed++;
      console.error('FAILED', scenario, err.message.slice(0, 290));
    }
  }
} finally {
  await browser.close();
}
assert.equal(failed, 0);
