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
  lastEquations: [],
  lastMetricsText: '',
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
  return Boolean(chemLabState.open && $('#chemLabOverlay')?.classList.contains('open'));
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

function openChemLab({ recipe = null, title = '3D 化学实验室' } = {}) {
  if (IN_SHOWCASE) {
    notifyToast('演示模式暂不加载 3D 实验室，正式打开应用即可体验 🧪', 'blue');
    return;
  }
  const overlay = $('#chemLabOverlay');
  const iframe = $('#chemLabFrame');
  const tip = $('#chemLabLoadingTip');
  if (!overlay || !iframe) return;

  clearTimeout(chemLabState.closeTimer);
  const titleEl = $('#chemLabOverlayTitle');
  if (titleEl) titleEl.textContent = title || '3D 化学实验室';

  const targetUrl = resolveChemLabUrl(recipe);
  const resolvedOrigin = new URL(targetUrl, window.location.href).origin;
  chemLabState.activeOrigin = resolvedOrigin;
  chemLabState.pendingRecipe = recipe || null;
  chemLabState.open = true;

  if (chemLabState.ready && iframe.src && iframe.src !== 'about:blank') {
    if (recipe) postToChemLab({ type: 'chembench:loadRecipe', recipe });
    syncChemLabTheme();
    tip?.classList.add('hidden');
  } else {
    chemLabState.ready = false;
    tip?.classList.remove('hidden');
    iframe.src = targetUrl;
  }

  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  noteGameHistory();
  fx('tap');
  LG.wake();
}

function closeChemLab(fromPopState = false) {
  const overlay = $('#chemLabOverlay');
  const iframe = $('#chemLabFrame');
  if (!overlay || !chemLabState.open) return;

  if (chemLabState.ready) {
    postToChemLab({ type: 'chembench:dispose' });
  }
  chemLabState.open = false;
  chemLabState.ready = false;
  chemLabState.pendingRecipe = null;
  forgetGameHistory(fromPopState === true);

  overlay.classList.remove('open');
  overlay.setAttribute('aria-hidden', 'true');
  clearTimeout(chemLabState.closeTimer);
  chemLabState.closeTimer = setTimeout(() => {
    if (!chemLabState.open && iframe) {
      iframe.src = 'about:blank';
    }
  }, 160);
}

function askFishAboutChemLab(chemMeta = null) {
  const meta = chemMeta || {
    equations: chemLabState.lastEquations,
    metricsText: chemLabState.lastMetricsText,
  };
  const eqs = Array.isArray(meta?.equations) ? meta.equations.filter(Boolean) : [];
  const metrics = String(meta?.metricsText || '').trim();
  const prompt = eqs.length
    ? `请用九年级初中化学知识帮我讲讲这个实验的原理、现象和常考易错点：方程式 ${eqs.join('；')}${metrics ? `（实测 ${metrics}）` : ''}`
    : '我刚在 3D 化学实验室做初中化学实验，想请教一下九年级必考的制氧气、制二氧化碳和常见沉淀实验有哪些高频考点？';

  if (chemLabIsOpen()) closeChemLab(false);
  if (typeof openAiChatSheet === 'function') {
    Promise.resolve(openAiChatSheet()).then(() => {
      const input = $('#aiChatInput');
      if (input) {
        input.value = prompt;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
      }
      notifyToast('已为蓝色大肥鱼带上实验方程式，点发送即可解析原理 🐟', 'blue');
    }).catch(() => {});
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
  chemLabState.lastEquations = meta.equations.slice();
  chemLabState.lastMetricsText = meta.metricsText;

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
  $('#chemLabFrame')?.addEventListener('load', () => {
    if (!chemLabState.open) return;
    // 若子页已加载但尚未握手，兜底去掉加载提示避免极端情况卡遮罩
    setTimeout(() => {
      if (chemLabState.open) $('#chemLabLoadingTip')?.classList.add('hidden');
    }, 1500);
  });

  window.addEventListener('message', (ev) => {
    const iframe = $('#chemLabFrame');
    if (!iframe || !iframe.contentWindow || ev.source !== iframe.contentWindow) return;
    if (!chemLabState.activeOrigin || ev.origin !== chemLabState.activeOrigin) return;
    const msg = ev.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'chembench:ready') {
      chemLabState.ready = true;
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
      $('#chemLabLoadingTip')?.classList.add('hidden');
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
