/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 核心：运行环境、本地状态、全局常量与通用工具
 * 启动参数（官网演示 / 原生 App / 主屏幕模式）、appState 本地状态及默认偏好、
 * 称号权益目录、震动与点击光效、ui / social 运行时状态、用户与好友资料解析、DOM 快捷引用、esc / save。
 *
 * 拆分自原 js/app.js（v2.12.3）。js/app/ 下的文件按 app.html 中的顺序作为普通 <script> 依次加载，
 * 共享同一个全局作用域：任一文件顶层声明的函数和常量，其他文件都能直接使用。
 * 注意：顶层名称在所有文件之间不能重名；顶层直接执行的代码只能用到已加载文件里的名称
 * （函数在调用时才查找，所以函数体内可以引用任何文件里的函数）。启动入口在 main.js，必须最后加载。
 */
'use strict';

const D = window.CampusData;
const LG = window.LiquidGlass;
const Mod = window.CampusModeration;
const Cloud = window.CampusCloud;
const Feedback = window.CampusFeedback;

const urlParams = new URLSearchParams(window.location.search);
const IN_SHOWCASE = urlParams.get('showcase') === '1' || window.self !== window.top;
const IS_CAPACITOR = Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
// 安装包装在哪个系统上：'android' | 'ios'；网页（包括 iPhone 加到主屏幕的）是 'web'。更新方式按它分开（审查第 14 项）
const APP_PLATFORM = IS_CAPACITOR
  ? (window.Capacitor.getPlatform ? window.Capacitor.getPlatform() : 'android')
  : 'web';
