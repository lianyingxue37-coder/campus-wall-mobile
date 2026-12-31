/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 首页信息流与全校搜索
 * 校园速报与分类频道、结构化帖子模块、帖子卡片、双流时间线、全校搜索（搜帖 + 搜同学）。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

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
          ${renderReactionButton(post, 'hug')}
        </div>
      `;
  }

  // 匿名帖拿不到作者身份，没法私信：联系按钮换成去评论区留言，不打开没有收件人的私聊
  const anonContact = !isMine && post.isAnonymous;
  if (post.type === 'lost') {
    const isFound = m.lostKind === 'found';
    const label = m.resolved ? '已找回' : isFound ? '拾到招领' : '急寻失物';
    const ctaText = isMine
      ? m.resolved ? '重新开启' : '标记已找回'
      : m.resolved ? '已完结' : anonContact ? '留言联系' : isFound ? '联系认领' : '提供线索';
    const ctaAction = isMine ? 'toggle-resolved' : m.resolved ? 'detail' : anonContact ? 'comment-contact' : 'claim';
    return `
        <div class="structured-box">
          <div class="lost-row">
            <div>
              <div class="lost-info-title">
                <span class="lost-status-dot ${m.resolved ? 'resolved' : ''}"></span>
                <span>${esc(m.itemName || '校园物品')} · ${label}</span>
              </div>
              <div class="lost-meta-line">📍 ${esc(m.location || '校内')}${anonContact && !m.resolved ? ' · 匿名发布，在评论区联系' : ''}</div>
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
      : m.sold ? '已出' : anonContact ? '留言联系' : '想要 · 私聊';
    const ctaAction = isMine ? 'toggle-sold' : anonContact ? 'comment-contact' : 'inquire';
    return `
        <div class="structured-box">
          <div class="market-row">
            <div>
              <div class="price-group tabular-nums">
                <span class="price-now">${esc(marketPriceText(m))}</span>
                ${m.originalPrice ? `<span class="price-orig">¥${Number(m.originalPrice).toLocaleString()}</span>` : ''}
              </div>
              <div class="market-meta">${esc(m.condition || '成色良好')} · ${esc(m.campus || '校内面交')}${anonContact && !m.sold ? ' · 匿名发布，在评论区联系' : ''}</div>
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
              <span class="poll-fill" data-fill="${esc(post.id)}:${esc(opt.id)}" style="width: ${hasVoted ? pct : 0}%"></span>
              <span class="poll-opt-label">${isSelected ? '✓ ' : ''}${esc(opt.label)}</span>
              <span class="poll-opt-pct tabular-nums" ${hasVoted ? `data-roll="pct:${esc(post.id)}:${esc(opt.id)}"` : ''}>${hasVoted ? `${pct}%` : '投票'}</span>
            </button>
          `;
      })
      .join('');
    // 两个选项时上面多一架天平（motion-pack.js），只是装饰，结果仍以按钮上的文字为准
    const balanceHtml = m.options.length === 2 ? pollBalanceHtml(post.id, m.options, hasVoted, m.votedOptionId) : '';
    return `
        <div class="structured-box">
          ${balanceHtml}
          <div class="poll-list">${optsHtml}</div>
          <div class="poll-foot tabular-nums">
            <span>共 <span data-roll="votes:${esc(post.id)}">${totalVotes}</span> 人参与投票</span>
            <span>${esc(m.endsIn || '进行中')}</span>
          </div>
        </div>
      `;
  }

  if (m.chemLab && typeof renderChemLabModule === 'function') {
    return renderChemLabModule(m.chemLab, post.id);
  }

  return '';
}

function renderSchoolBadge(text) {
  const sc = detectSchoolFromText(text);
  if (!sc) return '';
  return `<span class="post-school-tag ${sc.id}"><img src="${sc.icon}" alt="${sc.short}" width="14" height="14" />${sc.short}</span>`;
}

function formatSchoolCollege(school, grade) {
  const sc = (school || '').trim();
  const gr = (grade || '').trim();
  if (sc && gr) return `${sc} · ${gr}`;
  return sc || gr || '四校联校同学';
}

function parseSchoolCollege(raw) {
  const s = String(raw || '').trim();
  if (s.includes('子华')) {
    return { school: '子华中学', grade: s.replace(/^.*子华[^·\s]*\s*·?\s*/, '').trim() };
  }
  if (s.includes('三彩')) {
    return { school: '三彩实验', grade: s.replace(/^.*三彩[^·\s]*\s*·?\s*/, '').trim() };
  }
  if (s.includes('第一初') || s.includes('一初') || s.includes('巩义一中')) {
    return { school: '第一初中', grade: s.replace(/^.*(?:第一初|一初|巩义一中)[^·\s]*\s*·?\s*/, '').trim() };
  }
  if (s.includes('第四初') || s.includes('四初') || s.includes('巩义四中')) {
    return { school: '第四初中', grade: s.replace(/^.*(?:第四初|四初|巩义四中)[^·\s]*\s*·?\s*/, '').trim() };
  }
  if (s.includes('其他学校')) {
    return { school: '其他学校', grade: s.replace(/^其他学校\s*·?\s*/, '').trim() };
  }
  return { school: '其他学校', grade: s === '本校同学' ? '' : s };
}

