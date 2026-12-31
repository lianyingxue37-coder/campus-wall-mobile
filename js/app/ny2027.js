/**
 * 纸飞机校园墙 · 2027 元旦跨年限定主题模块
 * - 第一幕（5.2 秒全屏插屏）：发光纸飞机以平缓仰角飞掠四校校徽 → 2027 鎏金绽放 → 烟花与金色彩带星雨华丽揭幕
 * - 第二幕（无缝延续）：
 *   · 31 日晚：翻页倒计时卡 → 最后 10 秒星环剧场 → 归零 4.2 秒盛大跨年盛典（12 波礼花 + 彩带星雨 + 鎏金 2027 + 光环揭幕）
 *   · 1 月 1 日～3 日：延续拖尾烟花与新年贺卡、浅深双模式高辨识度六瓣冰晶飘雪、底部薄积雪与发帖球雪帽、点赞金星爆裂
 * - 生效时间窗（北京时间 UTC+8）：
 *   · 预热倒计时：2026-12-31 20:00:00 ～ 2026-12-31 23:59:50
 *   · 最后 10 秒剧场：2026-12-31 23:59:50 ～ 2027-01-01 00:00:00
 *   · 元旦限定主题：2027-01-01 00:00:00 ～ 2027-01-03 23:59:59（1 月 4 日 00:00 自动无感退场）
 */
'use strict';

const NY2027_COUNTDOWN_START = Date.parse('2026-12-31T20:00:00+08:00');
const NY2027_START = Date.parse('2027-01-01T00:00:00+08:00');
const NY2027_END = Date.parse('2027-01-03T23:59:59+08:00');
const NY2027_GREETED_KEY = 'campus_ny2027_greeted_v1';
const NY2027_SPLASH_KEY = 'campus_ny2027_splash_v1';
const NY2027_BANNER_DISMISSED_KEY = 'campus_ny2027_banner_off_v1';

const NY2027_PARAM = (urlParams.get('ny2027') || '').toLowerCase();
const NY2027_PREVIEW_ACTIVE = NY2027_PARAM === '1' || NY2027_PARAM === 'true' || NY2027_PARAM === 'on';
const NY2027_PREVIEW_COUNTDOWN = NY2027_PARAM === 'countdown';

const NY2027_AI_SCENARIOS = [
  {
    key: 'ny2027_fortune',
    icon: '🧧',
    label: '🧧 抽 2027 校园签',
    placeholder: '写下你的学校、年级或最想许的 2027 心愿（留空直接抽签）…',
    ask: '现在是 2027 年元旦！请为我抽取一张专属的「2027 纸飞机校园上上签」。格式：先给一句 4 字签文标题（如【上上签 · 晴空顺遂】），再写一段 80–120 字贴近初中生学习与校园生活的温暖寄语，最后附 1 个 2027 幸运小建议。语气真诚治愈、不浮夸。',
  },
  {
    key: 'ny2027_wish',
    icon: '✨',
    label: '✨ 写跨年祝福',
    placeholder: '想祝谁新年快乐？（同桌、老师、好友或暗恋的同学）…',
    ask: '请帮我写 3 条不同风格（温柔真诚 / 俏皮有趣 / 文艺简短）的 2027 元旦跨年祝福短文案，适合发微信、QQ 或纸飞机校园墙，每条控制在 40 字以内、自然不尬。',
  },
];

let ny2027CountdownTimer = 0;
let ny2027ForcedOn = NY2027_PREVIEW_ACTIVE;
let ny2027DemoTargetMs = 0;
let ny2027LastCdSec = -1;
let ny2027FinaleSkipped = false;

function isNy2027WindowNow(now = Date.now()) {
  return ny2027ForcedOn || (now >= NY2027_START && now <= NY2027_END);
}

function isNy2027CountdownNow(now = Date.now()) {
  if (NY2027_PREVIEW_COUNTDOWN && !ny2027ForcedOn) {
    return ny2027DemoTargetMs === 0 || now < ny2027DemoTargetMs;
  }
  return !ny2027ForcedOn && now >= NY2027_COUNTDOWN_START && now < NY2027_START;
}

function shouldShowNy2027Setting() {
  return isNy2027WindowNow() || isNy2027CountdownNow() || NY2027_PREVIEW_ACTIVE || NY2027_PREVIEW_COUNTDOWN;
}

function isNy2027Active() {
  if (!isNy2027WindowNow()) return false;
  return appState?.preferences?.ny2027Enabled !== false;
}

function ny2027DockSnowMarkup() {
  return `<svg class="ny-dock-snow" id="nyDockSnowSvg" viewBox="0 0 260 24" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="nyDockSnowGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="56%" stop-color="#dbeafe"/>
        <stop offset="100%" stop-color="#93c5fd"/>
      </linearGradient>
    </defs>
    <path class="ny-dock-snow-body" d="M 10,16
             C 16,6 32,3 54,4.5
             C 74,5.8 88,9.5 110,5.2
             C 132,1.2 154,3.8 176,7.4
             C 196,10.5 214,3.2 234,5.2
             C 246,6.4 252,11 254,16
             C 247,14.5 241,17.8 234,15.5
             C 225,12.5 218,16.8 209,14.2
             C 199,11.4 191,17.5 180,15.6
             C 168,13.5 159,18.2 147,14.8
             C 136,11.8 124,17.2 112,15.2
             C 101,13.4 92,18.4 81,15.4
             C 70,12.5 60,16.6 49,14.8
             C 37,12.8 29,17.6 20,15.2
             C 15,13.8 12,15.2 10,16 Z"
          fill="url(#nyDockSnowGrad)" stroke="rgba(96,165,250,0.58)" stroke-width="0.7" stroke-linejoin="round"/>
    <path d="M 22,8.8 C 36,5.2 58,5.4 78,7.4 M 116,5.4 C 134,3.5 152,4.9 168,7.5 M 208,6.5 C 222,4.6 236,5.6 244,9.2"
          fill="none" stroke="rgba(255,255,255,0.96)" stroke-width="1.35" stroke-linecap="round"/>
    <circle class="ny-snow-glint" cx="44" cy="11" r="1.25" fill="#ffffff"/>
    <circle class="ny-snow-glint g2" cx="138" cy="9.5" r="1.35" fill="#ffffff"/>
    <circle class="ny-snow-glint g3" cx="222" cy="10.2" r="1.15" fill="#ffffff"/>
  </svg>`;
}

