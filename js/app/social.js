/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 社交：私信、用户主页、转发、好友与黑名单
 * 1V1 私信与快捷互动（戳一戳 / 约游戏 / 转发）、X 风格用户主页、转发帖子给好友。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// ─── SHEET 3：校内 & 好友实时云端 1V1 私信 ─────────────────
function formatClockHHMM(ts) {
  const d = ts ? new Date(ts) : new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function openOrCreateChat(peerName, peerCollege, avatarBg, avatarText, contextBadge, starterMsg, openNow = true, peerUserId = '') {
  let chat =
    (peerUserId && appState.chats.find((c) => c.peerId === peerUserId)) ||
    appState.chats.find((c) => (!peerUserId || !c.peerId) && c.peerName === peerName);
  if (!chat) {
    chat = {
      id: peerUserId ? `u_${peerUserId}` : `chat_${Date.now()}`,
      peerId: peerUserId || '',
      peerName,
      peerCollege: peerCollege || '四校联校同学',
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
  // 开场白只填进输入框，用户自己改、自己点发送才发出（审查第 7 项）
  if (starterMsg) {
    ui.chatDrafts = ui.chatDrafts || {};
    ui.chatDrafts[chat.id] = starterMsg;
  }
  save();
  if (openNow) openChatSheet(chat.id);
  return chat;
}

function restoreMessageOutbox() {
  const uid = getActiveUser()?.id;
  if (IN_SHOWCASE || !uid) return;
  for (const entry of D.loadMessageOutbox(uid)) {
    const peer = resolveUserProfile(entry.peerId);
    const chat = openOrCreateChat(peer.nickname || '校园同学', peer.college, peer.avatar_bg,
      (peer.nickname || '同').slice(0, 1), '', '', false, entry.peerId);
    if (!chat.messages.some((message) => message.id === entry.id)) {
      chat.messages.push({ id: entry.id, text: entry.text, time: entry.time, from: 'me', msgType: 'text', delivery: 'failed' });
    }
  }
}

function openChatWithUser(uid, contextBadge = '好友私聊') {
  if (!requireAuth('发起私信', () => openChatWithUser(uid, contextBadge))) return;
  const me = getActiveUser();
  if (me && uid === me.id) {
    notifyToast('不能给自己发私信哦', 'orange');
    return;
  }
  const u = resolveUserProfile(uid);
  openOrCreateChat(
    u.nickname || '校园同学',
    u.college || '四校联校同学',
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

  const chatTitleEl = $('#chatSheetTitle');
  if (chatTitleEl) {
    if (chat.peerId && chat.peerId !== CAMPUS_FISH_AI_UID) {
      chatTitleEl.innerHTML = `<button type="button" class="chat-title-link lg-tactile" data-open-user="${esc(chat.peerId)}" title="查看同学主页"><span>${esc(chat.peerName)}</span><span class="chat-title-chev" aria-hidden="true">›</span></button>`;
    } else {
      chatTitleEl.textContent = chat.peerName;
    }
  }
  renderChatMessages(chat, true);
  const draft = ui.chatDrafts?.[chatId];
  if (draft) {
    $('#chatInput').value = draft;
    delete ui.chatDrafts[chatId];
  }
  openSheet('chatSheet');
  refreshMute();
}

function chatAtEnd() {
  const body = $('#chatSheetBody');
  return body.scrollHeight - body.scrollTop - body.clientHeight < 48;
}

function reachChatEnd() {
  const chip = $('#chatNewMessages');
  const chat = appState.chats.find((item) => item.id === ui.activeChatId);
  if (document.hidden) return;
  chip.hidden = true;
  chip.textContent = '';
  if (chat?.unread && ui.activeSheet === 'chatSheet') {
    chat.unread = 0;
    updateUnreadBadge();
    if (!IN_SHOWCASE && chat.peerId) Cloud?.markMessagesRead(chat.peerId);
  }
}

// 发送失败的消息：冷却没到就显示倒计时并禁用，到点换成「发送失败，重试」
function chatRetryButton(m) {
  const left = retrySecondsLeft(m.retryAt || 0);
  if (!left) return `<button type="button" data-retry-message="${esc(m.id)}">发送失败，重试</button>`;
  return `<button type="button" data-retry-message="${esc(m.id)}" data-retry-at="${Number(m.retryAt)}"
    data-retry-ready="发送失败，重试" aria-label="发送失败，稍后可以重试" disabled>发送失败，<span class="tabular-nums" data-retry-count aria-hidden="true">${left}</span> 秒后可重试</button>`;
}

function renderChatMessages(chat, jumpToEnd = false) {
  const body = $('#chatSheetBody');
  const sameChat = body.dataset.chatId === chat.id;
  const follow = jumpToEnd || !sameChat || chatAtEnd();
  const oldTop = body.scrollTop;
  const oldRows = sameChat ? Array.from(body.querySelectorAll('[data-chat-msg]')) : [];
  const previousIds = new Set(oldRows.map((el) => el.dataset.chatMsg));
  const anchor = !follow && oldRows.find((el) => el.offsetTop + el.offsetHeight > oldTop);
  const inset = anchor ? anchor.offsetTop - oldTop : 0;
  body.dataset.chatId = chat.id;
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
                const isImage = m.msgType === 'image';
                const canRetry = !isImage || chatImageRetryable(m);
                return `
                  <div class="bubble-row ${m.from}${previousIds.has(m.id) ? ' existing' : ''}" data-chat-msg="${esc(m.id)}">
                    ${isImage ? renderChatImage(m) : `<div class="bubble">${esc(m.text)}${specialHtml}</div>`}
                    <span class="bubble-time tabular-nums" aria-live="polite">${esc(m.time)}
                      ${m.delivery === 'pending' ? ` · 发送中${chatImageProgress(m)}` : ''}
                      ${m.delivery === 'failed' && canRetry ? ` · ${chatRetryButton(m)}` : ''}
                      ${m.delivery === 'failed' && !canRetry ? ' · 没发出去' : ''}
                    </span>
                  </div>
                `;
              })
              .join('')
          : `<div class="empty-box" style="margin:24px 0;padding:18px 14px;font-size:13px">打个招呼、👋 戳一戳或约一局《断链》吧！</div>`
      }
    </div>
  `;
  ensureRetryTicker();
  loadChatImages(chat);
  if (follow) {
    reachChatEnd();
    body.scrollTop = body.scrollHeight;
    return;
  }
  const current = anchor && Array.from(body.querySelectorAll('[data-chat-msg]')).find((el) => el.dataset.chatMsg === anchor.dataset.chatMsg);
  body.scrollTop = current ? current.offsetTop - inset : oldTop;
  const added = chat.messages.filter((m) => m.from === 'peer' && !previousIds.has(m.id)).length;
  if (added) {
    const chip = $('#chatNewMessages');
    const count = added + (chip.hidden ? 0 : Number(chip.dataset.count));
    chip.dataset.count = String(count);
    chip.textContent = `↓  ${count} 条新消息`;
    chip.hidden = false;
  }
}

function sendChatText(text, extra = {}) {
  const chat = extra.chat || appState.chats.find((c) => c.id === ui.activeChatId);
  if (!text || !chat) return false;
  if (blockedByMute(ui.activeSheet === 'chatSheet' ? 'chatSheet' : '')) return false;

  const msgType = extra.msgType || 'text';
  const postId = extra.postId || '';
  const t = formatClockHHMM();
  const cloudChat = !IN_SHOWCASE && chat.peerId && Cloud && Cloud.getSession();
  if (!cloudChat && !IN_SHOWCASE && Cloud?.getConfig().enabled) {
    notifyToast('当前无法发送，请检查账号和会话', 'orange');
    return false;
  }
  if (chat.messages.some((m) => m.delivery === 'pending' && m.text === text && m.msgType === msgType && m.postId === postId)) {
    notifyToast('这条消息正在发送', 'blue');
    return false;
  }
  const message = {
    id: cloudChat ? Cloud.mutationId() : `m_${Date.now()}`, from: 'me', text, time: t, msgType, postId,
    generated: Boolean(extra.generated), confirmation: extra.confirmation,
  };
  chat.messages.push(message);

  if (cloudChat) {
    deliverChatMessage(chat, message, true);
    return true;
  }
  save();
  if (ui.activeSheet === 'chatSheet' && ui.activeChatId === chat.id) renderChatMessages(chat, true);
  if (message.confirmation) notifyToast(message.confirmation, 'green');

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
  return true;
}

async function deliverChatMessage(chat, message, jumpToEnd = false) {
  const uid = getActiveUser()?.id;
  if (!uid || message.delivery === 'pending') return;
  message.delivery = 'pending';
  if (!message.generated) D.rememberPendingMessage(uid, chat.peerId, message);
  if (ui.activeSheet === 'chatSheet' && ui.activeChatId === chat.id) renderChatMessages(chat, jumpToEnd);
  try {
    // 图片先传上去，消息内容是图片路径；重试时传过的不再传
    if (message.msgType === 'image') await uploadChatImageFor(message);
    await Cloud.sendMessage({
      id: message.id, receiverId: chat.peerId, content: message.text, msgType: message.msgType,
      contextBadge: chat.contextBadge || '好友私聊', postId: message.postId,
    });
    delete message.delivery;
    delete message.failCount;
    delete message.retryAt;
    // 保留到一次云端读回，避免先前发出的慢轮询盖掉刚刚发送成功的消息。
    message.awaitingSync = true;
    D.acknowledgeSentMessages(uid, new Set([message.id]));
  } catch (error) {
    if (getActiveUser()?.id !== uid) return;
    const echoed = social.messages.some((m) => m.id === message.id && m.sender_id === uid);
    if (echoed) {
      delete message.delivery;
      D.acknowledgeSentMessages(uid, new Set([message.id]));
    } else {
      message.delivery = 'failed';
      message.failCount = (message.failCount || 0) + 1;
      const wait = retryCooldownMs(message.failCount);
      message.retryAt = Date.now() + wait;
      if (!message.generated) D.rememberPendingMessage(uid, chat.peerId, message);
      if (isMuteError(error)) {
        refreshMute(true);
        notifyToast(`${message.msgType === 'image' ? '图片' : '消息'}发送失败：${error.message}`, 'orange');
      } else {
        notifyToast(`${message.msgType === 'image' ? '图片' : '消息'}发送失败：${error.message}。${wait / 1000} 秒后可以重试`, 'orange');
      }
    }
  }
  if (getActiveUser()?.id !== uid) return;
  save();
  if (ui.activeTab === 'messages') renderMessages();
  if (!message.delivery && message.confirmation) notifyToast(message.confirmation, 'green');
  const current = appState.chats.find((item) => item.id === chat.id);
  if (current && ui.activeSheet === 'chatSheet' && ui.activeChatId === current.id) {
    renderChatMessages(current);
    const button = $('#chatForm .send-circle-btn');
    if (message.delivery === 'failed') shakeElement(button);
    else if (message.msgType === 'text' && !message.generated) {
      fx('send');
      flyPaperPlane(button);
    }
  }
}

function sendQuickSocialAction(targetUid, kind, postObj = null) {
  if (!requireAuth('好友互动')) return;
  const u = resolveUserProfile(targetUid);
  const context = { poke: '好友互动', game: '《断链》约战', post_share: '转发纸飞机' }[kind];
  if (!context || (kind === 'post_share' && !postObj)) return;
  const chat = openOrCreateChat(u.nickname, u.college, u.avatar_bg, (u.nickname || '同').slice(0, 1),
    context, '', kind === 'game', targetUid);
  if (kind === 'poke') {
    sendChatText(`👋 戳了戳 ${u.nickname}：在吗，来看看纸飞机～`,
      { chat, msgType: 'poke', confirmation: `已戳了戳 ${u.nickname} 👋` });
  } else if (kind === 'game') {
    sendChatText('🎮 邀你来一局《断链 · 1V1 格斗》！点下方卡片直接横屏开打',
      { chat, msgType: 'game_invite', confirmation: `已向 ${u.nickname} 发出《断链》约战邀请` });
  } else {
    const snippet = postObj.content.slice(0, 48) + (postObj.content.length > 48 ? '…' : '');
    const accepted = sendChatText(`✈️ 给你转发了一条动态：「${snippet}」`, {
      chat, msgType: 'post_share', postId: postObj.id, confirmation: `已转发给 ${u.nickname}`,
    });
    if (accepted) closeAllSheets();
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
  const detectedSc = detectSchoolFromText(u.college || '');
  const schoolCls = detectedSc ? detectedSc.id : '';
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
        <button type="button" class="cta-chip blue lg-tactile" data-friend-action="add" data-uid="${esc(uid)}" style="min-height:34px;padding:0 16px">${friendAddLabel()}</button>
        <button type="button" class="cta-chip muted lg-tactile" data-friend-action="chat" data-uid="${esc(uid)}" style="min-height:34px;padding:0 14px">💬 私信</button>
      `;
  }

  if (relation !== 'self') {
    const blocked = isUserBlocked(uid);
    actionBtns += `
        <button type="button" class="cta-chip muted lg-tactile" style="color:${blocked ? 'var(--hig-link)' : 'var(--hig-text-2)'};min-height:34px;padding:0 12px" data-toggle-block="${esc(uid)}">${blocked ? '取消拉黑' : '拉黑'}</button>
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
        <div class="profile-college">${esc(isOfficialProfile(u) ? '纸飞机官方 · 全四校同步' : u.college || '四校联校同学')}</div>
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
// 别人能打开的帖子链接。安装包里的网页地址是 https://localhost，复制出去别人打不开，改用国内访问更稳的 EdgeOne 网址。
const PUBLIC_APP_URL = 'https://campus-wall-mobile.edgeone.dev/app.html';
function publicPostUrl(postId) {
  const host = location.hostname;
  const local = !/^https?:$/.test(location.protocol) || host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost');
  const base = local ? PUBLIC_APP_URL : `${location.origin}${location.pathname}`;
  return `${base}#${encodeURIComponent(postId)}`;
}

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

      <div class="forward-share-row">
        <button type="button" class="cta-chip muted lg-tactile copy-flip" id="copyForwardLinkBtn" aria-live="polite">
          <span class="cf"><span>🔗 复制帖子链接</span><span aria-hidden="true">✓ 已复制，去粘贴吧</span></span>
        </button>
        <button type="button" class="cta-chip blue lg-tactile" id="makeShareCardBtn">🖼 生成分享图</button>
      </div>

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
        : `<div class="empty-box" style="padding:18px 14px">还没有纸飞机好友。可以点上方「复制帖子链接」或「生成分享图」发到群里，也可以去「消息与好友」加几个同学。</div>`
    }
    `;
  openSheet('forwardSheet');
}

function submitChatMessage(e) {
  e.preventDefault();
  const input = $('#chatInput');
  const text = input.value.trim();
  if (!text) return;
  if (sendChatText(text)) input.value = '';
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：打开私信会话。返回 true 表示已处理。
function handleChatRowClick(e) {
  const chatRow = e.target.closest('[data-open-chat]');
  if (chatRow) {
    openChatSheet(chatRow.dataset.openChat);
    return true;
  }
  return false;
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：拉黑 / 移出黑名单。返回 true 表示已处理。
function handleBlockClick(e) {
  const blockBtn = e.target.closest('[data-toggle-block]');
  if (blockBtn) return updateBlock(blockBtn);
  return false;
}

function updateBlock(blockBtn) {
  const targetUid = blockBtn.dataset.toggleBlock;
  return setUserBlocked(targetUid, !isUserBlocked(targetUid), blockBtn);
}

// 拉黑 / 移出黑名单。拉黑后提示条给 5 秒「撤销」，撤销走同一条路把人移出黑名单
const pendingBlocks = new Set();
async function setUserBlocked(targetUid, enabling, blockBtn = null) {
  const owner = getActiveUser()?.id;
  const key = owner + ':' + targetUid;
  const isFishBot = targetUid === CAMPUS_FISH_AI_UID;
  if (pendingBlocks.has(key)) return;
  if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) {
    if (!requireAuth('管理黑名单') || blockBtn?.disabled) return;
    pendingBlocks.add(key);
    if (blockBtn) blockBtn.disabled = true;
    const row = blockBtn?.parentElement;
    clearInlineError(row);
    try {
      await Cloud.setBlock(targetUid, enabling, owner);
      if (getActiveUser()?.id !== owner) return;
    } catch (error) {
      if (getActiveUser()?.id !== owner) return;
      const msg = `${enabling ? (isFishBot ? '没能屏蔽 AI' : '没拉黑成功') : '没移出黑名单'}：${error.message}。检查网络后再点一次`;
      // 从按钮点的写在按钮那一行下面；从提示条「撤销」来的没有按钮，还用提示条
      if (row) showInlineError(row, msg, blockBtn);
      else notifyToast(msg, 'orange');
      return;
    } finally {
      pendingBlocks.delete(key);
      if (blockBtn) blockBtn.disabled = false;
    }
  }
  if (!Array.isArray(appState.blockedUsers)) appState.blockedUsers = [];
  // 写入前已发出的轮询可能返回旧名单，不能用它覆盖本次操作。
  socialPoll.blockVersion += 1;
  appState.blockedUsers = appState.blockedUsers.filter((b) => (typeof b === 'string' ? b !== targetUid : b.id !== targetUid));
  if (!enabling) {
    notifyToast('已移出黑名单', 'green');
  } else {
    const name = blockedUserName(targetUid);
    appState.blockedUsers.push({ id: targetUid, name });
    if (isFishBot) {
      closeMentionPicker();
      if (ui.replyTarget?.isAi) cancelCommentReply();
    }
    notifyToast(isFishBot ? '已屏蔽 AI' : `已拉黑 ${name}，不再接收其动态`, 'orange', {
      undo: () => {
        if (getActiveUser()?.id === owner && isUserBlocked(targetUid)) return setUserBlocked(targetUid, false);
      },
    });
  }
  save();
  refreshCurrentTab();
  if (ui.activeSheet === 'userProfileSheet' && ui.viewingUserId === targetUid) renderUserProfileSheet(targetUid);
  if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
  if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) syncFromCloud(true);
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：打开用户主页、跳到好友列表。返回 true 表示已处理。
function handleUserClick(e) {
  const openUserEl = e.target.closest('[data-open-user]');
  if (openUserEl) {
    e.stopPropagation();
    openUserProfileSheet(openUserEl.dataset.openUser);
    return true;
  }

  if (e.target.closest('#jumpFriendsHubBtn')) {
    ui.msgTab = 'friends';
    switchTab('messages');
    $('#msgSegment').querySelectorAll('.lg-tab').forEach((b) => b.classList.toggle('active', b.dataset.msgtab === 'friends'));
    LG.syncTabGroup($('#msgSegment'));
    renderMessages();
    if (getActiveUser() && !IN_SHOWCASE) syncSocialData(true);
    return true;
  }
  return false;
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：转发链接 / 转发给好友、私信里的游戏与帖子卡片、好友申请操作。返回 true 表示已处理。
function handleForwardAndFriendClick(e) {
  const copyLinkBtn = e.target.closest('#copyForwardLinkBtn');
  if (copyLinkBtn && ui.forwardingPostId) {
    const link = publicPostUrl(ui.forwardingPostId);
    copyText(link).then((ok) => {
      if (ok) {
        fx('like');
        flipCopyButton(copyLinkBtn);
      } else {
        showCopyFallback(copyLinkBtn, link, '帖子链接');
      }
    });
    return true;
  }

  if (e.target.closest('#makeShareCardBtn') && ui.forwardingPostId) {
    openShareCard(ui.forwardingPostId);
    return true;
  }

  const forwardToBtn = e.target.closest('[data-forward-to]');
  if (forwardToBtn && ui.forwardingPostId) {
    const post = appState.posts.find((p) => p.id === ui.forwardingPostId);
    if (post) sendQuickSocialAction(forwardToBtn.dataset.forwardTo, 'post_share', post);
    return true;
  }

  const retryMessage = e.target.closest('[data-retry-message]');
  if (retryMessage) {
    const chat = appState.chats.find((item) => item.id === ui.activeChatId);
    const message = chat?.messages.find((item) => item.id === retryMessage.dataset.retryMessage);
    if (
      message?.delivery === 'failed' &&
      !retrySecondsLeft(message.retryAt || 0) &&
      (message.msgType !== 'image' || chatImageRetryable(message))
    ) {
      deliverChatMessage(chat, message);
    }
    return true;
  }
  if (e.target.closest('[data-chat-launch-game]')) {
    closeAllSheets();
    launchDuanlianGame();
    return true;
  }

  const chatPostCard = e.target.closest('[data-chat-open-post]');
  if (chatPostCard) {
    const pid = chatPostCard.dataset.chatOpenPost;
    if (appState.posts.some((p) => p.id === pid)) {
      openDetailSheet(pid);
    } else {
      notifyToast('原帖可能已删除或尚未同步', 'orange');
    }
    return true;
  }

  const friendActBtn = e.target.closest('[data-friend-action]');
  if (friendActBtn) {
    e.stopPropagation();
    if (!requireAuth('好友操作')) return true;
    const act = friendActBtn.dataset.friendAction;
    const uid = friendActBtn.dataset.uid;
    const fid = friendActBtn.dataset.fid || (getFriendshipWith(uid).row && getFriendshipWith(uid).row.id) || '';

    if (act === 'chat') {
      openChatWithUser(uid, '好友私聊');
      return true;
    }
    if (act === 'poke' || act === 'game') {
      sendQuickSocialAction(uid, act);
      return true;
    }
    if (act === 'add') {
      if (friendActBtn.disabled) return true;
      // 点下就变成「已申请」，申请在后台发；没发出去就变回来并说明原因
      morphFriendButton(friendActBtn, true);
      fx('tap');
      Cloud.sendFriendRequest(uid, '').then(async () => {
        await syncSocialData(true);
        if (getFriendshipWith(uid).relation === 'friend') notifyToast('你们已成为纸飞机好友 🎉', 'green');
      }, (err) => {
        morphFriendButton(friendActBtn, false);
        shakeElement(friendActBtn);
        notifyToast(`好友申请没有发出：${err.message || '网络不稳定，请再试一次'}`, 'orange');
      });
      return true;
    }
    if ((act === 'accept' || act === 'reject') && fid) {
      friendActBtn.disabled = true;
      Cloud.respondFriendRequest(fid, act === 'accept')
        .then(() => syncSocialData(true))
        .then(() => {
          notifyToast(act === 'accept' ? '已通过好友申请 🎉' : '已忽略该申请', act === 'accept' ? 'green' : 'blue');
        })
        .catch((err) => {
          friendActBtn.disabled = false;
          notifyToast(err.message || '操作失败', 'orange');
        });
      return true;
    }
    if (act === 'remove' && fid) {
      friendActBtn.disabled = true;
      Cloud.removeFriendship(fid)
        .then(() => syncSocialData(true))
        .then(() => notifyToast('已更新好友关系', 'blue'))
        .catch((err) => {
          friendActBtn.disabled = false;
          notifyToast(err.message || '操作失败', 'orange');
        });
      return true;
    }
    return true;
  }
  return false;
}
