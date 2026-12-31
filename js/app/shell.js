/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 外壳：轻提示、外观偏好、底部 Tab、页面栈与手势
 * Toast、主题 / 玻璃档位 / 字号等偏好应用、Tab 切换与未读角标、
 * 一级 / 二级页面导航栈、右滑返回、下拉关闭面板、下拉刷新。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// ─── 应用内原生悬浮液态轻提示（Toast，非灵动岛） ───────────
let toastTimer = 0;
// 能恢复的操作（取消收藏、拉黑、全部已读）在提示条里给「撤销」：多停一会儿（5 秒），
// 手指按着、鼠标停在上面或键盘选中按钮时不收起
let toastUndo = null;
const TOAST_MS = 2300;
const TOAST_UNDO_MS = 5000;
function notifyToast(text, tone = 'green', { undo = null, undoLabel = '撤销' } = {}) {
  const colorMap = {
    green: '#30D158',
    blue: '#0A84FF',
    pink: '#FF375F',
    orange: '#FF9F0A',
    purple: '#BF5AF2',
  };
  toastDot.style.background = colorMap[tone] || colorMap.green;
  toastText.textContent = text;
  toastUndo = typeof undo === 'function' ? undo : null;
  const action = $('#toastAction');
  if (action) {
    action.hidden = !toastUndo;
    action.textContent = undoLabel;
  }
  appToast.inert = false;
  appToast.classList.add('show');
  scheduleToastHide(toastUndo ? TOAST_UNDO_MS : TOAST_MS);
}

function scheduleToastHide(ms) {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}

function hideToast() {
  clearTimeout(toastTimer);
  toastUndo = null;
  // 收起后按钮还在淡出的提示条里，不能再被键盘或读屏选到
  if (appToast.contains(document.activeElement)) document.activeElement.blur();
  appToast.inert = true;
  appToast.classList.remove('show');
}

// 点「撤销」：先收起提示条，再把操作退回去；点提示条别处只是收起
function handleToastClick(e) {
  if (e.target.closest('#toastAction')) {
    const undo = toastUndo;
    hideToast();
    if (undo) undo();
    return;
  }
  hideToast();
}

// ─── 写在出错地方的报错 ───────────────────────────────────
// 保存、举报、拉黑这类失败不再用顶部提示条（几秒就没了，也离按钮远），而是在出错的地方下面
// 留一条红字：说清哪里错了、怎么办。role=alert 让读屏立刻念；按钮用 aria-describedby 指向它。
// anchor 是报错要跟在后面的元素；下次再点或重新打开页面时清掉
const INLINE_ERROR_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 7v6M12 17h.01"/></svg>';
let inlineErrorSeq = 0;

function describedBy(el, id, on) {
  if (!el) return;
  const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter((x) => x && x !== id);
  if (on) ids.push(id);
  if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
  else el.removeAttribute('aria-describedby');
}

function showInlineError(anchor, message, button = null) {
  if (!anchor) return null;
  let box = anchor.nextElementSibling?.classList.contains('inline-error') ? anchor.nextElementSibling : null;
  if (!box) {
    box = document.createElement('div');
    box.className = 'inline-error';
    box.id = `inlineError${++inlineErrorSeq}`;
    box.setAttribute('role', 'alert');
    anchor.after(box);
  }
  box.innerHTML = `${INLINE_ERROR_ICON}<span>${esc(message)}</span>`;
  box.hidden = false;
  if (button) {
    describedBy(button, box.id, true);
    box.dataset.for = button.id || '';
    shakeElement(button);
  }
  fx('warn');
  return box;
}

function clearInlineError(anchor) {
  const box = anchor?.nextElementSibling;
  if (!box?.classList.contains('inline-error')) return;
  box.hidden = true;
  if (box.dataset.for) describedBy(document.getElementById(box.dataset.for), box.id, false);
}

// 二级页的保存键在标题栏右上角，报错挂在标题栏正下方
function showSheetError(sheetId, message) {
  const sheet = $(`#${sheetId}`);
  return showInlineError(sheet?.querySelector(':scope > .sheet-header'), message, sheet?.querySelector('.sheet-title-bar .sheet-text-btn:not(.cancel)'));
}

