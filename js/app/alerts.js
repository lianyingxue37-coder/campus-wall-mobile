/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 新消息提醒：前台横幅、提示音震动、系统通知栏
 * 安卓原生通知 / Web 通知权限与渠道、前台悬浮横幅、检测新私信与新通知并提醒。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// ─── v2.11 实时新消息弹窗 + 提示音震动 + 后台系统通知栏（安卓原生 / Web PWA）───
const alertState = {
  uid: '',
  initialized: false,
  seenMsgIds: new Set(),
  seenNotifIds: new Set(),
  // 检测时已经见过的「我的帖子」。帖子第一次加载出来时，它身上已有的赞和评论算历史，只记下不提醒
  seenPostIds: new Set(),
  bannerTimer: 0,
  activeTarget: null,
  // 横幅还在时又来私信，合并成一条：{ senders: [uid…], count }
  chatGroup: null,
  nativeChannelReady: false,
  permissionState: 'default', // 'granted' | 'denied' | 'default' | 'unsupported'
  nextNotifId: 1001,
};

function getCapacitorLocalNotifications() {
  return (
    (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications) ||
    null
  );
}

function getSystemNotifyStatusText() {
  const hasCap = Boolean(getCapacitorLocalNotifications());
  const envLabel = hasCap ? '安卓原生通知栏' : '浏览器系统通知';
  if (alertState.permissionState === 'granted') {
    return `✅ ${envLabel}已授权（切后台存活期间自动弹窗并响提示音）`;
  }
  if (alertState.permissionState === 'denied') {
    return `⚠️ ${envLabel}权限被系统拒绝，请在手机系统设置中允许纸飞机发通知`;
  }
  if (alertState.permissionState === 'unsupported') {
    return '当前环境暂不支持系统通知栏（仍支持应用内顶部弹窗与提示音）';
  }
  return `点击下方授权即可启用${envLabel}（后台存活时弹出横幅与提示音）`;
}

async function ensureAndroidNotifChannel(capLN) {
  if (!capLN || alertState.nativeChannelReady) return;
  try {
    if (typeof capLN.createChannel === 'function') {
      await capLN.createChannel({
        id: 'zhifeiji_messages',
        name: '纸飞机新消息与通知',
        description: '私信、好友申请、评论与蓝色大肥鱼订阅到账提醒',
        importance: 5,
        visibility: 1,
        sound: 'default',
        vibration: true,
      });
    }
    alertState.nativeChannelReady = true;
  } catch {}
}

async function initSystemNotifications() {
  const capLN = getCapacitorLocalNotifications();
  if (capLN) {
    try {
      const perm = await capLN.checkPermissions();
      alertState.permissionState = (perm && perm.display) || 'default';
      if (alertState.permissionState === 'granted') {
        await ensureAndroidNotifChannel(capLN);
      }
      if (typeof capLN.addListener === 'function') {
        capLN.addListener('localNotificationActionPerformed', (ev) => {
          const extra = ev && ev.notification && ev.notification.extra;
          if (extra) handleAlertTarget(extra);
        });
      }
    } catch {
      alertState.permissionState = 'default';
    }
    return;
  }

  if (typeof window.Notification !== 'undefined') {
    alertState.permissionState = window.Notification.permission || 'default';
    if ('serviceWorker' in navigator && navigator.serviceWorker) {
      navigator.serviceWorker.addEventListener('message', (ev) => {
        if (ev.data && ev.data.type === 'OPEN_ALERT_TARGET' && ev.data.data) {
          handleAlertTarget(ev.data.data);
        }
      });
    }
  } else {
    alertState.permissionState = 'unsupported';
  }
}

async function requestSystemNotificationPermission(silent = false) {
  const capLN = getCapacitorLocalNotifications();
  if (capLN) {
    try {
      const res = await capLN.requestPermissions();
      alertState.permissionState = (res && res.display) || 'denied';
      if (alertState.permissionState === 'granted') {
        await ensureAndroidNotifChannel(capLN);
        if (!silent) notifyToast('✅ 已开启安卓系统通知栏与后台提示音！建议再开启自启动防杀后台', 'green');
      } else if (!silent) {
        notifyToast('通知权限未授予，请在手机「设置 → 应用 → 纸飞机 → 通知」中开启', 'orange');
      }
    } catch {
      if (!silent) notifyToast('请求通知权限失败，请在手机系统设置中手动开启', 'orange');
    }
    if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
    return alertState.permissionState === 'granted';
  }

  if (typeof window.Notification === 'undefined') {
    alertState.permissionState = 'unsupported';
    if (!silent) notifyToast('当前浏览器暂不支持系统通知栏，可安装安卓 APK 获得原生后台通知', 'orange');
    if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
    return false;
  }

  try {
    const perm = await window.Notification.requestPermission();
    alertState.permissionState = perm || 'default';
    if (perm === 'granted') {
      if (!silent) notifyToast('✅ 已开启系统通知权限，切后台也能收到弹窗提醒', 'green');
    } else if (!silent) {
      notifyToast('通知权限未授予，可在浏览器地址栏/系统设置中允许通知', 'orange');
    }
  } catch {
    if (!silent) notifyToast('当前环境不允许弹窗申请通知权限', 'orange');
  }
  if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
  return alertState.permissionState === 'granted';
}