function ny2027FabSnowMarkup() {
  return `<svg class="ny-fab-snow" id="nyFabSnowSvg" viewBox="0 0 48 20" aria-hidden="true">
    <defs>
      <linearGradient id="nyFabSnowGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="60%" stop-color="#dbeafe"/>
        <stop offset="100%" stop-color="#93c5fd"/>
      </linearGradient>
    </defs>
    <path d="M 6,14.5
             C 9,5.5 18,2.5 26,3.2
             C 34,3.8 40,7.5 42.5,14
             C 38.5,12.5 35.5,15.8 31,13.4
             C 27,11.2 23.5,15.6 18.5,13.2
             C 14,11 10.5,14.8 6,14.5 Z"
          fill="url(#nyFabSnowGrad)" stroke="rgba(96,165,250,0.55)" stroke-width="0.65"/>
  </svg>`;
}

/** 精致六瓣冰晶雪花矢量（浅色白底采用清透冰晶蓝/淡樱绯金交错，深色夜空采用莹白冰蓝，双背景均清晰通透） */
const NY_SNOWFLAKE_SVG = `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 2v20M3.34 7l17.32 10M20.66 7L3.34 17"/><path d="M9.6 4.2 12 6.4l2.4-2.2M9.6 19.8 12 17.6l2.4 2.2M4.8 10.1l2.6-.7.5-2.6M19.2 13.9l-2.6.7-.5 2.6M19.2 10.1l-2.6-.7-.5-2.6M4.8 13.9l2.6.7.5 2.6" stroke-width="1.35"/></svg>`;

function ensureNy2027Snowfall(active) {
  const existing = $('#ny2027Snowfall');
  if (!active || IN_SHOWCASE) {
    if (existing) existing.remove();
    return;
  }
  if (existing || !phoneScreen) return;
  const layer = document.createElement('div');
  layer.id = 'ny2027Snowfall';
  layer.className = 'ny2027-snowfall';
  layer.setAttribute('aria-hidden', 'true');
  const presets = [
    [6, 14, 9.6, -1.2, 18, 'ice'],
    [14, 10, 11.4, -6.5, -14, 'sky'],
    [22, 13, 8.9, -3.4, 20, 'rose'],
    [30, 11, 12.4, -8.1, -18, 'ice'],
    [39, 15, 10.2, -2.0, 15, 'gold'],
    [48, 10, 9.8, -5.8, -14, 'sky'],
    [57, 14, 11.6, -0.9, 22, 'ice'],
    [65, 11, 8.7, -7.2, -16, 'rose'],
    [73, 15, 10.8, -4.1, 18, 'sky'],
    [82, 11, 12.1, -9.0, -20, 'gold'],
    [90, 13, 9.4, -2.8, 14, 'ice'],
    [95, 10, 11.0, -6.0, -15, 'sky'],
    [26, 12, 13.0, -10.2, 12, 'sky'],
    [70, 12, 12.6, -4.8, -14, 'rose'],
  ];
  layer.innerHTML = presets
    .map(
      ([left, size, dur, delay, sway, tone]) =>
        `<span class="ny-flake tone-${tone}" style="left:${left}%;width:${size}px;height:${size}px;--ny-dur:${dur}s;--ny-delay:${delay}s;--ny-sway:${sway}px">${NY_SNOWFLAKE_SVG}</span>`
    )
    .join('');
  phoneScreen.appendChild(layer);
}

