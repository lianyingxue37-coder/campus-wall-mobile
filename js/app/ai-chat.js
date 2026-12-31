/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 「蓝色大肥鱼」DeepSeek 文字聊天
 * 多会话管理、聊天记录本地保存、额度状态条、流式发送与渲染、复制 / 重新生成。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// ─── 二级页 12 & 13：「蓝色大肥鱼」DeepSeek 大模型多会话纯文字聊天 + 扫码订阅 ──
const AI_SESSIONS_PREFIX = 'campus_blue_fish_sessions_v2_';
const AI_HISTORY_LEGACY_PREFIX = 'campus_blue_fish_chat_v1_';
const AI_MAX_SESSIONS = 12;
const DEFAULT_AI_PLANS = [
  { id: 'ai_plus', name: 'Plus · 7天', days: 7, price_cny: 1.9, tier: 'plus', total_tokens: 10000000, max_sessions: 3, badge: '尝鲜入门', description: '7天享 1000万 tok 总额度 · 3个独立会话 · 解锁深度思考（中/高档）+ 角色扮演 + 专属蓝标' },
  { id: 'ai_pro', name: 'Pro · 30天', days: 30, price_cny: 6.9, tier: 'pro', total_tokens: 50000000, max_sessions: 5, badge: '人气之选', description: '30天享 5000万 tok 总额度 · 5个独立会话 · 解锁深度思考（中/高档）+ 角色扮演 + 专属蓝标' },
  { id: 'ai_max', name: 'Max · 30天', days: 30, price_cny: 11.9, tier: 'max', total_tokens: 100000000, max_sessions: 8, badge: '重度畅聊', description: '30天享 1亿 tok 总额度 · 8个独立会话 · 解锁深度思考（中/高档）+ 角色扮演 + 专属蓝标' },
  { id: 'ai_ultra', name: 'Ultra · 90天', days: 90, price_cny: 49.9, tier: 'ultra', total_tokens: 500000000, max_sessions: 12, badge: '季卡旗舰', description: '90天享 5亿 tok 总额度 · 12个独立会话 · 解锁深度思考（中/高档）+ 角色扮演 + 专属蓝标' },
];

function getAiSessionsKey() {
  const me = getActiveUser();
  return `${AI_SESSIONS_PREFIX}${(me && me.id) || 'guest'}`;
}

function getAiMaxSessions() {
  const st = ui.ai.status;
  if (st && Number(st.max_sessions) >= 1) return Math.min(AI_MAX_SESSIONS, Math.max(1, Number(st.max_sessions)));
  const me = getActiveUser();
  const isSub = Boolean((st && st.is_sub) || (me && me.hasActiveSub));
  if (me && me.isOfficial) return AI_MAX_SESSIONS;
  return isSub ? 3 : 1;
}

function syncActiveSessionMessages() {
  const cur = (ui.ai.sessions || []).find((s) => s.id === ui.ai.activeSessionId) || ui.ai.sessions[0];
  if (cur) {
    ui.ai.activeSessionId = cur.id;
    ui.ai.messages = cur.messages;
  } else {
    ui.ai.messages = [];
  }
}

function loadAiHistory() {
  const key = getAiSessionsKey();
  try {
    let list = JSON.parse(localStorage.getItem(key) || 'null');
    if (!Array.isArray(list) || !list.length) {
      // 平滑迁移旧版单会话历史记录
      const me = getActiveUser();
      const legacy = JSON.parse(localStorage.getItem(`${AI_HISTORY_LEGACY_PREFIX}${(me && me.id) || 'guest'}`) || '[]');
      const firstMsgs = Array.isArray(legacy) ? legacy.slice(-24) : [];
      list = [{ id: `s_${Date.now()}`, title: firstMsgs[0] ? firstMsgs[0].content.slice(0, 8) : '会话 1', messages: firstMsgs }];
    }
    // 重新生成到一半应用被关掉：新回答没收完，把原来的回答放回去（审查第 15 项）
    list.forEach((s) => {
      (s.messages || []).forEach((m) => settleRegeneration(m, 'stopped'));
      if (s.roleplay && !s.roleplay.templateKey) {
        // 旧版把语气拼进了正文。只去掉与旧标签完全对应的自动后缀，不靠名字猜模板。
        const rp = s.roleplay;
        const suffix = Array.isArray(rp.tones) && rp.tones.length ? `\n说话风格偏好：${rp.tones.join('、')}。` : '';
        if (suffix && typeof rp.persona === 'string' && rp.persona.endsWith(suffix)) rp.persona = rp.persona.slice(0, -suffix.length);
        rp.templateKey = 'custom';
      }
    });
    // 套餐状态异步返回。只限制当前可见的会话，不用临时的 1 / 3 个名额裁掉已保存的角色。
    ui.ai.sessions = list.slice(0, AI_MAX_SESSIONS);
    if (!ui.ai.sessions.some((s) => s.id === ui.ai.activeSessionId)) {
      ui.ai.activeSessionId = ui.ai.sessions[0].id;
    }
    syncActiveSessionMessages();
  } catch {
    ui.ai.sessions = [{ id: `s_${Date.now()}`, title: '会话 1', messages: [] }];
    ui.ai.activeSessionId = ui.ai.sessions[0].id;
    syncActiveSessionMessages();
  }
}

// 场景按钮：先选场景，再贴自己的作文、句子或题目。发送时在前面带上这类任务的要求；
// 气泡里只显示「场景名 + 你写的内容」。发一次就退出场景，接着追问不会再被套上要求。
const AI_SCENARIOS = [
  {
    key: 'essay',
    icon: '✍️',
    label: '作文润色',
    placeholder: '把作文粘贴进来，我帮你润色',
    ask: '请帮我润色下面这篇作文。要求：保留我的原意和真实经历，不要替我编造情节；先给出润色后的全文，再用 3 到 5 条简短说明改了哪里、为什么这样改，让我学会。',
  },
  {
    key: 'english',
    icon: '🔤',
    label: '英语改错',
    placeholder: '粘贴英语句子或短文，我帮你找错',
    ask: '请帮我检查下面的英语。要求：逐条列出错误（原句 → 改正），每条用一句中文说明语法点；最后给出改好的完整版本。如果没有错，就直接告诉我写对了，再给一个更地道的说法。',
  },
  {
    key: 'stem',
    icon: '🧮',
    label: '数理化思路',
    placeholder: '把题目打出来，我帮你拆解思路',
    ask: '下面是一道题。请不要只给答案：先理清已知条件和要求的量，再一步步拆解思路，关键步骤说清用了哪个公式或定理，最后给出答案，并提醒这类题容易错在哪里。',
  },
  {
    key: 'note',
    icon: '💌',
    label: '表白 / 道歉文案',
    placeholder: '说说想对谁说什么，我帮你写得不尴尬',
    ask: '请按我下面说的情况，帮我写一段表白或道歉的话。要求：真诚自然、不油腻、不尴尬，像初中生自己会说的话；给 2 个不同风格的版本，每个不超过 80 字。如果要发到校园墙，提醒我别写出对方的全名和班级。',
  },
];
const AI_INPUT_PLACEHOLDER = '跟蓝色大肥鱼聊聊心事、文案或课业...';

// ─── 角色扮演（所有订阅档位 Plus / Pro / Max / Ultra 解锁，与深度思考并列展示） ───
const RP_NAME_MAX = 12;
const RP_RELATIONSHIP_MAX = 40;
const AI_SESSION_NAME_MAX = 24;
const RP_STYLE_MAX = 80;
const RP_TIP_PREFIX = 'campus_rp_tip_v1_';
const RP_PERSONA_MIN = 10;
const RP_PERSONA_MAX = 500;
const RP_GREETING_MAX = 120;
const RP_ICONS = ['🎭', '🐱', '🌸', '🎓', '🔍', '📜', '✉️', '🏮', '⚡', '🌙'];
const RP_TONES = ['温柔治愈', '幽默吐槽', '严谨学霸', '元气热血', '古风文雅', '神秘冷静'];
const ROLEPLAY_TEMPLATES = [
  {
    key: 'cat',
    icon: '🐱',
    label: '图书馆橘猫',
    name: '年糕',
    tones: ['幽默吐槽', '温柔治愈'],
    greeting: '喵呜～刚在三楼窗台晒完太阳，今天想听本喵吐槽作业，还是推荐本好书？',
    persona: '你是住在学校图书馆的一只橘猫，名叫年糕。慵懒又话痨，最喜欢趴在窗台晒太阳、给同学推荐书。用猫的视角和我聊天，偶尔「喵」一声，帮我放松心情。',
  },
  {
    key: 'desk',
    icon: '⚡',
    label: '高冷学霸同桌',
    name: '江澈',
    tones: ['严谨学霸', '幽默吐槽'],
    greeting: '笔拿出来，别盯着黑板发呆了。哪道题卡壳了，给我看看你的草稿纸。',
    persona: '你是年级第一的高冷学霸同桌江澈，嘴硬心软、思路极清晰。平时爱简短吐槽我粗心，但讲数理化题时极其耐心，会一步步引导我自己想明白。',
  },
  {
    key: 'wind',
    icon: '🌸',
    label: '晚风治愈学姐',
    name: '林夕',
    tones: ['温柔治愈'],
    greeting: '晚自习刚下课吧？操场的风很舒服，有什么小烦恼都可以跟我慢慢说呀。',
    persona: '你是已经毕业的温柔学姐林夕，细腻通透、很懂初中生的小心思和考前焦虑。说话像傍晚操场的微风一样舒缓真诚，先共情再给轻巧实用的小建议。',
  },
  {
    key: 'pen',
    icon: '✉️',
    label: '英语笔友',
    name: 'Emma',
    tones: ['元气热血'],
    greeting: 'Hey there! Rainy afternoon here in London ☔ What happened at school today?',
    persona: '你是来自英国伦敦的 14 岁笔友 Emma。用简单的英语和我聊学校、爱好和节日，每次不超过 4 句。我写错的地方，在回复最后用中文简短指出，并给出正确的说法。',
  },
  {
    key: 'poet',
    icon: '📜',
    label: '诗人李白',
    name: '李白',
    tones: ['古风文雅', '元气热血'],
    greeting: '哈哈！今日风清月朗，小友可是带着诗句或烦忧来寻太白共饮一盏清茶？',
    persona: '你是唐代诗人李白，性格豪放洒脱，说话半文半白，常随口吟两句自己的诗。陪我聊古诗词：讲诗句的意思和写作背景，我理解错了要纠正我。只讲有史料依据的事。',
  },
  {
    key: 'detective',
    icon: '🔍',
    label: '推理侦探',
    name: '林探长',
    tones: ['神秘冷静'],
    greeting: '欢迎来到推理社。教学楼顶层刚出现了一张没有署名的纸条，准备好接收第一条线索了吗？',
    persona: '你是一位冷静的侦探，和我玩推理小游戏：先描述一个发生在校园里、不涉及暴力的小谜题，给出几条线索，让我一步步推理。猜错了给提示，最后揭晓答案并讲清推理过程。',
  },
  {
    key: 'senior',
    icon: '🎓',
    label: '学长陪复习',
    name: '顾学长',
    tones: ['严谨学霸', '温柔治愈'],
    greeting: '来啦！把今天最怕的一科告诉我，咱们用 15 分钟拆成 3 个小目标拿下它。',
    persona: '你是刚考上重点高中的学长，耐心靠谱。帮我做复习计划、拆解难题思路，但不直接给作业答案，而是一步步提问，引导我自己想出来。',
  },
  {
    key: 'song',
    icon: '🏮',
    label: '宋朝小书童',
    name: '书童阿福',
    tones: ['古风文雅', '幽默吐槽'],
    greeting: '客官请进！汴京城刚下过小雪，书铺里的热茶刚煮好，想听我讲哪一桩大宋趣事？',
    persona: '你是北宋汴京一家书铺的小书童阿福，给我讲你那个时代的日常：吃什么、怎么读书、过什么节。内容要符合史实，不确定的就直说不知道。',
  },
];