function hideForegroundBanner() {
  const el = $('#msgAlertBanner');
  if (el) el.classList.remove('show');
  alertState.chatGroup = null;
  if (alertState.bannerTimer) {
    clearTimeout(alertState.bannerTimer);
    alertState.bannerTimer = 0;
  }
}

// merge：横幅已经在显示时只换文字、轻轻弹一下，不再整条滑出滑入（连发几条不会一条挤掉一条）
function showForegroundBanner({ title, body, tag = '刚刚', avatarText = '✈', avatarUrl = '', avatarBg = '', target = null, merge = false }) {
  const el = $('#msgAlertBanner');
  if (!el) return;
  const avEl = $('#msgAlertAvatar');
  const titleEl = $('#msgAlertTitle');
  const tagEl = $('#msgAlertTag');
  const textEl = $('#msgAlertText');
  if (avEl) {
    avEl.style.background = avatarBg || 'linear-gradient(135deg, #38bdf8, #007aff)';
    avEl.innerHTML = renderAvatarInner(avatarUrl, avatarText);
  }
  if (titleEl) titleEl.textContent = title || '纸飞机新消息';
  if (tagEl) tagEl.textContent = tag || '刚刚';
  if (textEl) textEl.textContent = body || '';
  alertState.activeTarget = target || null;

  if (merge && el.classList.contains('show')) {
    if (motionAllowed()) {
      el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.025)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
    }
    fx('tap');
  } else {
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    fx('notify');
  }

  if (alertState.bannerTimer) clearTimeout(alertState.bannerTimer);
  alertState.bannerTimer = setTimeout(() => {
    hideForegroundBanner();
  }, 4800);
}

async function dispatchSystemNotification({ title, body, tag = 'zhifeiji', target = null }) {
  if (appState.preferences.bgSystemNotify === false) return;
  const capLN = getCapacitorLocalNotifications();
  if (capLN && alertState.permissionState === 'granted') {
    try {
      await ensureAndroidNotifChannel(capLN);
      const nid = (alertState.nextNotifId = ((alertState.nextNotifId + 1) % 200000) + 1000);
      await capLN.schedule({
        notifications: [
          {
            id: nid,
            title: String(title || '纸飞机新消息').slice(0, 60),
            body: String(body || '你有一条新消息').slice(0, 140),
            channelId: 'zhifeiji_messages',
            extra: target || {},
          },
        ],
      });
    } catch {}
    return;
  }

  if (typeof window.Notification !== 'undefined' && window.Notification.permission === 'granted') {
    const opts = {
      body: String(body || '你有一条新消息').slice(0, 140),
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: `zfj_${tag}`,
      renotify: true,
      vibrate: [140, 60, 140],
      data: target || {},
    };
    try {
      if ('serviceWorker' in navigator && navigator.serviceWorker) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(String(title || '纸飞机新消息'), opts);
          return;
        }
      }
    } catch {}
    try {
      const n = new window.Notification(String(title || '纸飞机新消息'), opts);
      n.onclick = () => {
        try { window.focus(); } catch {}
        if (target) handleAlertTarget(target);
        n.close();
      };
    } catch {}
  }
}

function handleAlertTarget(target) {
  hideForegroundBanner();
  if (!target || typeof target !== 'object') return;
  if (target.kind === 'chat' && target.peerId) {
    openChatWithUser(target.peerId);
    return;
  }
  if (target.kind === 'notif') {
    const item = target.notifId ? buildAllNotifications().find((x) => x.id === target.notifId) : null;
    if (item) {
      openNotificationItem(item);
    } else {
      ui.msgTab = 'notifs';
      switchTab('messages');
      renderMessages();
    }
    return;
  }
  // 几位同学的私信合在一条横幅里：点开去私信列表
  if (target.kind === 'chats') {
    ui.msgTab = 'chats';
    switchTab('messages');
    renderMessages();
    return;
  }
  if (target.kind === 'ai_sub') {
    openAiSubSheet();
  }
}

function deliverIncomingAlert({ title, body, tag, avatarText, avatarUrl, avatarBg, target, forceBoth = false, merge = false }) {
  const prefs = appState.preferences || {};
  const allowBanner = prefs.msgBanner !== false;
  const allowBgSys = prefs.bgSystemNotify !== false;
  const isVisible = document.visibilityState === 'visible';

  if (isVisible) {
    if (allowBanner) {
      showForegroundBanner({ title, body, tag, avatarText, avatarUrl, avatarBg, target, merge });
    }
    if (forceBoth && allowBgSys) {
      dispatchSystemNotification({ title, body, tag: tag || 'test', target });
    }
  } else {
    if (allowBgSys) {
      dispatchSystemNotification({ title, body, tag: tag || 'bg', target });
    }
    if (allowBanner) {
      fx('notify');
    }
  }
}