/** 元旦限定：点赞 / 双击点赞 / 倒数跳秒时迸发金色星芒微粒（✦） */
function spawnNy2027GoldSparks(x, y, count = 6, { allowInCountdown = false } = {}) {
  if ((!isNy2027Active() && !allowInCountdown) || !motionAllowed()) return;
  for (let i = 0; i < count; i++) {
    const spark = document.createElement('span');
    spark.className = 'ny-gold-spark';
    spark.textContent = i % 2 === 0 ? '✦' : '★';
    spark.setAttribute('aria-hidden', 'true');
    spark.style.left = `${x}px`;
    spark.style.top = `${y}px`;
    spark.style.color = i % 3 === 0 ? '#f59e0b' : i % 3 === 1 ? '#fde68a' : '#fb7185';
    document.body.appendChild(spark);
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const dist = 28 + Math.random() * 34;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist - 10;
    const rot = (Math.random() > 0.5 ? 1 : -1) * (40 + Math.round(Math.random() * 60));
    const anim = playMotion(
      spark,
      [
        { transform: 'translate(-50%, -50%) scale(0.3) rotate(0deg)', opacity: 0 },
        { transform: `translate(calc(-50% + ${dx * 0.55}px), calc(-50% + ${dy * 0.55}px)) scale(1.2) rotate(${rot * 0.5}deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.45) rotate(${rot}deg)`, opacity: 0 },
      ],
      { duration: 660 + Math.round(Math.random() * 140), easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' }
    );
    anim.onfinish = () => spark.remove();
    anim.oncancel = () => spark.remove();
    setTimeout(() => spark.remove(), 980);
  }
}

/** 华丽彩带与金星雨生成器（用于开屏插屏结尾与倒计时归零盛典） */
function spawnNy2027ConfettiRain(container, count = 34) {
  if (!container || !motionAllowed()) return;
  const wrap = document.createElement('div');
  wrap.className = 'ny-confetti-layer';
  wrap.setAttribute('aria-hidden', 'true');
  const colors = ['#fde68a', '#f59e0b', '#fb7185', '#ff4d6d', '#7dd3fc', '#ffffff', '#c084fc'];
  let html = '';
  for (let i = 0; i < count; i++) {
    const left = (Math.random() * 96 + 2).toFixed(1);
    const delay = (Math.random() * 0.75).toFixed(2);
    const dur = (1.6 + Math.random() * 1.4).toFixed(2);
    const drift = Math.round((Math.random() - 0.5) * 90);
    const spin = Math.round((Math.random() > 0.5 ? 1 : -1) * (240 + Math.random() * 320));
    const isStar = i % 4 === 0;
    const col = colors[i % colors.length];
    if (isStar) {
      html += `<span class="ny-conf-star" style="left:${left}%;color:${col};--c-delay:${delay}s;--c-dur:${dur}s;--c-drift:${drift}px;--c-spin:${spin}deg">✦</span>`;
    } else {
      const w = 5 + Math.round(Math.random() * 4);
      const h = 9 + Math.round(Math.random() * 7);
      html += `<i class="ny-conf-ribbon" style="left:${left}%;width:${w}px;height:${h}px;background:${col};--c-delay:${delay}s;--c-dur:${dur}s;--c-drift:${drift}px;--c-spin:${spin}deg"></i>`;
    }
  }
  wrap.innerHTML = html;
  container.appendChild(wrap);
}

/**
 * 通用 Canvas 拖尾礼花引擎（支持升空光尾、双层菊花礼花、金粉垂落雨）
 */
function runNy2027FireworkCanvas(canvas, hostEl, waves, { maxDuration = 4600, grand = false, isStopped } = {}) {
  if (!canvas || !hostEl || !motionAllowed()) return () => {};
  const rect = hostEl.getBoundingClientRect();
  const w = Math.max(320, Math.round(rect.width));
  const h = Math.max(560, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  ctx.scale(dpr, dpr);

  const palettes = [
    ['#fde68a', '#f59e0b', '#fffbeb'],
    ['#fb7185', '#e11d48', '#fde68a'],
    ['#7dd3fc', '#fde68a', '#ffffff'],
    ['#f59e0b', '#fb7185', '#c084fc'],
  ];
  const rockets = [];
  const sparks = [];
  const timers = [];
  let rafId = 0;

  const launchRocket = (targetX, targetY, paletteIdx, big = false) => {
    rockets.push({
      x: targetX + (Math.random() - 0.5) * 34,
      y: h * 0.78,
      tx: targetX,
      ty: targetY,
      palette: palettes[paletteIdx % palettes.length],
      progress: 0,
      big,
    });
  };

  const explode = (cx, cy, palette, big = false) => {
    const outer = big ? 52 : grand ? 40 : 32;
    for (let i = 0; i < outer; i++) {
      const ang = (Math.PI * 2 * i) / outer + (Math.random() - 0.5) * 0.14;
      const spd = (big ? 2.4 : 1.9) + Math.random() * (big ? 4.4 : 3.6);
      sparks.push({
        x: cx,
        y: cy,
        px: cx,
        py: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.45,
        size: (big ? 2.1 : 1.7) + Math.random() * 1.8,
        color: palette[i % palette.length],
        alpha: 1,
        decay: (big ? 0.01 : 0.013) + Math.random() * 0.009,
      });
    }
    const inner = big ? 24 : 14;
    for (let i = 0; i < inner; i++) {
      const ang = (Math.PI * 2 * i) / inner;
      const spd = 0.9 + Math.random() * (big ? 2.0 : 1.4);
      sparks.push({
        x: cx,
        y: cy,
        px: cx,
        py: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 1.6,
        color: '#fffbeb',
        alpha: 1,
        decay: 0.015,
      });
    }
  };

  waves.forEach(([rx, ry, pal, delay, big]) => {
    if (delay === 0) launchRocket(w * rx, h * ry, pal, Boolean(big));
    else timers.push(setTimeout(() => !isStopped() && launchRocket(w * rx, h * ry, pal, Boolean(big)), delay));
  });

  const startAt = performance.now();
  const tick = (now) => {
    if (isStopped()) return;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      const prevX = r.x;
      const prevY = r.y;
      r.progress += 0.064;
      const t = 1 - Math.pow(1 - Math.min(1, r.progress), 2.2);
      r.x = r.x + (r.tx - r.x) * 0.18;
      r.y = h * 0.78 + (r.ty - h * 0.78) * t;
      ctx.strokeStyle = r.palette[0];
      ctx.lineWidth = r.big ? 2.6 : 2.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(r.x, r.y);
      ctx.stroke();
      if (r.progress >= 1) {
        explode(r.tx, r.ty, r.palette, r.big);
        rockets.splice(i, 1);
      }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.px = p.x;
      p.py = p.y;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.048;
      p.vx *= 0.976;
      p.alpha -= p.decay;
      if (p.alpha <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    if (now - startAt < maxDuration) {
      rafId = requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
  };
  rafId = requestAnimationFrame(tick);

  return () => {
    timers.forEach((t) => clearTimeout(t));
    cancelAnimationFrame(rafId);
  };
}

/**
 * 第一幕：2027 元旦全屏开屏插屏动画（5.2 秒三段式电影编排，右上角随时可跳过）
 * 0.0s–1.8s：发光纸飞机以自然平缓仰角滑翔飞掠四校校徽，依次点亮四校金色光环
 * 1.8s–3.5s：鎏金 2027 居中盛大绽放，4 波礼花交错升空
 * 3.5s–5.2s：华丽谢幕 —— 中心金色扩光环 + 36 枚彩带星雨漫天飘洒 + 金色礼花齐放 + 径向舒展揭幕衔接第二幕
 */
function playNy2027InterstitialSplash(onComplete, { force = false } = {}) {
  if (IN_SHOWCASE || !phoneScreen) {
    if (onComplete) onComplete();
    return;
  }
  if (!force) {
    try {
      if (sessionStorage.getItem(NY2027_SPLASH_KEY) === '1' && !NY2027_PREVIEW_ACTIVE && !NY2027_PREVIEW_COUNTDOWN) {
        if (onComplete) onComplete();
        return;
      }
      sessionStorage.setItem(NY2027_SPLASH_KEY, '1');
    } catch {}
  }

  $('#ny2027Splash')?.remove();
  const splash = document.createElement('div');
  splash.id = 'ny2027Splash';
  splash.className = 'ny-splash';
  const modeNote = isNy2027CountdownNow() ? '即将衔接 2027 跨年倒计时…' : '2027 新岁启程 · 正在揭开四校晴空…';
  splash.innerHTML = `
    <canvas class="ny-splash-canvas" id="nySplashCanvas" aria-hidden="true"></canvas>
    <div class="ny-splash-aurora" aria-hidden="true"></div>
    <span class="ny-splash-bloom-ring" id="nySplashBloomRing" aria-hidden="true"></span>
    <span class="ny-splash-bloom-ring second" id="nySplashBloomRing2" aria-hidden="true"></span>
    <button type="button" class="ny-splash-skip lg-tactile" id="nySplashSkipBtn">跳过</button>

    <div class="ny-splash-center">
      <div class="ny-splash-kicker">PAPER PLANE · 元旦跨年贺岁</div>
      <div class="ny-splash-year">2027</div>
      <div class="ny-splash-sub">一只纸飞机，飞跃巩义四校新岁</div>

      <!-- 纸飞机以平缓自然仰角轻盈掠过四校校徽正上方 -->
      <div class="ny-splash-flyover">
        <div class="ny-splash-plane-track" aria-hidden="true">
          <svg class="ny-splash-arc" viewBox="0 0 340 76" fill="none">
            <path class="ny-splash-arc-path" d="M 10 62 Q 168 18 330 20" stroke="url(#nyArcGrad)" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="5 6"/>
            <defs>
              <linearGradient id="nyArcGrad" x1="0" y1="0.8" x2="1" y2="0.2">
                <stop offset="0%" stop-color="rgba(253,230,138,0)"/>
                <stop offset="48%" stop-color="rgba(253,230,138,0.88)"/>
                <stop offset="100%" stop-color="rgba(125,211,252,0.96)"/>
              </linearGradient>
            </defs>
          </svg>
          <span class="ny-splash-plane">
            <!-- SVG 原生指向右上 45°，经顺时针回正 +26°~+36° 后与平缓滑翔弧线严丝合缝贴合 -->
            <svg viewBox="0 0 28 28" width="32" height="32" fill="none">
              <path d="M26 2L11.5 16.5M26 2L17.5 26L11.5 16.5L2 10.5L26 2Z" fill="url(#nyPlaneFill)" stroke="#ffffff" stroke-width="1.35" stroke-linejoin="round"/>
              <defs>
                <linearGradient id="nyPlaneFill" x1="2" y1="26" x2="26" y2="2">
                  <stop offset="0%" stop-color="#fde68a"/>
                  <stop offset="55%" stop-color="#7dd3fc"/>
                  <stop offset="100%" stop-color="#ffffff"/>
                </linearGradient>
              </defs>
            </svg>
          </span>
        </div>

        <div class="ny-splash-emblems">
          <img src="icons/school-zihua.png" alt="子华" width="30" height="30" style="--emb-delay:0.55s" />
          <img src="icons/school-sancai.png" alt="三彩" width="30" height="30" style="--emb-delay:0.82s" />
          <img src="icons/school-yichu.png" alt="一初" width="30" height="30" style="--emb-delay:1.08s" />
          <img src="icons/school-sichu.png" alt="四初" width="30" height="30" style="--emb-delay:1.34s" />
        </div>
      </div>

      <div class="ny-splash-finale-line" id="nySplashFinaleLine">✨ 2027 新年快乐 · 四校晴空启航 ✨</div>
    </div>

    <div class="ny-splash-foot">
      <span>${esc(modeNote)}</span>
      <div class="ny-splash-progress"><i></i></div>
    </div>`;
  phoneScreen.appendChild(splash);

  let done = false;
  const timers = [];
  let stopFw = () => {};

  const finish = () => {
    if (done) return;
    done = true;
    timers.forEach((t) => clearTimeout(t));
    stopFw();
    splash.classList.add('leaving');
    setTimeout(() => {
      splash.remove();
      if (onComplete) onComplete();
    }, 560);
  };

  splash.querySelector('#nySplashSkipBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    fx('tap');
    finish();
  });

  if (motionAllowed()) {
    // 3.4 秒进入华丽谢幕高潮：中心双层金环扩光 + 彩带星雨漫天飘洒 + 结尾金色祝语亮起
    timers.push(
      setTimeout(() => {
        if (done) return;
        splash.classList.add('is-climax');
        spawnNy2027ConfettiRain(splash, 38);
        if (typeof fx === 'function') fx('like');
      }, 3350)
    );
    stopFw = runNy2027FireworkCanvas(
      splash.querySelector('#nySplashCanvas'),
      phoneScreen,
      [
        [0.24, 0.22, 0, 420, false],
        [0.78, 0.2, 1, 920, false],
        [0.5, 0.26, 2, 1680, false],
        [0.28, 0.3, 3, 2550, false],
        [0.74, 0.28, 0, 2950, false],
        // 3.4 秒华丽结尾压轴大礼花齐放
        [0.5, 0.24, 0, 3380, true],
        [0.22, 0.25, 1, 3580, false],
        [0.8, 0.24, 2, 3720, false],
      ],
      { maxDuration: 5100, grand: true, isStopped: () => done }
    );
    timers.push(setTimeout(finish, 5200));
  } else {
    timers.push(setTimeout(finish, 2200));
  }
}

function ensureNy2027Decorations(active) {
  const brandCenter = $('.x-brand-center');
  if (brandCenter) {
    let tag = brandCenter.querySelector('.ny2027-brand-pill');
    if (active && !tag) {
      tag = document.createElement('span');
      tag.className = 'ny2027-brand-pill';
      tag.textContent = '2027';
      brandCenter.appendChild(tag);
    } else if (!active && tag) {
      tag.remove();
    }
  }

  const tabBar = $('#bottomTabBar');
  if (tabBar) {
    const existing = $('#nyDockSnowSvg');
    if (active && !existing) {
      tabBar.insertAdjacentHTML('beforeend', ny2027DockSnowMarkup());
    } else if (!active && existing) {
      existing.remove();
    }
  }
  const fab = $('#openComposeFab');
  if (fab) {
    const existingFab = $('#nyFabSnowSvg');
    if (active && !existingFab) {
      fab.insertAdjacentHTML('beforeend', ny2027FabSnowMarkup());
    } else if (!active && existingFab) {
      existingFab.remove();
    }
  }

  ensureNy2027Snowfall(active);
  renderNy2027FeedBanner();
}

function updateFlipTile(el, val) {
  if (!el || el.textContent === val) return;
  el.textContent = val;
  if (!motionAllowed()) return;
  el.classList.remove('is-flipping');
  void el.offsetWidth;
  el.classList.add('is-flipping');
}

function renderNy2027FeedBanner() {
  const ribbon = $('.x-filter-ribbon');
  if (!ribbon) return;
  let banner = $('#ny2027FeedBanner');
  const dismissed = !NY2027_PREVIEW_ACTIVE && !NY2027_PREVIEW_COUNTDOWN && sessionStorage.getItem(NY2027_BANNER_DISMISSED_KEY) === '1';

  if (isNy2027Active() && !dismissed) {
    if (!banner || banner.dataset.mode !== 'active') {
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'ny2027FeedBanner';
        ribbon.before(banner);
      }
      banner.className = 'ny2027-banner';
      banner.dataset.mode = 'active';
      banner.innerHTML = `
        <div class="ny2027-banner-copy">
          <strong>🎆 2027 新年快乐 · 跨年限定已点亮</strong>
          <span>写下 #2027新年愿望 或今日签到，领限定称号「2027 跨年星光」</span>
        </div>
        <div class="ny2027-banner-actions">
          <button type="button" class="ny2027-fw-btn lg-tactile" id="ny2027ReplayFwBtn" title="重看跨年开屏插屏与烟花" aria-label="重看跨年插屏与烟花">🎆</button>
          <button type="button" class="ny2027-wish-btn lg-tactile" id="ny2027QuickWishBtn">去许愿</button>
          <button type="button" class="ny2027-close-btn" id="ny2027DismissBannerBtn" aria-label="收起新年提示">✕</button>
        </div>`;
    }
    return;
  }

  if (isNy2027CountdownNow()) {
    const target = NY2027_PREVIEW_COUNTDOWN ? ny2027DemoTargetMs || Date.now() + 13400 : NY2027_START;
    const totalWindow = NY2027_PREVIEW_COUNTDOWN ? 13000 : NY2027_START - NY2027_COUNTDOWN_START;
    const remMs = Math.max(0, target - Date.now());
    const remSec = Math.max(0, Math.ceil(remMs / 1000));
    const hh = String(Math.floor(remSec / 3600)).padStart(2, '0');
    const mm = String(Math.floor((remSec % 3600) / 60)).padStart(2, '0');
    const ss = String(remSec % 60).padStart(2, '0');
    const pct = Math.min(100, Math.max(4, Math.round((1 - remMs / totalWindow) * 100)));

    if (!banner || banner.dataset.mode !== 'countdown') {
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'ny2027FeedBanner';
        ribbon.before(banner);
      }
      banner.className = 'ny2027-banner is-countdown';
      banner.dataset.mode = 'countdown';
      banner.innerHTML = `
        <div class="ny-cd-left">
          <div class="ny-cd-kicker"><span class="ny-cd-dot"></span><span>2026 → 2027 跨年倒数</span></div>
          <div class="ny-cd-sub">最后 10 秒开启全屏星环倒数与盛大跨年烟花</div>
        </div>
        <div class="ny-cd-clock tabular-nums" aria-live="polite">
          <span class="ny-cd-tile" id="nyCdH">${hh}</span><i class="ny-cd-sep">:</i>
          <span class="ny-cd-tile" id="nyCdM">${mm}</span><i class="ny-cd-sep">:</i>
          <span class="ny-cd-tile is-sec" id="nyCdS">${ss}</span>
        </div>
        <div class="ny-cd-bar" aria-hidden="true"><i id="nyCdBarFill" style="width:${pct}%"></i></div>`;
    } else {
      updateFlipTile($('#nyCdH'), hh);
      updateFlipTile($('#nyCdM'), mm);
      updateFlipTile($('#nyCdS'), ss);
      const fill = $('#nyCdBarFill');
      if (fill) fill.style.width = `${pct}%`;
    }

    if (remSec <= 10 && remSec >= 1 && !ny2027FinaleSkipped && !IN_SHOWCASE && !$('#ny2027Splash')) {
      updateNy2027FinaleStage(remSec);
    }
    return;
  }

  if (banner) banner.remove();
}

function ensureNy2027FinaleStage() {
  let stage = $('#ny2027FinaleStage');
  if (stage) return stage;
  stage = document.createElement('div');
  stage.id = 'ny2027FinaleStage';
  stage.className = 'ny-finale-stage';
  stage.innerHTML = `
    <canvas class="ny-finale-canvas" id="nyFinaleCanvas" aria-hidden="true"></canvas>
    <div class="ny-finale-stars" aria-hidden="true">
      <span style="top:14%;left:18%;animation-delay:0s"></span>
      <span style="top:22%;right:20%;animation-delay:0.6s"></span>
      <span style="top:36%;left:12%;animation-delay:1.1s"></span>
      <span style="top:64%;right:14%;animation-delay:0.4s"></span>
      <span style="top:74%;left:22%;animation-delay:1.5s"></span>
      <span style="top:28%;left:76%;animation-delay:0.9s"></span>
    </div>
    <button type="button" class="ny-finale-skip lg-tactile" id="nyFinaleSkipBtn">跳过</button>
    <div class="ny-finale-kicker">PAPER PLANE · 2026 → 2027</div>
    <div class="ny-finale-ring-wrap">
      <span class="ny-finale-pulse" id="nyFinalePulse" aria-hidden="true"></span>
      <span class="ny-finale-pulse second" id="nyFinalePulse2" aria-hidden="true"></span>
      <svg class="ny-finale-svg" viewBox="0 0 220 220" aria-hidden="true">
        <defs>
          <linearGradient id="nyRingGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#fde68a"/>
            <stop offset="52%" stop-color="#f59e0b"/>
            <stop offset="100%" stop-color="#fb7185"/>
          </linearGradient>
        </defs>
        <circle class="ny-ring-track" cx="110" cy="110" r="92"/>
        <circle class="ny-ring-arc" id="nyFinaleArc" cx="110" cy="110" r="92" stroke="url(#nyRingGrad)"/>
      </svg>
      <div class="ny-finale-num tabular-nums" id="nyFinaleNum">10</div>
    </div>
    <div class="ny-finale-caption" id="nyFinaleCaption">2026 即将落幕 · 纸飞机蓄力起飞</div>
    <div class="ny-finale-schools">子华中学 · 三彩实验 · 第一初中 · 第四初中 一起跨年</div>`;
  phoneScreen.appendChild(stage);
  stage.querySelector('#nyFinaleSkipBtn')?.addEventListener('click', () => {
    ny2027FinaleSkipped = true;
    stage.classList.add('leaving');
    setTimeout(() => stage.remove(), 350);
  });
  return stage;
}

function updateNy2027FinaleStage(sec) {
  if (sec === ny2027LastCdSec) return;
  ny2027LastCdSec = sec;
  const stage = ensureNy2027FinaleStage();
  const numEl = stage.querySelector('#nyFinaleNum');
  const arcEl = stage.querySelector('#nyFinaleArc');
  const capEl = stage.querySelector('#nyFinaleCaption');
  const pulse1 = stage.querySelector('#nyFinalePulse');
  const pulse2 = stage.querySelector('#nyFinalePulse2');

  const isUrgent = sec <= 3;
  stage.classList.toggle('is-urgent', isUrgent);

  if (numEl) {
    numEl.textContent = String(sec);
    if (motionAllowed()) {
      playMotion(
        numEl,
        [
          { transform: 'scale(1.65)', opacity: 0, filter: 'blur(6px)' },
          { transform: 'scale(0.92)', opacity: 1, filter: 'blur(0)', offset: 0.42 },
          { transform: 'scale(1.04)', opacity: 1, offset: 0.68 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        { duration: 640, easing: springEasing('bouncy') }
      );
    }
  }

  if (arcEl) {
    const circ = 578.05;
    arcEl.style.strokeDashoffset = String(circ * (1 - sec / 10));
  }

  [pulse1, pulse2].forEach((p, idx) => {
    if (!p || !motionAllowed()) return;
    playMotion(
      p,
      [
        { transform: 'translate(-50%, -50%) scale(0.88)', opacity: isUrgent ? 0.85 : 0.55 },
        { transform: `translate(-50%, -50%) scale(${isUrgent ? 1.72 : 1.48})`, opacity: 0 },
      ],
      { duration: 860, delay: idx * 140, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
    );
  });

  if (numEl && motionAllowed()) {
    const r = numEl.getBoundingClientRect();
    spawnNy2027GoldSparks(r.left + r.width / 2, r.top + r.height / 2, isUrgent ? 10 : 5, { allowInCountdown: true });
  }

  if (capEl) {
    capEl.textContent =
      sec >= 6
        ? '2026 即将落幕 · 纸飞机蓄力起飞'
        : sec >= 4
          ? '和四校同学一起倒数最后几秒'
          : '准备好迎接 2027 的第一束星光 ✨';
  }

  if (typeof fx === 'function') fx(isUrgent ? 'switch' : 'tap');
}

/** 倒计时归零 00:00:00 的超华丽 4.2 秒跨年盛典结尾（12 波礼花 + 彩带星雨 + 金光爆发 + 优雅揭幕进入元旦主题） */
function finishNy2027FinaleWithBloom(onAfterFinale) {
  const stage = $('#ny2027FinaleStage');
  if (!stage) {
    if (onAfterFinale) onAfterFinale();
    return;
  }
  const numEl = stage.querySelector('#nyFinaleNum');
  const capEl = stage.querySelector('#nyFinaleCaption');
  const arcEl = stage.querySelector('#nyFinaleArc');
  const kickerEl = stage.querySelector('.ny-finale-kicker');
  const skipBtn = stage.querySelector('#nyFinaleSkipBtn');
  if (skipBtn) skipBtn.textContent = '进入 2027';

  stage.classList.add('is-zero');
  if (arcEl) arcEl.style.strokeDashoffset = '0';
  if (kickerEl) kickerEl.textContent = 'HAPPY NEW YEAR · 2027';
  if (numEl) {
    numEl.textContent = '2027';
    numEl.classList.add('is-year');
    if (motionAllowed()) {
      playMotion(
        numEl,
        [
          { transform: 'scale(0.3)', opacity: 0, filter: 'blur(10px)' },
          { transform: 'scale(1.18)', opacity: 1, filter: 'blur(0)', offset: 0.44 },
          { transform: 'scale(0.98)', opacity: 1, offset: 0.72 },
          { transform: 'scale(1.04)', opacity: 1 },
        ],
        { duration: 920, easing: springEasing('bouncy') }
      );
    }
  }
  if (capEl) capEl.textContent = '🎆 2027 新年快乐 · 愿纸飞机载满四校晴空！';

  // 盛典彩带星雨 + 中心金环双波爆发 + 12 波盛大礼花齐放
  spawnNy2027ConfettiRain(stage, 52);
  if (typeof fx === 'function') fx('like');

  let closed = false;
  const stopFw = runNy2027FireworkCanvas(
    stage.querySelector('#nyFinaleCanvas'),
    phoneScreen,
    [
      [0.5, 0.24, 0, 0, true],
      [0.2, 0.26, 1, 180, false],
      [0.8, 0.24, 2, 320, false],
      [0.34, 0.18, 3, 620, false],
      [0.68, 0.2, 0, 860, false],
      [0.5, 0.3, 1, 1180, true],
      [0.24, 0.34, 2, 1520, false],
      [0.76, 0.32, 3, 1780, false],
      [0.42, 0.2, 0, 2120, false],
      [0.62, 0.22, 1, 2420, false],
      [0.5, 0.26, 0, 2760, true],
      [0.3, 0.28, 2, 3050, false],
    ],
    { maxDuration: 4200, grand: true, isStopped: () => closed }
  );

  const exitStage = () => {
    if (closed) return;
    closed = true;
    stopFw();
    stage.classList.add('leaving');
    setTimeout(() => {
      stage.remove();
      if (onAfterFinale) onAfterFinale();
    }, 560);
  };

  skipBtn?.addEventListener('click', exitStage, { once: true });
  setTimeout(exitStage, motionAllowed() ? 4200 : 2000);
}

/** 第二幕延续：跨年升空拖尾烟花 + 液态玻璃贺卡胶囊 */
function playNy2027FireworksGreeting({ force = false, grand = false } = {}) {
  if (!isNy2027Active() || IN_SHOWCASE) return;
  if (!force) {
    try {
      if (localStorage.getItem(NY2027_GREETED_KEY) === '1' && !NY2027_PREVIEW_ACTIVE) return;
      localStorage.setItem(NY2027_GREETED_KEY, '1');
    } catch {}
  }

  $('#ny2027Overlay')?.remove();

  const overlay = document.createElement('div');
  overlay.id = 'ny2027Overlay';
  overlay.className = 'ny2027-overlay';
  overlay.innerHTML = `
    <canvas class="ny2027-fw-canvas" id="ny2027FwCanvas" aria-hidden="true"></canvas>
    <div class="ny2027-greeting-pill lg-surface lg-surface-strong" role="status" aria-live="polite">
      <span class="ny2027-greeting-year">2027</span>
      <div class="ny2027-greeting-text">
        <strong>🎆 2027 新年快乐，纸飞机起飞！</strong>
        <span>愿新岁四校晴空常伴 · 点任意处继续逛墙</span>
      </div>
    </div>`;
  phoneScreen.appendChild(overlay);

  let closed = false;
  const waves = grand
    ? [
        [0.24, 0.24, 0, 0, false],
        [0.76, 0.22, 1, 200, false],
        [0.5, 0.26, 2, 460, true],
        [0.3, 0.34, 3, 860, false],
        [0.7, 0.32, 0, 1180, false],
        [0.5, 0.22, 1, 1620, true],
      ]
    : [
        [0.26, 0.25, 0, 0, false],
        [0.74, 0.22, 1, 280, false],
        [0.5, 0.28, 2, 680, true],
        [0.32, 0.34, 3, 1220, false],
        [0.68, 0.31, 0, 1620, false],
      ];

  const stopFw = runNy2027FireworkCanvas(overlay.querySelector('#ny2027FwCanvas'), phoneScreen, waves, {
    maxDuration: grand ? 4800 : 4200,
    grand,
    isStopped: () => closed,
  });

  const dismiss = () => {
    if (closed) return;
    closed = true;
    stopFw();
    overlay.classList.add('leaving');
    setTimeout(() => overlay.remove(), 380);
  };
  overlay.addEventListener('click', dismiss, { once: true });
  setTimeout(dismiss, grand ? 5000 : 4400);
}

function applyNy2027ThemeState() {
  const active = isNy2027Active();
  document.body.classList.toggle('theme-ny2027', active);
  ensureNy2027Decorations(active);
  if (typeof renderAiScenarioRow === 'function') renderAiScenarioRow();
  if (active && typeof LG !== 'undefined' && LG.syncTabs) {
    requestAnimationFrame(() => LG.syncTabs());
  }
}

function toggleNy2027ThemePreference() {
  if (!appState.preferences) appState.preferences = {};
  const next = appState.preferences.ny2027Enabled === false;
  appState.preferences.ny2027Enabled = next;
  save();
  applyNy2027ThemeState();
  if (next) playNy2027InterstitialSplash(() => playNy2027FireworksGreeting({ force: true }), { force: true });
  notifyToast(next ? '🎆 已开启 2027 元旦跨年限定主题' : '已切换回日常纸飞机主题', next ? 'orange' : 'blue');
}

function openNy2027WishCompose() {
  // 登录后仍从许愿入口继续。已有草稿、可见范围和其他表单字段沿用发帖页的处理。
  if (!requireAuth('发布校园动态', openNy2027WishCompose)) return;
  openComposeSheet('confess');
  if (publishingPost) return;
  const field = $('#composeSheet.open [data-tag-field="composeTags"]');
  if (!field) return;
  const tag = '2027新年愿望';
  const input = field.querySelector('.tag-field-input');
  const hidden = field.querySelector('input[type="hidden"]');
  const attach = () => {
    if (!field.isConnected || tagFieldTags(field).includes(tag)) return;
    if (input.value.trim() || tagFieldTags(field).length >= TAG_LIMIT) {
      notifyToast('先整理一下现有话题，给新年愿望留一个空位', 'orange');
      input.focus();
      return;
    }
    input.insertAdjacentHTML('beforebegin', tagTokenHtml(tag));
    syncTagField(field);
  };
  if (!ui.compose.restored) {
    attach();
  } else if (!tagFieldTags(field).includes(tag)) {
    const join = document.createElement('button');
    join.type = 'button';
    join.className = 'ny-join-draft';
    join.textContent = '给这份草稿加上 #' + tag;
    join.addEventListener('click', attach);
    hidden.addEventListener('input', () => {
      if (tagFieldTags(field).includes(tag)) join.remove();
    });
    field.closest('.field-card').prepend(join);
  }
  const ta = $('#composeText');
  if (ta && !ta.value.trim()) {
    ta.placeholder = '写下你的 2027 新年心愿、期末 FLAG 或给四校同学的跨年祝福…';
    ta.focus({ preventScroll: true });
  }
}

function startNy2027CountdownLoop() {
  if (NY2027_PREVIEW_COUNTDOWN) ny2027DemoTargetMs = Date.now() + 13400;
  ny2027LastCdSec = -1;
  ny2027FinaleSkipped = false;
  renderNy2027FeedBanner();
  clearInterval(ny2027CountdownTimer);
  ny2027CountdownTimer = setInterval(() => {
    const target = NY2027_PREVIEW_COUNTDOWN ? ny2027DemoTargetMs : NY2027_START;
    if (Date.now() >= target) {
      clearInterval(ny2027CountdownTimer);
      ny2027CountdownTimer = 0;
      ny2027ForcedOn = true;
      applyNy2027ThemeState();
      finishNy2027FinaleWithBloom(() => {
        playNy2027FireworksGreeting({ force: true, grand: false });
      });
      return;
    }
    renderNy2027FeedBanner();
  }, 200);
}

function initNy2027Theme() {
  applyNy2027ThemeState();

  phoneScreen?.addEventListener('click', (e) => {
    if (e.target.closest('#ny2027ReplayFwBtn')) {
      fx('like');
      playNy2027InterstitialSplash(() => playNy2027FireworksGreeting({ force: true, grand: true }), { force: true });
      return;
    }
    if (e.target.closest('#ny2027QuickWishBtn')) {
      fx('tap');
      openNy2027WishCompose();
      return;
    }
    if (e.target.closest('#ny2027DismissBannerBtn')) {
      fx('tap');
      try {
        sessionStorage.setItem(NY2027_BANNER_DISMISSED_KEY, '1');
      } catch {}
      $('#ny2027FeedBanner')?.remove();
      return;
    }
    const likeBtn = e.target.closest('[data-action="like"]');
    if (likeBtn && isNy2027Active() && !likeBtn.classList.contains('liked')) {
      const r = likeBtn.getBoundingClientRect();
      spawnNy2027GoldSparks(r.left + r.width / 2, r.top + r.height / 2, 5);
    }
  });

  if (isNy2027CountdownNow()) {
    playNy2027InterstitialSplash(() => startNy2027CountdownLoop());
  } else if (isNy2027Active()) {
    playNy2027InterstitialSplash(() => playNy2027FireworksGreeting());
  }
}