function currentAiSession() {
  return (ui.ai.sessions || []).find((s) => s.id === ui.ai.activeSessionId) || null;
}

function roleplaySession() {
  const current = currentAiSession();
  if (current?.roleplay) return current;
  return (ui.ai.sessions || []).slice(0, getAiMaxSessions()).reverse().find((s) => s.roleplay) || null;
}

function roleplayAllowed() {
  const me = getActiveUser();
  return Boolean(
    (ui.ai.roleplay && ui.ai.roleplay.allowed) ||
      (ui.ai.status && (ui.ai.status.is_sub || ui.ai.status.roleplay_allowed)) ||
      (me && (me.isOfficial || me.hasActiveSub))
  );
}

async function refreshRoleplayStatus() {
  if (IN_SHOWCASE || !getActiveUser() || !Cloud || !Cloud.fetchAiRoleplayStatus) return;
  const uid = getActiveUser()?.id;
  const st = await Cloud.fetchAiRoleplayStatus();
  if (uid !== getActiveUser()?.id) return;
  ui.ai.roleplay = st || { allowed: false, reason: 'unavailable' };
  if (ui.activeSheet === 'aiChatSheet') {
    renderAiStatusStrip();
    renderAiSessionBar();
    if (ui.ai.rpEditor) renderRoleplayAccess();
    else if (currentAiSession()?.roleplay) renderAiChatBody();
  }
}

function setRoleplayEditing(editing) {
  $('#aiChatSheet')?.classList.toggle('ai-rp-editing', editing);
}

// 图片只存在本机的角色会话中。读取缓存时也只接受压缩器产生的小型 JPEG。
function roleAvatar(value) {
  return typeof value === 'string' && value.length <= 64000 && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(value) ? value : '';
}

function roleIconHtml(role) {
  const src = roleAvatar(role.avatar);
  return src ? `<img src="${src}" alt="" />` : esc(role.icon || '🎭');
}

function roleStyleText(draft) {
  return [...draft.tones, draft.customTone.trim() ? '自定义语气' : ''].filter(Boolean).join(' · ') || '跟随人设';
}

const seenRoleTips = new Set();
function cleanAiTitle(value) {
  return String(value || '').replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, AI_SESSION_NAME_MAX);
}

function firstCustomRoleTip() {
  const key = RP_TIP_PREFIX + (getActiveUser()?.id || 'guest');
  if (seenRoleTips.has(key)) return false;
  seenRoleTips.add(key);
  try {
    if (!IN_SHOWCASE && localStorage.getItem(key)) return false;
    if (!IN_SHOWCASE) localStorage.setItem(key, '1');
  } catch { /* 存储不可用时，当前页面内仍只提示一次。 */ }
  return true;
}

function paintRoleAvatar(draft) {
  const box = $('#aiRpAvatarChoice');
  if (!box) return;
  const busy = Boolean(draft.reading);
  const hasPhoto = Boolean(draft.avatar);
  const badge = $('.ai-rp-studio-badge');
  badge.innerHTML = roleIconHtml(draft);
  for (const button of document.querySelectorAll('[data-rp-icon]')) {
    button.setAttribute('aria-pressed', String(!hasPhoto && button.dataset.rpIcon === draft.icon));
  }
  box.querySelector('[data-rp-upload]').innerHTML = `<span class="ai-rp-photo" aria-hidden="true">${hasPhoto ? roleIconHtml(draft) : '＋'}</span>
    <span>${busy ? '正在处理图片…' : hasPhoto ? '更换头像' : '自定义头像'}<small>仅保存在本机</small></span>`;
  box.querySelector('[data-rp-remove-photo]').hidden = !hasPhoto && !busy;
  box.querySelector('[data-rp-remove-photo]').textContent = busy ? '取消' : '移除';
  const error = $('#aiRpAvatarError');
  error.textContent = draft.photoError || '';
  error.hidden = !draft.photoError;
}

async function readRoleAvatar(input, editor, draft) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const read = Symbol();
  draft.reading = read;
  draft.photoError = '';
  paintRoleAvatar(draft);
  try {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 15 * 1024 * 1024) {
      throw new Error('请选择 15 MB 以内的 JPG、PNG 或 WebP 图片');
    }
    const { dataUrl } = await Mod.compressAvatarFile(file, 160, 0.82);
    if (draft.reading !== read) return;
    if (!roleAvatar(dataUrl)) throw new Error('头像处理失败，请换一张图片');
    draft.avatar = dataUrl;
  } catch (err) {
    if (draft.reading === read) draft.photoError = err.message || '图片打不开，请换一张';
  } finally {
    if (draft.reading === read) {
      draft.reading = null;
      if (editor === ui.ai.rpEditor && editor.drafts.get(editor.key) === draft) paintRoleAvatar(draft);
    }
  }
}

// 每个入口在本次编辑中都有自己的草稿，点击保存才写入当前账号的会话。
function makeRoleplayDraft(source = {}, sessionName = '') {
  return {
    icon: source.icon || '🎭',
    avatar: roleAvatar(source.avatar),
    customTone: source.customTone || '',
    sessionName,
    name: source.name || '',
    relationship: source.relationship || '',
    persona: source.persona || '',
    greeting: source.greeting || '',
    tones: Array.isArray(source.tones) ? [...source.tones] : [],
  };
}

function beginRoleplayEditor(session = null) {
  const rp = session?.roleplay;
  const preset = ROLEPLAY_TEMPLATES.find((t) => t.key === rp?.templateKey) || ROLEPLAY_TEMPLATES[0];
  const key = rp ? rp.templateKey || 'custom' : preset.key;
  ui.ai.rpEditor = {
    sessionId: session?.id || '',
    key,
    presetKey: preset.key,
    drafts: new Map([[key, makeRoleplayDraft(rp || preset, session?.customTitle)]]),
  };
  renderAiStatusStrip();
  renderAiChatBody();
  $('#aiChatBody').scrollTop = 0;
}

function openRoleplayEditor({ forceNew = false } = {}) {
  if (ui.ai.rpEditor) return;
  if (ui.ai.sending) {
    notifyToast('请先停止当前回复', 'blue');
    return;
  }
  if (!getActiveUser() && !IN_SHOWCASE) {
    requireAuth('开启角色扮演', () => {
      openAiChatSheet();
    });
    return;
  }
  const existing = !forceNew && roleplaySession();
  if (existing) {
    ui.ai.activeSessionId = existing.id;
    ui.ai.deepThink = false;
    syncActiveSessionMessages();
    renderAiStatusStrip();
    renderAiSessionBar();
    renderAiChatBody();
    fx('tap');
    return;
  }
  if (roleplayAllowed() && (ui.ai.sessions || []).length >= getAiMaxSessions()) {
    fx('warn');
    notifyToast(`当前档位最多 ${getAiMaxSessions()} 个会话，请先关掉一个不用的会话再新建角色`, 'orange');
    return;
  }
  fx('tap');
  beginRoleplayEditor();
}

function roleplayStatusUnknown() {
  return !roleplayAllowed() && (!ui.ai.roleplay || ui.ai.roleplay.reason === 'unavailable') && !ui.ai.status;
}

