/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 云端同步、公告与版本更新
 * 公告缓存与同步、好友 / 私信同步、云端配置、新版本提示胶囊与更新弹窗、全量同步、离线横幅。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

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

let socialRequest = 0;

// 私信页的数据变化慢，不必每 12 秒都整批拉：私信先只比编号和已读，其余按各自的间隔取。
// 点了相关按钮、开通会员、手动刷新时传 force，立刻全拉。
const SOCIAL_REFRESH_MS = {
  profiles: 2 * 60 * 1000, // 同学资料和在线状态（5 分钟内来过算在线，见 isUserOnline）
  presence: 60 * 1000, // 自己的在线心跳
  friendships: 60 * 1000,
  mentions: 60 * 1000,
  fish: 5 * 60 * 1000,
  blocks: 5 * 60 * 1000,
  orders: 5 * 60 * 1000, // 有待付款或待核对的订单时每轮都拉：到账、驳回的通知靠它
};
// messagesKey 为 null 表示这个账号还没整批拉过私信（一条私信都没有时是空字符串）
const socialPoll = { uid: '', at: {}, keys: {}, blockVersion: 0, messagesKey: null, triedProfiles: new Set() };

// 换了账号就从头来：间隔、上次内容都不沿用
function resetSocialPoll(uid) {
  if (socialPoll.uid === uid) return;
  ui.fishStatus = null;
  Object.assign(socialPoll, { uid, at: {}, keys: {}, messagesKey: null, triedProfiles: new Set() });
}

function socialDue(key, force) {
  const at = socialPoll.at[key];
  return Boolean(force || !at || Date.now() - at >= SOCIAL_REFRESH_MS[key]);
}

function messageMarksKey(rows) {
  return rows.map((m) => `${m.id}:${m.is_read ? 1 : 0}`).join(',');
}

// 和上次整批拉到的私信比：编号和已读都一样，就不再拉 260 条全文
async function loadSocialMessages(force) {
  if (!force && socialPoll.messagesKey !== null && Cloud.fetchMessageMarks) {
    const marks = await Cloud.fetchMessageMarks(260).catch(() => null);
    if (Array.isArray(marks) && messageMarksKey(marks) === socialPoll.messagesKey) return 'same';
  }
  return Cloud.fetchMessages(260).catch(() => null);
}

function mergeProfiles(rows) {
  rows.forEach((p) => {
    if (p && p.id) social.profileMap[p.id] = p;
  });
}

// 资料更新了（改昵称、换头像色），已有会话的名字跟着变，不用等下一条私信
function refreshChatPeers() {
  appState.chats.forEach((chat) => {
    const u = chat.peerId && social.profileMap[chat.peerId];
    if (!u) return;
    chat.peerName = u.nickname || chat.peerName;
    chat.peerCollege = u.college || chat.peerCollege;
    chat.avatarBg = u.avatar_bg || chat.avatarBg;
    chat.avatarText = (u.nickname || chat.peerName || '同').slice(0, 1);
  });
}

// 独立读取公开助答能力。旧库、断网或维护时不推荐点名，不阻塞首屏或私信。
async function syncFishStatus(uid) {
  if (!uid || !Cloud.fetchFishStatus || !socialDue('fish', false)) return;
  const at = socialPoll.at;
  at.fish = Date.now();
  const flags = await Cloud.fetchFishStatus().catch(() => null);
  if (at !== socialPoll.at || uid !== Cloud.getSession()?.user?.id) return;
  ui.fishStatus = flags;
  if (ui.activeSheet === 'detailSheet') syncFishReplyActions();
  if (mentionState.token) updateMentionPicker();
  if (ui.activeSheet === 'composeSheet') syncComposeAiNotice();
}

