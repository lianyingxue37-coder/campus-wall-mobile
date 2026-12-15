/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 集市、消息、我的 三个标签页的渲染
 * 集市与校园服务（Hub）、私信 / 好友 / 通知中枢、「我的」个人页。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// ─── 渲染：集市与校园服务（Hub） ───────────────────────────
const MARKET_CATEGORY_ICONS = { 数码: '📱', 教材: '📚', 代步: '🚲', 日用: '🧺' };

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
            const img = p.media && p.media[0];
            // 没配图就放中性的分类占位，不再拿平板示例图冒充实物
            const cover = img
              ? `<img class="market-tile-img" src="${esc(img)}" alt="闲置实拍" />`
              : `<div class="market-tile-img market-tile-noimg" role="img" aria-label="没有实拍图">
                   <span aria-hidden="true">${MARKET_CATEGORY_ICONS[m.category] || '🛍️'}</span>
                   <small>没有实拍图</small>
                 </div>`;
            return `
                <article class="market-tile lg-tactile ${m.sold ? 'sold' : ''}" data-action="detail" data-id="${p.id}">
                  ${cover}
                  <div class="market-tile-body">
                    <div class="market-tile-title">${esc(p.content)}</div>
                    <div class="market-tile-price tabular-nums">${m.sold ? '已售出' : esc(marketPriceText(m))}</div>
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
      actionsHtml = `<button type="button" class="friend-mini-btn primary lg-tactile" data-friend-action="add" data-uid="${esc(u.id)}">${friendAddLabel()}</button>`;
    }
  }

  return `
      <article class="friend-row">
        <div class="x-avatar-col">
          <button type="button" class="avatar x-avatar-btn" data-open-user="${esc(u.id)}" style="background:${esc(u.avatar_bg || '#007AFF')};width:42px;height:42px;font-size:16px">${renderAvatarInner(u.avatar_url, (u.nickname || '同').slice(0, 1))}</button>
          ${online ? '<span class="x-online-dot" role="img" aria-label="在线"></span>' : ''}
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
          ? `官方大模型特权 · 剩余 ${formatTok(aiSt.remaining_tokens)}`
          : aiSt.period === 'plan'
            ? `${aiSt.tier_name || '已订阅'} · 本周期剩 ${formatTok(aiSt.remaining_tokens)} / ${formatTok(aiSt.limit_tokens)}`
            : aiSt.expires_at
              ? `已订阅至 ${new Date(aiSt.expires_at).toLocaleDateString('zh-CN')} · 今日剩 ${formatTok(aiSt.remaining_tokens)}`
              : `已订阅 · 剩余 ${formatTok(aiSt.remaining_tokens)}`
        : aiSt
          ? `免费版每周 10万 tok · 本周剩 ${formatTok(aiSt.remaining_tokens)}`
          : `DeepSeek 大模型 · 随聊 / 深度思考 / 角色扮演 · 每周免费 10万 tok`;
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

    // 游客：顶部同样展示蓝色大肥鱼入口（点开可预览随聊/深度思考/角色扮演，发消息时引导登录）
    if (!me && !IN_SHOWCASE) {
      listEl.innerHTML = `${fishCardHtml}
          <div class="empty-box">
            <div style="font-size:28px;margin-bottom:8px" aria-hidden="true">💬</div>
            <div style="font-weight:700;color:var(--hig-text-1);margin-bottom:6px">登录后才能私信同学</div>
            <div style="margin-bottom:14px">登录后可以和好友 1V1 私信、发送私密图片，收到闲置、失物的询问，也能和蓝色大肥鱼畅聊。</div>
            <button type="button" class="cta-chip blue lg-tactile" id="openLoginBtn" style="min-height:44px;padding:0 20px">登录后查看私信</button>
          </div>`;
      return;
    }
    const visibleChats = appState.chats.filter((c) => !c.peerId || !isUserBlocked(c.peerId));
    if (!visibleChats.length) {
      listEl.innerHTML = `${fishCardHtml}
          <div class="empty-box">
            <div style="font-weight:700;color:var(--hig-text-1);margin-bottom:6px">还没有私信</div>
            <div style="margin-bottom:14px">去「好友」加几个同学，或者在闲置、失物、拼车里点「私聊」发起对话。</div>
            <button type="button" class="cta-chip blue lg-tactile" data-goto-msgtab="friends" style="min-height:44px;padding:0 20px">去「好友」找同学</button>
          </div>`;
      return;
    }
    // 逐条比较替换：后台每 12 秒同步时列表不再整块闪一下（见 live-list.js）
    patchListHtml(listEl, `${fishCardHtml}${visibleChats
      .map((c) => {
        const last = c.messages[c.messages.length - 1] || { text: '点击开始对话', time: '' };
        const peerProf = c.peerId ? social.profileMap[c.peerId] : null;
        const online = peerProf && isUserOnline(peerProf.last_seen_at);
        return `
            <article class="chat-row lg-tactile" data-open-chat="${c.id}">
              <div class="x-avatar-col">
                <div class="avatar" style="background: ${esc((peerProf && peerProf.avatar_bg) || c.avatarBg)}">${renderAvatarInner(peerProf && peerProf.avatar_url, c.avatarText)}</div>
                ${online ? '<span class="x-online-dot" role="img" aria-label="在线"></span>' : ''}
              </div>
              <div class="chat-row-body">
                <div class="chat-row-top">
                  <span class="chat-peer-name">${esc(c.peerName)}${renderTitleBadge(peerProf && peerProf.equipped_title, 'sm', peerProf)} ${renderSchoolBadge(c.peerCollege)}</span>
                  <span class="chat-time tabular-nums">${esc(last.time)}</span>
                </div>
                <div class="chat-context">${esc(c.contextBadge || '好友私聊')}</div>
                <div class="chat-preview">${esc(chatImagePreview(last) || last.text)}</div>
              </div>
              ${c.unread > 0 ? `<span class="unread-badge tabular-nums">${c.unread}</span>` : ''}
            </article>
          `;
      })
      .join('')}`);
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

    // 逐条比较替换；入场动画只给新出现的通知，序号不写进内容里，避免插入一条新通知就让整列重播
    const addedNotifs = patchListHtml(listEl, `${filterBar}${filtered
      .map(
        (n) => `
        <article class="x-notif-card ${n.unread ? 'unread' : ''}" data-open-notif="${esc(n.id)}">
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
      .join('')}`);
    addedNotifs.forEach((el, i) => el.style.setProperty('--stagger', String(Math.min(i, 8))));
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
      ${me && !IN_SHOWCASE ? '<div id="inviteNotice" role="status"></div>' : ''}
      <div class="school-collab-card">
        <div class="school-collab-logos school-collab-logos-4">
          <img class="school-collab-emblem" src="icons/school-zihua.png" alt="巩义市子华初级中学" />
          <img class="school-collab-emblem" src="icons/school-sancai.png" alt="巩义市三彩实验学校" />
          <img class="school-collab-emblem" src="icons/school-yichu.png" alt="巩义市第一初级中学" />
          <img class="school-collab-emblem" src="icons/school-sichu.png" alt="巩义市第四初级中学" />
        </div>
        <div class="school-collab-meta">
          <div class="school-collab-title">纸飞机 · 子华 × 三彩 × 一初 × 四初</div>
          <div class="school-collab-sub">主打服务子华中学、三彩实验、第一初中与第四初中，也欢迎周边同学交流</div>
        </div>
      </div>

      ${accountCardHtml}
      ${
        me && !IN_SHOWCASE
          ? '<div id="checkinCard"></div><div id="inviteProfile"></div>'
          : !IN_SHOWCASE
            ? `
            <div class="guest-growth-stack">
              <div class="guest-growth-card">
                <div class="guest-growth-main">
                  <span class="guest-growth-icon" aria-hidden="true">☀️</span>
                  <div>
                    <div class="guest-growth-title">每日签到 · 领积分与限定称号</div>
                    <div class="guest-growth-sub">每天 +10 积分，连签 7 天解锁「晨光」、80 分可换大肥鱼体验</div>
                  </div>
                </div>
                <button type="button" class="friend-mini-btn primary lg-tactile" data-guest-auth="每日签到">去签到</button>
              </div>
              <div class="guest-growth-card invite-accent">
                <div class="guest-growth-main">
                  <span class="guest-growth-icon" aria-hidden="true">✈️</span>
                  <div>
                    <div class="guest-growth-title">邀请同学 · 领 3 天 50 万 tok 体验卡</div>
                    <div class="guest-growth-sub">新同学注册并首发帖或评论后，自动送你大肥鱼体验卡（每月最多 3 张）</div>
                  </div>
                </div>
                <button type="button" class="friend-mini-btn soft lg-tactile" data-guest-auth="邀请同学领体验卡">去邀请</button>
              </div>
              <div class="guest-growth-card fish-accent">
                <div class="guest-growth-main">
                  <img src="icons/blue-fat-fish.png?v=2.7.1" alt="蓝色大肥鱼" width="38" height="38" style="border-radius:50%;object-fit:cover;flex-shrink:0;border:1.5px solid rgba(56,189,248,0.5)" />
                  <div>
                    <div class="guest-growth-title">蓝色大肥鱼 · DeepSeek 大模型</div>
                    <div class="guest-growth-sub">每周免费 10万 tok；开通 Plus（¥1.9 起）解锁深度思考与角色扮演</div>
                  </div>
                </div>
                <button type="button" class="friend-mini-btn soft lg-tactile" id="openAiFishMsgCard">去看看</button>
              </div>
            </div>`
            : ''
      }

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

  if (me && !IN_SHOWCASE) {
    mountCheckinCard();
    CampusInvites.mount();
  }
  LG.bindTabs($('#profileWrap'));
  requestAnimationFrame(() => LG.syncTabGroup($('#profileTabs')));
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：「我的」页内的分栏切换。返回 true 表示已处理。
function handleProfileTabClick(e) {
  const pTab = e.target.closest('[data-ptab]');
  if (pTab) {
    ui.profileTab = pTab.dataset.ptab;
    renderProfile();
  }
  return false;
}