function clearSheetError(sheetId) {
  clearInlineError($(`#${sheetId}`)?.querySelector(':scope > .sheet-header'));
}

function pauseToast() {
  if (toastUndo) clearTimeout(toastTimer);
}

function resumeToast() {
  if (toastUndo && appToast.classList.contains('show')) scheduleToastHide(2000);
}

function isMobileDevice() {
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  return Boolean(coarse || IS_CAPACITOR || (!IN_SHOWCASE && window.innerWidth <= 540));
}

function resolveGlassTier() {
  if (appState.preferences.glassTier === 'flagship' || appState.preferences.glassTier === 'lite') {
    return appState.preferences.glassTier;
  }
  // 全端默认轻量 CSS 玻璃（稳跑 60fps 零 GPU 掉帧，用户可在「我的 → 光学实验室」按需开启 WebGL2）
  return 'lite';
}

function applyPreferences() {
  const { theme } = appState.preferences;
  document.body.classList.toggle('theme-dark', theme === 'dark');
  document.body.classList.toggle('font-lg', appState.preferences.fontScale === 'lg');
  document.body.classList.toggle('font-xl', appState.preferences.fontScale === 'xl');
  document.body.classList.toggle('reduce-fx', appState.preferences.motionTier === 'lite');

  // 应用个性化主题强调色
  const accent = ACCENT_PRESETS[appState.preferences.accentColor] || ACCENT_PRESETS.blue;
  const isDark = theme === 'dark';
  document.documentElement.style.setProperty('--hig-blue', isDark ? accent.dark : accent.light);
  document.documentElement.style.setProperty('--hig-blue-soft', isDark ? accent.softD : accent.softL);

  // 同步声学微音效与触感震动引擎配置
  if (Feedback && Feedback.configure) {
    Feedback.configure({
      hapticEnabled: Boolean(appState.preferences.hapticEnabled),
      hapticLevel: appState.preferences.hapticLevel || 'medium',
      soundEnabled: Boolean(appState.preferences.soundEnabled),
      soundTheme: appState.preferences.soundTheme || 'droplet',
      soundVolume: appState.preferences.soundVolume || 'normal',
    });
  }

  const metaTheme = $('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#000000' : '#f2f2f7');

  LG.setTier(resolveGlassTier());

  const moonIcon = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
  const sunIcon = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  document.querySelectorAll('[data-toggle-theme]').forEach((btn) => {
    btn.innerHTML = theme === 'dark' ? sunIcon : moonIcon;
  });
  if (typeof syncChemLabTheme === 'function') syncChemLabTheme();
  requestAnimationFrame(() => LG.syncTabs());
}

// originEl：点的那个按钮。给了就让新外观从它的位置漫开（motion-pack.js），整屏颜色一变就是反馈，不再弹提示
function setTheme(nextTheme, originEl = null) {
  inkThemeFlip(originEl, () => {
    appState.preferences.theme = nextTheme === 'dark' ? 'dark' : 'light';
    save();
    applyPreferences();
    if (ui.activeTab === 'profile') renderProfile();
    if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
  });
}

function toggleTheme(originEl = null) {
  setTheme(appState.preferences.theme === 'dark' ? 'light' : 'dark', originEl);
}

function toggleGlassTier() {
  const current = resolveGlassTier();
  appState.preferences.glassTier = current === 'flagship' ? 'lite' : 'flagship';
  save();
  applyPreferences();
  if (ui.activeTab === 'profile') renderProfile();
  notifyToast(
    appState.preferences.glassTier === 'flagship' ? 'WebGL2 光学折射已开启' : '已切换低功耗轻量档',
    'purple'
  );
}

const TAB_ORDER = ['feed', 'hub', 'games', 'messages', 'profile'];
let lastViewportScrollY = 0;
let fabYieldTimer = 0;

function resetFabYield() {
  clearTimeout(fabYieldTimer);
  const fab = $('#openComposeFab');
  if (fab) fab.classList.remove('is-scrolling-down');
}

