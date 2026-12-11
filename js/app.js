/**
 * 纸飞机校园墙（子华 × 三彩联校社区）主交互控制器 v1.8
 * - 主打服务巩义市子华初级中学 × 巩义市三彩实验学校，同时欢迎周边同学加入
 * - 支持双校快捷筛选、校徽身份认证标签、手机/邮箱双登、发帖乐观 UI、内置《断链》小游戏窗口
 * - 支持官网演示舞台（?showcase=1）通过 postMessage 驱动自动化交互动画
 */
(function () {
  'use strict';

  const D = window.CampusData;
  const LG = window.LiquidGlass;
  const Mod = window.CampusModeration;
  const Cloud = window.CampusCloud;
  const Feedback = window.CampusFeedback;

  const urlParams = new URLSearchParams(window.location.search);
  const IN_SHOWCASE = urlParams.get('showcase') === '1' || window.self !== window.top;
  const IS_CAPACITOR = Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const IS_STANDALONE =
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;

  let appState = D.loadState({ showcase: IN_SHOWCASE });
  if (!Array.isArray(appState.reportedIds)) appState.reportedIds = [];
  if (!Array.isArray(appState.blockedUsers)) appState.blockedUsers = [];
  if (!Array.isArray(appState.readNotifIds)) appState.readNotifIds = [];
  if (!appState.preferences) appState.preferences = { theme: 'light', glassTier: null, frameMode: 'device' };
  if (!appState.preferences.fontScale) appState.preferences.fontScale = 'md';
  if (typeof appState.preferences.showOnline !== 'boolean') appState.preferences.showOnline = true;
  if (typeof appState.preferences.allowStrangerDm !== 'boolean') appState.preferences.allowStrangerDm = true;
  if (typeof appState.preferences.hapticEnabled !== 'boolean') appState.preferences.hapticEnabled = true;
  if (!appState.preferences.hapticLevel) appState.preferences.hapticLevel = 'medium';
  if (typeof appState.preferences.soundEnabled !== 'boolean') appState.preferences.soundEnabled = true;
  if (!appState.preferences.soundTheme) appState.preferences.soundTheme = 'droplet';
  if (!appState.preferences.soundVolume) appState.preferences.soundVolume = 'normal';
  if (!appState.preferences.accentColor) appState.preferences.accentColor = 'blue';
  if (!appState.preferences.motionTier) appState.preferences.motionTier = 'rich';
  if (typeof appState.preferences.notifyComment !== 'boolean') appState.preferences.notifyComment = true;
  if (typeof appState.preferences.notifyLike !== 'boolean') appState.preferences.notifyLike = true;
  if (typeof appState.preferences.notifyFriend !== 'boolean') appState.preferences.notifyFriend = true;

  const ACCENT_PRESETS = {
    blue:   { label: '苹果蓝', light: '#007aff', dark: '#0a84ff', softL: 'rgba(0, 122, 255, 0.12)', softD: 'rgba(10, 132, 255, 0.2)' },
    pink:   { label: '樱花粉', light: '#ff2d55', dark: '#ff375f', softL: 'rgba(255, 45, 85, 0.12)', softD: 'rgba(255, 55, 95, 0.2)' },
    green:  { label: '青柚绿', light: '#28a745', dark: '#30d158', softL: 'rgba(40, 167, 69, 0.12)', softD: 'rgba(48, 209, 88, 0.2)' },
    purple: { label: '暮光紫', light: '#5856d6', dark: '#7d7aff', softL: 'rgba(88, 86, 214, 0.12)', softD: 'rgba(125, 122, 255, 0.2)' },
    orange: { label: '落日橙', light: '#ff8800', dark: '#ff9f0a', softL: 'rgba(255, 136, 0, 0.13)', softD: 'rgba(255, 159, 10, 0.2)' },
  };

  const AVATAR_COLORS = ['#007AFF', '#34C759', '#5856D6', '#FF9500', '#FF2D55', '#AF52DE', '#1C1C1E'];
  const COMPOSE_DRAFT_KEY = 'campus_wall_compose_draft_v1';

  function isUserBlocked(uid) {
    if (!uid) return false;
    return (appState.blockedUsers || []).some((b) => (typeof b === 'string' ? b === uid : b && b.id === uid));
  }

  function loadComposeDraft() {
    try {
      const raw = JSON.parse(localStorage.getItem(COMPOSE_DRAFT_KEY) || 'null');
      return raw && (raw.text || raw.tags) ? raw : null;
    } catch {
      return null;
    }
  }

  function saveComposeDraft() {
    if (IN_SHOWCASE) return;
    try {
      const text = ($('#composeText') && $('#composeText').value) || ui.compose.draftText || '';
      const tags = ($('#composeTags') && $('#composeTags').value) || ui.compose.draftTags || '';
      if (!text.trim() && !tags.trim()) {
        localStorage.removeItem(COMPOSE_DRAFT_KEY);
        return;
      }
      localStorage.setItem(
        COMPOSE_DRAFT_KEY,
        JSON.stringify({ type: ui.compose.type, visibility: ui.compose.visibility, text, tags, savedAt: Date.now() })
      );
    } catch {}
  }

  function clearComposeDraft() {
    try {
      localStorage.removeItem(COMPOSE_DRAFT_KEY);
    } catch {}
  }

  const APP_VERSION = '2.12.3';

  function formatTok(n) {
    const v = Math.max(0, Number(n || 0));
    if (v >= 10000) {
      const wan = v / 10000;
      const str = wan >= 100 || Number.isInteger(wan) ? String(Math.round(wan)) : wan.toFixed(1).replace(/\.0$/, '');
      return `${str}万 tok`;
    }
    return `${v.toLocaleString()} tok`;
  }

  // ─── 权益与称号系统目录（可扩展，通过服务端 entitlements 权益解锁） ──
  const ENTITLEMENT_CATALOG = {
    official: {
      id: 'official',
      label: '官方',
      fullTitle: '樱雪の恋花 · 官方认证',
      desc: '雪花 × 樱花 × 恋心官方专属认证徽章，权益解锁后可装饰在昵称右侧',
      // 雪花六芒冰晶 × 五瓣樱花 × 中心绯红恋心（X 认证核心小徽章尺寸优化）
      svg: `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="pfSnowIce" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38BDF8"/><stop offset="100%" stop-color="#0284C7"/></linearGradient><linearGradient id="pfSakuraPink" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FF5C97"/><stop offset="55%" stop-color="#FF85B3"/><stop offset="100%" stop-color="#FFB8D4"/></linearGradient></defs><g stroke="url(#pfSnowIce)" stroke-width="1.55" stroke-linecap="round" fill="none"><path d="M12 1.4v21.2M2.8 6.7l18.4 10.6M21.2 6.7L2.8 17.3"/><path d="M10.2 3.4L12 5l1.8-1.6M10.2 20.6L12 19l1.8 1.6M4.7 5.7l.4 2.3-2.2.8M19.3 18.3l-.4-2.3 2.2-.8M19.3 5.7l-.4 2.3 2.2.8M4.7 18.3l.4-2.3-2.2-.8" stroke-width="1.2"/></g><g fill="url(#pfSakuraPink)" stroke="#FFFFFF" stroke-width="0.45"><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z"/><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z" transform="rotate(72 12 12)"/><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z" transform="rotate(144 12 12)"/><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z" transform="rotate(216 12 12)"/><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z" transform="rotate(288 12 12)"/></g><circle cx="12" cy="12" r="4.3" fill="#FF3B7F" stroke="#FFFFFF" stroke-width="0.9"/><path fill="#FFFFFF" d="M12 14.75l-.34-.31C10.1 13.02 9.1 12.1 9.1 11.02c0-.89.7-1.58 1.58-1.58.5 0 .98.24 1.32.61.34-.37.82-.61 1.32-.61.88 0 1.58.69 1.58 1.58 0 1.08-1 2-2.56 3.42l-.34.31z"/></svg>`,
    },
    ai_plus: {
      id: 'ai_plus',
      label: '订阅蓝标',
      fullTitle: '蓝色大肥鱼 · 订阅蓝标',
      desc: '开通蓝色大肥鱼大模型订阅即可解锁的 X 风格标志性蓝标认证，展示在昵称右侧',
      // X 风格 8 瓣电光蓝认证徽章（订阅用户专属标志性称号）
      svg: `<svg viewBox="0 0 22 22" aria-hidden="true"><defs><linearGradient id="pfSubBlue" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38BDF8"/><stop offset="48%" stop-color="#1D9BF0"/><stop offset="100%" stop-color="#0066FF"/></linearGradient></defs><path fill="url(#pfSubBlue)" d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816z"/><path fill="#FFFFFF" d="M9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z"/></svg>`,
    },
  };

  function isAiSubProfileActive(p) {
    if (!p) return true;
    if (Array.isArray(p.entitlements) && p.entitlements.includes('official')) return true;
    const exp = p.ai_expires_at || p.aiExpiresAt;
    if (!exp) return false;
    return new Date(exp).getTime() > Date.now();
  }

  function renderTitleBadge(equippedTitle, size = 'sm', profile = null) {
    const id = String(equippedTitle || '').trim();
    const item = id && ENTITLEMENT_CATALOG[id];
    if (!item) return '';
    if (id === 'ai_plus' && profile && !isAiSubProfileActive(profile)) return '';
    const extraCls = id === 'ai_plus' ? 'blue-seal' : '';
    return `<span class="title-badge-icon ${size === 'lg' ? 'lg' : ''} ${extraCls}" data-badge-info="${esc(item.id)}" title="${esc(item.fullTitle)}" role="img" aria-label="${esc(item.fullTitle)}">${item.svg}</span>`;
  }

  function renderAvatarInner(avatarUrl, fallbackText) {
    const url = String(avatarUrl || '').trim();
    if (url && /^(https?:\/\/|data:image\/)/i.test(url)) {
      return `<img class="avatar-img" src="${esc(url)}" alt="" loading="lazy" />`;
    }
    return esc(fallbackText || '校');
  }

  function isOfficialProfile(p) {
    return Boolean(p && Array.isArray(p.entitlements) && p.entitlements.includes('official'));
  }

  function isOfficialPost(post, peerProf = null) {
    if (!post || post.isAnonymous) return false;
    if (post.meta && post.meta.isOfficial) return true;
    const prof = peerProf || (post.authorId ? social.profileMap[post.authorId] : null);
    return isOfficialProfile(prof);
  }

  function compareVersions(a, b) {
    const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const diff = (pa[i] || 0) - (pb[i] || 0);
      if (diff !== 0) return diff;
    }
    return 0;
  }

  function fx(type = 'tap', opts = {}) {
    if (IN_SHOWCASE) return;
    if (Feedback && Feedback.play) {
      Feedback.play(type, opts);
    } else if (opts.haptic !== false && navigator && navigator.vibrate) {
      try { navigator.vibrate(10); } catch {}
    }
  }

  function hapticTap(ms = 10) {
    if (ms >= 12) fx('like', { sound: false });
    else if (ms <= 7) fx('tap', { sound: false });
    else fx('refresh', { sound: false });
  }

  function spawnTapGlow(el, clientX, clientY) {
    if (!el || appState.preferences.motionTier === 'lite') return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const glow = document.createElement('span');
    glow.className = 'tap-glow';
    const size = Math.max(rect.width, rect.height) * 0.95;
    glow.style.width = `${size}px`;
    glow.style.height = `${size}px`;
    glow.style.left = `${clientX ? clientX - rect.left : rect.width / 2}px`;
    glow.style.top = `${clientY ? clientY - rect.top : rect.height / 2}px`;
    el.appendChild(glow);
    setTimeout(() => glow.remove(), 520);
  }

  function spawnHeartSparks(anchorEl, color = '#FF2D55') {
    if (!anchorEl || !anchorEl.getBoundingClientRect) return;
    const rect = anchorEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const colors = [color, '#FF6482', '#FF9F0A', '#007AFF', '#AF52DE', '#30D158'];
    for (let i = 0; i < 6; i++) {
      const dot = document.createElement('span');
      dot.className = 'heart-spark';
      const angle = (Math.PI * 2 * i) / 6 + (Math.random() * 0.4 - 0.2);
      const dist = 20 + Math.random() * 14;
      dot.style.left = `${cx}px`;
      dot.style.top = `${cy}px`;
      dot.style.background = colors[i % colors.length];
      dot.style.setProperty('--dx', `${Math.round(Math.cos(angle) * dist)}px`);
      dot.style.setProperty('--dy', `${Math.round(Math.sin(angle) * dist)}px`);
      document.body.appendChild(dot);
      setTimeout(() => dot.remove(), 560);
    }
  }

  const ui = {
    activeTab: 'feed',
    feedScope: 'all',        // 'all' 推荐 | 'friends' 好友
    feedCategory: 'all',
    feedSchool: 'all',       // 'all' | 'zihua' | 'sancai'
    feedSort: 'latest',
    hubTab: 'market',
    hubFilter: '全部',
    msgTab: 'chats',         // 'chats' | 'friends' | 'notifs'
    notifFilter: 'all',      // 'all' | 'engage' | 'friend' | 'system'
    cachedAnnouncement: null,
    profileTab: 'mine',
    authMode: 'login',       // 'login' | 'register'
    authChannel: 'phone',    // 'phone' | 'email'
    authSchool: '子华中学',   // '子华中学' | '三彩实验' | '其他学校'
    editSchool: '子华中学',
    editAvatarBg: '#007AFF',
    editAvatarUrl: '',
    editAvatarFile: null,
    editEquippedTitle: '',
    editingPostId: null,
    settingsPwdOpen: false,
    settingsGuidelineOpen: false,
    pendingDeepLinkPostId: null,
    cloudSyncingFirst: false,
    lastCloudSyncAt: 0,
    latestRelease: null,
    swWaitingWorker: null,
    feedAnimateNext: true,
    friendQuery: '',
    viewingUserId: null,
    forwardingPostId: null,
    activeSheet: null,
    detailPostId: null,
    detailReporting: false,
    commentAnon: false,
    activeChatId: null,
    searchQuery: '',
    ai: {
      sessions: [],
      activeSessionId: '',
      messages: [],
      sending: false,
      deepThink: false,
      status: null,
      plans: [],
      codes: [],
      orders: [],
      selectedPlanId: 'ai_15d',
      activeOrder: null,
      countdownTimer: 0,
      pollTimer: 0,
    },
    compose: {
      type: 'confess',
      isAnonymous: false,
      pinned: false,
      visibility: 'public',  // 'public' | 'friends'
      mediaId: '',
      uploadedPhoto: null,
      draftText: '',
      draftTags: '',
    },
  };

  // 云端好友与实时私信状态
  const social = {
    profiles: [],
    profileMap: {},
    friendships: [],
    messages: [],
    searchResults: null,
  };

  function isUserOnline(lastSeenAt) {
    if (!lastSeenAt) return false;
    const t = new Date(lastSeenAt).getTime();
    return Number.isFinite(t) && Date.now() - t < 5 * 60 * 1000;
  }

  function formatPresenceText(lastSeenAt) {
    if (!lastSeenAt) return '近期活跃';
    const ts = new Date(lastSeenAt).getTime();
    if (!Number.isFinite(ts)) return '近期活跃';
    const diffMin = Math.floor((Date.now() - ts) / 60000);
    if (diffMin < 5) return '在线';
    if (diffMin < 60) return `${diffMin} 分钟前活跃`;
    if (diffMin < 1440) return `${Math.floor(diffMin / 60)} 小时前活跃`;
    return `${Math.floor(diffMin / 1440)} 天前活跃`;
  }

  function getFriendshipWith(targetUid) {
    const me = getActiveUser();
    if (!me || !targetUid) return { relation: 'none', row: null };
    if (me.id === targetUid) return { relation: 'self', row: null };
    const row = social.friendships.find(
      (f) =>
        (f.requester_id === me.id && f.addressee_id === targetUid) ||
        (f.requester_id === targetUid && f.addressee_id === me.id)
    );
    if (!row || row.status === 'rejected') return { relation: 'none', row: row || null };
    if (row.status === 'accepted') return { relation: 'friend', row };
    if (row.requester_id === me.id) return { relation: 'outgoing', row };
    return { relation: 'incoming', row };
  }

  function getAcceptedFriendIds() {
    const me = getActiveUser();
    const set = new Set();
    if (!me) return set;
    social.friendships.forEach((f) => {
      if (f.status === 'accepted') {
        if (f.requester_id === me.id) set.add(f.addressee_id);
        else if (f.addressee_id === me.id) set.add(f.requester_id);
      }
    });
    return set;
  }

  function getIncomingFriendRequests() {
    const me = getActiveUser();
    if (!me) return [];
    return social.friendships.filter((f) => f.status === 'pending' && f.addressee_id === me.id);
  }

  function resolveUserProfile(uid, fallbackPost = null) {
    const me = getActiveUser();
    if (me && uid === me.id) {
      return {
        id: me.id,
        nickname: me.name,
        college: me.college,
        avatar_bg: me.avatarBg,
        avatar_url: me.avatarUrl || '',
        entitlements: me.entitlements || [],
        equipped_title: me.equippedTitle || '',
        bio: me.bio || '',
        last_seen_at: new Date().toISOString(),
      };
    }
    if (social.profileMap[uid]) return social.profileMap[uid];
    const fromPost = fallbackPost || appState.posts.find((p) => p.authorId === uid && !p.isAnonymous);
    if (fromPost) {
      return {
        id: uid,
        nickname: fromPost.author || '校园同学',
        college: fromPost.college || '子华×三彩同学',
        avatar_bg: fromPost.avatarBg || '#007AFF',
        avatar_url: (fromPost.meta && fromPost.meta.avatarUrl) || '',
        entitlements: [],
        equipped_title: (fromPost.meta && fromPost.meta.equippedTitle) || '',
        bio: '',
        last_seen_at: null,
      };
    }
    return {
      id: uid,
      nickname: '校园同学',
      college: '子华×三彩同学',
      avatar_bg: '#007AFF',
      avatar_url: '',
      entitlements: [],
      equipped_title: '',
      bio: '',
      last_seen_at: null,
    };
  }

  function syncHeaderAvatar() {
    const btn = $('#xHeaderAvatarBtn');
    if (!btn) return;
    const me = getActiveUser();
    if (me) {
      btn.innerHTML = renderAvatarInner(me.avatarUrl, me.avatarText);
      btn.style.background = me.avatarBg || '#007AFF';
      btn.title = `${me.name} · 点击进入我的主页`;
    } else {
      btn.textContent = '登';
      btn.style.background = 'rgba(0, 122, 255, 0.88)';
      btn.title = '登录纸飞机账号';
    }
  }

  function getActiveUser() {
    const sess = Cloud && Cloud.getSession();
    if (!sess || !sess.user) return null;
    const cached = Cloud.getCachedProfile() || {};
    const live = social.profileMap[sess.user.id] || {};
    const p = { ...cached, ...live };
    const rawContact = p.email || (sess.user.user_metadata && sess.user.user_metadata.contact) || sess.user.email || '';
    const displayContact = Cloud.formatDisplayAccount ? Cloud.formatDisplayAccount(rawContact) : rawContact;
    const name = p.nickname || (sess.user.user_metadata && sess.user.user_metadata.nickname) || displayContact.split('@')[0] || '校园同学';
    const college = p.college || (sess.user.user_metadata && sess.user.user_metadata.college) || '本校同学';
    const avatarBg = p.avatar_bg || '#007AFF';
    const avatarUrl = p.avatar_url || '';
    const entitlements = Array.isArray(p.entitlements) ? p.entitlements : [];
    const isOfficial = entitlements.includes('official');
    const aiExpiresAt = p.ai_expires_at || null;
    const hasActiveSub = isOfficial || Boolean(aiExpiresAt && new Date(aiExpiresAt).getTime() > Date.now());
    const rawEquipped = p.equipped_title && entitlements.includes(p.equipped_title) ? p.equipped_title : '';
    const equippedTitle = rawEquipped === 'ai_plus' && !hasActiveSub ? '' : rawEquipped;
    const anonAlias = p.anon_alias || appState.user.anonAlias || D.pickAnonAlias();
    return {
      id: sess.user.id,
      email: displayContact,
      rawContact,
      name,
      college: isOfficial && (!p.college || p.college === '本校同学') ? '纸飞机官方' : college,
      avatarBg,
      avatarUrl,
      avatarText: name.slice(0, 1).toUpperCase(),
      entitlements,
      isOfficial,
      aiExpiresAt,
      hasActiveSub,
      equippedTitle,
      bio: p.bio || '',
      anonAlias,
      defaultAnon: Boolean(appState.user.defaultAnon),
    };
  }

  function requireAuth(actionLabel) {
    if (IN_SHOWCASE) return true;
    if (getActiveUser()) return true;
    openAuthSheet('login');
    notifyToast(`请先登录校园账号后再${actionLabel}`, 'blue');
    return false;
  }

  function updateFullscreenIcons() {
    const isFull = document.body.classList.contains('is-web-fullscreen') || Boolean(document.fullscreenElement);
    const enterSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>';
    const exitSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>';
    document.querySelectorAll('[data-toggle-fullscreen]').forEach((btn) => {
      btn.innerHTML = isFull ? exitSvg : enterSvg;
      btn.title = isFull ? '退出全屏' : '全屏模式';
    });
  }

  function toggleFullscreen() {
    const currentlyFull = document.body.classList.contains('is-web-fullscreen') || Boolean(document.fullscreenElement);
    if (!currentlyFull) {
      document.body.classList.add('is-web-fullscreen');
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      notifyToast('已进入全屏模式', 'blue');
    } else {
      document.body.classList.remove('is-web-fullscreen');
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      notifyToast('已退出全屏模式', 'blue');
    }
    updateFullscreenIcons();
    requestAnimationFrame(() => LG.syncTabs());
  }

  const $ = (sel, root = document) => root.querySelector(sel);
  const phoneScreen = $('#phoneScreen');
  const scrollViewport = $('#scrollViewport');
  const floatingTopbar = $('#floatingTopbar');
  const topbarTitle = $('#topbarTitle');
  const sheetBackdrop = $('#sheetBackdrop');
  const appToast = $('#appToast');
  const toastDot = $('#toastDot');
  const toastText = $('#toastText');
  const ptrIndicator = $('#ptrIndicator');
  const ptrLabel = $('#ptrLabel');

  const TYPE_LABELS = {
    confess: '表白墙',
    secret: '匿名树洞',
    lost: '失物招领',
    market: '闲置集市',
    carpool: '拼车搭子',
    poll: '校园投票',
    study: '学习互助',
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function save() {
    D.saveState(appState, { showcase: IN_SHOWCASE });
  }

  // ─── 应用内原生悬浮液态轻提示（Toast，非灵动岛） ───────────
  let toastTimer = 0;
  function notifyToast(text, tone = 'green') {
    const colorMap = {
      green: '#30D158',
      blue: '#0A84FF',
      pink: '#FF375F',
      orange: '#FF9F0A',
      purple: '#BF5AF2',
    };
    toastDot.style.background = colorMap[tone] || colorMap.green;
    toastText.textContent = text;
    appToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      appToast.classList.remove('show');
    }, 2300);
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
    requestAnimationFrame(() => LG.syncTabs());
  }

  function setTheme(nextTheme, silent = false) {
    appState.preferences.theme = nextTheme === 'dark' ? 'dark' : 'light';
    save();
    applyPreferences();
    if (ui.activeTab === 'profile') renderProfile();
    if (!silent) {
      notifyToast(appState.preferences.theme === 'dark' ? '已切换深空暗黑外观' : '已切换霜白浅色外观', 'blue');
    }
  }

  function toggleTheme() {
    setTheme(appState.preferences.theme === 'dark' ? 'light' : 'dark');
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

  function onViewportScroll() {
    const y = scrollViewport.scrollTop;
    // 首页采用 X 风格自带吸顶顶栏，滚动时不重复弹出悬浮顶栏
    floatingTopbar.classList.toggle('visible', ui.activeTab !== 'feed' && y > 32);
    LG.notifyScroll(y);
  }

  // ─── 底部 Tab 切换 ─────────────────────────────────────────
  function switchTab(tabName) {
    ui.activeTab = tabName;
    document.querySelectorAll('.tab-view').forEach((v) => {
      v.classList.toggle('active', v.id === `view-${tabName}`);
    });
    document.querySelectorAll('#bottomTabBar .dock-tab').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    const activeView = $(`#view-${tabName}`);
    if (activeView) topbarTitle.textContent = activeView.dataset.title || '校园墙';

    scrollViewport.scrollTop = 0;
    floatingTopbar.classList.remove('visible');
    LG.notifyScroll(0);

    if (tabName === 'feed') renderFeed();
    if (tabName === 'hub') renderHub();
    if (tabName === 'games') prefetchDuanlianOnce();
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
      badge.textContent = total > 99 ? '99+' : String(total);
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
  }

  // ─── X 风格真实可交互通知汇总引擎 ──────────────────────────
  function isNotifRead(id) {
    return (appState.readNotifIds || []).includes(id);
  }

  function markNotifRead(id) {
    if (!id) return;
    if (!Array.isArray(appState.readNotifIds)) appState.readNotifIds = [];
    if (!appState.readNotifIds.includes(id)) {
      appState.readNotifIds.push(id);
      if (appState.readNotifIds.length > 260) appState.readNotifIds = appState.readNotifIds.slice(-220);
      save();
    }
    const localItem = (appState.notifications || []).find((n) => n.id === id);
    if (localItem) {
      localItem.unread = false;
      save();
    }
  }

  function buildAllNotifications() {
    const me = getActiveUser();
    const prefs = appState.preferences || {};
    const items = [];

    // 1. 好友申请通知（可直接在卡片点同意/忽略，或点进对方 X 主页）
    if (prefs.notifyFriend !== false) {
      getIncomingFriendRequests().forEach((req) => {
        const u = resolveUserProfile(req.requester_id);
        const nid = `freq_${req.id}`;
        items.push({
          id: nid,
          category: 'friend',
          kind: 'friend_req',
          badgeBg: 'var(--hig-blue)',
          badgeIcon: '👋',
          actorId: req.requester_id,
          actorName: u.nickname || '校园同学',
          actorCollege: u.college || '子华×三彩同学',
          actorBg: u.avatar_bg || '#007AFF',
          titleHtml: `<strong>${esc(u.nickname || '校园同学')}</strong> 请求添加你为纸飞机好友`,
          quote: req.remark ? `附言：「${req.remark}」` : '点击可查看对方主页，或在下方直接通过好友申请',
          ctaHint: '查看 TA 的主页 ›',
          timeTs: new Date(req.created_at).getTime() || Date.now(),
          time: D.formatRelativeTime(new Date(req.created_at).getTime()),
          unread: !isNotifRead(nid),
          friendshipId: req.id,
        });
      });

      // 2. 新通过成为好友的通知（最近 7 天）
      if (me) {
        const sevenDaysAgo = Date.now() - 7 * 24 * 3600 * 1000;
        (social.friendships || [])
          .filter((f) => f.status === 'accepted' && new Date(f.updated_at || f.created_at).getTime() > sevenDaysAgo)
          .forEach((f) => {
            const peerId = f.requester_id === me.id ? f.addressee_id : f.requester_id;
            if (!peerId || isUserBlocked(peerId)) return;
            const u = resolveUserProfile(peerId);
            const nid = `facc_${f.id}`;
            items.push({
              id: nid,
              category: 'friend',
              kind: 'friend_accepted',
              badgeBg: 'var(--hig-green)',
              badgeIcon: '✓',
              actorId: peerId,
              actorName: u.nickname || '校园同学',
              actorCollege: u.college || '子华×三彩同学',
              actorBg: u.avatar_bg || '#34C759',
              titleHtml: `你与 <strong>${esc(u.nickname || '校园同学')}</strong> 已成为纸飞机好友`,
              quote: '现在可以看到彼此的「仅好友可见」动态，还能戳一戳或约打《断链》',
              ctaHint: '去发一条私信 ›',
              timeTs: new Date(f.updated_at || f.created_at).getTime() || Date.now(),
              time: D.formatRelativeTime(new Date(f.updated_at || f.created_at).getTime()),
              unread: !isNotifRead(nid),
            });
          });
      }

      // 3. 收到特殊私信互动（戳一戳 / 约一局《断链》 / 转发帖子）
      if (me && Array.isArray(social.messages)) {
        social.messages
          .filter((m) => m.receiver_id === me.id && m.msg_type && m.msg_type !== 'text' && !isUserBlocked(m.sender_id))
          .slice(-20)
          .forEach((m) => {
            const u = resolveUserProfile(m.sender_id);
            const nid = `dmsg_${m.id}`;
            const isGame = m.msg_type === 'game_invite';
            const isShare = m.msg_type === 'post_share';
            items.push({
              id: nid,
              category: 'friend',
              kind: isShare && m.post_id ? 'post_share' : isGame ? 'game_invite' : 'poke',
              badgeBg: isGame ? 'var(--hig-orange)' : isShare ? 'var(--hig-indigo)' : 'var(--hig-purple)',
              badgeIcon: isGame ? '🎮' : isShare ? '✈️' : '👋',
              actorId: m.sender_id,
              actorName: u.nickname || '同学',
              actorCollege: u.college || '',
              actorBg: u.avatar_bg || '#5856D6',
              titleHtml: isGame
                ? `<strong>${esc(u.nickname || '同学')}</strong> 向你发起了《断链》1V1 约战`
                : isShare
                  ? `<strong>${esc(u.nickname || '同学')}</strong> 给你转发了一条校园墙动态`
                  : `<strong>${esc(u.nickname || '同学')}</strong> 戳了戳你`,
              quote: m.content || '',
              ctaHint: isShare && m.post_id ? '打开查看该动态 ›' : isGame ? '进入对话应战 ›' : '回戳 / 回复私信 ›',
              postId: m.post_id || '',
              timeTs: new Date(m.created_at).getTime() || Date.now(),
              time: D.formatRelativeTime(new Date(m.created_at).getTime()),
              unread: !m.is_read && !isNotifRead(nid),
            });
          });
      }
    }

    // 4. 我的帖子收到的真实评论与点赞互动（X 风格：直接跳原帖并高亮目标评论）
    if (me) {
      const myPosts = (appState.posts || []).filter((p) => p.authorId === me.id);
      myPosts.forEach((post) => {
        if (prefs.notifyComment !== false && Array.isArray(post.comments)) {
          post.comments.forEach((c) => {
            if (c.authorId && c.authorId === me.id) return;
            if (c.authorId && isUserBlocked(c.authorId)) return;
            const nid = `cmt_${post.id}_${c.id}`;
            const prof = c.authorId && !c.isAnonymous ? resolveUserProfile(c.authorId) : null;
            items.push({
              id: nid,
              category: 'engage',
              kind: 'comment',
              badgeBg: 'var(--hig-blue)',
              badgeIcon: '💬',
              actorId: c.isAnonymous ? '' : c.authorId || '',
              actorName: c.author || '同学',
              actorCollege: prof ? prof.college : '',
              actorBg: c.isAnonymous ? '#AF52DE' : (prof && prof.avatar_bg) || '#007AFF',
              titleHtml: `<strong>${esc(c.author || '同学')}</strong> 评论了你的「${TYPE_LABELS[post.type] || '动态'}」`,
              quote: `「${c.text}」\n原帖：${post.content}`,
              ctaHint: '打开原帖并定位评论 ›',
              postId: post.id,
              commentId: c.id,
              timeTs: post.createdAt + 1000,
              time: c.time || '刚刚',
              unread: !isNotifRead(nid),
            });
          });
        }
        if (prefs.notifyLike !== false && Number(post.likes || 0) > (post.liked ? 1 : 0)) {
          const otherLikes = Number(post.likes || 0) - (post.liked ? 1 : 0);
          const nid = `like_${post.id}_${otherLikes}`;
          items.push({
            id: nid,
            category: 'engage',
            kind: 'like',
            badgeBg: 'var(--hig-pink)',
            badgeIcon: '♥',
            actorId: '',
            actorName: `${otherLikes} 位同学`,
            actorCollege: '',
            actorBg: '#FF2D55',
            titleHtml: `有 <strong>${otherLikes} 位同学</strong> 赞了你的「${TYPE_LABELS[post.type] || '动态'}」`,
            quote: post.content,
            ctaHint: '查看该条动态详情 ›',
            postId: post.id,
            timeTs: post.createdAt + 500,
            time: D.formatRelativeTime(post.createdAt),
            unread: !isNotifRead(nid),
          });
        }
      });
    }

    // 4B. 蓝色大肥鱼订阅生效 & 专属 X 风格蓝标称号发放通知（以及订单驳回提醒）
    if (me) {
      const myOrders = ui.ai.orders || [];
      myOrders
        .filter((o) => o.status === 'paid' || o.status === 'rejected')
        .slice(0, 5)
        .forEach((o) => {
          const isPaid = o.status === 'paid';
          const nid = `payord_${o.id}_${o.status}`;
          const expTxt = me.aiExpiresAt ? new Date(me.aiExpiresAt).toLocaleDateString('zh-CN') : '';
          items.push({
            id: nid,
            category: 'system',
            kind: isPaid ? 'ai_sub_paid' : 'ai_sub_rejected',
            badgeBg: isPaid ? '#1D9BF0' : 'var(--hig-red)',
            badgeIcon: isPaid ? '✓' : '!',
            actorId: '',
            actorName: '蓝色大肥鱼 · 权益通知',
            actorCollege: isPaid ? '订阅蓝标已解锁' : '订单审核通知',
            actorBg: '#1D9BF0',
            titleHtml: isPaid
              ? `<strong>🎉 订阅已生效 · 专属蓝标称号已解锁！</strong>`
              : `<strong>订单 ${esc(o.code)} 未通过核对</strong>`,
            quote: isPaid
              ? `你开通的「${o.plan_name || o.plan_id}」已到账${expTxt ? `（有效期至 ${expTxt}）` : ''}：每天享 100万 tok + 最多 3 个独立会话，专属 X 风格蓝标认证称号已发放并装配在你的昵称右侧！`
              : `驳回原因：${o.reason || '未查到对应收款，请核对账单后重新提交'}`,
            fullText: isPaid
              ? `恭喜解锁蓝色大肥鱼订阅全部权益：\n1. 每天 100 万 tok DeepSeek 大模型纯文字额度（每日 0 点刷新）\n2. 可同时开设最多 3 个独立聊天会话\n3. 已为你发放并自动装配「蓝色大肥鱼 · 订阅蓝标」称号（紧贴昵称右侧全站展示，可在「头像与资料」中随时切换）\n4. 解锁「深度思考」大模型模式${expTxt ? `\n\n当前订阅有效期至：${expTxt}` : ''}`
              : `订单号：${o.code}\n套餐：${o.plan_name || o.plan_id}（¥${o.amount}）\n原因：${o.reason || '未查到对应收款，请核对后重新提交'}`,
            ctaHint: isPaid ? '查看权益详情 / 立即畅聊 ›' : '查看原因并重新下单 ›',
            timeTs: new Date(o.decided_at || o.created_at).getTime() || Date.now(),
            time: D.formatRelativeTime(new Date(o.decided_at || o.created_at).getTime()),
            unread: !isNotifRead(nid),
          });
        });

      // 后台直接手动赠送（无订单记录）也照样弹出专属蓝标到账通知！
      if (
        me.hasActiveSub &&
        !me.isOfficial &&
        me.entitlements.includes('ai_plus') &&
        !myOrders.some((o) => o.status === 'paid')
      ) {
        const expTxt = me.aiExpiresAt ? new Date(me.aiExpiresAt).toLocaleDateString('zh-CN') : '';
        const nid = `ai_grant_${expTxt || 'active'}`;
        items.push({
          id: nid,
          category: 'system',
          kind: 'ai_sub_paid',
          badgeBg: '#1D9BF0',
          badgeIcon: '✓',
          actorId: '',
          actorName: '蓝色大肥鱼 · 权益通知',
          actorCollege: '订阅蓝标已解锁',
          actorBg: '#1D9BF0',
          titleHtml: `<strong>🎉 蓝色大肥鱼订阅权益已生效 · 专属蓝标已点亮！</strong>`,
          quote: `已为你开通每天 100万 tok + 最多 3 个独立会话 + 专属 X 风格蓝标认证称号${expTxt ? `（有效期至 ${expTxt}）` : ''}！`,
          fullText: `恭喜获得蓝色大肥鱼订阅全部权益：\n1. 每天 100 万 tok DeepSeek 大模型纯文字额度\n2. 最多开设 3 个独立会话\n3. 专属 X 风格蓝标称号已发放并装配在昵称右侧\n4. 解锁深度思考大模型模式${expTxt ? `\n\n有效期至：${expTxt}` : ''}`,
          ctaHint: '查看权益详情 / 去聊天 ›',
          timeTs: Date.now() - 30000,
          time: '已生效',
          unread: !isNotifRead(nid),
        });
      }
    }

    // 5. 云端置顶帖 / 官方实时公告 / 新版本通知（所有用户包括游客都能点开查看详情！）
    const ann = ui.cachedAnnouncement;
    if (ann && ann.text) {
      const nid = `ann_${ann.text.slice(0, 18)}`;
      items.push({
        id: nid,
        category: 'system',
        kind: 'announcement',
        badgeBg: 'var(--hig-blue)',
        badgeIcon: '📢',
        actorId: '',
        actorName: ann.tag || '官方公告',
        actorCollege: '子华 × 三彩 校园墙',
        actorBg: '#007AFF',
        titleHtml: `<strong>${esc(ann.tag || '官方公告')}</strong>`,
        quote: ann.text,
        fullText: ann.text,
        ctaHint: '点开查看公告全文 ›',
        timeTs: Date.now() - 60000,
        time: '置顶通知',
        unread: !isNotifRead(nid),
      });
    }

    if (ui.latestRelease && compareVersions(ui.latestRelease.latestVersion, APP_VERSION) > 0) {
      const nid = `rel_${ui.latestRelease.latestVersion}`;
      items.push({
        id: nid,
        category: 'system',
        kind: 'update',
        badgeBg: 'var(--hig-green)',
        badgeIcon: '✈️',
        actorId: '',
        actorName: '纸飞机更新推送',
        actorCollege: `v${ui.latestRelease.latestVersion}`,
        actorBg: '#34C759',
        titleHtml: `纸飞机新版本 <strong>v${esc(ui.latestRelease.latestVersion)}</strong> 已发布`,
        quote: ui.latestRelease.notes || '包含动画打磨、网络加速与全新功能优化',
        fullText: ui.latestRelease.notes || '',
        ctaHint: '点此查看更新日志并升级 ›',
        timeTs: Date.now(),
        time: '刚刚',
        unread: !isNotifRead(nid),
      });
    }

    (appState.posts || [])
      .filter((p) => (p.meta && (p.meta.pinned || p.meta.isOfficial)) || isOfficialPost(p))
      .slice(0, 4)
      .forEach((p) => {
        const isPin = Boolean(p.meta && p.meta.pinned);
        const nid = `pin_${p.id}`;
        items.push({
          id: nid,
          category: 'system',
          kind: 'pinned_post',
          badgeBg: isPin ? 'var(--hig-orange)' : '#FF3B7F',
          badgeIcon: isPin ? '📌' : '❄️',
          actorId: p.authorId || '',
          actorName: p.author || '纸飞机官方',
          actorCollege: '官方内容',
          actorBg: p.avatarBg || '#FF3B7F',
          titleHtml: `<strong>${esc(p.author || '纸飞机官方')}</strong> 发布了${isPin ? '全校置顶官方内容' : '官方内容'}`,
          quote: p.content,
          ctaHint: '打开查看官方内容 ›',
          postId: p.id,
          timeTs: p.createdAt || Date.now() - 120000,
          time: D.formatRelativeTime(p.createdAt),
          unread: !isNotifRead(nid),
        });
      });

    // 6. 兼容本地演示/遗留通知记录（全部支持点开查看详情）
    (appState.notifications || []).forEach((n) => {
      items.push({
        id: n.id,
        category: n.icon === 'heart' || n.icon === 'comment' ? 'engage' : 'system',
        kind: n.postId ? 'comment' : 'system_detail',
        badgeBg: `var(--hig-${n.color || 'blue'})`,
        badgeIcon: n.icon === 'heart' ? '♥' : n.icon === 'comment' ? '💬' : '✦',
        actorId: '',
        actorName: '校园墙提醒',
        actorCollege: '纸飞机',
        actorBg: '#007AFF',
        titleHtml: esc(n.text),
        quote: n.detail || '点击查看该条提醒的详细内容',
        fullText: n.detail || n.text,
        ctaHint: n.postId ? '跳转原帖查看 ›' : '查看通知详情 ›',
        postId: n.postId || '',
        timeTs: Date.now() - 300000,
        time: n.time || '刚刚',
        unread: Boolean(n.unread) && !isNotifRead(n.id),
      });
    });

    // 去重并按时间倒序（未读优先）
    const seen = new Set();
    return items
      .filter((x) => {
        if (seen.has(x.id)) return false;
        seen.add(x.id);
        return true;
      })
      .sort((a, b) => {
        if (a.unread !== b.unread) return a.unread ? -1 : 1;
        return (b.timeTs || 0) - (a.timeTs || 0);
      });
  }

  function openNotifDetailSheet(item) {
    if (!item) return;
    $('#notifDetailSheetBody').innerHTML = `
      <div class="notif-detail-hero">
        <div style="display:flex;align-items:center;gap:12px;">
          <div class="x-notif-type-badge" style="width:42px;height:42px;font-size:18px;background:${item.badgeBg}">${item.badgeIcon}</div>
          <div>
            <div style="font-size:16px;font-weight:800;color:var(--hig-text-1)">${esc(item.actorName)}</div>
            <div style="font-size:12px;color:var(--hig-text-3);margin-top:2px">${esc(item.actorCollege || '纸飞机校园墙')} · ${esc(item.time)}</div>
          </div>
        </div>
        <div style="font-size:14px;color:var(--hig-text-2);font-weight:600">${item.titleHtml}</div>
        <div class="notif-detail-body">${esc(item.fullText || item.quote || '')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:6px;">
          ${
            item.postId && appState.posts.some((p) => p.id === item.postId)
              ? `<button type="button" class="cta-chip blue lg-tactile" data-notif-jump-post="${esc(item.postId)}" data-notif-jump-cmt="${esc(item.commentId || '')}">前往原帖查看 ›</button>`
              : ''
          }
          ${
            item.actorId
              ? `<button type="button" class="cta-chip muted lg-tactile" data-open-user="${esc(item.actorId)}">查看 TA 的主页</button>`
              : ''
          }
          ${
            item.kind === 'ai_sub_paid'
              ? `<button type="button" class="cta-chip blue lg-tactile" id="notifGoAiChatBtn">🐟 去和蓝色大肥鱼聊天 ›</button>
                 <button type="button" class="cta-chip muted lg-tactile" id="notifGoBadgeBtn">✨ 管理我的蓝标称号</button>`
              : ''
          }
          ${
            item.kind === 'ai_sub_rejected'
              ? `<button type="button" class="cta-chip blue lg-tactile" id="notifGoAiSubBtn">前往订阅页重新提交 ›</button>`
              : ''
          }
          ${
            item.kind === 'announcement'
              ? `<button type="button" class="cta-chip blue lg-tactile" id="notifGoFeedBtn">去校园墙看看 ›</button>`
              : ''
          }
        </div>
      </div>
    `;
    openSheet('notifDetailSheet');
  }

  function openNotificationItem(item) {
    if (!item) return;
    fx('notify');
    markNotifRead(item.id);
    updateUnreadBadge();
    if (ui.activeTab === 'messages' && ui.msgTab === 'notifs') renderMessages();

    if (item.kind === 'update' && ui.latestRelease) {
      openUpdateModal(ui.latestRelease);
      return;
    }
    if (item.postId && appState.posts.some((p) => p.id === item.postId)) {
      openDetailSheet(item.postId, item.commentId || '');
      return;
    }
    if (item.kind === 'friend_req' && item.actorId) {
      openUserProfileSheet(item.actorId);
      return;
    }
    if ((item.kind === 'friend_accepted' || item.kind === 'poke' || item.kind === 'game_invite') && item.actorId) {
      openChatWithUser(item.actorId, item.kind === 'game_invite' ? '《断链》约战' : '好友私聊');
      return;
    }
    openNotifDetailSheet(item);
  }

  // ─── 渲染：校园实时速报 + 液态分类频道 ─────────────────────
  function renderPulseAndCategories() {
    const pulseEl = $('#pulseStrip');
    if (IN_SHOWCASE) {
      pulseEl.style.display = '';
      pulseEl.innerHTML = D.CAMPUS_PULSE.map(
        (p) => `
        <button type="button" class="pulse-card lg-tactile" data-pulse-post="${p.actionPostId || ''}" data-pulse-cat="${p.actionCat || ''}">
          <span class="pulse-tag ${p.tone}">${esc(p.tag)}</span>
          <span>${esc(p.text)}</span>
        </button>
      `
      ).join('');
    } else {
      // 真实应用不显示伪造的校园速报，保持纯粹真实空态
      pulseEl.innerHTML = '';
      pulseEl.style.display = 'none';
    }

    const catEl = $('#categoryTabs');
    catEl.innerHTML = D.CATEGORIES.map(
      (c) => `
      <button type="button" class="lg-tab ${ui.feedCategory === c.id ? 'active' : ''}" data-cat="${c.id}" role="tab">
        ${esc(c.label)}
      </button>
    `
    ).join('');
    LG.bindTabs(catEl.parentElement);
    requestAnimationFrame(() => LG.syncTabGroup(catEl));
  }

  // ─── 渲染：结构化业务模块（区分本人/他人权限合理性） ────────
  function renderStructuredModule(post) {
    const m = post.meta || {};
    const me = getActiveUser();
    const isMine = Boolean(me && post.authorId === me.id);

    if (post.type === 'confess') {
      return `
        <div class="structured-box confess-box">
          <span class="confess-target">💘 @${esc(m.target || '心动同学')}</span>
          <span class="confess-mood">${esc(m.mood || '表白上墙')}</span>
        </div>
      `;
    }

    if (post.type === 'secret') {
      return `
        <div class="structured-box secret-box">
          <span class="secret-mood">🌙 心情 · ${esc(m.mood || '匿名倾诉')}</span>
          <button type="button" class="cta-chip ${m.hugged ? 'purple' : 'muted'} lg-tactile" data-action="hug" data-id="${post.id}">
            ${m.hugged ? '已抱抱' : '隔空抱抱'} <span class="tabular-nums">${m.hugs || 0}</span>
          </button>
        </div>
      `;
    }

    if (post.type === 'lost') {
      const isFound = m.lostKind === 'found';
      const label = m.resolved ? '已找回' : isFound ? '拾到招领' : '急寻失物';
      const ctaText = isMine
        ? m.resolved ? '重新开启' : '标记已找回'
        : m.resolved ? '已完结' : isFound ? '联系认领' : '提供线索';
      const ctaAction = isMine ? 'toggle-resolved' : m.resolved ? 'detail' : 'claim';
      return `
        <div class="structured-box">
          <div class="lost-row">
            <div>
              <div class="lost-info-title">
                <span class="lost-status-dot ${m.resolved ? 'resolved' : ''}"></span>
                <span>${esc(m.itemName || '校园物品')} · ${label}</span>
              </div>
              <div class="lost-meta-line">📍 ${esc(m.location || '校内')}</div>
            </div>
            <button type="button" class="cta-chip ${m.resolved ? 'muted' : 'orange'} lg-tactile"
              data-action="${ctaAction}" data-id="${post.id}">
              ${ctaText}
            </button>
          </div>
        </div>
      `;
    }

    if (post.type === 'market') {
      const ctaText = isMine
        ? m.sold ? '重新上架' : '标记已出'
        : m.sold ? '已出' : '想要 · 私聊';
      const ctaAction = isMine ? 'toggle-sold' : 'inquire';
      return `
        <div class="structured-box">
          <div class="market-row">
            <div>
              <div class="price-group tabular-nums">
                <span class="price-now">¥${Number(m.price || 0).toLocaleString()}</span>
                ${m.originalPrice ? `<span class="price-orig">¥${Number(m.originalPrice).toLocaleString()}</span>` : ''}
              </div>
              <div class="market-meta">${esc(m.condition || '成色良好')} · ${esc(m.campus || '校内面交')}</div>
            </div>
            <button type="button" class="cta-chip ${m.sold ? 'muted' : 'green'} lg-tactile"
              data-action="${ctaAction}" data-id="${post.id}" ${!isMine && m.sold ? 'disabled' : ''}>
              ${ctaText}
            </button>
          </div>
        </div>
      `;
    }

    if (post.type === 'carpool') {
      const total = Math.max(2, Number(m.totalSeats || 4));
      const taken = Math.min(total, Number(m.takenSeats || 1));
      const full = taken >= total && !m.joined;
      let dots = '';
      for (let i = 0; i < total; i++) {
        dots += `<span class="seat-dot ${i < taken ? 'taken' : ''}"></span>`;
      }
      const ctaLabel = isMine
        ? full ? '已满员' : '我的行程 · 招募中'
        : m.joined ? '已上车 · 退出' : full ? '已满员' : '申请上车';
      return `
        <div class="structured-box">
          <div class="carpool-route">
            <span>${esc(m.from || '校门口')}</span>
            <span class="route-arrow">───►</span>
            <span>${esc(m.to || '目的地')}</span>
          </div>
          <div class="carpool-bottom">
            <div class="carpool-meta tabular-nums">
              <span>🕒 ${esc(m.departTime || '待定')}</span>
              <span>${esc(m.cost || 'AA')}</span>
              <span class="seat-dots">${dots} ${taken}/${total}</span>
            </div>
            <button type="button" class="cta-chip ${isMine || m.joined ? 'muted' : 'indigo'} lg-tactile"
              data-action="${isMine ? 'detail' : 'carpool'}" data-id="${post.id}" ${!isMine && full ? 'disabled' : ''}>
              ${ctaLabel}
            </button>
          </div>
        </div>
      `;
    }

    if (post.type === 'poll' && Array.isArray(m.options)) {
      const totalVotes = m.options.reduce((s, o) => s + (o.votes || 0), 0);
      const hasVoted = Boolean(m.votedOptionId);
      const optsHtml = m.options
        .map((opt) => {
          const pct = totalVotes > 0 ? Math.round(((opt.votes || 0) / totalVotes) * 100) : 0;
          const isSelected = m.votedOptionId === opt.id;
          return `
            <button type="button" class="poll-opt lg-tactile ${isSelected ? 'selected' : ''}"
              data-action="vote" data-id="${post.id}" data-opt="${opt.id}">
              <span class="poll-fill" style="width: ${hasVoted ? pct : 0}%"></span>
              <span class="poll-opt-label">${isSelected ? '✓ ' : ''}${esc(opt.label)}</span>
              <span class="poll-opt-pct tabular-nums">${hasVoted ? `${pct}%` : '投票'}</span>
            </button>
          `;
        })
        .join('');
      return `
        <div class="structured-box">
          <div class="poll-list">${optsHtml}</div>
          <div class="poll-foot tabular-nums">
            <span>共 ${totalVotes} 人参与投票</span>
            <span>${esc(m.endsIn || '进行中')}</span>
          </div>
        </div>
      `;
    }

    return '';
  }

  function renderSchoolBadge(text) {
    const s = String(text || '');
    if (s.includes('子华') && !s.includes('三彩')) {
      return '<span class="post-school-tag zihua"><img src="icons/school-zihua.png" alt="子华" width="14" height="14" />子华</span>';
    }
    if (s.includes('三彩') && !s.includes('子华')) {
      return '<span class="post-school-tag sancai"><img src="icons/school-sancai.png" alt="三彩" width="14" height="14" />三彩</span>';
    }
    return '';
  }

  function formatSchoolCollege(school, grade) {
    const sc = (school || '').trim();
    const gr = (grade || '').trim();
    if (sc && gr) return `${sc} · ${gr}`;
    return sc || gr || '子华×三彩同学';
  }

  function parseSchoolCollege(raw) {
    const s = String(raw || '').trim();
    if (s.includes('子华')) {
      return { school: '子华中学', grade: s.replace(/^.*子华[^·\s]*\s*·?\s*/, '').trim() };
    }
    if (s.includes('三彩')) {
      return { school: '三彩实验', grade: s.replace(/^.*三彩[^·\s]*\s*·?\s*/, '').trim() };
    }
    if (s.includes('其他学校')) {
      return { school: '其他学校', grade: s.replace(/^其他学校\s*·?\s*/, '').trim() };
    }
    return { school: '其他学校', grade: s === '本校同学' ? '' : s };
  }

  function renderPostCard(post, options = {}) {
    const mediaHtml =
      post.media && post.media.length
        ? `<div class="post-media" data-zoom-img="${esc(post.media[0])}">
             <img src="${esc(post.media[0])}" alt="校园墙配图" loading="lazy" />
           </div>`
        : '';

    const tagsHtml =
      post.tags && post.tags.length
        ? `<div class="post-tags">${post.tags.map((t) => `<span class="tag-chip">#${esc(t)}</span>`).join('')}</div>`
        : '';

    const me = getActiveUser();
    const canDelete = Boolean(options.allowDelete && me && post.authorId === me.id);
    const canUnreport = Boolean(options.allowUnreport);
    const isFriendsOnly = post.meta && post.meta.visibility === 'friends';
    const canOpenUser = !post.isAnonymous && post.authorId && !String(post.authorId).startsWith('u_other_');
    const userAttr = canOpenUser ? `data-open-user="${esc(post.authorId)}"` : '';
    const peerProf = canOpenUser ? resolveUserProfile(post.authorId, post) : null;
    const officialPost = isOfficialPost(post, peerProf);
    // 官方内容免校区分区校徽，直接展示专属「官方内容」认证标签
    const schoolBadge = post.isAnonymous || officialPost ? '' : renderSchoolBadge(post.college);
    const officialPill = officialPost ? '<span class="official-content-pill">官方内容</span>' : '';
    const onlineDot = peerProf && isUserOnline(peerProf.last_seen_at) ? '<span class="x-online-dot" title="在线"></span>' : '';
    const postAvatarUrl = !post.isAnonymous ? (peerProf && peerProf.avatar_url) || (post.meta && post.meta.avatarUrl) || '' : '';
    const postTitleBadge = !post.isAnonymous
      ? renderTitleBadge((peerProf && peerProf.equipped_title) || (post.meta && post.meta.equippedTitle) || (officialPost ? 'official' : ''), 'sm', peerProf)
      : '';
    const submetaText = post.isAnonymous ? '' : officialPost ? '纸飞机官方 · 全双校同步' : post.college || '';

    return `
      <article class="post-card ${officialPost ? 'is-official-post' : ''}" data-post-id="${post.id}">
        ${post.meta && post.meta.pinned ? '<div style="margin-bottom:6px;padding-left:52px;"><span class="tag-chip" style="background:var(--hig-orange-soft);color:var(--hig-orange);font-weight:700">📌 置顶公告</span></div>' : ''}
        <div class="x-post-row">
          <div class="x-avatar-col">
            <button type="button" class="avatar x-avatar-btn" ${userAttr} style="background: ${esc((peerProf && peerProf.avatar_bg) || post.avatarBg || '#007AFF')}">${renderAvatarInner(postAvatarUrl, post.avatarText || '校')}</button>
            ${onlineDot}
          </div>
          <div class="x-post-main">
            <div class="x-post-header">
              <div class="x-author-line">
                <span class="x-author-name" ${userAttr}>${esc(post.author)}${postTitleBadge}</span>
                ${officialPill}
                ${schoolBadge}
                ${post.isAnonymous ? '<span class="anon-pill">匿名</span>' : ''}
                ${isFriendsOnly ? '<span class="x-vis-badge">👥 好友可见</span>' : ''}
                <span class="x-author-sub">· ${D.formatRelativeTime(post.createdAt)}</span>
              </div>
              <span class="type-badge ${officialPost ? 'official' : esc(post.type)}">${officialPost ? '官方发布' : esc(TYPE_LABELS[post.type] || '动态')}</span>
            </div>
            ${submetaText ? `<div class="post-submeta" style="margin-bottom:4px">${esc(submetaText)}</div>` : ''}

            <div class="post-body" data-action="detail" data-id="${post.id}">${esc(post.content)}</div>
            ${mediaHtml}
            ${renderStructuredModule(post)}
            ${tagsHtml}

            <div class="post-actions">
              <button type="button" class="action-btn lg-tactile" data-action="detail" data-id="${post.id}" aria-label="评论">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
                <span class="tabular-nums">${post.comments.length}</span>
              </button>

              <button type="button" class="action-btn lg-tactile" data-action="share" data-id="${post.id}" aria-label="转发">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>
                <span>转发</span>
              </button>

              <button type="button" class="action-btn lg-tactile ${post.liked ? 'liked' : ''}" data-action="like" data-id="${post.id}" aria-label="点赞">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="${post.liked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
                <span class="tabular-nums">${post.likes}</span>
              </button>

              ${
                canUnreport
                  ? `<button type="button" class="action-btn lg-tactile" style="color: var(--hig-blue)" data-action="unreport" data-id="${post.id}">恢复</button>`
                  : canDelete
                  ? `<button type="button" class="action-btn lg-tactile" style="color: var(--hig-blue)" data-action="edit-post" data-id="${post.id}">编辑</button>
                     <button type="button" class="action-btn lg-tactile" style="color: var(--hig-red)" data-action="delete" data-id="${post.id}">删除</button>`
                  : `<button type="button" class="action-btn lg-tactile ${post.bookmarked ? 'bookmarked' : ''}" data-action="bookmark" data-id="${post.id}" aria-label="收藏">
                       <svg width="16" height="16" viewBox="0 0 24 24" fill="${post.bookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
                     </button>`
              }
            </div>
          </div>
        </div>
      </article>
    `;
  }

  function renderSuggestedFriendsStrip() {
    const me = getActiveUser();
    if (!me || IN_SHOWCASE) return '';
    const friendIds = getAcceptedFriendIds();
    const candidates = social.profiles
      .filter((p) => p.id !== me.id && !friendIds.has(p.id) && !isUserBlocked(p.id))
      .slice(0, 8);
    if (!candidates.length) return '';
    return `
      <div class="suggest-friends-box">
        <div class="suggest-friends-head">
          <span>✨ 推荐认识的同学</span>
          <button type="button" class="sheet-text-btn" style="font-size:12.5px;min-height:24px" id="jumpFriendsHubBtn">更多 ›</button>
        </div>
        <div class="suggest-friends-scroll">
          ${candidates
            .map((u) => {
              const rel = getFriendshipWith(u.id).relation;
              const btnLabel = rel === 'outgoing' ? '已申请' : rel === 'incoming' ? '同意' : '+ 加好友';
              const btnCls = rel === 'outgoing' ? 'muted' : 'primary';
              return `
                <div class="suggest-card">
                  <button type="button" class="avatar x-avatar-btn" data-open-user="${esc(u.id)}" style="background:${esc(u.avatar_bg || '#007AFF')};width:42px;height:42px;font-size:16px">${esc((u.nickname || '同').slice(0, 1))}</button>
                  <div class="suggest-name" data-open-user="${esc(u.id)}">${esc(u.nickname || '校园同学')}</div>
                  <div class="suggest-sub">${esc(u.college || '子华×三彩')}</div>
                  <button type="button" class="friend-mini-btn ${btnCls} lg-tactile" style="width:100%;margin-top:3px" data-friend-action="${rel === 'incoming' ? 'accept' : 'add'}" data-uid="${esc(u.id)}" ${rel === 'outgoing' ? 'disabled' : ''}>${btnLabel}</button>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  // ─── 渲染：X 风格双流时间线 Feed ───────────────────────────
  function renderFeed() {
    syncHeaderAvatar();
    const reportedSet = new Set(appState.reportedIds || []);
    let list = appState.posts.filter((p) => !reportedSet.has(p.id) && !isUserBlocked(p.authorId));
    const feedEl = $('#feedList');
    const me = getActiveUser();

    if (ui.feedScope === 'friends') {
      if (!me && !IN_SHOWCASE) {
        $('#feedCount').textContent = '登录后解锁好友动态流';
        feedEl.innerHTML = `
          <div class="empty-box">
            <div style="font-size:28px;margin-bottom:8px">👥</div>
            <div style="font-weight:700;color:var(--hig-text-1);margin-bottom:6px">登录纸飞机，查看好友专属动态</div>
            <div style="margin-bottom:14px">添加子华、三彩同学为好友后，这里会第一时间展示 TA 们的动态与好友圈私密分享。</div>
            <button type="button" class="cta-chip blue lg-tactile" id="openLoginBtn" style="min-height:38px;padding:0 20px">立即登录</button>
          </div>`;
        return;
      }
      const friendIds = getAcceptedFriendIds();
      list = list.filter((p) => (me && p.authorId === me.id) || (friendIds.has(p.authorId) && !p.isAnonymous));
    }

    if (ui.feedCategory !== 'all') {
      list = list.filter((p) => p.type === ui.feedCategory);
    }
    if (ui.feedSchool !== 'all') {
      const kw = ui.feedSchool === 'zihua' ? '子华' : '三彩';
      list = list.filter((p) => {
        // 官方内容无视单校分区限制，在子华中学与三彩实验两个频道均全量展示
        if (isOfficialPost(p)) return true;
        const hay = `${p.college || ''} ${p.content || ''} ${(p.tags || []).join(' ')}`;
        return hay.includes(kw);
      });
    }
    if (ui.feedSort === 'anon') {
      list = list.filter((p) => p.isAnonymous);
    }
    if (ui.feedSort === 'hot') {
      list.sort((a, b) => {
        const pa = a.meta && a.meta.pinned ? 1 : 0;
        const pb = b.meta && b.meta.pinned ? 1 : 0;
        if (pa !== pb) return pb - pa;
        return b.likes + b.comments.length * 4 - (a.likes + a.comments.length * 4);
      });
    } else {
      list.sort((a, b) => {
        const pa = a.meta && a.meta.pinned ? 1 : 0;
        const pb = b.meta && b.meta.pinned ? 1 : 0;
        if (pa !== pb) return pb - pa;
        return b.createdAt - a.createdAt;
      });
    }

    const scopePrefix = ui.feedScope === 'friends' ? '好友圈 · ' : '';
    const schoolPrefix = ui.feedSchool === 'zihua' ? '子华中学 · ' : ui.feedSchool === 'sancai' ? '三彩实验 · ' : '';
    $('#feedCount').textContent = `${scopePrefix}${schoolPrefix}共 ${list.length} 条动态`;

    const suggestHtml = ui.feedScope === 'friends' ? renderSuggestedFriendsStrip() : '';
    if (!list.length) {
      if (ui.cloudSyncingFirst && !IN_SHOWCASE) {
        $('#feedCount').textContent = '正在同步最新校园动态…';
        feedEl.innerHTML = Array.from({ length: 3 })
          .map(
            () => `
          <div class="skeleton-card" aria-hidden="true">
            <div class="skel-avatar skel-shimmer"></div>
            <div class="skel-col">
              <div class="skel-line skel-shimmer" style="width:42%"></div>
              <div class="skel-line skel-shimmer" style="width:94%"></div>
              <div class="skel-line skel-shimmer" style="width:76%"></div>
              <div class="skel-line skel-shimmer" style="width:55%;height:10px;margin-top:4px"></div>
            </div>
          </div>`
          )
          .join('');
        return;
      }
      feedEl.innerHTML = `
        ${suggestHtml}
        <div class="empty-box">
          <div class="school-empty-logos">
            <img class="school-collab-emblem" src="icons/school-zihua.png" alt="子华" style="width:34px;height:34px" />
            <span class="school-collab-x">×</span>
            <img class="school-collab-emblem" src="icons/school-sancai.png" alt="三彩" style="width:34px;height:34px" />
          </div>
          <div style="font-weight:700;color:var(--hig-text-1);margin-bottom:4px">${ui.feedScope === 'friends' ? '好友动态还空着' : '纸飞机 · 子华 × 三彩联校墙'}</div>
          <div>${ui.feedScope === 'friends' ? '快去「消息与好友 → 好友」加几个同校好友，或自己发一条「仅好友可见」吧！' : `${schoolPrefix ? '该校频道' : '该频道'}暂时还没有纸飞机落脚，点右下角「+」发出第一条吧！`}</div>
        </div>`;
      return;
    }
    const animateEnter = ui.feedAnimateNext;
    ui.feedAnimateNext = false;
    feedEl.innerHTML = `${suggestHtml}${list
      .map((p, idx) => {
        const html = renderPostCard(p);
        if (!animateEnter || idx >= 8) return html;
        return html.replace('<article class="post-card', `<article style="--stagger:${idx}" class="post-card card-enter`);
      })
      .join('')}`;
  }

  // ─── 渲染：集市与校园服务（Hub） ───────────────────────────
  function renderHub() {
    const reportedSet = new Set(appState.reportedIds || []);
    const visible = appState.posts.filter((p) => !reportedSet.has(p.id));
    const marketCount = visible.filter((p) => p.type === 'market' && !(p.meta && p.meta.sold)).length;
    const lostCount = visible.filter((p) => p.type === 'lost' && !(p.meta && p.meta.resolved)).length;
    const carCount = visible.filter((p) => p.type === 'carpool' && (p.meta.takenSeats || 0) < (p.meta.totalSeats || 4)).length;

    const kicker = $('#hubSummaryKicker');
    if (kicker) {
      kicker.textContent = `在售 ${marketCount} 件 · 待认领 ${lostCount} 件 · 可拼行程 ${carCount} 趟`;
    }
    const quickBtn = $('#hubQuickPostBtn');
    if (quickBtn) {
      quickBtn.textContent = ui.hubTab === 'market' ? '+ 出闲置' : ui.hubTab === 'lost' ? '+ 发失物' : '+ 约拼车';
    }

    const filterEl = $('#hubFilterChips');
    const contentEl = $('#hubContent');
    const chipSets = {
      market: ['全部', '数码', '教材', '代步', '日用'],
      lost: ['全部', '寻物启事', '拾到招领', '食堂', '教学楼'],
      carpool: ['全部', '拼车出行', '运动搭子', '仅看有座'],
    };
    const chips = chipSets[ui.hubTab] || ['全部'];
    if (!chips.includes(ui.hubFilter)) ui.hubFilter = '全部';

    filterEl.innerHTML = chips
      .map(
        (c) => `
      <button type="button" class="filter-chip lg-tactile ${ui.hubFilter === c ? 'active' : ''}" data-hub-filter="${esc(c)}">${esc(c)}</button>
    `
      )
      .join('');

    if (ui.hubTab === 'market') {
      let items = visible.filter((p) => p.type === 'market');
      if (ui.hubFilter !== '全部') {
        items = items.filter((p) => (p.meta && p.meta.category) === ui.hubFilter);
      }
      if (!items.length) {
        contentEl.innerHTML = `<div style="padding: 0 14px"><div class="empty-box">暂无该分类闲置物品，点击右上角「+ 出闲置」发布吧。</div></div>`;
        return;
      }
      contentEl.innerHTML = `
        <div class="market-grid">
          ${items
            .map((p) => {
              const m = p.meta || {};
              const img = (p.media && p.media[0]) || D.MEDIA_MAP.ipad;
              return `
                <article class="market-tile lg-tactile ${m.sold ? 'sold' : ''}" data-action="detail" data-id="${p.id}">
                  <img class="market-tile-img" src="${esc(img)}" alt="闲置实拍" />
                  <div class="market-tile-body">
                    <div class="market-tile-title">${esc(p.content)}</div>
                    <div class="market-tile-price tabular-nums">${m.sold ? '已售出' : `¥${Number(m.price || 0).toLocaleString()}`}</div>
                    <div class="market-tile-meta">
                      <span>${esc(m.condition || '9成新')}</span>
                      <span>${esc(p.author)}</span>
                    </div>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      `;
      return;
    }

    if (ui.hubTab === 'lost') {
      let items = visible.filter((p) => p.type === 'lost');
      if (ui.hubFilter === '寻物启事') items = items.filter((p) => p.meta.lostKind === 'lost');
      else if (ui.hubFilter === '拾到招领') items = items.filter((p) => p.meta.lostKind === 'found');
      else if (ui.hubFilter !== '全部') items = items.filter((p) => p.meta.area === ui.hubFilter);

      contentEl.innerHTML = items.length
        ? `<div class="feed-list">${items.map((p) => renderPostCard(p)).join('')}</div>`
        : `<div style="padding: 0 14px"><div class="empty-box">当前筛选下暂无失物招领信息。</div></div>`;
      return;
    }

    if (ui.hubTab === 'carpool') {
      let items = visible.filter((p) => p.type === 'carpool');
      if (ui.hubFilter === '仅看有座') {
        items = items.filter((p) => (p.meta.takenSeats || 0) < (p.meta.totalSeats || 4));
      } else if (ui.hubFilter !== '全部') {
        items = items.filter((p) => p.meta.carpoolKind === ui.hubFilter);
      }
      contentEl.innerHTML = items.length
        ? `<div class="feed-list">${items.map((p) => renderPostCard(p)).join('')}</div>`
        : `<div style="padding: 0 14px"><div class="empty-box">暂无匹配的拼车或搭子行程，点击「+ 约拼车」发起一趟吧！</div></div>`;
    }
  }

  // ─── 渲染：消息与好友中枢（私信 / 好友 / 通知） ────────────
  function renderFriendCardRow(u, mode = 'friend', extra = {}) {
    const online = isUserOnline(u.last_seen_at);
    const isOff = isOfficialProfile(u);
    const schoolBadge = isOff ? '<span class="official-content-pill">官方</span>' : renderSchoolBadge(u.college);
    const rel = getFriendshipWith(u.id).relation;
    let actionsHtml = '';

    if (mode === 'incoming') {
      actionsHtml = `
        <button type="button" class="friend-mini-btn primary lg-tactile" data-friend-action="accept" data-uid="${esc(u.id)}" data-fid="${esc(extra.fid || '')}">同意</button>
        <button type="button" class="friend-mini-btn muted lg-tactile" data-friend-action="reject" data-uid="${esc(u.id)}" data-fid="${esc(extra.fid || '')}">忽略</button>
      `;
    } else if (mode === 'friend') {
      actionsHtml = `
        <button type="button" class="friend-mini-btn soft lg-tactile" data-friend-action="poke" data-uid="${esc(u.id)}" title="戳一戳">👋</button>
        <button type="button" class="friend-mini-btn primary lg-tactile" data-friend-action="chat" data-uid="${esc(u.id)}">私信</button>
      `;
    } else {
      if (rel === 'friend') {
        actionsHtml = `<button type="button" class="friend-mini-btn soft lg-tactile" data-friend-action="chat" data-uid="${esc(u.id)}">私信</button>`;
      } else if (rel === 'outgoing') {
        actionsHtml = `<button type="button" class="friend-mini-btn muted" disabled>已申请</button>`;
      } else if (rel === 'incoming') {
        actionsHtml = `<button type="button" class="friend-mini-btn primary lg-tactile" data-friend-action="accept" data-uid="${esc(u.id)}">同意</button>`;
      } else {
        actionsHtml = `<button type="button" class="friend-mini-btn primary lg-tactile" data-friend-action="add" data-uid="${esc(u.id)}">+ 加好友</button>`;
      }
    }

    return `
      <article class="friend-row">
        <div class="x-avatar-col">
          <button type="button" class="avatar x-avatar-btn" data-open-user="${esc(u.id)}" style="background:${esc(u.avatar_bg || '#007AFF')};width:42px;height:42px;font-size:16px">${renderAvatarInner(u.avatar_url, (u.nickname || '同').slice(0, 1))}</button>
          ${online ? '<span class="x-online-dot" title="在线"></span>' : ''}
        </div>
        <div class="friend-row-info" data-open-user="${esc(u.id)}">
          <div class="friend-row-name">
            <span>${esc(u.nickname || '校园同学')}${renderTitleBadge(u.equipped_title, 'sm', u)}</span>
            ${schoolBadge}
          </div>
          <div class="friend-row-sub">${esc(extra.remark ? `验证：${extra.remark}` : u.bio || u.college || '子华×三彩同学')}${online ? ' · 🟢 在线' : ''}</div>
        </div>
        <div class="friend-row-actions">${actionsHtml}</div>
      </article>
    `;
  }

  function renderMessages() {
    const listEl = $('#msgList');
    const me = getActiveUser();

    if (ui.msgTab === 'friends') {
      if (!me && !IN_SHOWCASE) {
        listEl.innerHTML = `
          <div class="empty-box">
            <div style="font-size:28px;margin-bottom:8px">👥</div>
            <div style="font-weight:700;color:var(--hig-text-1);margin-bottom:6px">登录后开启好友系统</div>
            <div style="margin-bottom:14px">支持查找子华中学 / 三彩实验同学、互加好友、实时 1V1 私信、戳一戳与约打《断链》！</div>
            <button type="button" class="cta-chip blue lg-tactile" id="openLoginBtn" style="min-height:38px;padding:0 20px">立即登录</button>
          </div>`;
        return;
      }

      const incoming = getIncomingFriendRequests();
      const friendIds = getAcceptedFriendIds();
      const myFriends = Array.from(friendIds).map((id) => resolveUserProfile(id));
      const q = (ui.friendQuery || '').trim();
      const searchList = q
        ? (social.searchResults || social.profiles).filter((u) => {
            if (me && u.id === me.id) return false;
            const hay = `${u.nickname || ''} ${u.college || ''} ${u.bio || ''}`.toLowerCase();
            return hay.includes(q.toLowerCase());
          })
        : [];
      const discoverList = social.profiles
        .filter((u) => (!me || u.id !== me.id) && !friendIds.has(u.id) && !isUserBlocked(u.id))
        .slice(0, 12);

      // 若好友搜索框已存在且用户正在打字，仅局部刷新结果区，避免破坏中文拼音输入法
      const existingInput = $('#friendSearchInput');
      const existingBody = $('#friendsResultsBody');
      const renderFriendsInnerHtml = () => `
        ${
          q
            ? `<div class="friends-section-title"><span>搜索结果 (${searchList.length})</span></div>
               ${
                 searchList.length
                   ? searchList.map((u) => renderFriendCardRow(u, 'discover')).join('')
                   : `<div class="empty-box" style="padding:20px 14px">未找到匹配「${esc(q)}」的同学，换个关键词试试吧。</div>`
               }`
            : ''
        }

        ${
          incoming.length
            ? `<div class="friends-section-title"><span>🔔 新的好友申请 (${incoming.length})</span></div>
               ${incoming.map((req) => renderFriendCardRow(resolveUserProfile(req.requester_id), 'incoming', { fid: req.id, remark: req.remark })).join('')}`
            : ''
        }

        <div class="friends-section-title">
          <span>我的好友 (${myFriends.length})</span>
          <span style="font-weight:500">点击头像看主页</span>
        </div>
        ${
          myFriends.length
            ? myFriends.map((u) => renderFriendCardRow(u, 'friend')).join('')
            : `<div class="empty-box" style="padding:20px 14px">还没有添加好友，在下方找找子华或三彩的小伙伴吧！</div>`
        }

        ${
          discoverList.length
            ? `<div class="friends-section-title"><span>✨ 可能认识的同学（子华 × 三彩）</span></div>
               ${discoverList.map((u) => renderFriendCardRow(u, 'discover')).join('')}`
            : ''
        }
      `;

      if (existingInput && existingBody) {
        existingBody.innerHTML = renderFriendsInnerHtml();
        return;
      }

      listEl.innerHTML = `
        <div class="friends-search-bar">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" id="friendSearchInput" value="${esc(ui.friendQuery)}" placeholder="搜索同学昵称、子华、三彩或年级..." autocomplete="off" />
        </div>
        <div id="friendsResultsBody">${renderFriendsInnerHtml()}</div>
      `;
      return;
    }

    if (ui.msgTab === 'chats') {
      const aiSt = ui.ai.status;
      const aiSubHint =
        aiSt && aiSt.is_sub
          ? aiSt.is_official
            ? `官方大模型特权 · 今日剩 ${formatTok(aiSt.remaining_tokens)}`
            : aiSt.expires_at
              ? `已订阅至 ${new Date(aiSt.expires_at).toLocaleDateString('zh-CN')} · 今日剩 ${formatTok(aiSt.remaining_tokens)} / ${formatTok(aiSt.limit_tokens)}`
              : `已订阅 · 今日剩 ${formatTok(aiSt.remaining_tokens)} / ${formatTok(aiSt.limit_tokens)}`
          : aiSt
            ? `免费版每周 10万 tok · 本周剩 ${formatTok(aiSt.remaining_tokens)}`
            : `大语言模型（非普通聊天机器人）· 每周免费 10万 tok`;
      const fishCardHtml = `
        <article class="fish-entry-card lg-tactile" id="openAiFishMsgCard">
          <img class="fish-entry-avatar" src="icons/blue-fat-fish.png?v=2.7.1" alt="蓝色大肥鱼" />
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <strong style="font-size:15px;color:var(--hig-text-1)">蓝色大肥鱼</strong>
              <span class="ai-llm-tag">大模型</span>
              <span style="font-size:11px;color:#0284c7;font-weight:700">纯文字聊天</span>
            </div>
            <div style="font-size:12px;color:var(--hig-text-3);margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(aiSubHint)}</div>
          </div>
          <span style="font-size:13px;font-weight:700;color:var(--hig-blue);flex-shrink:0">开聊 ›</span>
        </article>`;

      const visibleChats = appState.chats.filter((c) => !c.peerId || !isUserBlocked(c.peerId));
      if (!visibleChats.length) {
        listEl.innerHTML = `${fishCardHtml}<div class="empty-box">暂无其他同学私信会话，去「好友」加同学或在闲置/失物/拼车中发起私聊后会实时显示在这里。</div>`;
        return;
      }
      listEl.innerHTML = `${fishCardHtml}${visibleChats
        .map((c) => {
          const last = c.messages[c.messages.length - 1] || { text: '点击开始对话', time: '' };
          const peerProf = c.peerId ? social.profileMap[c.peerId] : null;
          const online = peerProf && isUserOnline(peerProf.last_seen_at);
          return `
            <article class="chat-row lg-tactile" data-open-chat="${c.id}">
              <div class="x-avatar-col">
                <div class="avatar" style="background: ${esc((peerProf && peerProf.avatar_bg) || c.avatarBg)}">${renderAvatarInner(peerProf && peerProf.avatar_url, c.avatarText)}</div>
                ${online ? '<span class="x-online-dot" title="在线"></span>' : ''}
              </div>
              <div class="chat-row-body">
                <div class="chat-row-top">
                  <span class="chat-peer-name">${esc(c.peerName)}${renderTitleBadge(peerProf && peerProf.equipped_title, 'sm', peerProf)} ${renderSchoolBadge(c.peerCollege)}</span>
                  <span class="chat-time tabular-nums">${esc(last.time)}</span>
                </div>
                <div class="chat-context">${esc(c.contextBadge || '好友私聊')}</div>
                <div class="chat-preview">${esc(last.text)}</div>
              </div>
              ${c.unread > 0 ? `<span class="unread-badge tabular-nums">${c.unread}</span>` : ''}
            </article>
          `;
        })
        .join('')}`;
    } else {
      const allNotifs = buildAllNotifications();
      const filtered =
        ui.notifFilter === 'all' ? allNotifs : allNotifs.filter((n) => n.category === ui.notifFilter);
      const unreadCnt = allNotifs.filter((n) => n.unread).length;

      const filterBar = `
        <div class="x-notif-bar">
          <div class="x-notif-filters" id="notifFilterPills">
            <button type="button" class="x-notif-chip ${ui.notifFilter === 'all' ? 'active' : ''}" data-nfilter="all">全部 (${allNotifs.length})</button>
            <button type="button" class="x-notif-chip ${ui.notifFilter === 'engage' ? 'active' : ''}" data-nfilter="engage">互动</button>
            <button type="button" class="x-notif-chip ${ui.notifFilter === 'friend' ? 'active' : ''}" data-nfilter="friend">好友</button>
            <button type="button" class="x-notif-chip ${ui.notifFilter === 'system' ? 'active' : ''}" data-nfilter="system">公告</button>
          </div>
          ${unreadCnt > 0 ? `<button type="button" class="x-text-btn" id="notifMarkReadInline" style="font-size:12.5px;font-weight:700;color:var(--hig-blue)">全部已读</button>` : ''}
        </div>
      `;

      if (!filtered.length) {
        listEl.innerHTML = `${filterBar}<div class="empty-box" style="padding:28px 16px">当前分类下暂无通知，去校园墙互动或加几位同学为好友吧～</div>`;
        return;
      }

      listEl.innerHTML = `${filterBar}${filtered
        .map(
          (n, idx) => `
        <article class="x-notif-card ${n.unread ? 'unread' : ''}" style="--stagger:${Math.min(idx, 8)}" data-open-notif="${esc(n.id)}">
          <div class="x-notif-icon-col">
            <div class="x-notif-type-badge" style="background:${n.badgeBg}">${n.badgeIcon}</div>
          </div>
          <div class="x-notif-main">
            <div class="x-notif-actor-row">
              <div class="x-notif-actor-left">
                <div class="x-notif-mini-avatar" style="background:${esc(n.actorBg)}" ${n.actorId ? `data-open-user="${esc(n.actorId)}"` : ''}>
                  ${esc((n.actorName || '通').slice(0, 1))}
                </div>
                <span class="chat-time tabular-nums">${esc(n.time)}</span>
              </div>
              ${n.unread ? `<span class="x-notif-unread-dot" aria-label="未读"></span>` : ''}
            </div>
            <div class="x-notif-title">${n.titleHtml}</div>
            ${n.quote ? `<div class="x-notif-quote">${esc(n.quote)}</div>` : ''}
            ${
              n.kind === 'friend_req' && n.friendshipId
                ? `<div style="display:flex;gap:8px;margin-top:9px;" onclick="event.stopPropagation()">
                     <button type="button" class="friend-mini-btn primary lg-tactile" data-friend-action="accept" data-uid="${esc(n.actorId)}" data-fid="${esc(n.friendshipId)}">✓ 同意好友</button>
                     <button type="button" class="friend-mini-btn muted lg-tactile" data-friend-action="reject" data-uid="${esc(n.actorId)}" data-fid="${esc(n.friendshipId)}">忽略</button>
                   </div>`
                : `<div class="x-notif-foot">
                     <span class="x-notif-cta-hint">${esc(n.ctaHint || '点开查看详情 ›')}</span>
                   </div>`
            }
          </div>
        </article>`
        )
        .join('')}`;
    }
  }

  // ─── 渲染：我的 & 真实个人账号管理 ─────────────────────────
  function renderProfile() {
    const me = getActiveUser();
    const reportedSet = new Set(appState.reportedIds || []);
    const myPosts = me ? appState.posts.filter((p) => p.authorId === me.id) : [];
    const savedPosts = appState.posts.filter((p) => p.bookmarked && !reportedSet.has(p.id));
    const likedPosts = appState.posts.filter((p) => p.liked && !reportedSet.has(p.id));
    const reportedPosts = appState.posts.filter((p) => reportedSet.has(p.id));
    const totalLikesReceived = myPosts.reduce((s, p) => s + p.likes, 0);

    const currentList =
      ui.profileTab === 'mine'
        ? myPosts
        : ui.profileTab === 'saved'
        ? savedPosts
        : ui.profileTab === 'liked'
        ? likedPosts
        : reportedPosts;

    const showInstallGroup = !IS_CAPACITOR && !IN_SHOWCASE;

    const accountCardHtml = me
      ? `
      <div class="profile-card">
        <div class="profile-top">
          <div class="avatar profile-avatar" style="background: ${esc(me.avatarBg)};cursor:pointer" id="profileAvatarEditBtn" title="点击更换头像">${renderAvatarInner(me.avatarUrl, me.avatarText)}</div>
          <div style="flex:1;min-width:0;">
            <div class="profile-name-row">
              <span class="profile-name">${esc(me.name)}${renderTitleBadge(me.equippedTitle, 'lg', me)}</span>
              ${me.isOfficial ? '<span class="official-content-pill">官方特权</span>' : renderSchoolBadge(me.college)}
              <span class="verified-chip">✓ 已登录</span>
            </div>
            <div class="profile-college">${esc(me.isOfficial ? '纸飞机官方 · 免校区分区，全站发布即官方内容' : me.college)}</div>
            ${me.bio ? `<div class="profile-college" style="color:var(--hig-text-2);margin-top:4px">${esc(me.bio)}</div>` : ''}
            <div class="profile-college" style="font-size:11.5px;color:var(--hig-text-4)">${esc(me.email)}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
              <button type="button" class="alias-refresh-btn lg-tactile" style="margin-top:0" id="refreshAliasBtn">
                <span>匿名花名：${esc(me.anonAlias)}</span>
                <span>↻</span>
              </button>
              <button type="button" class="alias-refresh-btn lg-tactile" style="margin-top:0;background:var(--hig-blue-soft);color:var(--hig-blue)" id="openEditProfileBtn">头像与资料</button>
            </div>
          </div>
        </div>
        <div class="profile-stats tabular-nums" style="grid-template-columns:repeat(4,1fr)">
          <div id="jumpFriendsHubBtn" style="cursor:pointer">
            <div class="stat-num">${getAcceptedFriendIds().size}</div>
            <div class="stat-lbl">我的好友</div>
          </div>
          <div>
            <div class="stat-num">${myPosts.length}</div>
            <div class="stat-lbl">我的发布</div>
          </div>
          <div>
            <div class="stat-num">${savedPosts.length}</div>
            <div class="stat-lbl">我的收藏</div>
          </div>
          <div>
            <div class="stat-num">${totalLikesReceived}</div>
            <div class="stat-lbl">累计获赞</div>
          </div>
        </div>
      </div>`
      : `
      <div class="guest-card">
        <div class="avatar profile-avatar" style="background:var(--hig-blue);margin:0 auto 12px;">校</div>
        <h2>登录你的校园账号</h2>
        <p>游客可直接浏览全校动态；登录后可同步发布表白、闲置、失物、拼车、上传实拍图与发表评论。</p>
        <div style="display:flex;gap:10px;justify-content:center;">
          <button type="button" class="cta-chip blue lg-tactile" id="openLoginBtn" style="min-height:40px;padding:0 22px;font-size:14px">登录</button>
          <button type="button" class="cta-chip muted lg-tactile" id="openRegisterBtn" style="min-height:40px;padding:0 20px;font-size:14px">注册新账号</button>
        </div>
      </div>`;

    $('#profileWrap').innerHTML = `
      <div class="school-collab-card">
        <div class="school-collab-logos">
          <img class="school-collab-emblem" src="icons/school-zihua.png" alt="巩义市子华初级中学" />
          <span class="school-collab-x">×</span>
          <img class="school-collab-emblem" src="icons/school-sancai.png" alt="巩义市三彩实验学校" />
        </div>
        <div class="school-collab-meta">
          <div class="school-collab-title">纸飞机 · 子华 × 三彩</div>
          <div class="school-collab-sub">主打服务巩义市子华初级中学与巩义市三彩实验学校，也欢迎周边同学交流</div>
        </div>
      </div>

      ${accountCardHtml}

      <div class="settings-group-title">快捷偏好</div>
      <div class="settings-group">
        <div class="setting-row">
          <div>
            <div class="setting-label">深空暗黑外观</div>
            <div class="setting-sub">纸感白 / 深空黑双物理材质</div>
          </div>
          <button type="button" class="ios-switch ${appState.preferences.theme === 'dark' ? 'on' : ''}" id="prefThemeSwitch" aria-label="切换深色模式"></button>
        </div>
        ${
          me
            ? `
          <div class="setting-row" style="cursor: pointer" id="signOutRow">
            <div>
              <div class="setting-label" style="color: var(--hig-red)">退出当前账号</div>
              <div class="setting-sub">退出后仍可以游客身份浏览校园墙</div>
            </div>
            <span style="font-size: 13px; color: var(--hig-text-3)">退出 ›</span>
          </div>`
            : ''
        }
      </div>

      ${
        showInstallGroup
          ? `
        <div class="settings-group-title">官网与多端安装</div>
        <div class="settings-group">
          <div class="setting-row" style="cursor: pointer" id="iosPwaGuideRow">
            <div>
              <div class="setting-label">iPhone 添加到主屏幕（推荐）</div>
              <div class="setting-sub">Safari 底部「分享」→「添加到主屏幕」，免签名永久全屏</div>
            </div>
            <span style="font-size: 13px; color: var(--hig-blue); font-weight: 600">指引 ›</span>
          </div>
          <a class="setting-row" style="text-decoration:none" href="./index.html">
            <div>
              <div class="setting-label">返回官网下载中心（APK / 演示）</div>
              <div class="setting-sub">查看安卓安装包下载与交互演示</div>
            </div>
            <span style="font-size: 13px; color: var(--hig-blue); font-weight: 600">前往 ›</span>
          </a>
        </div>
      `
          : ''
      }

      <div class="settings-group-title">联系开发者与反馈</div>
      <div class="settings-group">
        <div class="setting-row" style="cursor: pointer" id="copyDevContactRow">
          <div>
            <div class="setting-label tabular-nums">开发者电话：18530993088 <span style="font-size:11px;font-weight:600;padding:2px 7px;border-radius:999px;background:var(--hig-green-soft);color:var(--hig-green);margin-left:4px;">微信同号</span></div>
            <div class="setting-sub">点击复制号码，可直接搜手机号加微信或拨打</div>
          </div>
          <a href="tel:18530993088" class="cta-chip blue lg-tactile" style="text-decoration:none;min-height:30px;padding:0 12px" data-stop-prop>拨打</a>
        </div>
        <div class="setting-row" style="cursor: pointer" id="copyDevQqRow">
          <div>
            <div class="setting-label tabular-nums">官方 QQ 群：1139631444</div>
            <div class="setting-sub">点击一键复制群号，欢迎加入纸飞机官方交流群</div>
          </div>
          <span style="font-size: 13px; color: var(--hig-blue); font-weight: 600">复制 ›</span>
        </div>
      </div>

      <div class="settings-group-title">我的校园墙足迹</div>
      <div class="lg-tabs hub-segment" id="profileTabs">
        <button type="button" class="lg-tab ${ui.profileTab === 'mine' ? 'active' : ''}" data-ptab="mine">发布 (${myPosts.length})</button>
        <button type="button" class="lg-tab ${ui.profileTab === 'saved' ? 'active' : ''}" data-ptab="saved">收藏 (${savedPosts.length})</button>
        <button type="button" class="lg-tab ${ui.profileTab === 'liked' ? 'active' : ''}" data-ptab="liked">赞过 (${likedPosts.length})</button>
        <button type="button" class="lg-tab ${ui.profileTab === 'reported' ? 'active' : ''}" data-ptab="reported">屏蔽 (${reportedPosts.length})</button>
      </div>

      <div style="display: flex; flex-direction: column; gap: 10px;">
        ${
          currentList.length
            ? currentList
                .map((p) =>
                  renderPostCard(p, {
                    allowDelete: ui.profileTab === 'mine',
                    allowUnreport: ui.profileTab === 'reported',
                  })
                )
                .join('')
            : `<div class="empty-box">${
                ui.profileTab === 'mine'
                  ? me
                    ? '还没有发布过内容，点右下角「+」发一条吧！'
                    : '登录后即可查看和管理你发布的校园动态。'
                  : ui.profileTab === 'reported'
                  ? '暂无已屏蔽或举报的帖子。'
                  : '这里暂时空空如也。'
              }</div>`
        }
      </div>
    `;

    LG.bindTabs($('#profileWrap'));
    requestAnimationFrame(() => LG.syncTabGroup($('#profileTabs')));
  }

  // ─── 一级/二级页面统一导航栈（原生右滑/系统返回键退出二级页） ─
  let pushedL2History = false;
  function openSheet(sheetId) {
    const hadSheet = Boolean(ui.activeSheet);
    closeAllSheets(false);
    const el = $(`#${sheetId}`);
    if (!el) return;
    ui.activeSheet = sheetId;
    sheetBackdrop.classList.add('open');
    el.classList.add('open');
    phoneScreen.classList.add('sheet-open');
    if (el.classList.contains('l2-page')) {
      phoneScreen.classList.add('l2-open');
    } else {
      phoneScreen.classList.remove('l2-open');
    }
    if (!IN_SHOWCASE && !hadSheet && el.classList.contains('l2-page')) {
      try {
        history.pushState({ l2: sheetId }, '', location.href);
        pushedL2History = true;
      } catch {}
    }
    LG.wake();
  }

  function closeAllSheets(clearBackdrop = true, fromPopState = false) {
    const stage = $('#appStage');
    if (stage) {
      stage.style.transform = '';
      stage.style.filter = '';
    }
    phoneScreen.classList.remove('l2-swiping');
    document.querySelectorAll('.ios-sheet.open').forEach((s) => {
      s.classList.remove('open', 'dragging', 'swiping');
      s.style.transform = '';
    });
    if (clearBackdrop) {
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
        try { history.back(); } catch {}
      } else if (fromPopState) {
        pushedL2History = false;
      }
    }
    phoneScreen.scrollTop = 0;
    LG.wake();
  }

  // iOS 原生左边缘右滑返回手势（1:1 跟手位移 + 主舞台视差联动）
  function bindL2EdgeSwipeBack() {
    let activeSheetEl = null;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let dx = 0;
    let tracking = false;
    let lockedHorizontal = false;
    const stage = $('#appStage');

    phoneScreen.addEventListener(
      'touchstart',
      (e) => {
        if (!ui.activeSheet || e.touches.length !== 1) return;
        const sheet = $(`#${ui.activeSheet}`);
        if (!sheet || !sheet.classList.contains('l2-page') || !sheet.classList.contains('open')) return;
        const rect = phoneScreen.getBoundingClientRect();
        const relX = e.touches[0].clientX - rect.left;
        // 仅在屏幕最左侧 38px 边缘触发，绝不干扰正文选择或横向滑动条
        if (relX > 38) return;
        activeSheetEl = sheet;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        startTime = Date.now();
        dx = 0;
        tracking = true;
        lockedHorizontal = false;
      },
      { passive: true }
    );

    phoneScreen.addEventListener(
      'touchmove',
      (e) => {
        if (!tracking || !activeSheetEl) return;
        const curX = e.touches[0].clientX - startX;
        const curY = e.touches[0].clientY - startY;
        if (!lockedHorizontal) {
          if (Math.abs(curY) > Math.abs(curX) && Math.abs(curY) > 10) {
            tracking = false;
            return;
          }
          if (curX > 8) {
            lockedHorizontal = true;
            activeSheetEl.classList.add('swiping');
            phoneScreen.classList.add('l2-swiping');
          } else {
            return;
          }
        }
        const width = phoneScreen.clientWidth || 390;
        dx = Math.max(0, Math.min(width, curX));
        const progress = dx / width;
        activeSheetEl.style.transform = `translate3d(${dx}px, 0, 0)`;
        if (stage) {
          const shift = -22 * (1 - progress);
          const scale = 0.985 + 0.015 * progress;
          const bright = 0.92 + 0.08 * progress;
          stage.style.transform = `translate3d(${shift}%, 0, 0) scale(${scale.toFixed(4)})`;
          stage.style.filter = `brightness(${bright.toFixed(3)})`;
        }
      },
      { passive: true }
    );

    const finishSwipe = () => {
      if (!tracking) return;
      tracking = false;
      if (!lockedHorizontal || !activeSheetEl) {
        activeSheetEl = null;
        return;
      }
      const width = phoneScreen.clientWidth || 390;
      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = dx / elapsed; // px/ms
      activeSheetEl.classList.remove('swiping');
      phoneScreen.classList.remove('l2-swiping');
      if (dx > width * 0.32 || (dx > 48 && velocity > 0.45)) {
        hapticTap(8);
        closeAllSheets();
      } else {
        activeSheetEl.style.transform = '';
        if (stage) {
          stage.style.transform = '';
          stage.style.filter = '';
        }
      }
      activeSheetEl = null;
    };

    phoneScreen.addEventListener('touchend', finishSwipe, { passive: true });
    phoneScreen.addEventListener('touchcancel', finishSwipe, { passive: true });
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
          closeAllSheets();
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
          const ready = pullDist > 48;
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
      if (pullDist > 48) {
        // 悬停在刷新高度展示加载反馈，完成后弹簧回弹
        scrollViewport.style.transform = 'translate3d(0, 44px, 0)';
        ptrLabel.textContent = '正在同步最新动态...';
        (async () => {
          let synced = true;
          if (Cloud && Cloud.getConfig().enabled && !IN_SHOWCASE) {
            if (Cloud.resetRoutes) Cloud.resetRoutes();
            synced = await syncFromCloud(true);
          } else {
            await new Promise((r) => setTimeout(r, 320));
          }
          scrollViewport.style.transform = '';
          refreshCurrentTab();
          ptrIndicator.classList.remove('active');
          if (synced) {
            notifyToast('校园动态已是最新', 'green');
          } else {
            notifyToast('网络波动，请稍后重试刷新', 'orange');
          }
        })();
      } else {
        scrollViewport.style.transform = '';
        ptrIndicator.classList.remove('active');
      }
      pullDist = 0;
    };

    scrollViewport.addEventListener('touchend', endPull, { passive: true });
    scrollViewport.addEventListener('touchcancel', endPull, { passive: true });
  }

  // ─── SHEET 1：多功能动态表单发帖中心 ───────────────────────
  function openComposeSheet(presetType) {
    if (!requireAuth('发布校园动态')) return;
    const me = getActiveUser();
    const savedDraft = !presetType && !IN_SHOWCASE ? loadComposeDraft() : null;
    ui.compose.type = presetType || (savedDraft && savedDraft.type) || 'confess';
    ui.compose.visibility = (savedDraft && savedDraft.visibility) || 'public';
    ui.compose.isAnonymous = ui.compose.visibility === 'friends' ? false : ui.compose.type === 'secret' ? true : Boolean(me && me.defaultAnon);
    ui.compose.mediaId = '';
    ui.compose.uploadedPhoto = null;
    ui.compose.draftText = (savedDraft && savedDraft.text) || '';
    ui.compose.draftTags = (savedDraft && savedDraft.tags) || '';
    renderComposeForm();
    openSheet('composeSheet');
  }

  function renderComposeForm() {
    const t = ui.compose.type;
    const types = [
      { id: 'confess', icon: '💘', label: '表白' },
      { id: 'secret', icon: '🌑', label: '树洞' },
      { id: 'lost', icon: '🔍', label: '失物' },
      { id: 'market', icon: '🛍️', label: '闲置' },
      { id: 'carpool', icon: '🚗', label: '拼车' },
      { id: 'poll', icon: '📊', label: '投票' },
      { id: 'study', icon: '📚', label: '互助' },
    ];

    let extraFields = '';
    if (t === 'confess') {
      extraFields = `
        <div class="field-card field-grid">
          <div>
            <label class="field-label">表白对象 / 特征</label>
            <input class="field-input" id="f_target" placeholder="教学楼穿白卫衣同学" />
          </div>
          <div>
            <label class="field-label">心动氛围</label>
            <input class="field-input" id="f_mood" value="心跳加速" />
          </div>
        </div>
      `;
    } else if (t === 'secret') {
      extraFields = `
        <div class="field-card">
          <label class="field-label">此刻心情标签</label>
          <input class="field-input" id="f_mood" value="深夜倾诉" placeholder="需要抱抱 / 期末解压" />
        </div>
      `;
    } else if (t === 'lost') {
      extraFields = `
        <div class="field-card">
          <div class="field-grid" style="margin-bottom: 10px;">
            <div>
              <label class="field-label">信息类型</label>
              <select class="field-input" id="f_lostKind">
                <option value="lost">寻物启事</option>
                <option value="found">拾到招领</option>
              </select>
            </div>
            <div>
              <label class="field-label">区域分类</label>
              <select class="field-input" id="f_area">
                <option value="教学楼">教学楼</option>
                <option value="操场">操场</option>
                <option value="食堂">食堂</option>
                <option value="校门口">校门口</option>
              </select>
            </div>
          </div>
          <div class="field-grid">
            <div>
              <label class="field-label">物品名称</label>
              <input class="field-input" id="f_itemName" placeholder="校园卡 / 水杯 / 耳机" />
            </div>
            <div>
              <label class="field-label">具体地点</label>
              <input class="field-input" id="f_location" placeholder="一楼走廊 / 操场看台" />
            </div>
          </div>
        </div>
      `;
    } else if (t === 'market') {
      extraFields = `
        <div class="field-card">
          <div class="field-grid" style="margin-bottom: 10px;">
            <div>
              <label class="field-label">出售价格 (¥)</label>
              <input class="field-input" id="f_price" type="number" min="0" placeholder="例如 99" />
            </div>
            <div>
              <label class="field-label">原价 (可选)</label>
              <input class="field-input" id="f_origPrice" type="number" min="0" placeholder="例如 249" />
            </div>
          </div>
          <div class="field-grid">
            <div>
              <label class="field-label">分类与成色</label>
              <select class="field-input" id="f_mcat">
                <option value="数码">数码 · 95新</option>
                <option value="教材">教材 · 9成新</option>
                <option value="代步">代步 · 良好</option>
                <option value="日用">日用 · 全新</option>
              </select>
            </div>
            <div>
              <label class="field-label">自提地点</label>
              <input class="field-input" id="f_campus" value="校门口 / 课间面交" />
            </div>
          </div>
        </div>
      `;
    } else if (t === 'carpool') {
      extraFields = `
        <div class="field-card">
          <div class="field-grid" style="margin-bottom: 10px;">
            <div>
              <label class="field-label">出发地 / 地点</label>
              <input class="field-input" id="f_from" placeholder="子华 / 三彩校门口" />
            </div>
            <div>
              <label class="field-label">目的地 / 场地</label>
              <input class="field-input" id="f_to" placeholder="市区 / 体育馆" />
            </div>
          </div>
          <div class="field-grid">
            <div>
              <label class="field-label">出发时间</label>
              <input class="field-input" id="f_time" placeholder="周五放学 17:30" />
            </div>
            <div>
              <label class="field-label">费用说明</label>
              <input class="field-input" id="f_cost" value="AA 拼车" />
            </div>
          </div>
        </div>
      `;
    } else if (t === 'poll') {
      extraFields = `
        <div class="field-card" style="display:flex; flex-direction:column; gap:8px;">
          <label class="field-label" style="margin-bottom:0">投票选项（至少填写 2 项）</label>
          <input class="field-input" id="f_opt1" placeholder="选项 1（如：周末约篮球友谊赛）" />
          <input class="field-input" id="f_opt2" placeholder="选项 2（如：约羽毛球双打）" />
          <input class="field-input" id="f_opt3" placeholder="选项 3（可选）" />
        </div>
      `;
    }

    const placeholders = {
      confess: '折一只纸飞机，写下想对 TA 说的话，或者捞人的时间地点特征...',
      secret: '放心说吧，这里会用随机校园花名保护你的隐私...',
      lost: '详细描述物品特征、遗失或拾获时间以及联系方式...',
      market: '描述物品型号、成色与放学校门口验货方式...',
      carpool: '说明放学/周末行程安排或运动搭子要求...',
      poll: '发起一个子华 × 三彩同学都关心的投票话题吧...',
      study: '分享错题笔记、学习资料或求助校园问题...',
    };

    $('#composeSheetBody').innerHTML = `
      <div class="compose-type-grid">
        ${types
          .map(
            (item) => `
          <button type="button" class="compose-type-btn lg-tactile ${t === item.id ? 'active' : ''}" data-compose-type="${item.id}">
            <span style="font-size: 18px">${item.icon}</span>
            <span>${item.label}</span>
          </button>
        `
          )
          .join('')}
      </div>

      ${
        ui.compose.draftText
          ? `<div class="draft-banner">
               <span>📝 已自动保存草稿，随时可继续编辑</span>
               <button type="button" id="clearDraftBtn" style="border:none;background:transparent;color:var(--hig-blue);font-weight:700;cursor:pointer">清空</button>
             </div>`
          : ''
      }

      ${
        getActiveUser() && getActiveUser().isOfficial
          ? `<div class="official-compose-banner">
               <span class="title-badge-icon lg" style="margin:0">${ENTITLEMENT_CATALOG.official.svg}</span>
               <div style="min-width:0">
                 <div style="font-size:13px;font-weight:800;color:var(--hig-text-1)">官方直发特权已激活 · 免校区分区</div>
                 <div style="font-size:11.8px;color:var(--hig-text-3);margin-top:2px">你发布的内容将自动标为「官方内容」，无单校校徽限制并在子华 × 三彩双校全域展示。</div>
               </div>
             </div>`
          : ''
      }

      <div class="field-card">
        <textarea class="field-textarea" id="composeText" placeholder="${placeholders[t] || '分享此刻的校园新鲜事...'}">${esc(ui.compose.draftText || '')}</textarea>
      </div>

      ${extraFields}

      <div class="field-card">
        <label class="field-label">话题标签（空格分隔）</label>
        <input class="field-input" id="composeTags" value="${esc(ui.compose.draftTags || '')}" placeholder="校园日常 期末冲刺" />
      </div>

      <div class="field-card">
        <label class="field-label">附加图片（支持手机相册真图压缩上传或校园内置配图）</label>
        <div class="upload-photo-row">
          <label class="upload-photo-btn lg-tactile" for="composeFileInput">
            <span>📷 从相册选图 / 拍照</span>
            <input type="file" id="composeFileInput" accept="image/*" hidden />
          </label>
          <span style="font-size:11.5px;color:var(--hig-text-3)">自动压缩 ≤ 1200px</span>
        </div>
        ${
          ui.compose.uploadedPhoto
            ? `<div class="uploaded-preview">
                 <img src="${ui.compose.uploadedPhoto.dataUrl}" alt="已选实拍图" />
                 <div class="uploaded-preview-bar">
                   <span class="tabular-nums">实拍原图已压缩 · ${ui.compose.uploadedPhoto.sizeKB} KB</span>
                   <button type="button" id="removeUploadedPhotoBtn" style="border:none;background:transparent;color:#ff453a;font-weight:700;cursor:pointer">移除 ✕</button>
                 </div>
               </div>`
            : ''
        }
        <div class="media-picker">
          <div class="media-thumb ${!ui.compose.uploadedPhoto && ui.compose.mediaId === '' ? 'selected' : ''}" data-pick-media="">
            <div style="height:52px;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--hig-text-3)">无配图</div>
            <span>纯文字</span>
          </div>
          ${D.MEDIA_PRESETS.map(
            (m) => `
            <div class="media-thumb ${!ui.compose.uploadedPhoto && ui.compose.mediaId === m.id ? 'selected' : ''}" data-pick-media="${m.id}">
              <img src="${esc(m.url)}" alt="${esc(m.label)}" />
              <span>${esc(m.label)}</span>
            </div>
          `
          ).join('')}
        </div>
      </div>

      <div class="field-card">
        <label class="field-label">可见范围</label>
        <div class="vis-picker-row">
          <button type="button" class="school-pick-btn lg-tactile ${ui.compose.visibility !== 'friends' ? 'active' : ''}" data-compose-vis="public">🌍 公开 · 双校广场</button>
          <button type="button" class="school-pick-btn lg-tactile ${ui.compose.visibility === 'friends' ? 'active' : ''}" data-compose-vis="friends">👥 仅好友可见</button>
        </div>
      </div>

      <div class="settings-group">
        ${
          getActiveUser() && getActiveUser().isOfficial
            ? `<div class="setting-row">
                 <div>
                   <div class="setting-label">📌 设为首页置顶官方帖</div>
                   <div class="setting-sub">开启后将固定置顶在全校广场最上方</div>
                 </div>
                 <button type="button" class="ios-switch ${ui.compose.pinned ? 'on' : ''}" id="composePinSwitch" aria-label="置顶官方帖"></button>
               </div>`
            : ''
        }
        <div class="setting-row">
          <div>
            <div class="setting-label">开启匿名隐身发布</div>
            <div class="setting-sub">${ui.compose.visibility === 'friends' ? '好友圈动态自动实名展示给好友' : `将以「${esc((getActiveUser() && getActiveUser().anonAlias) || appState.user.anonAlias)}」展示，不暴露真实姓名与班级`}</div>
          </div>
          <button type="button" class="ios-switch ${ui.compose.isAnonymous && ui.compose.visibility !== 'friends' ? 'on' : ''}" id="composeAnonSwitch" aria-label="匿名发布"></button>
        </div>
      </div>
    `;
  }

  async function submitNewPost() {
    const content = ($('#composeText') && $('#composeText').value || '').trim();
    const modCheck = Mod ? Mod.checkContent(content) : { ok: Boolean(content), reason: '请先输入要发布的内容' };
    if (!modCheck.ok) {
      notifyToast(modCheck.reason, 'orange');
      return;
    }
    const rate = Mod ? Mod.checkRateLimit('post', 4000) : { ok: true };
    if (!rate.ok) {
      notifyToast(rate.reason, 'orange');
      return;
    }

    const t = ui.compose.type;
    const rawTags = ($('#composeTags') && $('#composeTags').value || '').trim();
    const tags = rawTags ? rawTags.split(/[\s,#，]+/).filter(Boolean).slice(0, 4) : [TYPE_LABELS[t]];

    const meta = {};
    if (t === 'confess') {
      meta.target = ($('#f_target')?.value || '').trim() || '校园里闪闪发光的你';
      meta.mood = ($('#f_mood')?.value || '').trim() || '心动瞬间';
    } else if (t === 'secret') {
      meta.mood = ($('#f_mood')?.value || '').trim() || '匿名倾诉';
      meta.hugs = 1;
      meta.hugged = false;
    } else if (t === 'lost') {
      meta.lostKind = $('#f_lostKind')?.value || 'lost';
      meta.area = $('#f_area')?.value || '教学楼';
      meta.itemName = ($('#f_itemName')?.value || '').trim() || '校园物品';
      meta.location = ($('#f_location')?.value || '').trim() || '校内';
      meta.resolved = false;
    } else if (t === 'market') {
      meta.price = Number($('#f_price')?.value) || 50;
      meta.originalPrice = Number($('#f_origPrice')?.value) || 0;
      const catVal = $('#f_mcat')?.value || '数码';
      meta.category = catVal;
      meta.condition = catVal === '日用' ? '全新' : '95 新';
      meta.campus = ($('#f_campus')?.value || '').trim() || '校内自提';
      meta.sold = false;
    } else if (t === 'carpool') {
      meta.carpoolKind = '拼车出行';
      meta.from = ($('#f_from')?.value || '').trim() || '校门口';
      meta.to = ($('#f_to')?.value || '').trim() || '市区';
      meta.departTime = ($('#f_time')?.value || '').trim() || '本周末';
      meta.cost = ($('#f_cost')?.value || '').trim() || 'AA 拼车';
      meta.totalSeats = 4;
      meta.takenSeats = 1;
      meta.joined = true;
    } else if (t === 'poll') {
      const opts = [$('#f_opt1')?.value, $('#f_opt2')?.value, $('#f_opt3')?.value]
        .map((v) => (v || '').trim())
        .filter(Boolean);
      if (opts.length < 2) {
        notifyToast('投票至少需要填写 2 个选项', 'orange');
        return;
      }
      meta.endsIn = '剩 3 天';
      meta.votedOptionId = null;
      meta.options = opts.map((label, idx) => ({ id: `opt_${idx + 1}`, label, votes: 0 }));
    }

    // 乐观更新：先立即关闭发帖弹层并渲染到列表顶部（体感 < 16ms），再在后台异步上传图片与写入云端
    const tempId = `post_${Date.now()}`;
    const uploadedPhotoRef = ui.compose.uploadedPhoto;
    let initialMedia = [];
    if (uploadedPhotoRef) {
      initialMedia = [uploadedPhotoRef.dataUrl];
    } else if (ui.compose.mediaId && D.MEDIA_MAP[ui.compose.mediaId]) {
      initialMedia = [D.MEDIA_MAP[ui.compose.mediaId]];
    }

    const me = getActiveUser();
    if (!me) {
      openAuthSheet('login');
      notifyToast('请先登录校园账号后再发布', 'blue');
      return;
    }
    const isFriendsOnly = ui.compose.visibility === 'friends';
    if (isFriendsOnly) meta.visibility = 'friends';
    const isAnon = isFriendsOnly ? false : ui.compose.isAnonymous;
    const publishAsOfficial = Boolean(me.isOfficial && !isAnon);
    if (publishAsOfficial) {
      meta.isOfficial = true;
      meta.equippedTitle = me.equippedTitle || 'official';
      if (me.avatarUrl) meta.avatarUrl = me.avatarUrl;
      if (ui.compose.pinned) meta.pinned = true;
    }
    const newPost = {
      id: tempId,
      type: t,
      authorId: me.id,
      author: isAnon ? me.anonAlias : me.name,
      college: isAnon ? '已认证 · 匿名' : publishAsOfficial ? '纸飞机官方' : me.college,
      avatarBg: isAnon ? '#AF52DE' : me.avatarBg,
      avatarText: isAnon ? '匿' : me.avatarText,
      isAnonymous: isAnon,
      createdAt: Date.now(),
      content,
      tags,
      media: initialMedia,
      meta,
      likes: 1,
      liked: true,
      bookmarked: false,
      comments: [],
    };
    ui.compose.pinned = false;

    appState.posts.unshift(newPost);
    clearComposeDraft();
    ui.compose.draftText = '';
    ui.compose.draftTags = '';
    save();
    closeAllSheets();

    ui.feedCategory = 'all';
    ui.feedSort = 'latest';
    document.querySelectorAll('#sortPills .sort-pill').forEach((b) => {
      b.classList.toggle('active', b.dataset.sort === 'latest');
    });
    renderPulseAndCategories();
    switchTab('feed');
    fx('send');
    notifyToast(`已发布到「${TYPE_LABELS[t]}」`, 'green');

    if (Cloud && Cloud.getConfig().enabled) {
      (async () => {
        try {
          let finalMedia = initialMedia;
          if (uploadedPhotoRef && uploadedPhotoRef.blob) {
            const url = await Cloud.uploadImage(uploadedPhotoRef.blob);
            if (url) finalMedia = [url];
          }
          const savedRow = await Cloud.createPost({ ...newPost, media: finalMedia });
          const target = appState.posts.find((p) => p.id === tempId);
          if (target && savedRow && savedRow.id) {
            target.id = savedRow.id;
            target.media = finalMedia;
            save();
          }
        } catch (err) {
          appState.posts = appState.posts.filter((p) => p.id !== tempId);
          save();
          refreshCurrentTab();
          notifyToast(`云端发布失败，已撤回：${err.message}`, 'orange');
        }
      })();
    }
  }

  // ─── SHEET 2：帖子详情、评论回复与本人删除/他人举报 ────────
  function openDetailSheet(postId, highlightCommentId = '') {
    const post = appState.posts.find((p) => p.id === postId);
    if (!post) return;
    ui.detailPostId = postId;
    ui.detailReporting = false;
    const me = getActiveUser();
    const ownerOrReportBtn = $('#detailOwnerOrReportBtn');
    if (ownerOrReportBtn) {
      ownerOrReportBtn.textContent = me && post.authorId === me.id ? '删除' : '举报';
    }
    renderDetailSheet(post, highlightCommentId);
    openSheet('detailSheet');
    if (highlightCommentId) {
      setTimeout(() => {
        const targetCmt = document.querySelector(`[data-comment-row="${CSS.escape ? CSS.escape(highlightCommentId) : highlightCommentId}"]`);
        if (targetCmt) {
          targetCmt.scrollIntoView({ behavior: 'smooth', block: 'center' });
          targetCmt.classList.add('comment-flash');
        }
      }, 320);
    }
  }

  function renderDetailSheet(post, highlightCommentId = '') {
    const reportPanel = ui.detailReporting
      ? `<div class="report-box">
           <div style="font-size:13px;font-weight:700;color:var(--hig-red)">选择举报原因（提交后该帖将立刻为你折叠）</div>
           <div class="report-grid">
             ${(Mod ? Mod.REPORT_REASONS : [])
               .map(
                 (r) => `<button type="button" class="filter-chip lg-tactile" data-submit-report="${esc(r.label)}">${esc(r.label)}</button>`
               )
               .join('')}
           </div>
         </div>`
      : '';

    const me = getActiveUser();
    const isPostOwner = Boolean(me && post.authorId === me.id);
    const visibleComments = (post.comments || []).filter((c) => !c.authorId || !isUserBlocked(c.authorId));
    const commentsHtml = visibleComments.length
      ? visibleComments
          .map((c) => {
            const isMyCmt = Boolean(me && c.authorId && c.authorId === me.id);
            const isHighlighted = highlightCommentId && String(c.id) === String(highlightCommentId);
            const cmtProf = !c.isAnonymous && c.authorId ? resolveUserProfile(c.authorId) : null;
            const cmtBadge = cmtProf ? renderTitleBadge(cmtProf.equipped_title, 'sm', cmtProf) : '';
            return `
          <div class="comment-item ${isHighlighted ? 'comment-flash' : ''}" data-comment-row="${esc(c.id)}">
            <div class="comment-head">
              <span class="comment-author">${esc(c.author)}${cmtBadge} ${c.isAnonymous ? '<span class="anon-pill">匿名</span>' : ''}</span>
              <span class="comment-time">${esc(c.time)}</span>
            </div>
            <div class="comment-text">${esc(c.text)}</div>
            <div class="comment-foot">
              <button type="button" class="comment-mini-btn x-text-btn ${c.liked ? 'liked' : ''}" data-like-comment="${c.id}">
                ♥ <span class="tabular-nums">${c.likes || 0}</span>
              </button>
              <button type="button" class="comment-mini-btn x-text-btn" data-reply-comment="${esc(c.author)}">回复</button>
              ${isMyCmt ? `<button type="button" class="comment-mini-btn x-text-btn" style="color:var(--hig-red)" data-delete-comment="${c.id}">删除</button>` : ''}
            </div>
          </div>
        `;
          })
          .join('')
      : `<div class="empty-box" style="padding: 22px">还没有评论，快来发表第一条温暖留言吧～</div>`;

    $('#detailSheetBody').innerHTML = `
      ${reportPanel}
      ${isPostOwner ? `<div style="display:flex;justify-content:flex-end;margin-bottom:8px;"><button type="button" class="cta-chip muted lg-tactile" data-action="edit-post" data-id="${post.id}" style="min-height:30px;padding:0 12px;font-size:12.5px">✏️ 编辑我的动态</button></div>` : ''}
      ${renderPostCard(post)}
      <div style="margin-top: 16px; font-size: 13px; font-weight: 600; color: var(--hig-text-3); padding: 0 4px;">
        全部评论 (${visibleComments.length})
      </div>
      <div class="comment-list">${commentsHtml}</div>
    `;
  }

  async function submitComment(e) {
    e.preventDefault();
    if (!requireAuth('发表评论')) return;
    const me = getActiveUser();
    const input = $('#commentInput');
    const text = input.value.trim();
    if (!ui.detailPostId) return;
    const modCheck = Mod ? Mod.checkContent(text) : { ok: Boolean(text), reason: '请输入评论内容' };
    if (!modCheck.ok) {
      notifyToast(modCheck.reason, 'orange');
      return;
    }
    const rate = Mod ? Mod.checkRateLimit('comment', 2500) : { ok: true };
    if (!rate.ok) {
      notifyToast(rate.reason, 'orange');
      return;
    }

    const post = appState.posts.find((p) => p.id === ui.detailPostId);
    if (!post) return;

    const newComment = {
      id: `c_${Date.now()}`,
      authorId: me ? me.id : '',
      author: ui.commentAnon ? me.anonAlias : `${me.name} · ${me.college}`,
      isAnonymous: ui.commentAnon,
      time: '刚刚',
      text,
      likes: 0,
      liked: false,
    };
    post.comments.push(newComment);
    input.value = '';
    save();
    renderDetailSheet(post);
    refreshCurrentTab();

    if (Cloud && Cloud.getConfig().enabled) {
      Cloud.addComment(post.id, newComment)
        .then((savedRow) => {
          if (savedRow && savedRow.id) {
            newComment.id = savedRow.id;
            save();
            if (ui.activeSheet === 'detailSheet' && ui.detailPostId === post.id) renderDetailSheet(post);
          }
        })
        .catch((err) => notifyToast(`评论同步失败：${err.message}`, 'orange'));
    }
    fx('send');
    notifyToast('评论已送达', 'blue');
  }

  // ─── SHEET 3：校内 & 好友实时云端 1V1 私信 ─────────────────
  function formatClockHHMM(ts) {
    const d = ts ? new Date(ts) : new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function openOrCreateChat(peerName, peerCollege, avatarBg, avatarText, contextBadge, starterMsg, openNow = true, peerUserId = '') {
    let chat =
      (peerUserId && appState.chats.find((c) => c.peerId === peerUserId)) ||
      appState.chats.find((c) => c.peerName === peerName);
    if (!chat) {
      chat = {
        id: peerUserId ? `u_${peerUserId}` : `chat_${Date.now()}`,
        peerId: peerUserId || '',
        peerName,
        peerCollege: peerCollege || '子华×三彩同学',
        avatarBg: avatarBg || '#007AFF',
        avatarText: avatarText || peerName.slice(0, 1),
        unread: 0,
        contextBadge: contextBadge || '好友私聊',
        messages: [],
      };
      appState.chats.unshift(chat);
    } else {
      if (peerUserId && !chat.peerId) chat.peerId = peerUserId;
      if (contextBadge) chat.contextBadge = contextBadge;
    }
    if (starterMsg) {
      const t = formatClockHHMM();
      chat.messages.push({ id: `m_${Date.now()}`, from: 'me', text: starterMsg, time: t, msgType: 'text' });
      if (!IN_SHOWCASE && peerUserId && Cloud && Cloud.getSession()) {
        Cloud.sendMessage({
          receiverId: peerUserId,
          content: starterMsg,
          msgType: 'text',
          contextBadge: chat.contextBadge,
        }).catch(() => {});
      }
    }
    save();
    if (openNow) openChatSheet(chat.id);
    return chat;
  }

  function openChatWithUser(uid, contextBadge = '好友私聊') {
    if (!requireAuth('发起私信')) return;
    const me = getActiveUser();
    if (me && uid === me.id) {
      notifyToast('不能给自己发私信哦', 'orange');
      return;
    }
    const u = resolveUserProfile(uid);
    openOrCreateChat(
      u.nickname || '校园同学',
      u.college || '子华×三彩同学',
      u.avatar_bg || '#007AFF',
      (u.nickname || '同').slice(0, 1),
      contextBadge,
      '',
      true,
      uid
    );
  }

  function openChatSheet(chatId) {
    const chat = appState.chats.find((c) => c.id === chatId);
    if (!chat) return;
    ui.activeChatId = chatId;
    chat.unread = 0;
    save();
    updateUnreadBadge();
    if (ui.activeTab === 'messages') renderMessages();
    if (!IN_SHOWCASE && chat.peerId && Cloud && Cloud.markMessagesRead) {
      Cloud.markMessagesRead(chat.peerId);
    }

    $('#chatSheetTitle').textContent = chat.peerName;
    renderChatMessages(chat);
    openSheet('chatSheet');
  }

  function renderChatMessages(chat) {
    const body = $('#chatSheetBody');
    const peerProf = chat.peerId ? social.profileMap[chat.peerId] : null;
    const onlineTxt = peerProf ? ` · ${formatPresenceText(peerProf.last_seen_at)}` : '';
    body.innerHTML = `
      <div class="chat-context-banner">${esc(chat.contextBadge || '好友私聊')}${esc(onlineTxt)}</div>
      <div class="chat-thread">
        ${
          chat.messages.length
            ? chat.messages
                .map((m) => {
                  let specialHtml = '';
                  if (m.msgType === 'game_invite') {
                    specialHtml = `<div class="bubble-special-card" data-chat-launch-game>🎮 <strong>《断链 · 1V1 格斗》约战卡</strong><br/>点击直接横屏开打 ›</div>`;
                  } else if (m.msgType === 'post_share' && m.postId) {
                    specialHtml = `<div class="bubble-special-card" data-chat-open-post="${esc(m.postId)}">✈️ <strong>转发的纸飞机动态</strong><br/>点击查看原帖详情 ›</div>`;
                  }
                  return `
                    <div class="bubble-row ${m.from}">
                      <div class="bubble">${esc(m.text)}${specialHtml}</div>
                      <span class="bubble-time tabular-nums">${esc(m.time)}</span>
                    </div>
                  `;
                })
                .join('')
            : `<div class="empty-box" style="margin:24px 0;padding:18px 14px;font-size:13px">打个招呼、👋 戳一戳或约一局《断链》吧！</div>`
        }
      </div>
    `;
    body.scrollTop = body.scrollHeight;
  }

  function sendChatText(text, extra = {}) {
    if (!text || !ui.activeChatId) return;
    const chat = appState.chats.find((c) => c.id === ui.activeChatId);
    if (!chat) return;

    const msgType = extra.msgType || 'text';
    const postId = extra.postId || '';
    const t = formatClockHHMM();
    chat.messages.push({ id: `m_${Date.now()}`, from: 'me', text, time: t, msgType, postId });
    save();
    renderChatMessages(chat);

    if (!IN_SHOWCASE && chat.peerId && Cloud && Cloud.getSession()) {
      Cloud.sendMessage({
        receiverId: chat.peerId,
        content: text,
        msgType,
        contextBadge: chat.contextBadge || '好友私聊',
        postId,
      }).catch((err) => notifyToast(`消息发送失败：${err.message}`, 'orange'));
      return;
    }

    if (IN_SHOWCASE) {
      setTimeout(() => {
        const replies = [
          '收到啦！我放学后校门口方便碰面～',
          '好的没问题，待会儿我把细节发你确认一下！',
          '太好了，谢谢同学！来一局《断链》吗？',
        ];
        chat.messages.push({
          id: `m_${Date.now()}_r`,
          from: 'peer',
          text: replies[Math.floor(Math.random() * replies.length)],
          time: t,
          msgType: 'text',
        });
        if (ui.activeSheet === 'chatSheet' && ui.activeChatId === chat.id) {
          renderChatMessages(chat);
        } else {
          chat.unread = (chat.unread || 0) + 1;
          updateUnreadBadge();
          notifyToast(`${chat.peerName} 发来新私信`, 'blue');
        }
        save();
        if (ui.activeTab === 'messages') renderMessages();
      }, 850);
    }
  }

  async function sendQuickSocialAction(targetUid, kind, postObj = null) {
    if (!requireAuth('好友互动')) return;
    const u = resolveUserProfile(targetUid);
    if (kind === 'poke') {
      const chat = openOrCreateChat(u.nickname, u.college, u.avatar_bg, (u.nickname || '同').slice(0, 1), '好友互动', '', false, targetUid);
      const t = formatClockHHMM();
      const text = `👋 戳了戳 ${u.nickname}：在吗，来看看纸飞机～`;
      chat.messages.push({ id: `m_${Date.now()}`, from: 'me', text, time: t, msgType: 'poke' });
      save();
      if (!IN_SHOWCASE && Cloud && Cloud.getSession()) {
        Cloud.sendMessage({ receiverId: targetUid, content: text, msgType: 'poke', contextBadge: '好友戳一戳' }).catch(() => {});
      }
      notifyToast(`已戳了戳 ${u.nickname} 👋`, 'blue');
      return;
    }
    if (kind === 'game') {
      openOrCreateChat(u.nickname, u.college, u.avatar_bg, (u.nickname || '同').slice(0, 1), '《断链》约战', '', true, targetUid);
      sendChatText(`🎮 邀你来一局《断链 · 1V1 格斗》！点下方卡片直接横屏开打`, { msgType: 'game_invite' });
      notifyToast(`已向 ${u.nickname} 发出《断链》约战邀请`, 'green');
      return;
    }
    if (kind === 'post_share' && postObj) {
      const chat = openOrCreateChat(u.nickname, u.college, u.avatar_bg, (u.nickname || '同').slice(0, 1), '转发纸飞机', '', false, targetUid);
      const snippet = postObj.content.slice(0, 48) + (postObj.content.length > 48 ? '…' : '');
      const text = `✈️ 给你转发了一条动态：「${snippet}」`;
      chat.messages.push({ id: `m_${Date.now()}`, from: 'me', text, time: formatClockHHMM(), msgType: 'post_share', postId: postObj.id });
      save();
      if (!IN_SHOWCASE && Cloud && Cloud.getSession()) {
        Cloud.sendMessage({
          receiverId: targetUid,
          content: text,
          msgType: 'post_share',
          contextBadge: '转发纸飞机',
          postId: postObj.id,
        }).catch(() => {});
      }
      closeAllSheets();
      notifyToast(`已转发给 ${u.nickname}`, 'green');
    }
  }

  // ─── SHEET 7：X 风格用户个人主页抽屉 ───────────────────────
  function openUserProfileSheet(uid) {
    if (!uid) return;
    ui.viewingUserId = uid;
    renderUserProfileSheet(uid);
    openSheet('userProfileSheet');
  }

  function renderUserProfileSheet(uid) {
    const u = resolveUserProfile(uid);
    const { relation, row } = getFriendshipWith(uid);
    const online = isUserOnline(u.last_seen_at);
    const schoolCls = String(u.college || '').includes('子华')
      ? 'zihua'
      : String(u.college || '').includes('三彩')
      ? 'sancai'
      : '';
    const userPosts = appState.posts.filter((p) => p.authorId === uid && !p.isAnonymous);
    const userLikes = userPosts.reduce((s, p) => s + (p.likes || 0), 0);

    let actionBtns = '';
    if (relation === 'self') {
      actionBtns = `<button type="button" class="cta-chip muted lg-tactile" id="openEditProfileBtn" style="min-height:34px;padding:0 14px">编辑我的资料</button>`;
    } else if (relation === 'friend') {
      actionBtns = `
        <button type="button" class="cta-chip blue lg-tactile" data-friend-action="chat" data-uid="${esc(uid)}" style="min-height:34px;padding:0 14px">💬 发私信</button>
        <button type="button" class="cta-chip muted lg-tactile" data-friend-action="poke" data-uid="${esc(uid)}" style="min-height:34px;padding:0 12px">👋 戳一戳</button>
        <button type="button" class="cta-chip muted lg-tactile" data-friend-action="game" data-uid="${esc(uid)}" style="min-height:34px;padding:0 12px">🎮 约《断链》</button>
        <button type="button" class="cta-chip muted lg-tactile" style="color:var(--hig-red);min-height:34px;padding:0 12px" data-friend-action="remove" data-uid="${esc(uid)}" data-fid="${esc(row ? row.id : '')}">解除好友</button>
      `;
    } else if (relation === 'outgoing') {
      actionBtns = `
        <button type="button" class="cta-chip muted lg-tactile" data-friend-action="remove" data-uid="${esc(uid)}" data-fid="${esc(row ? row.id : '')}" style="min-height:34px;padding:0 14px">已发申请（撤回）</button>
        <button type="button" class="cta-chip muted lg-tactile" data-friend-action="chat" data-uid="${esc(uid)}" style="min-height:34px;padding:0 14px">先发私信</button>
      `;
    } else if (relation === 'incoming') {
      actionBtns = `
        <button type="button" class="cta-chip blue lg-tactile" data-friend-action="accept" data-uid="${esc(uid)}" data-fid="${esc(row ? row.id : '')}" style="min-height:34px;padding:0 16px">✓ 同意好友申请</button>
        <button type="button" class="cta-chip muted lg-tactile" data-friend-action="reject" data-uid="${esc(uid)}" data-fid="${esc(row ? row.id : '')}" style="min-height:34px;padding:0 12px">忽略</button>
      `;
    } else {
      actionBtns = `
        <button type="button" class="cta-chip blue lg-tactile" data-friend-action="add" data-uid="${esc(uid)}" style="min-height:34px;padding:0 16px">+ 加好友</button>
        <button type="button" class="cta-chip muted lg-tactile" data-friend-action="chat" data-uid="${esc(uid)}" style="min-height:34px;padding:0 14px">💬 私信</button>
      `;
    }

    if (relation !== 'self') {
      const blocked = isUserBlocked(uid);
      actionBtns += `
        <button type="button" class="cta-chip muted lg-tactile" style="color:${blocked ? 'var(--hig-blue)' : 'var(--hig-red)'};min-height:34px;padding:0 12px" data-toggle-block="${esc(uid)}">${blocked ? '取消拉黑' : '拉黑'}</button>
      `;
    }

    $('#userProfileSheetTitle').textContent = u.nickname || '同学主页';
    $('#userProfileSheetBody').innerHTML = `
      <div class="x-user-banner ${schoolCls}"></div>
      <div class="x-user-head">
        <div class="x-user-avatar-row">
          <div class="x-user-avatar-lg" style="background:${esc(u.avatar_bg || '#007AFF')}">${renderAvatarInner(u.avatar_url, (u.nickname || '同').slice(0, 1))}</div>
          <span class="verified-chip" style="background:${online ? 'var(--hig-green-soft)' : 'rgba(120,120,128,0.14)'};color:${online ? 'var(--hig-green)' : 'var(--hig-text-3)'}">${online ? '🟢 在线' : esc(formatPresenceText(u.last_seen_at))}</span>
        </div>
        <div class="profile-name-row">
          <span class="profile-name">${esc(u.nickname || '校园同学')}${renderTitleBadge(u.equipped_title, 'lg', u)}</span>
          ${isOfficialProfile(u) ? '<span class="official-content-pill">官方</span>' : renderSchoolBadge(u.college)}
          ${relation === 'friend' ? '<span class="verified-chip">✓ 好友</span>' : ''}
        </div>
        <div class="profile-college">${esc(isOfficialProfile(u) ? '纸飞机官方 · 全双校同步' : u.college || '子华×三彩同学')}</div>
        <div class="x-user-bio">${esc(u.bio || '这位同学很酷，还没有写个性签名～')}</div>
        <div style="display:flex;gap:16px;font-size:13px;color:var(--hig-text-3)" class="tabular-nums">
          <span><strong style="color:var(--hig-text-1)">${userPosts.length}</strong> 条公开动态</span>
          <span><strong style="color:var(--hig-text-1)">${userLikes}</strong> 获赞</span>
        </div>
        <div class="x-user-action-bar">${actionBtns}</div>
      </div>

      <div class="feed-list x-timeline" style="border-top:none">
        ${
          userPosts.length
            ? userPosts.map((p) => renderPostCard(p)).join('')
            : `<div class="empty-box" style="margin:16px">TA 还没有公开动态（匿名动态不会展示在主页以保护隐私）。</div>`
        }
      </div>
    `;
  }

  // ─── SHEET 8：转发帖子给好友 ───────────────────────────────
  function openForwardSheet(postId) {
    const post = appState.posts.find((p) => p.id === postId);
    if (!post) return;
    ui.forwardingPostId = postId;
    const friendIds = Array.from(getAcceptedFriendIds());
    const friends = friendIds.map((id) => resolveUserProfile(id));
    const snippet = post.content.slice(0, 72) + (post.content.length > 72 ? '…' : '');

    $('#forwardSheetBody').innerHTML = `
      <div class="field-card" style="margin-bottom:12px">
        <div style="font-size:12px;color:var(--hig-text-3);margin-bottom:4px">原帖 · ${esc(post.author)}</div>
        <div style="font-size:14px;line-height:1.5;color:var(--hig-text-1)">${esc(snippet)}</div>
      </div>

      <button type="button" class="cta-chip muted lg-tactile" id="copyForwardLinkBtn" style="width:100%;justify-content:center;min-height:42px;margin-bottom:14px;font-size:14px">
        🔗 复制帖子链接发到微信 / QQ 群
      </button>

      <div class="friends-section-title"><span>转发给纸飞机好友 (${friends.length})</span></div>
      ${
        friends.length
          ? friends
              .map(
                (u) => `
            <div class="friend-row">
              <div class="avatar" style="background:${esc(u.avatar_bg || '#007AFF')};width:38px;height:38px;font-size:15px">${esc((u.nickname || '同').slice(0, 1))}</div>
              <div class="friend-row-info">
                <div class="friend-row-name"><span>${esc(u.nickname)}</span>${renderSchoolBadge(u.college)}</div>
                <div class="friend-row-sub">${esc(u.college)}</div>
              </div>
              <button type="button" class="friend-mini-btn primary lg-tactile" data-forward-to="${esc(u.id)}">发送</button>
            </div>
          `
              )
              .join('')
          : `<div class="empty-box" style="padding:18px 14px">还没有添加纸飞机好友，点上方「复制帖子链接」直接发群，或去「消息与好友」加几个同学吧！</div>`
      }
    `;
    openSheet('forwardSheet');
  }

  // ─── SHEET 9：完整独立设置中心（安全、隐私、字号、缓存） ──
  function openSettingsSheet() {
    ui.settingsPwdOpen = false;
    renderSettingsSheet();
    openSheet('settingsSheet');
  }

  function renderSettingsSheet() {
    const me = getActiveUser();
    const prefs = appState.preferences;
    const blocked = appState.blockedUsers || [];
    const hasDraft = Boolean(loadComposeDraft());
    const reportedCount = (appState.reportedIds || []).length;

    $('#settingsSheetBody').innerHTML = `
      <div class="settings-group-title" style="margin-top:0">账号与安全</div>
      <div class="settings-group" style="margin-bottom:14px">
        ${
          me
            ? `
          <div class="setting-row" style="cursor:pointer" id="settingsEditProfileRow">
            <div>
              <div class="setting-label">个人资料与头像配色</div>
              <div class="setting-sub">${esc(me.name)} · ${esc(me.college)}</div>
            </div>
            <span style="font-size:13px;color:var(--hig-blue);font-weight:600">编辑 ›</span>
          </div>
          <div class="setting-row" style="cursor:pointer" id="togglePwdPanelRow">
            <div>
              <div class="setting-label">修改登录密码</div>
              <div class="setting-sub">定期更换强密码保护你的纸飞机账号</div>
            </div>
            <span style="font-size:13px;color:var(--hig-blue);font-weight:600">${ui.settingsPwdOpen ? '收起' : '修改 ›'}</span>
          </div>
          ${
            ui.settingsPwdOpen
              ? `<div class="settings-subbox">
                   <input class="field-input" id="settingsNewPwd1" type="password" placeholder="输入新密码（至少 6 位）" style="margin-bottom:8px" />
                   <input class="field-input" id="settingsNewPwd2" type="password" placeholder="再次确认新密码" style="margin-bottom:10px" />
                   <button type="button" class="cta-chip blue lg-tactile" id="submitChangePwdBtn" style="width:100%;justify-content:center;min-height:38px">确认修改密码</button>
                 </div>`
              : ''
          }`
            : `
          <div class="setting-row" style="cursor:pointer" id="openLoginBtn">
            <div>
              <div class="setting-label">尚未登录校园账号</div>
              <div class="setting-sub">登录后可修改密码、跨设备同步好友与私信</div>
            </div>
            <span style="font-size:13px;color:var(--hig-blue);font-weight:600">去登录 ›</span>
          </div>`
        }
      </div>

      <div class="settings-group-title">外观与个性化主题</div>
      <div class="settings-group" style="margin-bottom:14px">
        <div class="setting-row">
          <div>
            <div class="setting-label">深空暗黑外观</div>
            <div class="setting-sub">夜间护眼深黑材质</div>
          </div>
          <button type="button" class="ios-switch ${prefs.theme === 'dark' ? 'on' : ''}" id="prefThemeSwitch" aria-label="切换深色模式"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">主题强调色</div>
            <div class="setting-sub">定制你的专属按钮、标签与高亮色调</div>
          </div>
          <div class="accent-dot-row">
            ${Object.entries(ACCENT_PRESETS)
              .map(
                ([k, v]) =>
                  `<button type="button" class="accent-dot ${prefs.accentColor === k ? 'active' : ''}" style="background:${v.light}" data-accent-color="${k}" title="${v.label}" aria-label="${v.label}"></button>`
              )
              .join('')}
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">阅读字体大小</div>
            <div class="setting-sub">即时调整动态正文与聊天字号</div>
          </div>
          <div class="font-scale-pills">
            <button type="button" class="font-scale-pill lg-tactile ${prefs.fontScale === 'md' ? 'active' : ''}" data-font-scale="md">标准</button>
            <button type="button" class="font-scale-pill lg-tactile ${prefs.fontScale === 'lg' ? 'active' : ''}" data-font-scale="lg">大号</button>
            <button type="button" class="font-scale-pill lg-tactile ${prefs.fontScale === 'xl' ? 'active' : ''}" data-font-scale="xl">超大</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">按键与页面动效</div>
            <div class="setting-sub">丝滑物理弹簧或精简省电模式</div>
          </div>
          <div class="font-scale-pills">
            <button type="button" class="font-scale-pill lg-tactile ${prefs.motionTier !== 'lite' ? 'active' : ''}" data-motion-tier="rich">丝滑高级</button>
            <button type="button" class="font-scale-pill lg-tactile ${prefs.motionTier === 'lite' ? 'active' : ''}" data-motion-tier="lite">精简省电</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">WebGL2 真折射（光学实验室）</div>
            <div class="setting-sub">默认轻量 CSS 保障丝滑，高配设备可手动开启</div>
          </div>
          <button type="button" class="ios-switch ${resolveGlassTier() === 'flagship' ? 'on' : ''}" id="prefTierSwitch" aria-label="切换WebGL2折射"></button>
        </div>
      </div>

      <div class="settings-group-title">手机震动与交互音效</div>
      <div class="settings-group" style="margin-bottom:14px">
        <div class="setting-row">
          <div>
            <div class="setting-label">手机触感震动反馈</div>
            <div class="setting-sub">点赞、下拉刷新、发送与切换按键轻震提示</div>
          </div>
          <button type="button" class="ios-switch ${prefs.hapticEnabled ? 'on' : ''}" id="prefHapticSwitch" aria-label="手机震动反馈"></button>
        </div>
        ${
          prefs.hapticEnabled
            ? `<div class="setting-row">
                 <div>
                   <div class="setting-label">震动细腻强度</div>
                   <div class="setting-sub">按你的手机马达手感自由微调</div>
                 </div>
                 <div class="font-scale-pills" style="align-items:center">
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.hapticLevel === 'light' ? 'active' : ''}" data-haptic-level="light">轻柔</button>
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.hapticLevel === 'medium' ? 'active' : ''}" data-haptic-level="medium">适中</button>
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.hapticLevel === 'strong' ? 'active' : ''}" data-haptic-level="strong">强韧</button>
                   <button type="button" class="x-text-btn" id="testHapticBtn" style="font-size:12px;font-weight:700;color:var(--hig-blue);padding:0 7px">试震</button>
                 </div>
               </div>`
            : ''
        }
        <div class="setting-row">
          <div>
            <div class="setting-label">交互微音效</div>
            <div class="setting-sub">点赞水滴、发帖起飞、通知叮咚等克制声效</div>
          </div>
          <button type="button" class="ios-switch ${prefs.soundEnabled ? 'on' : ''}" id="prefSoundSwitch" aria-label="交互提示音效"></button>
        </div>
        ${
          prefs.soundEnabled
            ? `<div class="setting-row">
                 <div>
                   <div class="setting-label">音效风格</div>
                   <div class="setting-sub">纯声学合成，0 延迟离线可用</div>
                 </div>
                 <div class="font-scale-pills" style="align-items:center">
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.soundTheme === 'droplet' ? 'active' : ''}" data-sound-theme="droplet">水滴</button>
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.soundTheme === 'marimba' ? 'active' : ''}" data-sound-theme="marimba">木琴</button>
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.soundTheme === 'minimal' ? 'active' : ''}" data-sound-theme="minimal">极简</button>
                   <button type="button" class="x-text-btn" id="testSoundBtn" style="font-size:12px;font-weight:700;color:var(--hig-blue);padding:0 7px">试听</button>
                 </div>
               </div>
               <div class="setting-row">
                 <div>
                   <div class="setting-label">提示音音量</div>
                   <div class="setting-sub">上课时可切轻柔或关闭音效</div>
                 </div>
                 <div class="font-scale-pills">
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.soundVolume === 'soft' ? 'active' : ''}" data-sound-vol="soft">轻柔</button>
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.soundVolume === 'normal' ? 'active' : ''}" data-sound-vol="normal">适中</button>
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.soundVolume === 'crisp' ? 'active' : ''}" data-sound-vol="crisp">清亮</button>
                 </div>
               </div>`
            : ''
        }
      </div>

      <div class="settings-group-title">通知与互动提醒管理</div>
      <div class="settings-group" style="margin-bottom:14px">
        <div class="setting-row">
          <div>
            <div class="setting-label">新消息悬浮弹窗与提示音</div>
            <div class="setting-sub">收到私信、好友申请或通知时顶部弹出提醒并播提示音</div>
          </div>
          <button type="button" class="ios-switch ${prefs.msgBanner !== false ? 'on' : ''}" id="prefMsgBannerSwitch" aria-label="消息悬浮弹窗"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">后台系统通知栏推送（安卓 / 浏览器）</div>
            <div class="setting-sub" id="sysNotifyPermSub">${getSystemNotifyStatusText()}</div>
          </div>
          <button type="button" class="ios-switch ${prefs.bgSystemNotify !== false ? 'on' : ''}" id="prefBgSysNotifySwitch" aria-label="后台系统通知"></button>
        </div>
        <div class="setting-row" style="gap:8px;flex-wrap:wrap">
          <button type="button" class="friend-mini-btn soft lg-tactile" id="reqSysNotifyPermBtn" style="height:32px">🔑 开启/检查系统通知权限</button>
          <button type="button" class="friend-mini-btn muted lg-tactile" id="testMsgAlertBtn" style="height:32px">🔔 测试弹窗与提示音</button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">评论与回复提醒</div>
            <div class="setting-sub">同学评论你的动态时在通知中聚合提醒</div>
          </div>
          <button type="button" class="ios-switch ${prefs.notifyComment !== false ? 'on' : ''}" id="prefNotifyCommentSwitch" aria-label="评论提醒"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">点赞与助力提醒</div>
            <div class="setting-sub">动态收到同学点赞时展示互动汇总</div>
          </div>
          <button type="button" class="ios-switch ${prefs.notifyLike !== false ? 'on' : ''}" id="prefNotifyLikeSwitch" aria-label="点赞提醒"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">好友申请与约玩提醒</div>
            <div class="setting-sub">好友验证、戳一戳与《断链》约战即时提醒</div>
          </div>
          <button type="button" class="ios-switch ${prefs.notifyFriend !== false ? 'on' : ''}" id="prefNotifyFriendSwitch" aria-label="好友提醒"></button>
        </div>
      </div>

      <div class="settings-group-title">隐私与互动管理</div>
      <div class="settings-group" style="margin-bottom:14px">
        ${
          me
            ? `<div class="setting-row">
                 <div>
                   <div class="setting-label">发帖默认匿名</div>
                   <div class="setting-sub">自动使用「${esc(me.anonAlias)}」发帖</div>
                 </div>
                 <button type="button" class="ios-switch ${me.defaultAnon ? 'on' : ''}" id="prefAnonSwitch" aria-label="默认匿名"></button>
               </div>`
            : ''
        }
        <div class="setting-row">
          <div>
            <div class="setting-label">向好友展示我的在线状态</div>
            <div class="setting-sub">关闭后他人将看不到你的在线绿点</div>
          </div>
          <button type="button" class="ios-switch ${prefs.showOnline ? 'on' : ''}" id="prefOnlineSwitch" aria-label="在线状态"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">允许非好友给我发私信</div>
            <div class="setting-sub">用于闲置交易、失物招领与拼车沟通</div>
          </div>
          <button type="button" class="ios-switch ${prefs.allowStrangerDm ? 'on' : ''}" id="prefStrangerDmSwitch" aria-label="允许陌生人私信"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">已屏蔽帖子（${reportedCount}）</div>
            <div class="setting-sub">被你举报折叠的帖子可在此一键恢复</div>
          </div>
          ${
            reportedCount
              ? `<button type="button" class="friend-mini-btn soft lg-tactile" id="clearReportedBtn">全部恢复</button>`
              : `<span style="font-size:12px;color:var(--hig-text-4)">暂无</span>`
          }
        </div>
      </div>

      <div class="settings-group-title">黑名单管理（${blocked.length}）</div>
      <div class="settings-group" style="margin-bottom:14px">
        ${
          blocked.length
            ? blocked
                .map((item) => {
                  const bid = typeof item === 'string' ? item : item.id;
                  const bname = typeof item === 'string' ? resolveUserProfile(bid).nickname : item.name || '已拉黑同学';
                  return `
                    <div class="setting-row">
                      <div>
                        <div class="setting-label">${esc(bname)}</div>
                        <div class="setting-sub">已屏蔽其动态、评论与私信</div>
                      </div>
                      <button type="button" class="friend-mini-btn muted lg-tactile" data-toggle-block="${esc(bid)}">移出黑名单</button>
                    </div>`;
                })
                .join('')
            : `<div class="setting-row"><div class="setting-sub">暂无拉黑用户（可在对方主页右上角拉黑）</div></div>`
        }
      </div>

      <div class="settings-group-title">存储、缓存与关于</div>
      <div class="settings-group" style="margin-bottom:14px">
        <div class="setting-row" style="cursor:pointer" id="settingsClearDraftRow">
          <div>
            <div class="setting-label">发帖草稿箱</div>
            <div class="setting-sub">${hasDraft ? '存在 1 份未发布的草稿，点击可清空' : '当前无未发布草稿'}</div>
          </div>
          <span style="font-size:12.5px;color:${hasDraft ? 'var(--hig-red)' : 'var(--hig-text-4)'};font-weight:600">${hasDraft ? '清空' : '空'}</span>
        </div>
        <div class="setting-row" style="cursor:pointer" id="clearCacheRow">
          <div>
            <div class="setting-label">清理本地缓存</div>
            <div class="setting-sub">刷新静态资源与公告缓存（不会退出登录）</div>
          </div>
          <span style="font-size:13px;color:var(--hig-blue);font-weight:600">清理 ›</span>
        </div>
        <div class="setting-row" style="cursor:pointer" id="toggleGuidelineRow">
          <div>
            <div class="setting-label">纸飞机社区文明公约</div>
            <div class="setting-sub">共建友善、真诚的子华 × 三彩校园环境</div>
          </div>
          <span style="font-size:13px;color:var(--hig-blue);font-weight:600">${ui.settingsGuidelineOpen ? '收起' : '查看 ›'}</span>
        </div>
        ${
          ui.settingsGuidelineOpen
            ? `<div class="settings-subbox">
                 <div class="guideline-box">
                   1. 尊重每一位子华、三彩及周边同学，禁止人身攻击、造谣传谣与泄露他人隐私（含手机号、微信号、住址）。<br/>
                   2. 闲置交易与失物认领建议放学后在校门口等公共区域当面核对交接，谨防陌生转账诈骗。<br/>
                   3. 遇到不良内容可随时点击「举报」或拉黑用户，累计 3 次举报将自动隐藏并进入人工复审。<br/>
                   4. 问题反馈可联系开发者（18530993088 微信同号）或加入官方 QQ 群 1139631444。
                 </div>
               </div>`
            : ''
        }
        <div class="setting-row" style="cursor:pointer" id="checkUpdateRow">
          <div>
            <div class="setting-label">检查应用更新</div>
            <div class="setting-sub">${
              ui.latestRelease && compareVersions(ui.latestRelease.latestVersion, APP_VERSION) > 0
                ? `发现新版 v${esc(ui.latestRelease.latestVersion)}，点击立即查看`
                : '当前已是最新版本号，支持云端增量检测'
            }</div>
          </div>
          <span class="tabular-nums" style="font-size:12.5px;color:${
            ui.latestRelease && compareVersions(ui.latestRelease.latestVersion, APP_VERSION) > 0
              ? 'var(--hig-blue)'
              : 'var(--hig-text-3)'
          };font-weight:700">v${APP_VERSION} ›</span>
        </div>
      </div>
    `;
  }

  // ─── SHEET 10：编辑我的帖子 ────────────────────────────────
  function openEditPostSheet(postId) {
    const post = appState.posts.find((p) => p.id === postId);
    const me = getActiveUser();
    if (!post || !me || post.authorId !== me.id) return;
    ui.editingPostId = postId;
    $('#editPostSheetBody').innerHTML = `
      <div class="field-card">
        <label class="field-label">动态正文</label>
        <textarea class="field-textarea" id="editPostContent" maxlength="800" style="min-height:130px">${esc(post.content)}</textarea>
      </div>
      <div class="field-card">
        <label class="field-label">话题标签（空格分隔）</label>
        <input class="field-input" id="editPostTags" value="${esc((post.tags || []).join(' '))}" placeholder="子华中学 三彩实验 校园日常" />
      </div>
      <p style="font-size:12px;color:var(--hig-text-4);padding:0 4px">修改后将保留原有评论与点赞数，并同步更新至全校动态流。</p>
    `;
    openSheet('editPostSheet');
  }

  function submitChatMessage(e) {
    e.preventDefault();
    const input = $('#chatInput');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    fx('send');
    sendChatText(text);
  }

  // ─── 二级页 12 & 13：「蓝色大肥鱼」DeepSeek 大模型多会话纯文字聊天 + 扫码订阅 ──
  const AI_SESSIONS_PREFIX = 'campus_blue_fish_sessions_v2_';
  const AI_HISTORY_LEGACY_PREFIX = 'campus_blue_fish_chat_v1_';
  const DEFAULT_AI_PLANS = [
    { id: 'ai_7d', name: '周卡 · 7天', days: 7, price_cny: 2, badge: '尝鲜推荐', description: 'DeepSeek 大模型（非普通机器人）· 7天享每天100万tok + 3个会话 + 专属蓝标称号' },
    { id: 'ai_15d', name: '半月卡 · 15天', days: 15, price_cny: 5, badge: '人气之选', description: 'DeepSeek 大模型（非普通机器人）· 15天享每天100万tok + 3个会话 + 专属蓝标称号' },
    { id: 'ai_30d', name: '月卡 · 30天', days: 30, price_cny: 9, badge: '超值划算', description: 'DeepSeek 大模型（非普通机器人）· 30天享每天100万tok + 3个会话 + 专属蓝标称号' },
  ];

  function getAiSessionsKey() {
    const me = getActiveUser();
    return `${AI_SESSIONS_PREFIX}${(me && me.id) || 'guest'}`;
  }

  function getAiMaxSessions() {
    const me = getActiveUser();
    const isSub = Boolean((ui.ai.status && ui.ai.status.is_sub) || (me && me.hasActiveSub));
    return isSub ? 3 : 1;
  }

  function syncActiveSessionMessages() {
    const cur = (ui.ai.sessions || []).find((s) => s.id === ui.ai.activeSessionId) || ui.ai.sessions[0];
    if (cur) {
      ui.ai.activeSessionId = cur.id;
      ui.ai.messages = cur.messages;
    } else {
      ui.ai.messages = [];
    }
  }

  function loadAiHistory() {
    const key = getAiSessionsKey();
    try {
      let list = JSON.parse(localStorage.getItem(key) || 'null');
      if (!Array.isArray(list) || !list.length) {
        // 平滑迁移旧版单会话历史记录
        const me = getActiveUser();
        const legacy = JSON.parse(localStorage.getItem(`${AI_HISTORY_LEGACY_PREFIX}${(me && me.id) || 'guest'}`) || '[]');
        const firstMsgs = Array.isArray(legacy) ? legacy.slice(-24) : [];
        list = [{ id: `s_${Date.now()}`, title: firstMsgs[0] ? firstMsgs[0].content.slice(0, 8) : '会话 1', messages: firstMsgs }];
      }
      const maxS = getAiMaxSessions();
      ui.ai.sessions = list.slice(0, Math.max(1, maxS === 3 ? 3 : list.length));
      if (!ui.ai.sessions.some((s) => s.id === ui.ai.activeSessionId)) {
        ui.ai.activeSessionId = ui.ai.sessions[0].id;
      }
      syncActiveSessionMessages();
    } catch {
      ui.ai.sessions = [{ id: `s_${Date.now()}`, title: '会话 1', messages: [] }];
      ui.ai.activeSessionId = ui.ai.sessions[0].id;
      syncActiveSessionMessages();
    }
  }

  function saveAiHistory() {
    try {
      const cur = (ui.ai.sessions || []).find((s) => s.id === ui.ai.activeSessionId);
      if (cur) {
        cur.messages = (ui.ai.messages || []).slice(-24);
        const firstUser = cur.messages.find((m) => m.role === 'user');
        if (firstUser && (!cur.title || /^会话\s*\d+$/.test(cur.title))) {
          cur.title = firstUser.content.trim().slice(0, 8) + (firstUser.content.trim().length > 8 ? '…' : '');
        }
      }
      localStorage.setItem(getAiSessionsKey(), JSON.stringify((ui.ai.sessions || []).slice(0, 3)));
    } catch {}
  }

  function renderAiSessionBar() {
    const bar = $('#aiSessionBar');
    if (!bar) return;
    const maxS = getAiMaxSessions();
    const sessions = (ui.ai.sessions || []).slice(0, maxS);
    if (!sessions.length) return;
    if (!sessions.some((s) => s.id === ui.ai.activeSessionId)) {
      ui.ai.activeSessionId = sessions[0].id;
      syncActiveSessionMessages();
    }
    const pills = sessions
      .map((s, idx) => {
        const active = s.id === ui.ai.activeSessionId;
        const canClose = sessions.length > 1;
        return `
          <button type="button" class="ai-session-pill ${active ? 'active' : ''}" data-ai-switch-session="${esc(s.id)}">
            <span>${esc(s.title || `会话 ${idx + 1}`)}</span>
            ${canClose ? `<span class="ai-session-close" data-ai-del-session="${esc(s.id)}" title="关闭会话">✕</span>` : ''}
          </button>`;
      })
      .join('');
    const canAdd = sessions.length < maxS;
    const addLabel = maxS === 1 ? '+ 新建会话 🔒' : canAdd ? `+ 新建 (${sessions.length}/3)` : `已满 3/3 会话`;
    bar.innerHTML = `
      ${pills}
      <button type="button" class="ai-session-pill ai-session-add" id="aiNewSessionBtn" ${maxS > 1 && !canAdd ? 'disabled style="opacity:0.5"' : ''}>${addLabel}</button>
    `;
  }

  async function refreshAiStatus() {
    if (IN_SHOWCASE || !Cloud || !Cloud.fetchAiStatus) return null;
    const st = await Cloud.fetchAiStatus();
    if (st) ui.ai.status = st;
    if (ui.activeSheet === 'aiChatSheet') {
      renderAiStatusStrip();
      renderAiSessionBar();
    }
    if (ui.activeTab === 'messages' && ui.msgTab === 'chats') renderMessages();
    return st;
  }

  function formatAiTextHtml(raw) {
    let html = esc(String(raw || ''));
    // 安全轻量排版：行内代码、加粗、清晰换行（100% 纯文字聚焦，绝无 XSS 风险）
    html = html.replace(/`([^`\n]{1,80})`/g, '<code>$1</code>');
    html = html.replace(/\*\*([^*\n]{1,120})\*\*/g, '<strong>$1</strong>');
    return html;
  }

  function renderAiStatusStrip() {
    const strip = $('#aiStatusStrip');
    if (!strip) return;
    const st = ui.ai.status;
    const me = getActiveUser();
    if (!me && !IN_SHOWCASE) {
      strip.innerHTML = `
        <div class="ai-quota-meta">
          <span class="ai-quota-label">DeepSeek 大模型驱动 · 登录后即可纯文字畅聊</span>
        </div>
        <button type="button" class="ai-mode-pill active" id="openLoginBtn">去登录</button>
      `;
      return;
    }
    const isSub = Boolean(st && st.is_sub);
    const lim = Math.max(1, Number((st && st.limit_tokens) || (isSub ? 1000000 : 100000)));
    const rem = Math.max(0, Math.min(lim, Number(st && st.remaining_tokens != null ? st.remaining_tokens : lim)));
    const pct = Math.max(2, Math.round((rem / lim) * 100));
    const isLow = pct <= 18;
    const leftText = st
      ? isSub
        ? st.is_official
          ? `官方特权 · 今日剩 ${formatTok(rem)} / ${formatTok(lim)}`
          : `已订阅 · 今日剩 ${formatTok(rem)} / ${formatTok(lim)}`
        : `免费额度 · 本周剩 ${formatTok(rem)} / ${formatTok(lim)}`
      : 'DeepSeek 大模型 · 每周免费 10万 tok';
    strip.innerHTML = `
      <div class="ai-quota-meta">
        <span class="ai-quota-label tabular-nums">${esc(leftText)}</span>
        <div class="ai-quota-bar-track"><div class="ai-quota-bar-fill ${isLow ? 'low' : ''}" style="width:${pct}%"></div></div>
      </div>
      <div class="ai-mode-seg" role="group" aria-label="对话模式">
        <button type="button" class="ai-mode-pill ${!ui.ai.deepThink ? 'active' : ''}" data-ai-mode="chat">随聊</button>
        <button type="button" class="ai-mode-pill ${ui.ai.deepThink ? 'active' : ''}" data-ai-mode="deep" title="订阅用户可开启深度思考">${isSub ? '深度思考' : '深度🔒'}</button>
      </div>
    `;
  }

  function renderAiChatBody() {
    const body = $('#aiChatBody');
    if (!body) return;
    const msgs = ui.ai.messages || [];
    if (!msgs.length) {
      body.innerHTML = `
        <div class="ai-welcome-box">
          <div class="ai-hero-halo">
            <img src="icons/blue-fat-fish.png?v=2.7.1" alt="蓝色大肥鱼" />
          </div>
          <div class="ai-welcome-title">你好呀，我是蓝色大肥鱼</div>
          <div class="ai-welcome-badge">DeepSeek 大模型驱动 · 非普通聊天机器人</div>
          <div class="ai-welcome-desc">
            我住在纸飞机校园墙里，只和你做纯粹、真诚、有温度的文字聊天。<br/>
            不管是子华还是三彩的日常小烦恼、树洞心事、想写一段不尴尬的表白纸条，还是初中数理化卡壳了，随时拍拍我～
          </div>
          <div class="ai-starters">
            <button type="button" class="ai-starter-btn lg-tactile" data-ai-starter="帮我写一条发在校园墙表白墙上、温柔又不尴尬的短文案">
              <span class="ai-starter-icon">💘</span>
              <span class="ai-starter-text">帮我写一条温柔又不尴尬的表白墙短文案</span>
              <span class="ai-starter-arrow">›</span>
            </button>
            <button type="button" class="ai-starter-btn lg-tactile" data-ai-starter="最近学习有点累，感觉压力好大，你能像朋友一样陪我聊聊吗？">
              <span class="ai-starter-icon">🌙</span>
              <span class="ai-starter-text">最近学习有点累，像朋友一样陪我聊聊</span>
              <span class="ai-starter-arrow">›</span>
            </button>
            <button type="button" class="ai-starter-btn lg-tactile" data-ai-starter="初三物理电学压轴题老是理不清串联并联变化，能用通俗易懂的文字给我讲个万能思路吗？">
              <span class="ai-starter-icon">📚</span>
              <span class="ai-starter-text">讲讲初中物理电学电路分析的通俗思路</span>
              <span class="ai-starter-arrow">›</span>
            </button>
          </div>
        </div>
      `;
      return;
    }

    body.innerHTML = msgs
      .map((m, idx) => {
        if (m.role === 'user') {
          return `
            <div class="ai-msg-row user">
              <div class="ai-msg-col">
                <div class="ai-msg-bubble">${esc(m.content)}</div>
              </div>
            </div>`;
        }
        const isLast = idx === msgs.length - 1;
        const isStreamingThis = isLast && ui.ai.sending;
        const innerHtml = m.content
          ? `${formatAiTextHtml(m.content)}${isStreamingThis ? '<span class="ai-stream-caret"></span>' : ''}`
          : `<span class="ai-typing-wave"><i class="ai-typing-dot"></i><i class="ai-typing-dot"></i><i class="ai-typing-dot"></i><span>${ui.ai.deepThink ? '蓝色大肥鱼深度推理中…' : '蓝色大肥鱼思考中…'}</span></span>`;
        const actionsHtml =
          m.content && !isStreamingThis
            ? `<div class="ai-msg-actions">
                 <button type="button" class="ai-msg-act-btn lg-tactile" data-ai-copy="${idx}">📋 复制</button>
                 ${isLast ? `<button type="button" class="ai-msg-act-btn lg-tactile" data-ai-regen="${idx}">↻ 重新生成</button>` : ''}
               </div>`
            : '';
        return `
          <div class="ai-msg-row assistant">
            <img class="ai-msg-avatar" src="icons/blue-fat-fish.png?v=2.7.1" alt="蓝色大肥鱼" />
            <div class="ai-msg-col">
              <div class="ai-msg-bubble" data-ai-bubble-idx="${idx}">${innerHtml}</div>
              ${actionsHtml}
            </div>
          </div>`;
      })
      .join('');
    body.scrollTop = body.scrollHeight;
  }

  async function openAiChatSheet() {
    loadAiHistory();
    renderAiStatusStrip();
    renderAiSessionBar();
    renderAiChatBody();
    openSheet('aiChatSheet');
    fx('tap');
    await refreshAiStatus();
  }

  async function sendAiPrompt(rawText) {
    const text = String(rawText || '').trim();
    if (!text || ui.ai.sending) return;
    if (!requireAuth('和蓝色大肥鱼聊天')) return;

    ui.ai.sending = true;
    const sendBtn = $('#aiSendBtn');
    if (sendBtn) sendBtn.disabled = true;

    ui.ai.messages.push({ role: 'user', content: text });
    ui.ai.messages.push({ role: 'assistant', content: '' });
    const replyIdx = ui.ai.messages.length - 1;
    saveAiHistory();
    renderAiSessionBar();
    renderAiChatBody();
    fx('send');

    const payloadMessages = ui.ai.messages.slice(0, replyIdx).slice(-14);
    try {
      const finalReply = await Cloud.streamAiChat({
        messages: payloadMessages,
        deepThink: ui.ai.deepThink,
        onMeta: (meta) => {
          if (meta && meta.quota) {
            ui.ai.status = {
              ...(ui.ai.status || {}),
              used_tokens: meta.quota.used_tokens,
              limit_tokens: meta.quota.limit_tokens,
              remaining_tokens: meta.quota.remaining_tokens,
              period: meta.quota.period,
              is_sub: meta.quota.is_sub,
            };
            renderAiStatusStrip();
          } else if (meta && meta.remainingTokens !== null && ui.ai.status) {
            ui.ai.status.remaining_tokens = Number(meta.remainingTokens);
            ui.ai.status.limit_tokens = Number(meta.limitTokens || ui.ai.status.limit_tokens);
            renderAiStatusStrip();
          }
        },
        onDelta: (_piece, fullText) => {
          ui.ai.messages[replyIdx].content = fullText;
          const bubble = document.querySelector(`[data-ai-bubble-idx="${replyIdx}"]`);
          if (bubble) {
            bubble.innerHTML = `${formatAiTextHtml(fullText)}<span class="ai-stream-caret"></span>`;
            const body = $('#aiChatBody');
            if (body) body.scrollTop = body.scrollHeight;
          }
        },
      });
      if (!finalReply) {
        ui.ai.messages[replyIdx].content = '刚才脑子打了个盹，你再发一次试试看呀～';
      }
      ui.ai.sending = false;
      renderAiChatBody();
      saveAiHistory();
      refreshAiStatus();
    } catch (err) {
      ui.ai.sending = false;
      ui.ai.messages.pop(); // 移除空气泡
      saveAiHistory();
      renderAiChatBody();
      fx('warn');
      if (err && err.code === 'QUOTA_EXCEEDED') {
        notifyToast(err.message, 'orange');
        setTimeout(() => openAiSubSheet(), 420);
      } else {
        notifyToast((err && err.message) || '发送失败，请稍后重试', 'orange');
      }
    } finally {
      ui.ai.sending = false;
      if (sendBtn) sendBtn.disabled = false;
    }
  }

  function clearAiCountdown() {
    if (ui.ai.countdownTimer) {
      clearInterval(ui.ai.countdownTimer);
      ui.ai.countdownTimer = 0;
    }
    if (ui.ai.pollTimer) {
      clearInterval(ui.ai.pollTimer);
      ui.ai.pollTimer = 0;
    }
  }

  function startAiOrderPoll() {
    if (ui.ai.pollTimer) {
      clearInterval(ui.ai.pollTimer);
      ui.ai.pollTimer = 0;
    }
    let busy = false;
    ui.ai.pollTimer = setInterval(async () => {
      const ord = ui.ai.activeOrder;
      const sheetOpen = $('#aiSubSheet')?.classList.contains('open');
      if (!ord || !sheetOpen) {
        if (!ord) clearAiCountdown();
        return;
      }
      if (busy) return;
      busy = true;
      try {
        const list = await Cloud.fetchMyPayOrders();
        if (!Array.isArray(list)) return;
        ui.ai.orders = list;
        const hit = list.find((o) => String(o.id) === String(ord.id));
        if (hit && hit.status === 'paid') {
          ui.ai.activeOrder = null;
          clearAiCountdown();
          fx('like');
          notifyToast('🎉 已自动识别到账！每日 100 万 tok + 3 会话 + 专属蓝标称号已激活', 'green');
          const me = getActiveUser();
          const [st] = await Promise.all([
            Cloud.fetchAiStatus().catch(() => null),
            me && Cloud.fetchProfile ? Cloud.fetchProfile(me.id).catch(() => null) : Promise.resolve(null),
            syncSocialData(true).catch(() => null),
          ]);
          if (st) ui.ai.status = st;
          renderAiSubBody();
          renderAiStatusStrip();
          renderAiSessionBar();
          renderProfile();
        } else if (hit && (hit.status === 'rejected' || hit.status === 'cancelled')) {
          ui.ai.activeOrder = null;
          clearAiCountdown();
          renderAiSubBody();
        }
      } catch {
      } finally {
        busy = false;
      }
    }, 4000);
  }

  function startAiOrderCountdown() {
    clearAiCountdown();
    const tick = () => {
      const ord = ui.ai.activeOrder;
      const el = $('#aiOrderCountdown');
      if (!ord || !el) return clearAiCountdown();
      const leftMs = new Date(ord.expires_at).getTime() - Date.now();
      if (leftMs <= 0) {
        el.textContent = '二维码已超时，请点击「重新生成收款码」继续付款';
        clearAiCountdown();
        return;
      }
      const sec = Math.floor(leftMs / 1000);
      const m = String(Math.floor(sec / 60)).padStart(2, '0');
      const s = String(sec % 60).padStart(2, '0');
      el.textContent = ord.is_dynamic_amount
        ? `⏱ 请在 ${m}:${s} 内精确付款 ¥${Number(ord.amount).toFixed(2)}（付款后 3~5 秒自动秒到账）`
        : `⏱ 请在 ${m}:${s} 内扫码并备注订单号付款`;
    };
    tick();
    ui.ai.countdownTimer = setInterval(tick, 1000);
    startAiOrderPoll();
  }

  function formatMoney(n) {
    const v = Number(n || 0);
    return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  }

  function renderAiSubBody() {
    const body = $('#aiSubBody');
    if (!body) return;
    const plans = ui.ai.plans.length ? ui.ai.plans : DEFAULT_AI_PLANS;
    const codes = ui.ai.codes || [];
    const st = ui.ai.status;
    const me = getActiveUser();
    const ord = ui.ai.activeOrder;

    const statusLine = !me
      ? '请先登录校园账号后订阅'
      : st && st.is_official
        ? `你的官方账号已内置超大日额度（每日 ${formatTok(st.limit_tokens)}）`
        : st && st.is_sub && st.expires_at
          ? `已开通 · 每日 100万 tok（有效期至 ${new Date(st.expires_at).toLocaleDateString('zh-CN')}，续费自动顺延）`
          : `免费版：每周一 0 点刷新 ${formatTok(st ? st.limit_tokens : 100000)} · 升级后立即享每天 100万 tok + 深度思考`;

    const hasGenericForChannel = (ch) =>
      codes.some((c) => c.channel === ch && Math.abs(Number(c.amount)) < 0.005);
    const hasChannelForAmount = (amt, ch) =>
      hasGenericForChannel(ch) || codes.some((c) => c.channel === ch && Math.abs(Number(c.amount) - Number(amt)) < 0.005);

    const plansHtml = plans
      .map((p) => {
        const selected = ui.ai.selectedPlanId === p.id;
        const hasWx = hasChannelForAmount(p.price_cny, 'wechat');
        const hasAli = hasChannelForAmount(p.price_cny, 'alipay');
        const noCodes = !hasWx && !hasAli;
        return `
          <div class="ai-plan-card ${selected ? 'active' : ''}" data-select-ai-plan="${esc(p.id)}">
            <div class="ai-plan-top">
              <div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <strong style="font-size:15.5px;color:var(--hig-text-1)">${esc(p.name)}</strong>
                  ${p.badge ? `<span class="ai-llm-tag">${esc(p.badge)}</span>` : ''}
                </div>
                <div style="font-size:12px;color:var(--hig-text-3);margin-top:4px;line-height:1.45">${esc(p.description || 'DeepSeek 大模型驱动（非普通聊天机器人）')}</div>
              </div>
              <div class="ai-plan-price tabular-nums">¥${formatMoney(p.price_cny)}</div>
            </div>
            ${
              selected
                ? noCodes
                  ? `<div style="margin-top:10px;padding:9px 11px;border-radius:12px;background:var(--hig-card-subtle);font-size:12px;color:var(--hig-text-3)">
                       暂未在后台上传 ¥${formatMoney(p.price_cny)} 对应收款码。管理员在桌面「纸飞机管理后台 → 订单与AI」上传微信/支付宝收款码后即可直接扫码开通！
                     </div>`
                  : `<div class="ai-channel-row">
                       <button type="button" class="friend-mini-btn ${hasWx ? 'primary' : 'muted'} lg-tactile" style="height:36px;background:${hasWx ? '#07C160' : ''}" data-create-order="${esc(p.id)}" data-channel="wechat" ${hasWx ? '' : 'disabled'}>${hasWx ? '💚 微信扫码开通' : '微信码未上架'}</button>
                       <button type="button" class="friend-mini-btn ${hasAli ? 'primary' : 'muted'} lg-tactile" style="height:36px;background:${hasAli ? '#1677FF' : ''}" data-create-order="${esc(p.id)}" data-channel="alipay" ${hasAli ? '' : 'disabled'}>${hasAli ? '💙 支付宝扫码开通' : '支付宝码未上架'}</button>
                     </div>`
                : ''
            }
          </div>`;
      })
      .join('');

    const exactAmtStr = ord ? Number(ord.amount).toFixed(2) : '';
    const discountCents = ord
      ? Number(
          ord.discount_cents != null
            ? ord.discount_cents
            : Math.max(0, Math.round((Number(ord.base_amount || ord.amount) - Number(ord.amount)) * 100))
        )
      : 0;
    const qrHtml = ord
      ? `
        <div class="ai-qr-panel" id="aiActiveOrderPanel">
          <div style="font-size:14px;font-weight:800;color:var(--hig-text-1)">
            ${ord.channel === 'wechat' ? '💚 微信' : '💙 支付宝'}扫码支付 · ${esc(ord.plan_name)}
          </div>
          ${
            ord.is_dynamic_amount
              ? `
                <div class="ai-exact-pay-box">
                  <div style="display:flex;align-items:baseline;justify-content:center;gap:8px;flex-wrap:wrap">
                    <span class="ai-exact-amt tabular-nums">¥${exactAmtStr}</span>
                    ${
                      discountCents > 0
                        ? `<span class="ai-discount-pill tabular-nums">随机立减 ¥${(discountCents / 100).toFixed(2)}</span>`
                        : ''
                    }
                    <button type="button" class="x-text-btn" data-copy-amount="${exactAmtStr}" style="font-size:12px;color:var(--hig-blue);min-height:24px;padding:0 6px">复制金额</button>
                  </div>
                  <div class="ai-exact-warn">⚠️ 扫码后请务必精确输入 <strong>${exactAmtStr}</strong> 元（多或少 1 分将无法自动秒到账）</div>
                </div>
              `
              : `
                <div style="margin-top:8px">
                  <span class="ai-order-code-box tabular-nums">
                    <span>实付 ¥${formatMoney(ord.amount)} · 订单号 ${esc(ord.code)}</span>
                    <button type="button" class="x-text-btn" data-copy-order="${esc(ord.code)}" style="font-size:12px;color:var(--hig-blue);min-height:24px;padding:0 6px">复制</button>
                  </span>
                </div>
                <div style="font-size:12px;color:var(--hig-text-2);margin-top:6px">付款时请务必在转账备注里填写订单号 <strong>${esc(ord.code)}</strong></div>
              `
          }
          <div class="ai-countdown-pill tabular-nums" id="aiOrderCountdown"></div>
          ${ord.qr_image ? `<img src="${esc(ord.qr_image)}" alt="收款码" />` : ''}
          ${
            ord.is_dynamic_amount
              ? `<div class="ai-autopoll-hint">⚡ 自动核销已开启：精确付款后无需操作，页面 3~5 秒内自动点亮订阅与蓝标（备查单号 ${esc(ord.code)}）</div>`
              : ''
          }
          <input class="field-input" id="aiPayerNoteInput" maxlength="40" placeholder="选填：你的微信/支付宝昵称（未秒到账时方便人工兜底核对）" style="margin:8px 0" />
          <div style="display:flex;gap:8px">
            <button type="button" class="friend-mini-btn muted lg-tactile" style="height:38px;flex:1" data-cancel-order="${ord.id}">取消订单</button>
            <button type="button" class="friend-mini-btn primary lg-tactile" style="height:38px;flex:1.6" data-claim-order="${ord.id}">${ord.is_dynamic_amount ? '已付款但未秒到？通知人工核单' : '✓ 我已付款，通知审核'}</button>
          </div>
        </div>`
      : '';

    const statusBadge = {
      open: { txt: '待确认', cls: 'orange' },
      paid: { txt: '已到账生效', cls: 'green' },
      rejected: { txt: '已驳回', cls: 'red' },
      cancelled: { txt: '已取消', cls: 'muted' },
    };

    const ordersHtml = (ui.ai.orders || []).length
      ? ui.ai.orders
          .map((o) => {
            const sb = statusBadge[o.status] || statusBadge.open;
            const stText = o.status === 'open' ? (o.claimed_at ? '已提交核单 · 等待站长确认' : '待付款') : sb.txt;
            return `
              <div class="setting-row" style="align-items:flex-start;flex-direction:column;gap:5px">
                <div style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <strong style="font-size:13.5px">${esc(o.plan_name || o.plan_id)} · ¥${formatMoney(o.amount)}</strong>
                  <span class="tabular-nums" style="font-size:11.5px;font-weight:700;color:var(--hig-${sb.cls === 'muted' ? 'text-4' : sb.cls})">${stText}</span>
                </div>
                <div style="font-size:11.8px;color:var(--hig-text-3)" class="tabular-nums">
                  订单号 ${esc(o.code)} · ${o.channel === 'wechat' ? '微信' : '支付宝'} · ${D.formatRelativeTime(new Date(o.created_at).getTime())}
                </div>
                ${o.reason ? `<div style="font-size:11.8px;color:var(--hig-text-2)">说明：${esc(o.reason)}</div>` : ''}
                ${
                  o.status === 'open' && !o.claimed_at
                    ? `<div style="display:flex;gap:8px;margin-top:2px">
                         <button type="button" class="friend-mini-btn soft lg-tactile" data-create-order="${esc(o.plan_id)}" data-channel="${esc(o.channel)}">继续付款</button>
                         <button type="button" class="friend-mini-btn muted lg-tactile" data-cancel-order="${o.id}">取消</button>
                       </div>`
                    : ''
                }
              </div>`;
          })
          .join('')
      : `<div class="setting-row"><div class="setting-sub">暂无订阅订单记录</div></div>`;

    body.innerHTML = `
      <div class="ai-welcome-box ai-sub-hero" style="padding:18px;margin-bottom:14px">
        <div style="display:flex;align-items:center;gap:12px;text-align:left">
          <img src="icons/blue-fat-fish.png?v=2.7.1" alt="蓝色大肥鱼" style="width:52px;height:52px;margin:0;flex-shrink:0" />
          <div style="min-width:0">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <strong style="font-size:16px">蓝色大肥鱼 · 大模型订阅</strong>
              <span class="ai-llm-tag">DeepSeek</span>
            </div>
            <div style="font-size:12px;color:#0284c7;font-weight:700;margin-top:3px">※ 真实大语言模型驱动，非普通聊天机器人（仅纯净文字聊天）</div>
            <div style="font-size:11.8px;color:var(--hig-text-3);margin-top:4px">${esc(statusLine)}</div>
          </div>
        </div>
        <div class="ai-perks-grid">
          <div class="ai-perk-item"><span>⚡</span><span>每天 100 万 tok（免费每周 10 万）</span></div>
          <div class="ai-perk-item"><span>💬</span><span>最多 3 个独立会话（免费单会话）</span></div>
          <div class="ai-perk-item"><span class="title-badge-icon blue-seal" style="margin:0;width:16px;height:16px">${ENTITLEMENT_CATALOG.ai_plus.svg}</span><span>赠送 X 风格专属蓝标称号</span></div>
          <div class="ai-perk-item"><span>🧠</span><span>解锁深度思考推理模式</span></div>
        </div>
      </div>

      <div class="ai-plan-list">${plansHtml}</div>
      ${qrHtml}

      <div class="settings-group-title" style="margin-top:16px">我的订阅订单</div>
      <div class="settings-group" style="margin-bottom:16px">${ordersHtml}</div>
    `;

    if (ord) startAiOrderCountdown();
  }

  async function openAiSubSheet() {
    if (!requireAuth('订阅蓝色大肥鱼大模型')) return;
    openSheet('aiSubSheet');
    renderAiSubBody();
    try {
      const [st, plans, codes, orders] = await Promise.all([
        Cloud.fetchAiStatus(),
        Cloud.fetchPayPlans(),
        Cloud.fetchPayCodes(),
        Cloud.fetchMyPayOrders(),
      ]);
      if (st) ui.ai.status = st;
      if (plans && plans.length) ui.ai.plans = plans;
      ui.ai.codes = codes || [];
      ui.ai.orders = orders || [];
      renderAiSubBody();
    } catch {}
  }

  // ─── 二级页 4：X 风格全校实时搜索（固定顶栏不重绘，支持搜帖 + 搜同学） ──
  function openSearchSheet() {
    const inp = $('#searchInput');
    if (inp) inp.value = ui.searchQuery || '';
    renderSearchSheet();
    openSheet('searchSheet');
    setTimeout(() => $('#searchInput')?.focus(), 220);
  }

  function renderSearchSheet() {
    const q = ui.searchQuery.trim().toLowerCase();
    const clearBtn = $('#clearSearchInputBtn');
    if (clearBtn) clearBtn.classList.toggle('hidden', !q);

    const reportedSet = new Set(appState.reportedIds || []);
    const me = getActiveUser();
    const matchedUsers = q
      ? social.profiles
          .filter((u) => {
            if (isUserBlocked(u.id)) return false;
            if (me && u.id === me.id) return false;
            const hay = `${u.nickname || ''} ${u.college || ''} ${u.bio || ''}`.toLowerCase();
            return hay.includes(q);
          })
          .slice(0, 6)
      : [];

    const matches = q
      ? appState.posts.filter((p) => {
          if (reportedSet.has(p.id) || isUserBlocked(p.authorId)) return false;
          const blob = [
            p.content,
            p.author,
            p.college,
            ...(p.tags || []),
            p.meta?.itemName,
            p.meta?.location,
            p.meta?.from,
            p.meta?.to,
            p.meta?.target,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return blob.includes(q);
        })
      : [];

    const usersBlock = matchedUsers.length
      ? `<div class="friends-section-title" style="margin-top:0"><span>相关同学 (${matchedUsers.length})</span></div>
         <div style="margin-bottom:12px">${matchedUsers.map((u) => renderFriendCardRow(u, 'discover')).join('')}</div>`
      : '';

    $('#searchSheetBody').innerHTML = !q
      ? `<div style="font-size:12.5px;font-weight:600;color:var(--hig-text-3);margin-bottom:8px;">子华 × 三彩大家都在搜</div>
         <div class="hot-grid">
           ${D.HOT_SEARCHES.map((w) => `<button type="button" class="filter-chip lg-tactile" data-hot-word="${esc(w)}">${esc(w)}</button>`).join('')}
         </div>`
      : matchedUsers.length || matches.length
      ? `${usersBlock}
         ${
           matches.length
             ? `<div style="font-size:12px;color:var(--hig-text-3);margin-bottom:10px;">找到 ${matches.length} 条相关动态</div>
                <div class="feed-list x-timeline" style="margin:0 -16px;padding-bottom:8px">${matches.map((p) => renderPostCard(p)).join('')}</div>`
             : ''
         }`
      : `<div class="empty-box">未找到包含「${esc(ui.searchQuery)}」的同学或动态，换个关键词试试吧。</div>`;
  }

  // ─── SHEET 5：校园个人账号登录 / 注册 ──────────────────────
  function openAuthSheet(mode = 'login') {
    ui.authMode = mode;
    renderAuthSheet();
    openSheet('authSheet');
  }

  function renderAuthSheet() {
    const isReg = ui.authMode === 'register';
    const isPhone = ui.authChannel === 'phone';
    $('#authSheetBody').innerHTML = `
      <div class="school-auth-pill-wrap">
        <div class="school-auth-pill">
          <span class="school-emblem-pair">
            <img src="icons/school-zihua.png" alt="子华" width="20" height="20" />
            <span class="emblem-x">×</span>
            <img src="icons/school-sancai.png" alt="三彩" width="20" height="20" />
          </span>
          <span>纸飞机 · 子华 × 三彩联校社区</span>
        </div>
      </div>
      <div class="hub-segment-wrap" style="padding: 0 0 12px;">
        <div class="lg-tabs hub-segment" id="authModeTabs">
          <button type="button" class="lg-tab ${!isReg ? 'active' : ''}" data-auth-mode="login">登录账号</button>
          <button type="button" class="lg-tab ${isReg ? 'active' : ''}" data-auth-mode="register">注册新账号</button>
        </div>
      </div>

      <div class="field-card">
        <div class="auth-channel-row">
          <span class="field-label" style="margin-bottom:0">账号方式</span>
          <div class="auth-channel-pills">
            <button type="button" class="filter-chip lg-tactile ${isPhone ? 'active' : ''}" data-auth-channel="phone">📱 手机号</button>
            <button type="button" class="filter-chip lg-tactile ${!isPhone ? 'active' : ''}" data-auth-channel="email">✉️ 邮箱</button>
          </div>
        </div>

        ${
          isPhone
            ? `
          <label class="field-label">手机号码</label>
          <div class="phone-input-row">
            <span class="phone-prefix tabular-nums">+86</span>
            <input class="field-input tabular-nums" id="authAccountInput" type="tel" inputmode="numeric" maxlength="11" placeholder="输入 11 位中国大陆手机号" autocomplete="tel" />
          </div>`
            : `
          <label class="field-label">邮箱地址</label>
          <input class="field-input" id="authAccountInput" type="email" placeholder="输入邮箱地址（如 you@school.edu.cn）" autocomplete="email" style="margin-bottom:10px" />`
        }

        <label class="field-label">登录密码</label>
        <input class="field-input" id="authPassInput" type="password" placeholder="至少 6 位密码" autocomplete="${isReg ? 'new-password' : 'current-password'}" style="margin-bottom:${isReg ? '10px' : '4px'}" />

        ${
          isReg
            ? `
          <label class="field-label">昵称</label>
          <input class="field-input" id="authNickInput" placeholder="如：小陈 / 晚风" style="margin-bottom:10px" />
          <label class="field-label">所属学校（发帖自动亮出对应校徽）</label>
          <div class="school-picker-grid">
            <button type="button" class="school-pick-btn lg-tactile ${ui.authSchool === '子华中学' ? 'active' : ''}" data-auth-school="子华中学">
              <img src="icons/school-zihua.png" alt="" width="16" height="16" />子华中学
            </button>
            <button type="button" class="school-pick-btn lg-tactile ${ui.authSchool === '三彩实验' ? 'active' : ''}" data-auth-school="三彩实验">
              <img src="icons/school-sancai.png" alt="" width="16" height="16" />三彩实验
            </button>
            <button type="button" class="school-pick-btn lg-tactile ${ui.authSchool === '其他学校' ? 'active' : ''}" data-auth-school="其他学校">
              其他学校
            </button>
          </div>
          <label class="field-label">年级与班级（可选）</label>
          <input class="field-input" id="authCollegeInput" placeholder="如：八年级 · 3班 / 九年级 / 校友" />
        `
            : ''
        }
      </div>

      <button type="button" class="cta-chip blue lg-tactile" id="authSubmitBtn" style="width:100%;justify-content:center;min-height:46px;font-size:15px">
        ${isReg ? (isPhone ? '手机号注册并登录' : '邮箱注册并登录') : '立即登录'}
      </button>
      <p style="text-align:center;font-size:12px;color:var(--hig-text-4);margin-top:10px;">
        支持手机号或邮箱双通道注册登录，跨设备自动同步你的发帖与资料
      </p>
    `;
    LG.bindTabs($('#authSheetBody'));
    requestAnimationFrame(() => LG.syncTabGroup($('#authModeTabs')));
  }

  // ─── SHEET 6：编辑个人资料（自定义头像、配色、签名与权益称号装配） ─
  function renderEditProfileSheet(me, gradeVal) {
    const previewUrl = (ui.editAvatarFile && ui.editAvatarFile.dataUrl) || ui.editAvatarUrl || '';
    const unlockedIds = Array.isArray(me.entitlements) ? me.entitlements : [];
    const entitlementHtml = unlockedIds.length
      ? `<div class="entitlement-list">
          ${unlockedIds
            .map((tid) => {
              const info = ENTITLEMENT_CATALOG[tid];
              if (!info) return '';
              const equipped = ui.editEquippedTitle === tid;
              return `
                <div class="entitlement-card ${equipped ? 'equipped' : ''}">
                  <div class="entitlement-left">
                    <span class="title-badge-icon lg" style="margin:0">${info.svg}</span>
                    <div style="min-width:0">
                      <div class="entitlement-name">${esc(info.fullTitle)} <span class="verified-chip" style="font-size:10px;padding:1px 6px">已解锁</span></div>
                      <div class="entitlement-desc">${esc(info.desc)}</div>
                    </div>
                  </div>
                  <button type="button" class="friend-mini-btn ${equipped ? 'muted' : 'primary'} lg-tactile" data-equip-title="${esc(tid)}">
                    ${equipped ? '卸下' : '装配'}
                  </button>
                </div>`;
            })
            .join('')}
        </div>`
      : `<div style="font-size:12.5px;color:var(--hig-text-3);line-height:1.55;padding:6px 2px">
           暂无已解锁权益称号。拥有官方认证等权益后，可在此自由装配到昵称右侧（如 X 认证蓝标）。
         </div>`;

    $('#editProfileSheetBody').innerHTML = `
      <div class="field-card">
        <label class="field-label">自定义头像（支持相册选图并自动居中裁剪）</label>
        <div class="avatar-editor-row">
          <label class="avatar-editor-preview" style="background:${esc(ui.editAvatarBg || me.avatarBg)}" for="editAvatarInput">
            ${renderAvatarInner(previewUrl, me.avatarText)}
            <span class="avatar-editor-cam">更换</span>
          </label>
          <input type="file" id="editAvatarInput" accept="image/*" style="display:none" />
          <div class="avatar-editor-actions">
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <label for="editAvatarInput" class="friend-mini-btn primary lg-tactile" style="cursor:pointer">📷 上传头像</label>
              ${previewUrl ? `<button type="button" class="friend-mini-btn muted lg-tactile" id="clearCustomAvatarBtn">恢复文字头像</button>` : ''}
            </div>
            <span style="font-size:11.5px;color:var(--hig-text-3)">自动压缩为 256×256 高清圆头像，点右上角「保存」生效</span>
          </div>
        </div>

        <label class="field-label">默认文字头像配色</label>
        <div class="color-swatch-row">
          ${AVATAR_COLORS.map(
            (c) =>
              `<button type="button" class="color-swatch ${ui.editAvatarBg === c ? 'active' : ''}" data-pick-avatar-bg="${c}" style="background:${c}" aria-label="头像配色"></button>`
          ).join('')}
        </div>
        <label class="field-label">个人昵称</label>
        <input class="field-input" id="editNickInput" value="${esc(me.name)}" placeholder="输入昵称" style="margin-bottom:10px" />
        ${
          me.isOfficial
            ? `<div class="official-compose-banner" style="margin-bottom:10px">
                 <span class="title-badge-icon lg" style="margin:0">${ENTITLEMENT_CATALOG.official.svg}</span>
                 <div>
                   <div style="font-size:13px;font-weight:700;color:var(--hig-text-1)">官方认证账户 · 免校区分区绑定</div>
                   <div style="font-size:11.5px;color:var(--hig-text-3);margin-top:2px">无需选择单校校徽，你的所有公开发帖自动作为全站官方内容展示。</div>
                 </div>
               </div>`
            : `<label class="field-label">所属学校（发帖亮出对应小校徽）</label>
               <div class="school-picker-grid">
                 <button type="button" class="school-pick-btn lg-tactile ${ui.editSchool === '子华中学' ? 'active' : ''}" data-edit-school="子华中学">
                   <img src="icons/school-zihua.png" alt="" width="16" height="16" />子华中学
                 </button>
                 <button type="button" class="school-pick-btn lg-tactile ${ui.editSchool === '三彩实验' ? 'active' : ''}" data-edit-school="三彩实验">
                   <img src="icons/school-sancai.png" alt="" width="16" height="16" />三彩实验
                 </button>
                 <button type="button" class="school-pick-btn lg-tactile ${ui.editSchool === '其他学校' ? 'active' : ''}" data-edit-school="其他学校">
                   其他学校
                 </button>
               </div>
               <label class="field-label">年级与班级（可选）</label>
               <input class="field-input" id="editCollegeInput" value="${esc(gradeVal)}" placeholder="如：八年级 · 3班 / 九年级" style="margin-bottom:10px" />`
        }
        <label class="field-label">个性签名（展示在你的主页与好友列表）</label>
        <input class="field-input" id="editBioInput" value="${esc(me.bio || '')}" maxlength="80" placeholder="写一句介绍一下自己吧～" />
      </div>

      <div class="field-card" style="margin-top:12px">
        <label class="field-label">我的权益与称号（装配后展示在昵称右侧）</label>
        ${entitlementHtml}
      </div>
    `;
  }

  function openEditProfileSheet() {
    const me = getActiveUser();
    if (!me) return openAuthSheet('login');
    const parsed = parseSchoolCollege(me.college);
    ui.editSchool = parsed.school;
    ui.editAvatarBg = me.avatarBg || '#007AFF';
    ui.editAvatarUrl = me.avatarUrl || '';
    ui.editAvatarFile = null;
    ui.editEquippedTitle = me.equippedTitle || '';
    renderEditProfileSheet(me, parsed.grade);
    openSheet('editProfileSheet');
  }

  const ANN_CACHE_KEY = 'campus_wall_ann_cache_v1';

  function renderAnnouncementBar(ann) {
    const pulseEl = $('#pulseStrip');
    if (!pulseEl) return;
    if (ann && ann.enabled && ann.text) {
      pulseEl.style.display = '';
      pulseEl.innerHTML = `
        <div class="pulse-card" style="width:100%;justify-content:flex-start;">
          <span class="pulse-tag blue">${esc(ann.tag || '官方公告')}</span>
          <span>${esc(ann.text)}</span>
        </div>`;
    } else {
      pulseEl.innerHTML = '';
      pulseEl.style.display = 'none';
    }
  }

  function hydrateCachedAnnouncement() {
    if (IN_SHOWCASE) return;
    try {
      const cached = JSON.parse(localStorage.getItem(ANN_CACHE_KEY) || 'null');
      if (cached) {
        ui.cachedAnnouncement = cached.enabled && cached.text ? cached : null;
        renderAnnouncementBar(cached);
      }
    } catch {}
  }

  async function syncAnnouncement() {
    if (IN_SHOWCASE || !Cloud || !Cloud.fetchAnnouncement) return;
    const ann = await Cloud.fetchAnnouncement();
    ui.cachedAnnouncement = ann && ann.enabled && ann.text ? ann : null;
    try {
      localStorage.setItem(ANN_CACHE_KEY, JSON.stringify(ann || { enabled: false }));
    } catch {}
    renderAnnouncementBar(ann);
  }

  // ─── v2.11 实时新消息弹窗 + 提示音震动 + 后台系统通知栏（安卓原生 / Web PWA）───
  const alertState = {
    uid: '',
    initialized: false,
    seenMsgIds: new Set(),
    seenNotifIds: new Set(),
    bannerTimer: 0,
    activeTarget: null,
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
    if (alertState.bannerTimer) {
      clearTimeout(alertState.bannerTimer);
      alertState.bannerTimer = 0;
    }
  }

  function showForegroundBanner({ title, body, tag = '刚刚', avatarText = '✈', avatarUrl = '', avatarBg = '', target = null }) {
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

    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    fx('notify');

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
        switchTab('messages');
        ui.messagesSub = 'notifications';
        renderMessages();
      }
      return;
    }
    if (target.kind === 'ai_sub') {
      openAiSubSheet();
    }
  }

  function deliverIncomingAlert({ title, body, tag, avatarText, avatarUrl, avatarBg, target, forceBoth = false }) {
    const prefs = appState.preferences || {};
    const allowBanner = prefs.msgBanner !== false;
    const allowBgSys = prefs.bgSystemNotify !== false;
    const isVisible = document.visibilityState === 'visible';

    if (isVisible) {
      if (allowBanner) {
        showForegroundBanner({ title, body, tag, avatarText, avatarUrl, avatarBg, target });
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

    // 首次登录/首次同步：静默建立基线，绝不把历史消息刷屏弹窗
    if (!alertState.initialized || alertState.uid !== me.id) {
      alertState.uid = me.id;
      alertState.seenMsgIds = new Set(incomingMsgs.map((m) => String(m.id)));
      alertState.seenNotifIds = new Set(allNotifs.map((n) => String(n.id)));
      alertState.initialized = true;
      return;
    }

    // 1. 检测全新未读私信
    const newMsgs = incomingMsgs.filter((m) => !m.is_read && !alertState.seenMsgIds.has(String(m.id)));
    incomingMsgs.forEach((m) => alertState.seenMsgIds.add(String(m.id)));

    if (newMsgs.length) {
      const latest = newMsgs[newMsgs.length - 1];
      const u = resolveUserProfile(latest.sender_id);
      const preview =
        latest.msg_type === 'poke'
          ? '👉 戳了戳你，快来看看～'
          : latest.msg_type === 'game_invite'
            ? '🎮 邀请你一起玩《断链》！'
            : latest.msg_type === 'post_share'
              ? '📎 转发了一条校园动态给你'
              : String(latest.content || '发来一条新私信');

      const lookingAtSameChat =
        document.visibilityState === 'visible' &&
        ui.activeSheet === 'chatSheet' &&
        ui.activeChatId === `u_${latest.sender_id}`;

      if (lookingAtSameChat) {
        if (appState.preferences.msgBanner !== false) fx('tap');
      } else {
        deliverIncomingAlert({
          title: u.nickname || '校园同学',
          body: newMsgs.length > 1 ? `[${newMsgs.length}条新私信] ${preview}` : preview,
          tag: '新私信',
          avatarText: (u.nickname || '同').slice(0, 1),
          avatarUrl: u.avatar_url || '',
          avatarBg: u.avatar_bg || '#007AFF',
          target: { kind: 'chat', peerId: latest.sender_id },
        });
      }
      return;
    }

    // 2. 检测全新未读通知（好友申请 / 评论 / 点赞 / 订阅蓝标到账）
    const newNotifs = allNotifs.filter((n) => n.unread && !alertState.seenNotifIds.has(String(n.id)));
    allNotifs.forEach((n) => alertState.seenNotifIds.add(String(n.id)));

    if (newNotifs.length) {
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

  async function syncSocialData() {
    if (IN_SHOWCASE || !Cloud || !Cloud.getConfig().enabled) return;
    try {
      const profiles = await Cloud.fetchProfiles(80).catch(() => []);
      if (Array.isArray(profiles) && profiles.length) {
        social.profiles = profiles;
        social.profileMap = {};
        profiles.forEach((p) => {
          social.profileMap[p.id] = p;
        });
        syncHeaderAvatar();
      }
      const me = getActiveUser();
      if (!me) {
        social.friendships = [];
        social.messages = [];
        alertState.initialized = false;
        alertState.uid = '';
        updateUnreadBadge();
        return;
      }

      if (appState.preferences.showOnline !== false) Cloud.touchPresence();
      const [friendships, cloudMsgs, myPayOrders] = await Promise.all([
        Cloud.fetchFriendships().catch(() => []),
        Cloud.fetchMessages(260).catch(() => []),
        Cloud.fetchMyPayOrders ? Cloud.fetchMyPayOrders().catch(() => []) : Promise.resolve([]),
      ]);
      if (Array.isArray(myPayOrders)) ui.ai.orders = myPayOrders;
      social.friendships = friendships;
      social.messages = cloudMsgs;

      const byPeer = new Map();
      cloudMsgs.forEach((m) => {
        const peerId = m.sender_id === me.id ? m.receiver_id : m.sender_id;
        if (!byPeer.has(peerId)) byPeer.set(peerId, []);
        byPeer.get(peerId).push(m);
      });

      const mergedChats = [];
      byPeer.forEach((msgs, peerId) => {
        const u = resolveUserProfile(peerId);
        const unread = msgs.filter((m) => m.receiver_id === me.id && !m.is_read).length;
        const lastCtx = msgs[msgs.length - 1]?.context_badge || '好友私聊';
        mergedChats.push({
          id: `u_${peerId}`,
          peerId,
          peerName: u.nickname || '校园同学',
          peerCollege: u.college || '子华×三彩同学',
          avatarBg: u.avatar_bg || '#007AFF',
          avatarText: (u.nickname || '同').slice(0, 1),
          unread: ui.activeSheet === 'chatSheet' && ui.activeChatId === `u_${peerId}` ? 0 : unread,
          contextBadge: lastCtx,
          lastTs: new Date(msgs[msgs.length - 1].created_at).getTime() || 0,
          messages: msgs.map((m) => ({
            id: m.id,
            from: m.sender_id === me.id ? 'me' : 'peer',
            text: m.content,
            time: formatClockHHMM(m.created_at),
            msgType: m.msg_type || 'text',
            postId: m.post_id || '',
          })),
        });
      });
      mergedChats.sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0));
      const mergedIds = new Set(mergedChats.map((c) => c.id));
      appState.chats.forEach((old) => {
        if (!mergedIds.has(old.id) && old.peerId) mergedChats.push(old);
      });
      appState.chats = mergedChats;
      save();
      detectAndAlertNewActivity(me, cloudMsgs);
      updateUnreadBadge();
      if (ui.activeTab === 'messages') renderMessages();
      if (ui.activeTab === 'feed') renderFeed();
      if (ui.activeTab === 'profile') renderProfile();
      if (ui.activeSheet === 'chatSheet' && ui.activeChatId) {
        const curChat = appState.chats.find((c) => c.id === ui.activeChatId);
        if (curChat) renderChatMessages(curChat);
      }
      if (ui.activeSheet === 'userProfileSheet' && ui.viewingUserId) {
        renderUserProfileSheet(ui.viewingUserId);
      }
    } catch {}
  }

  async function syncCloudConfig() {
    if (IN_SHOWCASE || !Cloud || !Cloud.getConfig().enabled) return;
    try {
      const [words, rel] = await Promise.all([
        Cloud.fetchSensitiveWords ? Cloud.fetchSensitiveWords() : Promise.resolve([]),
        Cloud.fetchAppRelease ? Cloud.fetchAppRelease() : Promise.resolve(null),
      ]);
      if (words && words.length && Mod && Mod.setCustomWords) {
        Mod.setCustomWords(words);
      }
      if (rel && rel.latestVersion) {
        ui.latestRelease = rel;
        maybePromptUpdate(rel, false);
      }
    } catch {}
  }

  function showUpdatePill(text) {
    const wrap = $('#updatePillWrap');
    const txt = $('#updatePillText');
    if (!wrap || !txt) return;
    txt.textContent = text;
    wrap.hidden = false;
    wrap.classList.remove('hidden');
  }

  function hideUpdatePill() {
    const wrap = $('#updatePillWrap');
    if (!wrap) return;
    wrap.hidden = true;
    wrap.classList.add('hidden');
  }

  function openUpdateModal(rel) {
    const modal = $('#updateModal');
    if (!modal || !rel) return;
    const isForce = Boolean(rel.forceUpdate && rel.minVersion && compareVersions(APP_VERSION, rel.minVersion) < 0);
    $('#updateModalTitle').textContent = `发现纸飞机 v${rel.latestVersion}`;
    $('#updateModalSub').textContent = `当前 v${APP_VERSION} → 最新 v${rel.latestVersion}`;
    $('#updateModalNotes').textContent = rel.notes || '包含交互动画打磨、网络加速优化与问题修复，推荐立即更新。';
    const laterBtn = $('#updateLaterBtn');
    if (laterBtn) laterBtn.style.display = isForce ? 'none' : '';
    $('#updateNowBtn').textContent = IS_CAPACITOR ? '下载最新安卓安装包' : '立即热更新刷新';
    modal.hidden = false;
    modal.classList.remove('hidden');
  }

  function closeUpdateModal() {
    const modal = $('#updateModal');
    if (!modal) return;
    modal.hidden = true;
    modal.classList.add('hidden');
  }

  function maybePromptUpdate(rel, manual = false) {
    if (!rel || !rel.latestVersion) {
      if (manual) notifyToast(`当前已是最新版本 v${APP_VERSION}`, 'green');
      return;
    }
    const hasNewer = compareVersions(rel.latestVersion, APP_VERSION) > 0;
    if (!hasNewer) {
      if (manual) notifyToast(`当前已是最新版本 v${APP_VERSION}`, 'green');
      return;
    }
    const isForce = Boolean(rel.forceUpdate && rel.minVersion && compareVersions(APP_VERSION, rel.minVersion) < 0);
    if (manual || isForce) {
      openUpdateModal(rel);
      return;
    }
    const dismissedVer = sessionStorage.getItem('campus_dismissed_ver');
    if (dismissedVer === rel.latestVersion) return;
    showUpdatePill(`发现新版 v${rel.latestVersion} · 点击查看更新`);
  }

  async function applyAppUpdate() {
    const rel = ui.latestRelease;
    if (IS_CAPACITOR) {
      const targetUrl =
        (rel && rel.apkUrl) ||
        'https://github.com/lianyingxue37-coder/campus-wall-mobile/releases/latest/download/CampusWall-Android.apk';
      closeUpdateModal();
      hideUpdatePill();
      notifyToast('正在打开新版安装包下载…', 'blue');
      window.open(targetUrl, '_blank', 'noopener');
      return;
    }
    // 网页版 / iPhone PWA：清理旧 Service Worker 缓存并秒切最新线上版本
    notifyToast('正在热更新至最新版…', 'blue');
    try {
      if (ui.swWaitingWorker) {
        ui.swWaitingWorker.postMessage({ type: 'SKIP_WAITING' });
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {}
    setTimeout(() => {
      location.reload();
    }, 260);
  }

  async function syncFromCloud(silent = false) {
    if (IN_SHOWCASE || !Cloud || !Cloud.getConfig().enabled) return false;
    try {
      const [cloudPosts] = await Promise.all([Cloud.fetchPosts(), syncAnnouncement(), syncSocialData()]);
      ui.cloudSyncingFirst = false;
      ui.lastCloudSyncAt = Date.now();
      const prevMap = new Map(appState.posts.map((p) => [p.id, p]));
      const nextPosts = cloudPosts.map((cp) => {
        const old = prevMap.get(cp.id);
        return old ? { ...cp, liked: Boolean(old.liked), bookmarked: Boolean(old.bookmarked) } : cp;
      });
      const changed = nextPosts.length !== appState.posts.length || (nextPosts[0] && appState.posts[0] && nextPosts[0].id !== appState.posts[0].id);
      if (changed) ui.feedAnimateNext = true;
      appState.posts = nextPosts;
      save();
      refreshCurrentTab();
      tryOpenPendingDeepLink();
      if (!silent) notifyToast('校园动态已同步', 'green');
      return true;
    } catch (err) {
      ui.cloudSyncingFirst = false;
      if (appState.posts.length === 0) refreshCurrentTab();
      if (!silent) notifyToast(`同步失败：${err.message}`, 'orange');
      return false;
    }
  }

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
    if (gamePrefetched || IN_SHOWCASE) return;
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

  function tryOpenPendingDeepLink() {
    const targetId = ui.pendingDeepLinkPostId;
    if (!targetId) return;
    if (appState.posts.some((p) => p.id === targetId)) {
      ui.pendingDeepLinkPostId = null;
      openDetailSheet(targetId);
      try {
        history.replaceState(null, '', `${location.pathname}${location.search}`);
      } catch {}
    }
  }

  function syncOfflineBanner() {
    const el = $('#offlineBanner');
    if (!el) return;
    const isOnline = navigator.onLine !== false;
    el.hidden = isOnline;
    el.classList.toggle('hidden', isOnline);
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
    LG.wake();
  }

  function closeGameWindow() {
    const modal = $('#gameModal');
    const iframe = $('#gameIframe');
    if (!modal || !iframe) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    if (document.fullscreenElement === modal && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    setTimeout(() => {
      if (!modal.classList.contains('open')) iframe.src = 'about:blank';
    }, 320);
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
  }

  // ─── 帖子业务动作处理 ──────────────────────────────────────
  function handleAction(action, postId, targetEl) {
    const post = appState.posts.find((p) => p.id === postId);
    if (!post) return;

    if (action === 'like') {
      post.liked = !post.liked;
      post.likes = Math.max(0, post.likes + (post.liked ? 1 : -1));
      if (post.liked) {
        fx('like');
        spawnHeartSparks(targetEl, '#FF2D55');
      } else {
        fx('tap');
      }
      save();
      refreshCurrentTab();
      if (post.liked) {
        const freshBtn = document.querySelector(`[data-action="like"][data-id="${CSS.escape ? CSS.escape(post.id) : post.id}"]`);
        if (freshBtn) {
          freshBtn.classList.add('like-pop');
          setTimeout(() => freshBtn.classList.remove('like-pop'), 440);
        }
      }
      if (Cloud && Cloud.getConfig().enabled) {
        Cloud.updatePostInteraction(post.id, { likes_count: post.likes }).catch(() => {});
      }
      if (post.liked) notifyToast('已赞 · 为同学助力', 'pink');
      return;
    }

    if (action === 'bookmark') {
      post.bookmarked = !post.bookmarked;
      fx(post.bookmarked ? 'like' : 'tap');
      save();
      refreshCurrentTab();
      notifyToast(post.bookmarked ? '已加入我的收藏' : '已取消收藏', 'orange');
      return;
    }

    if (action === 'hug') {
      post.meta.hugged = !post.meta.hugged;
      post.meta.hugs = (post.meta.hugs || 0) + (post.meta.hugged ? 1 : -1);
      fx(post.meta.hugged ? 'like' : 'tap');
      save();
      refreshCurrentTab();
      if (post.meta.hugged) notifyToast('已向树洞送出隔空抱抱', 'purple');
      return;
    }

    if (action === 'vote') {
      const optId = targetEl.dataset.opt;
      if (post.meta.votedOptionId) {
        notifyToast('你已经参与过该投票啦', 'blue');
        return;
      }
      const opt = post.meta.options.find((o) => o.id === optId);
      if (!opt) return;
      opt.votes += 1;
      post.meta.votedOptionId = optId;
      save();
      refreshCurrentTab();
      if (Cloud && Cloud.getConfig().enabled) {
        const cleanMeta = { ...post.meta };
        delete cleanMeta.votedOptionId;
        Cloud.updatePostInteraction(post.id, { meta: cleanMeta }).catch(() => {});
      }
      notifyToast(`投票成功：${opt.label.slice(0, 12)}`, 'blue');
      return;
    }

    if (action === 'carpool') {
      if (!requireAuth('申请拼车')) return;
      if (post.meta.joined) {
        post.meta.joined = false;
        post.meta.takenSeats = Math.max(1, post.meta.takenSeats - 1);
        notifyToast('已退出该拼车行程', 'orange');
      } else if (post.meta.takenSeats < post.meta.totalSeats) {
        post.meta.joined = true;
        post.meta.takenSeats += 1;
        openOrCreateChat(
          post.author,
          post.college,
          post.avatarBg,
          post.avatarText,
          `拼车 · ${post.meta.from} → ${post.meta.to} (${post.meta.departTime})`,
          `同学你好，我已加入你的拼车行程（${post.meta.departTime}），届时提前联系～`,
          false,
          post.isAnonymous ? '' : post.authorId
        );
        notifyToast(`已上车！已在「消息」建立联系会话`, 'green');
      }
      save();
      refreshCurrentTab();
      if (Cloud && Cloud.getConfig().enabled) {
        const cleanMeta = { ...post.meta };
        delete cleanMeta.joined;
        Cloud.updatePostInteraction(post.id, { meta: cleanMeta }).catch(() => {});
      }
      return;
    }

    if (action === 'toggle-sold') {
      post.meta.sold = !post.meta.sold;
      save();
      refreshCurrentTab();
      if (Cloud && Cloud.getConfig().enabled) {
        Cloud.updatePostInteraction(post.id, { meta: post.meta }).catch(() => {});
      }
      notifyToast(post.meta.sold ? '已标记为「已出」' : '已重新上架该闲置', 'green');
      return;
    }

    if (action === 'toggle-resolved') {
      post.meta.resolved = !post.meta.resolved;
      save();
      refreshCurrentTab();
      if (Cloud && Cloud.getConfig().enabled) {
        Cloud.updatePostInteraction(post.id, { meta: post.meta }).catch(() => {});
      }
      notifyToast(post.meta.resolved ? '已标记为「已找回」' : '已重新开启招领状态', 'green');
      return;
    }

    if (action === 'inquire') {
      if (!requireAuth('发起私信')) return;
      openOrCreateChat(
        post.author,
        post.college,
        post.avatarBg,
        post.avatarText,
        `闲置 · ¥${post.meta.price} ${post.content.slice(0, 18)}...`,
        `同学你好！我在纸飞机看到你出的闲置（¥${post.meta.price}），请问还在吗？`,
        true,
        post.isAnonymous ? '' : post.authorId
      );
      return;
    }

    if (action === 'claim') {
      if (!requireAuth('联系认领')) return;
      openOrCreateChat(
        post.author,
        post.college,
        post.avatarBg,
        post.avatarText,
        `失物招领 · ${post.meta.itemName}`,
        `同学你好！关于你在「${post.meta.location}」发布的「${post.meta.itemName}」，我想核对认领一下～`,
        true,
        post.isAnonymous ? '' : post.authorId
      );
      return;
    }

    if (action === 'share') {
      openForwardSheet(post.id);
      return;
    }

    if (action === 'edit-post') {
      openEditPostSheet(post.id);
      return;
    }

    if (action === 'delete') {
      appState.posts = appState.posts.filter((p) => p.id !== postId);
      save();
      if (Cloud && Cloud.getConfig().enabled) {
        Cloud.deletePost(postId).catch(() => {});
      }
      if (ui.activeSheet === 'detailSheet' && ui.detailPostId === postId) closeAllSheets();
      refreshCurrentTab();
      notifyToast('已删除该条发布', 'orange');
      return;
    }

    if (action === 'unreport') {
      appState.reportedIds = appState.reportedIds.filter((id) => id !== postId);
      save();
      refreshCurrentTab();
      notifyToast('已恢复显示该帖子', 'blue');
      return;
    }

    if (action === 'detail') {
      openDetailSheet(postId);
    }
  }

  // ─── 官网展示舞台 postMessage 演示桥（仅 iframe 内监听） ───
  function bindShowcaseBridge() {
    window.addEventListener('message', (e) => {
      const msg = e.data;
      if (!msg || msg.source !== 'campus-landing') return;
      if (msg.cmd === 'theme') {
        setTheme(msg.value, true);
      } else if (msg.cmd === 'tab') {
        closeAllSheets();
        switchTab(msg.value);
      } else if (msg.cmd === 'category') {
        closeAllSheets();
        switchTab('feed');
        ui.feedCategory = msg.value;
        renderPulseAndCategories();
        renderFeed();
      } else if (msg.cmd === 'hub') {
        closeAllSheets();
        ui.hubTab = msg.value;
        ui.hubFilter = '全部';
        switchTab('hub');
        $('#hubSegment').querySelectorAll('.lg-tab').forEach((b) => {
          b.classList.toggle('active', b.dataset.hub === ui.hubTab);
        });
        LG.syncTabGroup($('#hubSegment'));
        renderHub();
      } else if (msg.cmd === 'scroll') {
        scrollViewport.scrollTo({ top: Number(msg.value) || 0, behavior: 'smooth' });
      } else if (msg.cmd === 'compose') {
        openComposeSheet(msg.value || 'market');
      } else if (msg.cmd === 'closeSheet') {
        closeAllSheets();
      } else if (msg.cmd === 'demoVote') {
        const poll = appState.posts.find((p) => p.id === 'post_poll_1');
        if (poll && poll.meta && !poll.meta.votedOptionId) {
          poll.meta.votedOptionId = 'opt3';
          const target = poll.meta.options.find((o) => o.id === 'opt3');
          if (target) target.votes += 1;
          refreshCurrentTab();
        }
      }
    });
  }

  function bindEvents() {
    scrollViewport.addEventListener('scroll', onViewportScroll, { passive: true });
    appToast.addEventListener('click', () => appToast.classList.remove('show'));

    // 全局轻量柔光水波 + 触感轻音（赋予所有单文字按键、胶囊与标签高质感按压反馈）
    phoneScreen.addEventListener(
      'pointerdown',
      (e) => {
        const btn = e.target.closest(
          '.sheet-text-btn, .x-text-btn, .x-feed-tab, .filter-chip, .school-filter-pill, .quick-reply-chip, .cta-chip, .friend-mini-btn, .x-notif-chip, .send-circle-btn, .font-scale-pill'
        );
        if (!btn) return;
        spawnTapGlow(btn, e.clientX, e.clientY);
        if (!btn.dataset.action) fx('tap');
      },
      { passive: true }
    );

    $('#bottomTabBar').addEventListener('click', (e) => {
      const tabBtn = e.target.closest('[data-tab]');
      if (!tabBtn) return;
      const nextTab = tabBtn.dataset.tab;
      fx('tap');
      if (nextTab === ui.activeTab) {
        // 再次轻点当前 Tab：丝滑滚回顶部，若已在顶部则触发刷新
        if (scrollViewport.scrollTop > 20) {
          scrollViewport.scrollTo({ top: 0, behavior: 'smooth' });
        } else if (nextTab === 'feed' && !IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) {
          syncFromCloud(false);
        }
        return;
      }
      ui.feedAnimateNext = nextTab === 'feed';
      switchTab(nextTab);
    });
    $('#xHeaderAvatarBtn')?.addEventListener('click', () => {
      if (getActiveUser() || IN_SHOWCASE) {
        switchTab('profile');
      } else {
        openAuthSheet('login');
      }
    });
    $('#xFeedTabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-feed-scope]');
      if (!btn) return;
      ui.feedScope = btn.dataset.feedScope;
      $('#xFeedTabs').querySelectorAll('.x-feed-tab').forEach((b) => b.classList.toggle('active', b === btn));
      if (ui.feedScope === 'friends' && getActiveUser() && !IN_SHOWCASE) {
        syncSocialData();
      }
      renderFeed();
    });
    $('#openFindFriendsQuickBtn')?.addEventListener('click', () => {
      ui.msgTab = 'friends';
      switchTab('messages');
      $('#msgSegment').querySelectorAll('.lg-tab').forEach((b) => b.classList.toggle('active', b.dataset.msgtab === 'friends'));
      LG.syncTabGroup($('#msgSegment'));
      renderMessages();
      if (getActiveUser() && !IN_SHOWCASE) syncSocialData();
    });
    $('#launchDuanlianBtn')?.addEventListener('click', () => {
      launchDuanlianGame();
    });
    window.addEventListener('hashchange', handleReturnFromGame);
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) unlockAppOrientation();
      handleReturnFromGame();
    });
    $('#closeGameBtn')?.addEventListener('click', closeGameWindow);
    $('#reloadGameBtn')?.addEventListener('click', () => {
      const iframe = $('#gameIframe');
      const tip = $('#gameLoadingTip');
      if (!iframe) return;
      tip?.classList.remove('hidden');
      const cur = iframe.src && iframe.src !== 'about:blank' ? iframe.src : GAME_DUANLIAN_URL;
      iframe.src = cur;
    });
    $('#fullscreenGameBtn')?.addEventListener('click', () => {
      const modal = $('#gameModal');
      if (!modal) return;
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (modal.requestFullscreen) {
        modal.requestFullscreen().catch(() => toggleFullscreen());
      } else {
        toggleFullscreen();
      }
    });
    $('#gameIframe')?.addEventListener('load', () => {
      if ($('#gameIframe').src && $('#gameIframe').src !== 'about:blank') {
        $('#gameLoadingTip')?.classList.add('hidden');
      }
    });

    $('#openComposeFab').addEventListener('click', () => openComposeSheet());
    $('#hubQuickPostBtn')?.addEventListener('click', () => openComposeSheet(ui.hubTab));

    $('#pulseStrip').addEventListener('click', (e) => {
      const btn = e.target.closest('.pulse-card');
      if (!btn) return;
      if (btn.dataset.pulsePost) {
        openDetailSheet(btn.dataset.pulsePost);
      } else if (btn.dataset.pulseCat) {
        ui.feedCategory = btn.dataset.pulseCat;
        renderPulseAndCategories();
        renderFeed();
      }
    });

    $('#categoryTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cat]');
      if (!btn) return;
      ui.feedCategory = btn.dataset.cat;
      $('#categoryTabs').querySelectorAll('.lg-tab').forEach((t) => {
        t.classList.toggle('active', t === btn);
      });
      LG.syncTabGroup($('#categoryTabs'));
      renderFeed();
    });

    $('#schoolFilterRow')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-school-filter]');
      if (!btn) return;
      ui.feedSchool = btn.dataset.schoolFilter;
      $('#schoolFilterRow').querySelectorAll('.school-filter-chip').forEach((b) => b.classList.toggle('active', b === btn));
      renderFeed();
    });

    $('#sortPills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sort]');
      if (!btn) return;
      ui.feedSort = btn.dataset.sort;
      $('#sortPills').querySelectorAll('.sort-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderFeed();
    });

    $('#hubSegment').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-hub]');
      if (!btn) return;
      ui.hubTab = btn.dataset.hub;
      ui.hubFilter = '全部';
      $('#hubSegment').querySelectorAll('.lg-tab').forEach((b) => b.classList.toggle('active', b === btn));
      LG.syncTabGroup($('#hubSegment'));
      renderHub();
    });
    $('#hubFilterChips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-hub-filter]');
      if (!btn) return;
      ui.hubFilter = btn.dataset.hubFilter;
      renderHub();
    });

    $('#msgSegment').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-msgtab]');
      if (!btn) return;
      ui.msgTab = btn.dataset.msgtab;
      $('#msgSegment').querySelectorAll('.lg-tab').forEach((b) => b.classList.toggle('active', b === btn));
      LG.syncTabGroup($('#msgSegment'));
      renderMessages();
    });
    $('#markAllReadBtn').addEventListener('click', () => {
      appState.chats.forEach((c) => (c.unread = 0));
      appState.notifications.forEach((n) => (n.unread = false));
      buildAllNotifications().forEach((n) => markNotifRead(n.id));
      save();
      updateUnreadBadge();
      renderMessages();
      fx('switch');
      notifyToast('全部消息与通知已标为已读', 'green');
    });

    $('#aiChatForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = $('#aiChatInput');
      const val = (inp && inp.value || '').trim();
      if (!val) return;
      inp.value = '';
      sendAiPrompt(val);
    });
    $('#aiClearChatBtn')?.addEventListener('click', () => {
      ui.ai.messages.length = 0;
      const cur = (ui.ai.sessions || []).find((s) => s.id === ui.ai.activeSessionId);
      if (cur) {
        const idx = ui.ai.sessions.indexOf(cur);
        cur.title = `会话 ${idx + 1}`;
        cur.messages = [];
      }
      saveAiHistory();
      renderAiSessionBar();
      renderAiChatBody();
      fx('switch');
      notifyToast('已清空当前会话', 'blue');
    });
    $('#openAiSubBtn')?.addEventListener('click', () => openAiSubSheet());
    $('#refreshAiSubBtn')?.addEventListener('click', () => {
      fx('refresh');
      openAiSubSheet().then(() => notifyToast('订单与订阅状态已刷新', 'green'));
    });

    $('#submitPostBtn').addEventListener('click', submitNewPost);
    $('#commentForm').addEventListener('submit', submitComment);
    $('#commentAnonToggle').addEventListener('click', () => {
      ui.commentAnon = !ui.commentAnon;
      const btn = $('#commentAnonToggle');
      btn.classList.toggle('active', ui.commentAnon);
      btn.textContent = ui.commentAnon ? '匿名' : '实名';
    });
    $('#detailShareBtn').addEventListener('click', () => {
      if (ui.detailPostId) handleAction('share', ui.detailPostId);
    });
    $('#detailOwnerOrReportBtn').addEventListener('click', () => {
      if (!ui.detailPostId) return;
      const p = appState.posts.find((x) => x.id === ui.detailPostId);
      if (!p) return;
      const me = getActiveUser();
      if (me && p.authorId === me.id) {
        handleAction('delete', p.id);
      } else {
        ui.detailReporting = !ui.detailReporting;
        renderDetailSheet(p);
      }
    });

    $('#editProfileSheetBody')?.addEventListener('change', async (e) => {
      if (e.target && e.target.id === 'editAvatarInput' && e.target.files && e.target.files[0]) {
        try {
          const compressed = await Mod.compressAvatarFile(e.target.files[0]);
          ui.editAvatarFile = compressed;
          const me = getActiveUser();
          if (me) {
            const gradeNow = ($('#editCollegeInput')?.value || '').trim();
            const nickNow = ($('#editNickInput')?.value || me.name).trim();
            const bioNow = ($('#editBioInput')?.value || '').trim();
            renderEditProfileSheet({ ...me, name: nickNow, bio: bioNow }, gradeNow);
          }
          fx('like');
          notifyToast(`头像已裁剪就绪（${compressed.sizeKB} KB），点击右上角保存生效`, 'green');
        } catch (err) {
          fx('warn');
          notifyToast(err.message || '头像读取失败', 'orange');
        }
      }
    });

    $('#saveProfileBtn')?.addEventListener('click', async () => {
      const me = getActiveUser();
      if (!me) return;
      const nickname = ($('#editNickInput')?.value || '').trim();
      const grade = ($('#editCollegeInput')?.value || '').trim();
      const bio = ($('#editBioInput')?.value || '').trim();
      const college = me.isOfficial ? '纸飞机官方' : formatSchoolCollege(ui.editSchool, grade);
      if (!nickname) {
        fx('warn');
        notifyToast('昵称不能为空', 'orange');
        return;
      }
      const saveBtn = $('#saveProfileBtn');
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = '保存中…';
      }
      try {
        let finalAvatarUrl = ui.editAvatarUrl || '';
        if (ui.editAvatarFile && ui.editAvatarFile.blob && Cloud.uploadAvatar) {
          const uploadedUrl = await Cloud.uploadAvatar(ui.editAvatarFile.blob);
          if (uploadedUrl) finalAvatarUrl = uploadedUrl;
        }
        const saved = await Cloud.upsertProfile({
          id: me.id,
          email: me.rawContact || me.email,
          nickname,
          college,
          bio,
          avatar_bg: ui.editAvatarBg || me.avatarBg,
          avatar_url: finalAvatarUrl,
          equipped_title: ui.editEquippedTitle || '',
          anon_alias: me.anonAlias,
        });
        if (saved && saved.id) social.profileMap[saved.id] = saved;
        ui.editAvatarFile = null;
        ui.editAvatarUrl = finalAvatarUrl;
        closeAllSheets();
        syncHeaderAvatar();
        renderProfile();
        refreshCurrentTab();
        syncSocialData();
        fx('send');
        notifyToast('头像、资料与称号已同步保存', 'green');
      } catch (err) {
        fx('warn');
        notifyToast(`保存失败：${err.message}`, 'orange');
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = '保存';
        }
      }
    });

    $('#saveEditPostBtn')?.addEventListener('click', async () => {
      const post = appState.posts.find((p) => p.id === ui.editingPostId);
      const me = getActiveUser();
      if (!post || !me || post.authorId !== me.id) return;
      const nextContent = ($('#editPostContent')?.value || '').trim();
      const modCheck = Mod ? Mod.checkContent(nextContent) : { ok: Boolean(nextContent), reason: '正文不能为空' };
      if (!modCheck.ok) {
        notifyToast(modCheck.reason, 'orange');
        return;
      }
      const rawTags = ($('#editPostTags')?.value || '').trim();
      const nextTags = rawTags ? rawTags.split(/[\s,#，]+/).filter(Boolean).slice(0, 4) : post.tags;
      post.content = nextContent;
      post.tags = nextTags;
      save();
      closeAllSheets();
      refreshCurrentTab();
      notifyToast('动态已更新', 'green');
      if (Cloud && Cloud.getConfig().enabled) {
        Cloud.updatePostInteraction(post.id, { content: nextContent, tags: nextTags }).catch((err) => {
          notifyToast(`云端更新失败：${err.message}`, 'orange');
        });
      }
    });

    $('#composeSheetBody')?.addEventListener('input', (e) => {
      if (e.target && (e.target.id === 'composeText' || e.target.id === 'composeTags')) {
        ui.compose.draftText = ($('#composeText') && $('#composeText').value) || '';
        ui.compose.draftTags = ($('#composeTags') && $('#composeTags').value) || '';
        saveComposeDraft();
      }
    });

    window.addEventListener('offline', () => {
      syncOfflineBanner();
      notifyToast('网络已断开，当前为离线浏览', 'orange');
    });
    window.addEventListener('online', () => {
      syncOfflineBanner();
      notifyToast('网络已恢复，正在同步最新动态', 'green');
      if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) syncFromCloud(true);
    });

    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) {
        document.body.classList.remove('is-web-fullscreen');
      }
      updateFullscreenIcons();
      requestAnimationFrame(() => LG.syncTabs());
    });

    $('#quickReplyBar').addEventListener('click', (e) => {
      const special = e.target.closest('[data-chat-special]');
      if (special) {
        const chat = appState.chats.find((c) => c.id === ui.activeChatId);
        if (!chat) return;
        if (special.dataset.chatSpecial === 'poke') {
          sendChatText(`👋 戳了戳 ${chat.peerName}：在吗，来看看纸飞机～`, { msgType: 'poke' });
        } else if (special.dataset.chatSpecial === 'game') {
          sendChatText(`🎮 邀你来一局《断链 · 1V1 格斗》！点下方卡片直接横屏开打`, { msgType: 'game_invite' });
        }
        return;
      }
      const chip = e.target.closest('[data-quick-reply]');
      if (chip) sendChatText(chip.dataset.quickReply);
    });
    $('#chatForm').addEventListener('submit', submitChatMessage);

    // 软键盘 visualViewport 实时抬升引擎：保证任何手机打字时输入框永远位于键盘正上方可见
    function syncMobileKeyboardViewport() {
      const vv = window.visualViewport;
      if (vv) {
        const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
        document.documentElement.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
        document.documentElement.style.setProperty('--vv-top', `${Math.max(0, Math.round(vv.offsetTop))}px`);
        document.documentElement.style.setProperty('--kb-inset', `${kb}px`);
        const activeTag = document.activeElement && document.activeElement.tagName;
        const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
        document.body.classList.toggle('kb-open', kb > 90 || (isTyping && isMobileDevice()));
        if (isTyping && document.activeElement) {
          requestAnimationFrame(() => {
            try {
              if (ui.activeSheet === 'chatSheet') {
                const cb = $('#chatSheetBody');
                if (cb) cb.scrollTop = cb.scrollHeight;
              } else if (document.activeElement.id !== 'searchInput') {
                document.activeElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
              }
            } catch {}
          });
        }
      }
    }

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncMobileKeyboardViewport);
      window.visualViewport.addEventListener('scroll', syncMobileKeyboardViewport);
    }
    syncMobileKeyboardViewport();

    document.addEventListener('focusin', (e) => {
      const t = e.target;
      if (!t || (t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA')) return;
      if (isMobileDevice()) document.body.classList.add('kb-open');
      setTimeout(() => {
        syncMobileKeyboardViewport();
        try {
          if (ui.activeSheet === 'chatSheet') {
            const cb = $('#chatSheetBody');
            if (cb) cb.scrollTop = cb.scrollHeight;
          } else if (t.id !== 'searchInput') {
            t.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }
        } catch {}
      }, 220);
    });
    document.addEventListener('focusout', () => {
      setTimeout(() => {
        const activeTag = document.activeElement && document.activeElement.tagName;
        if (activeTag !== 'INPUT' && activeTag !== 'TEXTAREA') {
          document.body.classList.remove('kb-open');
          syncMobileKeyboardViewport();
        }
      }, 140);
    });

    // 全校固定搜索栏（兼容中文拼音输入法 compositionstart/compositionend，绝不断字）
    let searchComposing = false;
    const searchInpEl = $('#searchInput');
    if (searchInpEl) {
      searchInpEl.addEventListener('compositionstart', () => { searchComposing = true; });
      searchInpEl.addEventListener('compositionend', () => {
        searchComposing = false;
        ui.searchQuery = searchInpEl.value;
        renderSearchSheet();
      });
      searchInpEl.addEventListener('input', () => {
        if (searchComposing) return;
        ui.searchQuery = searchInpEl.value;
        renderSearchSheet();
      });
    }
    $('#clearSearchInputBtn')?.addEventListener('click', () => {
      ui.searchQuery = '';
      if ($('#searchInput')) {
        $('#searchInput').value = '';
        $('#searchInput').focus();
      }
      renderSearchSheet();
    });

    // 好友搜索框实时云端查询（仅更新结果区，绝不重绘输入框、不中断中文拼音）
    let friendSearchTimer = 0;
    let friendComposing = false;
    $('#msgList')?.addEventListener('compositionstart', (e) => {
      if (e.target && e.target.id === 'friendSearchInput') friendComposing = true;
    });
    $('#msgList')?.addEventListener('compositionend', (e) => {
      if (e.target && e.target.id === 'friendSearchInput') {
        friendComposing = false;
        ui.friendQuery = e.target.value;
        renderMessages();
      }
    });
    $('#msgList')?.addEventListener('input', (e) => {
      if (e.target && e.target.id === 'friendSearchInput') {
        if (friendComposing) return;
        ui.friendQuery = e.target.value;
        renderMessages();
        clearTimeout(friendSearchTimer);
        if (!IN_SHOWCASE && Cloud && Cloud.searchProfiles) {
          friendSearchTimer = setTimeout(async () => {
            try {
              social.searchResults = await Cloud.searchProfiles(ui.friendQuery, 30);
            } catch {
              social.searchResults = null;
            }
            renderMessages();
          }, 260);
        }
      }
    });

    $('#composeSheetBody').addEventListener('change', async (e) => {
      if (e.target && e.target.id === 'composeFileInput' && e.target.files && e.target.files[0]) {
        try {
          const compressed = await Mod.compressImageFile(e.target.files[0]);
          ui.compose.uploadedPhoto = compressed;
          ui.compose.mediaId = '';
          renderComposeForm();
          notifyToast(`图片压缩完成（${compressed.sizeKB} KB）`, 'green');
        } catch (err) {
          notifyToast(err.message || '图片读取失败', 'orange');
        }
      }
    });

    window.addEventListener('popstate', () => {
      if (ui.activeSheet) {
        closeAllSheets(true, true);
      }
    });

    sheetBackdrop.addEventListener('click', () => closeAllSheets());
    document.querySelectorAll('[data-close-sheet]').forEach((b) => {
      b.addEventListener('click', () => closeAllSheets());
    });
    $('#lightbox').addEventListener('click', () => $('#lightbox').classList.remove('open'));

    phoneScreen.addEventListener('click', (e) => {
      if (e.target.closest('[data-toggle-fullscreen]')) {
        toggleFullscreen();
        return;
      }
      if (e.target.closest('[data-open-search]')) {
        openSearchSheet();
        return;
      }
      if (e.target.closest('[data-toggle-theme]')) {
        toggleTheme();
        return;
      }

      const zoomEl = e.target.closest('[data-zoom-img]');
      if (zoomEl) {
        $('#lightboxImg').src = zoomEl.dataset.zoomImg;
        $('#lightbox').classList.add('open');
        return;
      }

      const likeCmt = e.target.closest('[data-like-comment]');
      if (likeCmt && ui.detailPostId) {
        const p = appState.posts.find((x) => x.id === ui.detailPostId);
        const c = p && p.comments.find((x) => x.id === likeCmt.dataset.likeComment);
        if (c) {
          c.liked = !c.liked;
          c.likes = Math.max(0, (c.likes || 0) + (c.liked ? 1 : -1));
          save();
          renderDetailSheet(p);
          if (!IN_SHOWCASE && Cloud && Cloud.updateCommentLikes && !String(c.id).startsWith('c_')) {
            Cloud.updateCommentLikes(c.id, c.likes).catch(() => {});
          }
        }
        return;
      }

      const delCmt = e.target.closest('[data-delete-comment]');
      if (delCmt && ui.detailPostId) {
        const p = appState.posts.find((x) => x.id === ui.detailPostId);
        const cid = delCmt.dataset.deleteComment;
        if (p) {
          p.comments = (p.comments || []).filter((c) => c.id !== cid);
          save();
          renderDetailSheet(p);
          refreshCurrentTab();
          notifyToast('评论已删除', 'orange');
          if (!IN_SHOWCASE && Cloud && Cloud.deleteComment && !String(cid).startsWith('c_')) {
            Cloud.deleteComment(cid).catch(() => {});
          }
        }
        return;
      }

      const replyCmt = e.target.closest('[data-reply-comment]');
      if (replyCmt) {
        const inp = $('#commentInput');
        if (inp) {
          inp.value = `回复 @${replyCmt.dataset.replyComment}：`;
          inp.focus();
        }
        return;
      }

      const actionEl = e.target.closest('[data-action]');
      if (actionEl) {
        e.stopPropagation();
        handleAction(actionEl.dataset.action, actionEl.dataset.id, actionEl);
        return;
      }

      const chatRow = e.target.closest('[data-open-chat]');
      if (chatRow) {
        openChatSheet(chatRow.dataset.openChat);
        return;
      }

      const hotWord = e.target.closest('[data-hot-word]');
      if (hotWord) {
        ui.searchQuery = hotWord.dataset.hotWord;
        if ($('#searchInput')) $('#searchInput').value = ui.searchQuery;
        renderSearchSheet();
        return;
      }

      const cType = e.target.closest('[data-compose-type]');
      if (cType) {
        // 切换帖子类型时保留用户已输入的正文和标签草稿
        ui.compose.draftText = ($('#composeText') && $('#composeText').value) || '';
        ui.compose.draftTags = ($('#composeTags') && $('#composeTags').value) || '';
        ui.compose.type = cType.dataset.composeType;
        if (ui.compose.type === 'secret') ui.compose.isAnonymous = true;
        renderComposeForm();
        return;
      }

      const mThumb = e.target.closest('[data-pick-media]');
      if (mThumb) {
        ui.compose.mediaId = mThumb.dataset.pickMedia;
        ui.compose.uploadedPhoto = null;
        renderComposeForm();
        return;
      }

      if (e.target.closest('#removeUploadedPhotoBtn')) {
        ui.compose.uploadedPhoto = null;
        renderComposeForm();
        return;
      }

      const reportBtn = e.target.closest('[data-submit-report]');
      if (reportBtn && ui.detailPostId) {
        const reason = reportBtn.dataset.submitReport;
        if (!appState.reportedIds.includes(ui.detailPostId)) {
          appState.reportedIds.push(ui.detailPostId);
        }
        save();
        if (Cloud && Cloud.getConfig().enabled) {
          Cloud.submitReport(ui.detailPostId, reason).catch(() => {});
        }
        closeAllSheets();
        refreshCurrentTab();
        notifyToast(`已提交举报（${reason}），该帖已折叠`, 'orange');
        return;
      }

      if (e.target.closest('#refreshAliasBtn')) {
        const me = getActiveUser();
        const nextAlias = D.pickAnonAlias();
        appState.user.anonAlias = nextAlias;
        save();
        if (me && Cloud) {
          Cloud.upsertProfile({
            id: me.id,
            email: me.rawContact || me.email,
            nickname: me.name,
            college: me.college,
            avatar_bg: me.avatarBg,
            anon_alias: nextAlias,
          })
            .then(() => renderProfile())
            .catch(() => renderProfile());
        } else {
          renderProfile();
        }
        notifyToast(`已换新花名：${nextAlias}`, 'purple');
        return;
      }

      if (e.target.closest('#openLoginBtn')) {
        openAuthSheet('login');
        return;
      }
      if (e.target.closest('#openRegisterBtn')) {
        openAuthSheet('register');
        return;
      }
      if (e.target.closest('#openEditProfileBtn')) {
        openEditProfileSheet();
        return;
      }

      const authTab = e.target.closest('[data-auth-mode]');
      if (authTab) {
        ui.authMode = authTab.dataset.authMode;
        renderAuthSheet();
        return;
      }

      const channelBtn = e.target.closest('[data-auth-channel]');
      if (channelBtn) {
        ui.authChannel = channelBtn.dataset.authChannel;
        renderAuthSheet();
        return;
      }

      const authSchoolBtn = e.target.closest('[data-auth-school]');
      if (authSchoolBtn) {
        ui.authSchool = authSchoolBtn.dataset.authSchool;
        document.querySelectorAll('[data-auth-school]').forEach((b) => b.classList.toggle('active', b === authSchoolBtn));
        return;
      }

      const editSchoolBtn = e.target.closest('[data-edit-school]');
      if (editSchoolBtn) {
        ui.editSchool = editSchoolBtn.dataset.editSchool;
        document.querySelectorAll('[data-edit-school]').forEach((b) => b.classList.toggle('active', b === editSchoolBtn));
        return;
      }

      if (e.target.closest('#authSubmitBtn')) {
        const account = ($('#authAccountInput')?.value || '').trim();
        const password = ($('#authPassInput')?.value || '').trim();
        const channel = ui.authChannel;

        if (channel === 'phone') {
          if (!/^1[3-9]\d{9}$/.test(account.replace(/\D/g, ''))) {
            notifyToast('请输入正确的 11 位中国大陆手机号', 'orange');
            return;
          }
        } else if (!account || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account)) {
          notifyToast('请输入有效的邮箱地址', 'orange');
          return;
        }
        if (password.length < 6) {
          notifyToast('密码长度至少需要 6 位', 'orange');
          return;
        }

        const btn = $('#authSubmitBtn');
        btn.disabled = true;
        btn.textContent = ui.authMode === 'register' ? '正在注册...' : '正在登录...';

        const task =
          ui.authMode === 'register'
            ? Cloud.signUp({
                account,
                channel,
                password,
                nickname: ($('#authNickInput')?.value || '').trim(),
                college: formatSchoolCollege(ui.authSchool, ($('#authCollegeInput')?.value || '').trim()),
                anonAlias: D.pickAnonAlias(),
              })
            : Cloud.signIn(account, password, channel);

        task
          .then(() => {
            closeAllSheets();
            syncHeaderAvatar();
            refreshCurrentTab();
            syncFromCloud(true);
            const meNow = getActiveUser();
            notifyToast(
              ui.authMode === 'register'
                ? `注册成功，欢迎 ${meNow ? meNow.name : ''}`
                : `欢迎回来，${meNow ? meNow.name : ''}`,
              'green'
            );
          })
          .catch((err) => {
            btn.disabled = false;
            btn.textContent =
              ui.authMode === 'register'
                ? channel === 'phone'
                  ? '手机号注册并登录'
                  : '邮箱注册并登录'
                : '立即登录';
            notifyToast(err.message || '账号验证失败', 'orange');
          });
        return;
      }

      if (e.target.closest('#signOutRow')) {
        Cloud.signOut();
        social.friendships = [];
        social.messages = [];
        if (!IN_SHOWCASE) appState.chats = [];
        save();
        syncHeaderAvatar();
        updateUnreadBadge();
        refreshCurrentTab();
        notifyToast('已退出登录', 'blue');
        return;
      }

      if (e.target.closest('#composePinSwitch')) {
        ui.compose.pinned = !ui.compose.pinned;
        $('#composePinSwitch').classList.toggle('on', ui.compose.pinned);
        fx('switch');
        return;
      }

      if (e.target.closest('#composeAnonSwitch')) {
        ui.compose.isAnonymous = !ui.compose.isAnonymous;
        $('#composeAnonSwitch').classList.toggle('on', ui.compose.isAnonymous);
        return;
      }

      const badgeInfoEl = e.target.closest('[data-badge-info]');
      if (badgeInfoEl) {
        e.stopPropagation();
        const item = ENTITLEMENT_CATALOG[badgeInfoEl.dataset.badgeInfo];
        if (item) {
          fx('notify');
          notifyToast(`✓ ${item.fullTitle} · ${item.desc.split('，')[0]}`, 'blue');
        }
        return;
      }
      if (e.target.closest('#profileAvatarEditBtn')) {
        openEditProfileSheet();
        return;
      }
      if (e.target.closest('#clearCustomAvatarBtn')) {
        ui.editAvatarUrl = '';
        ui.editAvatarFile = null;
        const me = getActiveUser();
        if (me) {
          const gradeNow = ($('#editCollegeInput')?.value || '').trim();
          const nickNow = ($('#editNickInput')?.value || me.name).trim();
          const bioNow = ($('#editBioInput')?.value || '').trim();
          renderEditProfileSheet({ ...me, name: nickNow, bio: bioNow }, gradeNow);
        }
        fx('switch');
        return;
      }
      const equipBtn = e.target.closest('[data-equip-title]');
      if (equipBtn) {
        const tid = equipBtn.dataset.equipTitle;
        ui.editEquippedTitle = ui.editEquippedTitle === tid ? '' : tid;
        const me = getActiveUser();
        if (me) {
          const gradeNow = ($('#editCollegeInput')?.value || '').trim();
          const nickNow = ($('#editNickInput')?.value || me.name).trim();
          const bioNow = ($('#editBioInput')?.value || '').trim();
          renderEditProfileSheet({ ...me, name: nickNow, bio: bioNow }, gradeNow);
        }
        fx('like');
        notifyToast(ui.editEquippedTitle ? '已选中装配，点击右上角保存生效' : '已取消装配，点击保存生效', 'blue');
        return;
      }

      if (e.target.closest('#openAiFishTopBtn') || e.target.closest('#openAiFishMsgCard')) {
        openAiChatSheet();
        return;
      }
      const aiCopyBtn = e.target.closest('[data-ai-copy]');
      if (aiCopyBtn) {
        const idx = Number(aiCopyBtn.dataset.aiCopy);
        const msg = ui.ai.messages && ui.ai.messages[idx];
        if (msg && msg.content) {
          try { navigator.clipboard.writeText(msg.content); } catch {}
          fx('like');
          notifyToast('已复制蓝色大肥鱼的回复', 'green');
        }
        return;
      }
      const aiRegenBtn = e.target.closest('[data-ai-regen]');
      if (aiRegenBtn && !ui.ai.sending) {
        const msgs = ui.ai.messages || [];
        const lastUserIdx = msgs.map((m) => m.role).lastIndexOf('user');
        if (lastUserIdx >= 0) {
          const prompt = msgs[lastUserIdx].content;
          ui.ai.messages.splice(lastUserIdx);
          saveAiHistory();
          fx('refresh');
          sendAiPrompt(prompt);
        }
        return;
      }
      const starterBtn = e.target.closest('[data-ai-starter]');
      if (starterBtn) {
        sendAiPrompt(starterBtn.dataset.aiStarter);
        return;
      }
      const aiModeBtn = e.target.closest('[data-ai-mode]');
      if (aiModeBtn) {
        const wantDeep = aiModeBtn.dataset.aiMode === 'deep';
        if (wantDeep && !(ui.ai.status && ui.ai.status.is_sub)) {
          fx('warn');
          notifyToast('深度思考模式为订阅专属，开通周卡/半月卡/月卡即可解锁', 'blue');
          openAiSubSheet();
          return;
        }
        ui.ai.deepThink = wantDeep;
        fx('switch');
        renderAiStatusStrip();
        notifyToast(wantDeep ? '已切换「深度思考」大模型模式' : '已切换「随聊」流畅模式', 'blue');
        return;
      }
      const planCard = e.target.closest('[data-select-ai-plan]');
      if (planCard && !e.target.closest('[data-create-order]')) {
        ui.ai.selectedPlanId = planCard.dataset.selectAiPlan;
        fx('tap');
        renderAiSubBody();
        return;
      }
      const createOrdBtn = e.target.closest('[data-create-order]');
      if (createOrdBtn) {
        const planId = createOrdBtn.dataset.createOrder;
        const channel = createOrdBtn.dataset.channel;
        createOrdBtn.disabled = true;
        Cloud.createPayOrder(planId, channel)
          .then((ord) => {
            ui.ai.activeOrder = ord;
            fx('notify');
            renderAiSubBody();
            Cloud.fetchMyPayOrders().then((list) => {
              ui.ai.orders = list || [];
              renderAiSubBody();
            });
          })
          .catch((err) => {
            createOrdBtn.disabled = false;
            fx('warn');
            notifyToast(err.message || '下单失败', 'orange');
          });
        return;
      }
      const copyAmtBtn = e.target.closest('[data-copy-amount]');
      if (copyAmtBtn) {
        const amt = copyAmtBtn.dataset.copyAmount;
        try { navigator.clipboard.writeText(amt); } catch {}
        fx('like');
        notifyToast(`已复制精确金额 ${amt}，扫码后请直接输入该金额`, 'green');
        return;
      }
      const copyOrdBtn = e.target.closest('[data-copy-order]');
      if (copyOrdBtn) {
        const code = copyOrdBtn.dataset.copyOrder;
        try { navigator.clipboard.writeText(code); } catch {}
        fx('like');
        notifyToast(`已复制订单号 ${code}，请粘贴到付款备注`, 'green');
        return;
      }
      const claimOrdBtn = e.target.closest('[data-claim-order]');
      if (claimOrdBtn) {
        const oid = claimOrdBtn.dataset.claimOrder;
        const note = ($('#aiPayerNoteInput')?.value || '').trim();
        claimOrdBtn.disabled = true;
        Cloud.claimPayOrder(oid, note)
          .then(() => {
            ui.ai.activeOrder = null;
            clearAiCountdown();
            fx('send');
            notifyToast('已提交核单！站长确认到账后自动激活订阅', 'green');
            return Cloud.fetchMyPayOrders();
          })
          .then((list) => {
            ui.ai.orders = list || [];
            renderAiSubBody();
          })
          .catch((err) => {
            claimOrdBtn.disabled = false;
            fx('warn');
            notifyToast(err.message || '提交失败', 'orange');
          });
        return;
      }
      const cancelOrdBtn = e.target.closest('[data-cancel-order]');
      if (cancelOrdBtn) {
        const oid = cancelOrdBtn.dataset.cancelOrder;
        Cloud.cancelPayOrder(oid)
          .then(() => {
            if (ui.ai.activeOrder && String(ui.ai.activeOrder.id) === String(oid)) {
              ui.ai.activeOrder = null;
              clearAiCountdown();
            }
            fx('switch');
            notifyToast('订单已取消', 'blue');
            return Cloud.fetchMyPayOrders();
          })
          .then((list) => {
            ui.ai.orders = list || [];
            renderAiSubBody();
          })
          .catch((err) => {
            fx('warn');
            notifyToast(err.message || '取消失败', 'orange');
          });
        return;
      }

      if (e.target.closest('#openSettingsBtn')) {
        openSettingsSheet();
        return;
      }
      if (e.target.closest('#settingsEditProfileRow')) {
        openEditProfileSheet();
        return;
      }
      if (e.target.closest('#togglePwdPanelRow')) {
        ui.settingsPwdOpen = !ui.settingsPwdOpen;
        renderSettingsSheet();
        return;
      }
      if (e.target.closest('#submitChangePwdBtn')) {
        const p1 = ($('#settingsNewPwd1')?.value || '').trim();
        const p2 = ($('#settingsNewPwd2')?.value || '').trim();
        if (p1.length < 6) {
          notifyToast('新密码长度至少需要 6 位', 'orange');
          return;
        }
        if (p1 !== p2) {
          notifyToast('两次输入的新密码不一致', 'orange');
          return;
        }
        const btn = $('#submitChangePwdBtn');
        btn.disabled = true;
        btn.textContent = '正在更新密码...';
        Cloud.changePassword(p1)
          .then(() => {
            ui.settingsPwdOpen = false;
            renderSettingsSheet();
            notifyToast('登录密码已成功修改', 'green');
          })
          .catch((err) => {
            btn.disabled = false;
            btn.textContent = '确认修改密码';
            notifyToast(err.message || '密码修改失败', 'orange');
          });
        return;
      }
      const fontBtn = e.target.closest('[data-font-scale]');
      if (fontBtn) {
        appState.preferences.fontScale = fontBtn.dataset.fontScale;
        save();
        applyPreferences();
        if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
        notifyToast('已调整阅读字体大小', 'blue');
        return;
      }
      const swatchBtn = e.target.closest('[data-pick-avatar-bg]');
      if (swatchBtn) {
        ui.editAvatarBg = swatchBtn.dataset.pickAvatarBg;
        document.querySelectorAll('[data-pick-avatar-bg]').forEach((b) => b.classList.toggle('active', b === swatchBtn));
        return;
      }
      if (e.target.closest('#prefOnlineSwitch')) {
        appState.preferences.showOnline = !appState.preferences.showOnline;
        save();
        if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
        notifyToast(appState.preferences.showOnline ? '已开启在线状态展示' : '已隐藏在线状态', 'blue');
        return;
      }
      if (e.target.closest('#prefStrangerDmSwitch')) {
        appState.preferences.allowStrangerDm = !appState.preferences.allowStrangerDm;
        save();
        if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
        notifyToast(appState.preferences.allowStrangerDm ? '已允许非好友私信' : '已关闭非好友私信', 'blue');
        return;
      }
      if (e.target.closest('#clearReportedBtn')) {
        appState.reportedIds = [];
        save();
        refreshCurrentTab();
        if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
        notifyToast('已恢复全部被折叠的帖子', 'green');
        return;
      }
      if (e.target.closest('#clearDraftBtn') || e.target.closest('#settingsClearDraftRow')) {
        clearComposeDraft();
        ui.compose.draftText = '';
        ui.compose.draftTags = '';
        if (ui.activeSheet === 'composeSheet') renderComposeForm();
        if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
        notifyToast('发帖草稿已清空', 'blue');
        return;
      }
      if (e.target.closest('#clearCacheRow')) {
        try {
          localStorage.removeItem(ANN_CACHE_KEY);
          if ('caches' in window) {
            caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).catch(() => {});
          }
        } catch {}
        notifyToast('本地缓存已清理，正在同步最新数据', 'green');
        if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) syncFromCloud(true);
        return;
      }
      if (e.target.closest('#toggleGuidelineRow')) {
        ui.settingsGuidelineOpen = !ui.settingsGuidelineOpen;
        renderSettingsSheet();
        return;
      }
      if (e.target.closest('#checkUpdateRow')) {
        notifyToast('正在检查云端最新版本…', 'blue');
        (async () => {
          if (Cloud && Cloud.fetchAppRelease) {
            const rel = await Cloud.fetchAppRelease();
            if (rel && rel.latestVersion) ui.latestRelease = rel;
            maybePromptUpdate(ui.latestRelease, true);
            if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
          } else {
            notifyToast(`当前已是最新版本 v${APP_VERSION}`, 'green');
          }
        })();
        return;
      }
      if (e.target.closest('#updatePillBtn')) {
        if (ui.latestRelease && compareVersions(ui.latestRelease.latestVersion, APP_VERSION) > 0) {
          openUpdateModal(ui.latestRelease);
        } else {
          applyAppUpdate();
        }
        return;
      }
      if (e.target.closest('#updateLaterBtn')) {
        if (ui.latestRelease && ui.latestRelease.latestVersion) {
          sessionStorage.setItem('campus_dismissed_ver', ui.latestRelease.latestVersion);
        }
        closeUpdateModal();
        hideUpdatePill();
        return;
      }
      if (e.target.closest('#updateNowBtn')) {
        applyAppUpdate();
        return;
      }
      const blockBtn = e.target.closest('[data-toggle-block]');
      if (blockBtn) {
        const targetUid = blockBtn.dataset.toggleBlock;
        if (!Array.isArray(appState.blockedUsers)) appState.blockedUsers = [];
        if (isUserBlocked(targetUid)) {
          appState.blockedUsers = appState.blockedUsers.filter((b) => (typeof b === 'string' ? b !== targetUid : b.id !== targetUid));
          notifyToast('已移出黑名单', 'green');
        } else {
          const u = resolveUserProfile(targetUid);
          appState.blockedUsers.push({ id: targetUid, name: u.nickname || '同学' });
          notifyToast(`已拉黑 ${u.nickname || '该用户'}，不再接收其动态`, 'orange');
        }
        save();
        refreshCurrentTab();
        if (ui.activeSheet === 'userProfileSheet' && ui.viewingUserId === targetUid) renderUserProfileSheet(targetUid);
        if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
        return;
      }

      const nFilterBtn = e.target.closest('[data-nfilter]');
      if (nFilterBtn) {
        ui.notifFilter = nFilterBtn.dataset.nfilter;
        renderMessages();
        return;
      }
      if (e.target.closest('#notifMarkReadInline')) {
        buildAllNotifications().forEach((n) => markNotifRead(n.id));
        updateUnreadBadge();
        renderMessages();
        fx('switch');
        notifyToast('全部通知已标为已读', 'green');
        return;
      }
      const notifJumpPost = e.target.closest('[data-notif-jump-post]');
      if (notifJumpPost) {
        const pid = notifJumpPost.dataset.notifJumpPost;
        const cid = notifJumpPost.dataset.notifJumpCmt || '';
        openDetailSheet(pid, cid);
        return;
      }
      if (e.target.closest('#notifGoFeedBtn')) {
        closeAllSheets();
        switchTab('feed');
        return;
      }
      if (e.target.closest('#notifGoAiChatBtn')) {
        openAiChatSheet();
        return;
      }
      if (e.target.closest('#notifGoBadgeBtn')) {
        openEditProfileSheet();
        return;
      }
      if (e.target.closest('#notifGoAiSubBtn')) {
        openAiSubSheet();
        return;
      }
      if (e.target.closest('#aiNewSessionBtn')) {
        const maxS = getAiMaxSessions();
        if (maxS <= 1) {
          fx('warn');
          notifyToast('免费版仅支持单会话，升级订阅可同时开设最多 3 个独立会话 + 蓝标称号！', 'blue');
          openAiSubSheet();
          return;
        }
        if ((ui.ai.sessions || []).length >= maxS) {
          fx('warn');
          notifyToast('最多可同时保留 3 个会话，可先关闭不用的会话再新建', 'orange');
          return;
        }
        const nextIdx = (ui.ai.sessions || []).length + 1;
        const fresh = { id: `s_${Date.now()}`, title: `会话 ${nextIdx}`, messages: [] };
        ui.ai.sessions.push(fresh);
        ui.ai.activeSessionId = fresh.id;
        syncActiveSessionMessages();
        saveAiHistory();
        renderAiSessionBar();
        renderAiChatBody();
        fx('switch');
        notifyToast(`已新建「${fresh.title}」`, 'green');
        return;
      }
      const delSessEl = e.target.closest('[data-ai-del-session]');
      if (delSessEl) {
        e.stopPropagation();
        const sid = delSessEl.dataset.aiDelSession;
        if ((ui.ai.sessions || []).length <= 1) return;
        ui.ai.sessions = ui.ai.sessions.filter((s) => s.id !== sid);
        if (ui.ai.activeSessionId === sid) {
          ui.ai.activeSessionId = ui.ai.sessions[0].id;
        }
        syncActiveSessionMessages();
        saveAiHistory();
        renderAiSessionBar();
        renderAiChatBody();
        fx('switch');
        return;
      }
      const swSessBtn = e.target.closest('[data-ai-switch-session]');
      if (swSessBtn) {
        ui.ai.activeSessionId = swSessBtn.dataset.aiSwitchSession;
        syncActiveSessionMessages();
        renderAiSessionBar();
        renderAiChatBody();
        fx('tap');
        return;
      }
      const openNotifCard = e.target.closest('[data-open-notif]');
      if (openNotifCard && !e.target.closest('[data-friend-action]') && !e.target.closest('[data-open-user]')) {
        const nid = openNotifCard.dataset.openNotif;
        const item = buildAllNotifications().find((x) => x.id === nid);
        if (item) openNotificationItem(item);
        return;
      }

      // 个性化主题强调色、震动、音效与通知偏好设置
      const accentBtn = e.target.closest('[data-accent-color]');
      if (accentBtn) {
        appState.preferences.accentColor = accentBtn.dataset.accentColor;
        save();
        applyPreferences();
        fx('switch');
        renderSettingsSheet();
        notifyToast(`已切换「${(ACCENT_PRESETS[appState.preferences.accentColor] || {}).label || '主题'}」强调色`, 'blue');
        return;
      }
      const motionBtn = e.target.closest('[data-motion-tier]');
      if (motionBtn) {
        appState.preferences.motionTier = motionBtn.dataset.motionTier;
        save();
        applyPreferences();
        fx('switch');
        renderSettingsSheet();
        notifyToast(appState.preferences.motionTier === 'lite' ? '已切至精简省电动效' : '已开启丝滑高级动效', 'blue');
        return;
      }
      if (e.target.closest('#prefHapticSwitch')) {
        appState.preferences.hapticEnabled = !appState.preferences.hapticEnabled;
        save();
        applyPreferences();
        if (appState.preferences.hapticEnabled) fx('switch', { forceHaptic: true, sound: false });
        renderSettingsSheet();
        notifyToast(appState.preferences.hapticEnabled ? '手机震动反馈已开启' : '手机震动反馈已关闭', 'blue');
        return;
      }
      const hapLvlBtn = e.target.closest('[data-haptic-level]');
      if (hapLvlBtn) {
        appState.preferences.hapticLevel = hapLvlBtn.dataset.hapticLevel;
        save();
        applyPreferences();
        fx('like', { forceHaptic: true, sound: false });
        renderSettingsSheet();
        return;
      }
      if (e.target.closest('#testHapticBtn')) {
        fx('send', { forceHaptic: true, sound: false });
        notifyToast('已触发震感测试（若无感请检查系统静音/马达设置）', 'blue');
        return;
      }
      if (e.target.closest('#prefSoundSwitch')) {
        appState.preferences.soundEnabled = !appState.preferences.soundEnabled;
        save();
        applyPreferences();
        if (appState.preferences.soundEnabled) fx('notify', { forceSound: true, haptic: false });
        renderSettingsSheet();
        notifyToast(appState.preferences.soundEnabled ? '交互提示音效已开启' : '交互提示音效已静音', 'blue');
        return;
      }
      const sndThemeBtn = e.target.closest('[data-sound-theme]');
      if (sndThemeBtn) {
        appState.preferences.soundTheme = sndThemeBtn.dataset.soundTheme;
        save();
        applyPreferences();
        fx('like', { forceSound: true, haptic: false });
        renderSettingsSheet();
        return;
      }
      const sndVolBtn = e.target.closest('[data-sound-vol]');
      if (sndVolBtn) {
        appState.preferences.soundVolume = sndVolBtn.dataset.soundVol;
        save();
        applyPreferences();
        fx('notify', { forceSound: true, haptic: false });
        renderSettingsSheet();
        return;
      }
      if (e.target.closest('#testSoundBtn')) {
        fx('notify', { forceSound: true, haptic: false });
        notifyToast('叮咚～已试听当前声学主题', 'green');
        return;
      }
      if (e.target.closest('#prefMsgBannerSwitch')) {
        appState.preferences.msgBanner = appState.preferences.msgBanner === false;
        save();
        fx('switch');
        renderSettingsSheet();
        return;
      }
      if (e.target.closest('#prefBgSysNotifySwitch')) {
        const nextOn = appState.preferences.bgSystemNotify === false;
        appState.preferences.bgSystemNotify = nextOn;
        save();
        fx('switch');
        if (nextOn && alertState.permissionState !== 'granted') {
          requestSystemNotificationPermission(false);
        } else {
          renderSettingsSheet();
        }
        return;
      }
      if (e.target.closest('#reqSysNotifyPermBtn')) {
        fx('tap');
        requestSystemNotificationPermission(false);
        return;
      }
      if (e.target.closest('#testMsgAlertBtn')) {
        fx('tap');
        deliverIncomingAlert({
          title: '纸飞机消息提醒测试',
          body: '收到新私信或通知时，前台会弹出此横幅并响提示音；切后台且已授权时也会推送到系统通知栏！',
          tag: '实时提醒',
          avatarText: '✈',
          target: { kind: 'notif' },
          forceBoth: true,
        });
        return;
      }
      if (e.target.closest('#prefNotifyCommentSwitch')) {
        appState.preferences.notifyComment = appState.preferences.notifyComment === false;
        save();
        fx('switch');
        updateUnreadBadge();
        renderSettingsSheet();
        return;
      }
      if (e.target.closest('#prefNotifyLikeSwitch')) {
        appState.preferences.notifyLike = appState.preferences.notifyLike === false;
        save();
        fx('switch');
        updateUnreadBadge();
        renderSettingsSheet();
        return;
      }
      if (e.target.closest('#prefNotifyFriendSwitch')) {
        appState.preferences.notifyFriend = appState.preferences.notifyFriend === false;
        save();
        fx('switch');
        updateUnreadBadge();
        renderSettingsSheet();
        return;
      }

      if (e.target.closest('#prefThemeSwitch')) {
        fx('switch');
        toggleTheme();
        if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
        return;
      }
      if (e.target.closest('#prefTierSwitch')) {
        toggleGlassTier();
        if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
        return;
      }
      if (e.target.closest('#prefAnonSwitch')) {
        appState.user.defaultAnon = !appState.user.defaultAnon;
        save();
        renderProfile();
        if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
        notifyToast(appState.user.defaultAnon ? '已开启默认匿名发帖' : '已切换默认实名发帖', 'purple');
        return;
      }
      if (e.target.closest('#copyDevContactRow') && !e.target.closest('[data-stop-prop]')) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText('18530993088').catch(() => {});
        }
        notifyToast('已复制开发者电话：18530993088', 'blue');
        return;
      }
      if (e.target.closest('#copyDevQqRow')) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText('1139631444').catch(() => {});
        }
        notifyToast('已复制官方 QQ 群号：1139631444', 'blue');
        return;
      }
      if (e.target.closest('#iosPwaGuideRow')) {
        notifyToast('Safari 点底部「分享」→「添加到主屏幕」即可安装', 'blue');
        return;
      }
      if (e.target.closest('#prefResetRow')) {
        appState = D.resetState();
        appState.reportedIds = [];
        applyPreferences();
        updateUnreadBadge();
        renderProfile();
        notifyToast('已恢复初始演示数据', 'green');
        return;
      }

      const openUserEl = e.target.closest('[data-open-user]');
      if (openUserEl) {
        e.stopPropagation();
        openUserProfileSheet(openUserEl.dataset.openUser);
        return;
      }

      if (e.target.closest('#jumpFriendsHubBtn')) {
        ui.msgTab = 'friends';
        switchTab('messages');
        $('#msgSegment').querySelectorAll('.lg-tab').forEach((b) => b.classList.toggle('active', b.dataset.msgtab === 'friends'));
        LG.syncTabGroup($('#msgSegment'));
        renderMessages();
        if (getActiveUser() && !IN_SHOWCASE) syncSocialData();
        return;
      }

      const composeVisBtn = e.target.closest('[data-compose-vis]');
      if (composeVisBtn) {
        ui.compose.visibility = composeVisBtn.dataset.composeVis;
        if (ui.compose.visibility === 'friends') ui.compose.isAnonymous = false;
        ui.compose.draftText = ($('#composeText') && $('#composeText').value) || '';
        ui.compose.draftTags = ($('#composeTags') && $('#composeTags').value) || '';
        renderComposeForm();
        return;
      }

      if (e.target.closest('#copyForwardLinkBtn') && ui.forwardingPostId) {
        const link = `${location.origin}${location.pathname}#${ui.forwardingPostId}`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(link).catch(() => {});
        }
        closeAllSheets();
        notifyToast('已复制帖子链接', 'blue');
        return;
      }

      const forwardToBtn = e.target.closest('[data-forward-to]');
      if (forwardToBtn && ui.forwardingPostId) {
        const post = appState.posts.find((p) => p.id === ui.forwardingPostId);
        if (post) sendQuickSocialAction(forwardToBtn.dataset.forwardTo, 'post_share', post);
        return;
      }

      if (e.target.closest('[data-chat-launch-game]')) {
        closeAllSheets();
        launchDuanlianGame();
        return;
      }

      const chatPostCard = e.target.closest('[data-chat-open-post]');
      if (chatPostCard) {
        const pid = chatPostCard.dataset.chatOpenPost;
        if (appState.posts.some((p) => p.id === pid)) {
          openDetailSheet(pid);
        } else {
          notifyToast('原帖可能已删除或尚未同步', 'orange');
        }
        return;
      }

      const friendActBtn = e.target.closest('[data-friend-action]');
      if (friendActBtn) {
        e.stopPropagation();
        if (!requireAuth('好友操作')) return;
        const act = friendActBtn.dataset.friendAction;
        const uid = friendActBtn.dataset.uid;
        const fid = friendActBtn.dataset.fid || (getFriendshipWith(uid).row && getFriendshipWith(uid).row.id) || '';

        if (act === 'chat') {
          openChatWithUser(uid, '好友私聊');
          return;
        }
        if (act === 'poke' || act === 'game') {
          sendQuickSocialAction(uid, act);
          return;
        }
        if (act === 'add') {
          friendActBtn.disabled = true;
          Cloud.sendFriendRequest(uid, '')
            .then(() => syncSocialData())
            .then(() => {
              const relNow = getFriendshipWith(uid).relation;
              notifyToast(relNow === 'friend' ? '你们已成为纸飞机好友 🎉' : '已发送好友申请', 'green');
            })
            .catch((err) => {
              friendActBtn.disabled = false;
              notifyToast(err.message || '发送失败', 'orange');
            });
          return;
        }
        if ((act === 'accept' || act === 'reject') && fid) {
          friendActBtn.disabled = true;
          Cloud.respondFriendRequest(fid, act === 'accept')
            .then(() => syncSocialData())
            .then(() => {
              notifyToast(act === 'accept' ? '已通过好友申请 🎉' : '已忽略该申请', act === 'accept' ? 'green' : 'blue');
            })
            .catch((err) => {
              friendActBtn.disabled = false;
              notifyToast(err.message || '操作失败', 'orange');
            });
          return;
        }
        if (act === 'remove' && fid) {
          friendActBtn.disabled = true;
          Cloud.removeFriendship(fid)
            .then(() => syncSocialData())
            .then(() => notifyToast('已更新好友关系', 'blue'))
            .catch((err) => {
              friendActBtn.disabled = false;
              notifyToast(err.message || '操作失败', 'orange');
            });
          return;
        }
        return;
      }

      const pTab = e.target.closest('[data-ptab]');
      if (pTab) {
        ui.profileTab = pTab.dataset.ptab;
        renderProfile();
      }
    });

    bindSheetDragDismiss();
    bindL2EdgeSwipeBack();
    bindPullToRefresh();
    if (IN_SHOWCASE) bindShowcaseBridge();
  }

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
      tier: resolveGlassTier(),
    });

    applyPreferences();
    syncOfflineBanner();
    renderPulseAndCategories();
    hydrateCachedAnnouncement();
    if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled && appState.posts.length === 0) {
      ui.cloudSyncingFirst = true;
    }
    renderFeed();
    updateUnreadBadge();
    bindEvents();
    handleReturnFromGame();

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
      // 切回前台（离屏超 10 秒）自动静默拉取最新帖子与消息
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - ui.lastCloudSyncAt > 10000) {
          syncFromCloud(true);
        }
      });
      // 前台每 12 秒同步私信/通知（每 48 秒刷全校新帖）；切后台存活期间每 24 秒轻量同步私信并触发系统通知栏提醒
      let tick = 0;
      setInterval(() => {
        tick += 1;
        if (document.visibilityState === 'visible') {
          if (tick % 4 === 0) {
            syncFromCloud(true);
          } else if (getActiveUser()) {
            syncSocialData();
          }
        } else if (getActiveUser() && appState.preferences.bgSystemNotify !== false && tick % 2 === 0) {
          syncSocialData();
        }
      }, 12000);
    }
  }

  init();
})();