async function syncSocialData(force = false) {
  if (IN_SHOWCASE || !Cloud || !Cloud.getConfig().enabled) return;
  const request = ++socialRequest;
  const uid = Cloud.getSession()?.user?.id;
  resetSocialPoll(uid || '');
  void syncFishStatus(uid);
  try {
    let changed = false;
    if (socialDue('profiles', force)) {
      const profiles = await Cloud.fetchProfiles(80).catch(() => null);
      if (request !== socialRequest || uid !== Cloud.getSession()?.user?.id) return;
      if (Array.isArray(profiles)) {
        socialPoll.at.profiles = Date.now();
        if (profiles.length) {
          social.profiles = profiles;
          mergeProfiles(profiles);
          syncHeaderAvatar();
          changed = true;
        }
      }
    }
    const me = getActiveUser();
    if (!me) {
      social.friendships = [];
      social.messages = [];
      social.mentions = [];
      alertState.initialized = false;
      alertState.uid = '';
      updateUnreadBadge();
      return;
    }

    if (appState.preferences.showOnline !== false && socialDue('presence', force)) {
      socialPoll.at.presence = Date.now();
      Cloud.touchPresence();
    }
    const want = (key) => socialDue(key, force);
    const ordersDue = Boolean(Cloud.fetchMyPayOrders)
      && (want('orders') || (ui.ai.orders || []).some((o) => o.status === 'open'));
    const blockVersion = socialPoll.blockVersion;
    const [friendships, cloudMsgs, myPayOrders, blocks, mentions] = await Promise.all([
      want('friendships') ? Cloud.fetchFriendships().catch(() => null) : null,
      loadSocialMessages(force),
      ordersDue ? Cloud.fetchMyPayOrders().catch(() => null) : null,
      want('blocks') ? Cloud.fetchBlocks().catch(() => null) : null,
      // 楼中楼和 @：null 表示数据库还没装，undefined 是这次没拿到或还没到时间（保持原样）
      !Cloud.fetchMentions ? null : want('mentions') ? Cloud.fetchMentions().catch(() => undefined) : undefined,
    ]);
    if (request !== socialRequest || getActiveUser()?.id !== me.id) return;
    const now = Date.now();
    // 记下这次取到的时间；内容和上次不同才算有变化
    const note = (key, value) => {
      socialPoll.at[key] = now;
      const k = JSON.stringify(value);
      if (socialPoll.keys[key] === k) return;
      socialPoll.keys[key] = k;
      changed = true;
    };
    if (mentions === null) {
      if (ui.threadsReady !== false) changed = true;
      ui.threadsReady = false;
      socialPoll.at.mentions = now;
    } else if (Array.isArray(mentions)) {
      // 帖子里的私有图片每次签的地址都不同，只比提醒本身
      note('mentions', mentions.map((m) => [m.id, m.kind, m.text, m.authorId]));
      ui.threadsReady = true;
      social.mentions = mentions;
    }
    if (Array.isArray(myPayOrders)) {
      note('orders', myPayOrders);
      ui.ai.orders = myPayOrders;
    }
    if (Array.isArray(friendships)) {
      note('friendships', friendships);
      social.friendships = friendships;
    }
    if (Array.isArray(blocks) && blockVersion === socialPoll.blockVersion) {
      note('blocks', blocks);
      appState.blockedUsers = blocks.map(({ blocked_id }) => ({
        id: blocked_id, name: blockedUserName(blocked_id),
      }));
    }

    // 私信或好友里有不在最近活跃 80 人里的同学：按编号补拉一次资料，名字才不会显示成「校园同学」
    const peerIds = new Set();
    if (Array.isArray(cloudMsgs)) cloudMsgs.forEach((m) => peerIds.add(m.sender_id === me.id ? m.receiver_id : m.sender_id));
    (social.friendships || []).forEach((f) => peerIds.add(f.requester_id === me.id ? f.addressee_id : f.requester_id));
    const missing = [...peerIds].filter((id) => id && id !== me.id && !social.profileMap[id] && !socialPoll.triedProfiles.has(id));
    if (missing.length && Cloud.fetchProfilesByIds) {
      missing.forEach((id) => socialPoll.triedProfiles.add(id));
      const found = await Cloud.fetchProfilesByIds(missing).catch(() => null);
      if (request !== socialRequest || getActiveUser()?.id !== me.id) return;
      if (!Array.isArray(found)) {
        missing.forEach((id) => socialPoll.triedProfiles.delete(id)); // 没连上，下次再补
      } else if (found.length) {
        mergeProfiles(found);
        changed = true;
      }
    }

    if (Array.isArray(cloudMsgs)) {
      socialPoll.messagesKey = messageMarksKey(cloudMsgs);
      social.messages = cloudMsgs;
      D.acknowledgeSentMessages(me.id, new Set(cloudMsgs.filter((message) => message.sender_id === me.id).map((message) => message.id)));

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
          peerCollege: u.college || '四校联校同学',
          avatarBg: u.avatar_bg || '#007AFF',
          avatarText: (u.nickname || '同').slice(0, 1),
          unread,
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
        if (!mergedIds.has(old.id) && old.peerId) {
          mergedChats.push(old);
        } else {
          const current = mergedChats.find((chat) => chat.id === old.id);
          if (!current) return;
          const ids = new Set(current.messages.map((message) => message.id));
          current.messages.push(...old.messages.filter((message) => (message.delivery || message.awaitingSync) && !ids.has(message.id)));
        }
      });
      appState.chats = mergedChats;
      changed = true;
    }
    // 什么都没变：不写本地、不重画
    if (!changed) return;
    refreshChatPeers();
    save();
    detectAndAlertNewActivity(me, social.messages);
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
    const [words, rel, milestone] = await Promise.all([
      Cloud.fetchSensitiveWords ? Cloud.fetchSensitiveWords() : Promise.resolve([]),
      Cloud.fetchAppRelease ? Cloud.fetchAppRelease() : Promise.resolve(null),
      Cloud.fetchMilestoneNotice ? Cloud.fetchMilestoneNotice() : Promise.resolve(null),
    ]);
    if (words && words.length && Mod && Mod.setCustomWords) {
      Mod.setCustomWords(words);
    }
    if (milestone && typeof milestone === 'object') {
      ui.cloudMilestone = milestone;
    }
    if (rel && rel.latestVersion) {
      ui.latestRelease = rel;
      maybePromptUpdate(rel, false);
    }
    maybeShowMilestoneNotice();
  } catch {}
}