function onViewportScroll() {
  const y = scrollViewport.scrollTop;
  // 首页采用 X 风格自带吸顶顶栏，滚动时不重复弹出悬浮顶栏
  floatingTopbar.classList.toggle('visible', ui.activeTab !== 'feed' && y > 32);
  updateBackToTop(y);
  // 向下浏览长帖时发帖球丝滑微缩让路，回滑或停下后自动弹回
  const fab = $('#openComposeFab');
  if (fab && motionAllowed()) {
    if (y > 110 && y > lastViewportScrollY + 6) {
      fab.classList.add('is-scrolling-down');
      clearTimeout(fabYieldTimer);
      fabYieldTimer = setTimeout(() => fab.classList.remove('is-scrolling-down'), 680);
    } else if (y < lastViewportScrollY - 4 || y <= 40) {
      resetFabYield();
    }
  }
  lastViewportScrollY = y;
  LG.notifyScroll(y);
}

// 滑过一整屏才给「回到顶部」；回到第一屏就收起。隐藏时不能被读屏和 Tab 键选到
function updateBackToTop(y = scrollViewport.scrollTop) {
  const btn = $('#backToTopBtn');
  if (!btn) return;
  const show = y > scrollViewport.clientHeight;
  if (btn.classList.contains('show') === show) return;
  btn.classList.toggle('show', show);
  btn.tabIndex = show ? 0 : -1;
  btn.setAttribute('aria-hidden', String(!show));
}

function scrollViewportToTop() {
  scrollViewport.scrollTo({ top: 0, behavior: motionAllowed() ? 'smooth' : 'auto' });
}

// ─── 底部 Tab 切换 ─────────────────────────────────────────
// fromHistory：由浏览器返回切回首页时为 true，历史记录已经退过了
function switchTab(tabName, { fromHistory = false } = {}) {
  const prevIdx = TAB_ORDER.indexOf(ui.activeTab);
  const nextIdx = TAB_ORDER.indexOf(tabName);
  const slideDir =
    prevIdx >= 0 && nextIdx >= 0 && prevIdx !== nextIdx
      ? nextIdx > prevIdx
        ? 'tab-from-right'
        : 'tab-from-left'
      : '';
  noteTabHistory(tabName, fromHistory);
  ui.activeTab = tabName;
  document.querySelectorAll('.tab-view').forEach((v) => {
    const isTarget = v.id === `view-${tabName}`;
    v.classList.remove('tab-from-right', 'tab-from-left');
    v.classList.toggle('active', isTarget);
    if (isTarget && slideDir) v.classList.add(slideDir);
  });
  document.querySelectorAll('#bottomTabBar .dock-tab').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  const activeView = $(`#view-${tabName}`);
  if (activeView) topbarTitle.textContent = activeView.dataset.title || '校园墙';

  // 首页的吸顶栏自己让出状态栏，滚动区不再留顶部空白（否则吸顶时停在空白下沿，上面露出帖子）
  scrollViewport.classList.toggle('feed-tab', tabName === 'feed');
  // 在没显示的页面里画的长帖量不出高度，切过去再量一次
  queueClampCheck();
  scrollViewport.scrollTop = 0;
  lastViewportScrollY = 0;
  resetFabYield();
  floatingTopbar.classList.remove('visible');
  updateBackToTop(0);
  LG.notifyScroll(0);

  if (tabName === 'feed') renderFeed();
  if (tabName === 'hub') renderHub();
  if (tabName === 'messages') renderMessages();
  if (tabName === 'profile') renderProfile();

  requestAnimationFrame(() => {
    LG.bindTabs();
    LG.syncTabs();
  });
}