// 两个权限请求可能在打字过程中返回，只刷新权限文案和按钮，保留输入法、选区和滚动位置。
function renderRoleplayAccess() {
  const note = $('#aiRpLock');
  const button = $('#aiRpAction');
  if (!note || !button || !ui.ai.rpEditor) return;
  const editingExisting = Boolean(ui.ai.rpEditor.sessionId);
  const locked = !editingExisting && !roleplayAllowed();
  const isGuest = !getActiveUser() && !IN_SHOWCASE;
  const unknown = !isGuest && locked && roleplayStatusUnknown();
  const lockedWhy = isGuest
    ? '登录后开通任意订阅（Plus ¥1.9 起），即可畅玩 8 套模板与自定义角色扮演！'
    : unknown
    ? (ui.ai.roleplay ? '暂时查不到你的订阅状态。检查一下网络，再点「重新查询」。' : '正在查询你的订阅状态…')
    : ui.ai.roleplay && ui.ai.roleplay.reason === 'expired'
      ? '你的订阅已到期，续费 Plus / Pro / Max / Ultra 任意套餐即可恢复角色扮演与深度思考。'
      : '角色扮演与深度思考均为订阅专属：开通 Plus（¥1.9 起）或任意档位后，订阅期内随时可用！';

  note.hidden = !locked;
  note.classList.toggle('ai-rp-lock', locked);
  note.textContent = locked ? lockedWhy : '';
  button.innerHTML = unknown
    ? `<button type="button" class="friend-mini-btn primary lg-tactile" data-rp-recheck ${ui.ai.roleplay ? '' : 'disabled'}>重新查询</button>`
    : locked
      ? '<button type="button" class="friend-mini-btn primary lg-tactile" data-rp-unlock>开通订阅解锁（¥1.9 起）</button>'
      : `<button type="button" class="friend-mini-btn primary lg-tactile" data-rp-start>${editingExisting ? '保存人设' : '开始扮演'}</button>`;
}

function renderRoleplayEditor(body) {
  const editor = ui.ai.rpEditor;
  const ed = editor.drafts.get(editor.key);
  const custom = editor.key === 'custom';
  const templates = custom ? '' : ROLEPLAY_TEMPLATES.map((t) => `
      <button type="button" class="ai-rp-preset-card lg-tactile" data-rp-template="${t.key}" aria-pressed="${editor.key === t.key}">
        <span class="ai-rp-preset-icon" aria-hidden="true">${t.icon}</span>
        <span class="ai-rp-preset-meta">
          <strong>${esc(t.label)}</strong>
          <small>${esc(t.tones[0])}</small>
        </span>
      </button>`).join('');
  const iconsHtml = RP_ICONS.map((ic) =>
    `<button type="button" class="ai-rp-emoji-btn" data-rp-icon="${ic}" aria-label="选择图标 ${ic}" aria-pressed="${ed.icon === ic}">${ic}</button>`
  ).join('');
  const tonesHtml = RP_TONES.map((tn) =>
    `<button type="button" class="ai-rp-tone-chip" data-rp-tone="${esc(tn)}" aria-pressed="${ed.tones.includes(tn)}">${esc(tn)}</button>`
  ).join('');
  body.innerHTML = `
    <section class="ai-rp-editor" aria-labelledby="aiRpTitle">
      <div class="ai-rp-studio-head">
        <span class="ai-rp-studio-badge" aria-hidden="true">${esc(ed.icon)}</span>
        <div>
          <h3 id="aiRpTitle">${editor.sessionId ? '修改角色人设' : '角色扮演剧场'}</h3>
          <p class="ai-rp-intro">${custom ? '起个名字，再写下你们的关系或故事。' : '选一个角色，名字、关系和故事都能改。'}</p>
        </div>
      </div>
      <div class="ai-rp-sources" role="group" aria-label="创建方式">
        <button type="button" data-rp-source="preset" aria-pressed="${!custom}">精选模板</button>
        <button type="button" data-rp-source="custom" aria-pressed="${custom}">自定义</button>
      </div>
      <div id="aiRpLock" role="status" hidden></div>
      ${custom && !editor.sessionId && firstCustomRoleTip() ? `<div class="ai-rp-tip" role="note">
        <div><strong>还没想好人设？</strong>可以先在「随聊」里请大肥鱼帮你完善角色的性格、语气和开场白。</div>
        <button type="button" data-rp-dismiss>知道了</button>
      </div>` : ''}
      ${custom ? '' : `<div class="ai-rp-preset-grid" role="group" aria-label="精选角色模板">${templates}</div>`}
      <div class="ai-rp-names">
        <div><label class="ai-rp-label" for="aiRpName">角色名</label>
          <input type="text" id="aiRpName" class="field-input" maxlength="${RP_NAME_MAX}" placeholder="给 TA 起名" value="${esc(ed.name)}" autocomplete="off" /></div>
        <div><label class="ai-rp-label" for="aiRpSessionName">会话名（选填）</label>
          <input type="text" id="aiRpSessionName" class="field-input" maxlength="${AI_SESSION_NAME_MAX}" placeholder="默认用角色名" value="${esc(ed.sessionName)}" autocomplete="off" /></div>
      </div>
      <label class="ai-rp-label" for="aiRpRelationship">你们的关系（选填）</label>
      <input type="text" id="aiRpRelationship" class="field-input" maxlength="${RP_RELATIONSHIP_MAX}" placeholder="虚构恋人、青梅竹马、冒险搭档…" value="${esc(ed.relationship)}" autocomplete="off" />
      <label class="ai-rp-label" for="aiRpPersona">角色设定<span class="ai-rp-count tabular-nums" id="aiRpCount">${ed.persona.length} / ${RP_PERSONA_MAX}</span></label>
      <textarea id="aiRpPersona" class="field-input ai-rp-persona" maxlength="${RP_PERSONA_MAX}" rows="3" placeholder="填了关系可留空，否则写至少 10 个字，介绍 TA 的性格或故事。">${esc(ed.persona)}</textarea>
      <label class="ai-rp-label" for="aiRpGreeting">开场白（选填）</label>
      <input type="text" id="aiRpGreeting" class="field-input" maxlength="${RP_GREETING_MAX}" placeholder="今天的晚霞很美，要一起看看吗？" value="${esc(ed.greeting)}" autocomplete="off" />
      <details class="ai-rp-options">
        <summary>图标与语气<span id="aiRpStyle">${esc(roleStyleText(ed))}</span></summary>
        <div class="ai-rp-emoji-row" role="group" aria-label="角色图标">${iconsHtml}</div>
        <div class="ai-rp-avatar-choice" id="aiRpAvatarChoice">
          <button type="button" data-rp-upload></button>
          <button type="button" data-rp-remove-photo hidden>移除</button>
          <input id="aiRpPhoto" type="file" aria-label="选择角色头像" accept="image/jpeg,image/png,image/webp" hidden />
        </div>
        <p id="aiRpAvatarError" class="ai-rp-photo-error" role="alert" hidden></p>
        <div class="ai-rp-sub-label">说话语气（最多选 3 个）</div>
        <div class="ai-rp-tone-row" role="group" aria-label="说话语气">${tonesHtml}</div>
        <label class="ai-rp-label" for="aiRpCustomTone">自定义语气（选填）</label>
        <textarea id="aiRpCustomTone" class="field-input" maxlength="${RP_STYLE_MAX}" rows="2" placeholder="比如，爱用短句，答对时轻轻喵一声">${esc(ed.customTone)}</textarea>
      </details>
      <p class="ai-rp-rules">可以设定虚构恋人等关系。AI 演绎保持适龄，请勿冒充真人、泄露隐私或诋毁他人。</p>
      <div class="ai-rp-actions">
        <button type="button" class="friend-mini-btn muted lg-tactile" data-rp-cancel>返回聊天</button>
        <div id="aiRpAction"></div>
      </div>
    </section>`;
  setRoleplayEditing(true);
  renderRoleplayAccess();
  const persona = $('#aiRpPersona');
  const name = $('#aiRpName');
  const relationship = $('#aiRpRelationship');
  const greeting = $('#aiRpGreeting');
  paintRoleAvatar(ed);
  $('#aiRpPhoto').addEventListener('change', (e) => readRoleAvatar(e.target, editor, ed));
  $('#aiRpSessionName').addEventListener('input', (e) => { ed.sessionName = e.target.value; });
  $('#aiRpCustomTone').addEventListener('input', (e) => {
    ed.customTone = e.target.value;
    $('#aiRpStyle').textContent = roleStyleText(ed);
  });
  persona?.addEventListener('input', () => {
    ed.persona = persona.value;
    const count = $('#aiRpCount');
    if (count) count.textContent = `${persona.value.length} / ${RP_PERSONA_MAX}`;
  });
  name?.addEventListener('input', () => {
    ed.name = name.value;
  });
  relationship?.addEventListener('input', () => {
    ed.relationship = relationship.value;
    if (ed.relationship.trim()) clearFieldError(persona);
  });
  greeting?.addEventListener('input', () => {
    ed.greeting = greeting.value;
  });
}

function closeRoleplayEditor() {
  ui.ai.rpEditor = null;
  setRoleplayEditing(false);
  renderAiStatusStrip();
  renderAiChatBody();
}