// 只在界面上显示本人最后一次点按的结果。同步、缓存和其他操作仍用服务器最后确认的数据。
function renderReactionButton(post, action) {
  const job = postActionsInFlight.get(post.id);
  const pending = job?.action === action && job.uid === getActiveUser()?.id;
  const like = action === 'like';
  const current = Boolean(like ? post.liked : post.meta.hugged);
  const active = pending ? job.want : current;
  const total = Number((like ? post.likes : post.meta.hugs) || 0);
  const count = Math.max(0, total + Number(active) - Number(current));
  const attrs = `data-action="${action}" data-id="${esc(post.id)}" aria-pressed="${active}"${pending ? ' aria-busy="true"' : ''}`;
  const value = `<span class="tabular-nums" data-roll="${action}:${esc(post.id)}">${count}</span>`;
  if (!like) return `<button type="button" class="cta-chip ${active ? 'purple' : 'muted'} lg-tactile" ${attrs}>
    ${active ? '已抱抱' : '隔空抱抱'} ${value}</button>`;
  return `<button type="button" class="action-btn lg-tactile ${active ? 'liked' : ''}" ${attrs} aria-label="点赞">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="${active ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
    ${value}</button>`;
}

// ─── 长帖折叠：列表里超过 8 行先收起，点「展开全文」原地展开，再点「收起」 ─────────
// 只有够长的帖子才带按钮（先按字数粗筛），按钮先藏着，画到屏幕上后量一下真的超出 8 行才露出来。
// 详情页（options.full）永远显示全文
const POST_CLAMP_CHARS = 100;
let clampCheckQueued = false;

function queueClampCheck() {
  if (clampCheckQueued) return;
  clampCheckQueued = true;
  requestAnimationFrame(() => {
    clampCheckQueued = false;
    checkClampedPosts();
  });
}

function checkClampedPosts() {
  document.querySelectorAll('.post-body.is-clamped').forEach((body) => {
    const btn = body.nextElementSibling;
    if (!btn?.matches('[data-expand-post]') || !body.clientHeight) return; // 还在没显示的页面里，切过去时再量
    btn.hidden = body.scrollHeight <= body.clientHeight + 2;
  });
}