function updateUnreadBadge() {
  const chatUnread = appState.chats.reduce((acc, c) => acc + (c.unread || 0), 0);
  const notifUnread = buildAllNotifications().filter((n) => n.unread).length;
  const reqCount = getIncomingFriendRequests().length;
  // 好友申请已并入通知流，总角标避免重复叠加
  const total = chatUnread + notifUnread;
  const badge = $('#msgBadge');
  if (badge) {
    const value = total > 99 ? '99+' : String(total);
    const prev = Number(badge.dataset.count || 0);
    badge.dataset.count = String(total);
    // 来得越多弹得越大；全部读完时角标啪地散成几滴（动效包，改编自 DawnUI 角标 Badge）
    if (total > prev) badgeGrow(badge, total - prev);
    else if (!total && prev && !badge.classList.contains('hidden')) badgePopAway(badge);
    badge.textContent = value;
    badge.setAttribute('aria-label', `${total} 条未读消息`);
    badge.classList.toggle('hidden', total === 0);
  }
  const reqBadge = $('#friendReqBadge');
  if (reqBadge) {
    reqBadge.textContent = reqCount > 99 ? '99+' : String(reqCount);
    reqBadge.classList.toggle('hidden', reqCount === 0);
  }
  const tabDot = $('#xFriendsTabDot');
  if (tabDot) {
    tabDot.classList.toggle('hidden', reqCount === 0);
  }
  // 消息页大标题上面写真实的未读情况，而不是功能清单
  const kicker = $('#msgKicker');
  if (kicker) {
    const parts = [];
    if (chatUnread) parts.push(`${chatUnread} 条未读私信`);
    if (notifUnread) parts.push(`${notifUnread} 条未读通知`);
    if (reqCount) parts.push(`${reqCount} 个好友申请`);
    kicker.textContent = parts.length ? parts.join(' · ') : '没有未读消息';
  }
  // 消息页里「私信」「通知」两个子标签各自的未读数
  [
    ['#chatTabBadge', chatUnread, '条未读私信'],
    ['#notifTabBadge', notifUnread, '条未读通知'],
  ].forEach(([sel, count, unit]) => {
    const el = $(sel);
    if (!el) return;
    el.textContent = count > 99 ? '99+' : String(count);
    el.setAttribute('aria-label', `${count} ${unit}`);
    el.classList.toggle('hidden', count === 0);
  });
}

// ─── 一级/二级页面统一导航栈（原生右滑/系统返回键退出二级页） ─
let pushedL2History = false;
function openSheet(sheetId) {
  const hadSheet = Boolean(ui.activeSheet);
  // 从一个面板打开另一个时记下来，返回时退回上一级（navigation.js）
  rememberSheetForBack(sheetId);
  closeAllSheets(false);
  const el = $(`#${sheetId}`);
  if (!el) return;
  clearSheetError(sheetId);
  ui.activeSheet = sheetId;
  if (typeof resumeChemLabIfNeeded === 'function') resumeChemLabIfNeeded();
  sheetBackdrop.classList.add('open');
  el.classList.add('open');
  phoneScreen.classList.add('sheet-open');
  if (el.classList.contains('l2-page')) {
    phoneScreen.classList.add('l2-open');
  } else {
    phoneScreen.classList.remove('l2-open');
  }
  // 从没有面板到打开第一个面板时记一条历史（底部弹出的转发、分享图也算，网页里按返回先关它）
  if (!IN_SHOWCASE && !hadSheet) {
    try {
      history.pushState({ l2: sheetId }, '', location.href);
      pushedL2History = true;
    } catch {}
  }
  LG.wake();
}

function closeAllSheets(clearBackdrop = true, fromPopState = false) {
  if (ui.activeSheet === 'aiChatSheet') stopAiPrompt();
  const stage = $('#appStage');
  if (stage) {
    stage.style.transform = '';
    stage.style.filter = '';
  }
  phoneScreen.classList.remove('l2-swiping');
  document.querySelectorAll('.ios-sheet.open').forEach((s) => {
    // 关掉详情回到列表：从卡片展开的就缩回卡片（motion-pack.js）
    if (clearBackdrop && s.id === 'detailSheet') collapseDetailToCard(s);
    s.classList.remove('open', 'dragging', 'swiping');
    s.style.transform = '';
  });
  if (clearBackdrop) {
    forgetSheetBackStack();
    if (ui.activeSheet) fx('back');
    sheetBackdrop.classList.remove('open');
    phoneScreen.classList.remove('sheet-open', 'l2-open');
    ui.activeSheet = null;
    document.body.classList.remove('kb-open');
    if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) {
      try { document.activeElement.blur(); } catch {}
    }
    if (!fromPopState && pushedL2History) {
      pushedL2History = false;
      backHistoryQuietly();
    } else if (fromPopState) {
      pushedL2History = false;
    }
  }
  if (clearBackdrop && typeof resumeChemLabIfNeeded === 'function') resumeChemLabIfNeeded();
  phoneScreen.scrollTop = 0;
  LG.wake();
}

