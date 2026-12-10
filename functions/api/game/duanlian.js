/**
 * Cloudflare Pages Edge Function: 《断链 · 1V1 格斗》极速连贯直跳桥 (/api/game/duanlian)
 * 解决国内进不去与无法连贯返回的 3 个核心痛点：
 * 1. 边缘缓存加速拉取单文件游戏 HTML，并移除在中国大陆会阻塞渲染 30 秒以上的 Google Fonts 外链；
 * 2. 阻止子路径覆盖纸飞机主站 Service Worker；
 * 3. 注入原生级「强制横屏 + 全屏」逻辑与可收起悬浮「‹ 返回纸飞机」液态胶囊，实现无缝进出闭环。
 */

const GAME_UPSTREAM = 'https://duanliangame.github.io/';

function isSafeReturnUrl(raw) {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return (
      u.protocol === 'https:' ||
      u.protocol === 'http:'
    ) && (
      u.hostname === 'campus-wall-mobile.pages.dev' ||
      u.hostname.endsWith('.campus-wall-mobile.pages.dev') ||
      /\.edgeone\.(app|site|cool|dev)$/i.test(u.hostname) ||
      u.hostname === 'lianyingxue37-coder.github.io' ||
      u.hostname === 'localhost' ||
      u.hostname === '127.0.0.1'
    );
  } catch {
    return false;
  }
}

function buildBridgeInjection(safeReturnUrl) {
  const escapedReturn = JSON.stringify(safeReturnUrl);
  return `
<!-- 纸飞机 × 《断链》连贯横屏返回桥 -->
<style id="zf-game-bridge-style">
  #zfReturnDock {
    position: fixed;
    top: max(10px, env(safe-area-inset-top, 10px));
    left: max(10px, env(safe-area-inset-left, 10px));
    z-index: 2147483647;
    display: flex;
    align-items: center;
    gap: 6px;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
    user-select: none;
    -webkit-user-select: none;
    touch-action: manipulation;
  }
  .zf-pill-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 34px;
    padding: 0 13px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.28);
    background: rgba(18, 22, 34, 0.72);
    backdrop-filter: blur(16px) saturate(160%);
    -webkit-backdrop-filter: blur(16px) saturate(160%);
    color: #ffffff;
    font-size: 12.5px;
    font-weight: 700;
    letter-spacing: 0.01em;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.34);
    cursor: pointer;
    transition: transform 0.16s ease, opacity 0.2s ease, background 0.2s ease;
  }
  .zf-pill-btn:active {
    transform: scale(0.93);
  }
  .zf-pill-btn.zf-mini {
    width: 34px;
    padding: 0;
    justify-content: center;
    font-size: 14px;
  }
  #zfReturnDock.collapsed .zf-label-text,
  #zfReturnDock.collapsed #zfLandscapeBtn {
    display: none;
  }
  #zfReturnDock.collapsed #zfBackBtn {
    width: 34px;
    padding: 0;
    justify-content: center;
    opacity: 0.56;
  }
  #zfReturnDock.collapsed #zfToggleBtn {
    display: none;
  }
</style>
<div id="zfReturnDock" aria-label="纸飞机快捷返回栏">
  <button type="button" class="zf-pill-btn" id="zfBackBtn" title="返回纸飞机校园墙">
    <span>‹</span>
    <span class="zf-label-text">返回纸飞机</span>
  </button>
  <button type="button" class="zf-pill-btn zf-mini" id="zfLandscapeBtn" title="强制全屏横屏" aria-label="强制全屏横屏">⛶</button>
  <button type="button" class="zf-pill-btn zf-mini" id="zfToggleBtn" title="收起防误触" aria-label="收起">–</button>
</div>
<script id="zf-game-bridge-script">
(function () {
  var RETURN_URL = ${escapedReturn};
  var dock = document.getElementById('zfReturnDock');
  var backBtn = document.getElementById('zfBackBtn');
  var landBtn = document.getElementById('zfLandscapeBtn');
  var toggleBtn = document.getElementById('zfToggleBtn');
  var collapseTimer = 0;

  function lockLandscape() {
    try {
      var el = document.documentElement;
      var req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
      if (!document.fullscreenElement && req) {
        var p = req.call(el);
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {}
    try {
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(function () {});
      }
    } catch (e) {}
  }

  function unlockOrientation() {
    try {
      if (screen.orientation && screen.orientation.unlock) {
        screen.orientation.unlock();
      }
    } catch (e) {}
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(function () {});
      }
    } catch (e) {}
  }

  function goBackToApp() {
    unlockOrientation();
    if (RETURN_URL) {
      window.location.replace(RETURN_URL);
      return;
    }
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.location.href = '/app#tab=games&from=game';
    }
  }

  // 进入即尝试锁横屏；并在用户首次触屏点击时再次触发（满足移动端浏览器手势解锁要求）
  lockLandscape();
  var armed = false;
  function armOnce(ev) {
    if (armed) return;
    if (dock && dock.contains(ev.target)) return;
    armed = true;
    lockLandscape();
  }
  document.addEventListener('pointerdown', armOnce, { capture: true, passive: true });
  document.addEventListener('touchstart', armOnce, { capture: true, passive: true });

  // 8 秒后自动半透明收起到角落避免格斗误触，点击圆钮展开或直接再点返回
  function scheduleCollapse() {
    clearTimeout(collapseTimer);
    collapseTimer = setTimeout(function () {
      if (dock) dock.classList.add('collapsed');
    }, 8000);
  }
  scheduleCollapse();

  if (backBtn) {
    backBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (dock && dock.classList.contains('collapsed')) {
        dock.classList.remove('collapsed');
        scheduleCollapse();
        return;
      }
      goBackToApp();
    });
  }
  if (landBtn) {
    landBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      lockLandscape();
      scheduleCollapse();
    });
  }
  if (toggleBtn) {
    toggleBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (dock) dock.classList.add('collapsed');
    });
  }
})();
</script>
`;
}