function togglePostExpand(btn) {
  const body = btn.previousElementSibling;
  if (!body?.classList.contains('post-body')) return;
  const id = btn.dataset.expandPost;
  const expanding = btn.getAttribute('aria-expanded') !== 'true';
  if (!(ui.expandedPosts instanceof Set)) ui.expandedPosts = new Set();
  if (expanding) ui.expandedPosts.add(id);
  else ui.expandedPosts.delete(id);
  const from = body.clientHeight;
  body.classList.toggle('is-clamped', !expanding);
  const to = body.clientHeight;
  btn.setAttribute('aria-expanded', String(expanding));
  btn.textContent = expanding ? '收起' : '展开全文';
  fx('tap');
  if (motionAllowed() && from !== to) {
    body.animate([{ height: `${from}px`, overflow: 'hidden' }, { height: `${to}px`, overflow: 'hidden' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  // 收起时卡片顶端跑到屏幕上面去了，就把卡片拉回来，免得找不到刚才看到哪
  if (!expanding) {
    const card = btn.closest('.post-card');
    if (card && card.getBoundingClientRect().top < scrollViewport.getBoundingClientRect().top) {
      card.scrollIntoView({ block: 'start', behavior: motionAllowed() ? 'smooth' : 'auto' });
    }
  }
}

// 配图：1 张大图；2、4 张两列；3 张一行三列；5、6 张三列（九宫格的样子）。点哪张就从哪张开始看大图
function renderPostMedia(post) {
  const list = Array.isArray(post.media) ? post.media.filter(Boolean).slice(0, 6) : [];
  if (!list.length) return '';
  if (list.length === 1) {
    return `<button type="button" class="post-media" aria-label="查看大图" data-zoom-img="${esc(list[0])}">
             <img src="${esc(list[0])}" alt="校园墙配图" loading="lazy" />
           </button>`;
  }
  const cols = list.length === 2 || list.length === 4 ? 2 : 3;
  return `<div class="post-media-grid cols-${cols}" role="group" aria-label="${list.length} 张配图">${list.map((url, i) => `
      <button type="button" class="post-media" aria-label="查看第 ${i + 1} 张大图，共 ${list.length} 张" data-zoom-img="${esc(url)}">
        <img src="${esc(url)}" alt="" loading="lazy" />
      </button>`).join('')}</div>`;
}

function renderPostCard(post, options = {}) {
  const longText = !options.full && String(post.content || '').length > POST_CLAMP_CHARS;
  const expanded = longText && ui.expandedPosts instanceof Set && ui.expandedPosts.has(post.id);
  if (longText && !expanded) queueClampCheck();
  const expandHtml = longText
    ? `<button type="button" class="post-expand-btn" data-expand-post="${esc(post.id)}" aria-expanded="${expanded}"${expanded ? '' : ' hidden'}>${expanded ? '收起' : '展开全文'}</button>`
    : '';
  const mediaHtml = renderPostMedia(post);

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
  const onlineDot = peerProf && isUserOnline(peerProf.last_seen_at) ? '<span class="x-online-dot" role="img" aria-label="在线"></span>' : '';
  const postAvatarUrl = !post.isAnonymous ? (peerProf && peerProf.avatar_url) || (post.meta && post.meta.avatarUrl) || '' : '';
  const postTitleBadge = !post.isAnonymous
    ? renderTitleBadge((peerProf && peerProf.equipped_title) || (post.meta && post.meta.equippedTitle) || (officialPost ? 'official' : ''), 'sm', peerProf)
    : '';
  const submetaText = post.isAnonymous ? '' : officialPost ? '纸飞机官方 · 全四校同步' : post.college || '';
  // 本周热榜的名次，叠在头像左上角
  const rankHtml = options.rank
    ? `<span class="hot-rank${options.rank <= 3 ? ' top' : ''}" style="--rank-delay:${Math.min(options.rank, 8) * 40}ms" role="img" aria-label="热榜第 ${options.rank} 名">${options.rank}</span>`
    : '';

  return `
      <article class="post-card ${officialPost ? 'is-official-post' : ''}" data-post-id="${post.id}">
        ${post.meta && post.meta.pinned ? '<div style="margin-bottom:6px;padding-left:52px;"><span class="tag-chip pinned-chip">📌 置顶公告</span></div>' : ''}
        <div class="x-post-row">
          <div class="x-avatar-col">
            <button type="button" class="avatar x-avatar-btn" ${userAttr} style="background: ${esc((peerProf && peerProf.avatar_bg) || post.avatarBg || '#007AFF')}">${renderAvatarInner(postAvatarUrl, post.avatarText || '校')}</button>
            ${onlineDot}
            ${rankHtml}
          </div>
          <div class="x-post-main">
            <div class="x-post-header">
              <div class="x-author-line">
                <span class="x-author-name" ${userAttr}>${esc(post.author)}${postTitleBadge}</span>
                ${officialPill}
                ${schoolBadge}
                ${options.mention ? `<span class="x-mention-badge">${esc(options.mention)}</span>` : ''}
                ${post.isAnonymous ? '<span class="anon-pill">匿名</span>' : ''}
                ${isFriendsOnly ? '<span class="x-vis-badge">👥 好友可见</span>' : ''}
                <span class="x-author-sub">· ${D.formatRelativeTime(post.createdAt)}</span>
              </div>
              <span class="type-badge ${officialPost ? 'official' : esc(post.type)}">${officialPost ? '官方发布' : esc(postTypeLabel(post))}</span>
            </div>
            ${submetaText ? `<div class="post-submeta" style="margin-bottom:4px">${esc(submetaText)}</div>` : ''}

            <div class="post-body${longText && !expanded ? ' is-clamped' : ''}" data-action="detail" data-id="${post.id}">${esc(post.content)}</div>
            ${expandHtml}
            ${mediaHtml}
            ${renderStructuredModule(post)}
            ${tagsHtml}

            <div class="post-actions">
              <button type="button" class="action-btn lg-tactile" data-action="detail" data-id="${post.id}" aria-label="评论">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
                <span class="tabular-nums" data-roll="cmt:${esc(post.id)}">${post.comments.length}</span>
              </button>

              <button type="button" class="action-btn lg-tactile" data-action="share" data-id="${post.id}" aria-label="转发">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>
                <span>转发</span>
              </button>

              ${renderReactionButton(post, 'like')}

              ${
              canUnreport
                ? `<button type="button" class="action-btn lg-tactile" style="color: var(--hig-blue)" data-action="unreport" data-id="${post.id}">恢复</button>`
                : canDelete
                ? `<button type="button" class="action-btn lg-tactile" style="color: var(--hig-blue)" data-action="edit-post" data-id="${post.id}">编辑</button>
                     <button type="button" class="action-btn lg-tactile" style="color: var(--hig-red)" data-action="delete" data-id="${post.id}">删除</button>`
                : `<button type="button" class="action-btn lg-tactile ${post.bookmarked ? 'bookmarked' : ''}" data-action="bookmark" data-id="${post.id}" aria-label="收藏" aria-pressed="${Boolean(post.bookmarked)}">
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
            const btnLabel = rel === 'outgoing' ? '已申请' : rel === 'incoming' ? '同意' : friendAddLabel();
            const btnCls = rel === 'outgoing' ? 'muted' : 'primary';
            return `
                <div class="suggest-card">
                  <button type="button" class="avatar x-avatar-btn" data-open-user="${esc(u.id)}" style="background:${esc(u.avatar_bg || '#007AFF')};width:42px;height:42px;font-size:16px">${esc((u.nickname || '同').slice(0, 1))}</button>
                  <div class="suggest-name" data-open-user="${esc(u.id)}">${esc(u.nickname || '校园同学')}</div>
                  <div class="suggest-sub">${esc(u.college || '四校联校')}</div>
                  <button type="button" class="friend-mini-btn ${btnCls} lg-tactile" style="width:100%;margin-top:3px" data-friend-action="${rel === 'incoming' ? 'accept' : 'add'}" data-uid="${esc(u.id)}" ${rel === 'outgoing' ? 'disabled' : ''}>${btnLabel}</button>
                </div>
              `;
          })
          .join('')}
        </div>
      </div>
    `;
}

// 「好友」页只看自己和好友的非匿名帖；热榜在好友页也按这个范围
function inFeedScope(p, me, friendIds) {
  if (ui.feedScope !== 'friends') return true;
  return Boolean(me && p.authorId === me.id) || (friendIds.has(p.authorId) && !p.isAnonymous);
}

// 「子华中学 / 三彩实验 / 第一初中 / 第四初中」：官方内容四校都显示；其他帖子看学校、正文、标签里有没有校名。
// 匿名帖的学校在服务端已经换成「匿名」，热榜接口用同样的规则（supabase/four_schools_hot_patch.sql）。
function matchesFeedSchool(p, school) {
  if (school === 'all' || isOfficialPost(p)) return true;
  const hay = `${p.college || ''} ${p.content || ''} ${(p.tags || []).join(' ')}`;
  return textMatchesSchoolId(hay, school);
}

// 学校频道里，作者不是这所学校（或匿名，不按匿名资料猜学校）、只是正文或标签提到校名的帖子，
// 卡片上标「提到某校」，和作者本校的帖子区分开。筛选范围和热榜服务端保持一致。
function schoolMentionLabel(p, school = ui.feedSchool) {
  if (school === 'all' || isOfficialPost(p)) return '';
  const sc = getSchoolById(school);
  if (!sc) return '';
  if (!p.isAnonymous && textMatchesSchoolId(p.college || '', school)) return '';
  return `提到${sc.short}`;
}

// ─── 渲染：X 风格双流时间线 Feed ───────────────────────────
// 列表底下是「加载更早的动态」（discovery.js）
function renderFeed() {
  renderFeedList();
  if (typeof renderFeedMore === 'function') renderFeedMore();
}

// 目录提供全称和简称。热榜跳转、发帖后重置等非点击入口也共用选中态。
function syncSchoolChips() {
  const row = $('#schoolFilterRow');
  if (!row || row.dataset.shownSchool === ui.feedSchool) return;
  row.querySelectorAll('[data-school-filter]').forEach((btn) => {
    const id = btn.dataset.schoolFilter;
    const selected = id === ui.feedSchool;
    if (!row.dataset.shownSchool) {
      const sc = getSchoolById(id);
      btn.querySelector('span').textContent = sc?.short || '全部';
      btn.setAttribute('aria-label', sc?.fullName || '全部四校');
      btn.title = sc?.name || '全部四校';
    }
    btn.classList.toggle('active', selected);
    btn.setAttribute('aria-pressed', String(selected));
  });
  row.dataset.shownSchool = ui.feedSchool;
}

function renderFeedList() {
  syncHeaderAvatar();
  syncSchoolChips();
  const reportedSet = new Set(appState.reportedIds || []);
  // hotOnly：只为热榜补进来的旧帖；extra：搜索、足迹、分享直达补进来的（discovery.js）。都不进时间线
  let list = appState.posts.filter((p) => !p.hotOnly && !p.extra && !reportedSet.has(p.id) && !isUserBlocked(p.authorId));
  const feedEl = $('#feedList');
  feedEl.setAttribute('aria-busy', 'false');
  const me = getActiveUser();
  syncHotToolbar(ui.feedCategory === 'hot');
  if (ui.feedCategory !== 'hot' && hotBoard.active) {
    // 从热榜切回来：整列重画，不沿用带名次的卡片
    hotBoard.active = false;
    hotBoard.shownKey = null;
    feedEl.innerHTML = '';
  }

  if (ui.feedScope === 'friends') {
    if (!me && !IN_SHOWCASE) {
      $('#feedCount').textContent = '登录后解锁好友动态流';
      feedEl.innerHTML = `
          <div class="empty-box">
            <div style="font-size:28px;margin-bottom:8px">👥</div>
            <div style="font-weight:700;color:var(--hig-text-1);margin-bottom:6px">登录纸飞机，查看好友专属动态</div>
            <div style="margin-bottom:14px">添加子华、三彩、一初、四初同学为好友后，这里会第一时间展示 TA 们的动态与好友圈私密分享。</div>
            <button type="button" class="cta-chip blue lg-tactile" id="openLoginBtn" style="min-height:38px;padding:0 20px">立即登录</button>
          </div>`;
      return;
    }
    const friendIds = getAcceptedFriendIds();
    list = list.filter((p) => inFeedScope(p, me, friendIds));
  }

  if (ui.feedCategory === 'hot') {
    renderHotBoard(reportedSet, me);
    return;
  }

  if (ui.feedCategory !== 'all') {
    list = list.filter((p) => p.type === ui.feedCategory);
  }
  if (ui.feedSchool !== 'all') {
    list = list.filter((p) => matchesFeedSchool(p, ui.feedSchool));
  }
  if (ui.feedSort === 'anon') {
    list = list.filter((p) => p.isAnonymous);
  }
  if (ui.feedSort === 'hot') {
    const heat = new Map(list.map((p) => [p, hotHeat(p)]));
    list.sort((a, b) => {
      const pa = a.meta && a.meta.pinned ? 1 : 0;
      const pb = b.meta && b.meta.pinned ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return heat.get(b) - heat.get(a) || b.createdAt - a.createdAt;
    });
  } else {
    list.sort((a, b) => {
      const pa = a.meta && a.meta.pinned ? 1 : 0;
      const pb = b.meta && b.meta.pinned ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return b.createdAt - a.createdAt;
    });
  }
  // 后台同步来的新帖先攒着，顶部显示「N 条新动态」（见 live-list.js）
  const [shownPosts, heldCount] = splitHeldPosts(list);
  list = shownPosts;
  updateFeedPill(heldCount);

  const scopePrefix = ui.feedScope === 'friends' ? '好友圈 · ' : '';
  const activeSc = getSchoolById(ui.feedSchool);
  const schoolPrefix = activeSc ? `${activeSc.name} · ` : '';
  $('#feedCount').textContent = `${scopePrefix}${schoolPrefix}共 ${list.length} 条动态`;

  const suggestHtml = ui.feedScope === 'friends' ? renderSuggestedFriendsStrip() : '';
  feedEl.setAttribute('aria-busy', String(!list.length && ui.cloudSyncingFirst && !IN_SHOWCASE));
  if (!list.length) {
    if (!appState.posts.length && navigator.onLine === false && !IN_SHOWCASE) {
      feedEl.setAttribute('aria-busy', 'false');
      $('#feedCount').textContent = scopePrefix + schoolPrefix + '暂未同步';
      feedEl.innerHTML = '<div class="empty-box" data-offline-empty><strong>这台设备还没有缓存动态</strong>'
        + '<p>连上网络后再来看看同学们的消息吧。</p></div>';
      return;
    }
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
    if (ui.cloudSyncFailed && !appState.posts.length && !IN_SHOWCASE) {
      $('#feedCount').textContent = '动态暂未加载';
      feedEl.innerHTML = `<div class="empty-box feed-retry" role="status">
          <strong>暂时没能加载校园动态</strong>
          <p>请检查网络，稍后再试。</p>
          <button type="button" class="cta-chip lg-tactile" data-retry-feed>重新加载</button>
        </div>`;
      return;
    }
    feedEl.innerHTML = `
        ${suggestHtml}
        <div class="empty-box">
          <div class="school-empty-logos school-emblem-stack">
            <img class="school-collab-emblem" src="icons/school-zihua.png" alt="子华" style="width:32px;height:32px" />
            <img class="school-collab-emblem" src="icons/school-sancai.png" alt="三彩" style="width:32px;height:32px" />
            <img class="school-collab-emblem" src="icons/school-yichu.png" alt="一初" style="width:32px;height:32px" />
            <img class="school-collab-emblem" src="icons/school-sichu.png" alt="四初" style="width:32px;height:32px" />
          </div>
          <div style="font-weight:700;color:var(--hig-text-1);margin-bottom:4px">${ui.feedScope === 'friends' ? '好友动态还空着' : '纸飞机 · 四校联校墙'}</div>
          <div>${ui.feedScope === 'friends' ? '快去「消息与好友 → 好友」加几个同校好友，或自己发一条「仅好友可见」吧！' : ui.feedSort === 'anon' ? '还没有匿名帖。点右下角「+」，发帖页会直接是匿名的。' : `${schoolPrefix ? '该校频道' : '该频道'}暂时还没有纸飞机落脚，点右下角「+」发出第一条吧！`}</div>
        </div>`;
    return;
  }
  const studyLabBanner =
    ui.feedCategory === 'study' && ui.feedScope === 'all'
      ? `<div class="study-chem-banner lg-surface" data-item-key="study-chem-banner">
           <div class="study-chem-banner-copy">
             <strong>🧪 3D 化学实验室 · 人教版九年级同步</strong>
             <span>双氧水制氧 · 黄金雨 · 酸碱滴定 · 发墙一键复现</span>
           </div>
           <button type="button" class="cta-chip blue lg-tactile" data-open-chem-lab data-chem-title="3D 化学实验室">去做实验 ›</button>
         </div>`
      : '';
  const animateEnter = ui.feedAnimateNext;
  ui.feedAnimateNext = false;
  // 逐条比较替换，没变的帖子原样保留，不再整列重画（见 live-list.js）
  const added = patchListHtml(feedEl, `${suggestHtml}${studyLabBanner}${list.map((p) => renderPostCard(p, { mention: schoolMentionLabel(p) })).join('')}`);
  animateFeedInsertions(added, animateEnter);
}

// ─── 二级页 4：X 风格全校实时搜索（固定顶栏不重绘，支持搜帖 + 搜同学） ──
// 范围搜索（清单 0715）：关键词在输入框里（✕ 清空），学校、分类是顶栏下面那排可单独去掉的条件。
// 只选学校或分类、不输关键词，也能按范围浏览。结果先给 30 条，条件一变就回到第一页、滚回顶上。
// 有关键词时还会去服务器搜更早的动态（discovery.js），找到的补进 appState.posts，和本机的一起列出来。
// 搜索范围里的学校跟着四校目录走，以后再加学校不用改这里
const SEARCH_SCHOOLS = SCHOOL_CATALOG.map((s) => ({ id: s.id, label: s.name }));
const SEARCH_PAGE = 30;

function searchScope() {
  if (!ui.searchScope) ui.searchScope = { school: 'all', type: 'all' };
  return ui.searchScope;
}

function searchScopeLabels() {
  const scope = searchScope();
  return [
    scope.school !== 'all' ? SEARCH_SCHOOLS.find((s) => s.id === scope.school)?.label : '',
    scope.type !== 'all' ? TYPE_LABELS[scope.type] : '',
  ].filter(Boolean);
}

function renderSearchScope() {
  const row = $('#searchScopeRow');
  if (!row) return;
  const scope = searchScope();
  const chip = (kind, id, label) => {
    const on = scope[kind] === id;
    return `<button type="button" class="scope-chip${on ? ' on' : ''}" data-search-scope="${kind}" data-scope-value="${esc(id)}"
      aria-pressed="${on}">${esc(label)}${on ? '<span class="scope-chip-x" aria-hidden="true">✕</span>' : ''}</button>`;
  };
  row.innerHTML = `${SEARCH_SCHOOLS.map((s) => chip('school', s.id, s.label)).join('')}
    <span class="scope-divider" aria-hidden="true"></span>
    ${Object.entries(TYPE_LABELS).map(([id, label]) => chip('type', id, label)).join('')}`;
}

function openSearchSheet() {
  const inp = $('#searchInput');
  if (inp) inp.value = ui.searchQuery || '';
  renderSearchSheet();
  openSheet('searchSheet');
  setTimeout(() => $('#searchInput')?.focus(), 220);
}

function renderSearchSheet() {
  const rawQ = ui.searchQuery.trim();
  const q = rawQ.toLowerCase();
  syncServerSearch(rawQ);
  const clearBtn = $('#clearSearchInputBtn');
  if (clearBtn) clearBtn.classList.toggle('hidden', !q);
  const scope = searchScope();
  const filtering = scope.school !== 'all' || scope.type !== 'all';
  renderSearchScope();
  // 关键词或范围变了：回到第一页
  const searchKey = JSON.stringify([q, scope.school, scope.type]);
  const changed = ui.searchKey !== searchKey;
  if (changed) {
    ui.searchKey = searchKey;
    ui.searchLimit = SEARCH_PAGE;
  }

  const reportedSet = new Set(appState.reportedIds || []);
  const me = getActiveUser();
  // 选了分类就只找帖子；选了学校，同学也按学校过滤（四所学校都按学校目录里的关键词认）
  const matchedUsers = q && scope.type === 'all'
    ? social.profiles
        .filter((u) => {
          if (isUserBlocked(u.id)) return false;
          if (me && u.id === me.id) return false;
          if (scope.school !== 'all' && !textMatchesSchoolId(u.college, scope.school)) return false;
          const hay = `${u.nickname || ''} ${u.college || ''} ${u.bio || ''}`.toLowerCase();
          return hay.includes(q);
        })
        .slice(0, 6)
    : [];

  const matches = q || filtering
    ? appState.posts.filter((p) => {
        if (reportedSet.has(p.id) || isUserBlocked(p.authorId)) return false;
        if (scope.type !== 'all' && p.type !== scope.type) return false;
        if (!matchesFeedSchool(p, scope.school)) return false;
        if (!q) return true;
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
  // 本机已有的和服务器补进来的合在一起，按发布时间从新到旧
  matches.sort((a, b) => b.createdAt - a.createdAt);

  const usersBlock = matchedUsers.length
    ? `<div class="friends-section-title" style="margin-top:0"><span>相关同学 (${matchedUsers.length})</span></div>
         <div style="margin-bottom:12px">${matchedUsers.map((u) => renderFriendCardRow(u, 'discover')).join('')}</div>`
    : '';

  const scopeText = searchScopeLabels().join(' · ');
  const clearScope = filtering
    ? `<button type="button" class="search-scope-clear" data-clear-search-scope>去掉学校和分类</button>`
    : '';
  const shown = matches.slice(0, ui.searchLimit);
  const rest = matches.length - shown.length;
  const serverBusy = Boolean(serverSearchState(rawQ)?.loading);
  const body = $('#searchSheetBody');
  body.innerHTML = !q && !filtering
    ? `<div style="font-size:12.5px;font-weight:600;color:var(--hig-text-3);margin-bottom:8px;">巩义四校大家都在搜</div>
         <div class="hot-grid">
           ${D.HOT_SEARCHES.filter((w) => !SCHOOL_CATALOG.some((s) => s.name === w)).map((w) => `<button type="button" class="filter-chip lg-tactile" data-hot-word="${esc(w)}">${esc(w)}</button>`).join('')}
         </div>`
    : matchedUsers.length || matches.length
    ? `${usersBlock}
         ${
         matches.length
           ? `<div class="search-result-meta" role="status">
                <span>找到 ${matches.length} 条${q ? '相关' : ''}动态${scopeText ? `（${esc(scopeText)}）` : ''}</span>${clearScope}
              </div>
              <div class="feed-list x-timeline" style="margin:0 -16px;padding-bottom:8px">${shown.map((p) => renderPostCard(p, { mention: schoolMentionLabel(p, scope.school) })).join('')}</div>
              ${rest > 0 ? `<button type="button" class="search-more-btn" data-search-more>再显示 ${Math.min(rest, SEARCH_PAGE)} 条（还有 ${rest} 条）</button>` : ''}
              ${serverSearchFooter(rawQ, { rest })}`
           : serverSearchFooter(rawQ, { rest })
       }`
    : serverBusy
    ? `<div class="empty-box" role="status">正在服务器上找包含「${esc(rawQ)}」的动态…</div>`
    : `<div class="empty-box">${
        q ? `没有找到包含「${esc(ui.searchQuery)}」的同学或动态` : '这个范围里还没有动态'
      }${scopeText ? `（范围：${esc(scopeText)}）` : ''}。${filtering ? '可以去掉学校或分类再找找。' : '换个关键词试试。'}
        ${clearScope ? `<div style="margin-top:10px">${clearScope}</div>` : ''}</div>${serverSearchFooter(rawQ)}`;
  if (changed) body.scrollTop = 0;
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：点搜索热词。返回 true 表示已处理。
function handleSearchClick(e) {
  const scopeBtn = e.target.closest('[data-search-scope]');
  if (scopeBtn) {
    const scope = searchScope();
    const kind = scopeBtn.dataset.searchScope;
    const value = scopeBtn.dataset.scopeValue;
    scope[kind] = scope[kind] === value ? 'all' : value;
    renderSearchSheet();
    // 重画后焦点留在刚点的那个条件上，键盘和读屏不会丢位置
    $(`#searchScopeRow [data-search-scope="${kind}"][data-scope-value="${value}"]`)?.focus({ preventScroll: true });
    return true;
  }
  if (e.target.closest('[data-clear-search-scope]')) {
    ui.searchScope = { school: 'all', type: 'all' };
    renderSearchSheet();
    return true;
  }
  if (e.target.closest('[data-search-more]')) {
    ui.searchLimit += SEARCH_PAGE;
    renderSearchSheet();
    return true;
  }
  const hotWord = e.target.closest('[data-hot-word]');
  if (hotWord) {
    ui.searchQuery = hotWord.dataset.hotWord;
    if ($('#searchInput')) $('#searchInput').value = ui.searchQuery;
    renderSearchSheet();
    return true;
  }
  return false;
}