// 左边缘右滑返回一级（iPhone、三键导航的安卓、手机浏览器里用得上；安卓全面屏手势走系统返回）
// - 二级面板：1:1 跟手，主舞台视差联动，松手过三分之一或快速一划就退回上一级
// - 不在首页的标签页：内容轻微跟手，松手回首页
// - 确认是横向滑动后拦住浏览器自己的边缘后退（Chrome 划得远时会再退一次），避免一次滑动退两级。
//   拦截用的阻塞式 touchmove 监听只在手指从左边缘按下时临时挂上，平时的上下滚动不受影响
// - 被系统接管（touchcancel），或滑动期间已经由浏览器 / 系统退过一级时，只复位不再返回
const EDGE_SWIPE_ZONE = 40;

function bindL2EdgeSwipeBack() {
  let sheetEl = null;
  let tabEl = null;
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let dx = 0;
  let tracking = false;
  let lockedHorizontal = false;
  const stage = $('#appStage');

  const overlayOpen = () =>
    lightboxIsOpen() ||
    gameWindowIsOpen() ||
    (typeof postPeek !== 'undefined' && postPeek) ||
    Boolean(document.querySelector('dialog.campus-confirm[open]'));

  const stopTracking = () => {
    tracking = false;
    phoneScreen.removeEventListener('touchmove', onEdgeMove, { passive: false });
  };

  const resetStage = () => {
    if (!stage) return;
    stage.style.transform = '';
    stage.style.filter = '';
  };

  phoneScreen.addEventListener(
    'touchstart',
    (e) => {
      stopTracking();
      if (e.touches.length !== 1 || overlayOpen()) return;
      const rect = phoneScreen.getBoundingClientRect();
      if (e.touches[0].clientX - rect.left > EDGE_SWIPE_ZONE) return;
      sheetEl = null;
      tabEl = null;
      if (ui.activeSheet) {
        const sheet = $(`#${ui.activeSheet}`);
        // 底部弹出的面板用下拉关闭，不响应侧滑
        if (!sheet || !sheet.classList.contains('l2-page') || !sheet.classList.contains('open')) return;
        sheetEl = sheet;
      } else if (ui.activeTab !== 'feed') {
        tabEl = scrollViewport;
      } else {
        return;
      }
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startTime = Date.now();
      dx = 0;
      tracking = true;
      lockedHorizontal = false;
      phoneScreen.addEventListener('touchmove', onEdgeMove, { passive: false });
    },
    { passive: true }
  );

  function onEdgeMove(e) {
    if (!tracking) return;
    const curX = e.touches[0].clientX - startX;
    const curY = e.touches[0].clientY - startY;
    if (!lockedHorizontal) {
      if (Math.abs(curY) > Math.abs(curX) && Math.abs(curY) > 10) {
        stopTracking();
        return;
      }
      if (curX <= 8) return;
      lockedHorizontal = true;
      if (sheetEl) {
        settleDetailMorph(); // 帖子还在从卡片展开：直接到位再跟手（motion-pack.js）
        sheetEl.classList.add('swiping');
        phoneScreen.classList.add('l2-swiping');
      } else {
        tabEl.style.transition = 'none';
      }
    }
    if (e.cancelable) e.preventDefault();
    const width = phoneScreen.clientWidth || 390;
    dx = Math.max(0, Math.min(width, curX));
    if (tabEl) {
      // 标签页没有上一层可以露出来，只做带阻力的跟手，最多 56px
      tabEl.style.transform = `translate3d(${(56 * (1 - Math.exp(-dx / 160))).toFixed(1)}px, 0, 0)`;
      return;
    }
    const progress = dx / width;
    sheetEl.style.transform = `translate3d(${dx}px, 0, 0)`;
    if (stage) {
      const shift = -22 * (1 - progress);
      const scale = 0.985 + 0.015 * progress;
      const bright = 0.92 + 0.08 * progress;
      stage.style.transform = `translate3d(${shift}%, 0, 0) scale(${scale.toFixed(4)})`;
      stage.style.filter = `brightness(${bright.toFixed(3)})`;
    }
  }

  const finishSwipe = (released) => {
    if (!tracking) return;
    stopTracking();
    const sheet = sheetEl;
    const tab = tabEl;
    sheetEl = null;
    tabEl = null;
    if (!lockedHorizontal) return;
    const width = phoneScreen.clientWidth || 390;
    const velocity = dx / Math.max(1, Date.now() - startTime); // px/ms
    const farEnough = tab ? dx > 72 || (dx > 40 && velocity > 0.45) : dx > width * 0.32 || (dx > 48 && velocity > 0.45);
    // 滑动期间浏览器 / 系统已经退过一级（例如 iPhone Safari 自己的侧滑返回），这里只复位
    const goBack = released && farEnough && lastHistoryPopAt < startTime;
    if (tab) {
      tab.style.transition = '';
      tab.style.transform = '';
      if (goBack) {
        hapticTap(8);
        switchTab('feed');
        fx('back');
      }
      return;
    }
    sheet.classList.remove('swiping');
    phoneScreen.classList.remove('l2-swiping');
    if (goBack && ui.activeSheet === sheet.id) {
      hapticTap(8);
      goBackOneLevel();
    } else {
      sheet.style.transform = '';
      resetStage();
    }
  };

  phoneScreen.addEventListener('touchend', () => finishSwipe(true), { passive: true });
  phoneScreen.addEventListener('touchcancel', () => finishSwipe(false), { passive: true });
}