// ─── 每更新 5 个版本的应用内重要更新内容公告（Milestone What's New）─────
// 规则：每当 APP_RELEASE_SEQ 达到 5 的倍数（第 60 / 65 / 70 版……）时自动面向全体用户弹出一次汇总公告；
// 每次里程碑发布前必须提前把公告正文告示站长确认后再将 published 置为 true。
const MILESTONE_SEEN_KEY = 'campus_wall_seen_milestone_seq_v1';
const MILESTONE_ANNOUNCEMENTS = {
  60: {
    seq: 60,
    versionRange: 'v2.15 → v2.19',
    badge: '第 60 版里程碑 · 重要更新汇总',
    title: '纸飞机阶段性重大升级',
    subtitle: 'v2.15 → v2.19 近期 5 个版本核心焕新',
    published: true, // 已由站长审阅确认，第 60 版正式向全站同学自动弹出
    items: [
      { icon: '🐟', title: '蓝色大肥鱼升级 DeepSeek-V4.1-Flash & 浅深自适应', desc: '随聊轻快流畅、数理代码自动轻推理，订阅解锁中/高双档深度思考；对话页与订阅页现已随浅色/深色主题自然切换。' },
      { icon: '📣', title: '评论区 @蓝色大肥鱼 公开助答（Grok 同款）', desc: '订阅与体验卡用户在公开帖下 @蓝色大肥鱼，2～4 秒即时回复，直接从个人额度池结算。' },
      { icon: '🎭', title: '角色扮演自定义升级 + 四档全新订阅体系', desc: '8 套校园模板外，现支持自定义角色头像、关系、语气与会话改名；Plus（¥1.9 起）至 Ultra 全面解锁多会话与专属蓝标。' },
      { icon: '✨', title: '全量 UI 重塑与物理级丝滑动效', desc: '首页、个人中心、设置与小游戏卡片全面精修；新增底栏方向感知滑切、SwiftUI 物理弹簧、发帖球滚动让路与卡片双击大红心点赞。' },
      { icon: '📚', title: '四校全覆盖与个人足迹跨端同步', desc: '子华、三彩、一初、四初四校体验统一，支持个人足迹分页、云端收藏与分享链接直达原帖。' },
    ],
    footer: '感谢子华、三彩、一初、四初每一位同学的陪伴，有想法随时可在设置里反馈。',
  },
};

