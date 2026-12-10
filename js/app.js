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

  const urlParams = new URLSearchParams(window.location.search);
  const IN_SHOWCASE = urlParams.get('showcase') === '1' || window.self !== window.top;
  const IS_CAPACITOR = Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const IS_STANDALONE =
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;

  let appState = D.loadState({ showcase: IN_SHOWCASE });
  if (!Array.isArray(appState.reportedIds)) appState.reportedIds = [];

  const ui = {
    activeTab: 'feed',
    feedCategory: 'all',
    feedSchool: 'all',       // 'all' | 'zihua' | 'sancai'
    feedSort: 'hot',
    hubTab: 'market',
    hubFilter: '全部',
    msgTab: 'chats',
    profileTab: 'mine',
    authMode: 'login',       // 'login' | 'register'
    authChannel: 'phone',    // 'phone' | 'email'
    authSchool: '子华中学',   // '子华中学' | '三彩实验' | '其他学校'
    editSchool: '子华中学',
    activeSheet: null,
    detailPostId: null,
    detailReporting: false,
    commentAnon: false,
    activeChatId: null,
    searchQuery: '',
    compose: {
      type: 'confess',
      isAnonymous: false,
      mediaId: '',
      uploadedPhoto: null,
      draftText: '',
      draftTags: '',
    },
  };

  function getActiveUser() {
    const sess = Cloud && Cloud.getSession();
    if (!sess || !sess.user) return null;
    const p = Cloud.getCachedProfile() || {};
    const rawContact = p.email || (sess.user.user_metadata && sess.user.user_metadata.contact) || sess.user.email || '';
    const displayContact = Cloud.formatDisplayAccount ? Cloud.formatDisplayAccount(rawContact) : rawContact;
    const name = p.nickname || (sess.user.user_metadata && sess.user.user_metadata.nickname) || displayContact.split('@')[0] || '校园同学';
    const college = p.college || (sess.user.user_metadata && sess.user.user_metadata.college) || '本校同学';
    const avatarBg = p.avatar_bg || '#007AFF';
    const anonAlias = p.anon_alias || appState.user.anonAlias || D.pickAnonAlias();
    return {
      id: sess.user.id,
      email: displayContact,
      rawContact,
      name,
      college,
      avatarBg,
      avatarText: name.slice(0, 1).toUpperCase(),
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
    floatingTopbar.classList.toggle('visible', y > 32);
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
    const notifUnread = appState.notifications.filter((n) => n.unread).length;
    const total = chatUnread + notifUnread;
    const badge = $('#msgBadge');
    badge.textContent = total > 99 ? '99+' : String(total);
    badge.classList.toggle('hidden', total === 0);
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
    const schoolBadge = post.isAnonymous ? '' : renderSchoolBadge(post.college);

    return `
      <article class="post-card" data-post-id="${post.id}">
        ${post.meta && post.meta.pinned ? '<div style="margin-bottom:8px;"><span class="tag-chip" style="background:var(--hig-orange-soft);color:var(--hig-orange);font-weight:700">📌 置顶公告</span></div>' : ''}
        <div class="post-head">
          <div class="post-author-wrap">
            <div class="avatar" style="background: ${esc(post.avatarBg || '#007AFF')}">${esc(post.avatarText || '校')}</div>
            <div class="post-author-meta">
              <div class="post-author-name">
                <span>${esc(post.author)}</span>
                ${schoolBadge}
                ${post.isAnonymous ? '<span class="anon-pill">匿名</span>' : ''}
              </div>
              <div class="post-submeta">${esc(post.college)} · ${D.formatRelativeTime(post.createdAt)}</div>
            </div>
          </div>
          <span class="type-badge ${esc(post.type)}">${esc(TYPE_LABELS[post.type] || '动态')}</span>
        </div>

        <div class="post-body" data-action="detail" data-id="${post.id}">${esc(post.content)}</div>
        ${mediaHtml}
        ${renderStructuredModule(post)}
        ${tagsHtml}

        <div class="post-actions">
          <button type="button" class="action-btn lg-tactile ${post.liked ? 'liked' : ''}" data-action="like" data-id="${post.id}">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="${post.liked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
            <span class="tabular-nums">${post.likes}</span>
          </button>

          <button type="button" class="action-btn lg-tactile" data-action="detail" data-id="${post.id}">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
            <span class="tabular-nums">${post.comments.length}</span>
          </button>

          <button type="button" class="action-btn lg-tactile ${post.bookmarked ? 'bookmarked' : ''}" data-action="bookmark" data-id="${post.id}">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="${post.bookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
            <span>${post.bookmarked ? '已藏' : '收藏'}</span>
          </button>

          ${
            canUnreport
              ? `<button type="button" class="action-btn lg-tactile" style="color: var(--hig-blue)" data-action="unreport" data-id="${post.id}">恢复显示</button>`
              : canDelete
              ? `<button type="button" class="action-btn lg-tactile" style="color: var(--hig-red)" data-action="delete" data-id="${post.id}">删除</button>`
              : `<button type="button" class="action-btn lg-tactile" data-action="share" data-id="${post.id}">
                   <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
                   <span>转发</span>
                 </button>`
          }
        </div>
      </article>
    `;
  }

  // ─── 渲染：校园广场 Feed ───────────────────────────────────
  function renderFeed() {
    const reportedSet = new Set(appState.reportedIds || []);
    let list = appState.posts.filter((p) => !reportedSet.has(p.id));
    if (ui.feedCategory !== 'all') {
      list = list.filter((p) => p.type === ui.feedCategory);
    }
    if (ui.feedSchool !== 'all') {
      const kw = ui.feedSchool === 'zihua' ? '子华' : '三彩';
      list = list.filter((p) => {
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

    const schoolPrefix = ui.feedSchool === 'zihua' ? '子华中学 · ' : ui.feedSchool === 'sancai' ? '三彩实验 · ' : '';
    $('#feedCount').textContent = `${schoolPrefix}共 ${list.length} 条动态`;
    const feedEl = $('#feedList');
    if (!list.length) {
      feedEl.innerHTML = `
        <div class="empty-box">
          <div class="school-empty-logos">
            <img class="school-collab-emblem" src="icons/school-zihua.png" alt="子华" style="width:34px;height:34px" />
            <span class="school-collab-x">×</span>
            <img class="school-collab-emblem" src="icons/school-sancai.png" alt="三彩" style="width:34px;height:34px" />
          </div>
          <div style="font-weight:700;color:var(--hig-text-1);margin-bottom:4px">纸飞机 · 子华 × 三彩联校墙</div>
          <div>${schoolPrefix ? '该校频道' : '该频道'}暂时还没有纸飞机落脚，点右下角「+」发出第一条吧！</div>
        </div>`;
      return;
    }
    feedEl.innerHTML = list.map((p) => renderPostCard(p)).join('');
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

  // ─── 渲染：消息与互动 ──────────────────────────────────────
  function renderMessages() {
    const listEl = $('#msgList');
    if (ui.msgTab === 'chats') {
      if (!appState.chats.length) {
        listEl.innerHTML = `<div class="empty-box">暂无私信会话，在闲置、失物或拼车中联系同学后会显示在这里。</div>`;
        return;
      }
      listEl.innerHTML = appState.chats
        .map((c) => {
          const last = c.messages[c.messages.length - 1] || { text: '点击开始对话', time: '' };
          return `
            <article class="chat-row lg-tactile" data-open-chat="${c.id}">
              <div class="avatar" style="background: ${esc(c.avatarBg)}">${esc(c.avatarText)}</div>
              <div class="chat-row-body">
                <div class="chat-row-top">
                  <span class="chat-peer-name">${esc(c.peerName)}</span>
                  <span class="chat-time tabular-nums">${esc(last.time)}</span>
                </div>
                <div class="chat-context">${esc(c.contextBadge)}</div>
                <div class="chat-preview">${esc(last.text)}</div>
              </div>
              ${c.unread > 0 ? `<span class="unread-badge tabular-nums">${c.unread}</span>` : ''}
            </article>
          `;
        })
        .join('');
    } else {
      if (!appState.notifications.length) {
        listEl.innerHTML = `<div class="empty-box">暂无赞与互动提醒。</div>`;
        return;
      }
      listEl.innerHTML = appState.notifications
        .map(
          (n) => `
        <article class="chat-row">
          <div class="avatar" style="background: var(--hig-${n.color}); width: 36px; height: 36px; font-size: 14px;">
            ${n.icon === 'heart' ? '♥' : n.icon === 'comment' ? '评' : '✦'}
          </div>
          <div class="chat-row-body">
            <div style="font-size: 14px; font-weight: 500; color: var(--hig-text-1)">${esc(n.text)}</div>
            <div class="chat-time" style="margin-top: 3px">${esc(n.time)}</div>
          </div>
          ${n.unread ? `<span class="unread-badge" style="min-width: 10px; height: 10px; padding: 0;"></span>` : ''}
        </article>
      `
        )
        .join('');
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
          <div class="avatar profile-avatar" style="background: ${esc(me.avatarBg)}">${esc(me.avatarText)}</div>
          <div style="flex:1;min-width:0;">
            <div class="profile-name-row">
              <span class="profile-name">${esc(me.name)}</span>
              <span class="verified-chip">✓ 已登录</span>
            </div>
            <div class="profile-college">${esc(me.college)}</div>
            <div class="profile-college" style="font-size:11.5px;color:var(--hig-text-4)">${esc(me.email)}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
              <button type="button" class="alias-refresh-btn lg-tactile" style="margin-top:0" id="refreshAliasBtn">
                <span>匿名花名：${esc(me.anonAlias)}</span>
                <span>↻</span>
              </button>
              <button type="button" class="alias-refresh-btn lg-tactile" style="margin-top:0;background:var(--hig-blue-soft);color:var(--hig-blue)" id="openEditProfileBtn">编辑资料</button>
            </div>
          </div>
        </div>
        <div class="profile-stats tabular-nums">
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

      <div class="settings-group-title">外观与光学偏好</div>
      <div class="settings-group">
        <div class="setting-row">
          <div>
            <div class="setting-label">深空暗黑外观</div>
            <div class="setting-sub">纸感白 / 深空黑双物理材质</div>
          </div>
          <button type="button" class="ios-switch ${appState.preferences.theme === 'dark' ? 'on' : ''}" id="prefThemeSwitch" aria-label="切换深色模式"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">WebGL2 真折射（光学实验室）</div>
            <div class="setting-sub">移动端默认轻量 CSS 保障丝滑，可按需开启</div>
          </div>
          <button type="button" class="ios-switch ${resolveGlassTier() === 'flagship' ? 'on' : ''}" id="prefTierSwitch" aria-label="切换WebGL2折射"></button>
        </div>
        ${
          me
            ? `
          <div class="setting-row">
            <div>
              <div class="setting-label">发帖默认启用匿名马甲</div>
              <div class="setting-sub">自动以「${esc(me.anonAlias)}」发帖保护隐私</div>
            </div>
            <button type="button" class="ios-switch ${me.defaultAnon ? 'on' : ''}" id="prefAnonSwitch" aria-label="默认匿名开关"></button>
          </div>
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
        <div class="settings-group-title">高速线路与多端安装</div>
        <div class="settings-group">
          ${(() => {
            const h = location.hostname || '';
            const isEdgeOne = /edgeone\.(dev|app|site|cool)$/i.test(h);
            const isCf = /\.pages\.dev$/i.test(h);
            const curLabel = isEdgeOne ? '腾讯云 EdgeOne 国际版' : isCf ? 'Cloudflare Pages 边缘线路' : 'GitHub Pages 镜像站';
            const altHref = isEdgeOne ? 'https://campus-wall-mobile.pages.dev/app' : 'https://campus-wall-mobile.edgeone.dev/app.html';
            const altName = isEdgeOne ? 'Cloudflare 边缘线路' : '腾讯云 EdgeOne 线路';
            return `
              <a class="setting-row" style="text-decoration:none" href="${altHref}">
                <div>
                  <div class="setting-label">当前线路：${curLabel}</div>
                  <div class="setting-sub">数据实时互通 · 如感延迟可一键切至${altName}</div>
                </div>
                <span style="font-size: 13px; color: var(--hig-blue); font-weight: 600">切换 ›</span>
              </a>`;
          })()}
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

  // ─── Sheet 统一管理（景深微缩 + 下拉关闭手势） ──────────────
  function openSheet(sheetId) {
    closeAllSheets(false);
    const el = $(`#${sheetId}`);
    if (!el) return;
    ui.activeSheet = sheetId;
    sheetBackdrop.classList.add('open');
    el.classList.add('open');
    phoneScreen.classList.add('sheet-open');
    LG.wake();
  }

  function closeAllSheets(clearBackdrop = true) {
    document.querySelectorAll('.ios-sheet.open').forEach((s) => {
      s.classList.remove('open', 'dragging');
      s.style.transform = '';
    });
    if (clearBackdrop) {
      sheetBackdrop.classList.remove('open');
      phoneScreen.classList.remove('sheet-open');
      ui.activeSheet = null;
    }
    phoneScreen.scrollTop = 0;
    LG.wake();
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

  // ─── 下拉刷新手势（Pull-to-Refresh） ───────────────────────
  function bindPullToRefresh() {
    let startY = 0;
    let pulling = false;
    let pullDist = 0;

    scrollViewport.addEventListener(
      'touchstart',
      (e) => {
        if (scrollViewport.scrollTop <= 0 && e.touches.length === 1) {
          startY = e.touches[0].clientY;
          pulling = true;
          pullDist = 0;
        }
      },
      { passive: true }
    );

    scrollViewport.addEventListener(
      'touchmove',
      (e) => {
        if (!pulling || scrollViewport.scrollTop > 0) return;
        const dy = e.touches[0].clientY - startY;
        if (dy > 14) {
          pullDist = Math.min(72, dy * 0.48);
          scrollViewport.style.transform = `translateY(${pullDist}px)`;
          ptrIndicator.classList.add('active');
          ptrLabel.textContent = pullDist > 52 ? '松手立即刷新' : '下拉刷新校园动态';
        }
      },
      { passive: true }
    );

    const endPull = () => {
      if (!pulling) return;
      pulling = false;
      scrollViewport.style.transform = '';
      if (pullDist > 52) {
        ptrLabel.textContent = '正在刷新...';
        setTimeout(async () => {
          if (Cloud && Cloud.getConfig().enabled) {
            await syncFromCloud(true);
          }
          refreshCurrentTab();
          ptrIndicator.classList.remove('active');
          notifyToast('校园动态已更新', 'blue');
        }, 480);
      } else {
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
    ui.compose.type = presetType || 'confess';
    ui.compose.isAnonymous = ui.compose.type === 'secret' ? true : Boolean(me && me.defaultAnon);
    ui.compose.mediaId = '';
    ui.compose.uploadedPhoto = null;
    ui.compose.draftText = '';
    ui.compose.draftTags = '';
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

      <div class="settings-group">
        <div class="setting-row">
          <div>
            <div class="setting-label">开启匿名隐身发布</div>
            <div class="setting-sub">将以「${esc((getActiveUser() && getActiveUser().anonAlias) || appState.user.anonAlias)}」展示，不暴露真实姓名与班级</div>
          </div>
          <button type="button" class="ios-switch ${ui.compose.isAnonymous ? 'on' : ''}" id="composeAnonSwitch" aria-label="匿名发布"></button>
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
    const isAnon = ui.compose.isAnonymous;
    const newPost = {
      id: tempId,
      type: t,
      authorId: me.id,
      author: isAnon ? me.anonAlias : me.name,
      college: isAnon ? '已认证 · 匿名' : me.college,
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

    appState.posts.unshift(newPost);
    save();
    closeAllSheets();

    ui.feedCategory = 'all';
    ui.feedSort = 'latest';
    document.querySelectorAll('#sortPills .sort-pill').forEach((b) => {
      b.classList.toggle('active', b.dataset.sort === 'latest');
    });
    renderPulseAndCategories();
    switchTab('feed');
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
  function openDetailSheet(postId) {
    const post = appState.posts.find((p) => p.id === postId);
    if (!post) return;
    ui.detailPostId = postId;
    ui.detailReporting = false;
    const me = getActiveUser();
    const ownerOrReportBtn = $('#detailOwnerOrReportBtn');
    if (ownerOrReportBtn) {
      ownerOrReportBtn.textContent = me && post.authorId === me.id ? '删除' : '举报';
    }
    renderDetailSheet(post);
    openSheet('detailSheet');
  }

  function renderDetailSheet(post) {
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

    const commentsHtml = post.comments.length
      ? post.comments
          .map(
            (c) => `
          <div class="comment-item">
            <div class="comment-head">
              <span class="comment-author">${esc(c.author)} ${c.isAnonymous ? '<span class="anon-pill">匿名</span>' : ''}</span>
              <span class="comment-time">${esc(c.time)}</span>
            </div>
            <div class="comment-text">${esc(c.text)}</div>
            <div class="comment-foot">
              <button type="button" class="comment-mini-btn ${c.liked ? 'liked' : ''}" data-like-comment="${c.id}">
                ♥ <span class="tabular-nums">${c.likes || 0}</span>
              </button>
              <button type="button" class="comment-mini-btn" data-reply-comment="${esc(c.author)}">回复</button>
            </div>
          </div>
        `
          )
          .join('')
      : `<div class="empty-box" style="padding: 22px">还没有评论，快来发表第一条温暖留言吧～</div>`;

    $('#detailSheetBody').innerHTML = `
      ${reportPanel}
      ${renderPostCard(post)}
      <div style="margin-top: 16px; font-size: 13px; font-weight: 600; color: var(--hig-text-3); padding: 0 4px;">
        全部评论 (${post.comments.length})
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
      Cloud.addComment(post.id, newComment).catch((err) => notifyToast(`评论同步失败：${err.message}`, 'orange'));
    }
    notifyToast('评论已送达', 'blue');
  }

  // ─── SHEET 3：校内私信实时聊天 ─────────────────────────────
  function openOrCreateChat(peerName, peerCollege, avatarBg, avatarText, contextBadge, starterMsg, openNow = true) {
    let chat = appState.chats.find((c) => c.peerName === peerName);
    if (!chat) {
      chat = {
        id: `chat_${Date.now()}`,
        peerName,
        peerCollege: peerCollege || '本校同学',
        avatarBg: avatarBg || '#007AFF',
        avatarText: avatarText || peerName.slice(0, 1),
        unread: 0,
        contextBadge,
        messages: [],
      };
      appState.chats.unshift(chat);
    } else if (contextBadge) {
      chat.contextBadge = contextBadge;
    }
    if (starterMsg) {
      const now = new Date();
      const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      chat.messages.push({ id: `m_${Date.now()}`, from: 'me', text: starterMsg, time: t });
    }
    save();
    if (openNow) openChatSheet(chat.id);
    return chat;
  }

  function openChatSheet(chatId) {
    const chat = appState.chats.find((c) => c.id === chatId);
    if (!chat) return;
    ui.activeChatId = chatId;
    chat.unread = 0;
    save();
    updateUnreadBadge();
    if (ui.activeTab === 'messages') renderMessages();

    $('#chatSheetTitle').textContent = chat.peerName;
    renderChatMessages(chat);
    openSheet('chatSheet');
  }

  function renderChatMessages(chat) {
    const body = $('#chatSheetBody');
    body.innerHTML = `
      <div class="chat-context-banner">${esc(chat.contextBadge)}</div>
      <div class="chat-thread">
        ${chat.messages
          .map(
            (m) => `
          <div class="bubble-row ${m.from}">
            <div class="bubble">${esc(m.text)}</div>
            <span class="bubble-time tabular-nums">${esc(m.time)}</span>
          </div>
        `
          )
          .join('')}
      </div>
    `;
    body.scrollTop = body.scrollHeight;
  }

  function sendChatText(text) {
    if (!text || !ui.activeChatId) return;
    const chat = appState.chats.find((c) => c.id === ui.activeChatId);
    if (!chat) return;

    const now = new Date();
    const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    chat.messages.push({ id: `m_${Date.now()}`, from: 'me', text, time: t });
    save();
    renderChatMessages(chat);

    setTimeout(() => {
      const replies = [
        '收到啦！我下课后在图书馆门口或者二食堂那边都方便碰面～',
        '好的没问题，待会儿我把细节发你确认一下！',
        '太好了，谢谢同学！晚上七点左右可以吗？',
      ];
      chat.messages.push({
        id: `m_${Date.now()}_r`,
        from: 'peer',
        text: replies[Math.floor(Math.random() * replies.length)],
        time: t,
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

  function submitChatMessage(e) {
    e.preventDefault();
    const input = $('#chatInput');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    sendChatText(text);
  }

  // ─── SHEET 4：全校实时搜索 ─────────────────────────────────
  function openSearchSheet() {
    renderSearchSheet();
    openSheet('searchSheet');
    setTimeout(() => $('#searchInput')?.focus(), 180);
  }

  function renderSearchSheet() {
    const q = ui.searchQuery.trim().toLowerCase();
    const reportedSet = new Set(appState.reportedIds || []);
    const matches = q
      ? appState.posts.filter((p) => {
          if (reportedSet.has(p.id)) return false;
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

    $('#searchSheetBody').innerHTML = `
      <div class="search-input-wrap">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--hig-text-3)" stroke-width="2.1" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" id="searchInput" value="${esc(ui.searchQuery)}" placeholder="搜索表白、失物、iPad、拼车、食堂..." autocomplete="off" />
      </div>

      ${
        !q
          ? `<div style="font-size:12.5px;font-weight:600;color:var(--hig-text-3);margin-bottom:8px;">校园大家都在搜</div>
             <div class="hot-grid">
               ${D.HOT_SEARCHES.map((w) => `<button type="button" class="filter-chip lg-tactile" data-hot-word="${esc(w)}">${esc(w)}</button>`).join('')}
             </div>`
          : matches.length
          ? `<div style="font-size:12px;color:var(--hig-text-3);margin-bottom:10px;">找到 ${matches.length} 条相关校园内容</div>
             <div style="display:flex;flex-direction:column;gap:10px;">${matches.map((p) => renderPostCard(p)).join('')}</div>`
          : `<div class="empty-box">未找到包含「${esc(ui.searchQuery)}」的内容，换个关键词试试吧。</div>`
      }
    `;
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

  // ─── SHEET 6：编辑个人资料 ─────────────────────────────────
  function renderEditProfileSheet(me, gradeVal) {
    $('#editProfileSheetBody').innerHTML = `
      <div class="field-card">
        <label class="field-label">个人昵称</label>
        <input class="field-input" id="editNickInput" value="${esc(me.name)}" placeholder="输入昵称" style="margin-bottom:10px" />
        <label class="field-label">所属学校（发帖亮出对应小校徽）</label>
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
        <input class="field-input" id="editCollegeInput" value="${esc(gradeVal)}" placeholder="如：八年级 · 3班 / 九年级" />
      </div>
    `;
  }

  function openEditProfileSheet() {
    const me = getActiveUser();
    if (!me) return openAuthSheet('login');
    const parsed = parseSchoolCollege(me.college);
    ui.editSchool = parsed.school;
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
      if (cached) renderAnnouncementBar(cached);
    } catch {}
  }

  async function syncAnnouncement() {
    if (IN_SHOWCASE || !Cloud || !Cloud.fetchAnnouncement) return;
    const ann = await Cloud.fetchAnnouncement();
    try {
      localStorage.setItem(ANN_CACHE_KEY, JSON.stringify(ann || { enabled: false }));
    } catch {}
    renderAnnouncementBar(ann);
  }

  async function syncFromCloud(silent = false) {
    if (IN_SHOWCASE || !Cloud || !Cloud.getConfig().enabled) return false;
    try {
      const [cloudPosts] = await Promise.all([Cloud.fetchPosts(), syncAnnouncement()]);
      const prevMap = new Map(appState.posts.map((p) => [p.id, p]));
      appState.posts = cloudPosts.map((cp) => {
        const old = prevMap.get(cp.id);
        return old ? { ...cp, liked: Boolean(old.liked), bookmarked: Boolean(old.bookmarked) } : cp;
      });
      save();
      refreshCurrentTab();
      if (!silent) notifyToast('校园动态已同步', 'green');
      return true;
    } catch (err) {
      if (!silent) notifyToast(`同步失败：${err.message}`, 'orange');
      return false;
    }
  }

  // ─── 《断链 · 1V1 格斗》直跳强制横屏与连贯返回桥 ───────────
  const GAME_DUANLIAN_URL = 'https://duanliangame.github.io/';
  // 实测腾讯云 EdgeOne 国际版拉取 1.43MB 游戏单文件比 CF 快 1 倍+，全平台优先走 EdgeOne 极速桥
  const GAME_BRIDGE_ORIGIN = 'https://campus-wall-mobile.edgeone.dev';
  let gamePrefetched = false;

  function buildDuanlianBridgeUrl() {
    const returnUrl = `${location.origin}${location.pathname}#tab=games&from=game`;
    const bridgeOrigin = /\.edgeone\.(dev|app|site|cool)$/i.test(location.hostname)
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
      save();
      refreshCurrentTab();
      if (Cloud && Cloud.getConfig().enabled) {
        Cloud.updatePostInteraction(post.id, { likes_count: post.likes }).catch(() => {});
      }
      if (post.liked) notifyToast('已赞 · 为同学助力', 'pink');
      return;
    }

    if (action === 'bookmark') {
      post.bookmarked = !post.bookmarked;
      save();
      refreshCurrentTab();
      notifyToast(post.bookmarked ? '已加入我的收藏' : '已取消收藏', 'orange');
      return;
    }

    if (action === 'hug') {
      post.meta.hugged = !post.meta.hugged;
      post.meta.hugs = (post.meta.hugs || 0) + (post.meta.hugged ? 1 : -1);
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
          false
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
        `同学你好！我在校园墙看到你出的闲置（¥${post.meta.price}），请问还在吗？`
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
        `同学你好！关于你在「${post.meta.location}」发布的「${post.meta.itemName}」，我想核对认领一下～`
      );
      return;
    }

    if (action === 'share') {
      const link = `${location.origin}${location.pathname}#${post.id}`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).catch(() => {});
      }
      notifyToast('已复制帖子链接', 'blue');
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

    $('#bottomTabBar').addEventListener('click', (e) => {
      const tabBtn = e.target.closest('[data-tab]');
      if (tabBtn) switchTab(tabBtn.dataset.tab);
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
      save();
      updateUnreadBadge();
      renderMessages();
      notifyToast('全部消息已标为已读', 'green');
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

    $('#saveProfileBtn')?.addEventListener('click', async () => {
      const me = getActiveUser();
      if (!me) return;
      const nickname = ($('#editNickInput')?.value || '').trim();
      const grade = ($('#editCollegeInput')?.value || '').trim();
      const college = formatSchoolCollege(ui.editSchool, grade);
      if (!nickname) {
        notifyToast('昵称不能为空', 'orange');
        return;
      }
      try {
        await Cloud.upsertProfile({
          id: me.id,
          email: me.rawContact || me.email,
          nickname,
          college,
          avatar_bg: me.avatarBg,
          anon_alias: me.anonAlias,
        });
        closeAllSheets();
        renderProfile();
        notifyToast('个人资料已保存', 'green');
      } catch (err) {
        notifyToast(`保存失败：${err.message}`, 'orange');
      }
    });

    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) {
        document.body.classList.remove('is-web-fullscreen');
      }
      updateFullscreenIcons();
      requestAnimationFrame(() => LG.syncTabs());
    });

    $('#quickReplyBar').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-quick-reply]');
      if (chip) sendChatText(chip.dataset.quickReply);
    });
    $('#chatForm').addEventListener('submit', submitChatMessage);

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

    $('#searchSheetBody').addEventListener('input', (e) => {
      if (e.target.id === 'searchInput') {
        ui.searchQuery = e.target.value;
        const pos = e.target.selectionStart;
        renderSearchSheet();
        const inp = $('#searchInput');
        if (inp) {
          inp.focus();
          inp.setSelectionRange(pos, pos);
        }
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
          c.likes = (c.likes || 0) + (c.liked ? 1 : -1);
          save();
          renderDetailSheet(p);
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
            refreshCurrentTab();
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
        refreshCurrentTab();
        notifyToast('已退出登录', 'blue');
        return;
      }

      if (e.target.closest('#composeAnonSwitch')) {
        ui.compose.isAnonymous = !ui.compose.isAnonymous;
        $('#composeAnonSwitch').classList.toggle('on', ui.compose.isAnonymous);
        return;
      }

      if (e.target.closest('#prefThemeSwitch')) {
        toggleTheme();
        return;
      }
      if (e.target.closest('#prefTierSwitch')) {
        toggleGlassTier();
        return;
      }
      if (e.target.closest('#prefAnonSwitch')) {
        appState.user.defaultAnon = !appState.user.defaultAnon;
        save();
        renderProfile();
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

      const pTab = e.target.closest('[data-ptab]');
      if (pTab) {
        ui.profileTab = pTab.dataset.ptab;
        renderProfile();
      }
    });

    bindSheetDragDismiss();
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
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    LG.init({
      host: phoneScreen,
      tier: resolveGlassTier(),
    });

    applyPreferences();
    renderPulseAndCategories();
    hydrateCachedAnnouncement();
    renderFeed();
    updateUnreadBadge();
    bindEvents();
    handleReturnFromGame();

    // 真实应用启动后同步云端真实帖子（官网演示机只展示演示样本，不拉取真实空库）
    if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) {
      syncFromCloud(true);
    }
  }

  init();
})();
