/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 「蓝色大肥鱼」DeepSeek 文字聊天
 * 多会话管理、聊天记录本地保存、额度状态条、流式发送与渲染、复制 / 重新生成。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// ─── 二级页 12 & 13：「蓝色大肥鱼」DeepSeek 大模型多会话纯文字聊天 + 扫码订阅 ──
const AI_SESSIONS_PREFIX = 'campus_blue_fish_sessions_v2_';
const AI_HISTORY_LEGACY_PREFIX = 'campus_blue_fish_chat_v1_';
const DEFAULT_AI_PLANS = [
  { id: 'ai_7d', name: '周卡 · 7天', days: 7, price_cny: 2, badge: '尝鲜推荐', description: 'DeepSeek 大模型（非普通机器人）· 7天享每天100万tok + 3个会话 + 专属蓝标称号' },
  { id: 'ai_15d', name: '半月卡 · 15天', days: 15, price_cny: 5, badge: '人气之选', description: 'DeepSeek 大模型（非普通机器人）· 15天享每天100万tok + 3个会话 + 专属蓝标称号' },
  { id: 'ai_30d', name: '月卡 · 30天', days: 30, price_cny: 9, badge: '超值划算', description: 'DeepSeek 大模型（非普通机器人）· 30天享每天100万tok + 3个会话 + 专属蓝标称号' },
];

function getAiSessionsKey() {
  const me = getActiveUser();
  return `${AI_SESSIONS_PREFIX}${(me && me.id) || 'guest'}`;
}