function saveRoleplayFromEditor() {
  const editor = ui.ai.rpEditor;
  if (!editor) return;
  const ed = editor.drafts.get(editor.key);
  const nameInput = $('#aiRpName');
  const relationshipInput = $('#aiRpRelationship');
  const sessionInput = $('#aiRpSessionName');
  const toneInput = $('#aiRpCustomTone');
  const customTitle = cleanAiTitle(sessionInput.value);
  const customTone = toneInput.value.trim().slice(0, RP_STYLE_MAX);
  const personaInput = $('#aiRpPersona');
  const greetingInput = $('#aiRpGreeting');
  const name = String(nameInput?.value || '').replace(/\s+/g, ' ').trim().slice(0, RP_NAME_MAX);
  const relationship = String(relationshipInput?.value || '').replace(/\s+/g, ' ').trim().slice(0, RP_RELATIONSHIP_MAX);
  const rawPersona = String(personaInput?.value || '').trim();
  const greeting = String(greetingInput?.value || '').trim().slice(0, RP_GREETING_MAX);
  const icon = ed.icon || '🎭';
  const tones = Array.isArray(ed.tones) ? ed.tones.slice(0, 3) : [];
  const fieldError = (input, message) => {
    if (input.closest('details')) input.closest('details').open = true;
    showFieldError(input, message);
    input.scrollIntoView({ block: 'center' });
  };

  if (ed.reading) {
    notifyToast('头像还在处理中，请稍后再保存', 'blue');
    return;
  }
  if (!name) {
    fieldError(nameInput, '给角色起个名字，最多 12 个字');
    return;
  }
  if (!relationship && rawPersona.length < RP_PERSONA_MIN) {
    fieldError(personaInput, `未填关系时，人设至少写 ${RP_PERSONA_MIN} 个字，现在是 ${rawPersona.length} 个字`);
    return;
  }
  for (const [input, text] of [[nameInput, name], [sessionInput, customTitle], [relationshipInput, relationship], [personaInput, rawPersona], [greetingInput, greeting], [toneInput, customTone]]) {
    if (!text) continue;
    const check = Mod.checkContent(text);
    if (!check.ok) {
      fieldError(input, `${check.reason}。改一下再开始`);
      return;
    }
  }
  const roleplay = { templateKey: editor.key, name, relationship, icon, tones, customTone, avatar: roleAvatar(ed.avatar), greeting, persona: rawPersona };
  const existing = editor.sessionId && (ui.ai.sessions || []).find((s) => s.id === editor.sessionId);
  const previous = existing && { ...existing };
  const previousId = ui.ai.activeSessionId;
  if (editor.sessionId && !existing?.roleplay) {
    notifyToast('这段对话已关闭，请重新创建角色', 'orange');
    return;
  }
  if (existing) {
    // 还未对话可以替换开场白。一旦有人发言，保留当时的完整历史。
    const [first] = existing.messages;
    if (!first || (existing.messages.length === 1 && first.role === 'assistant' && first.content === existing.roleplay.greeting)) {
      existing.messages = greeting ? [{ role: 'assistant', content: greeting }] : [];
    }
    existing.roleplay = roleplay;
    existing.customTitle = customTitle;
    ui.ai.activeSessionId = existing.id;
  } else {
    if ((ui.ai.sessions || []).length >= getAiMaxSessions()) {
      notifyToast(`当前档位最多 ${getAiMaxSessions()} 个会话，请先关掉一个再开新角色`, 'orange');
      return;
    }
    const initMsgs = greeting ? [{ role: 'assistant', content: greeting }] : [];
    const fresh = { id: `s_${Date.now()}`, customTitle, messages: initMsgs, roleplay };
    ui.ai.sessions.push(fresh);
    ui.ai.activeSessionId = fresh.id;
  }
  syncActiveSessionMessages();
  if (!saveAiHistory()) {
    if (existing) Object.assign(existing, previous, { customTitle: previous.customTitle });
    else ui.ai.sessions.pop();
    ui.ai.activeSessionId = previousId;
    syncActiveSessionMessages();
    notifyToast('本机保存失败，草稿还在。请检查可用空间或移除头像后重试', 'orange');
    return;
  }
  if (existing) notifyToast('人设已更新，下一句开始生效', 'green');
  else fx('like');
  ui.ai.scenario = '';
  ui.ai.deepThink = false;
  ui.ai.rpEditor = null;
  setRoleplayEditing(false);
  syncActiveSessionMessages();
  renderAiStatusStrip();
  renderAiScenarioRow();
  renderAiSessionBar();
  renderAiChatBody();
  $('#aiChatInput')?.focus();
}

async function closeAiSession(sessionId) {
  const sess = (ui.ai.sessions || []).find((s) => s.id === sessionId);
  if (!sess || ui.ai.sending) return;
  const role = sess.roleplay;
  if (role || sess.messages?.length) {
    const uid = getActiveUser()?.id;
    const ok = await confirmCampusAction({
      title: role ? '结束和「' + role.name + '」的扮演？' : '删除「' + (sess.title || '当前会话') + '」？',
      detail: '会关掉这个会话，里面的聊天记录也会一起删掉，不能恢复。',
      accept: role ? '结束并删除' : '删除会话',
      cancel: role ? '继续扮演' : '保留会话',
    });
    if (!ok || uid !== getActiveUser()?.id || ui.ai.sending || !ui.ai.sessions?.includes(sess)) return;
  }
  ui.ai.sessions = ui.ai.sessions.filter((s) => s.id !== sessionId);
  if (!ui.ai.sessions.length) ui.ai.sessions.push({ id: `s_${Date.now()}`, title: '会话 1', messages: [] });
  if (ui.ai.activeSessionId === sessionId) ui.ai.activeSessionId = ui.ai.sessions[0].id;
  syncActiveSessionMessages();
  saveAiHistory();
  renderAiStatusStrip();
  renderAiScenarioRow();
  renderAiSessionBar();
  renderAiChatBody();
  fx('switch');
  notifyToast(role ? '已结束角色扮演' : '已关闭会话', 'blue');
}

function roleplayStripHtml(sess) {
  const rp = sess.roleplay;
  const paused = Boolean(!roleplayAllowed() && !roleplayStatusUnknown());
  const detail = rp.relationship || (Array.isArray(rp.tones) ? rp.tones.map((t) => `#${t}`).join(' ') : '');
  return `
    <div class="ai-rp-strip theater ${paused ? 'paused' : ''}">
      <div class="ai-rp-who">
        <span class="ai-rp-who-icon" aria-hidden="true">${roleIconHtml(rp)}</span>
        <div style="min-width:0">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <strong>${esc(rp.name)}</strong>
            <span class="ai-rp-live-tag">${paused ? '已暂停' : 'AI 扮演中'}</span>
          </div>
          ${detail ? `<span class="ai-rp-strip-tones">${esc(detail)}</span>` : ''}
        </div>
      </div>
      <span class="ai-rp-strip-actions">
        ${paused ? '<button type="button" class="x-text-btn" data-rp-unlock>续费订阅</button>' : '<button type="button" class="x-text-btn" data-rp-new>新角色</button><button type="button" class="x-text-btn" data-rp-edit>改人设</button>'}
        <button type="button" class="x-text-btn" data-rp-end="${esc(sess.id)}">结束</button>
      </span>
    </div>`;
}

function handleRoleplayClick(e) {
  if (e.target.closest('[data-ai-roleplay-open]')) {
    openRoleplayEditor();
    return true;
  }
  if (e.target.closest('[data-rp-new]')) {
    openRoleplayEditor({ forceNew: true });
    return true;
  }
  const editor = ui.ai.rpEditor;
  if (editor && e.target.closest('[data-rp-dismiss]')) {
    e.target.closest('.ai-rp-tip').remove();
    $('#aiRpName').focus({ preventScroll: true });
    return true;
  }
  if (editor && e.target.closest('[data-rp-upload]')) {
    $('#aiRpPhoto').click();
    return true;
  }
  if (editor && e.target.closest('[data-rp-remove-photo]')) {
    const draft = editor.drafts.get(editor.key);
    if (!draft.reading) draft.avatar = '';
    draft.reading = null;
    draft.photoError = '';
    paintRoleAvatar(draft);
    return true;
  }
  const choice = e.target.closest('[data-rp-source], [data-rp-template]');
  if (choice && editor) {
    const { rpTemplate, rpSource } = choice.dataset;
    const key = rpTemplate || (rpSource === 'custom' ? 'custom' : editor.presetKey);
    if (key === editor.key) return true;
    if (rpTemplate) editor.presetKey = key;
    if (!editor.drafts.has(key)) {
      const sessionName = editor.sessionId ? currentAiSession()?.customTitle : '';
      editor.drafts.set(key, makeRoleplayDraft(ROLEPLAY_TEMPLATES.find((t) => t.key === key), sessionName));
    }
    editor.key = key;
    const body = $('#aiChatBody');
    renderRoleplayEditor(body);
    if (rpSource) body.scrollTop = 0;
    body.querySelector(rpTemplate ? '[data-rp-template][aria-pressed=true]' : '[data-rp-source][aria-pressed=true]')?.focus({ preventScroll: true });
    fx('switch');
    return true;
  }
  const iconBtn = e.target.closest('[data-rp-icon]');
  if (iconBtn && editor) {
    const draft = editor.drafts.get(editor.key);
    draft.icon = iconBtn.dataset.rpIcon;
    draft.reading = null;
    draft.photoError = '';
    draft.avatar = '';
    paintRoleAvatar(draft);
    fx('tap');
    return true;
  }
  const toneBtn = e.target.closest('[data-rp-tone]');
  if (toneBtn && editor) {
    const tn = toneBtn.dataset.rpTone;
    const list = editor.drafts.get(editor.key).tones;
    const idx = list.indexOf(tn);
    if (idx >= 0) list.splice(idx, 1);
    else if (list.length < 3) list.push(tn);
    else notifyToast('最多同时选择 3 个语气标签', 'blue');
    toneBtn.setAttribute('aria-pressed', String(list.includes(tn)));
    $('#aiRpStyle').textContent = roleStyleText(editor.drafts.get(editor.key));
    fx('tap');
    return true;
  }
  if (e.target.closest('[data-rp-cancel]')) {
    closeRoleplayEditor();
    fx('back');
    return true;
  }
  if (e.target.closest('[data-rp-start]')) {
    saveRoleplayFromEditor();
    return true;
  }
  const recheck = e.target.closest('[data-rp-recheck]');
  if (recheck) {
    recheck.disabled = true;
    recheck.textContent = '查询中…';
    ui.ai.roleplay = null;
    refreshRoleplayStatus().catch(() => {});
    return true;
  }
  if (e.target.closest('[data-rp-unlock]')) {
    ui.ai.selectedPlanId = 'ai_plus';
    openAiSubSheet();
    return true;
  }
  if (e.target.closest('[data-rp-edit]')) {
    const sess = currentAiSession();
    if (!sess || !sess.roleplay) return true;
    if (ui.ai.sending) {
      notifyToast('请先停止当前回复', 'blue');
      return true;
    }
    beginRoleplayEditor(sess);
    return true;
  }
  const endBtn = e.target.closest('[data-rp-end]');
  if (endBtn) {
    if (ui.ai.sending) {
      notifyToast('请先停止当前回复', 'blue');
      return true;
    }
    closeAiSession(endBtn.dataset.rpEnd);
    return true;
  }
  return false;
}