// ─── 本周热榜和话题合集 ─────────────────────────────────────
// 分类条里的「本周热榜」：最近 7 天最热的 20 条，学校按上面那排「全部双校 / 子华中学 / 三彩实验」，
// 合集在排序那一行换成「综合 / 表白墙 / 树洞 / 失物」。
// 热度 = 点赞 + 2 × 评论人数（不算作者自己）+ 抱抱（只有树洞），由服务端 campus_hot_posts() 排好；
// 数据库还没执行 hot_posts_migration.sql、或者是官网演示时，用首页已加载的动态在本机按同样的规则排。
const HOT_DAYS = 7;
const HOT_LIMIT = 20;
const HOT_FRESH_MS = 60 * 1000;
const HOT_COLLECTIONS = [
  { id: 'all', label: '综合' },
  { id: 'confess', label: '表白墙' },
  { id: 'secret', label: '树洞' },
  { id: 'lost', label: '失物' },
];
const hotBoard = {
  collection: 'all',
  entries: new Map(), // 「账号|学校|合集」→ { posts, at, pending, error, failedAt }
  serverMissing: false,
  active: false, // 首页列表现在是不是热榜
  shownKey: null, // 列表里现在显示的是哪一份热榜的卡片
  bound: false,
};

function hotUsesServer() {
  return Boolean(!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled && !hotBoard.serverMissing);
}