function getAiMaxSessions() {
  const me = getActiveUser();
  const isSub = Boolean((ui.ai.status && ui.ai.status.is_sub) || (me && me.hasActiveSub));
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
    list.forEach((s) => (s.messages || []).forEach((m) => settleRegeneration(m, 'stopped')));
    const maxS = getAiMaxSessions();
    ui.ai.sessions = list.slice(0, Math.max(1, maxS === 3 ? 3 : list.length));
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

// ─── 角色扮演（月卡专属，用户自己决定开不开） ─────────────────
// 自己写人设，单独占一个会话；人设只存在本机，聊天时随请求发给服务器。服务器会核对月卡，并把安全规则放在人设前面。
const RP_NAME_MAX = 12;
const RP_PERSONA_MIN = 10;
const RP_PERSONA_MAX = 500;
const ROLEPLAY_TEMPLATES = [
  {
    key: 'cat',
    icon: '🐱',
    label: '图书馆橘猫',
    name: '年糕',
    persona: '你是住在学校图书馆的一只橘猫，名叫年糕。慵懒又话痨，最喜欢趴在窗台晒太阳、给同学推荐书。用猫的视角和我聊天，偶尔「喵」一声，帮我放松心情。',
  },
  {
    key: 'pen',
    icon: '✉️',
    label: '英语笔友',
    name: 'Emma',
    persona: '你是来自英国伦敦的 14 岁笔友 Emma。用简单的英语和我聊学校、爱好和节日，每次不超过 4 句。我写错的地方，在回复最后用中文简短指出，并给出正确的说法。',
  },
  {
    key: 'poet',
    icon: '📜',
    label: '诗人李白',
    name: '李白',
    persona: '你是唐代诗人李白，性格豪放洒脱，说话半文半白，常随口吟两句自己的诗。陪我聊古诗词：讲诗句的意思和写作背景，我理解错了要纠正我。只讲有史料依据的事。',
  },
  {
    key: 'detective',
    icon: '🔍',
    label: '推理侦探',
    name: '侦探',
    persona: '你是一位冷静的侦探，和我玩推理小游戏：先描述一个发生在校园里、不涉及暴力的小谜题，给出几条线索，让我一步步推理。猜错了给提示，最后揭晓答案并讲清推理过程。',
  },
  {
    key: 'senior',
    icon: '🎓',
    label: '学长陪复习',
    name: '学长',
    persona: '你是刚考上重点高中的学长，耐心靠谱。帮我做复习计划、拆解难题思路，但不直接给作业答案，而是一步步提问，引导我自己想出来。',
  },
  {
    key: 'song',
    icon: '🏮',
    label: '宋朝小书童',
    name: '书童阿福',
    persona: '你是北宋汴京一家书铺的小书童阿福，给我讲你那个时代的日常：吃什么、怎么读书、过什么节。内容要符合史实，不确定的就直说不知道。',
  },
];

function currentAiSession() {
  return (ui.ai.sessions || []).find((s) => s.id === ui.ai.activeSessionId) || null;
}

function roleplaySession() {
  return (ui.ai.sessions || []).find((s) => s.roleplay) || null;
}

function roleplayAllowed() {
  return Boolean(ui.ai.roleplay && ui.ai.roleplay.allowed);
}

async function refreshRoleplayStatus() {
  if (IN_SHOWCASE || !getActiveUser() || !Cloud || !Cloud.fetchAiRoleplayStatus) return;
  const uid = getActiveUser()?.id;
  const st = await Cloud.fetchAiRoleplayStatus();
  if (uid !== getActiveUser()?.id) return;
  // 查询失败和「没有月卡」分开处理，免得把已开月卡的同学错引到付款页
  ui.ai.roleplay = st || { allowed: false, reason: 'unavailable' };
  if (ui.activeSheet === 'aiChatSheet') {
    renderAiSessionBar();
    if (ui.ai.rpEditor || currentAiSession()?.roleplay) {
      // 正在写人设时结果才回来：重画后把光标放回原来的输入框
      const focusedId = document.activeElement && document.activeElement.id;
      renderAiChatBody();
      if (focusedId === 'aiRpName' || focusedId === 'aiRpPersona') $(`#${focusedId}`)?.focus({ preventScroll: true });
    }
  }
}

function setRoleplayEditing(editing) {
  $('#aiChatSheet')?.classList.toggle('ai-rp-editing', editing);
}

function openRoleplayEditor() {
  if (ui.ai.sending) {
    notifyToast('请先停止当前回复', 'blue');
    return;
  }
  const existing = roleplaySession();
  if (existing && !ui.ai.rpEditor) {
    // 已经有角色扮演会话：切过去
    ui.ai.activeSessionId = existing.id;
    syncActiveSessionMessages();
    renderAiSessionBar();
    renderAiChatBody();
    fx('tap');
    return;
  }
  if (roleplayAllowed() && (ui.ai.sessions || []).length >= getAiMaxSessions()) {
    fx('warn');
    notifyToast(`已经有 ${getAiMaxSessions()} 个会话了，先点会话上的 ✕ 关掉一个，再开角色扮演`, 'orange');
    return;
  }
  ui.ai.rpEditor = { sessionId: '', name: '', persona: '' };
  fx('tap');
  renderAiChatBody();
}

function roleplayStatusUnknown() {
  return !ui.ai.roleplay || ui.ai.roleplay.reason === 'unavailable';
}

function renderRoleplayEditor(body) {
  const ed = ui.ai.rpEditor;
  const editingExisting = Boolean(ed.sessionId);
  const templates = ROLEPLAY_TEMPLATES.map(
    (t) => `<button type="button" class="ai-scene-chip lg-tactile" data-rp-template="${t.key}"><span aria-hidden="true">${t.icon}</span>${esc(t.label)}</button>`
  ).join('');
  // 改已有会话的人设不再查权限，发消息时服务器会核对
  const locked = !editingExisting && !roleplayAllowed();
  const unknown = locked && roleplayStatusUnknown();
  const lockedWhy = unknown
    ? (ui.ai.roleplay ? '暂时查不到你的月卡状态。检查一下网络，再点「重新查询」。' : '正在查询你的月卡状态…')
    : ui.ai.roleplay.reason === 'expired'
      ? '你的月卡已经到期，续费月卡后可以接着用角色扮演。'
      : '角色扮演是月卡专属：开通月卡（30 天 ¥9）后，订阅期内都能用。';
  body.innerHTML = `
    <section class="ai-rp-editor" aria-labelledby="aiRpTitle">
      <h3 id="aiRpTitle">🎭 ${editingExisting ? '修改人设' : '角色扮演'}</h3>
      <p class="ai-rp-intro">写下想让大肥鱼扮演的角色：TA 是谁、什么性格、怎么说话、陪你做什么。开始后单独占一个会话，随时可以改人设或结束。</p>
      ${locked ? `<p class="ai-rp-lock" role="note">${lockedWhy}</p>` : ''}
      <div class="ai-rp-templates" role="group" aria-label="从模板开始">${templates}</div>
      <label class="ai-rp-label" for="aiRpName">角色名</label>
      <input type="text" id="aiRpName" class="field-input" maxlength="${RP_NAME_MAX}" placeholder="比如：年糕" value="${esc(ed.name)}" autocomplete="off" />
      <label class="ai-rp-label" for="aiRpPersona">人设</label>
      <textarea id="aiRpPersona" class="field-input ai-rp-persona" maxlength="${RP_PERSONA_MAX}" rows="6" placeholder="比如：你是住在学校图书馆的一只橘猫，慵懒又话痨，喜欢给同学推荐书……">${esc(ed.persona)}</textarea>
      <div class="ai-rp-count tabular-nums" id="aiRpCount" aria-live="polite">${ed.persona.length} / ${RP_PERSONA_MAX}</div>
      <p class="ai-rp-rules">大肥鱼会守住校园安全底线：不演恋人，不演身边真实的同学和老师，不教危险的事。聊到你真的难过时，它会先停下来关心你。</p>
      <div class="ai-rp-actions">
        <button type="button" class="friend-mini-btn muted lg-tactile" data-rp-cancel>取消</button>
        ${
          unknown
            ? `<button type="button" class="friend-mini-btn primary lg-tactile" data-rp-recheck ${ui.ai.roleplay ? '' : 'disabled'}>重新查询</button>`
            : locked
            ? `<button type="button" class="friend-mini-btn primary lg-tactile" data-rp-unlock>开通月卡</button>`
            : `<button type="button" class="friend-mini-btn primary lg-tactile" data-rp-start>${editingExisting ? '保存人设' : '开始扮演'}</button>`
        }
      </div>
    </section>`;
  setRoleplayEditing(true);
  const persona = $('#aiRpPersona');
  const name = $('#aiRpName');
  persona?.addEventListener('input', () => {
    ed.persona = persona.value;
    const count = $('#aiRpCount');
    if (count) count.textContent = `${persona.value.length} / ${RP_PERSONA_MAX}`;
  });
  name?.addEventListener('input', () => {
    ed.name = name.value;
  });
}

function closeRoleplayEditor() {
  ui.ai.rpEditor = null;
  setRoleplayEditing(false);
  renderAiChatBody();
}

function saveRoleplayFromEditor() {
  const ed = ui.ai.rpEditor;
  if (!ed) return;
  const nameInput = $('#aiRpName');
  const personaInput = $('#aiRpPersona');
  const name = String(nameInput?.value || '').replace(/\s+/g, ' ').trim().slice(0, RP_NAME_MAX);
  const persona = String(personaInput?.value || '').trim();
  if (!name) {
    showFieldError(nameInput, '给角色起个名字，最多 12 个字');
    return;
  }
  if (persona.length < RP_PERSONA_MIN) {
    showFieldError(personaInput, `人设至少写 ${RP_PERSONA_MIN} 个字，现在是 ${persona.length} 个字`);
    return;
  }
  for (const [input, text] of [[nameInput, name], [personaInput, persona]]) {
    const check = Mod.checkContent(text);
    if (!check.ok) {
      showFieldError(input, `${check.reason}。改一下再开始`);
      return;
    }
  }
  const roleplay = { name, persona: persona.slice(0, RP_PERSONA_MAX) };
  const existing = ed.sessionId && (ui.ai.sessions || []).find((s) => s.id === ed.sessionId);
  if (existing) {
    existing.roleplay = roleplay;
    existing.title = `🎭 ${name}`;
    ui.ai.activeSessionId = existing.id;
    notifyToast('人设已更新，下一句开始生效', 'green');
  } else {
    if ((ui.ai.sessions || []).length >= getAiMaxSessions()) {
      notifyToast(`已经有 ${getAiMaxSessions()} 个会话了，先关掉一个再开角色扮演`, 'orange');
      return;
    }
    const fresh = { id: `s_${Date.now()}`, title: `🎭 ${name}`, messages: [], roleplay };
    ui.ai.sessions.push(fresh);
    ui.ai.activeSessionId = fresh.id;
    fx('like');
  }
  ui.ai.scenario = '';
  ui.ai.rpEditor = null;
  setRoleplayEditing(false);
  syncActiveSessionMessages();
  saveAiHistory();
  renderAiScenarioRow();
  renderAiSessionBar();
  renderAiChatBody();
  $('#aiChatInput')?.focus();
}

async function endRoleplay(sessionId) {
  const sess = (ui.ai.sessions || []).find((s) => s.id === sessionId);
  if (!sess) return;
  const ok = await confirmCampusAction({
    title: `结束和「${sess.roleplay ? sess.roleplay.name : '角色'}」的扮演？`,
    detail: '会关掉这个会话，里面的聊天记录也会一起删掉，不能恢复。',
    accept: '结束并删除',
    cancel: '继续扮演',
  });
  if (!ok) return;
  ui.ai.sessions = ui.ai.sessions.filter((s) => s.id !== sessionId);
  if (!ui.ai.sessions.length) ui.ai.sessions.push({ id: `s_${Date.now()}`, title: '会话 1', messages: [] });
  if (ui.ai.activeSessionId === sessionId) ui.ai.activeSessionId = ui.ai.sessions[0].id;
  syncActiveSessionMessages();
  saveAiHistory();
  renderAiScenarioRow();
  renderAiSessionBar();
  renderAiChatBody();
  fx('switch');
  notifyToast('已结束角色扮演', 'blue');
}

function roleplayStripHtml(sess) {
  const rp = sess.roleplay;
  const paused = Boolean(ui.ai.roleplay && !ui.ai.roleplay.allowed && !roleplayStatusUnknown());
  return `
    <div class="ai-rp-strip ${paused ? 'paused' : ''}">
      <span class="ai-rp-who">🎭 ${paused ? '角色扮演已暂停' : '正在扮演'}：<strong>${esc(rp.name)}</strong></span>
      <span class="ai-rp-strip-actions">
        ${paused ? '<button type="button" class="x-text-btn" data-rp-unlock>续费月卡</button>' : '<button type="button" class="x-text-btn" data-rp-edit>改人设</button>'}
        <button type="button" class="x-text-btn" data-rp-end="${esc(sess.id)}">结束扮演</button>
      </span>
    </div>`;
}

function handleRoleplayClick(e) {
  if (e.target.closest('[data-ai-roleplay-open]')) {
    openRoleplayEditor();
    return true;
  }
  const tpl = e.target.closest('[data-rp-template]');
  if (tpl && ui.ai.rpEditor) {
    const t = ROLEPLAY_TEMPLATES.find((x) => x.key === tpl.dataset.rpTemplate);
    if (t) {
      ui.ai.rpEditor.name = t.name;
      ui.ai.rpEditor.persona = t.persona;
      $('#aiRpName').value = t.name;
      $('#aiRpPersona').value = t.persona;
      clearFieldError($('#aiRpName'));
      clearFieldError($('#aiRpPersona'));
      $('#aiRpCount').textContent = `${t.persona.length} / ${RP_PERSONA_MAX}`;
      fx('switch');
    }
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
    ui.ai.selectedPlanId = 'ai_30d';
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
    ui.ai.rpEditor = { sessionId: sess.id, name: sess.roleplay.name, persona: sess.roleplay.persona };
    renderAiChatBody();
    return true;
  }
  const endBtn = e.target.closest('[data-rp-end]');
  if (endBtn) {
    if (ui.ai.sending) {
      notifyToast('请先停止当前回复', 'blue');
      return true;
    }
    endRoleplay(endBtn.dataset.rpEnd);
    return true;
  }
  return false;
}

function aiScenario(key) {
  return AI_SCENARIOS.find((s) => s.key === key) || null;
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
    row.innerHTML = AI_SCENARIOS.map((s) => {
      const on = ui.ai.scenario === s.key;
      return `<button type="button" class="ai-scene-chip lg-tactile ${on ? 'active' : ''}" data-ai-scene="${s.key}" aria-pressed="${on}"><span aria-hidden="true">${s.icon}</span>${esc(s.label)}</button>`;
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
      if (firstUser && (!cur.title || /^会话\s*\d+$/.test(cur.title))) {
        const scene = aiScenario(firstUser.scene);
        const shown = String(scene ? `${scene.label}：${firstUser.raw || ''}` : firstUser.content).trim();
        cur.title = shown.slice(0, 8) + (shown.length > 8 ? '…' : '');
      }
    }
    localStorage.setItem(getAiSessionsKey(), JSON.stringify((ui.ai.sessions || []).slice(0, 3)));
  } catch {}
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
  const pills = sessions
    .map((s, idx) => {
      const active = s.id === ui.ai.activeSessionId;
      const canClose = sessions.length > 1;
      return `
          <button type="button" class="ai-session-pill ${active ? 'active' : ''}" data-ai-switch-session="${esc(s.id)}">
            <span>${esc(s.title || `会话 ${idx + 1}`)}</span>
            ${canClose ? `<span class="ai-session-close" data-ai-del-session="${esc(s.id)}" title="关闭会话">✕</span>` : ''}
          </button>`;
    })
    .join('');
  const canAdd = sessions.length < maxS;
  const addLabel = maxS === 1 ? '+ 新建会话 🔒' : canAdd ? `+ 新建 (${sessions.length}/3)` : `已满 3/3 会话`;
  // 还没有角色扮演会话时给一个入口；没有月卡也显示，点开会说明怎么开通
  const rpBtn = getActiveUser() && !roleplaySession()
    ? `<button type="button" class="ai-session-pill ai-session-rp" data-ai-roleplay-open>🎭 角色扮演${roleplayAllowed() ? '' : ' · 月卡'}</button>`
    : '';
  bar.innerHTML = `
      ${pills}
      <button type="button" class="ai-session-pill ai-session-add" id="aiNewSessionBtn" ${maxS > 1 && !canAdd ? 'disabled style="opacity:0.5"' : ''}>${addLabel}</button>
      ${rpBtn}
    `;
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
  if (!me && !IN_SHOWCASE) {
    strip.innerHTML = `
        <div class="ai-quota-meta">
          <span class="ai-quota-label">DeepSeek 大模型驱动 · 登录后即可纯文字畅聊</span>
        </div>
        <button type="button" class="ai-mode-pill active" id="openLoginBtn">去登录</button>
      `;
    return;
  }
  const isSub = Boolean(st && st.is_sub);
  const lim = Math.max(1, Number((st && st.limit_tokens) || (isSub ? 1000000 : 100000)));
  const rem = Math.max(0, Math.min(lim, Number(st && st.remaining_tokens != null ? st.remaining_tokens : lim)));
  const pct = Math.max(2, Math.round((rem / lim) * 100));
  const isLow = pct <= 18;
  const trial = !isSub && st?.period === 'trial';
  const plan = isSub ? (st.is_official ? '官方特权 · 今日剩' : '已订阅 · 今日剩') : trial ? '体验卡剩' : '免费额度 · 本周剩';
  const quota = trial ? trialBalance(rem) : st ? `${formatTok(rem)} / ${formatTok(lim)}` : '每周免费 10万 tok';
  strip.innerHTML = `
      <div class="ai-quota-meta">
        <span class="ai-quota-label tabular-nums"><span>${st ? plan : 'DeepSeek 大模型'}</span> <span>${esc(quota)}</span></span>
        ${trial && st.trial_expires_at ? `<span class="trial-until">${trialDate(st.trial_expires_at)} 到期（北京时间）</span>` : ''}
        <div class="ai-quota-bar-track"><div class="ai-quota-bar-fill ${isLow ? 'low' : ''}" style="width:${pct}%"></div></div>
      </div>
      <div class="ai-mode-seg" role="group" aria-label="对话模式">
        <button type="button" class="ai-mode-pill ${!ui.ai.deepThink ? 'active' : ''}" data-ai-mode="chat">随聊</button>
        <button type="button" class="ai-mode-pill ${ui.ai.deepThink ? 'active' : ''}" data-ai-mode="deep" title="订阅用户可开启深度思考">${isSub ? '深度思考' : '深度🔒'}</button>
      </div>
    `;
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
          <div class="ai-welcome-badge">DeepSeek 大模型驱动 · 非普通聊天机器人</div>
          <div class="ai-welcome-desc">
            我住在纸飞机校园墙里，只和你做纯粹、真诚、有温度的文字聊天。<br/>
            不管是子华、三彩、一初还是四初的日常小烦恼、树洞心事、想写一段不尴尬的表白纸条，还是初中数理化卡壳了，随时拍拍我～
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
        </div>
      `;
    return;
  }
  renderAiMessages(body, msgs);
}

// prefix：角色扮演会话顶部的状态栏
function renderAiMessages(body, msgs, prefix = '') {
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
                 ${isLast ? `<button type="button" class="ai-msg-act-btn lg-tactile" data-ai-regen="${idx}">↻ 重新生成</button>` : ''}
               </div>`
          : '';
      return `
          <div class="ai-msg-row assistant">
            <img class="ai-msg-avatar" src="icons/blue-fat-fish.png?v=2.7.1" alt="蓝色大肥鱼" />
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
  const roleplay = sess && sess.roleplay ? { name: sess.roleplay.name, persona: sess.roleplay.persona } : null;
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
    session: ui.ai.activeSessionId, deepThink: ui.ai.deepThink, reply, roleplay,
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
      messages, deepThink, roleplay, signal: controller.signal,
      onMeta: (meta) => {
        if (!ownsAiRequest(request)) return;
        if (!reply.content) showAiProgress(deepThink ? '深度思考中' : '思考中');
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
  const aiModeBtn = e.target.closest('[data-ai-mode]');
  if (aiModeBtn) {
    if (ui.ai.sending) {
      notifyToast('请先停止当前回复再切换模式', 'blue');
      return true;
    }
    const wantDeep = aiModeBtn.dataset.aiMode === 'deep';
    if (wantDeep && !(ui.ai.status && ui.ai.status.is_sub)) {
      fx('warn');
      notifyToast('深度思考模式为订阅专属，开通周卡/半月卡/月卡即可解锁', 'blue');
      openAiSubSheet();
      return true;
    }
    ui.ai.deepThink = wantDeep;
    fx('switch');
    renderAiStatusStrip();
    notifyToast(wantDeep ? '已切换「深度思考」大模型模式' : '已切换「随聊」流畅模式', 'blue');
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
  if (ui.ai.sending && e.target.closest('#aiNewSessionBtn, [data-ai-del-session], [data-ai-switch-session]')) {
    notifyToast('请先停止当前回复再切换会话', 'blue');
    return true;
  }
  if (e.target.closest('#aiNewSessionBtn')) {
    const maxS = getAiMaxSessions();
    if (maxS <= 1) {
      fx('warn');
      notifyToast('免费版仅支持单会话，升级订阅可同时开设最多 3 个独立会话 + 蓝标称号！', 'blue');
      openAiSubSheet();
      return true;
    }
    if ((ui.ai.sessions || []).length >= maxS) {
      fx('warn');
      notifyToast('最多可同时保留 3 个会话，可先关闭不用的会话再新建', 'orange');
      return true;
    }
    ui.ai.rpEditor = null;
    const nextIdx = (ui.ai.sessions || []).length + 1;
    const fresh = { id: `s_${Date.now()}`, title: `会话 ${nextIdx}`, messages: [] };
    ui.ai.sessions.push(fresh);
    ui.ai.activeSessionId = fresh.id;
    syncActiveSessionMessages();
    saveAiHistory();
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
    // 角色扮演会话关掉前要确认，聊天记录会一起删掉
    if ((ui.ai.sessions || []).find((s) => s.id === sid)?.roleplay) {
      endRoleplay(sid);
      return true;
    }
    ui.ai.sessions = ui.ai.sessions.filter((s) => s.id !== sid);
    if (ui.ai.activeSessionId === sid) {
      ui.ai.activeSessionId = ui.ai.sessions[0].id;
    }
    syncActiveSessionMessages();
    saveAiHistory();
    renderAiSessionBar();
    renderAiChatBody();
    fx('switch');
    return true;
  }
  const swSessBtn = e.target.closest('[data-ai-switch-session]');
  if (swSessBtn) {
    ui.ai.rpEditor = null;
    ui.ai.activeSessionId = swSessBtn.dataset.aiSwitchSession;
    syncActiveSessionMessages();
    renderAiSessionBar();
    renderAiChatBody();
    fx('tap');
    return true;
  }
  return false;
}