function bindSheetDragDismiss() {
  document.querySelectorAll('[data-sheet-drag]').forEach((zone) => {
    const sheet = $(`#${zone.dataset.sheetDrag}`);
    if (!sheet) return;
    let startY = 0;
    let deltaY = 0;
    let dragging = false;

    zone.addEventListener('pointerdown', (e) => {
      dragging = true;
      startY = e.clientY;
      deltaY = 0;
      sheet.classList.add('dragging');
      zone.setPointerCapture(e.pointerId);
    });
    zone.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      deltaY = Math.max(0, e.clientY - startY);
      sheet.style.transform = `translateY(${deltaY}px)`;
    });
    const finish = () => {
      if (!dragging) return;
      dragging = false;
      sheet.classList.remove('dragging');
      if (deltaY > 96) {
        sheet.style.transform = '';
        goBackOneLevel();
      } else {
        sheet.style.transform = '';
      }
    };
    zone.addEventListener('pointerup', finish);
    zone.addEventListener('pointercancel', finish);
  });
}

// ─── 下拉刷新手势（非线性物理阻尼 + 轻震动反馈 + 真实同步结果） ─
function bindPullToRefresh() {
  let startY = 0;
  let pulling = false;
  let pullDist = 0;
  let passedThreshold = false;

  scrollViewport.addEventListener(
    'touchstart',
    (e) => {
      if (scrollViewport.scrollTop <= 0 && e.touches.length === 1 && !ui.activeSheet) {
        startY = e.touches[0].clientY;
        pulling = true;
        pullDist = 0;
        passedThreshold = false;
      }
    },
    { passive: true }
  );

  scrollViewport.addEventListener(
    'touchmove',
    (e) => {
      if (!pulling || scrollViewport.scrollTop > 0) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 10) {
        scrollViewport.classList.add('pulling');
        // Apple 原生非线性橡皮筋阻尼，越拉越有张力
        pullDist = 78 * (1 - Math.exp(-dy / 165));
        scrollViewport.style.transform = `translate3d(0, ${pullDist.toFixed(1)}px, 0)`;
        ptrIndicator.classList.add('active');
        ptrShowProgress(pullDist);
        const ready = pullDist > PTR_READY_DIST;
        if (ready && !passedThreshold) {
          passedThreshold = true;
          fx('refresh');
        } else if (!ready) {
          passedThreshold = false;
        }
        ptrLabel.textContent = ready ? '松手立即刷新' : '下拉刷新校园动态';
      }
    },
    { passive: true }
  );

  const endPull = () => {
    if (!pulling) return;
    pulling = false;
    scrollViewport.classList.remove('pulling');
    if (pullDist > PTR_READY_DIST) {
      // 悬停在刷新高度：纸飞机飞出去、绕圈，同步完落回来，结果写在指示器上，成功不再另弹提示
      scrollViewport.style.transform = 'translate3d(0, 44px, 0)';
      ptrLabel.textContent = '正在同步最新动态…';
      const startedAt = Date.now();
      ptrLaunch();
      (async () => {
        let synced = true;
        if (Cloud && Cloud.getConfig().enabled && !IN_SHOWCASE) {
          if (Cloud.resetRoutes) Cloud.resetRoutes();
          synced = await syncFromCloud(true);
        } else {
          await new Promise((r) => setTimeout(r, 320));
        }
        refreshCurrentTab();
        await ptrLand(synced, startedAt);
        scrollViewport.style.transform = '';
        ptrReset();
        if (!synced && appState.posts.length && $('#feedStaleNotice')) {
          // 有旧帖时把结果写在列表上方（几点的内容 + 重新同步），不再另弹提示
          ui.cloudSyncNoticeForced = true;
          renderFeedStaleNotice();
        } else if (!synced) {
          notifyToast('网络波动，没刷新成功，过一会儿再下拉试试', 'orange');
        }
      })();
    } else {
      scrollViewport.style.transform = '';
      ptrReset();
    }
    pullDist = 0;
  };

  scrollViewport.addEventListener('touchend', endPull, { passive: true });
  scrollViewport.addEventListener('touchcancel', endPull, { passive: true });
}

