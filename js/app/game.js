/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 《断链 · 1V1 格斗》跳转桥
 * 预取游戏、强制横屏跳转、从游戏返回纸飞机、内嵌游戏窗口。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// ─── 《断链 · 1V1 格斗》直跳强制横屏与连贯返回桥 ───────────
const GAME_DUANLIAN_URL = 'https://duanliangame.github.io/';
// 优先走 Cloudflare Pages（国内无梯子直连 200 OK，避免 EdgeOne 国际免费域对大陆 IP 返回 401）
const GAME_BRIDGE_ORIGIN = 'https://campus-wall-mobile.pages.dev';
let gamePrefetched = false;

function buildDuanlianBridgeUrl() {
  const returnUrl = `${location.origin}${location.pathname}#tab=games&from=game`;
  const bridgeOrigin = /\.pages\.dev$/i.test(location.hostname)
    ? location.origin
    : GAME_BRIDGE_ORIGIN;
  return `${bridgeOrigin}/api/game/duanlian?return=${encodeURIComponent(returnUrl)}`;
}

function prefetchDuanlianOnce() {
  const linkInfo = navigator.connection;
  if (gamePrefetched || IN_SHOWCASE || navigator.onLine === false || linkInfo?.saveData) return;
  if (['slow-2g', '2g', '3g'].includes(linkInfo?.effectiveType)) return;
  gamePrefetched = true;
  try {
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.as = 'document';
    link.href = buildDuanlianBridgeUrl();
    document.head.appendChild(link);
  } catch {}
}

function unlockAppOrientation() {
  try {
    if (screen.orientation && screen.orientation.unlock) {
      screen.orientation.unlock();
    }
  } catch {}
}

function launchDuanlianGame() {
  const targetUrl = buildDuanlianBridgeUrl();

  if (IN_SHOWCASE) {
    window.open(targetUrl, '_blank', 'noopener');
    return;
  }

  // 在用户点击手势内立刻请求全屏并锁定横屏（Android Chrome / Capacitor APK 立即生效）
  try {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!document.fullscreenElement && req) {
      const p = req.call(el);
      if (p && p.catch) p.catch(() => {});
    }
  } catch {}
  try {
    if (screen.orientation && screen.orientation.lock) {
      screen.orientation.lock('landscape').catch(() => {});
    }
  } catch {}

  notifyToast('正在横屏进入《断链》…', 'blue');
  setTimeout(() => {
    window.location.href = targetUrl;
  }, 120);
}

function handleReturnFromGame() {
  const hash = location.hash || '';
  if (!hash) return;
  if (hash.includes('tab=games')) {
    unlockAppOrientation();
    switchTab('games');
    if (hash.includes('from=game')) {
      notifyToast('欢迎回到纸飞机 ✈️', 'green');
      try {
        history.replaceState(null, '', `${location.pathname}${location.search}#tab=games`);
      } catch {}
    }
    return;
  }
  // 支持分享链接 #<postId> 直接打开原帖详情
  const rawId = hash.replace(/^#/, '').trim();
  if (rawId && !rawId.includes('=')) {
    ui.pendingDeepLinkPostId = rawId;
    tryOpenPendingDeepLink();
  }
}

function openGameWindow(title, url) {
  if (!url || url === GAME_DUANLIAN_URL) {
    launchDuanlianGame();
    return;
  }
  const modal = $('#gameModal');
  const iframe = $('#gameIframe');
  const tip = $('#gameLoadingTip');
  if (!modal || !iframe) return;
  $('#gameModalTitle').textContent = title || '断链 · 1V1 格斗';
  $('#externalGameLink').href = url || GAME_DUANLIAN_URL;
  tip.classList.remove('hidden');
  iframe.src = url || GAME_DUANLIAN_URL;
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  // 记一条历史：浏览器 / 系统返回先关掉游戏窗口（navigation.js）
  noteGameHistory();
  LG.wake();
}

// fromPopState：由浏览器返回触发时，那条历史已经被用掉了，不要再退一次
function closeGameWindow(fromPopState = false) {
  const modal = $('#gameModal');
  const iframe = $('#gameIframe');
  if (!modal || !iframe) return;
  forgetGameHistory(fromPopState === true);
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  if (document.fullscreenElement === modal && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }
  setTimeout(() => {
    if (!modal.classList.contains('open')) iframe.src = 'about:blank';
  }, 320);
}