function getNextMilestoneSeq() {
  return APP_RELEASE_SEQ % MILESTONE_STEP === 0
    ? APP_RELEASE_SEQ
    : APP_RELEASE_SEQ + (MILESTONE_STEP - (APP_RELEASE_SEQ % MILESTONE_STEP));
}

function resolveMilestoneNotice(forPreview = false) {
  const cloud = ui.cloudMilestone;
  if (cloud && cloud.published === true && Number(cloud.seq) > 0 && Array.isArray(cloud.items) && cloud.items.length) {
    if (forPreview || (Number(cloud.seq) % MILESTONE_STEP === 0 && APP_RELEASE_SEQ >= Number(cloud.seq))) {
      return cloud;
    }
  }
  const targetSeq = getNextMilestoneSeq();
  const latestLocalKey = Object.keys(MILESTONE_ANNOUNCEMENTS)
    .map(Number)
    .filter((k) => Number.isFinite(k) && k <= APP_RELEASE_SEQ)
    .sort((a, b) => b - a)[0];
  const local =
    MILESTONE_ANNOUNCEMENTS[APP_RELEASE_SEQ] ||
    MILESTONE_ANNOUNCEMENTS[targetSeq] ||
    (forPreview && latestLocalKey ? MILESTONE_ANNOUNCEMENTS[latestLocalKey] : null);
  if (!local) return null;
  if (forPreview) return local;
  if (APP_RELEASE_SEQ % MILESTONE_STEP === 0 && local.seq === APP_RELEASE_SEQ && local.published === true) {
    return local;
  }
  return null;
}

function openMilestoneModal(notice, { preview = false } = {}) {
  const modal = $('#milestoneModal');
  if (!modal || !notice) return;
  const badgeEl = $('#milestoneModalBadge');
  const titleEl = $('#milestoneModalTitle');
  const subEl = $('#milestoneModalSub');
  const listEl = $('#milestoneModalList');
  const footEl = $('#milestoneModalFooter');
  if (badgeEl) badgeEl.textContent = preview && !notice.published ? `${notice.badge || '里程碑预告'}（第 ${notice.seq} 版生效）` : (notice.badge || `第 ${notice.seq} 版重要更新公告`);
  if (titleEl) titleEl.textContent = notice.title || '纸飞机重要更新公告';
  if (subEl) subEl.textContent = notice.subtitle || `${notice.versionRange || `v${APP_VERSION}`} · 每 5 版汇总`;
  if (listEl) {
    listEl.innerHTML = (notice.items || [])
      .map(
        (it) => `
          <div class="milestone-item">
            <span class="milestone-item-icon" aria-hidden="true">${esc(it.icon || '✨')}</span>
            <div class="milestone-item-body">
              <strong>${esc(it.title || '')}</strong>
              <p>${esc(it.desc || '')}</p>
            </div>
          </div>`
      )
      .join('');
  }
  if (footEl) {
    footEl.textContent = notice.footer || '';
    footEl.hidden = !notice.footer;
  }
  modal.dataset.seq = String(notice.seq || '');
  modal.dataset.preview = preview ? '1' : '0';
  modal.hidden = false;
  modal.classList.remove('hidden');
}

