/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 帖子：详情、评论、编辑、举报与帖子操作
 * 帖子详情与评论回复、编辑我的帖子、深链直达帖子、点赞 / 收藏 / 删除等 data-action 操作。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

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

let pendingComment = null;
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

  const post = appState.posts.find((p) => p.id === ui.detailPostId);
  if (!post) return;

  const newComment = {
    id: `c_${Date.now()}`,
    authorId: me ? me.id : '',
    author: ui.commentAnon ? '匿名同学' : me.name,
    isAnonymous: ui.commentAnon,
    time: '刚刚',
    text,
    likes: 0,
    liked: false,
  };
  if (pendingComment?.sending) return;
  const key = JSON.stringify([me.id, post.id, text, newComment.isAnonymous]);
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
      if (getActiveUser()?.id !== me.id) return;
    } catch (error) {
      pendingComment.sending = false;
      shakeElement($('#commentForm .send-circle-btn'));
      notifyToast(`评论发送失败：${error.message}`, 'orange');
      return;
    }
  }
  const currentPost = appState.posts.find((item) => item.id === post.id);
  if (currentPost && !currentPost.comments.some((item) => item.id === newComment.id)) currentPost.comments.push(newComment);
  if (input.value.trim() === text) input.value = '';
  save();
  refreshCurrentTab();
  fx('send');
  flyPaperPlane($('#commentForm .send-circle-btn'));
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
      <div class="field-card">
        <label class="field-label">话题标签（空格分隔）</label>
        <input class="field-input" id="editPostTags" value="${esc((post.tags || []).join(' '))}" placeholder="子华中学 三彩实验 校园日常" />
      </div>
      <p style="font-size:12px;color:var(--hig-text-4);padding:0 4px">修改后将保留原有评论与点赞数，并同步更新至全校动态流。</p>
    `;
  openSheet('editPostSheet');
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

// ─── 帖子业务动作处理 ──────────────────────────────────────
const postActionsInFlight = new Map();
function repaintReaction(postId, action) {
  const post = appState.posts.find((item) => item.id === postId);
  if (!post) return;
  const template = document.createElement('template');
  template.innerHTML = renderReactionButton(post, action);
  document.querySelectorAll(`[data-action="${action}"][data-id="${CSS.escape(postId)}"]`).forEach((btn) => {
    const next = template.content.firstElementChild.cloneNode(true);
    const focused = btn === document.activeElement;
    btn.replaceWith(next);
    if (focused) next.focus({ preventScroll: true });
  });
  scheduleValueScan();
}
function animatePostLike(postId, fallbackButton) {
  if (!motionAllowed()) return;
  const id = CSS.escape ? CSS.escape(postId) : postId;
  const selector = `[data-action="like"][data-id="${id}"]`;
  const button = (ui.activeSheet && document.getElementById(ui.activeSheet)?.querySelector(selector))
    || document.querySelector(selector) || fallbackButton;
  if (!button?.isConnected) return;
  spawnHeartSparks(button, '#FF2D55');
  button.classList.add('like-pop');
  setTimeout(() => button.classList.remove('like-pop'), 440);
}

async function handleAction(action, postId, targetEl) {
  const post = appState.posts.find((p) => p.id === postId);
  if (!post) return;
  if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled
    && ['like', 'hug', 'vote', 'carpool', 'toggle-sold', 'toggle-resolved'].includes(action)) {
    if (!requireAuth('参与互动') || postActionsInFlight.has(postId)) return;
    if (action === 'vote' && post.meta.votedOptionId) return notifyToast('你已经参与过该投票啦', 'blue');
    const enabled = {
      like: !post.liked,
      hug: !post.meta.hugged,
      vote: true,
      carpool: !post.meta.joined,
      'toggle-sold': !post.meta.sold,
      'toggle-resolved': !post.meta.resolved,
    }[action];
    const uid = getActiveUser()?.id;
    const job = { uid, action, enabled };
    const reaction = action === 'like' || action === 'hug';
    postActionsInFlight.set(postId, job);
    const choice = targetEl?.dataset.opt || '';
    try {
      if (reaction) repaintReaction(postId, action);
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
          if (action === 'like') {
            current.likes = state.likes;
            current.liked = state.liked;
          }
          save();
          if (!reaction) refreshCurrentTab();
        }
      } else {
        if (!await syncFromCloud(true)) throw new Error('暂时无法核对结果，请刷新后再试');
      }
      if (uid !== getActiveUser()?.id || postActionsInFlight.get(postId) !== job) return;
      if (reaction) {
        postActionsInFlight.delete(postId);
        repaintReaction(postId, action);
        const actual = appState.posts.find((item) => item.id === postId);
        if (!actual || Boolean(action === 'like' ? actual.liked : actual.meta.hugged) !== enabled) {
          notifyToast('互动状态已更新，请查看最新结果', 'blue');
          return;
        }
      }
      fx(enabled && (action === 'like' || action === 'hug') ? 'like' : 'tap');
      switch (action) {
        case 'like':
          if (enabled) {
            animatePostLike(postId, targetEl);
            notifyToast('已赞 · 为同学助力', 'pink');
          }
          break;
        case 'hug':
          if (enabled) notifyToast('已向树洞送出隔空抱抱', 'purple');
          break;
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
      if (postActionsInFlight.get(postId) === job) {
        postActionsInFlight.delete(postId);
        if (reaction && uid === getActiveUser()?.id) repaintReaction(postId, action);
      }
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
    openDetailSheet(postId);
  }
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：评论点赞 / 删除 / 回复，以及帖子上的 data-action 操作。返回 true 表示已处理。
function handlePostClick(e) {
  const likeCmt = e.target.closest('[data-like-comment]');
  if (likeCmt && ui.detailPostId) return updateCommentReaction(likeCmt);

  const delCmt = e.target.closest('[data-delete-comment]');
  if (delCmt && ui.detailPostId) return removeComment(delCmt);

  const replyCmt = e.target.closest('[data-reply-comment]');
  if (replyCmt) {
    const inp = $('#commentInput');
    if (inp) {
      inp.value = `回复 @${replyCmt.dataset.replyComment}：`;
      inp.focus();
    }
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

async function updateCommentReaction(likeCmt) {
  const p = appState.posts.find((x) => x.id === ui.detailPostId);
  const c = p && p.comments.find((x) => x.id === likeCmt.dataset.likeComment);
  if (c) {
    if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) {
      if (!requireAuth('点赞评论') || likeCmt.disabled) return;
      likeCmt.disabled = true;
      try {
        await Cloud.updateCommentLikes(c.id, !c.liked);
        await syncFromCloud(true);
      } catch (error) {
        notifyToast(error.message, 'orange');
      } finally {
        likeCmt.disabled = false;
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
      if (ui.activeSheet === 'detailSheet' && ui.detailPostId === post.id) closeAllSheets();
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
    reportBtn.disabled = true;
    try {
      await Cloud.submitReport(postId, reason);
    } catch (error) {
      notifyToast(`举报失败：${error.message}`, 'orange');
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