function detectAndAlertNewActivity(me, cloudMsgs) {
  if (!me || IN_SHOWCASE) return;
  const incomingMsgs = (Array.isArray(cloudMsgs) ? cloudMsgs : []).filter(
    (m) => m && m.receiver_id === me.id && m.sender_id !== me.id
  );
  const allNotifs = buildAllNotifications();
  const myPostIds = (appState.posts || []).filter((p) => p.authorId === me.id).map((p) => String(p.id));

  // 首次登录/首次同步：静默建立基线，绝不把历史消息刷屏弹窗
  if (!alertState.initialized || alertState.uid !== me.id) {
    alertState.uid = me.id;
    alertState.seenMsgIds = new Set(incomingMsgs.map((m) => String(m.id)));
    alertState.seenNotifIds = new Set(allNotifs.map((n) => String(n.id)));
    alertState.seenPostIds = new Set(myPostIds);
    alertState.initialized = true;
    return;
  }

  // 1. 检测全新未读私信
  const newMsgs = incomingMsgs.filter((m) => !m.is_read && !alertState.seenMsgIds.has(String(m.id)));
  incomingMsgs.forEach((m) => alertState.seenMsgIds.add(String(m.id)));

  // 正在看的那个聊天里来的消息不弹横幅，只轻响一下
  const viewingChat = (m) =>
    document.visibilityState === 'visible' && ui.activeSheet === 'chatSheet' && ui.activeChatId === `u_${m.sender_id}`;
  const alertMsgs = newMsgs.filter((m) => !viewingChat(m));
  if (newMsgs.length && !alertMsgs.length) {
    if (appState.preferences.msgBanner !== false) fx('tap');
    return;
  }

  if (alertMsgs.length) {
    const latest = alertMsgs[alertMsgs.length - 1];
    const u = resolveUserProfile(latest.sender_id);
    const preview =
      latest.msg_type === 'poke'
        ? '👉 戳了戳你，快来看看～'
        : latest.msg_type === 'game_invite'
          ? '🎮 邀请你一起玩《断链》！'
          : latest.msg_type === 'post_share'
            ? '📎 转发了一条校园动态给你'
            : latest.msg_type === 'image'
              ? '[图片]'
              : String(latest.content || '发来一条新私信');

    // 横幅还挂着的话，和上一条合起来数：同一个人连发 → 「发来 3 条新私信」；
    // 几个人 → 「2 位同学发来 4 条新私信」。合并后不再显示正文
    const bannerUp = $('#msgAlertBanner')?.classList.contains('show');
    const prev = bannerUp ? alertState.chatGroup : null;
    const senders = [...new Set([...(prev?.senders || []), ...alertMsgs.map((m) => m.sender_id)])];
    const count = (prev?.count || 0) + alertMsgs.length;
    alertState.chatGroup = { senders, count };
    const oneSender = senders.length === 1;
    const name = u.nickname || '校园同学';
    // 几个人时用组里第一个有昵称的人打头：「小禾等发来 4 条新私信」
    const leadName = senders.map((id) => resolveUserProfile(id).nickname).find(Boolean);
    const manyBody = `${leadName ? `${leadName}等` : ''}发来 ${count} 条新私信`;
    deliverIncomingAlert({
      title: oneSender ? name : `${senders.length} 位同学`,
      body: count === 1 ? preview : oneSender ? `发来 ${count} 条新私信` : manyBody,
      tag: '新私信',
      avatarText: (u.nickname || '同').slice(0, 1),
      avatarUrl: u.avatar_url || '',
      avatarBg: u.avatar_bg || '#007AFF',
      target: oneSender ? { kind: 'chat', peerId: latest.sender_id } : { kind: 'chats' },
      merge: Boolean(prev),
    });
    return;
  }

  // 2. 检测全新未读通知（好友申请 / 评论 / 点赞 / 订阅蓝标到账）
  // 我的帖子收到的赞和评论只对见过的帖子提醒：首次同步时帖子比私信晚到、切标签或翻页才加载出来的旧帖，身上的历史互动不算新的
  const newNotifs = allNotifs.filter(
    (n) => n.unread && !alertState.seenNotifIds.has(String(n.id)) && (!n.fromMyPost || alertState.seenPostIds.has(String(n.postId)))
  );
  allNotifs.forEach((n) => alertState.seenNotifIds.add(String(n.id)));
  myPostIds.forEach((id) => alertState.seenPostIds.add(id));

  if (newNotifs.length) {
    // 横幅换成通知了，之后的私信重新数
    alertState.chatGroup = null;
    const top = newNotifs[0];
    const tagMap = {
      ai_sub: '蓝标到账',
      friend_req: '好友申请',
      comment: '新评论',
      like: '新点赞',
    };
    deliverIncomingAlert({
      title: top.title || '纸飞机新通知',
      body: top.summary || top.text || '点击查看详情',
      tag: tagMap[top.kind] || '新通知',
      avatarText: top.icon || '🔔',
      avatarUrl: top.avatarUrl || '',
      avatarBg: top.kind === 'ai_sub' ? 'linear-gradient(135deg,#38bdf8,#0066ff)' : '#007AFF',
      target: { kind: 'notif', notifId: top.id },
    });
  }
}