const IS_STANDALONE =
  (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
  window.navigator.standalone === true;

let appState = D.loadState({ showcase: IN_SHOWCASE });
if (!Array.isArray(appState.reportedIds)) appState.reportedIds = [];
if (!Array.isArray(appState.blockedUsers)) appState.blockedUsers = [];
if (!Array.isArray(appState.readNotifIds)) appState.readNotifIds = [];
if (!appState.preferences) appState.preferences = { theme: 'light', glassTier: null, frameMode: 'device' };
if (!appState.preferences.fontScale) appState.preferences.fontScale = 'md';
if (typeof appState.preferences.showOnline !== 'boolean') appState.preferences.showOnline = true;
if (typeof appState.preferences.allowStrangerDm !== 'boolean') appState.preferences.allowStrangerDm = true;
if (typeof appState.preferences.hapticEnabled !== 'boolean') appState.preferences.hapticEnabled = true;
if (!appState.preferences.hapticLevel) appState.preferences.hapticLevel = 'medium';
if (typeof appState.preferences.soundEnabled !== 'boolean') appState.preferences.soundEnabled = true;
if (!appState.preferences.soundTheme) appState.preferences.soundTheme = 'droplet';
if (!appState.preferences.soundVolume) appState.preferences.soundVolume = 'normal';
if (!appState.preferences.accentColor) appState.preferences.accentColor = 'blue';
if (!appState.preferences.motionTier) appState.preferences.motionTier = 'rich';
if (typeof appState.preferences.notifyComment !== 'boolean') appState.preferences.notifyComment = true;
if (typeof appState.preferences.notifyLike !== 'boolean') appState.preferences.notifyLike = true;
if (typeof appState.preferences.notifyFriend !== 'boolean') appState.preferences.notifyFriend = true;

const ACCENT_PRESETS = {
  blue:   { label: '苹果蓝', light: '#007aff', dark: '#0a84ff', softL: 'rgba(0, 122, 255, 0.12)', softD: 'rgba(10, 132, 255, 0.2)' },
  pink:   { label: '樱花粉', light: '#ff2d55', dark: '#ff375f', softL: 'rgba(255, 45, 85, 0.12)', softD: 'rgba(255, 55, 95, 0.2)' },
  green:  { label: '青柚绿', light: '#28a745', dark: '#30d158', softL: 'rgba(40, 167, 69, 0.12)', softD: 'rgba(48, 209, 88, 0.2)' },
  purple: { label: '暮光紫', light: '#5856d6', dark: '#7d7aff', softL: 'rgba(88, 86, 214, 0.12)', softD: 'rgba(125, 122, 255, 0.2)' },
  orange: { label: '落日橙', light: '#ff8800', dark: '#ff9f0a', softL: 'rgba(255, 136, 0, 0.13)', softD: 'rgba(255, 159, 10, 0.2)' },
};

const AVATAR_COLORS = ['#007AFF', '#34C759', '#5856D6', '#FF9500', '#FF2D55', '#AF52DE', '#1C1C1E'];

// 公开助答使用固定机器身份，不是可登录的同学账号。
const CAMPUS_FISH_AI_UID = '00000000-0000-4000-8000-00000000f157';
const CAMPUS_FISH_AI_NAME = '蓝色大肥鱼 · AI';

function blockedUserName(uid, storedName = '') {
  if (uid === CAMPUS_FISH_AI_UID) return CAMPUS_FISH_AI_NAME;
  return storedName || resolveUserProfile(uid).nickname || '同学';
}

function isUserBlocked(uid) {
  if (!uid) return false;
  return (appState.blockedUsers || []).some((b) => (typeof b === 'string' ? b === uid : b && b.id === uid));
}

const APP_VERSION = '2.19.4';
// 累计正式发布序号（每满 5 个版本在应用内弹出重要更新汇总公告，发布前提前向站长告示正文）
const APP_RELEASE_SEQ = 64;
const MILESTONE_STEP = 5;

// ─── 四校联校统一目录（子华 × 三彩 × 一初 × 四初）───────────────
const SCHOOL_CATALOG = [
  { id: 'zihua', name: '子华中学', short: '子华', fullName: '巩义市子华初级中学', icon: 'icons/school-zihua.png', keywords: ['子华'] },
  { id: 'sancai', name: '三彩实验', short: '三彩', fullName: '巩义市三彩实验学校', icon: 'icons/school-sancai.png', keywords: ['三彩'] },
  { id: 'yichu', name: '第一初中', short: '一初', fullName: '巩义市第一初级中学', icon: 'icons/school-yichu.png', keywords: ['第一初', '一初', '巩义一中'] },
  { id: 'sichu', name: '第四初中', short: '四初', fullName: '巩义市第四初级中学', icon: 'icons/school-sichu.png', keywords: ['第四初', '四初', '巩义四中'] },
];

// 求助入口：树洞发帖页、大肥鱼聊天欢迎页的底下。12355 是共青团的全国青少年服务台（心理疏导、法律咨询）
function renderHelpLine() {
  return `<div class="help-line" role="note">
      <p>心里太难受、想找人说说？可以打 <strong>12355</strong> 青少年服务台，也可以找班主任或学校的心理老师。</p>
      <a class="help-line-call lg-tactile" href="tel:12355">拨打 12355</a>
    </div>`;
}

function getSchoolById(id) {
  return SCHOOL_CATALOG.find((s) => s.id === id) || null;
}

function textMatchesSchoolId(text, schoolId) {
  const sc = getSchoolById(schoolId);
  if (!sc) return false;
  const hay = String(text || '');
  return sc.keywords.some((kw) => hay.includes(kw));
}

function detectSchoolFromText(text) {
  const hay = String(text || '');
  if (!hay) return null;
  const matched = SCHOOL_CATALOG.filter((sc) => sc.keywords.some((kw) => hay.includes(kw)));
  // 仅当明确归属单校时返回（避免「子华 × 三彩 × 一初 × 四初」联校文案误标单校徽）
  return matched.length === 1 ? matched[0] : null;
}

function formatTok(n) {
  const v = Math.max(0, Number(n || 0));
  if (v >= 100000000) {
    const yi = v / 100000000;
    const str = Number.isInteger(yi) ? String(yi) : yi.toFixed(2).replace(/\.?0+$/, '');
    return `${str}亿 tok`;
  }
  if (v >= 10000) {
    const wan = v / 10000;
    const str = wan >= 100 || Number.isInteger(wan) ? String(Math.round(wan)) : wan.toFixed(1).replace(/\.0$/, '');
    return `${str}万 tok`;
  }
  return `${v.toLocaleString()} tok`;
}

// ─── 权益与称号系统目录（可扩展，通过服务端 entitlements 权益解锁） ──
const ENTITLEMENT_CATALOG = {
  official: {
    id: 'official',
    label: '官方',
    fullTitle: '樱雪の恋花 · 官方认证',
    desc: '雪花 × 樱花 × 恋心官方专属认证徽章，权益解锁后可装饰在昵称右侧',
    // 雪花六芒冰晶 × 五瓣樱花 × 中心绯红恋心（X 认证核心小徽章尺寸优化）
    svg: `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="pfSnowIce" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38BDF8"/><stop offset="100%" stop-color="#0284C7"/></linearGradient><linearGradient id="pfSakuraPink" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FF5C97"/><stop offset="55%" stop-color="#FF85B3"/><stop offset="100%" stop-color="#FFB8D4"/></linearGradient></defs><g stroke="url(#pfSnowIce)" stroke-width="1.55" stroke-linecap="round" fill="none"><path d="M12 1.4v21.2M2.8 6.7l18.4 10.6M21.2 6.7L2.8 17.3"/><path d="M10.2 3.4L12 5l1.8-1.6M10.2 20.6L12 19l1.8 1.6M4.7 5.7l.4 2.3-2.2.8M19.3 18.3l-.4-2.3 2.2-.8M19.3 5.7l-.4 2.3 2.2.8M4.7 18.3l.4-2.3-2.2-.8" stroke-width="1.2"/></g><g fill="url(#pfSakuraPink)" stroke="#FFFFFF" stroke-width="0.45"><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z"/><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z" transform="rotate(72 12 12)"/><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z" transform="rotate(144 12 12)"/><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z" transform="rotate(216 12 12)"/><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z" transform="rotate(288 12 12)"/></g><circle cx="12" cy="12" r="4.3" fill="#FF3B7F" stroke="#FFFFFF" stroke-width="0.9"/><path fill="#FFFFFF" d="M12 14.75l-.34-.31C10.1 13.02 9.1 12.1 9.1 11.02c0-.89.7-1.58 1.58-1.58.5 0 .98.24 1.32.61.34-.37.82-.61 1.32-.61.88 0 1.58.69 1.58 1.58 0 1.08-1 2-2.56 3.42l-.34.31z"/></svg>`,
  },
  ai_plus: {
    id: 'ai_plus',
    label: '订阅蓝标',
    fullTitle: '蓝色大肥鱼 · 订阅蓝标',
    desc: '开通蓝色大肥鱼大模型订阅即可解锁的 X 风格标志性蓝标认证，展示在昵称右侧',
    // X 风格 8 瓣电光蓝认证徽章（订阅用户专属标志性称号）
    svg: `<svg viewBox="0 0 22 22" aria-hidden="true"><defs><linearGradient id="pfSubBlue" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38BDF8"/><stop offset="48%" stop-color="#1D9BF0"/><stop offset="100%" stop-color="#0066FF"/></linearGradient></defs><path fill="url(#pfSubBlue)" d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816z"/><path fill="#FFFFFF" d="M9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z"/></svg>`,
  },
  // 签到解锁（supabase/v2_13_checkin_migration.sql）：连签 7 天、21 天
  sunshine_7d: {
    id: 'sunshine_7d',
    label: '晨光',
    fullTitle: '晨光 · 连签 7 天',
    desc: '连续签到 7 天解锁的称号：太阳刚从地平线升起来',
    svg: `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="pfSunrise" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FFC53D"/><stop offset="100%" stop-color="#FF7A1A"/></linearGradient></defs><g stroke="#FF8A00" stroke-width="1.8" stroke-linecap="round" fill="none"><path d="M12 2.4v2.8M4.3 5.8l1.9 1.9M19.7 5.8l-1.9 1.9M1.9 13.4h2.7M19.4 13.4h2.7"/><path d="M3 18.3h18M7 21.4h10"/></g><path fill="url(#pfSunrise)" d="M5.5 15.8a6.5 6.5 0 0 1 13 0z"/></svg>`,
  },
  paperplane_star: {
    id: 'paperplane_star',
    label: '纸飞机之星',
    fullTitle: '纸飞机之星 · 连签 21 天',
    desc: '连续签到 21 天解锁的限定称号：一颗载着纸飞机的星',
    svg: `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="pfPlaneStar" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#7C5CFF"/><stop offset="100%" stop-color="#1D9BF0"/></linearGradient></defs><path fill="url(#pfPlaneStar)" d="M12 1.6l2.95 6.15 6.75.8-5 4.65 1.35 6.7L12 16.55 5.95 19.9l1.35-6.7-5-4.65 6.75-.8z"/><path fill="#FFFFFF" d="M7.4 11.9l8.9-3.6-2.7 7.6-2-2.4-2.1 1.2.5-2.5z"/></svg>`,
  },
  ny_2027_star: {
    id: 'ny_2027_star',
    label: '2027星光',
    fullTitle: '2027 跨年星光 · 元旦限定',
    desc: '2027 元旦期间签到或许下新年愿望点亮的永久限定跨年称号',
    svg: `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="pfNy2027" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FDE68A"/><stop offset="52%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#C81E3A"/></linearGradient></defs><path fill="url(#pfNy2027)" d="M12 1.8l2.55 5.85 6.25.62-4.7 4.2 1.38 6.18L12 15.55 6.52 18.65l1.38-6.18-4.7-4.2 6.25-.62z"/><circle cx="12" cy="11.2" r="2.2" fill="#FFFBEB"/></svg>`,
  },
  chem_scholar: {
    id: 'chem_scholar',
    label: '校园化学家',
    fullTitle: '校园化学家 · 3D 实验室打卡',
    desc: '在纸飞机 3D 化学实验室完成九年级同步实验打卡解锁的专属探索徽章',
    svg: `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="pfChemGlass" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38BDF8"/><stop offset="55%" stop-color="#2563EB"/><stop offset="100%" stop-color="#8B5CF6"/></linearGradient></defs><path fill="url(#pfChemGlass)" d="M9 2.5h6a1 1 0 1 1 0 2h-.5v4.3l4.65 8.1A3 3 0 0 1 16.55 21.5H7.45a3 3 0 0 1-2.6-4.6L9.5 8.8V4.5H9a1 1 0 1 1 0-2z"/><path fill="#E0F2FE" opacity="0.92" d="M8.5 14.5h7l1.85 3.22a1.2 1.2 0 0 1-1.04 1.78H7.69a1.2 1.2 0 0 1-1.04-1.78L8.5 14.5z"/><circle cx="11" cy="16.8" r="1" fill="#38BDF8"/><circle cx="13.8" cy="17.6" r="0.8" fill="#60A5FA"/></svg>`,
  },
};

function isAiSubProfileActive(p) {
  if (!p) return true;
  if (Array.isArray(p.entitlements) && p.entitlements.includes('official')) return true;
  const exp = p.ai_expires_at || p.aiExpiresAt;
  if (!exp) return false;
  return new Date(exp).getTime() > Date.now();
}

let badgeSvgSeq = 0;

function renderBadgeSvg(id) {
  const item = id && ENTITLEMENT_CATALOG[id];
  if (!item || !item.svg) return '';
  // 为每次渲染生成独立渐变 ID，避免隐藏页签/弹窗内的同名 <linearGradient> 导致评论区徽章雪花与樱花渐变丢失
  const suffix = `_b${++badgeSvgSeq}`;
  return item.svg
    .replace(/id="(pf[A-Za-z0-9]+)"/g, (_, gid) => `id="${gid}${suffix}"`)
    .replace(/url\(#(pf[A-Za-z0-9]+)\)/g, (_, gid) => `url(#${gid}${suffix})`);
}

function renderTitleBadge(equippedTitle, size = 'sm', profile = null) {
  const id = String(equippedTitle || '').trim();
  const item = id && ENTITLEMENT_CATALOG[id];
  if (!item) return '';
  if (id === 'ai_plus' && profile && !isAiSubProfileActive(profile)) return '';
  const extraCls = id === 'ai_plus' ? 'blue-seal' : '';
  return `<span class="title-badge-icon ${size === 'lg' ? 'lg' : ''} ${extraCls}" data-badge-info="${esc(item.id)}" title="${esc(item.fullTitle)}" role="img" aria-label="${esc(item.fullTitle)}">${renderBadgeSvg(item.id)}</span>`;
}

function renderAvatarInner(avatarUrl, fallbackText) {
  const url = String(avatarUrl || '').trim();
  if (url && /^(https?:\/\/|data:image\/)/i.test(url)) {
    return `<img class="avatar-img" src="${esc(url)}" alt="" loading="lazy" />`;
  }
  return esc(fallbackText || '校');
}

function isOfficialProfile(p) {
  return Boolean(p && Array.isArray(p.entitlements) && p.entitlements.includes('official'));
}

function isOfficialPost(post, peerProf = null) {
  if (!post || post.isAnonymous) return false;
  if (post.meta && post.meta.isOfficial === true) return true;
  const prof = peerProf || (post.authorId ? social.profileMap[post.authorId] : null);
  return isOfficialProfile(prof);
}

function compareVersions(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function fx(type = 'tap', opts = {}) {
  if (IN_SHOWCASE) return;
  if (Feedback && Feedback.play) {
    Feedback.play(type, opts);
  } else if (opts.haptic !== false && navigator && navigator.vibrate) {
    try { navigator.vibrate(10); } catch {}
  }
}

function hapticTap(ms = 10) {
  if (ms >= 12) fx('like', { sound: false });
  else if (ms <= 7) fx('tap', { sound: false });
  else fx('refresh', { sound: false });
}

function spawnTapGlow(el, clientX, clientY) {
  if (!el || !motionAllowed()) return;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const glow = document.createElement('span');
  glow.className = 'tap-glow';
  const size = Math.max(rect.width, rect.height) * 0.95;
  glow.style.width = `${size}px`;
  glow.style.height = `${size}px`;
  glow.style.left = `${clientX ? clientX - rect.left : rect.width / 2}px`;
  glow.style.top = `${clientY ? clientY - rect.top : rect.height / 2}px`;
  el.appendChild(glow);
  setTimeout(() => glow.remove(), 520);
}

// 点赞：一圈光环扩散，8 颗粒子均匀散开、远近交错（改编自 DawnUI 爱心迸发 Heart Burst）
// DawnUI · PolyForm Noncommercial 1.0.0 · https://polyformproject.org/licenses/noncommercial/1.0.0
// Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
function spawnHeartSparks(anchorEl, color = '#FF2D55') {
  if (!anchorEl || !anchorEl.getBoundingClientRect || !motionAllowed()) return;
  const icon = anchorEl.querySelector('svg') || anchorEl;
  const rect = icon.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const ring = document.createElement('span');
  ring.className = 'like-ring';
  ring.style.left = `${cx}px`;
  ring.style.top = `${cy}px`;
  ring.style.borderColor = color;
  document.body.appendChild(ring);
  setTimeout(() => ring.remove(), 560);
  const colors = [color, '#FF6482', '#FF9F0A', color, '#AF52DE', '#FF6482', '#FF9F0A', color];
  for (let i = 0; i < 8; i++) {
    const dot = document.createElement('span');
    dot.className = 'heart-spark';
    const angle = (Math.PI * 2 * i) / 8 - Math.PI / 2;
    const dist = i % 2 ? 18 : 26;
    dot.style.left = `${cx}px`;
    dot.style.top = `${cy}px`;
    dot.style.background = colors[i % colors.length];
    dot.style.setProperty('--dx', `${Math.round(Math.cos(angle) * dist)}px`);
    dot.style.setProperty('--dy', `${Math.round(Math.sin(angle) * dist)}px`);
    document.body.appendChild(dot);
    setTimeout(() => dot.remove(), 560);
  }
}

const ui = {
  activeTab: 'feed',
  feedScope: 'all',        // 'all' 推荐 | 'friends' 好友
  feedCategory: 'all',
  feedSchool: 'all',       // 'all' | 'zihua' | 'sancai' | 'yichu' | 'sichu'
  feedSort: 'latest',
  hubTab: 'market',
  hubFilter: '全部',
  msgTab: 'chats',         // 'chats' | 'friends' | 'notifs'
  notifFilter: 'all',      // 'all' | 'engage' | 'friend' | 'system'
  cachedAnnouncement: null,
  authMode: 'login',       // 'login' | 'register'
  authWelcome: false,      // 登录页是不是打开 App 时自动弹出的那一次
  authChannel: 'phone',    // 'phone' | 'email'
  authSchool: '子华中学',   // '子华中学' | '三彩实验' | '第一初中' | '第四初中' | '其他学校'
  editSchool: '子华中学',
  editAvatarBg: '#007AFF',
  editAvatarUrl: '',
  editAvatarFile: null,
  editEquippedTitle: '',
  editingPostId: null,
  settingsPwdOpen: false,
  settingsGuidelineOpen: false,
  pendingDeepLinkPostId: null,
  cloudSyncingFirst: false,
  cloudSyncFailed: false,
  lastCloudSyncAt: 0,
  cloudSyncFailStreak: 0,   // 连续同步失败次数，成功后归零
  cloudSyncNoticeForced: false, // 手动刷新失败：不等第二次失败，马上说明列表是旧的
  feedRetrying: false,
  feedRetryFailed: false,
  feedSyncing: false,       // 有一次云端同步正在进行
  feedRecoveredAt: 0,       // 从同步失败里恢复的时间，提示条据此显示 3 秒「已恢复同步」
  expandedPosts: new Set(), // 列表里点过「展开全文」的长帖
  latestRelease: null,
  swWaitingWorker: null,
  feedAnimateNext: true,
  friendQuery: '',
  viewingUserId: null,
  forwardingPostId: null,
  activeSheet: null,
  detailPostId: null,
  detailReporting: false,
  commentAnon: false,
  fishStatus: null,
  activeChatId: null,
  searchQuery: '',
  ai: {
    sessions: [],
    activeSessionId: '',
    messages: [],
    sending: false,
    deepThink: false,
    deepThinkLevel: 'medium', // 'medium' | 'high'，严格不超过官方 high 档
    scenario: '',
    roleplay: null, // 角色扮演权限 { allowed, until, reason }，null 表示还没查到
    rpEditor: null, // 本次人设编辑，drafts 分开保留自定义与各模板的临时输入
    celebrate: null, // 刚到账：套餐页顶部翻出开通徽章 { planName, played }
    status: null,
    plans: [],
    codes: [],
    orders: [],
    selectedPlanId: 'ai_pro',
    activeOrder: null,
    countdownTimer: 0,
    pollTimer: 0,
    afdian: null,
    afdianOpenedAt: 0,
    afdianSyncedAt: 0,
    payEpoch: 0, // 退出或换号时加一：换号前发出的付款请求晚到也不再写回
  },
  compose: {
    ownerId: '',
    type: 'confess',
    isAnonymous: false,
    allowAiReply: true,
    pinned: false,
    visibility: 'public',  // 'public' | 'friends'
    mediaId: '',
    photos: [],  // 发帖多图（compose-photos.js）
    draftText: '',
    draftTags: '',
  },
};

// 云端好友与实时私信状态
const social = {
  profiles: [],
  profileMap: {},
  friendships: [],
  messages: [],
  searchResults: null,
};

function isUserOnline(lastSeenAt) {
  if (!lastSeenAt) return false;
  const t = new Date(lastSeenAt).getTime();
  return Number.isFinite(t) && Date.now() - t < 5 * 60 * 1000;
}

function formatPresenceText(lastSeenAt) {
  if (!lastSeenAt) return '近期活跃';
  const ts = new Date(lastSeenAt).getTime();
  if (!Number.isFinite(ts)) return '近期活跃';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 5) return '在线';
  if (diffMin < 60) return `${diffMin} 分钟前活跃`;
  if (diffMin < 1440) return `${Math.floor(diffMin / 60)} 小时前活跃`;
  return `${Math.floor(diffMin / 1440)} 天前活跃`;
}

function getFriendshipWith(targetUid) {
  const me = getActiveUser();
  if (!me || !targetUid) return { relation: 'none', row: null };
  if (me.id === targetUid) return { relation: 'self', row: null };
  const row = social.friendships.find(
    (f) =>
      (f.requester_id === me.id && f.addressee_id === targetUid) ||
      (f.requester_id === targetUid && f.addressee_id === me.id)
  );
  if (!row || row.status === 'rejected') return { relation: 'none', row: row || null };
  if (row.status === 'accepted') return { relation: 'friend', row };
  if (row.requester_id === me.id) return { relation: 'outgoing', row };
  return { relation: 'incoming', row };
}

function getAcceptedFriendIds() {
  const me = getActiveUser();
  const set = new Set();
  if (!me) return set;
  social.friendships.forEach((f) => {
    if (f.status === 'accepted') {
      if (f.requester_id === me.id) set.add(f.addressee_id);
      else if (f.addressee_id === me.id) set.add(f.requester_id);
    }
  });
  return set;
}

function getIncomingFriendRequests() {
  const me = getActiveUser();
  if (!me) return [];
  return social.friendships.filter((f) => f.status === 'pending' && f.addressee_id === me.id);
}

function resolveUserProfile(uid, fallbackPost = null) {
  const me = getActiveUser();
  if (me && uid === me.id) {
    return {
      id: me.id,
      nickname: me.name,
      college: me.college,
      avatar_bg: me.avatarBg,
      avatar_url: me.avatarUrl || '',
      entitlements: me.entitlements || [],
      equipped_title: me.equippedTitle || '',
      bio: me.bio || '',
      last_seen_at: new Date().toISOString(),
    };
  }
  if (social.profileMap[uid]) return social.profileMap[uid];
  const fromPost = fallbackPost || appState.posts.find((p) => p.authorId === uid && !p.isAnonymous);
  if (fromPost) {
    return {
      id: uid,
      nickname: fromPost.author || '校园同学',
      college: fromPost.college || '子华×三彩同学',
      avatar_bg: fromPost.avatarBg || '#007AFF',
      avatar_url: (fromPost.meta && fromPost.meta.avatarUrl) || '',
      entitlements: [],
      equipped_title: (fromPost.meta && fromPost.meta.equippedTitle) || '',
      bio: '',
      last_seen_at: null,
    };
  }
  return {
    id: uid,
    nickname: '校园同学',
    college: '子华×三彩同学',
    avatar_bg: '#007AFF',
    avatar_url: '',
    entitlements: [],
    equipped_title: '',
    bio: '',
    last_seen_at: null,
  };
}

function syncHeaderAvatar() {
  const btn = $('#xHeaderAvatarBtn');
  if (!btn) return;
  const me = getActiveUser();
  if (me) {
    btn.innerHTML = renderAvatarInner(me.avatarUrl, me.avatarText);
    btn.style.background = me.avatarBg || '#007AFF';
    btn.title = `${me.name} · 点击进入我的主页`;
  } else {
    btn.textContent = '登';
    btn.style.background = 'rgba(0, 122, 255, 0.88)';
    btn.title = '登录纸飞机账号';
  }
}

function getActiveUser() {
  const sess = Cloud && Cloud.getSession();
  if (!sess || !sess.user) return null;
  const cached = Cloud.getCachedProfile() || {};
  const live = social.profileMap[sess.user.id] || {};
  const p = { ...cached, ...live };
  const rawContact = p.email || (sess.user.user_metadata && sess.user.user_metadata.contact) || sess.user.email || '';
  const displayContact = Cloud.formatDisplayAccount ? Cloud.formatDisplayAccount(rawContact) : rawContact;
  const name = p.nickname || (sess.user.user_metadata && sess.user.user_metadata.nickname) || displayContact.split('@')[0] || '校园同学';
  const college = p.college || (sess.user.user_metadata && sess.user.user_metadata.college) || '本校同学';
  const avatarBg = p.avatar_bg || '#007AFF';
  const avatarUrl = p.avatar_url || '';
  const entitlements = Array.isArray(p.entitlements) ? p.entitlements : [];
  const isOfficial = entitlements.includes('official');
  const aiExpiresAt = p.ai_expires_at || null;
  const hasActiveSub = isOfficial || Boolean(aiExpiresAt && new Date(aiExpiresAt).getTime() > Date.now());
  const rawEquipped = p.equipped_title && entitlements.includes(p.equipped_title) ? p.equipped_title : '';
  const equippedTitle = rawEquipped === 'ai_plus' && !hasActiveSub ? '' : rawEquipped;
  const anonAlias = p.anon_alias || appState.user.anonAlias || D.pickAnonAlias();
  return {
    id: sess.user.id,
    email: displayContact,
    rawContact,
    name,
    college: isOfficial && (!p.college || p.college === '本校同学') ? '纸飞机官方' : college,
    avatarBg,
    avatarUrl,
    avatarText: name.slice(0, 1).toUpperCase(),
    entitlements,
    isOfficial,
    aiExpiresAt,
    hasActiveSub,
    equippedTitle,
    bio: p.bio || '',
    anonAlias,
    defaultAnon: Boolean(appState.user.defaultAnon),
  };
}

// 没登录先去登录。登录后回到原来的页面，resume 再把原来那一步打开（比如发帖页），
// 填好的内容都留着，但不会替你点发送 / 提交（审查第 23 项）。
function requireAuth(actionLabel, resume = null) {
  if (IN_SHOWCASE) return true;
  if (getActiveUser()) return true;
  openAuthSheet('login', { resume: { label: actionLabel, run: typeof resume === 'function' ? resume : null } });
  notifyToast(`请先登录校园账号后再${actionLabel}`, 'blue');
  return false;
}

function updateFullscreenIcons() {
  const isFull = document.body.classList.contains('is-web-fullscreen') || Boolean(document.fullscreenElement);
  const enterSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>';
  const exitSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>';
  document.querySelectorAll('[data-toggle-fullscreen]').forEach((btn) => {
    btn.innerHTML = isFull ? exitSvg : enterSvg;
    btn.title = isFull ? '退出全屏' : '全屏模式';
  });
}

function toggleFullscreen() {
  const currentlyFull = document.body.classList.contains('is-web-fullscreen') || Boolean(document.fullscreenElement);
  if (!currentlyFull) {
    document.body.classList.add('is-web-fullscreen');
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    notifyToast('已进入全屏模式', 'blue');
  } else {
    document.body.classList.remove('is-web-fullscreen');
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    notifyToast('已退出全屏模式', 'blue');
  }
  updateFullscreenIcons();
  requestAnimationFrame(() => LG.syncTabs());
}

const $ = (sel, root = document) => root.querySelector(sel);
const phoneScreen = $('#phoneScreen');
const scrollViewport = $('#scrollViewport');
const floatingTopbar = $('#floatingTopbar');
const topbarTitle = $('#topbarTitle');
const sheetBackdrop = $('#sheetBackdrop');
const appToast = $('#appToast');
const toastDot = $('#toastDot');
const toastText = $('#toastText');
const ptrIndicator = $('#ptrIndicator');
const ptrLabel = $('#ptrLabel');

const TYPE_LABELS = {
  confess: '表白墙',
  secret: '匿名树洞',
  lost: '失物招领',
  market: '闲置集市',
  carpool: '拼车搭子',
  poll: '校园投票',
  study: '学习互助',
};

// 卡片、通知、分享图上的分类名：树洞带昵称发出时（多是发给好友）不能叫「匿名树洞」
function postTypeLabel(post) {
  if (post?.type === 'secret' && !post.isAnonymous) {
    return post.meta?.visibility === 'friends' ? '好友树洞' : '树洞';
  }
  return TYPE_LABELS[post?.type] || '动态';
}

// 闲置价格：0 元是免费送；勾了「价格当面谈」或旧帖没有价格时写「面议」
function marketPriceText(meta = {}) {
  if (meta.priceMode === 'negotiable' || meta.price == null || meta.price === '') return '面议';
  const price = Number(meta.price);
  if (!Number.isFinite(price)) return '面议';
  return price === 0 ? '免费送' : `¥${price.toLocaleString()}`;
}

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function save() {
  D.saveState(appState, { showcase: IN_SHOWCASE });
}