function closeMilestoneModal() {
  const modal = $('#milestoneModal');
  if (!modal) return;
  const seq = Number(modal.dataset.seq || 0);
  if (seq > 0 && modal.dataset.preview !== '1') {
    try {
      localStorage.setItem(MILESTONE_SEEN_KEY, String(seq));
    } catch {}
  }
  modal.hidden = true;
  modal.classList.add('hidden');
}

function maybeShowMilestoneNotice() {
  if (IN_SHOWCASE) return;
  // 若正在展示强更/新版本弹窗或处于登录引导页，不叠加打扰
  const updateModal = $('#updateModal');
  if (updateModal && !updateModal.hidden) return;
  if (ui.activeSheet || !getActiveUser()) return;
  const notice = resolveMilestoneNotice(false);
  if (!notice || !notice.seq) return;
  let seen = 0;
  try {
    seen = Number(localStorage.getItem(MILESTONE_SEEN_KEY) || 0);
  } catch {}
  if (seen >= Number(notice.seq)) return;
  openMilestoneModal(notice, { preview: false });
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

const ANDROID_APK_URL = 'https://github.com/lianyingxue37-coder/campus-wall-mobile/releases/latest/download/CampusWall-Android.apk';
const IOS_RELEASE_URL = 'https://github.com/lianyingxue37-coder/campus-wall-mobile/releases/latest';
const UPDATE_LINK_RE = /^https:\/\//i;

// 三个平台各走各的更新路：安卓下 APK；iPhone 安装包去发布页下 IPA（不能给 APK，也不能热更新）；
// 网页清缓存刷新。每条路都有能打开的地址，强制更新时不会卡在一个点不动的弹窗上。
function updatePlan(rel) {
  if (APP_PLATFORM === 'android') {
    return { label: '下载最新安卓安装包', url: UPDATE_LINK_RE.test(rel?.apkUrl || '') ? rel.apkUrl : ANDROID_APK_URL };
  }
  if (APP_PLATFORM === 'ios') {
    return {
      label: '去下载 iPhone 新版',
      url: UPDATE_LINK_RE.test(rel?.iosUrl || '') ? rel.iosUrl : IOS_RELEASE_URL,
      hint: 'iPhone 安装包要用 AltStore、SideStore 等自签工具重新安装。装好之前，可以先用网页版。',
      web: PUBLIC_APP_URL,
    };
  }
  return { label: '刷新到最新版', url: '' };
}

function openUpdateModal(rel) {
  const modal = $('#updateModal');
  if (!modal || !rel) return;
  const isForce = Boolean(rel.forceUpdate && rel.minVersion && compareVersions(APP_VERSION, rel.minVersion) < 0);
  const plan = updatePlan(rel);
  $('#updateModalTitle').textContent = `发现纸飞机 v${rel.latestVersion}`;
  $('#updateModalSub').textContent = `当前 v${APP_VERSION} → 最新 v${rel.latestVersion}`;
  $('#updateModalNotes').textContent = rel.notes || '包含交互动画打磨、网络加速优化与问题修复，推荐立即更新。';
  const hint = $('#updateModalHint');
  if (hint) {
    hint.textContent = plan.hint || '';
    hint.hidden = !plan.hint;
  }
  const webBtn = $('#updateWebBtn');
  if (webBtn) webBtn.hidden = !plan.web;
  const laterBtn = $('#updateLaterBtn');
  if (laterBtn) laterBtn.style.display = isForce ? 'none' : '';
  $('#updateNowBtn').textContent = plan.label;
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
  const plan = updatePlan(rel);
  if (plan.url) {
    const isForce = Boolean(rel?.forceUpdate && rel.minVersion && compareVersions(APP_VERSION, rel.minVersion) < 0);
    // 强制更新时弹窗留着：装好新版之前，回到应用还能再点一次
    if (!isForce) closeUpdateModal();
    hideUpdatePill();
    notifyToast(APP_PLATFORM === 'ios' ? '正在打开 iPhone 新版的下载页…' : '正在打开新版安装包下载…', 'blue');
    window.open(plan.url, '_blank', 'noopener');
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
      await Promise.all(keys.filter((key) => key.startsWith('campus-wall-')).map((key) => caches.delete(key)));
    }
  } catch {}
  setTimeout(() => {
    location.reload();
  }, 260);
}