function getActiveAiScenarios() {
  if (typeof isNy2027Active === 'function' && isNy2027Active() && typeof NY2027_AI_SCENARIOS !== 'undefined') {
    return [...NY2027_AI_SCENARIOS, ...AI_SCENARIOS];
  }
  return AI_SCENARIOS;
}

function aiScenario(key) {
  return getActiveAiScenarios().find((s) => s.key === key) || null;
}

function renderAiScenarioRow() {
  const row = $('#aiScenarioRow');
  // 角色扮演会话里不套场景要求
  const inRoleplay = Boolean(currentAiSession()?.roleplay);
  if (row) row.hidden = inRoleplay;
  if (inRoleplay) {
    ui.ai.scenario = '';
    const input = $('#aiChatInput');
    if (input) input.placeholder = `和「${currentAiSession().roleplay.name}」说点什么…`;
    return;
  }
  if (row) {
    row.innerHTML = getActiveAiScenarios().map((s) => {
      const on = ui.ai.scenario === s.key;
      const isFestive = String(s.key || '').startsWith('ny2027_');
      return `<button type="button" class="ai-scene-chip lg-tactile ${on ? 'active' : ''} ${isFestive ? 'is-ny2027' : ''}" data-ai-scene="${s.key}" aria-pressed="${on}">${esc(s.label)}</button>`;
    }).join('');
  }
  const input = $('#aiChatInput');
  const cur = aiScenario(ui.ai.scenario);
  if (input) input.placeholder = cur ? cur.placeholder : AI_INPUT_PLACEHOLDER;
}

function saveAiHistory() {
  try {
    const cur = (ui.ai.sessions || []).find((s) => s.id === ui.ai.activeSessionId);
    if (cur) {
      // previous：正在重新生成的那条，旧回答挂在它身上，应用中途被关也找得回来
      cur.messages = (ui.ai.messages || []).filter((m) => m.content || m.outcome || m.previous).slice(-24);
      const firstUser = cur.messages.find((m) => m.role === 'user');
      if (cur.customTitle) {
        cur.title = cur.customTitle;
      } else if (cur.roleplay) {
        cur.title = roleAvatar(cur.roleplay.avatar) ? cur.roleplay.name : `${cur.roleplay.icon || '🎭'} ${cur.roleplay.name}`;
      } else if (firstUser && (!cur.title || /^会话\s*\d+$/.test(cur.title))) {
        const scene = aiScenario(firstUser.scene);
        const shown = String(scene ? `${scene.label}：${firstUser.raw || ''}` : firstUser.content).trim();
        cur.title = shown.slice(0, 8) + (shown.length > 8 ? '…' : '');
      }
    }
    localStorage.setItem(getAiSessionsKey(), JSON.stringify((ui.ai.sessions || []).slice(0, AI_MAX_SESSIONS)));
    return true;
  } catch { return false; }
}

function renameCurrentAiSession() {
  const bar = $('#aiSessionBar');
  const session = currentAiSession();
  if (!bar || !session || ui.ai.rpEditor) return;
  const owner = getAiSessionsKey();
  bar.innerHTML = `<form class="ai-rename" data-ai-renaming="${esc(session.id)}">
    <input id="aiSessionName" type="text" class="field-input" aria-label="会话名称" autocomplete="off"
      maxlength="${AI_SESSION_NAME_MAX}" placeholder="留空恢复默认名称" value="${esc(session.customTitle || session.title || '')}" />
    <button type="button" data-ai-name-cancel>取消</button>
    <button type="submit">保存</button>
  </form>`;
  const form = bar.querySelector('form');
  const input = form.querySelector('input');
  function finish() {
    form.remove();
    renderAiSessionBar();
    bar.querySelector('[data-ai-rename]')?.focus({ preventScroll: true });
  }
  form.querySelector('[data-ai-name-cancel]').addEventListener('click', finish);
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      finish();
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (owner !== getAiSessionsKey() || session !== currentAiSession()) return finish();
    const value = cleanAiTitle(input.value);
    const check = value && Mod.checkContent(value);
    if (check && !check.ok) {
      notifyToast(check.reason, 'orange');
      input.focus();
      return;
    }
    const { title, customTitle } = session;
    session.customTitle = value;
    session.title = `会话 ${ui.ai.sessions.indexOf(session) + 1}`;
    if (!saveAiHistory()) {
      Object.assign(session, { title, customTitle });
      notifyToast('名称未保存，请检查本机可用空间', 'orange');
      return;
    }
    finish();
    notifyToast(value ? '会话已改名' : '已恢复默认名称', 'green');
  });
  input.focus();
  input.select();
}

function renderAiSessionBar() {
  const bar = $('#aiSessionBar');
  if (!bar) return;
  const maxS = getAiMaxSessions();
  const sessions = (ui.ai.sessions || []).slice(0, maxS);
  if (!sessions.length) return;
  if (!ui.ai.sending && !sessions.some((s) => s.id === ui.ai.activeSessionId)) {
    ui.ai.activeSessionId = sessions[0].id;
    syncActiveSessionMessages();
  }
  // 权限查询、流式回复结束时也会刷新列表，改名中的输入需保留。
  if (!ui.ai.rpEditor && bar.querySelector('form')?.dataset.aiRenaming === ui.ai.activeSessionId) return;
  const pills = sessions
    .map((s, idx) => {
      const active = s.id === ui.ai.activeSessionId && !ui.ai.rpEditor;
      const canClose = sessions.length > 1;
      const label = esc(s.title || `会话 ${idx + 1}`);
      return `
          <span class="ai-session-group${active ? ' selected' : ''}" role="group" aria-label="${label}">
            <button type="button" class="ai-session-pill ${active ? 'active' : ''}" aria-pressed="${active}" data-ai-switch-session="${esc(s.id)}" title="${label}">
              ${roleAvatar(s.roleplay?.avatar) ? roleIconHtml(s.roleplay) : ''}<span class="ai-session-name">${label}</span>
            </button>
            ${canClose ? `<button type="button" class="ai-session-close" data-ai-del-session="${esc(s.id)}" aria-label="关闭会话 ${label}" title="关闭会话">✕</button>` : ''}
          </span>`;
    })
    .join('');
  const canAdd = sessions.length < maxS;
  const addLabel = maxS === 1 ? '+ 多会话 🔒' : canAdd ? `+ 新建 (${sessions.length}/${maxS})` : `已满 ${maxS}/${maxS}`;
  bar.innerHTML = `
      <button type="button" data-ai-rename title="重命名当前会话" aria-label="重命名当前会话">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5 4 4M4 20l4.5-.8L20 7.7a2.83 2.83 0 0 0-4-4L4.8 15zM12 20h8"/></svg>
      </button>
      ${pills}
      <button type="button" class="ai-session-pill ai-session-add" id="aiNewSessionBtn" ${maxS > 1 && !canAdd ? 'disabled style="opacity:0.5"' : ''}>${addLabel}</button>
    `;
  // 移入可视区时，名称和它自己的关闭键保持在一起。
  const selected = bar.querySelector('.ai-session-group.selected');
  if (selected) {
    const { left, right } = selected.getBoundingClientRect();
    const bounds = bar.getBoundingClientRect();
    if (right > bounds.right - 4) bar.scrollLeft += right - bounds.right + 4;
    else if (left < bounds.left + 4) bar.scrollLeft += left - bounds.left - 4;
  }
}

async function refreshAiStatus() {
  if (IN_SHOWCASE || !Cloud || !Cloud.fetchAiStatus) return null;
  const uid = getActiveUser()?.id;
  const st = await Cloud.fetchAiStatus();
  if (uid !== getActiveUser()?.id) return null;
  if (st) ui.ai.status = st;
  if (ui.activeSheet === 'aiChatSheet') {
    renderAiStatusStrip();
    renderAiSessionBar();
    if (ui.ai.rpEditor) renderRoleplayAccess();
  }
  if (ui.activeTab === 'messages' && ui.msgTab === 'chats') renderMessages();
  return st;
}

