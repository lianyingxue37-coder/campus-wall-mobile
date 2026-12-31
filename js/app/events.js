/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 事件绑定：官网演示桥与全局点击分发
 * bindEvents 绑定所有 DOM 事件；应用内点击统一由 PHONE_CLICK_HANDLERS 按顺序分发到各功能文件。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// ─── 官网展示舞台 postMessage 演示桥（仅 iframe 内监听） ───
function bindShowcaseBridge() {
  window.addEventListener('message', (e) => {
    const msg = e.data;
    if (!msg || msg.source !== 'campus-landing') return;
    if (msg.cmd === 'theme') {
      setTheme(msg.value);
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
    } else if (msg.cmd === 'ai') {
      closeAllSheets();
      if (typeof openAiChatSheet === 'function') {
        openAiChatSheet();
      }
    } else if (msg.cmd === 'social') {
      closeAllSheets();
      ui.msgTab = msg.value || 'chats';
      switchTab('messages');
      const seg = $('#msgSegment');
      if (seg) {
        seg.querySelectorAll('.lg-tab').forEach((b) => {
          b.classList.toggle('active', b.dataset.msgtab === ui.msgTab);
        });
        LG.syncTabGroup(seg);
      }
      renderMessages();
    }
  });
}

// 点击分发顺序与拆分前 app.js 里的判断顺序完全一致。
// 嵌套元素可能同时命中多个选择器，调整顺序会改变点击归属，改动前请确认。
const PHONE_CLICK_HANDLERS = [
  handleShellClick,             // shell.js
  handlePostClick,              // posts.js
  handleChatRowClick,           // social.js
  handleSearchClick,            // feed.js
  handleComposeMediaClick,      // compose.js
  handleReportClick,            // posts.js
  CampusInvites.click,          // invites.js
  handleTrialCardClick,         // trial-wallet.js
  handleAccountClick,           // account.js
  handleComposeSwitchClick,     // compose.js
  handleProfileBadgeClick,      // account.js
  handleAiChatClick,            // ai-chat.js
  handleRoleplayClick,          // ai-chat.js：角色扮演
  handleAiPayClick,             // ai-subscription.js
  handleSettingsClick,          // settings.js
  handleBlockClick,             // social.js
  handleNotificationClick,      // notifications.js
  handleAiSessionClick,         // ai-chat.js
  handleNotificationCardClick,  // notifications.js
  handlePreferenceClick,        // settings.js
  handleUserClick,              // social.js
  handleComposeVisibilityClick, // compose.js
  handleForwardAndFriendClick,  // social.js
  handleShareCardClick,         // share-card.js
  handleDiscoveryClick,         // discovery.js：加载更早的动态、服务器搜索、我的足迹
  handleChemLabClick,           // chem-lab.js：3D 化学实验室启动、复现与问大肥鱼
  handleCardTap,                // navigation.js：点帖子卡片空白处进详情，必须排在最后
];

