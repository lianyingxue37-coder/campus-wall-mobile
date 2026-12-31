/**
 * 纸飞机校园墙（四校联校）· 主应用 · 3D 化学实验室（ChemBench 3D）双向桥接模块
 * 负责同源全屏浮层、严格 Origin 双向握手、深浅主题与画质同步、实验截图接管原生发帖、
 * 帖子卡片一键 3D 复现、蓝色大肥鱼 AI 讲原理解析、打卡成就与退出 WebGL 显存释放。
 * 加载顺序与共享作用域见 core.js 顶部说明。
 */
'use strict';

const CHEM_LAB_CHALLENGE_STORAGE = 'campus_chem_lab_challenges_v1';
const CHEM_LAB_MAX_RECIPE_BYTES = 8192;

const chemLabState = {
  open: false,
  ready: false,
  activeOrigin: '',
  pendingRecipe: null,
  loadTimer: 0,
  initSent: false,
  suspended: null,
  hasContext: false,
  pendingQuestion: null,
  questionTimer: 0,
  questionSeq: 0,
  closeTimer: 0,
};

function readChemChallenges() {
  try {
    const raw = localStorage.getItem(CHEM_LAB_CHALLENGE_STORAGE);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveChemChallenge(id, title) {
  if (!id) return 0;
  const map = readChemChallenges();
  map[String(id)] = { title: String(title || '化学实验打卡'), at: Date.now() };
  try {
    localStorage.setItem(CHEM_LAB_CHALLENGE_STORAGE, JSON.stringify(map));
  } catch {}
  return Object.keys(map).length;
}

function hasUnlockedChemScholar() {
  return Object.keys(readChemChallenges()).length > 0;
}

function resolveChemLabBaseUrl() {
  if (IS_CAPACITOR) return 'https://campus-wall-mobile.pages.dev/lab/index.html';
  return 'lab/index.html';
}

function resolveChemLabUrl(recipe = null) {
  const base = resolveChemLabBaseUrl();
  const theme = appState.preferences.theme === 'dark' ? 'dark' : 'light';
  const tier = isMobileDevice() || appState.preferences.motionTier === 'lite' ? 'lite' : 'full';
  const qs = new URLSearchParams({ embed: '1', theme, tier });
  if (recipe && typeof recipe.preset === 'string' && /^[a-z0-9_]{1,36}$/i.test(recipe.preset)) {
    qs.set('preset', recipe.preset);
  }
  return `${base}?${qs.toString()}`;
}

function sanitizeHostChemLabMeta(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const equations = Array.isArray(raw.equations)
    ? raw.equations.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 4)
    : [];
  const metricsText = String(raw.metricsText || '').trim().slice(0, 120);
  const challengeId = raw.challengeId ? String(raw.challengeId).trim().slice(0, 48) : null;
  const topic = raw.topic ? String(raw.topic).trim().slice(0, 28) : '#化学实验打卡';
  let recipe = null;
  if (raw.recipe && typeof raw.recipe === 'object') {
    try {
      const json = JSON.stringify(raw.recipe);
      if (json && json.length <= CHEM_LAB_MAX_RECIPE_BYTES) recipe = raw.recipe;
    } catch {}
  }
  if (!equations.length && !metricsText && !recipe) return null;
  return {
    kind: 'chembench_3d',
    schemaVersion: 1,
    topic,
    equations,
    metricsText,
    challengeId,
    recipe,
  };
}

function chemLabIsOpen() {
  return Boolean(chemLabState.open && !chemLabState.suspended && $('#chemLabOverlay')?.classList.contains('open'));
}

function postToChemLab(message) {
  const iframe = $('#chemLabFrame');
  if (!iframe || !iframe.contentWindow || !chemLabState.activeOrigin) return false;
  try {
    iframe.contentWindow.postMessage(message, chemLabState.activeOrigin);
    return true;
  } catch {
    return false;
  }
}

function syncChemLabTheme() {
  if (!chemLabIsOpen() || !chemLabState.ready) return;
  const theme = appState.preferences.theme === 'dark' ? 'dark' : 'light';
  postToChemLab({ type: 'chembench:setTheme', theme });
}

function setChemLoadPhase(phase) {
  const tip = $('#chemLabLoadingTip');
  if (!tip) return;
  const loaded = phase === 'ready';
  const failed = phase === 'late';
  tip.classList.toggle('hidden', loaded);
  tip.setAttribute('aria-hidden', String(loaded));
  $('#chemLabFrame').inert = !loaded;
  $('#chemLabAskFishBtn').disabled = !loaded;
  tip.querySelector('.ptr-spinner').hidden = failed;
  tip.querySelector('[role=status]').textContent = loaded ? '' : failed ? '实验台还没准备好' : '正在打开 3D 实验台…';
  tip.querySelector('.chem-recovery').hidden = !failed;
}

function startChemLoad() {
  const current = $('#chemLabFrame');
  if (!current || !chemLabState.open) return;
  clearTimeout(chemLabState.loadTimer);
  // 每次尝试使用不同的子窗口，上一页迟到的消息无法确认本次加载。
  const frame = current.cloneNode(false);
  frame.removeAttribute('src');
  const url = resolveChemLabUrl(chemLabState.pendingRecipe);
  chemLabState.activeOrigin = new URL(url, window.location.href).origin;
  chemLabState.ready = false;
  chemLabState.initSent = false;
  chemLabState.hasContext = false;
  frame.src = url;
  current.replaceWith(frame);
  setChemLoadPhase('loading');
  chemLabState.loadTimer = setTimeout(() => {
    if (chemLabState.open && !chemLabState.ready && frame === $('#chemLabFrame')) setChemLoadPhase('late');
  }, 8000);
}

function openChemLab({ recipe = null, title = '3D 化学实验室' } = {}) {
  if (IN_SHOWCASE) {
    notifyToast('演示模式暂不加载 3D 实验室，正式打开应用即可体验 🧪', 'blue');
    return;
  }
  const overlay = $('#chemLabOverlay');
  if (!overlay || !$('#chemLabFrame') || chemLabState.open) return;
  clearTimeout(chemLabState.closeTimer);
  $('#chemLabOverlayTitle').textContent = title || '3D 化学实验室';
  chemLabState.pendingRecipe = recipe || null;
  chemLabState.open = true;
  overlay.inert = false;
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  startChemLoad();
  noteGameHistory();
  fx('tap');
  LG.wake();
}

function stopChemPendingQuestion() {
  clearTimeout(chemLabState.questionTimer);
  chemLabState.pendingQuestion = null;
  const btn = $('#chemLabAskFishBtn');
  if (btn) btn.disabled = !chemLabState.ready;
}

function closeChemLab(fromPopState = false) {
  const overlay = $('#chemLabOverlay');
  const iframe = $('#chemLabFrame');
  if (!overlay || !chemLabState.open) return;
  if (chemLabState.ready) postToChemLab({ type: 'chembench:dispose' });
  clearTimeout(chemLabState.loadTimer);
  $('#chemQuestionPreview')?.close?.('cancel');
  chemLabState.open = false;
  chemLabState.ready = false;
  chemLabState.activeOrigin = '';
  chemLabState.pendingRecipe = null;
  chemLabState.suspended = null;
  stopChemPendingQuestion();
  forgetGameHistory(fromPopState === true);
  overlay.classList.remove('open', 'chem-paused');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.inert = true;
  clearTimeout(chemLabState.closeTimer);
  chemLabState.closeTimer = setTimeout(() => {
    if (!chemLabState.open && iframe) iframe.src = 'about:blank';
  }, 180);
}

// 只隐藏实验台、暂停子页面渲染。AI 面板沿用原有返回栈，未写入任何实验缓存。
function suspendChemLab() {
  if (!chemLabIsOpen()) return;
  const overlay = $('#chemLabOverlay');
  chemLabState.suspended = { uid: getActiveUser()?.id, tab: ui.activeTab, sheet: ui.activeSheet };
  postToChemLab({ type: 'chembench:pauseView', paused: true });
  overlay.inert = true;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.classList.add('chem-paused');
}

function resumeChemLabIfNeeded() {
  const saved = chemLabState.suspended;
  if (!saved || (ui.activeSheet && ui.activeSheet !== saved.sheet)) return;
  if (saved.uid !== getActiveUser()?.id || saved.tab !== ui.activeTab) {
    closeChemLab();
    return;
  }
  chemLabState.suspended = null;
  const overlay = $('#chemLabOverlay');
  overlay.inert = false;
  overlay.classList.remove('chem-paused');
  overlay.setAttribute('aria-hidden', 'false');
  postToChemLab({ type: 'chembench:pauseView', paused: false });
  syncChemLabTheme();
  $('#chemLabAskFishBtn')?.focus({ preventScroll: true });
}

function askFishAboutChemLab(chemMeta = null) {
  if (!chemLabIsOpen()) {
    previewChemQuestion(chemMeta || {}, false);
    return;
  }
  if (chemLabState.pendingQuestion || !chemLabState.ready) return;
  if (!chemLabState.hasContext) {
    previewChemQuestion({}, true, true);
    return;
  }
  const requestId = ++chemLabState.questionSeq;
  chemLabState.pendingQuestion = { requestId, uid: getActiveUser()?.id };
  $('#chemLabAskFishBtn').disabled = true;
  chemLabState.questionTimer = setTimeout(() => {
    const same = chemLabState.pendingQuestion?.requestId === requestId && chemLabState.pendingQuestion.uid === getActiveUser()?.id;
    stopChemPendingQuestion();
    if (same && chemLabIsOpen()) previewChemQuestion({}, true, true);
  }, 2000);
  postToChemLab({ type: 'chembench:question', requestId });
}

function previewChemQuestion(raw, inLab, missed = false) {
  if ($('#chemQuestionPreview') || typeof openAiChatSheet !== 'function') return;
  const uid = getActiveUser()?.id;
  const title = String(inLab ? (raw?.title || '虚拟实验') : '这条实验帖').replace(/[\r\n]/g, ' ').trim().slice(0, 44);
  const eqs = Array.isArray(raw?.equations) ? raw.equations.filter(x => typeof x === 'string').map(x => x.trim().slice(0, 150)).filter(Boolean).slice(0, 3) : [];
  const metrics = String(raw?.metricsText || '').trim().slice(0, 120);
  const prompt = [
    '我在看「' + title + '」。', metrics ? '模拟读数为 ' + metrics + '。' : '',
    eqs.length ? '方程式为 ' + eqs.join('，') + '。' : '',
    '请用初中化学知识解释现象和原理。信息不够时请先问我。'
  ].join('').replace(/[\r\n]+/g, ' ');
  const panel = document.createElement('dialog');
  panel.className = 'campus-confirm chem-question';
  panel.id = 'chemQuestionPreview';
  panel.setAttribute('aria-labelledby', 'chemQuestionTitle');
  panel.innerHTML = '<h2 id="chemQuestionTitle">问大肥鱼之前</h2>'
    + '<p role="status"></p><textarea maxlength="1000" aria-label="将要带入的问题" rows="6"></textarea>'
    + '<p class="chem-question-note"></p>'
    + '<form method="dialog"><button value="cancel" autofocus>返回</button>'
    + '<button value="copy" type="button">复制</button><button value="use" type="button">带入对话</button></form>';
  const text = panel.querySelector('textarea');
  const note = panel.querySelector('.chem-question-note');
  const copy = panel.querySelector('[value=copy]');
  const use = panel.querySelector('[value=use]');
  const input = $('#aiChatInput');
  const busy = () => ui.ai.sending || !input || !!input.value.trim();
  text.value = prompt;
  panel.querySelector('[role=status]').textContent = missed ? '暂时没读到实验记录，请补充你观察到的现象。' :
    eqs.length ? '已带上 ' + eqs.length + ' 条方程式' + (metrics ? '和模拟读数。' : '。') :
      metrics ? '这次只带上模拟读数，还没有方程式。' : '还没有可用的实验记录，可以自己补充。';
  const refresh = () => {
    const blocked = busy();
    use.disabled = blocked || !text.value.trim();
    copy.disabled = !text.value.trim();
    note.textContent = blocked ? '对话中有未发内容或正在生成。可以先复制问题，原文会保留。' :
      (inLab ? '带入后暂停实验，返回可继续。' : '') + '只填入文字，由你决定是否发送。';
  };
  text.addEventListener('input', refresh);
  copy.addEventListener('click', async () => {
    if (await copyText(text.value)) note.textContent = '问题已复制。';
    else { note.textContent = '请长按上方文字复制问题。'; text.focus(); text.select(); }
  });
  use.addEventListener('click', () => {
    if (busy() || !text.value.trim()) { refresh(); return; }
    if (getActiveUser()?.id !== uid || (inLab && !chemLabIsOpen())) { panel.close(); return; }
    const value = text.value.trim().replace(/[\r\n]+/g, ' ');
    panel.close('use');
    if (inLab) suspendChemLab();
    // openAiChatSheet 同步开面板，再异步取额度。切勿在网络返回时覆盖用户的新输入。
    const opening = openAiChatSheet();
    if (ui.activeSheet === 'aiChatSheet' && !input.value.trim() && getActiveUser()?.id === uid) {
      if (ui.ai.scenario) { ui.ai.scenario = ''; renderAiScenarioRow(); }
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus({ preventScroll: true });
      notifyToast(inLab ? '问题已填入，返回可继续实验' : '问题已填入，确认后再发送', 'blue');
    } else {
      resumeChemLabIfNeeded();
    }
    Promise.resolve(opening).catch(() => {
      resumeChemLabIfNeeded();
      if (ui.activeSheet === 'aiChatSheet') notifyToast('暂时无法更新对话状态，请稍后重试', 'orange');
    });
  });
  panel.addEventListener('close', () => panel.remove(), { once: true });
  document.body.appendChild(panel);
  refresh();
  try { panel.showModal(); } catch {
    panel.remove();
    notifyToast('当前版本暂不支持问题预览，已保留原页面', 'orange');
  }
}

function renderChemLabModule(chemLab, postId) {
  const clean = sanitizeHostChemLabMeta(chemLab);
  if (!clean) return '';
  const eqHtml = clean.equations.length
    ? `<div class="chem-post-eqs">${clean.equations.map((eq) => `<code>${esc(eq)}</code>`).join('')}</div>`
    : '';
  const metricHtml = clean.metricsText
    ? `<div class="chem-post-metric">📊 ${esc(clean.metricsText)}</div>`
    : '';
  return `
    <div class="structured-box chem-post-box">
      <div class="chem-post-head">
        <span class="chem-post-badge">🧪 3D 化学实验室</span>
        <span class="chem-post-topic">${esc(clean.topic || '#化学实验打卡')}</span>
      </div>
      ${eqHtml}
      ${metricHtml}
      <div class="chem-post-actions">
        ${clean.recipe ? `<button type="button" class="cta-chip blue lg-tactile" data-chem-replay="${esc(postId)}">🧪 一键 3D 复现</button>` : ''}
        <button type="button" class="cta-chip muted lg-tactile" data-chem-ask-fish="${esc(postId)}">🐟 问大肥鱼原理</button>
      </div>
    </div>
  `;
}

async function handleChemLabPublishFromIframe(payload) {
  const meta = sanitizeHostChemLabMeta(payload);
  if (!meta) {
    notifyToast('实验数据格式异常，未导入发帖页', 'orange');
    return;
  }

  let photoFile = null;
  const rawBuf = payload && payload.imageBuffer;
  const isBuf = Boolean(
    rawBuf &&
    (rawBuf instanceof ArrayBuffer ||
      Object.prototype.toString.call(rawBuf) === '[object ArrayBuffer]' ||
      ArrayBuffer.isView(rawBuf))
  );
  const byteLen = isBuf ? Number(rawBuf.byteLength || 0) : 0;
  if (isBuf && byteLen > 0 && byteLen <= 6 * 1024 * 1024) {
    const mime = /^image\/(jpeg|png|webp)$/i.test(String(payload.imageMime || '')) ? payload.imageMime : 'image/jpeg';
    try {
      const blob = new Blob([rawBuf], { type: mime });
      photoFile = new File([blob], `chembench-${Date.now()}.jpg`, { type: mime });
    } catch {}
  }

  const defaultText = payload && typeof payload.content === 'string' && payload.content.trim()
    ? payload.content.trim().slice(0, 500)
    : meta.equations.length
      ? `刚在 3D 化学实验室做了这组实验：${meta.equations[0]}，附上实验台配方，点卡片就能一键 3D 复现！`
      : '刚在 3D 化学实验室搭了一套实验装置，欢迎大家点卡片一键复现看看现象！';

  closeChemLab(false);
  openComposeSheet('study', {
    chemLabPayload: {
      meta,
      text: defaultText,
      tags: ['3D化学实验室', (meta.topic || '').replace(/^#/, '')].filter(Boolean).slice(0, 3),
      photoFile,
    },
  });
}

function bindChemLabBridge() {
  $('#closeChemLabBtn')?.addEventListener('click', () => {
    fx('back');
    closeChemLab(false);
  });
  $('#chemLabAskFishBtn')?.addEventListener('click', () => {
    fx('tap');
    askFishAboutChemLab();
  });
  $('#chemLabRetryBtn')?.addEventListener('click', () => {
    if (chemLabIsOpen() && !chemLabState.ready) startChemLoad();
  });
  $('#chemLabExitBtn')?.addEventListener('click', () => closeChemLab());
  $('#chemLabFrame')?.setAttribute('title', '3D 化学实验台');

  window.addEventListener('message', (ev) => {
    const iframe = $('#chemLabFrame');
    if (!chemLabState.open || !iframe || !iframe.contentWindow || ev.source !== iframe.contentWindow) return;
    if (!chemLabState.activeOrigin || ev.origin !== chemLabState.activeOrigin) return;
    const msg = ev.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'chembench:ready') {
      if (chemLabState.initSent) return;
      chemLabState.initSent = true;
      chemLabState.hasContext = Array.isArray(msg.capabilities) && msg.capabilities.includes('observation');
      const theme = appState.preferences.theme === 'dark' ? 'dark' : 'light';
      const tier = isMobileDevice() || appState.preferences.motionTier === 'lite' ? 'lite' : 'full';
      postToChemLab({
        type: 'chembench:init',
        hostOrigin: window.location.origin,
        embedMode: true,
        theme,
        motionTier: tier,
        safeTop: 0,
        safeBottom: 0,
        recipe: chemLabState.pendingRecipe || null,
      });
    } else if (msg.type === 'chembench:inited') {
      if (!chemLabState.initSent || chemLabState.ready) return;
      clearTimeout(chemLabState.loadTimer);
      chemLabState.ready = true;
      setChemLoadPhase('ready');
    } else if (!chemLabState.ready || !chemLabIsOpen()) {
      return;
    } else if (msg.type === 'chembench:observation') {
      const pending = chemLabState.pendingQuestion;
      if (!pending || pending.requestId !== msg.requestId) return;
      stopChemPendingQuestion();
      if (pending.uid === getActiveUser()?.id) previewChemQuestion(msg.observation || {}, true, !msg.observation);
    } else if (msg.type === 'chembench:publishPost' && msg.payload) {
      handleChemLabPublishFromIframe(msg.payload);
    } else if (msg.type === 'chembench:challengeCompleted' && msg.payload) {
      const ch = msg.payload;
      const total = saveChemChallenge(ch.challengeId || ch.id, ch.title);
      fx('like');
      notifyToast(`🧪 实验打卡达成「${String(ch.title || '实验挑战').slice(0, 18)}」（已完 ${total}/6）`, 'green');
    }
  });
}

function handleChemLabClick(e) {
  const launchBtn = e.target.closest('[data-open-chem-lab]');
  if (launchBtn) {
    const preset = launchBtn.dataset.chemPreset || '';
    openChemLab({
      recipe: preset ? { preset } : null,
      title: launchBtn.dataset.chemTitle || '3D 化学实验室',
    });
    return true;
  }

  const replayBtn = e.target.closest('[data-chem-replay]');
  if (replayBtn) {
    const post = appState.posts.find((p) => p.id === replayBtn.dataset.chemReplay);
    const chem = post && post.meta && post.meta.chemLab;
    if (!chem || !chem.recipe) {
      notifyToast('这条实验帖没有附带可复现配方', 'orange');
      return true;
    }
    openChemLab({ recipe: chem.recipe, title: '复现同学实验 · 3D 实验室' });
    return true;
  }

  const askBtn = e.target.closest('[data-chem-ask-fish]');
  if (askBtn) {
    const post = appState.posts.find((p) => p.id === askBtn.dataset.chemAskFish);
    const chem = post && post.meta && post.meta.chemLab;
    askFishAboutChemLab(chem || null);
    return true;
  }

  return false;
}