function hotKey() {
  const uid = (Cloud && Cloud.getSession && Cloud.getSession()?.user?.id) || '';
  return `${uid}|${ui.feedSchool}|${hotBoard.collection}`;
}

// 热度，和服务端同一个算法。匿名评论在前台拿不到作者，每条按一人算。
function hotHeat(post) {
  const people = new Set();
  (post.comments || []).forEach((c, i) => {
    if (c.isAi) return;
    if (c.authorId && c.authorId === post.authorId) return;
    people.add(c.authorId || `anon-${i}`);
  });
  const hugs = post.type === 'secret' ? Math.max(0, Number(post.meta && post.meta.hugs) || 0) : 0;
  return (Number(post.likes) || 0) + 2 * people.size + hugs;
}

function localHotPosts(school, collection) {
  const since = Date.now() - HOT_DAYS * 24 * 3600 * 1000;
  return appState.posts
    .filter((p) => p.createdAt >= since && (collection === 'all' || p.type === collection) && matchesFeedSchool(p, school))
    .map((p) => ({ p, heat: hotHeat(p) }))
    .filter((x) => x.heat > 0)
    .sort((a, b) => b.heat - a.heat || b.p.createdAt - a.p.createdAt)
    .slice(0, HOT_LIMIT)
    .map((x) => x.p);
}