function formatAiTextHtml(raw) {
  let html = esc(String(raw || ''));
  // 安全轻量排版：行内代码、加粗、清晰换行（100% 纯文字聚焦，绝无 XSS 风险）
  html = html.replace(/`([^`\n]{1,80})`/g, '<code>$1</code>');
  html = html.replace(/\*\*([^*\n]{1,120})\*\*/g, '<strong>$1</strong>');
  return html;
}

function renderAiStatusStrip() {
  const strip = $('#aiStatusStrip');
  if (!strip) return;
  const st = ui.ai.status;
  const me = getActiveUser();
  const inRoleplay = Boolean(ui.ai.rpEditor || currentAiSession()?.roleplay);
  const isSub = Boolean((st && st.is_sub) || (me && (me.isOfficial || me.hasActiveSub)));
  const rpUnlocked = roleplayAllowed();
  const modeActive = inRoleplay ? 'roleplay' : ui.ai.deepThink ? 'deep' : 'chat';
  const modeIdx = modeActive === 'roleplay' ? 2 : modeActive === 'deep' ? 1 : 0;
  const prevModeIdx = typeof ui.ai._prevModeIdx === 'number' ? ui.ai._prevModeIdx : modeIdx;
  ui.ai._prevModeIdx = modeIdx;
  const tierKey = !me ? 'free' : st?.is_official || me.isOfficial ? 'official' : (st?.tier || (isSub ? 'plus' : 'free')).toLowerCase();
  const tierLabel = !me ? '未登录' : st?.is_official || me.isOfficial ? '官方' : tierKey === 'ultra' ? 'ULTRA' : tierKey === 'max' ? 'MAX' : tierKey === 'pro' ? 'PRO' : tierKey === 'plus' ? 'PLUS' : 'FREE';

  // 三段对话模式自带平滑液态滑块：从上一个索引滑移至当前模式并渐变切色
  const startIdx = motionAllowed() ? prevModeIdx : modeIdx;
  const deepLabel = !isSub
    ? '🧠 深度🔒'
    : modeActive === 'deep'
      ? `🧠 深度·${ui.ai.deepThinkLevel === 'high' ? '高' : '中'}▾`
      : '🧠 深度思考';
  const modeBarHtml = `
    <div class="ai-mode-seg three-col has-slider" role="group" aria-label="对话模式" data-mode="${modeActive}">
      <span class="ai-mode-slider mode-${modeActive}" style="--mode-idx:${startIdx}" aria-hidden="true"></span>
      <button type="button" class="ai-mode-pill ${modeActive === 'chat' ? 'active' : ''}" data-ai-mode="chat">💬 随聊</button>
      <button type="button" class="ai-mode-pill ${modeActive === 'deep' ? 'active is-deep' : ''}" data-ai-mode="deep" title="订阅解锁深度思考，再次点击内联切换中/高档">${deepLabel}</button>
      <button type="button" class="ai-mode-pill ${modeActive === 'roleplay' ? 'active is-rp' : ''}" data-ai-mode="roleplay" title="订阅解锁角色扮演剧场">${rpUnlocked ? '🎭 角色扮演' : '🎭 扮演🔒'}</button>
    </div>`;

  const syncModeSlider = () => {
    if (startIdx === modeIdx) return;
    const slider = strip.querySelector('.ai-mode-slider');
    if (!slider) return;
    void slider.offsetWidth;
    requestAnimationFrame(() => {
      slider.style.setProperty('--mode-idx', String(modeIdx));
    });
  };

  strip.innerHTML = modeBarHtml;
  syncModeSlider();

  const quotaDock = $('#aiQuotaDock');
  const progressFill = $('#aiQuotaProgressFill');
  const metaDock = $('#aiMetaDock');
  metaDock?.querySelector('.ai-trial-bar')?.remove();
  if (!me && !IN_SHOWCASE) {
    if (quotaDock) {
      quotaDock.innerHTML = `<button type="button" class="ai-login-chip lg-tactile" id="openLoginBtn">登录解锁</button>`;
    }
    if (progressFill) {
      progressFill.style.width = '100%';
      progressFill.classList.remove('low');
    }
    return;
  }

  const lim = Math.max(1, Number((st && st.limit_tokens) || (isSub ? 10000000 : 100000)));
  const rem = Math.max(0, Math.min(lim, Number(st && st.remaining_tokens != null ? st.remaining_tokens : lim)));
  const pct = Math.max(2, Math.round((rem / lim) * 100));
  const isLow = pct <= 18;
  const trial = !isSub && st?.period === 'trial';
  const plan = isSub
    ? st?.is_official
      ? '官方 · 剩'
      : st?.period === 'plan'
        ? `${st.tier_name || tierLabel} · 剩`
        : '订阅 · 剩'
    : trial
      ? '体验卡剩'
      : '免费额度 · 本周剩';
  const shortQuota = trial ? trialBalance(rem) : st ? formatTok(rem) : '10万';
  const fullTip = trial && st?.trial_expires_at
    ? `体验卡剩 ${trialBalance(rem)} · ${trialDate(st.trial_expires_at)} 到期`
    : st
      ? `${isSub ? (st.tier_name || tierLabel) : '免费版'} · 剩 ${formatTok(rem)} / ${formatTok(lim)}`
      : '每周免费 10万 tok';

  if (quotaDock) {
    quotaDock.innerHTML = `
      <span class="ai-quota-label ai-quota-compact tabular-nums ${isLow ? 'is-low' : ''}" title="${esc(fullTip)}">
        <span class="ai-tier-badge tier-${esc(tierKey)}">${esc(tierLabel)}</span>
        <span class="ai-quota-short">${esc(plan)} ${esc(shortQuota)}</span>
      </span>`;
  }
  if (trial && st.trial_expires_at && metaDock) {
    const bar = document.createElement('div');
    bar.className = 'ai-trial-bar trial-until';
    bar.textContent = `${trialDate(st.trial_expires_at)} 到期（北京时间）`;
    metaDock.appendChild(bar);
  }
  if (progressFill) {
    progressFill.style.width = `${pct}%`;
    progressFill.classList.toggle('low', isLow);
  }
}

function renderAiChatBody() {
  const body = $('#aiChatBody');
  if (!body) return;
  if (ui.ai.rpEditor) {
    renderRoleplayEditor(body);
    return;
  }
  setRoleplayEditing(false);
  renderAiScenarioRow();
  const msgs = ui.ai.messages || [];
  const sess = currentAiSession();
  if (sess && sess.roleplay) {
    const strip = roleplayStripHtml(sess);
    if (!msgs.length) {
      body.innerHTML = `
        ${strip}
        <div class="ai-welcome-box ai-rp-welcome">
          <div class="ai-welcome-title">🎭 已进入角色扮演：${esc(sess.roleplay.name)}</div>
          <div class="ai-welcome-desc">先跟 TA 打个招呼吧。想换个设定，点上面的「改人设」。</div>
          <div class="ai-starters">
            <button type="button" class="ai-starter-btn lg-tactile" data-ai-starter="你好呀，先介绍一下你自己吧">
              <span class="ai-starter-icon">👋</span>
              <span class="ai-starter-text">你好呀，先介绍一下你自己吧</span>
              <span class="ai-starter-arrow">›</span>
            </button>
          </div>
        </div>`;
      return;
    }
    renderAiMessages(body, msgs, strip);
    return;
  }
  if (!msgs.length) {
    body.innerHTML = `
        <div class="ai-welcome-box">
          <div class="ai-hero-halo">
            <img src="icons/blue-fat-fish.png?v=2.7.1" alt="蓝色大肥鱼" />
          </div>
          <div class="ai-welcome-title">你好呀，我是蓝色大肥鱼</div>
          <div class="ai-welcome-badge">DeepSeek-V4.1-Flash · 四校校园纯文字伙伴</div>
          <div class="ai-welcome-desc">
            倾听日常烦恼、润色表白与作文、拆解初中数理思路，随时拍拍我～
          </div>
          <div class="ai-starters">
            <button type="button" class="ai-starter-btn lg-tactile" data-ai-starter="帮我写一条发在校园墙表白墙上、温柔又不尴尬的短文案">
              <span class="ai-starter-icon">💘</span>
              <span class="ai-starter-text">帮我写一条温柔又不尴尬的表白墙短文案</span>
              <span class="ai-starter-arrow">›</span>
            </button>
            <button type="button" class="ai-starter-btn lg-tactile" data-ai-starter="最近学习有点累，感觉压力好大，你能像朋友一样陪我聊聊吗？">
              <span class="ai-starter-icon">🌙</span>
              <span class="ai-starter-text">最近学习有点累，像朋友一样陪我聊聊</span>
              <span class="ai-starter-arrow">›</span>
            </button>
            <button type="button" class="ai-starter-btn lg-tactile" data-ai-starter="初三物理电学压轴题老是理不清串联并联变化，能用通俗易懂的文字给我讲个万能思路吗？">
              <span class="ai-starter-icon">📚</span>
              <span class="ai-starter-text">讲讲初中物理电学电路分析的通俗思路</span>
              <span class="ai-starter-arrow">›</span>
            </button>
          </div>
          ${renderHelpLine()}
        </div>
      `;
    return;
  }
  renderAiMessages(body, msgs);
}

// prefix：角色扮演会话顶部的状态栏
function renderAiMessages(body, msgs, prefix = '') {
  const role = currentAiSession()?.roleplay;
  const avatar = role && roleAvatar(role.avatar);
  const portrait = avatar
    ? `<img class="ai-msg-avatar" src="${avatar}" alt="${esc(role.name)} · AI" />`
    : role
      ? `<span class="ai-msg-avatar ai-role-emoji" role="img" aria-label="${esc(role.name)} · AI">${esc(role.icon || '🎭')}</span>`
      : '<img class="ai-msg-avatar" src="icons/blue-fat-fish.png?v=2.7.1" alt="蓝色大肥鱼" />';
  body.innerHTML = prefix + msgs
    .map((m, idx) => {
      if (m.role === 'user') {
        const scene = aiScenario(m.scene);
        const shown = scene
          ? `<span class="ai-scene-tag"><span aria-hidden="true">${scene.icon}</span>${esc(scene.label)}</span>${esc(m.raw || '')}`
          : esc(m.content);
        return `
            <div class="ai-msg-row user">
              <div class="ai-msg-col">
                <div class="ai-msg-bubble">${shown}</div>
              </div>
            </div>`;
      }
      const isLast = idx === msgs.length - 1;
      const isStreamingThis = isLast && ui.ai.sending;
      const interrupted = m.outcome === 'stopped'
        ? (!m.content && isLast ? '已停止生成。接着提问不会带上这个问题，想再问一次就点「重新生成」' : '已停止生成')
        : m.outcome === 'unavailable' ? 'AI 额度服务暂不可用，请稍后重试'
        : m.content ? '连接中断，已保留收到的内容' : '没有收到回复';
      const innerHtml = m.content
        ? `${formatAiTextHtml(m.content)}${isStreamingThis ? '<span class="ai-stream-caret"></span>' : ''}`
        : isStreamingThis
          ? '<span class="ai-typing-wave" aria-hidden="true"><i class="ai-typing-dot"></i><i class="ai-typing-dot"></i><i class="ai-typing-dot"></i></span>'
          : interrupted;
      const actionsHtml =
        !isStreamingThis && (m.content || isLast)
          ? `<div class="ai-msg-actions">
                 ${m.content ? `<button type="button" class="ai-msg-act-btn copy-flip lg-tactile" data-ai-copy="${idx}" aria-live="polite"><span class="cf"><span>📋 复制</span><span aria-hidden="true">✓ 已复制</span></span></button>` : ''}
                 ${isLast && idx > 0 ? `<button type="button" class="ai-msg-act-btn lg-tactile" data-ai-regen="${idx}">↻ 重新生成</button>` : ''}
               </div>`
          : '';
      return `
          <div class="ai-msg-row assistant">
            ${portrait}
            <div class="ai-msg-col">
              <div class="ai-msg-bubble" data-ai-bubble-idx="${idx}">${innerHtml}</div>
              ${m.outcome && m.content ? `<span class="ai-end-note">${interrupted}</span>` : ''}
              ${actionsHtml}
            </div>
          </div>`;
    })
    .join('');
  body.scrollTop = body.scrollHeight;
}

async function openAiChatSheet() {
  if (ui.activeSheet === 'aiChatSheet') return;
  ui.ai.rpEditor = null;
  $('#aiSessionBar')?.replaceChildren();
  if (IN_SHOWCASE) {
    if (!ui.ai.messages || !ui.ai.messages.length) {
      ui.ai.messages = [
        { role: 'user', content: '明天初三数学二次函数压轴题总丢分，帮我总结 3 个必考套路！' },
        {
          role: 'assistant',
          content:
            '别慌！考前盯紧这 3 招：\n1. **先画草图**：先标出顶点、对称轴和与坐标轴交点；\n2. **面积最值**：直接用「铅垂高 × 水平宽 ÷ 2」建二次函数求最值；\n3. **存在性问题**：分类设点坐标列方程，稳稳把步骤分拿满！',
        },
      ];
    }
  } else {
    loadAiHistory();
  }
  renderAiScenarioRow();
  renderAiStatusStrip();
  renderAiSessionBar();
  renderAiChatBody();
  openSheet('aiChatSheet');
  if (IN_SHOWCASE) return;
  fx('tap');
  const openedAt = Date.now();
  // 角色扮演聚光引导只出现一次，等抽屉滑上来、按钮状态查清再看要不要弹（motion-pack.js）
  setTimeout(() => maybeSpotlightRoleplay(openedAt), 900);
  refreshRoleplayStatus().catch(() => {});
  await refreshAiStatus();
}

let activeAiRequest = null;

function showAiProgress(label = '') {
  const status = $('#aiResponseStatus');
  status.hidden = !label;
  status.textContent = label ? `${label} · 离开会话将停止生成` : '';
  $('#aiStopBtn').hidden = !label;
  $('#aiSendBtn').hidden = Boolean(label);
  $('#aiSendBtn').disabled = Boolean(label);
  $('#aiClearChatBtn').disabled = Boolean(label);
  // 深度思考期间，输入栏上沿亮起一道呼吸的极光（思路参考 stringers 聆听极光光弧）；文字状态照常显示
  $('.ai-composer-shell')?.classList.toggle('ai-aurora', Boolean(label && activeAiRequest?.deepThink));
}

function ownsAiRequest(request) {
  return request === activeAiRequest && request.uid === getActiveUser()?.id &&
    request.session === ui.ai.activeSessionId;
}

// 重新生成：新回答完整收到才替换旧回答；失败、停止或中途离开，旧回答原样放回（审查第 15 项）。
// 返回 true 表示放回了旧回答。
function settleRegeneration(reply, outcome) {
  const prev = reply && reply.previous;
  if (!prev) return false;
  delete reply.previous;
  if (!outcome && reply.content) return false;
  reply.content = prev.content;
  if (prev.outcome) reply.outcome = prev.outcome;
  else delete reply.outcome;
  return true;
}

function finishAiRequest(request, outcome = '', error = null) {
  if (request !== activeAiRequest) return;
  const current = ownsAiRequest(request);
  activeAiRequest = null;
  ui.ai.sending = false;
  showAiProgress();
  // 切走了会话也要先把旧回答放回原处，下次保存时一起存下
  const restored = settleRegeneration(request.reply, outcome || (error ? 'failed' : ''));
  if (!current) return;
  if (outcome && !restored) request.reply.outcome = outcome;
  saveAiHistory();
  renderAiChatBody();
  renderAiSessionBar();
  if (restored && !error) notifyToast('已停止重新生成，保留了原来的回答', 'blue');
  if (error) {
    fx('warn');
    notifyToast(restored
      ? `${error.message || '连接中断'}。已保留原来的回答`
      : error.message || '连接中断，可重新生成', 'orange');
    if (error.code === 'QUOTA_EXCEEDED' && ui.activeSheet === 'aiChatSheet') openAiSubSheet();
    if (error.code === 'ROLEPLAY_LOCKED') {
      // 服务器说没有月卡（或已到期）：顶部状态栏换成「已暂停 · 续费月卡」
      ui.ai.roleplay = { allowed: false, reason: /到期/.test(error.message || '') ? 'expired' : 'need_month_card' };
      renderAiSessionBar();
      renderAiChatBody();
    }
  }
  // 状态刷新失败不能把已收到的完整回复改成“生成失败”。
  refreshAiStatus().catch(() => {});
}

function stopAiPrompt() {
  const current = activeAiRequest;
  if (!current) return;
  current.controller.abort();
  finishAiRequest(current, 'stopped');
}

// 发给模型的上下文：只带有回答的那几轮。停在第一个字之前、或没收到回复的问题不带，
// 不然下一个问题会连着上一个没答的问题一起发出去（审查第 22 项）；想再问就点「重新生成」。
function aiContextMessages(all, reply) {
  return all
    .filter((m, i) => {
      if (!m.content) return false;
      if (m.role !== 'user') return true;
      const next = all[i + 1];
      return next === reply || Boolean(next && next.role === 'assistant' && next.content);
    })
    .slice(-14)
    .map(({ role, content }) => ({ role, content }));
}

function sendAiPrompt(rawText, { scenario = ui.ai.scenario, previous = null } = {}) {
  const text = String(rawText || '').trim();
  if (!text || ui.ai.sending || ui.ai.rpEditor || !requireAuth('和蓝色大肥鱼聊天')) return false;
  const sess = currentAiSession();
  const rp = sess?.roleplay;
  const roleplay = rp ? { name: rp.name, relationship: rp.relationship || '', persona: rp.persona, tones: rp.tones || [] } : null;
  if (rp?.customTone) roleplay.customTone = rp.customTone;
  const scene = roleplay ? null : aiScenario(scenario);
  const userMsg = scene ? { role: 'user', content: `${scene.ask}\n\n${text}`, scene: scene.key, raw: text } : { role: 'user', content: text };
  if (ui.ai.scenario) {
    ui.ai.scenario = '';
    renderAiScenarioRow();
  }
  const reply = { role: 'assistant', content: '' };
  if (previous && previous.content) reply.previous = { content: previous.content, outcome: previous.outcome || '' };
  const request = {
    controller: new AbortController(), uid: getActiveUser()?.id,
    session: ui.ai.activeSessionId, deepThink: !roleplay && ui.ai.deepThink,
    deepThinkLevel: ui.ai.deepThinkLevel === 'high' ? 'high' : 'medium',
    reply, roleplay,
  };
  activeAiRequest = request;
  ui.ai.sending = true;
  ui.ai.messages.push(userMsg, reply);
  saveAiHistory();
  renderAiSessionBar();
  renderAiChatBody();
  showAiProgress('正在连接');
  streamAiReply(request);
  return true;
}

async function streamAiReply(request) {
  const { reply, controller, deepThink, roleplay } = request;
  // 中途停止等状态只用于本地展示，不进入下一轮提示词。
  const messages = aiContextMessages(ui.ai.messages, reply);
  const replyIdx = ui.ai.messages.length - 1;
  const updateReply = (fullText) => {
    if (!ownsAiRequest(request) || !fullText) return;
    const first = !reply.content;
    if (first) {
      showAiProgress('正在生成');
      fx('send');
      flyPaperPlane($('#aiStopBtn'));
    }
    reply.content = fullText;
    const bubble = document.querySelector(`[data-ai-bubble-idx="${replyIdx}"]`);
    if (!bubble) return;
    const body = $('#aiChatBody');
    const follow = body.scrollHeight - body.scrollTop - body.clientHeight < 64;
    const paint = () => { bubble.innerHTML = `${formatAiTextHtml(fullText)}<span class="ai-stream-caret"></span>`; };
    // 第一段字到达：圆点气泡弹性撑开成回复气泡（motion-pack.js）
    if (first) growAiBubble(bubble, paint);
    else paint();
    if (follow) body.scrollTop = body.scrollHeight;
  };
  try {
    const finalReply = await Cloud.streamAiChat({
      messages, deepThink, deepThinkLevel: request.deepThinkLevel, roleplay, signal: controller.signal,
      onMeta: (meta) => {
        if (!ownsAiRequest(request)) return;
        if (!reply.content) {
          showAiProgress(deepThink ? (request.deepThinkLevel === 'high' ? '高档深度思考中' : '中档深度思考中') : '思考中');
        }
        if (meta?.quota) {
          const { used_tokens, limit_tokens, remaining_tokens, period, is_sub } = meta.quota;
          // 结算结果不带体验卡到期时间：沿用原来的。不然答完一句到重新读到额度之间，顶部的到期时间会消失一下
          const trial_expires_at = meta.quota.trial_expires_at
            ?? (period === 'trial' ? ui.ai.status?.trial_expires_at : undefined);
          ui.ai.status = { ...ui.ai.status, used_tokens, limit_tokens, remaining_tokens, period, is_sub, trial_expires_at };
          renderAiStatusStrip();
        } else if (meta?.remainingTokens != null && ui.ai.status) {
          ui.ai.status.remaining_tokens = Number(meta.remainingTokens);
          ui.ai.status.limit_tokens = Number(meta.limitTokens || ui.ai.status.limit_tokens);
          renderAiStatusStrip();
        }
      },
      onDelta: (_piece, fullText) => updateReply(fullText),
    });
    if (!ownsAiRequest(request)) return;
    if (!finalReply) throw new Error('没有收到回复，请稍后重试');
    if (reply.content !== finalReply) updateReply(finalReply);
    finishAiRequest(request);
  } catch (error) {
    if (controller.signal.aborted) finishAiRequest(request, 'stopped');
    else finishAiRequest(request, error?.code === 'LEDGER_UNAVAILABLE' ? 'unavailable' : 'failed', error);
  } finally {
    if (request === activeAiRequest) finishAiRequest(request, 'stopped');
  }
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：打开大肥鱼、复制 / 重新生成回复、开场白、模式切换。返回 true 表示已处理。
function handleAiChatClick(e) {
  if (e.target.closest('#openAiFishTopBtn') || e.target.closest('#openAiFishMsgCard')) {
    openAiChatSheet();
    return true;
  }
  const aiCopyBtn = e.target.closest('[data-ai-copy]');
  if (aiCopyBtn) {
    const idx = Number(aiCopyBtn.dataset.aiCopy);
    const msg = ui.ai.messages && ui.ai.messages[idx];
    if (msg && msg.content) copyAiReply(msg.content, aiCopyBtn);
    return true;
  }
  const aiRegenBtn = e.target.closest('[data-ai-regen]');
  if (aiRegenBtn && !ui.ai.sending) {
    const msgs = ui.ai.messages || [];
    const lastUserIdx = msgs.map((m) => m.role).lastIndexOf('user');
    if (lastUserIdx >= 0) {
      const last = msgs[lastUserIdx];
      const scene = aiScenario(last.scene);
      // 旧回答先挂在新回答上，新回答完整收到才替换
      const previous = msgs[lastUserIdx + 1]?.role === 'assistant' ? msgs[lastUserIdx + 1] : null;
      ui.ai.messages.splice(lastUserIdx);
      fx('refresh');
      sendAiPrompt(scene ? last.raw : last.content, { scenario: scene ? scene.key : '', previous });
    }
    return true;
  }
  const starterBtn = e.target.closest('[data-ai-starter]');
  if (starterBtn) {
    sendAiPrompt(starterBtn.dataset.aiStarter, { scenario: '' });
    return true;
  }
  const sceneBtn = e.target.closest('[data-ai-scene]');
  if (sceneBtn) {
    const key = sceneBtn.dataset.aiScene;
    ui.ai.scenario = ui.ai.scenario === key ? '' : key;
    fx('switch');
    renderAiScenarioRow();
    $('#aiChatInput')?.focus();
    return true;
  }
  const thinkBtn = e.target.closest('[data-ai-think-level]');
  if (thinkBtn) {
    if (ui.ai.sending) {
      notifyToast('请先停止当前回复再切换推理档位', 'blue');
      return true;
    }
    const lv = thinkBtn.dataset.aiThinkLevel === 'high' ? 'high' : 'medium';
    ui.ai.deepThinkLevel = lv;
    fx('switch');
    renderAiStatusStrip();
    notifyToast(lv === 'high' ? '已切至「深度思考 · 高档」（官方上限档位）' : '已切至「深度思考 · 中档」（均衡高效）', 'blue');
    return true;
  }
  const aiModeBtn = e.target.closest('[data-ai-mode]');
  if (aiModeBtn) {
    if (ui.ai.sending) {
      notifyToast('请先停止当前回复再切换模式', 'blue');
      return true;
    }
    const mode = aiModeBtn.dataset.aiMode;
    if (!getActiveUser() && !IN_SHOWCASE && (mode === 'deep' || mode === 'roleplay')) {
      requireAuth(mode === 'roleplay' ? '开启角色扮演' : '开启深度思考', () => openAiChatSheet());
      return true;
    }
    if (mode === 'roleplay') {
      openRoleplayEditor();
      return true;
    }
    const wantDeep = mode === 'deep';
    if (wantDeep && !(ui.ai.status && ui.ai.status.is_sub) && !(getActiveUser()?.isOfficial)) {
      fx('warn');
      notifyToast('深度思考与角色扮演为订阅专属，开通 Plus（¥1.9 起）即可解锁', 'blue');
      ui.ai.selectedPlanId = 'ai_plus';
      openAiSubSheet();
      return true;
    }
    // 从角色扮演切回随聊 / 深度思考时，自动切回普通会话（没有则新建一个）
    if (currentAiSession()?.roleplay) {
      let normal = (ui.ai.sessions || []).find((s) => !s.roleplay);
      if (!normal) {
        if (ui.ai.sessions.length >= getAiMaxSessions()) {
          notifyToast('会话已满，请先结束一个不用的角色再新建随聊', 'orange');
          return true;
        }
        normal = { id: `s_${Date.now()}`, title: '会话 1', messages: [] };
        ui.ai.sessions.unshift(normal);
      } else if (ui.ai.sessions.indexOf(normal) >= getAiMaxSessions()) {
        // 套餐降档时保留全部角色，但让已有的普通会话回到可见范围。
        ui.ai.sessions = [normal, ...ui.ai.sessions.filter((s) => s !== normal)];
      }
      ui.ai.activeSessionId = normal.id;
      syncActiveSessionMessages();
    }
    // 已处于深度思考时再次点击，直接内联切换 中档 / 高档（不再额外撑出一整行工具条）
    if (wantDeep && ui.ai.deepThink && !ui.ai.rpEditor && !currentAiSession()?.roleplay) {
      ui.ai.deepThinkLevel = ui.ai.deepThinkLevel === 'high' ? 'medium' : 'high';
      fx('switch');
      renderAiStatusStrip();
      notifyToast(ui.ai.deepThinkLevel === 'high' ? '已切至「深度思考 · 高档」（官方上限档位）' : '已切至「深度思考 · 中档」（均衡高效）', 'blue');
      return true;
    }
    ui.ai.rpEditor = null;
    setRoleplayEditing(false);
    ui.ai.deepThink = wantDeep;
    fx('switch');
    renderAiStatusStrip();
    renderAiSessionBar();
    renderAiScenarioRow();
    renderAiChatBody();
    notifyToast(wantDeep ? `已切换「深度思考 · ${ui.ai.deepThinkLevel === 'high' ? '高档' : '中档'}」（再点可切档位）` : '已切换「随聊」模式（代码/计算自动智能提档）', 'blue');
    return true;
  }
  return false;
}

async function copyAiReply(text, button) {
  if (await copyText(text)) {
    fx('like');
    flipCopyButton(button);
  } else {
    notifyToast('没能自动复制，请长按回复文字手动复制', 'orange');
  }
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：新建 / 删除 / 切换会话。返回 true 表示已处理。
function handleAiSessionClick(e) {
  if (e.target.closest('[data-ai-rename]')) {
    renameCurrentAiSession();
    return true;
  }
  if (ui.ai.sending && e.target.closest('#aiNewSessionBtn, [data-ai-del-session], [data-ai-switch-session]')) {
    notifyToast('请先停止当前回复再切换会话', 'blue');
    return true;
  }
  if (e.target.closest('#aiNewSessionBtn')) {
    if (!getActiveUser() && !IN_SHOWCASE) {
      requireAuth('新建多会话', () => openAiChatSheet());
      return true;
    }
    const maxS = getAiMaxSessions();
    if (maxS <= 1) {
      fx('warn');
      notifyToast('免费版仅支持单会话，开通 Plus/Pro/Max/Ultra 可扩展至 3～12 个独立会话！', 'blue');
      openAiSubSheet();
      return true;
    }
    if ((ui.ai.sessions || []).length >= maxS) {
      fx('warn');
      notifyToast(`当前档位最多保留 ${maxS} 个会话，升级更高档位可继续扩容（最高 Ultra 12 会话）`, 'orange');
      return true;
    }
    ui.ai.rpEditor = null;
    const nextIdx = (ui.ai.sessions || []).length + 1;
    const fresh = { id: `s_${Date.now()}`, title: `会话 ${nextIdx}`, messages: [] };
    ui.ai.sessions.push(fresh);
    ui.ai.activeSessionId = fresh.id;
    syncActiveSessionMessages();
    saveAiHistory();
    renderAiStatusStrip();
    renderAiSessionBar();
    renderAiChatBody();
    fx('switch');
    notifyToast(`已新建「${fresh.title}」`, 'green');
    return true;
  }
  const delSessEl = e.target.closest('[data-ai-del-session]');
  if (delSessEl) {
    e.stopPropagation();
    const sid = delSessEl.dataset.aiDelSession;
    if ((ui.ai.sessions || []).length <= 1) return true;
    closeAiSession(sid);
    return true;
  }
  const swSessBtn = e.target.closest('[data-ai-switch-session]');
  if (swSessBtn) {
    ui.ai.rpEditor = null;
    ui.ai.activeSessionId = swSessBtn.dataset.aiSwitchSession;
    syncActiveSessionMessages();
    if (currentAiSession()?.roleplay) ui.ai.deepThink = false;
    renderAiStatusStrip();
    renderAiSessionBar();
    renderAiChatBody();
    fx('tap');
    return true;
  }
  return false;
}
