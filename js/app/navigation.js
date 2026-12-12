/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 返回上一级、点帖子进详情
 * - 返回一级：先收起长按菜单、大图；再关掉当前面板，如果它是从另一个面板打开的（帖子详情 → 作者主页），就退回那个面板。
 *   安卓系统返回（侧边滑动、返回键）、浏览器返回、左边缘右滑、面板上的「返回」和下拉关闭都走这一条路。
 * - 安卓 App 回到最外层时：不在首页先回首页；在首页 2 秒内再返回一次才回到桌面（App 留在后台，不退出）。
 *   没装 @capacitor/app 的旧安装包没有这个处理，系统返回仍会直接退出。
 * - 列表里点帖子卡片的任意空白处都能进详情；按钮、链接、图片、投票保持各自的功能（按下时变深的效果沿用 app.css 的 .post-card:active）。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// 打开另一个面板前记下当前面板，返回时退回它；同一个面板换内容（详情 → 另一条详情）不记
const sheetBackStack = [];
const SHEET_BACK_LIMIT = 8;
let restoringSheet = false;

// shell.js 的 openSheet 在切换面板前调用
function rememberSheetForBack(nextSheetId) {
  const current = ui.activeSheet;
  if (restoringSheet || !current || current === nextSheetId) return;
  sheetBackStack.push({ id: current, postId: current === 'detailSheet' ? ui.detailPostId : '' });
  if (sheetBackStack.length > SHEET_BACK_LIMIT) sheetBackStack.shift();
}

// shell.js 的 closeAllSheets 整体关闭时调用
function forgetSheetBackStack() {
  sheetBackStack.length = 0;
}

function lightboxIsOpen() {
  const box = $('#lightbox');
  return Boolean(box && (box.classList.contains('open') || box.open));
}

function closeLightbox() {
  const box = $('#lightbox');
  if (!box) return;
  // 统一走预览自己的清理逻辑，旧 WebView 没有 dialog.close()。
  box.querySelector('button')?.click();
}

// 浏览器返回消耗掉了这条记录，而页面上还开着面板：补记一条，下一次返回仍然回到这里
function keepBackHistory(fromPopState) {
  if (!fromPopState || !ui.activeSheet || IN_SHOWCASE) return;
  try {
    history.pushState({ l2: ui.activeSheet }, '', location.href);
    pushedL2History = true;
  } catch {}
}

// 退回上一个面板：它的内容还在页面里，直接显示，不重新播放推入动画
function restorePreviousSheet(prev) {
  const prevEl = $(`#${prev.id}`);
  const leavingEl = ui.activeSheet ? $(`#${ui.activeSheet}`) : null;
  if (!prevEl) return false;
  restoringSheet = true;
  prevEl.style.transition = 'none';
  // 正在离开的面板压在上面，从右侧滑出，露出下面的上一级
  if (leavingEl) {
    leavingEl.classList.add('sheet-leaving');
    setTimeout(() => leavingEl.classList.remove('sheet-leaving'), 420);
  }
  try {
    // 详情面板中途换成了另一条帖子才重新渲染，否则保留原来的滚动位置
    const post = prev.postId && appState.posts.find((p) => p.id === prev.postId);
    if (prev.id === 'detailSheet' && post && prev.postId !== ui.detailPostId) openDetailSheet(prev.postId);
    else openSheet(prev.id);
  } finally {
    restoringSheet = false;
  }
  void prevEl.offsetWidth;
  requestAnimationFrame(() => {
    prevEl.style.transition = '';
  });
  fx('back');
  return true;
}

// 返回一级；关掉或退回了什么就返回 true，已经在最外层返回 false
function goBackOneLevel(fromPopState = false) {
  const confirmation = document.querySelector('dialog.campus-confirm[open]');
  if (confirmation) {
    confirmation.close('cancel');
    keepBackHistory(fromPopState);
    return true;
  }
  if (typeof postPeek !== 'undefined' && postPeek) {
    closePostPeek();
    keepBackHistory(fromPopState);
    return true;
  }
  if (lightboxIsOpen()) {
    closeLightbox();
    keepBackHistory(fromPopState);
    return true;
  }
  if (!ui.activeSheet) return false;
  const prev = sheetBackStack.pop();
  if (prev && restorePreviousSheet(prev)) {
    keepBackHistory(fromPopState);
    return true;
  }
  closeAllSheets(true, fromPopState);
  return true;
}

// ─── 安卓系统返回 ──────────────────────────────────────────
let lastRootBackAt = 0;

function handleSystemBack(app) {
  if (goBackOneLevel(false)) return;
  if (ui.activeTab !== 'feed') {
    switchTab('feed');
    fx('back');
    return;
  }
  const now = Date.now();
  if (now - lastRootBackAt < 2000) {
    lastRootBackAt = 0;
    const leave = typeof app.minimizeApp === 'function' ? app.minimizeApp() : app.exitApp();
    Promise.resolve(leave).catch(() => {});
    return;
  }
  lastRootBackAt = now;
  notifyToast('再返回一次回到桌面', 'blue');
}

function bindSystemBack() {
  const cap = window.Capacitor;
  if (!cap || typeof cap.isNativePlatform !== 'function' || !cap.isNativePlatform()) return;
  const app = cap.Plugins && cap.Plugins.App;
  if (!app || typeof app.addListener !== 'function') return;
  try {
    // 注册了监听后插件不再自己处理返回（不会再直接退出 App），全部交给这里
    Promise.resolve(app.addListener('backButton', () => handleSystemBack(app))).catch(() => {});
  } catch {}
}

// ─── 点帖子卡片进详情 ──────────────────────────────────────
const CARD_TAP_SKIP =
  'button, a, input, textarea, select, label, summary, [role="button"], [data-action], [data-zoom-img], [data-open-user], [data-cat], .poll-opt';

function feedCardFromEvent(e) {
  const card = e.target.closest('.post-card[data-post-id]');
  if (!card || card.closest('#detailSheetBody, .post-peek-layer') || e.target.closest(CARD_TAP_SKIP)) return null;
  return card;
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用，排在最后）：点卡片空白处进详情。返回 true 表示已处理。
function handleCardTap(e) {
  const card = feedCardFromEvent(e);
  if (!card) return false;
  // 电脑上拖选了文字时不跳走
  if (String(window.getSelection ? window.getSelection() : '').trim()) return false;
  handleAction('detail', card.dataset.postId, card);
  return true;
}

// 启动时调用一次
function bindNavigation() {
  bindSystemBack();
}
