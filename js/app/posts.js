/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 帖子：详情、评论、编辑、举报与帖子操作
 * 帖子详情与评论回复、编辑我的帖子、深链直达帖子、点赞 / 收藏 / 删除等 data-action 操作。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// ─── SHEET 2：帖子详情、评论回复与本人删除/他人举报 ────────
// sourceCard：从列表里点的那张卡片，给了就从它的位置展开（motion-pack.js）
const COMMENT_PLACEHOLDER = '写下温暖的评论...';

// 匿名帖没法私信作者：打开详情，把光标放进评论框，说明留言作者能在通知里看到
function contactViaComment(post) {
  if (!requireAuth('留言联系', () => contactViaComment(post))) return;
  if (ui.activeSheet !== 'detailSheet' || ui.detailPostId !== post.id) openDetailSheet(post.id);
  const input = $('#commentInput');
  if (!input) return;
  input.placeholder = '留言联系，TA 会收到通知';
  input.focus({ preventScroll: true });
}

function openDetailSheet(postId, highlightCommentId = '', sourceCard = null) {
  const post = appState.posts.find((p) => p.id === postId);
  if (!post) return;
  $('#commentInput').placeholder = COMMENT_PLACEHOLDER;
  // 换到别的帖子就不用等上一条评论的冷却了
  if (ui.detailPostId !== postId) {
    clearRetryCooldown($('#commentForm .send-circle-btn'));
    ui.detailPostId = postId;
    resetCommentExtras();
  } else {
    paintReplyChip();
  }
  ui.detailReporting = false;
  closeDetailMoreMenu();
  const me = getActiveUser();
  const ownerOrReportBtn = $('#detailOwnerOrReportBtn');
  if (ownerOrReportBtn) {
    ownerOrReportBtn.textContent = me && post.authorId === me.id ? '删除' : '举报';
  }
  renderDetailSheet(post, highlightCommentId);
  openSheet('detailSheet');
  refreshMute();
  expandDetailFromCard($('#detailSheet'), sourceCard);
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
  const visibleComments = (post.comments || []).filter((c) => !isUserBlocked(c.isAi ? CAMPUS_FISH_AI_UID : c.authorId));
  const allowFishReply = canMentionFish(post);
  const byId = new Map(visibleComments.map((c) => [c.id, c]));
  // 楼中楼：顶层评论后面跟着挂在它下面的回复（所在的楼被删或被屏蔽时，回复当顶层显示）
  const isReplyRow = (c) => Boolean(c.parentId && byId.has(c.parentId));
  const threaded = visibleComments.filter((c) => !isReplyRow(c))
    .flatMap((top) => [top, ...visibleComments.filter((c) => c.parentId === top.id)]);
  const commentsHtml = threaded.length
    ? threaded
        .map((c) => {
          const isAiCmt = Boolean(c.isAi);
          const isReply = isReplyRow(c);
          const replyTarget = isAiCmt ? byId.get(c.aiReplyTo)
            : isReply && c.replyTo !== c.parentId ? byId.get(c.replyTo) : null;
          const isMyCmt = Boolean(!isAiCmt && me && c.authorId && c.authorId === me.id);
          const isHighlighted = highlightCommentId && String(c.id) === String(highlightCommentId);
          const cmtProf = !isAiCmt && !c.isAnonymous && c.authorId ? resolveUserProfile(c.authorId) : null;
          const isOfficialCmt = Boolean(cmtProf && isOfficialProfile(cmtProf));
          const cmtBadge = cmtProf
            ? renderTitleBadge(cmtProf.equipped_title || (isOfficialCmt ? 'official' : ''), 'sm', cmtProf)
            : '';
          const cmtRolePill = isAiCmt
            ? '<span class="ai-comment-pill" title="由校园学习助手自动生成，仅供参考">AI 助答</span>'
            : isOfficialCmt ? '<span class="official-content-pill">官方</span>' : '';
          return `
          <div class="comment-item${isReply ? ' is-reply' : ''}${isAiCmt ? ' is-ai-comment' : ''} ${isHighlighted ? 'comment-flash' : ''}" data-comment-row="${esc(c.id)}">
            <div class="comment-head">
              <span class="comment-author">${isAiCmt ? '蓝色大肥鱼' : esc(c.author)}${cmtBadge}${cmtRolePill}${!isAiCmt && c.isAnonymous ? '<span class="anon-pill">匿名</span>' : ''}</span>
              <span class="comment-time">${esc(c.time)}</span>
            </div>
            <div class="comment-text">${replyTarget ? `<span class="comment-reply-to">${isAiCmt ? '回应' : '回复'} ${esc(replyTarget.author)}：</span>` : ''}${renderCommentText(c)}</div>
            <div class="comment-foot">
              <button type="button" class="comment-mini-btn x-text-btn ${c.liked ? 'liked' : ''}" data-like-comment="${esc(c.id)}"
                aria-pressed="${Boolean(c.liked)}" aria-label="赞这条评论">
                ♥ <span class="tabular-nums" data-roll="cmt:${esc(c.id)}">${c.likes || 0}</span>
              </button>
              ${isAiCmt ? `<button type="button" class="comment-mini-btn x-text-btn" data-reply-comment="${esc(c.id)}" data-fish-reply aria-label="点名追问蓝色大肥鱼" ${allowFishReply ? '' : 'hidden'}>@ 追问</button>
              <button type="button" class="comment-mini-btn x-text-btn" data-toggle-block="${CAMPUS_FISH_AI_UID}">屏蔽 AI</button>`
              : `<button type="button" class="comment-mini-btn x-text-btn" data-reply-comment="${esc(c.id)}" aria-label="回复 ${esc(c.author)}">回复</button>`}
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
      ${renderPostCard(post, { full: true })}
      <div style="margin-top: 16px; font-size: 13px; font-weight: 600; color: var(--hig-text-3); padding: 0 4px;">
        全部评论 (${visibleComments.length})
      </div>
      <div class="comment-list">${commentsHtml}</div>
    `;
}

let pendingComment = null;
let commentFailStreak = 0; // 连续发送失败的次数，决定下一次要等多久，成功后清零
async function submitComment(e) {
  e.preventDefault();
  if ($('#commentForm .send-circle-btn').dataset.retryAt) return;
  if (!requireAuth('发表评论') || blockedByMute('detailSheet')) return;
  const me = getActiveUser();
  const input = $('#commentInput');
  const text = input.value.trim();
  if (!ui.detailPostId) return;
  const modCheck = Mod ? Mod.checkContent(text) : { ok: Boolean(text), reason: '请输入评论内容' };
  if (!modCheck.ok) {
    notifyToast(modCheck.reason, 'orange');
    return;
  }

  const post = appState.posts.find((p) => p.id === ui.detailPostId);
  if (!post) return;
  const thread = commentThreadFields(text);
  if (thread.error) {
    notifyToast(thread.error, 'orange');
    return;
  }

  const newComment = {
    id: `c_${Date.now()}`,
    authorId: me ? me.id : '',
    author: ui.commentAnon ? '匿名同学' : me.name,
    isAnonymous: ui.commentAnon,
    time: '刚刚',
    text,
    likes: 0,
    liked: false,
    parentId: thread.parentId,
    replyTo: thread.replyTo,
    mentionUids: thread.mentionUids,
  };
  if (pendingComment?.sending) return;
  const key = JSON.stringify([me.id, post.id, text, newComment.isAnonymous, thread.replyTo, thread.mentionUids]);
  if (Mod && pendingComment?.key !== key) {
    const rate = Mod.checkRateLimit('comment', 2500);
    if (!rate.ok) return notifyToast(rate.reason, 'orange');
  }
  if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) {
    if (pendingComment?.key !== key) pendingComment = { key, id: Cloud.mutationId() };
    pendingComment.sending = true;
    try {
      const saved = await Cloud.addComment(post.id, newComment, pendingComment.id);
      newComment.id = saved.id;
      pendingComment = null;
      commentFailStreak = 0;
      if (getActiveUser()?.id !== me.id) return;
    } catch (error) {
      pendingComment.sending = false;
      const button = $('#commentForm .send-circle-btn');
      shakeElement(button);
      if (isMuteError(error)) {
        refreshMute(true);
        notifyToast(`评论发送失败：${error.message}`, 'orange');
        return;
      }
      commentFailStreak += 1;
      const wait = retryCooldownMs(commentFailStreak);
      // 发送键原地换成倒计时，到点才能再点，不连着打到正在出错的服务器
      startRetryCooldown(button, wait, '评论没发出去，倒计时结束后可以重发');
      notifyToast(`评论没发出去：${error.message}，${wait / 1000} 秒后可以重发`, 'orange');
      return;
    }
  }
  const currentPost = appState.posts.find((item) => item.id === post.id);
  if (currentPost && !currentPost.comments.some((item) => item.id === newComment.id)) currentPost.comments.push(newComment);
  if (input.value.trim() === text) {
    input.value = '';
    resetCommentExtras();
  }
  save();
  refreshCurrentTab();
  fx('send');
  flyPaperPlane($('#commentForm .send-circle-btn'));

  // 订阅 / 体验卡用户点名 @蓝色大肥鱼：静默即时唤醒边缘助答，2～4 秒内把 AI 回复刷入评论区
  const mentionedFish = !IN_SHOWCASE && !newComment.isAnonymous && typeof FISH_MENTION_RE !== 'undefined' && FISH_MENTION_RE.test(text);
  if (mentionedFish && typeof canMentionFish === 'function' && canMentionFish(post)) {
    if (typeof canUseFishMentions === 'function' && canUseFishMentions() && Cloud && Cloud.wakeCommunityFish) {
      notifyToast('评论已送达 · 蓝色大肥鱼正在组织回复…', 'blue');
      const targetPostId = post.id;
      Cloud.wakeCommunityFish()
        .then(async (res) => {
          if (res && res.posted > 0) {
            await syncFromCloud(true).catch(() => {});
            if (typeof refreshAiStatus === 'function') refreshAiStatus().catch(() => {});
            if (ui.activeSheet === 'detailSheet' && ui.detailPostId === targetPostId) {
              openDetailSheet(targetPostId);
            }
            fx('like');
            notifyToast('🐟 蓝色大肥鱼已在评论区回复！', 'green');
          }
        })
        .catch(() => {});
      return;
    }
    if (ui.fishStatus?.subscriberOnly) {
      notifyToast('评论已送达（开通订阅或体验卡后，@蓝色大肥鱼 才会自动回复哦）', 'orange');
      return;
    }
  }
  notifyToast('评论已送达', 'blue');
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
      ${renderTagField('editPostTags', (post.tags || []).join(' '), '子华中学 三彩实验 校园日常')}
      <p style="font-size:12px;color:var(--hig-text-4);padding:0 4px">修改后将保留原有评论与点赞数，并同步更新至全校动态流。</p>
    `;
  openSheet('editPostSheet');
}

// afterSync：刚同步完云端还是找不到这条帖子，就说清楚为什么打不开，不再停在首页没反应
function tryOpenPendingDeepLink({ afterSync = false } = {}) {
  const targetId = ui.pendingDeepLinkPostId;
  if (!targetId) return;
  const found = appState.posts.some((p) => p.id === targetId);
  if (!found && !afterSync) return;
  ui.pendingDeepLinkPostId = null;
  try {
    history.replaceState(null, '', `${location.pathname}${location.search}`);
  } catch {}
  if (found) openDetailSheet(targetId);
  // 比首页最新一批更早的帖子，单独向服务器要这一条（discovery.js）；要不到再说明原因
  else openSharedPostFromServer(targetId);
}

// ─── 帖子业务动作处理 ──────────────────────────────────────
const postActionsInFlight = new Map();
// 原地改按钮的状态和内容，不换节点：正在播放的弹跳动画和键盘焦点都不会被打断。
function repaintReaction(postId, action) {
  const post = appState.posts.find((item) => item.id === postId);
  if (!post) return;
  const template = document.createElement('template');
  template.innerHTML = renderReactionButton(post, action);
  const next = template.content.firstElementChild;
  document.querySelectorAll(`[data-action="${action}"][data-id="${CSS.escape(postId)}"]`).forEach((btn) => {
    const popping = btn.classList.contains('like-pop');
    btn.className = next.className;
    btn.classList.toggle('like-pop', popping);
    ['aria-pressed', 'aria-busy'].forEach((name) => {
      if (next.hasAttribute(name)) btn.setAttribute(name, next.getAttribute(name));
      else btn.removeAttribute(name);
    });
    btn.innerHTML = next.innerHTML;
  });
  scheduleValueScan();
}
function reactionButton(action, postId, fallbackButton) {
  const selector = `[data-action="${action}"][data-id="${CSS.escape(postId)}"]`;
  const button = (ui.activeSheet && document.getElementById(ui.activeSheet)?.querySelector(selector))
    || document.querySelector(selector) || fallbackButton;
  return button?.isConnected ? button : null;
}
function animatePostLike(postId, fallbackButton, action = 'like') {
  if (!motionAllowed()) return;
  const button = reactionButton(action, postId, fallbackButton);
  if (!button) return;
  if (action === 'hug') {
    hugHop(button);
    return;
  }
  spawnHeartSparks(button, '#FF2D55');
  button.classList.remove('like-pop');
  void button.offsetWidth;
  button.classList.add('like-pop');
  setTimeout(() => button.classList.remove('like-pop'), 440);
}

// 点赞和抱抱：点下去马上变色、弹跳、震动，请求在后台发。
// 请求还没回来时再点一次也算数：回来后按最后一次的选择补发；失败就退回服务器上的状态并说明原因。
function reactionShown(post, action) {
  const job = postActionsInFlight.get(post.id);
  if (job?.action === action && job.uid === getActiveUser()?.id) return job.want;
  return Boolean(action === 'like' ? post.liked : post.meta.hugged);
}
function tapReaction(action, postId, targetEl) {
  const post = appState.posts.find((p) => p.id === postId);
  const uid = getActiveUser()?.id;
  const job = postActionsInFlight.get(postId);
  if (!post || (job && job.action !== action)) return;
  const want = !reactionShown(post, action);
  if (job) job.want = want;
  else postActionsInFlight.set(postId, { uid, action, enabled: want, want });
  repaintReaction(postId, action);
  fx(want ? 'like' : 'tap');
  if (want) animatePostLike(postId, targetEl, action);
  if (!job) sendReaction(postId, postActionsInFlight.get(postId));
}
async function sendReaction(postId, job) {
  const { uid, action } = job;
  const stale = () => uid !== getActiveUser()?.id || postActionsInFlight.get(postId) !== job;
  let failure = null;
  try {
    const state = await Cloud.setPostAction(postId, action, job.enabled, '');
    if (stale()) return;
    const current = appState.posts.find((item) => item.id === postId);
    if (current && state) {
      // 让更早发出的整页同步作废，免得它带着旧计数晚到，把刚确认的结果盖掉
      ++feedRequest;
      if (state.meta) Object.assign(current.meta, state.meta);
      if (action === 'like') {
        current.likes = state.likes;
        current.liked = state.liked;
      }
      save();
    }
  } catch (error) {
    if (stale()) return;
    failure = error;
  }
  const current = appState.posts.find((item) => item.id === postId);
  const actual = current ? Boolean(action === 'like' ? current.liked : current.meta.hugged) : job.want;
  if (!failure && current && job.want !== actual) {
    job.enabled = job.want;
    return sendReaction(postId, job);
  }
  postActionsInFlight.delete(postId);
  repaintReaction(postId, action);
  if (actual === job.want) return;
  const label = action === 'like' ? (job.want ? '点赞' : '取消点赞') : (job.want ? '抱抱' : '收回抱抱');
  shakeElement(reactionButton(action, postId));
  notifyToast(failure ? `${label}没有成功：${failure.message}` : '互动状态已更新，请查看最新结果', 'orange');
}

async function handleAction(action, postId, targetEl) {
  const post = appState.posts.find((p) => p.id === postId);
  if (!post) return;
  if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled
    && ['like', 'hug', 'vote', 'carpool', 'toggle-sold', 'toggle-resolved'].includes(action)) {
    if (!requireAuth('参与互动')) return;
    if (action === 'like' || action === 'hug') return tapReaction(action, postId, targetEl);
    if (postActionsInFlight.has(postId)) return;
    if (action === 'vote' && post.meta.votedOptionId) return notifyToast('你已经参与过该投票啦', 'blue');
    const enabled = {
      vote: true,
      carpool: !post.meta.joined,
      'toggle-sold': !post.meta.sold,
      'toggle-resolved': !post.meta.resolved,
    }[action];
    const uid = getActiveUser()?.id;
    const job = { uid, action, enabled };
    postActionsInFlight.set(postId, job);
    const choice = targetEl?.dataset.opt || '';
    try {
      const state = await Cloud.setPostAction(postId, action, enabled, choice);
      if (uid !== getActiveUser()?.id || postActionsInFlight.get(postId) !== job) return;
      let chatCreated = false;
      if (action === 'carpool' && enabled && post.authorId && !post.isAnonymous) {
        openOrCreateChat(post.author, post.college, post.avatarBg, post.avatarText,
          `拼车 · ${post.meta.from} → ${post.meta.to}`, '', false, post.authorId);
        chatCreated = true;
      }
      if (state) {
        ++feedRequest;
        const current = appState.posts.find((item) => item.id === postId);
        if (current) {
          if (state.meta) Object.assign(current.meta, state.meta);
          save();
          refreshCurrentTab();
        }
      } else {
        if (!await syncFromCloud(true)) throw new Error('暂时无法核对结果，请刷新后再试');
      }
      if (uid !== getActiveUser()?.id || postActionsInFlight.get(postId) !== job) return;
      fx('tap');
      switch (action) {
        case 'vote': {
          const voted = state?.meta?.votedOptionId || choice;
          const option = post.meta.options.find((item) => item.id === voted);
          const message = voted !== choice ? '你已经参与过该投票啦' : `投票成功：${option?.label.slice(0, 12) || ''}`;
          notifyToast(message, 'blue');
          break;
        }
        case 'carpool':
          notifyToast(enabled ? (chatCreated ? '已上车！已在「消息」建立联系会话' : '已加入该拼车行程')
            : '已退出该拼车行程', enabled ? 'green' : 'orange');
          break;
        case 'toggle-sold':
          notifyToast(enabled ? '已标记为「已出」' : '已重新上架该闲置', 'green');
          break;
        case 'toggle-resolved':
          notifyToast(enabled ? '已标记为「已找回」' : '已重新开启招领状态', 'green');
          break;
      }
    } catch (error) {
      if (uid === getActiveUser()?.id) notifyToast(error.message, 'orange');
    } finally {
      if (postActionsInFlight.get(postId) === job) postActionsInFlight.delete(postId);
    }
    return;
  }

  if (action === 'like') {
    post.liked = !post.liked;
    post.likes = Math.max(0, post.likes + (post.liked ? 1 : -1));
    if (post.liked) {
      fx('like');
    } else {
      fx('tap');
    }
    save();
    refreshCurrentTab();
    if (post.liked) {
      animatePostLike(postId, targetEl);
      notifyToast('已赞 · 为同学助力', 'pink');
    }
    return;
  }

  // 收藏：数据库执行迁移后存进账号，之前存在本机（discovery.js）
  if (action === 'bookmark') {
    setPostBookmark(postId, !post.bookmarked, targetEl);
    return;
  }

  if (action === 'hug') {
    post.meta.hugged = !post.meta.hugged;
    post.meta.hugs = (post.meta.hugs || 0) + (post.meta.hugged ? 1 : -1);
    fx(post.meta.hugged ? 'like' : 'tap');
    save();
    refreshCurrentTab();
    if (post.meta.hugged) {
      animatePostLike(postId, targetEl, 'hug');
      notifyToast('已向树洞送出隔空抱抱', 'purple');
    }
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
    if (!requireAuth('申请拼车')) return;
    if (post.meta.joined) {
      post.meta.joined = false;
      post.meta.takenSeats = Math.max(1, post.meta.takenSeats - 1);
      notifyToast('已退出该拼车行程', 'orange');
    } else if (post.meta.takenSeats < post.meta.totalSeats) {
      post.meta.joined = true;
      post.meta.takenSeats += 1;
      // 匿名行程没有收件人，不建私聊；开场白只预填，不替用户发
      if (!post.isAnonymous && post.authorId) {
        openOrCreateChat(
          post.author,
          post.college,
          post.avatarBg,
          post.avatarText,
          `拼车 · ${post.meta.from} → ${post.meta.to} (${post.meta.departTime})`,
          `同学你好，我已加入你的拼车行程（${post.meta.departTime}），届时提前联系～`,
          false,
          post.authorId
        );
      }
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

  if (action === 'comment-contact') {
    contactViaComment(post);
    return;
  }

  if (action === 'inquire') {
    if (post.isAnonymous || !post.authorId) return contactViaComment(post);
    if (!requireAuth('发起私信', () => handleAction('inquire', postId))) return;
    if (post.authorId === getActiveUser()?.id) return notifyToast('这是你自己发的闲置', 'blue');
    openOrCreateChat(
      post.author,
      post.college,
      post.avatarBg,
      post.avatarText,
      `闲置 · ${marketPriceText(post.meta)} ${post.content.slice(0, 18)}...`,
      `同学你好！我在纸飞机看到你出的闲置（${marketPriceText(post.meta)}），请问还在吗？`,
      true,
      post.authorId
    );
    return;
  }

  if (action === 'claim') {
    if (post.isAnonymous || !post.authorId) return contactViaComment(post);
    if (!requireAuth('联系认领', () => handleAction('claim', postId))) return;
    if (post.authorId === getActiveUser()?.id) return notifyToast('这是你自己发的失物招领', 'blue');
    openOrCreateChat(
      post.author,
      post.college,
      post.avatarBg,
      post.avatarText,
      `失物招领 · ${post.meta.itemName}`,
      `同学你好！关于你在「${post.meta.location}」发布的「${post.meta.itemName}」，我想核对认领一下～`,
      true,
      post.authorId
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
    await confirmRemoval(post);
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
    openDetailSheet(postId, '', targetEl?.closest?.('.post-card[data-post-id]') || null);
  }
}

function closeDetailMoreMenu() {
  const menu = $('#detailMoreMenu');
  const btn = $('#detailMoreBtn');
  if (menu) menu.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function toggleDetailMoreMenu() {
  const menu = $('#detailMoreMenu');
  const btn = $('#detailMoreBtn');
  if (!menu || !btn || !ui.detailPostId) return;
  if (!menu.hidden) {
    closeDetailMoreMenu();
    return;
  }
  const post = appState.posts.find((x) => x.id === ui.detailPostId);
  if (!post) return;
  const me = getActiveUser();
  const isOwner = Boolean(me && post.authorId === me.id);
  const canBlock = Boolean(!isOwner && !post.isAnonymous && post.authorId);
  const blocked = canBlock && isUserBlocked(post.authorId);
  const rows = [
    `<button type="button" class="detail-more-item" role="menuitem" data-detail-more="copy-text">📋 复制帖子全文</button>`,
    `<button type="button" class="detail-more-item" role="menuitem" data-detail-more="copy-link">🔗 复制直达链接</button>`,
  ];
  if (isOwner && !IN_SHOWCASE) {
    rows.push(`<button type="button" class="detail-more-item" role="menuitem" data-detail-more="edit">✏️ 编辑我的动态</button>`);
  }
  if (canBlock) {
    rows.push(`<button type="button" class="detail-more-item" role="menuitem" data-detail-more="block">${blocked ? '✓ 取消屏蔽作者' : '🚫 屏蔽该作者'}</button>`);
  }
  rows.push(`<button type="button" class="detail-more-item danger" id="detailOwnerOrReportBtn" role="menuitem" data-detail-more="${isOwner ? 'delete' : 'report'}">${isOwner ? '🗑 删除这条动态' : '🚩 举报该内容'}</button>`);
  menu.innerHTML = rows.join('');
  menu.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  fx('tap');
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：评论点赞 / 删除 / 回复，以及帖子上的 data-action 操作。返回 true 表示已处理。
function handlePostClick(e) {
  const expandBtn = e.target.closest('[data-expand-post]');
  if (expandBtn) {
    e.stopPropagation();
    togglePostExpand(expandBtn);
    return true;
  }

  const likeCmt = e.target.closest('[data-like-comment]');
  if (likeCmt && ui.detailPostId) return updateCommentReaction(likeCmt);

  const delCmt = e.target.closest('[data-delete-comment]');
  if (delCmt && ui.detailPostId) return removeComment(delCmt);

  const replyCmt = e.target.closest('[data-reply-comment]');
  if (replyCmt) {
    startReply(replyCmt.dataset.replyComment);
    return true;
  }

  const actionEl = e.target.closest('[data-action]');
  if (actionEl) {
    e.stopPropagation();
    handleAction(actionEl.dataset.action, actionEl.dataset.id, actionEl);
    return true;
  }
  return false;
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：提交举报。返回 true 表示已处理。
function handleReportClick(e) {
  const reportBtn = e.target.closest('[data-submit-report]');
  if (reportBtn && ui.detailPostId) return reportPost(reportBtn);
  return false;
}

// 评论点赞同样点下去就变。服务器只回成功与否，成功后不用再整页同步；失败退回原样并说明原因。
const commentLikesInFlight = new Set();
function setCommentLiked(postId, commentId, liked) {
  const comment = appState.posts.find((x) => x.id === postId)?.comments?.find((x) => x.id === commentId);
  if (!comment || Boolean(comment.liked) === liked) return;
  comment.liked = liked;
  comment.likes = Math.max(0, (comment.likes || 0) + (liked ? 1 : -1));
  document.querySelectorAll(`[data-like-comment="${CSS.escape(commentId)}"]`).forEach((btn) => {
    btn.classList.toggle('liked', liked);
    btn.setAttribute('aria-pressed', String(liked));
    const count = btn.querySelector('[data-roll]');
    if (count) {
      count.textContent = String(comment.likes);
      count.removeAttribute('data-roll-seen');
    }
    if (liked && motionAllowed()) {
      btn.classList.remove('like-pop');
      void btn.offsetWidth;
      btn.classList.add('like-pop');
      setTimeout(() => btn.classList.remove('like-pop'), 440);
    }
  });
  scheduleValueScan();
}
async function updateCommentReaction(likeCmt) {
  const p = appState.posts.find((x) => x.id === ui.detailPostId);
  const c = p && p.comments.find((x) => x.id === likeCmt.dataset.likeComment);
  if (c) {
    if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) {
      if (!requireAuth('点赞评论') || commentLikesInFlight.has(c.id)) return;
      const uid = getActiveUser()?.id;
      const enabled = !c.liked;
      commentLikesInFlight.add(c.id);
      setCommentLiked(p.id, c.id, enabled);
      fx(enabled ? 'like' : 'tap');
      try {
        await Cloud.updateCommentLikes(c.id, enabled);
        if (uid !== getActiveUser()?.id) return;
        // 期间若有整页同步带回了旧状态，按服务器刚确认的结果补回来
        setCommentLiked(p.id, c.id, enabled);
        save();
      } catch (error) {
        if (uid !== getActiveUser()?.id) return;
        setCommentLiked(p.id, c.id, !enabled);
        shakeElement(document.querySelector(`[data-like-comment="${CSS.escape(c.id)}"]`));
        notifyToast(`${enabled ? '评论点赞' : '取消评论点赞'}没有成功：${error.message}`, 'orange');
      } finally {
        commentLikesInFlight.delete(c.id);
      }
      return;
    }
    c.liked = !c.liked;
    c.likes = Math.max(0, (c.likes || 0) + (c.liked ? 1 : -1));
    save();
    renderDetailSheet(p);
  }
}

async function removeComment(delCmt) {
  const p = appState.posts.find((x) => x.id === ui.detailPostId);
  const cid = delCmt.dataset.deleteComment;
  const comment = p?.comments?.find((item) => item.id === cid);
  if (comment) await confirmRemoval(p, comment);
}

const removalsInFlight = new Set();
async function confirmRemoval(post, comment = null) {
  const target = comment || post;
  const uid = getActiveUser()?.id;
  const key = `${comment ? 'comment' : 'post'}:${target.id}`;
  if (!uid || target.authorId !== uid || removalsInFlight.has(key)) return;
  const type = comment ? '评论' : '帖子';
  const content = String(comment ? comment.text : post.content);
  const caption = content.length > 52 ? content.slice(0, 52) + '…' : content;
  const media = !comment && post.media?.length ? `（含 ${post.media.length} 张配图）` : '';
  removalsInFlight.add(key);
  try {
    const yes = await window.confirmCampusAction({
      title: `确认删除这条${type}？`,
      detail: `「${caption}」${media}\n删除后无法在应用内恢复。`,
      cancel: `保留${type}`, accept: '确认删除',
    });
    if (!yes || getActiveUser()?.id !== uid) return;
    const current = appState.posts.find((item) => item.id === post.id);
    const item = comment ? current?.comments?.find((c) => c.id === comment.id) : current;
    if (item?.authorId !== uid || (comment ? item.text : item.content) !== content) {
      return notifyToast('内容已变化，请刷新后再确认', 'orange');
    }
    if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) {
      if (comment) await Cloud.deleteComment(comment.id);
      else await Cloud.deletePost(post.id);
    }
    if (getActiveUser()?.id !== uid) return;
    ++feedRequest;
    if (comment) {
      const latest = appState.posts.find((p) => p.id === post.id);
      if (latest) latest.comments = latest.comments.filter((c) => c.id !== comment.id);
    } else {
      appState.posts = appState.posts.filter((p) => p.id !== post.id);
      if (ui.activeSheet === 'detailSheet' && ui.detailPostId === post.id) {
        // 帖子要碎掉了，详情页照常滑走，不再缩回那张卡片
        delete $('#detailSheet').dataset.fromCard;
        closeAllSheets();
      }
      // 列表里那张卡片碎成粒子飘走、空位收拢，再重画列表（motion-pack.js）
      await dissolvePostCard(post.id);
    }
    save();
    refreshCurrentTab();
    notifyToast(comment ? '评论已删除' : '已删除该条发布', 'orange');
  } catch (error) {
    if (getActiveUser()?.id === uid) notifyToast(`删除失败：${error.message}`, 'orange');
  } finally {
    removalsInFlight.delete(key);
  }
}

async function reportPost(reportBtn) {
  const reason = reportBtn.dataset.submitReport;
  const postId = ui.detailPostId;
  if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) {
    if (!requireAuth('举报帖子') || reportBtn.disabled) return;
    const grid = reportBtn.closest('.report-grid');
    clearInlineError(grid);
    reportBtn.disabled = true;
    try {
      await Cloud.submitReport(postId, reason);
    } catch (error) {
      if (grid) showInlineError(grid, `举报没提交上：${error.message}。检查网络后再点一次原因`, reportBtn);
      else notifyToast(`举报没提交上：${error.message}`, 'orange');
      return;
    } finally {
      reportBtn.disabled = false;
    }
  }
  if (!appState.reportedIds.includes(postId)) appState.reportedIds.push(postId);
  save();
  closeAllSheets();
  refreshCurrentTab();
  notifyToast(`已提交举报（${reason}），该帖已折叠`, 'orange');
}