export async function onRequestGet(context) {
  const { request } = context;
  const reqUrl = new URL(request.url);
  const rawReturn = reqUrl.searchParams.get('return') || '';
  const safeReturnUrl = isSafeReturnUrl(rawReturn)
    ? rawReturn
    : `${reqUrl.origin}/app#tab=games&from=game`;

  // 使用 Cloudflare 边缘缓存拉取《断链》单文件（10 分钟缓存），避免国内反复直连 GitHub Pages 超时
  const upstreamResp = await fetch(GAME_UPSTREAM, {
    headers: {
      'user-agent': 'ZhiFeiJi-GameBridge/1.9',
      accept: 'text/html,application/xhtml+xml',
    },
    cf: {
      cacheEverything: true,
      cacheTtl: 600,
    },
  });

  if (!upstreamResp.ok) {
    return Response.redirect(GAME_UPSTREAM, 302);
  }

  let html = await upstreamResp.text();

  // 1. 移除中国大陆会被墙并阻塞首屏渲染的 Google Fonts 外链
  html = html.replace(/<link[^>]+fonts\.googleapis\.com[^>]*>/gi, '');
  html = html.replace(/<link[^>]+fonts\.gstatic\.com[^>]*>/gi, '');

  // 2. 阻止子路由注册游戏自身的 Service Worker 覆盖纸飞机主站缓存
  html = html.replace(/navigator\.serviceWorker\.register\s*\(/gi, '(function(){return Promise.resolve();})(');

  // 3. 注入 <base href> 确保游戏内相对资源指向原站，并注入返回桥接脚本
  const baseTag = `<base href="${GAME_UPSTREAM}">`;
  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n${baseTag}`);
  } else {
    html = `${baseTag}\n${html}`;
  }

  const bridgeHtml = buildBridgeInjection(safeReturnUrl);
  if (/<\/body>/i.test(html)) {
    html = html.replace(/<\/body>/i, `${bridgeHtml}\n</body>`);
  } else {
    html += bridgeHtml;
  }

  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=120',
      'x-zhifeiji-bridge': 'duanlian-v1',
    },
  });
}