// 热榜里的帖子可能比首页最新 60 条还早。点赞、详情、分享都按 id 在 appState.posts 里找，
// 所以首页没有的帖子补进去并标上 hotOnly：时间线会跳过它们，本地缓存也不存（data.js saveState）。
function adoptHotPost(post) {
  const existing = appState.posts.find((p) => p.id === post.id);
  if (existing) return existing;
  post.hotOnly = true;
  appState.posts.push(post);
  return post;
}

function requestHotBoard(key, force = false) {
  let entry = hotBoard.entries.get(key);
  if (!entry) {
    entry = { posts: null, at: 0, pending: null, error: '', failedAt: 0 };
    hotBoard.entries.set(key, entry);
  }
  if (entry.pending) return entry;
  if (!force) {
    // 失败后不自动连着重试，等点「重新加载」或过一分钟
    if (entry.failedAt && Date.now() - entry.failedAt < HOT_FRESH_MS) return entry;
    // 一分钟内看过就不再请求；首页同步过（下拉刷新、后台同步）就跟着刷新
    const fresh = entry.at && Date.now() - entry.at < HOT_FRESH_MS && (ui.lastCloudSyncAt || 0) <= entry.at;
    if (fresh) return entry;
  }
  const [, school, collection] = key.split('|');
  entry.pending = Cloud.fetchHotPosts({
    category: collection === 'all' ? null : collection,
    school: school === 'all' ? null : school,
    days: HOT_DAYS,
  })
    .then((posts) => {
      entry.posts = posts;
      entry.at = Date.now();
      entry.error = '';
      entry.failedAt = 0;
    })
    .catch((err) => {
      if (err && err.status === 404) {
        // 接口还不存在：这次打开先在本机排
        hotBoard.serverMissing = true;
        return;
      }
      entry.error = (err && err.message) || '网络不稳';
      entry.failedAt = Date.now();
    })
    .finally(() => {
      entry.pending = null;
      if (ui.activeTab === 'feed' && ui.feedCategory === 'hot' && hotKey() === key) renderFeed();
    });
  return entry;
}

