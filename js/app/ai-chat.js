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

function aiScenario(key) {
  return AI_SCENARIOS.find((s) => s.key === key) || null;
}

function renderAiScenarioRow() {
  const row = $('#aiScenarioRow');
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
      cur.messages = (ui.ai.messages || []).filter((m) => m.content || m.outcome).slice(-24);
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
  bar.innerHTML = `
      ${pills}
      <button type="button" class="ai-session-pill ai-session-add" id="aiNewSessionBtn" ${maxS > 1 && !canAdd ? 'disabled style="opacity:0.5"' : ''}>${addLabel}</button>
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
  const plan = isSub ? (st.is_official ? '官方特权 · 今日剩' : '已订阅 · 今日剩') : '免费额度 · 本周剩';
  const quota = st ? `${formatTok(rem)} / ${formatTok(lim)}` : '每周免费 10万 tok';
  strip.innerHTML = `
      <div class="ai-quota-meta">
        <span class="ai-quota-label tabular-nums"><span>${st ? plan : 'DeepSeek 大模型'}</span> <span>${esc(quota)}</span></span>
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
  const msgs = ui.ai.messages || [];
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
            不管是子华还是三彩的日常小烦恼、树洞心事、想写一段不尴尬的表白纸条，还是初中数理化卡壳了，随时拍拍我～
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

  body.innerHTML = msgs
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
      const interrupted = m.outcome === 'stopped' ? '已停止生成'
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
  loadAiHistory();
  renderAiScenarioRow();
  renderAiStatusStrip();
  renderAiSessionBar();
  renderAiChatBody();
  openSheet('aiChatSheet');
  fx('tap');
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
}

function ownsAiRequest(request) {
  return request === activeAiRequest && request.uid === getActiveUser()?.id &&
    request.session === ui.ai.activeSessionId;
}

function finishAiRequest(request, outcome = '', error = null) {
  if (request !== activeAiRequest) return;
  const current = ownsAiRequest(request);
  activeAiRequest = null;
  ui.ai.sending = false;
  showAiProgress();
  if (!current) return;
  if (outcome) request.reply.outcome = outcome;
  saveAiHistory();
  renderAiChatBody();
  renderAiSessionBar();
  if (error) {
    fx('warn');
    notifyToast(error.message || '连接中断，可重新生成', 'orange');
    if (error.code === 'QUOTA_EXCEEDED' && ui.activeSheet === 'aiChatSheet') openAiSubSheet();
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

function sendAiPrompt(rawText, { scenario = ui.ai.scenario } = {}) {
  const text = String(rawText || '').trim();
  if (!text || ui.ai.sending || !requireAuth('和蓝色大肥鱼聊天')) return false;
  const scene = aiScenario(scenario);
  const userMsg = scene ? { role: 'user', content: `${scene.ask}\n\n${text}`, scene: scene.key, raw: text } : { role: 'user', content: text };
  if (ui.ai.scenario) {
    ui.ai.scenario = '';
    renderAiScenarioRow();
  }
  const reply = { role: 'assistant', content: '' };
  const request = {
    controller: new AbortController(), uid: getActiveUser()?.id,
    session: ui.ai.activeSessionId, deepThink: ui.ai.deepThink, reply,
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
  const { reply, controller, deepThink } = request;
  // 中途停止等状态只用于本地展示，不进入下一轮提示词。
  const messages = ui.ai.messages.filter((m) => m.content).slice(-14)
    .map(({ role, content }) => ({ role, content }));
  const replyIdx = ui.ai.messages.length - 1;
  const updateReply = (fullText) => {
    if (!ownsAiRequest(request) || !fullText) return;
    if (!reply.content) {
      showAiProgress('正在生成');
      fx('send');
      flyPaperPlane($('#aiStopBtn'));
    }
    reply.content = fullText;
    const bubble = document.querySelector(`[data-ai-bubble-idx="${replyIdx}"]`);
    if (!bubble) return;
    const body = $('#aiChatBody');
    const follow = body.scrollHeight - body.scrollTop - body.clientHeight < 64;
    bubble.innerHTML = `${formatAiTextHtml(fullText)}<span class="ai-stream-caret"></span>`;
    if (follow) body.scrollTop = body.scrollHeight;
  };
  try {
    const finalReply = await Cloud.streamAiChat({
      messages, deepThink, signal: controller.signal,
      onMeta: (meta) => {
        if (!ownsAiRequest(request)) return;
        if (!reply.content) showAiProgress(deepThink ? '深度思考中' : '思考中');
        if (meta?.quota) {
          const { used_tokens, limit_tokens, remaining_tokens, period, is_sub } = meta.quota;
          ui.ai.status = { ...ui.ai.status, used_tokens, limit_tokens, remaining_tokens, period, is_sub };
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
      ui.ai.messages.splice(lastUserIdx);
      saveAiHistory();
      fx('refresh');
      sendAiPrompt(scene ? last.raw : last.content, { scenario: scene ? scene.key : '' });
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
  try {
    await navigator.clipboard.writeText(text);
    fx('like');
    flipCopyButton(button);
  } catch {
    notifyToast('无法访问剪贴板，请长按回复选择复制', 'orange');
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
    ui.ai.activeSessionId = swSessBtn.dataset.aiSwitchSession;
    syncActiveSessionMessages();
    renderAiSessionBar();
    renderAiChatBody();
    fx('tap');
    return true;
  }
  return false;
}