let feedRequest = 0;
// 同步失败但手上有旧帖：列表照常显示；连续失败两次（或手动刷新失败）后，在列表上方写明
// 这是几点同步的内容，并给「重新同步」；同步恢复后提示自己消失（审查第 25 项）。
const FEED_SYNCED_AT_KEY = 'campus_wall_feed_synced_at_v1';

function feedSyncedAt() {
  if (ui.lastCloudSyncAt) return ui.lastCloudSyncAt;
  try {
    return Number(localStorage.getItem(FEED_SYNCED_AT_KEY)) || 0;
  } catch {
    return 0;
  }
}

function syncedAtText(ts) {
  if (!ts) return '之前';
  const d = new Date(ts);
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const clock = formatClockHHMM(ts);
  if (ts >= dayStart.getTime()) return `今天 ${clock} `;
  if (ts >= dayStart.getTime() - 86400000) return `昨天 ${clock} `;
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${clock} `;
}

// 同步状态（清单 0822）：提示条在的时候，任何一次同步（后台轮询、下拉、点底栏）都显示「正在同步…」；
// 从失败里恢复后，原地换成绿色的「已恢复同步」停 3 秒再收起，不另外弹窗
const FEED_RECOVERED_MS = 3000;

function staleNoticeWanted() {
  return !IN_SHOWCASE && appState.posts.length > 0 && ui.cloudSyncFailStreak > 0
    && (ui.cloudSyncFailStreak >= 2 || ui.cloudSyncNoticeForced);
}

function renderFeedStaleNotice() {
  const el = $('#feedStaleNotice');
  if (!el) return;
  const stale = staleNoticeWanted();
  const recovered = !stale && ui.feedRecoveredAt > 0 && Date.now() - ui.feedRecoveredAt < FEED_RECOVERED_MS;
  el.hidden = !stale && !recovered;
  el.classList.toggle('recovered', recovered);
  if (el.hidden) {
    el.innerHTML = '';
    return;
  }
  if (recovered) {
    el.innerHTML = `<span class="feed-stale-text"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>
      已恢复同步，列表是${syncedAtText(feedSyncedAt())}的最新内容</span>`;
    return;
  }
  const busy = ui.feedRetrying || ui.feedSyncing;
  const reason = navigator.onLine === false ? '现在离线' : ui.feedRetryFailed ? '还是没连上校园墙' : '没连上校园墙';
  el.innerHTML = `<span class="feed-stale-text">${reason}，下面是${syncedAtText(feedSyncedAt())}同步的内容</span>
    <button type="button" class="feed-stale-retry lg-tactile" data-retry-stale ${busy ? 'disabled' : ''}>${busy ? '正在同步…' : '重新同步'}</button>`;
}

function noteFeedRecovered() {
  const at = Date.now();
  ui.feedRecoveredAt = at;
  setTimeout(() => {
    if (ui.feedRecoveredAt !== at) return;
    ui.feedRecoveredAt = 0;
    renderFeedStaleNotice();
  }, FEED_RECOVERED_MS + 50);
}

async function retryStaleFeed() {
  if (ui.feedRetrying) return;
  ui.feedRetrying = true;
  ui.feedRetryFailed = false;
  renderFeedStaleNotice();
  if (Cloud?.resetRoutes) Cloud.resetRoutes();
  const ok = await syncFromCloud(true);
  ui.feedRetrying = false;
  ui.feedRetryFailed = !ok;
  if (!ok) ui.cloudSyncNoticeForced = true;
  renderFeedStaleNotice();
}

async function syncFromCloud(silent = false) {
  if (IN_SHOWCASE || !Cloud || !Cloud.getConfig().enabled) return false;
  const request = ++feedRequest;
  const uid = Cloud.getSession()?.user?.id;
  if (!appState.posts.length && ui.cloudSyncFailed && !ui.cloudSyncingFirst) {
    ui.cloudSyncingFirst = true;
    if (ui.activeTab === 'feed') renderFeed();
  }
  ui.feedSyncing = true;
  if (staleNoticeWanted()) renderFeedStaleNotice();
  try {
    // 用户手动刷新（不是静默同步）时私信页的数据也全拉一遍
    const [cloudPosts] = await Promise.all([Cloud.fetchPosts(), syncAnnouncement(), syncSocialData(!silent)]);
    if (request !== feedRequest || uid !== Cloud.getSession()?.user?.id) return false;
    const wasStale = staleNoticeWanted();
    ui.feedSyncing = false;
    ui.cloudSyncingFirst = false;
    ui.cloudSyncFailed = false;
    ui.lastCloudSyncAt = Date.now();
    ui.cloudSyncFailStreak = 0;
    ui.cloudSyncNoticeForced = false;
    ui.feedRetryFailed = false;
    try {
      localStorage.setItem(FEED_SYNCED_AT_KEY, String(ui.lastCloudSyncAt));
    } catch {}
    if (wasStale) noteFeedRecovered();
    renderFeedStaleNotice();
    const prevMap = new Map(appState.posts.map((p) => [p.id, p]));
    // 收藏状态、往前翻补进来的帖子怎么留，见 discovery.js
    const nextPosts = mergeCloudFeed(cloudPosts, uid || '');
    const changed = nextPosts.length !== appState.posts.length || (nextPosts[0] && appState.posts[0] && nextPosts[0].id !== appState.posts[0].id);
    // 打开 App 后第一次同步照常入场；之后后台来的新帖改为从顶部滑入或先攒着（见 live-list.js）
    if (changed && !feedCloudSyncedOnce) ui.feedAnimateNext = true;
    noteIncomingPosts(prevMap, nextPosts);
    appState.posts = nextPosts;
    save();
    refreshCurrentTab();
    // 别人给我的帖子点赞、评论是跟着动态到的，动态刷新后也查一次提醒（私信没变化时社交同步不会去查）。
    // 基线由社交同步建立；这里只查通知，不传私信，免得基线没建好时把历史未读私信当成新的
    const meNow = getActiveUser();
    if (meNow && alertState.initialized && alertState.uid === meNow.id) detectAndAlertNewActivity(meNow, []);
    tryOpenPendingDeepLink({ afterSync: true });
    // 提示条已经原地说了「已恢复同步」，就不再弹一次
    if (!silent && !wasStale) notifyToast('校园动态已同步', 'green');
    return true;
  } catch (err) {
    if (request !== feedRequest || uid !== Cloud.getSession()?.user?.id) return false;
    ui.feedSyncing = false;
    ui.cloudSyncingFirst = false;
    ui.cloudSyncFailed = true;
    ui.cloudSyncFailStreak = (ui.cloudSyncFailStreak || 0) + 1;
    if (!silent) ui.cloudSyncNoticeForced = true;
    renderFeedStaleNotice();
    if (appState.posts.length === 0) refreshCurrentTab();
    if (!silent) notifyToast(`同步失败：${err.message}`, 'orange');
    return false;
  } finally {
    // 被更新的一次同步顶掉、或中途换了账号时，也要把「正在同步…」收回来
    if (request === feedRequest && ui.feedSyncing) {
      ui.feedSyncing = false;
      renderFeedStaleNotice();
    }
  }
}

function syncOfflineBanner() {
  const el = $('#offlineBanner');
  if (!el) return;
  const isOnline = navigator.onLine !== false;
  el.hidden = isOnline;
  el.classList.toggle('hidden', isOnline);
  renderFeedStaleNotice();
}