function syncHotToolbar(on) {
  const sortPills = $('#sortPills');
  if (!sortPills) return;
  let pills = $('#hotPills');
  if (on && !pills) {
    pills = document.createElement('div');
    pills.className = 'sort-pills hot-pills';
    pills.id = 'hotPills';
    pills.setAttribute('role', 'group');
    pills.setAttribute('aria-label', '热榜合集');
    pills.innerHTML = HOT_COLLECTIONS.map(
      (c) => `<button type="button" class="sort-pill hot-pill lg-tactile" data-hot-collection="${c.id}" aria-pressed="false">${c.label}</button>`
    ).join('');
    pills.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-hot-collection]');
      if (!btn || btn.dataset.hotCollection === hotBoard.collection) return;
      hotBoard.collection = btn.dataset.hotCollection;
      renderFeed();
    });
    sortPills.after(pills);
  }
  sortPills.hidden = on;
  sortPills.parentElement.classList.toggle('is-hot', on);
  if (!pills) return;
  pills.hidden = !on;
  pills.querySelectorAll('[data-hot-collection]').forEach((b) => {
    const active = b.dataset.hotCollection === hotBoard.collection;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
}

function selectFeedCategory(id) {
  ui.feedCategory = id;
  const tabs = $('#categoryTabs');
  tabs.querySelectorAll('.lg-tab').forEach((t) => t.classList.toggle('active', t.dataset.cat === id));
  LG.syncTabGroup(tabs);
  renderFeed();
}

function bindHotBoard() {
  if (hotBoard.bound) return;
  hotBoard.bound = true;
  $('#feedList').addEventListener('click', (e) => {
    if (e.target.closest('[data-hot-retry]')) {
      requestHotBoard(hotKey(), true);
      renderFeed();
    } else if (e.target.closest('[data-hot-latest]')) {
      selectFeedCategory('all');
    } else if (e.target.closest('.school-heat-row[data-school-filter]')) {
      const targetSchool = e.target.closest('.school-heat-row[data-school-filter]').dataset.schoolFilter;
      if (targetSchool) {
        ui.feedSchool = targetSchool;
        $('#schoolFilterRow')?.querySelectorAll('.school-filter-chip').forEach((b) => b.classList.toggle('active', b.dataset.schoolFilter === targetSchool));
        renderFeed();
      }
    }
  });
}

function renderFourSchoolHeatHtml(list) {
  if (ui.feedSchool !== 'all' || !Array.isArray(list) || list.length < 2) return '';
  const buckets = SCHOOL_CATALOG.map((sc) => {
    let posts = 0;
    let score = 0;
    list.forEach((p) => {
      if (matchesFeedSchool(p, sc.id)) {
        posts += 1;
        score += 1 + Number(p.likes || 0) + (Array.isArray(p.comments) ? p.comments.length * 2 : 0) + Number(p.meta?.hugs || 0);
      }
    });
    return { ...sc, posts, score };
  });
  const totalScore = buckets.reduce((sum, b) => sum + b.score, 0);
  if (totalScore <= 0) return '';
  const maxScore = Math.max(1, ...buckets.map((b) => b.score));
  const sorted = [...buckets].sort((a, b) => b.score - a.score);
  return `
    <div class="school-heat-card" data-list-key="school-heat" aria-label="四校本周活跃热力">
      <div class="school-heat-head">
        <strong>🔥 四校本周热力值</strong>
        <span>点击校徽直达分校热榜</span>
      </div>
      <div class="school-heat-grid">
        ${sorted
          .map((b) => {
            const pct = b.score > 0 ? Math.max(12, Math.round((b.score / maxScore) * 100)) : 4;
            return `
              <button type="button" class="school-heat-row lg-tactile" data-school-filter="${esc(b.id)}">
                <img src="${esc(b.icon)}" alt="" width="18" height="18" />
                <span class="school-heat-name">${esc(b.short)}</span>
                <span class="school-heat-bar"><i style="width:${pct}%"></i></span>
                <span class="school-heat-num tabular-nums">${b.posts}帖</span>
              </button>`;
          })
          .join('')}
      </div>
    </div>`;
}

function renderHotBoard(reportedSet, me) {
  bindHotBoard();
  hotBoard.active = true;
  updateFeedPill(0);
  const feedEl = $('#feedList');
  const key = hotKey();
  let entry = null;
  let posts = null;
  if (hotUsesServer()) {
    entry = requestHotBoard(key);
    if (entry.posts) {
      entry.posts = entry.posts.map(adoptHotPost);
      posts = entry.posts;
    }
  }
  if (!hotUsesServer()) posts = localHotPosts(ui.feedSchool, hotBoard.collection);

  const scopePrefix = ui.feedScope === 'friends' ? '好友圈 · ' : '';
  const showState = (count, html, busy = false) => {
    $('#feedCount').textContent = count;
    feedEl.setAttribute('aria-busy', String(busy));
    feedEl.innerHTML = html;
    hotBoard.shownKey = null;
  };

  if (!posts) {
    if (entry && entry.error) {
      showState(
        '本周热榜没加载出来',
        `<div class="empty-box feed-retry" role="status">
          <strong>本周热榜没加载出来</strong>
          <p>检查网络后再试一次（${esc(entry.error)}）。</p>
          <button type="button" class="cta-chip lg-tactile" data-hot-retry>重新加载热榜</button>
        </div>`
      );
      return;
    }
    showState(
      '正在加载本周热榜…',
      Array.from({ length: 3 }, () => `
        <div class="skeleton-card" aria-hidden="true">
          <div class="skel-avatar skel-shimmer"></div>
          <div class="skel-col">
            <div class="skel-line skel-shimmer" style="width:42%"></div>
            <div class="skel-line skel-shimmer" style="width:94%"></div>
            <div class="skel-line skel-shimmer" style="width:68%"></div>
          </div>
        </div>`).join(''),
      true
    );
    return;
  }

  const friendIds = ui.feedScope === 'friends' ? getAcceptedFriendIds() : null;
  const list = posts.filter((p) => !reportedSet.has(p.id) && !isUserBlocked(p.authorId) && inFeedScope(p, me, friendIds));
  if (!list.length) {
    const where = hotBoard.collection === 'all' ? '帖子' : HOT_COLLECTIONS.find((c) => c.id === hotBoard.collection).label + '帖子';
    showState(
      `${scopePrefix}本周热榜还空着`,
      `<div class="empty-box hot-empty" role="status">
        <strong>这 7 天还没有上榜的${esc(where)}</strong>
        <p>有人点赞、评论或抱抱之后，帖子就会出现在这里。</p>
        <button type="button" class="cta-chip lg-tactile" data-hot-latest>看最新动态</button>
      </div>`
    );
    return;
  }

  $('#feedCount').textContent = `${scopePrefix}本周前 ${list.length} 条`;
  feedEl.setAttribute('aria-busy', 'false');
  const staleNote = entry && entry.error
    ? `<p class="hot-note" role="status" data-list-key="hot-note">刚才没刷新成功，下面是上次加载的热榜。<button type="button" class="hot-note-btn" data-hot-retry>重新加载</button></p>`
    : '';
  const heatHtml = renderFourSchoolHeatHtml(list);
  const html = `<p class="hot-rule" data-list-key="hot-rule">最近 7 天 · 按点赞、评论人数和抱抱排</p>${staleNote}${heatHtml}${list
    .map((p, i) => renderPostCard(p, { rank: i + 1 }))
    .join('')}`;
  // 换了学校、合集，或者刚从别的列表切过来：整列重新入场，前三名的徽标从头亮一遍
  const fresh = hotBoard.shownKey !== key;
  if (fresh) feedEl.innerHTML = '';
  const added = patchListHtml(feedEl, html);
  animateFeedInsertions(added, fresh);
  hotBoard.shownKey = key;
}
