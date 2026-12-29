/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 通知中心：X 风格可点开的通知汇总
 * 汇总好友申请、互动、评论点赞、公告与版本通知，已读状态与通知详情页。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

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
        actorCollege: u.college || '四校联校同学',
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
            actorCollege: u.college || '四校联校同学',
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
        .filter((m) => m.receiver_id === me.id && ['poke', 'game_invite', 'post_share'].includes(m.msg_type) && !isUserBlocked(m.sender_id))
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

  // 4A. 「回复了你」「@了你」（楼中楼和 @提及）。匿名评论只显示「匿名同学」，服务端已经抹掉了 uid
  const mentionIds = new Set();
  if (me && prefs.notifyComment !== false && Array.isArray(social.mentions)) {
    social.mentions.forEach((m) => {
      if (m.authorId && isUserBlocked(m.authorId)) return;
      mentionIds.add(m.id);
      // 同一条助答可能先从动态、后从「回复我」到达。沿用同一通知编号与已读状态。
      // 「回复我」带回来的帖子不一定含评论，所以先看作者是不是助答的固定身份（数据库只允许它写 AI 评论）
      const isAi = m.authorId === CAMPUS_FISH_AI_UID || m.post?.comments?.some((c) => c.id === m.id && c.isAi) === true;
      const nid = isAi ? `cmt_${m.postId}_${m.id}` : `mention_${m.id}`;
      const prof = !isAi && m.authorId ? resolveUserProfile(m.authorId) : null;
      const isReply = m.kind === 'reply';
      items.push({
        id: nid,
        category: 'engage',
        kind: 'comment',
        badgeBg: isReply ? 'var(--hig-blue)' : 'var(--hig-indigo)',
        badgeIcon: isReply ? '↩' : '@',
        actorId: isAi ? '' : m.authorId,
        actorName: m.author,
        actorCollege: prof ? prof.college : '',
        actorBg: m.isAnonymous ? '#AF52DE' : (prof && prof.avatar_bg) || '#007AFF',
        titleHtml: isReply
          ? `<strong>${esc(m.author)}</strong> 回复了你`
          : `<strong>${esc(m.author)}</strong> 在${m.post ? `「${postTypeLabel(m.post)}」` : '评论'}里 @了你`,
        quote: `「${m.text}」${m.post ? `\n原帖：${m.post.content}` : ''}`,
        ctaHint: '打开原帖并定位评论 ›',
        postId: m.postId,
        commentId: m.id,
        timeTs: m.createdAt,
        time: D.formatRelativeTime(m.createdAt),
        unread: !isNotifRead(nid),
      });
    });
  }

  // 4. 我的帖子收到的真实评论与点赞互动（X 风格：直接跳原帖并高亮目标评论）
  if (me) {
    const myPosts = (appState.posts || []).filter((p) => p.authorId === me.id);
    myPosts.forEach((post) => {
      if (prefs.notifyComment !== false && Array.isArray(post.comments)) {
        post.comments.forEach((c) => {
          if (c.authorId && c.authorId === me.id) return;
          if (c.authorId && isUserBlocked(c.authorId)) return;
          if (mentionIds.has(c.id)) return; // 已经作为「回复了你 / @了你」出现过
          const nid = `cmt_${post.id}_${c.id}`;
          const prof = c.authorId && !c.isAnonymous && !c.isAi ? resolveUserProfile(c.authorId) : null;
          items.push({
            id: nid,
            category: 'engage',
            kind: 'comment',
            fromMyPost: true,
            badgeBg: 'var(--hig-blue)',
            badgeIcon: '💬',
            actorId: c.isAnonymous || c.isAi ? '' : c.authorId || '',
            actorName: c.author || '同学',
            actorCollege: prof ? prof.college : '',
            actorBg: c.isAnonymous ? '#AF52DE' : (prof && prof.avatar_bg) || '#007AFF',
            titleHtml: `<strong>${esc(c.author || '同学')}</strong> 评论了你的「${postTypeLabel(post)}」`,
            quote: `「${c.text}」\n原帖：${post.content}`,
            ctaHint: '打开原帖并定位评论 ›',
            postId: post.id,
            commentId: c.id,
            timeTs: c.createdAt || post.createdAt + 1000,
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
          fromMyPost: true,
          badgeBg: 'var(--hig-pink)',
          badgeIcon: '♥',
          actorId: '',
          actorName: `${otherLikes} 位同学`,
          actorCollege: '',
          actorBg: '#FF2D55',
          titleHtml: `有 <strong>${otherLikes} 位同学</strong> 赞了你的「${postTypeLabel(post)}」`,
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
            ? `你开通的「${o.plan_name || o.plan_id}」已到账${expTxt ? `（有效期至 ${expTxt}）` : ''}：专属大模型额度、多会话扩容、深度思考、角色扮演、评论区 @蓝色大肥鱼 与专属蓝标称号现已全面解锁！`
            : `驳回原因：${o.reason || '未查到对应收款，请核对账单后重新提交'}`,
          fullText: isPaid
            ? `恭喜解锁蓝色大肥鱼订阅全部权益：\n1. 专属 DeepSeek-V4.1-Flash 大模型额度池（1000万～5亿 tok 按档位发放）\n2. 多会话扩容（3 / 5 / 8 / 12 个独立会话）\n3. 解锁中/高双档深度思考与自定义角色扮演剧场\n4. 解锁评论区 @蓝色大肥鱼 公开助答（Grok 同款）\n5. 已为你发放并自动装配「蓝色大肥鱼 · 订阅蓝标」称号（可在「头像与资料」中随时切换）${expTxt ? `\n\n当前订阅有效期至：${expTxt}` : ''}`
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
        quote: `已为你开通蓝色大肥鱼订阅权益：专属额度池 + 多会话 + 深度思考 + 角色扮演 + 评论区 @蓝色大肥鱼 + 专属蓝标称号${expTxt ? `（有效期至 ${expTxt}）` : ''}！`,
        fullText: `恭喜获得蓝色大肥鱼订阅全部权益：\n1. 专属 DeepSeek-V4.1-Flash 大模型额度池与多会话扩容\n2. 解锁中/高双档深度思考与自定义角色扮演剧场\n3. 解锁评论区 @蓝色大肥鱼 公开助答（Grok 同款）\n4. 专属 X 风格蓝标称号已发放并装配在昵称右侧${expTxt ? `\n\n有效期至：${expTxt}` : ''}`,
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
      actorCollege: '四校联校校园墙',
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
  // 回复和 @ 可能在较早的帖子里，列表里没有：用通知里带回来的那份（同样遮罩过）
  if (item.postId && !appState.posts.some((p) => p.id === item.postId)) {
    const extra = social.mentions?.find((m) => m.postId === item.postId)?.post;
    if (extra) appState.posts.push(extra);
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

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：通知筛选、标记已读、从通知跳到帖子 / 首页 / 大肥鱼 / 称号 / 订阅。返回 true 表示已处理。
function handleNotificationClick(e) {
  const nFilterBtn = e.target.closest('[data-nfilter]');
  if (nFilterBtn) {
    ui.notifFilter = nFilterBtn.dataset.nfilter;
    renderMessages();
    return true;
  }
  if (e.target.closest('#notifMarkReadInline')) {
    buildAllNotifications().forEach((n) => markNotifRead(n.id));
    updateUnreadBadge();
    renderMessages();
    fx('switch');
    notifyToast('全部通知已标为已读', 'green');
    return true;
  }
  const notifJumpPost = e.target.closest('[data-notif-jump-post]');
  if (notifJumpPost) {
    const pid = notifJumpPost.dataset.notifJumpPost;
    const cid = notifJumpPost.dataset.notifJumpCmt || '';
    openDetailSheet(pid, cid);
    return true;
  }
  if (e.target.closest('#notifGoFeedBtn')) {
    closeAllSheets();
    switchTab('feed');
    return true;
  }
  if (e.target.closest('#notifGoAiChatBtn')) {
    openAiChatSheet();
    return true;
  }
  if (e.target.closest('#notifGoBadgeBtn')) {
    openEditProfileSheet();
    return true;
  }
  if (e.target.closest('#notifGoAiSubBtn')) {
    openAiSubSheet();
    return true;
  }
  return false;
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：点开一条通知卡片。返回 true 表示已处理。
function handleNotificationCardClick(e) {
  const openNotifCard = e.target.closest('[data-open-notif]');
  if (openNotifCard && !e.target.closest('[data-friend-action]') && !e.target.closest('[data-open-user]')) {
    const nid = openNotifCard.dataset.openNotif;
    const item = buildAllNotifications().find((x) => x.id === nid);
    if (item) openNotificationItem(item);
    return true;
  }
  return false;
}
