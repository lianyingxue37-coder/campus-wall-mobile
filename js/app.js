/**
 * 青柚校园墙（CampusWall Mobile）主交互控制器 v1.2
 * - 彻底剥离应用内伪装灵动岛，改用原生悬浮 Liquid Glass 轻提示 Toast
 * - 合理性全面升级：本人帖子状态管理（已出/已找回/删除）、评论回复与点赞、
 *   私信快捷回复、集市上下文定向发布、下拉刷新、撤销举报、匿名花名一键刷新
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

  let appState = D.loadState();
  if (!Array.isArray(appState.reportedIds)) appState.reportedIds = [];

  const ui = {
    activeTab: 'feed',
    feedCategory: 'all',
    feedSort: 'hot',
    hubTab: 'market',
    hubFilter: '全部',
    msgTab: 'chats',
    profileTab: 'mine',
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
    },
  };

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
    D.saveState(appState);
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
    return isMobileDevice() ? 'lite' : 'flagship';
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
    $('#pulseStrip').innerHTML = D.CAMPUS_PULSE.map(
      (p) => `
      <button type="button" class="pulse-card lg-tactile" data-pulse-post="${p.actionPostId || ''}" data-pulse-cat="${p.actionCat || ''}">
        <span class="pulse-tag ${p.tone}">${esc(p.tag)}</span>
        <span>${esc(p.text)}</span>
      </button>
    `
    ).join('');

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
    const isMine = post.authorId === appState.user.id;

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
            <span>${esc(m.from || '学校南门')}</span>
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

    const canDelete = options.allowDelete && post.authorId === appState.user.id;
    const canUnreport = Boolean(options.allowUnreport);

    return `
      <article class="post-card" data-post-id="${post.id}">
        <div class="post-head">
          <div class="post-author-wrap">
            <div class="avatar" style="background: ${esc(post.avatarBg || '#007AFF')}">${esc(post.avatarText || '校')}</div>
            <div class="post-author-meta">
              <div class="post-author-name">
                <span>${esc(post.author)}</span>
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
    if (ui.feedSort === 'anon') {
      list = list.filter((p) => p.isAnonymous);
    }
    if (ui.feedSort === 'hot') {
      list.sort((a, b) => b.likes + b.comments.length * 4 - (a.likes + a.comments.length * 4));
    } else {
      list.sort((a, b) => b.createdAt - a.createdAt);
    }

    $('#feedCount').textContent = `共 ${list.length} 条校园动态`;
    const feedEl = $('#feedList');
    if (!list.length) {
      feedEl.innerHTML = `<div class="empty-box">该频道暂时还没有内容，点击右下角「+」抢个沙发吧！</div>`;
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

  // ─── 渲染：我的 & Apple 设置分组 ───────────────────────────
  function renderProfile() {
    const u = appState.user;
    const reportedSet = new Set(appState.reportedIds || []);
    const myPosts = appState.posts.filter((p) => p.authorId === u.id);
    const savedPosts = appState.posts.filter((p) => p.bookmarked && !reportedSet.has(p.id));
    const likedPosts = appState.posts.filter((p) => p.liked && !reportedSet.has(p.id));
    const reportedPosts = appState.posts.filter((p) => reportedSet.has(p.id));
    const totalLikesReceived = myPosts.reduce((s, p) => s + p.likes, 0) + 86;

    const currentList =
      ui.profileTab === 'mine'
        ? myPosts
        : ui.profileTab === 'saved'
        ? savedPosts
        : ui.profileTab === 'liked'
        ? likedPosts
        : reportedPosts;

    // 原生 APK/IPA 与演示 iframe 内自动隐藏网页下载入口，符合真实 App 合理性
    const showInstallGroup = !IS_CAPACITOR && !IN_SHOWCASE;

    $('#profileWrap').innerHTML = `
      <div class="profile-card">
        <div class="profile-top">
          <div class="avatar profile-avatar" style="background: ${esc(u.avatarBg)}">${esc(u.avatarText)}</div>
          <div>
            <div class="profile-name-row">
              <span class="profile-name">${esc(u.name)}</span>
              <span class="verified-chip">✓ 校园卡已认证</span>
            </div>
            <div class="profile-college">${esc(u.college)}</div>
            <button type="button" class="alias-refresh-btn lg-tactile" id="refreshAliasBtn">
              <span>匿名花名：${esc(u.anonAlias)}</span>
              <span>↻</span>
            </button>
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
      </div>

      <div class="settings-group-title">云端联机与校园账号（Supabase）</div>
      <div class="settings-group">
        <div class="setting-row" style="cursor: pointer" id="openCloudSheetRow">
          <div>
            <div class="setting-label" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span>多人实时联机后端</span>
              <span class="cloud-status-pill ${Cloud && Cloud.getConfig().enabled ? 'online' : 'local'}">
                ${Cloud && Cloud.getConfig().enabled ? '☁️ 已连接 Supabase' : '本地演示模式'}
              </span>
            </div>
            <div class="setting-sub">
              ${
                Cloud && Cloud.getSession() && Cloud.getSession().user
                  ? `已登录：${esc(Cloud.getSession().user.email)}`
                  : '接入 Supabase 后支持全校实时发帖、评论、举报与真图存储'
              }
            </div>
          </div>
          <span style="font-size: 13px; color: var(--hig-blue); font-weight: 600">配置 ›</span>
        </div>
      </div>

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
        <div class="setting-row">
          <div>
            <div class="setting-label">发帖默认启用匿名马甲</div>
            <div class="setting-sub">自动以「${esc(u.anonAlias)}」发帖保护隐私</div>
          </div>
          <button type="button" class="ios-switch ${u.defaultAnon ? 'on' : ''}" id="prefAnonSwitch" aria-label="默认匿名开关"></button>
        </div>
        <div class="setting-row" style="cursor: pointer" id="prefResetRow">
          <div>
            <div class="setting-label" style="color: var(--hig-red)">重置本地演示数据</div>
            <div class="setting-sub">恢复默认校园帖子、投票、拼车与私信</div>
          </div>
          <span style="font-size: 13px; color: var(--hig-text-3)">恢复 ›</span>
        </div>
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
            <div class="setting-label tabular-nums">开发者联系方式：18530993088</div>
            <div class="setting-sub">点击复制号码，欢迎合作交流或反馈问题</div>
          </div>
          <a href="tel:18530993088" class="cta-chip blue lg-tactile" style="text-decoration:none;min-height:30px;padding:0 12px" data-stop-prop>拨打</a>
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
                  ? '还没有发布过内容，点右下角「+」发一条吧！'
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
    ui.compose.type = presetType || 'confess';
    ui.compose.isAnonymous = ui.compose.type === 'secret' ? true : appState.user.defaultAnon;
    ui.compose.mediaId = '';
    ui.compose.uploadedPhoto = null;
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
            <input class="field-input" id="f_target" placeholder="三教白卫衣同学" />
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
                <option value="食堂">食堂</option>
                <option value="图书馆">图书馆</option>
                <option value="操场">操场</option>
              </select>
            </div>
          </div>
          <div class="field-grid">
            <div>
              <label class="field-label">物品名称</label>
              <input class="field-input" id="f_itemName" placeholder="校园卡 / 耳机" />
            </div>
            <div>
              <label class="field-label">具体地点</label>
              <input class="field-input" id="f_location" placeholder="三教204 / 二食堂" />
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
              <input class="field-input" id="f_campus" value="东区宿舍楼下自提" />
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
              <input class="field-input" id="f_from" placeholder="学校南门" />
            </div>
            <div>
              <label class="field-label">目的地 / 场地</label>
              <input class="field-input" id="f_to" placeholder="高铁站 / 体育馆" />
            </div>
          </div>
          <div class="field-grid">
            <div>
              <label class="field-label">出发时间</label>
              <input class="field-input" id="f_time" placeholder="周六 09:00" />
            </div>
            <div>
              <label class="field-label">费用说明</label>
              <input class="field-input" id="f_cost" value="AA ¥20/人" />
            </div>
          </div>
        </div>
      `;
    } else if (t === 'poll') {
      extraFields = `
        <div class="field-card" style="display:flex; flex-direction:column; gap:8px;">
          <label class="field-label" style="margin-bottom:0">投票选项（至少填写 2 项）</label>
          <input class="field-input" id="f_opt1" placeholder="选项 1（如：支持延长图书馆闭馆时间）" />
          <input class="field-input" id="f_opt2" placeholder="选项 2（如：维持现状）" />
          <input class="field-input" id="f_opt3" placeholder="选项 3（可选）" />
        </div>
      `;
    }

    const placeholders = {
      confess: '写下想对 TA 说的话，或者捞人的时间地点特征...',
      secret: '放心说吧，这里会用随机校园花名保护你的隐私...',
      lost: '详细描述物品特征、遗失或拾获时间以及联系方式...',
      market: '描述物品型号、使用时长、是否支持校内当面验货...',
      carpool: '说明行程安排、行李情况或搭子要求...',
      poll: '发起一个全校同学都关心的投票话题吧...',
      study: '分享学习资料、选课避坑或求助校园问题...',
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
        <textarea class="field-textarea" id="composeText" placeholder="${placeholders[t] || '分享此刻的校园新鲜事...'}"></textarea>
      </div>

      ${extraFields}

      <div class="field-card">
        <label class="field-label">话题标签（空格分隔）</label>
        <input class="field-input" id="composeTags" placeholder="校园日常 期末冲刺" />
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
            <div class="setting-sub">将以「${esc(appState.user.anonAlias)}」展示，不暴露真实院系</div>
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
      meta.from = ($('#f_from')?.value || '').trim() || '学校南门';
      meta.to = ($('#f_to')?.value || '').trim() || '市区高铁站';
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

    let mediaList = [];
    if (ui.compose.uploadedPhoto) {
      if (Cloud && Cloud.getConfig().enabled && ui.compose.uploadedPhoto.blob) {
        try {
          notifyToast('正在上传实拍图至云端...', 'blue');
          const url = await Cloud.uploadImage(ui.compose.uploadedPhoto.blob);
          mediaList = [url];
        } catch {
          mediaList = [ui.compose.uploadedPhoto.dataUrl];
        }
      } else {
        mediaList = [ui.compose.uploadedPhoto.dataUrl];
      }
    } else if (ui.compose.mediaId && D.MEDIA_MAP[ui.compose.mediaId]) {
      mediaList = [D.MEDIA_MAP[ui.compose.mediaId]];
    }

    const isAnon = ui.compose.isAnonymous;
    const newPost = {
      id: `post_${Date.now()}`,
      type: t,
      authorId: appState.user.id,
      author: isAnon ? appState.user.anonAlias : appState.user.name,
      college: isAnon ? '已校内认证 · 匿名' : appState.user.college,
      avatarBg: isAnon ? '#AF52DE' : appState.user.avatarBg,
      avatarText: isAnon ? '匿' : appState.user.avatarText,
      isAnonymous: isAnon,
      createdAt: Date.now(),
      content,
      tags,
      media: mediaList,
      meta,
      likes: 1,
      liked: true,
      bookmarked: false,
      comments: [],
    };

    if (Cloud && Cloud.getConfig().enabled) {
      try {
        const savedRow = await Cloud.createPost(newPost);
        if (savedRow && savedRow.id) newPost.id = savedRow.id;
      } catch (err) {
        notifyToast(`云端同步失败（已存本地）：${err.message}`, 'orange');
      }
    }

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
  }

  // ─── SHEET 2：帖子详情、评论回复与本人删除/他人举报 ────────
  function openDetailSheet(postId) {
    const post = appState.posts.find((p) => p.id === postId);
    if (!post) return;
    ui.detailPostId = postId;
    ui.detailReporting = false;
    const ownerOrReportBtn = $('#detailOwnerOrReportBtn');
    if (ownerOrReportBtn) {
      ownerOrReportBtn.textContent = post.authorId === appState.user.id ? '删除' : '举报';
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
      author: ui.commentAnon ? appState.user.anonAlias : `${appState.user.name} · 计算机学院`,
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
      Cloud.addComment(post.id, newComment).catch(() => {});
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

  // ─── SHEET 5：Supabase 云端联机与校园账号 ──────────────────
  function openCloudSheet() {
    renderCloudSheet();
    openSheet('cloudSheet');
  }

  function renderCloudSheet() {
    const cfg = Cloud ? Cloud.getConfig() : { url: '', anonKey: '', enabled: false };
    const sess = Cloud ? Cloud.getSession() : null;
    $('#cloudSheetBody').innerHTML = `
      <div class="field-card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
          <span style="font-size:14.5px;font-weight:700">Supabase 项目接入</span>
          <span class="cloud-status-pill ${cfg.enabled ? 'online' : 'local'}">${cfg.enabled ? '☁️ 已配置' : '本地演示'}</span>
        </div>
        <div style="font-size:12px;color:var(--hig-text-3);line-height:1.5;margin-bottom:10px;">
          在 Supabase SQL Editor 执行仓库内的 <code>supabase/schema.sql</code> 后，填入 Project URL 与 Anon Key 即可全校多人实时同步发帖、评论、举报与相册图片。
        </div>
        <label class="field-label">Supabase Project URL</label>
        <input class="field-input" id="cloudUrlInput" value="${esc(cfg.url)}" placeholder="https://xxxx.supabase.co" style="margin-bottom:10px" />
        <label class="field-label">Publishable / Anon Key</label>
        <input class="field-input" id="cloudKeyInput" value="${esc(cfg.anonKey)}" placeholder="eyJhbGciOi..." style="margin-bottom:10px" />
        <div style="display:flex;gap:8px;margin-top:4px;">
          <button type="button" class="cta-chip blue lg-tactile" id="saveCloudCfgBtn" style="flex:1;justify-content:center;min-height:40px">测试并启用联机</button>
          ${cfg.enabled ? `<button type="button" class="cta-chip muted lg-tactile" id="clearCloudCfgBtn" style="min-height:40px">切回本地</button>` : ''}
        </div>
      </div>

      <div class="field-card">
        <div style="font-size:14.5px;font-weight:700;margin-bottom:8px;">校园邮箱账号认证</div>
        ${
          sess && sess.user
            ? `<div style="font-size:13px;color:var(--hig-green);margin-bottom:10px;">✓ 当前已登录：${esc(sess.user.email)}</div>
               <button type="button" class="cta-chip muted lg-tactile" id="cloudSignOutBtn">退出校园账号</button>`
            : `<input class="field-input" id="cloudEmailInput" type="email" placeholder="校园邮箱（如 name@school.edu.cn）" style="margin-bottom:8px" />
               <input class="field-input" id="cloudPassInput" type="password" placeholder="密码（至少 6 位）" style="margin-bottom:10px" />
               <div style="display:flex;gap:8px;">
                 <button type="button" class="cta-chip blue lg-tactile" id="cloudSignInBtn" style="flex:1;justify-content:center;min-height:38px">登录</button>
                 <button type="button" class="cta-chip muted lg-tactile" id="cloudSignUpBtn" style="flex:1;justify-content:center;min-height:38px">注册新账号</button>
               </div>`
        }
      </div>
    `;
  }

  async function syncFromCloud(silent = false) {
    if (!Cloud || !Cloud.getConfig().enabled) return false;
    try {
      const cloudPosts = await Cloud.fetchPosts();
      if (cloudPosts.length > 0) {
        appState.posts = cloudPosts;
        save();
        refreshCurrentTab();
      }
      if (!silent) notifyToast(`云端同步成功（${cloudPosts.length} 条帖子）`, 'green');
      return true;
    } catch (err) {
      if (!silent) notifyToast(`云端连接失败：${err.message}`, 'orange');
      return false;
    }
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
      post.likes += post.liked ? 1 : -1;
      save();
      refreshCurrentTab();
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
      notifyToast(`投票成功：${opt.label.slice(0, 12)}`, 'blue');
      return;
    }

    if (action === 'carpool') {
      if (post.meta.joined) {
        post.meta.joined = false;
        post.meta.takenSeats = Math.max(1, post.meta.takenSeats - 1);
        notifyToast('已退出该拼车行程', 'orange');
      } else if (post.meta.takenSeats < post.meta.totalSeats) {
        post.meta.joined = true;
        post.meta.takenSeats += 1;
        // 自动在私信中建立联系会话，方便核对车牌与集合点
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
      return;
    }

    if (action === 'toggle-sold') {
      post.meta.sold = !post.meta.sold;
      save();
      refreshCurrentTab();
      notifyToast(post.meta.sold ? '已标记为「已出」' : '已重新上架该闲置', 'green');
      return;
    }

    if (action === 'toggle-resolved') {
      post.meta.resolved = !post.meta.resolved;
      save();
      refreshCurrentTab();
      notifyToast(post.meta.resolved ? '已标记为「已找回」' : '已重新开启招领状态', 'green');
      return;
    }

    if (action === 'inquire') {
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
      if (p.authorId === appState.user.id) {
        handleAction('delete', p.id);
      } else {
        ui.detailReporting = !ui.detailReporting;
        renderDetailSheet(p);
      }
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
        appState.user.anonAlias = D.pickAnonAlias();
        save();
        renderProfile();
        notifyToast(`已换新花名：${appState.user.anonAlias}`, 'purple');
        return;
      }

      if (e.target.closest('#openCloudSheetRow')) {
        openCloudSheet();
        return;
      }

      if (e.target.closest('#saveCloudCfgBtn')) {
        const url = ($('#cloudUrlInput')?.value || '').trim();
        const key = ($('#cloudKeyInput')?.value || '').trim();
        if (!url || !key) {
          notifyToast('请填写完整的 Supabase URL 和 Key', 'orange');
          return;
        }
        Cloud.saveConfig({ supabaseUrl: url, supabaseAnonKey: key });
        Cloud.testConnection()
          .then(() => {
            renderCloudSheet();
            renderProfile();
            syncFromCloud(false);
          })
          .catch((err) => notifyToast(`连接检测失败：${err.message}`, 'orange'));
        return;
      }

      if (e.target.closest('#clearCloudCfgBtn')) {
        Cloud.saveConfig({ supabaseUrl: '', supabaseAnonKey: '' });
        Cloud.signOut();
        renderCloudSheet();
        renderProfile();
        notifyToast('已切回本地演示模式', 'blue');
        return;
      }

      if (e.target.closest('#cloudSignInBtn') || e.target.closest('#cloudSignUpBtn')) {
        const isSignUp = Boolean(e.target.closest('#cloudSignUpBtn'));
        const email = ($('#cloudEmailInput')?.value || '').trim();
        const pass = ($('#cloudPassInput')?.value || '').trim();
        if (!email || pass.length < 6) {
          notifyToast('请输入有效邮箱及至少 6 位密码', 'orange');
          return;
        }
        const fn = isSignUp ? Cloud.signUp : Cloud.signIn;
        fn(email, pass)
          .then(() => {
            renderCloudSheet();
            renderProfile();
            notifyToast(isSignUp ? '注册成功（请留意邮箱验证）' : '校园账号登录成功', 'green');
          })
          .catch((err) => notifyToast(err.message, 'orange'));
        return;
      }

      if (e.target.closest('#cloudSignOutBtn')) {
        Cloud.signOut();
        renderCloudSheet();
        renderProfile();
        notifyToast('已退出校园账号', 'blue');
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
        notifyToast('已复制开发者联系方式：18530993088', 'blue');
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
    renderFeed();
    updateUnreadBadge();
    bindEvents();

    if (Cloud && Cloud.getConfig().enabled) {
      syncFromCloud(true);
    }
  }

  init();
})();