function refreshCurrentTab() {
  if (ui.activeTab === 'feed') renderFeed();
  else if (ui.activeTab === 'hub') renderHub();
  else if (ui.activeTab === 'messages') renderMessages();
  else if (ui.activeTab === 'profile') renderProfile();
  if (ui.activeSheet === 'detailSheet' && ui.detailPostId) {
    const p = appState.posts.find((x) => x.id === ui.detailPostId);
    if (p) renderDetailSheet(p);
  }
  if (ui.activeSheet === 'searchSheet') renderSearchSheet();
  if (ui.activeSheet === 'footprintSheet') renderFootprints();
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：全屏切换、打开搜索、切换主题、点图看大图。返回 true 表示已处理。
function handleShellClick(e) {
  if (e.target.closest('[data-toggle-fullscreen]')) {
    toggleFullscreen();
    return true;
  }
  if (e.target.closest('[data-open-search]')) {
    openSearchSheet();
    return true;
  }
  if (e.target.closest('[data-toggle-theme]')) {
    toggleTheme(e.target.closest('[data-toggle-theme]'));
    return true;
  }

  const zoomEl = e.target.closest('[data-zoom-img]');
  if (zoomEl) {
    openPhotoPreview(zoomEl);
    return true;
  }
  const jumpTab = e.target.closest('[data-tab-jump]');
  if (jumpTab) {
    fx('tap');
    switchTab(jumpTab.dataset.tabJump);
    return true;
  }
  const hubCompose = e.target.closest('[data-hub-compose]');
  if (hubCompose) {
    fx('tap');
    openComposeSheet(hubCompose.dataset.hubCompose || 'market');
    return true;
  }
  const retryChatImg = e.target.closest('[data-retry-chat-img]');
  if (retryChatImg && typeof chatImageUrls !== 'undefined' && typeof loadChatImages === 'function') {
    const imgPath = retryChatImg.dataset.retryChatImg;
    const chat = appState.chats.find((c) => c.id === ui.activeChatId);
    if (imgPath && chat) {
      fx('tap');
      chatImageUrls.delete(imgPath);
      retryChatImg.innerHTML = '<span>重新加载中…</span>';
      loadChatImages(chat);
    }
    return true;
  }
  return false;
}
