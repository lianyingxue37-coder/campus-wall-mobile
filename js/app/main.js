/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 启动入口
 * init：注册 Service Worker、初始化液态玻璃、首屏渲染、绑定事件、启动云端定时同步。必须最后加载。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

function init() {
  if (IN_SHOWCASE) document.body.classList.add('in-showcase');
  if (IS_CAPACITOR || IS_STANDALONE) document.body.classList.add('is-native-app');

  if (
    !IS_CAPACITOR &&
    !IN_SHOWCASE &&
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')
  ) {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        // 监听 Service Worker 静默拉取到新版，弹出无感热更新胶囊
        const onFoundNew = (worker) => {
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              ui.swWaitingWorker = worker;
              showUpdatePill('纸飞机新版本已就绪 · 点击秒升');
            }
          });
        };
        if (reg.waiting) {
          ui.swWaitingWorker = reg.waiting;
          showUpdatePill('纸飞机新版本已就绪 · 点击秒升');
        }
        reg.addEventListener('updatefound', () => onFoundNew(reg.installing));
        setInterval(() => reg.update().catch(() => {}), 5 * 60 * 1000);
      })
      .catch(() => {});
  }

  LG.init({
    host: phoneScreen,
    tier: IN_SHOWCASE ? 'lite' : resolveGlassTier(),
  });

  applyPreferences();
  if (IN_SHOWCASE) {
    // 官网等比例演示快速通道：跳过云端同步、通知与全部交互监听，仅渲染真实界面并响应演示桥指令
    renderPulseAndCategories();
    renderFeed();
    updateUnreadBadge();
    scrollViewport.addEventListener('scroll', onViewportScroll, { passive: true });
    bindShowcaseBridge();
    return;
  }

  restoreMessageOutbox();
  syncOfflineBanner();
  renderPulseAndCategories();
  hydrateCachedAnnouncement();
  if (Cloud && Cloud.getConfig().enabled && appState.posts.length === 0) {
    ui.cloudSyncingFirst = true;
  }
  renderFeed();
  updateUnreadBadge();
  bindEvents();
  bindMotion();
  bindNavigation();
  bindLiveList();
  handleReturnFromGame();
  // 首屏动态先画出来，再从底部弹出注册页
  setTimeout(promptSignUpOnLaunch, 350);

  // 绑定顶部悬浮消息横幅点击跳转与关闭
  $('#msgAlertBanner')?.addEventListener('click', (e) => {
    if (e.target.closest('#msgAlertCloseBtn')) {
      e.stopPropagation();
      fx('tap');
      hideForegroundBanner();
      return;
    }
    fx('tap');
    handleAlertTarget(alertState.activeTarget);
  });
  initSystemNotifications();

  // 真实应用启动后同步云端真实帖子、敏感词、版本更新与好友私信
  if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) {
    syncFromCloud(true);
    syncCloudConfig();
    CampusInvites.resume();
    // 切回前台（离屏超 10 秒）自动静默拉取最新帖子与消息
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') CampusInvites.resume();
      if (document.visibilityState === 'visible' && ui.activeSheet === 'chatSheet' && chatAtEnd()) reachChatEnd();
      if (document.visibilityState === 'visible' && Date.now() - ui.lastCloudSyncAt > 10000) {
        syncFromCloud(true);
      }
    });
    // 前台每 12 秒看一次私信有没有变（只比编号和已读，资料、好友等按各自间隔拉，见 sync.js 的 SOCIAL_REFRESH_MS），
    // 每 48 秒刷全校新帖；切后台存活期间每 24 秒看一次私信并触发系统通知栏提醒
    // 弱网恢复瞬间立即拉取最新动态与私信待发箱
    window.addEventListener('online', () => {
      syncOfflineBanner();
      if (document.visibilityState === 'visible') syncFromCloud(true);
    });
    window.addEventListener('offline', () => syncOfflineBanner());

    let tick = 0;
    setInterval(() => {
      // 离线或已有同步在途时跳过重叠轮询，避免弱网并发堆积
      if (navigator.onLine === false || ui.feedSyncing) return;
      tick += 1;
      // 连续失败或系统开启省流模式（saveData）时自动按指数退避拉长轮询步长（1 -> 2 -> 4 -> 8 倍）
      const saveData = Boolean(navigator.connection && navigator.connection.saveData);
      const streak = Math.min(3, Number(ui.cloudSyncFailStreak || 0));
      const backoffStep = Math.max(saveData ? 2 : 1, 1 << streak);
      if (tick % backoffStep !== 0) return;

      if (document.visibilityState === 'visible') {
        if (tick % (4 * backoffStep) === 0) {
          syncFromCloud(true);
        } else if (getActiveUser()) {
          syncSocialData();
        }
      } else if (getActiveUser() && appState.preferences.bgSystemNotify !== false && tick % (2 * backoffStep) === 0) {
        syncSocialData();
      }
    }, 12000);
  }
}

init();