function bindEvents() {
  scrollViewport.addEventListener('scroll', onViewportScroll, { passive: true });
  bindTagFields();
  $('#backToTopBtn')?.addEventListener('click', () => {
    fx('tap');
    scrollViewportToTop();
  });
  appToast.addEventListener('click', handleToastClick);
  appToast.addEventListener('pointerenter', pauseToast);
  appToast.addEventListener('pointerleave', resumeToast);
  appToast.addEventListener('focusin', pauseToast);
  appToast.addEventListener('focusout', resumeToast);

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
        scrollViewportToTop();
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
    syncFeedInk(true);
    if (ui.feedScope === 'friends' && getActiveUser() && !IN_SHOWCASE) {
      syncSocialData(true);
    }
    renderFeed();
  });
  $('#openFindFriendsQuickBtn')?.addEventListener('click', () => {
    ui.msgTab = 'friends';
    switchTab('messages');
    $('#msgSegment').querySelectorAll('.lg-tab').forEach((b) => b.classList.toggle('active', b.dataset.msgtab === 'friends'));
    LG.syncTabGroup($('#msgSegment'));
    renderMessages();
    if (getActiveUser() && !IN_SHOWCASE) syncSocialData(true);
  });
  const playButton = $('#launchDuanlianBtn');
  playButton?.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') prefetchDuanlianOnce();
  });
  playButton?.addEventListener('focus', prefetchDuanlianOnce);
  playButton?.addEventListener('click', () => {
    launchDuanlianGame();
  });
  window.addEventListener('hashchange', handleReturnFromGame);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) unlockAppOrientation();
    handleReturnFromGame();
  });
  $('#closeGameBtn')?.addEventListener('click', () => closeGameWindow());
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

  // 在首页「匿名」筛选下点加号，发帖页直接是匿名
  $('#openComposeFab').addEventListener('click', () =>
    openComposeSheet(undefined, { anonymous: ui.activeTab === 'feed' && ui.feedSort === 'anon' }));
  $('#feedList').addEventListener('click', (event) => {
    if (!event.target.closest('[data-retry-feed]') || ui.cloudSyncingFirst) return;
    syncFromCloud(true);
  });
  $('#feedStaleNotice')?.addEventListener('click', (event) => {
    if (event.target.closest('[data-retry-stale]')) retryStaleFeed();
  });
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

  // 空收件箱里的「去「好友」找同学」：等同点上面的「好友」分页
  $('#msgList').addEventListener('click', (e) => {
    const go = e.target.closest('[data-goto-msgtab]');
    if (go) $(`#msgSegment [data-msgtab="${go.dataset.gotoMsgtab}"]`)?.click();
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
    // 先记下哪些是未读，撤销时原样放回
    const chatUnread = new Map(appState.chats.map((c) => [c.id, c.unread]));
    const notifUnread = new Map((appState.notifications || []).map((n) => [n.id, n.unread]));
    const readIds = Array.isArray(appState.readNotifIds) ? [...appState.readNotifIds] : [];
    const hadUnread = appState.chats.some((c) => c.unread) || buildAllNotifications().some((n) => n.unread);
    appState.chats.forEach((c) => (c.unread = 0));
    appState.notifications.forEach((n) => (n.unread = false));
    buildAllNotifications().forEach((n) => markNotifRead(n.id));
    save();
    updateUnreadBadge();
    renderMessages();
    fx('switch');
    if (!hadUnread) {
      notifyToast('没有未读的消息和通知', 'green');
      return;
    }
    notifyToast('全部消息与通知已标为已读', 'green', {
      undo: () => {
        appState.chats.forEach((c) => { if (chatUnread.has(c.id)) c.unread = chatUnread.get(c.id); });
        (appState.notifications || []).forEach((n) => { if (notifUnread.has(n.id)) n.unread = notifUnread.get(n.id); });
        appState.readNotifIds = readIds;
        save();
        updateUnreadBadge();
        renderMessages();
        notifyToast('已恢复成未读', 'green');
      },
    });
  });

  $('#aiChatForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('#aiChatInput');
    const val = (inp && inp.value || '').trim();
    if (val && sendAiPrompt(val)) inp.value = '';
  });
  $('#aiStopBtn').addEventListener('click', () => stopAiPrompt());
  $('#aiClearChatBtn')?.addEventListener('click', () => {
    if (ui.ai.sending) return notifyToast('请先停止当前回复', 'blue');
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
  // 只有全部加载成功才说「已刷新」；有没刷新成功的，页面里那一块写着原因和「重试」
  $('#refreshAiSubBtn')?.addEventListener('click', async () => {
    fx('refresh');
    const failed = await openAiSubSheet();
    if (!failed) return;
    if (!failed.length) notifyToast('订单与订阅状态已刷新', 'green');
    else notifyToast(`${failed.map((p) => PAY_PARTS[p].label).join('、')}没刷新成功，可以在页面里单独点「重试」`, 'orange');
  });

  $('#submitPostBtn').addEventListener('click', submitNewPost);
  $('#commentForm').addEventListener('submit', submitComment);
  $('#commentAnonToggle').addEventListener('click', () => {
    ui.commentAnon = !ui.commentAnon;
    closeMentionPicker();
    syncFishReplyActions();
    const btn = $('#commentAnonToggle');
    btn.classList.toggle('active', ui.commentAnon);
    btn.setAttribute('aria-pressed', String(ui.commentAnon));
    btn.textContent = ui.commentAnon ? '匿名' : '实名';
  });
  $('#detailShareBtn').addEventListener('click', () => {
    closeDetailMoreMenu();
    if (ui.detailPostId) handleAction('share', ui.detailPostId);
  });
  $('#detailMoreBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleDetailMoreMenu();
  });
  $('#detailMoreMenu')?.addEventListener('click', (e) => {
    const item = e.target.closest('[data-detail-more]');
    if (!item || !ui.detailPostId) return;
    e.stopPropagation();
    const act = item.dataset.detailMore;
    const post = appState.posts.find((x) => x.id === ui.detailPostId);
    closeDetailMoreMenu();
    if (!post) return;
    if (act === 'copy-text') {
      const txt = String(post.content || '').trim();
      if (txt && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => notifyToast('帖子全文已复制', 'green')).catch(() => notifyToast('复制失败，请手动长按选字', 'orange'));
      } else {
        notifyToast('请手动长按正文选字复制', 'blue');
      }
    } else if (act === 'copy-link') {
      const url = typeof publicPostUrl === 'function' ? publicPostUrl(post.id) : location.href;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => notifyToast('帖子直达链接已复制', 'green')).catch(() => notifyToast('链接复制失败', 'orange'));
      }
    } else if (act === 'edit') {
      handleAction('edit-post', post.id);
    } else if (act === 'block' && post.authorId) {
      const fakeBtn = document.createElement('button');
      fakeBtn.dataset.toggleBlock = post.authorId;
      if (typeof updateBlock === 'function') updateBlock(fakeBtn);
    } else if (act === 'delete') {
      handleAction('delete', post.id);
    } else if (act === 'report') {
      ui.detailReporting = !ui.detailReporting;
      renderDetailSheet(post);
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#detailMoreBtn, #detailMoreMenu')) closeDetailMoreMenu();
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
    clearSheetError('editProfileSheet');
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
      syncSocialData(true);
      fx('send');
      notifyToast('头像、资料与称号已同步保存', 'green');
    } catch (err) {
      showSheetError('editProfileSheet', `资料没保存上：${err.message}。填好的内容都还在，检查网络后再点「保存」`);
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
    clearSheetError('editPostSheet');
    const modCheck = Mod ? Mod.checkContent(nextContent) : { ok: Boolean(nextContent), reason: '正文不能为空' };
    if (!modCheck.ok) {
      showSheetError('editPostSheet', modCheck.reason);
      return;
    }
    const rawTags = ($('#editPostTags')?.value || '').trim();
    const nextTags = rawTags ? rawTags.split(/[\s,#，]+/).filter(Boolean).slice(0, 4) : post.tags;
    if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) {
      try {
        await Cloud.updatePostInteraction(post.id, { content: nextContent, tags: nextTags });
      } catch (error) {
        showSheetError('editPostSheet', `动态没更新：${error.message}。改好的内容还在，检查网络后再点「保存」`);
        return;
      }
    }
    post.content = nextContent;
    post.tags = nextTags;
    save();
    closeAllSheets();
    refreshCurrentTab();
    notifyToast('动态已更新', 'green');
  });

  $('#composeSheetBody')?.addEventListener('input', (e) => {
    if ($('#composeProgress').classList.contains('failed')) setComposeProgress();
    if (e.target.id === 'composeText') updateComposeMeter();
    if (e.target && (e.target.id === 'composeText' || e.target.id === 'composeTags')) {
      ui.compose.draftText = ($('#composeText') && $('#composeText').value) || '';
      ui.compose.draftTags = ($('#composeTags') && $('#composeTags').value) || '';
      saveComposeDraft();
    }
    // 投票选项、价格、地点这些字段也进草稿
    if (e.target?.id?.startsWith('f_')) saveComposeDraft();
  });

  window.addEventListener('offline', () => {
    syncOfflineBanner();
    if (ui.activeTab === 'feed' && !appState.posts.length && ui.feedCategory !== 'hot') renderFeed();
  });
  window.addEventListener('online', () => {
    syncOfflineBanner();
    if ($('#feedList [data-offline-empty]')) renderFeed();
    CampusInvites.resume();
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
    if (chip) sendChatText(chip.dataset.quickReply, { generated: true });
  });
  $('#chatForm').addEventListener('submit', submitChatMessage);
  $('#chatNewMessages').addEventListener('click', () => {
    reachChatEnd();
    const body = $('#chatSheetBody');
    if (motionAllowed()) body.scrollTo({ top: body.scrollHeight, behavior: 'smooth' });
    else body.scrollTop = body.scrollHeight;
  });
  $('#chatSheetBody').addEventListener('scroll', () => {
    if (ui.activeSheet === 'chatSheet' && !$('#chatNewMessages').hidden && chatAtEnd()) reachChatEnd();
  }, { passive: true });

  // 软键盘：二级页面的上边和高度贴着「现在看得见的那一块」，底部输入栏就正好落在键盘上方。
  // 算法在 keyboardFrame()，三种系统行为都要对（tests/feedback-browser.mjs 的 Keyboard 用例逐个模拟）：
  // - iPhone：页面不缩，可见区域变矮；系统还会把整页往上推一段（window 滚动）。只看 offsetTop 会漏掉这一段，
  //   页面画在被推走之前的位置，输入栏就比键盘高出这么多 —— 所以按 pageTop 减去手机屏幕容器自己的位置算
  // - 安卓浏览器 / 大多数安装包：整页直接缩矮，可见区域和页面一样高，什么都不用扣
  // - 个别安卓 WebView：页面已经为键盘缩矮了，可见区域又再扣一次键盘高度 —— 这时按页面高度算，不扣两次
  let fullLayoutHeight = 0; // 没在打字时页面的高度，用来判断页面是不是已经为键盘缩矮了
  let fullLayoutWidth = 0;
  function keyboardFrame(vv, typing) {
    const layoutH = window.innerHeight;
    // 没在打字、或者转了屏：记下现在的整页高度
    if (!typing || window.innerWidth !== fullLayoutWidth) {
      fullLayoutHeight = layoutH;
      fullLayoutWidth = window.innerWidth;
    }
    let height = vv.height;
    const layoutShrank = typing && fullLayoutHeight && layoutH < fullLayoutHeight - 80;
    if (layoutShrank && height < layoutH - vv.offsetTop - 1) height = layoutH - vv.offsetTop;
    const shellTop = phoneScreen ? phoneScreen.offsetTop : 0;
    return {
      top: Math.max(0, Math.round(vv.pageTop - shellTop)),
      height: Math.round(height),
      kb: Math.max(0, Math.round(layoutH - height - vv.offsetTop)),
    };
  }

  function syncMobileKeyboardViewport() {
    const vv = window.visualViewport;
    if (vv) {
      const activeTag = document.activeElement && document.activeElement.tagName;
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
      const frame = keyboardFrame(vv, isTyping);
      const kb = frame.kb;
      const root = document.documentElement.style;
      const vvh = `${frame.height}px`;
      const vvTop = `${frame.top}px`;
      // 值没变就不写，键盘弹出过程中少触发重排
      if (root.getPropertyValue('--vvh') !== vvh) root.setProperty('--vvh', vvh);
      if (root.getPropertyValue('--vv-top') !== vvTop) root.setProperty('--vv-top', vvTop);
      if (root.getPropertyValue('--kb-inset') !== `${kb}px`) root.setProperty('--kb-inset', `${kb}px`);
      document.body.classList.toggle('kb-open', kb > 90 || (isTyping && isMobileDevice()));
      // 键盘弹出时这个事件会连续触发十几次：等它停下来再挪一次输入框，不跟着每一帧来回滚（原来会抖）
      if (isTyping) scheduleRevealFocusedInput();
    }
  }

  // 让输入框刚好露在键盘上方。面板高度已经跟着可见区域缩小，底部输入栏本来就贴着键盘，
  // 所以只在输入框所在的滚动区里挪到「刚好看得见」，不再把整页推到屏幕正中（原来抬得太高）。
  let revealTimer = 0;
  function scheduleRevealFocusedInput() {
    clearTimeout(revealTimer);
    revealTimer = setTimeout(revealFocusedInput, 140);
  }
  function revealFocusedInput() {
    const el = document.activeElement;
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') || el.id === 'searchInput') return;
    // 外层手机屏幕本身不该滚动，被浏览器推上去了就复位
    if (phoneScreen.scrollTop) phoneScreen.scrollTop = 0;
    if (ui.activeSheet === 'chatSheet') {
      const cb = $('#chatSheetBody');
      if (cb) cb.scrollTop = cb.scrollHeight;
      return;
    }
    if (el.closest('.sheet-composer')) return;
    const scroller = el.closest('.sheet-body, .scroll-viewport');
    if (!scroller) return;
    const vv = window.visualViewport;
    const viewBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const area = scroller.getBoundingClientRect();
    const top = area.top + 12;
    const bottom = Math.min(area.bottom, viewBottom) - 12;
    const box = el.getBoundingClientRect();
    if (box.height > bottom - top || box.top < top) scroller.scrollTop -= top - box.top;
    else if (box.bottom > bottom) scroller.scrollTop += box.bottom - bottom;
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
    // 没有 visualViewport 事件的环境（或键盘已经弹着时换了输入框）也挪一次
    setTimeout(() => {
      syncMobileKeyboardViewport();
      scheduleRevealFocusedInput();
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
    if (e.target?.id === 'f_negotiable') {
      syncPriceNegotiable();
      saveComposeDraft();
      return;
    }
    if (e.target?.id?.startsWith('f_')) {
      saveComposeDraft();
      return;
    }
    if (e.target && e.target.id === 'composeFileInput' && e.target.files && e.target.files[0]) {
      const input = e.target;
      const uid = getActiveUser()?.id;
      const files = Array.from(input.files);
      input.disabled = true;
      setComposeProgress(files.length > 1 ? `正在压缩 ${files.length} 张图片` : '正在压缩图片');
      let result = null;
      try {
        result = await addComposePhotos(files);
      } finally {
        if (input.isConnected) {
          input.disabled = false;
          input.value = '';
          setComposeProgress();
        }
      }
      if (uid !== getActiveUser()?.id || ui.activeSheet !== 'composeSheet') return;
      if (result.added) ui.compose.mediaId = '';
      renderComposeForm();
      saveComposeDraft();
      // 结果写在图片区下面，不弹窗
      const notes = [];
      if (result.added) notes.push(`已加上 ${result.added} 张，共 ${composePhotos().length} 张`);
      if (result.dropped) notes.push(`最多 ${MAX_COMPOSE_PHOTOS} 张，多选的 ${result.dropped} 张没加上`);
      if (result.failed.length) notes.push(`${result.failed.length} 张没读出来（${result.failed[0]}），换一张试试`);
      const hint = $('#composePhotoHint');
      if (hint && notes.length) hint.textContent = notes.join('；');
    }
  });

  // 浏览器 / 系统返回：逐级返回（navigation.js）
  window.addEventListener('popstate', handleHistoryPop);

  sheetBackdrop.addEventListener('click', () => goBackOneLevel());
  document.querySelectorAll('[data-close-sheet]').forEach((b) => {
    b.addEventListener('click', () => goBackOneLevel());
  });

  // 应用内的点击统一在这里分发：按 PHONE_CLICK_HANDLERS 的顺序逐个尝试，返回 true 即停止。
  phoneScreen.addEventListener('click', (e) => {
    // 开关被点后所在页面多半整页重画，记下原来的状态，重画完让滑块补一段滑动（motion-pack.js）
    const sw = e.target.closest('.ios-switch[id]');
    const swWasOn = sw ? sw.classList.contains('on') : false;
    for (const handleClick of PHONE_CLICK_HANDLERS) {
      if (handleClick(e)) {
        if (sw) replaySwitchFlip(sw.id, swWasOn);
        return;
      }
    }
  });

  bindSheetDragDismiss();
  bindL2EdgeSwipeBack();
  bindPullToRefresh();
  if (IN_SHOWCASE) bindShowcaseBridge();
}
