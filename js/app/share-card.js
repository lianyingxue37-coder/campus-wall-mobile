/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 帖子分享图
 * 转发面板里点「生成分享图」：把帖子画成一张竖版卡片（双校徽、作者、正文、首图、二维码），
 * 可以直接发到 QQ / 微信，或者保存下来发 QQ 空间、朋友圈、班级群。二维码指向 publicPostUrl()，扫一扫直接打开这条帖子。
 * - 匿名帖只画匿名昵称，不画校徽；好友可见的帖子只有作者本人能生成，免得被做成图发到公开的群里。
 * - 配图在别的域名上，要能跨域取到才画进去；取不到就写一行「帖子里有 N 张图」。
 * - 二维码编码用 js/vendor/qrcode-generator.js（Kazuhiko Arase，MIT）。
 * - 安装包里用原生分享（@capacitor/share + @capacitor/filesystem）；网页里能分享文件就弹系统分享，不能就下载图片。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

const SHARE_W = 1080;
const SHARE_PAD = 64;
const SHARE_FONT = '-apple-system, "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const SHARE_INK = '#1c1c1e';
const SHARE_MUTED = '#6c6c70'; // 白底 5.1:1
const SHARE_BLUE = '#0071e3'; // 白底 4.7:1
let shareCardJob = 0;
let shareCardResult = null; // { blob, url, filename, link }
let qrLibPromise = null;

// 按需懒加载 57.6 KB 二维码生成库：首屏零阻塞，仅在生成分享图或邀请海报时加载一次
function ensureQrCodeLib() {
  if (typeof window.qrcode === 'function') return Promise.resolve();
  if (qrLibPromise) return qrLibPromise;
  qrLibPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `js/vendor/qrcode-generator.js?v=${encodeURIComponent(typeof APP_VERSION !== 'undefined' ? APP_VERSION : '2.19.0')}`;
    s.onload = () => (typeof window.qrcode === 'function' ? resolve() : reject(new Error('二维码组件加载异常')));
    s.onerror = () => {
      qrLibPromise = null;
      reject(new Error('二维码组件加载失败，请检查网络后重试'));
    };
    document.head.appendChild(s);
  });
  return qrLibPromise;
}

function shareFont(weight, size) {
  return `${weight} ${size}px ${SHARE_FONT}`;
}

function loadShareImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// 帖子配图：先用 fetch 带跨域取下来变成本地地址，画布才能导出。取不到返回 null。
async function loadPostImageForCanvas(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) return null;
    const local = URL.createObjectURL(await res.blob());
    const img = await loadShareImage(local);
    return img ? { img, release: () => URL.revokeObjectURL(local) } : (URL.revokeObjectURL(local), null);
  } catch {
    return null;
  }
}

function shareRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 按宽度折行：中文逐字断，英文单词和链接尽量整个放；超出行数时最后一行补省略号
function wrapShareText(ctx, text, maxWidth, maxLines) {
  const lines = [];
  const paragraphs = String(text || '').replace(/\r/g, '').split('\n');
  paragraphs.forEach((para) => {
    if (!para.trim()) {
      if (lines.length && lines[lines.length - 1] !== '') lines.push('');
      return;
    }
    let line = '';
    const tokens = para.match(/[A-Za-z0-9_\-.:/@#%&=?+]+|\s+|[\s\S]/gu) || [];
    tokens.forEach((token) => {
      const next = line + token;
      if (ctx.measureText(next).width <= maxWidth) {
        line = next;
        return;
      }
      if (line.trim()) lines.push(line.trimEnd());
      line = token.trimStart();
      // 单个长单词或长链接比一行还宽：逐字再拆
      while (ctx.measureText(line).width > maxWidth) {
        const chars = Array.from(line);
        let cut = chars.length - 1;
        while (cut > 1 && ctx.measureText(chars.slice(0, cut).join('')).width > maxWidth) cut -= 1;
        lines.push(chars.slice(0, cut).join(''));
        line = chars.slice(cut).join('');
      }
    });
    if (line.trim()) lines.push(line.trimEnd());
  });
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  if (lines.length <= maxLines) return { lines, truncated: false };
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && ctx.measureText(`${last}…`).width > maxWidth) last = Array.from(last).slice(0, -1).join('');
  kept[maxLines - 1] = `${last}…`;
  return { lines: kept, truncated: true };
}

function shareSchoolIcon(college) {
  const sc = detectSchoolFromText(college);
  return sc ? sc.id : '';
}

function canMakeShareCard(post) {
  if (!post) return false;
  const friendsOnly = post.meta && post.meta.visibility === 'friends';
  if (!friendsOnly) return true;
  const me = getActiveUser();
  return Boolean(me && post.authorId === me.id);
}

async function drawShareCard(post, link, { withImage = true } = {}) {
  await ensureQrCodeLib();
  const official = isOfficialPost(post, null);
  const typeLabel = official ? '官方发布' : postTypeLabel(post);
  const author = post.author || (post.isAnonymous ? '匿名同学' : '校园同学');
  const subline = post.isAnonymous ? '匿名发布' : official ? '纸飞机官方 · 全四校同步' : post.college || '';
  const school = post.isAnonymous ? '' : shareSchoolIcon(post.college);
  const mediaCount = Array.isArray(post.media) ? post.media.length : 0;

  const [icon, zihua, sancai, yichu, sichu, photo] = await Promise.all([
    loadShareImage('icons/icon-192.png'),
    loadShareImage('icons/school-zihua.png'),
    loadShareImage('icons/school-sancai.png'),
    loadShareImage('icons/school-yichu.png'),
    loadShareImage('icons/school-sichu.png'),
    withImage && mediaCount ? loadPostImageForCanvas(post.media[0]) : Promise.resolve(null),
  ]);

  // 先量好每一块的高度，再定画布大小
  const measure = document.createElement('canvas').getContext('2d');
  const cardX = SHARE_PAD;
  const cardW = SHARE_W - SHARE_PAD * 2;
  const inner = 52;
  const textW = cardW - inner * 2;
  measure.font = shareFont(400, 38);
  const body = wrapShareText(measure, post.content, textW, photo ? 8 : 12);
  const lineH = 62;
  const photoH = photo ? Math.round(Math.min(640, Math.max(360, (textW * photo.img.naturalHeight) / photo.img.naturalWidth))) : 0;
  const tags = (post.tags || []).slice(0, 4).map((t) => `#${t}`).join('  ');

  let cardH = inner + 48 + 32 + 84 + 32 + body.lines.length * lineH;
  if (photo) cardH += 28 + photoH;
  else if (mediaCount) cardH += 20 + 44;
  if (tags) cardH += 30 + 40;
  cardH += 36 + 44 + inner;
  const headerY = 72;
  const cardY = headerY + 104 + 44;
  const qrY = cardY + cardH + 36;
  const qrBox = 216;
  const qrH = qrBox + 72;
  const height = qrY + qrH + 64;

  const canvas = document.createElement('canvas');
  canvas.width = SHARE_W;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'alphabetic';

  // 背景：浅色底 + 三团很淡的蓝、粉、绿光，和宣传海报一个调子
  ctx.fillStyle = '#f4f7fb';
  ctx.fillRect(0, 0, SHARE_W, height);
  [
    [SHARE_W * 0.92, 80, 720, 'rgba(0, 113, 227, 0.16)'],
    [0, height * 0.55, 680, 'rgba(255, 105, 140, 0.11)'],
    [SHARE_W, height * 0.95, 640, 'rgba(52, 199, 89, 0.12)'],
  ].forEach(([x, y, r, color]) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, SHARE_W, height);
  });

  // 顶部：应用图标 + 名字 + 一句话，右边四校徽胶囊
  if (icon) {
    ctx.save();
    shareRoundRect(ctx, SHARE_PAD, headerY, 104, 104, 24);
    ctx.clip();
    ctx.drawImage(icon, SHARE_PAD, headerY, 104, 104);
    ctx.restore();
  }
  const titleX = SHARE_PAD + 104 + 24;
  ctx.fillStyle = SHARE_INK;
  ctx.font = shareFont(800, 46);
  ctx.fillText('纸飞机校园墙', titleX, headerY + 50);
  ctx.fillStyle = SHARE_BLUE;
  ctx.font = shareFont(600, 26);
  ctx.fillText('一只纸飞机，飞跃巩义四校', titleX, headerY + 90);

  ctx.font = shareFont(700, 26);
  const pillText = '四校联校';
  const pillTextW = ctx.measureText(pillText).width;
  const emblems = [zihua, sancai, yichu, sichu].filter(Boolean);
  const emblemSz = 42;
  const emblemStep = 34;
  const stackW = emblems.length ? emblemSz + (emblems.length - 1) * emblemStep : 0;
  const pillW = 14 + stackW + (stackW ? 12 : 0) + pillTextW + 18;
  const pillX = SHARE_W - SHARE_PAD - pillW;
  const pillY = headerY + 16;
  shareRoundRect(ctx, pillX, pillY, pillW, 72, 36);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 113, 227, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();
  emblems.forEach((em, idx) => {
    const ex = pillX + 14 + idx * emblemStep;
    const ey = pillY + 15;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ex + emblemSz / 2, ey + emblemSz / 2, emblemSz / 2 + 2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
    ctx.drawImage(em, ex, ey, emblemSz, emblemSz);
  });
  ctx.fillStyle = SHARE_INK;
  ctx.fillText(pillText, pillX + 14 + stackW + (stackW ? 12 : 0), pillY + 46);

  // 帖子卡片
  ctx.save();
  ctx.shadowColor = 'rgba(20, 60, 120, 0.10)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 16;
  shareRoundRect(ctx, cardX, cardY, cardW, cardH, 44);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  const left = cardX + inner;
  let y = cardY + inner;

  // 分类标签 + 匿名标签，右侧发布时间
  const chip = (label, x, bg, fg) => {
    ctx.font = shareFont(600, 26);
    const w = ctx.measureText(label).width + 40;
    shareRoundRect(ctx, x, y, w, 48, 24);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.fillText(label, x + 20, y + 33);
    return w;
  };
  let chipX = left;
  chipX += chip(typeLabel, chipX, '#e8f1ff', '#0058b0') + 12;
  if (post.isAnonymous) chip('匿名', chipX, '#f2f2f7', '#3a3a3c');
  ctx.font = shareFont(400, 26);
  ctx.fillStyle = SHARE_MUTED;
  ctx.textAlign = 'right';
  ctx.fillText(D.formatRelativeTime(post.createdAt), cardX + cardW - inner, y + 33);
  ctx.textAlign = 'left';
  y += 48 + 32;

  // 作者：头像用首字，不取真实头像（匿名帖本来也没有）
  ctx.beginPath();
  ctx.arc(left + 42, y + 42, 42, 0, Math.PI * 2);
  ctx.fillStyle = (!post.isAnonymous && post.avatarBg) || (post.isAnonymous ? '#8e8e93' : '#007aff');
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = shareFont(700, 36);
  ctx.textAlign = 'center';
  ctx.fillText(Array.from(post.avatarText || author)[0] || '校', left + 42, y + 55);
  ctx.textAlign = 'left';
  const nameX = left + 84 + 22;
  ctx.fillStyle = SHARE_INK;
  ctx.font = shareFont(700, 34);
  let nameText = author;
  while (Array.from(nameText).length > 1 && ctx.measureText(nameText).width > textW - 84 - 22 - 52) nameText = Array.from(nameText).slice(0, -2).join('') + '…';
  ctx.fillText(nameText, nameX, y + 36);
  const nameW = ctx.measureText(nameText).width;
  const badgeMap = { zihua, sancai, yichu, sichu };
  const badge = badgeMap[school] || null;
  if (badge) ctx.drawImage(badge, nameX + nameW + 12, y + 6, 36, 36);
  if (subline) {
    ctx.fillStyle = SHARE_MUTED;
    ctx.font = shareFont(400, 26);
    ctx.fillText(subline, nameX, y + 76);
  }
  y += 84 + 32;

  // 正文
  ctx.fillStyle = SHARE_INK;
  ctx.font = shareFont(400, 38);
  body.lines.forEach((line, i) => ctx.fillText(line, left, y + 42 + i * lineH));
  y += body.lines.length * lineH;

  // 首图（裁成铺满），取不到就写一行说明
  if (photo) {
    y += 28;
    const { img } = photo;
    const scale = Math.max(textW / img.naturalWidth, photoH / img.naturalHeight);
    const sw = textW / scale;
    const sh = photoH / scale;
    ctx.save();
    shareRoundRect(ctx, left, y, textW, photoH, 28);
    ctx.clip();
    ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, left, y, textW, photoH);
    ctx.restore();
    y += photoH;
  } else if (mediaCount) {
    y += 20;
    ctx.fillStyle = SHARE_MUTED;
    ctx.font = shareFont(500, 28);
    ctx.fillText(`帖子里有 ${mediaCount} 张图，扫码查看`, left, y + 32);
    y += 44;
  }

  if (tags) {
    y += 30;
    ctx.fillStyle = SHARE_BLUE;
    ctx.font = shareFont(600, 28);
    const t = wrapShareText(ctx, tags, textW, 1).lines[0] || '';
    ctx.fillText(t, left, y + 30);
    y += 40;
  }

  // 分隔线 + 互动数
  y += 36;
  ctx.fillStyle = 'rgba(60, 60, 67, 0.12)';
  ctx.fillRect(left, y - 18, textW, 2);
  ctx.fillStyle = SHARE_MUTED;
  ctx.font = shareFont(500, 28);
  const likes = Number(post.likes || 0);
  const comments = Array.isArray(post.comments) ? post.comments.length : 0;
  ctx.fillText(`${likes} 人赞过 · ${comments} 条评论`, left, y + 26);

  // 2027 元旦跨年限定纪念金边与落款印记
  if (typeof isNy2027Active === 'function' && isNy2027Active()) {
    ctx.save();
    ctx.strokeStyle = 'rgba(217, 119, 6, 0.55)';
    ctx.lineWidth = 4;
    shareRoundRect(ctx, cardX + 2, cardY + 2, cardW - 4, cardH - 4, 42);
    ctx.stroke();
    ctx.fillStyle = '#c81e3a';
    ctx.font = shareFont(700, 24);
    ctx.textAlign = 'right';
    ctx.fillText('✦ 2027 跨年纪念', cardX + cardW - 56, y + 26);
    ctx.restore();
  }

  // 底部二维码卡片
  ctx.save();
  ctx.shadowColor = 'rgba(20, 60, 120, 0.08)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 10;
  shareRoundRect(ctx, cardX, qrY, cardW, qrH, 40);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  drawShareQr(ctx, link, cardX + 40, qrY, qrBox, qrH);
  const qrTextX = cardX + 40 + qrBox + 36;
  ctx.fillStyle = SHARE_INK;
  ctx.font = shareFont(800, 38);
  ctx.fillText(body.truncated || mediaCount > 1 ? '扫码看全文和评论' : '扫码打开这条帖子', qrTextX, qrY + 112);
  ctx.fillStyle = SHARE_MUTED;
  ctx.font = shareFont(400, 28);
  ctx.fillText('QQ、微信扫一扫都能打开', qrTextX, qrY + 160);
  ctx.fillText('不用先装 App', qrTextX, qrY + 200);
  ctx.fillStyle = SHARE_BLUE;
  ctx.font = shareFont(600, 26);
  ctx.fillText(new URL(link).host, qrTextX, qrY + 244);

  if (photo) photo.release();
  return canvas;
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('图片导出失败'))), 'image/png');
    } catch (err) {
      reject(err);
    }
  });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function nativeSharePlugins() {
  const cap = window.Capacitor;
  if (!cap || typeof cap.isNativePlatform !== 'function' || !cap.isNativePlatform()) return null;
  const P = cap.Plugins || {};
  return P.Share && P.Filesystem ? { Share: P.Share, Filesystem: P.Filesystem } : { missing: true };
}

function webCanShareFile(file) {
  try {
    return Boolean(navigator.canShare && navigator.share && navigator.canShare({ files: [file] }));
  } catch {
    return false;
  }
}

function renderShareCardActions() {
  const actions = $('#shareCardActions');
  if (!actions || !shareCardResult) return;
  const native = nativeSharePlugins();
  const file = new File([shareCardResult.blob], shareCardResult.filename, { type: 'image/png' });
  if (native && native.missing) {
    actions.innerHTML = `<p class="share-card-tip">当前安装包版本还不能直接分享图片。更新到最新版后再试，或者先截图发出去。</p>`;
    return;
  }
  const canShare = Boolean(native) || webCanShareFile(file);
  actions.innerHTML = `
    ${canShare ? '<button type="button" class="cta-chip blue lg-tactile" id="shareCardSendBtn">发给 QQ / 微信好友</button>' : ''}
    ${native ? '' : `<button type="button" class="cta-chip ${canShare ? 'muted' : 'blue'} lg-tactile" id="shareCardSaveBtn">保存图片</button>`}
  `;
}

function drawShareQr(ctx, link, x, y, w, h, margin = 0) {
  const qr = qrcode(0, 'M');
  qr.addData(link);
  qr.make();
  const count = qr.getModuleCount();
  const cell = Math.floor(Math.min(w, h) / (count + margin * 2));
  const left = x + Math.floor((w - cell * count) / 2);
  const top = y + Math.floor((h - cell * count) / 2);
  ctx.fillStyle = SHARE_INK;
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (qr.isDark(r, c)) ctx.fillRect(left + c * cell, top + r * cell, cell, cell);
    }
  }
}

// 邀请函的二维码只包含随机码。上下留出四格以上白边，按整数像素绘制，方便聊天转发后识别。
async function drawInvitePoster(link, name) {
  await ensureQrCodeLib();
  const canvas = document.createElement('canvas');
  canvas.width = SHARE_W;
  canvas.height = 1440;
  const ctx = canvas.getContext('2d');
  const [scene, logo] = await Promise.all([
    loadShareImage('icons/invite-flight.webp'), loadShareImage('icons/icon-192.png'),
  ]);
  const ink = '#132e56';
  const blue = '#075fc5';
  const muted = '#4f637e';
  const text = (label, x, y, size, weight = 500, color = ink) => {
    ctx.fillStyle = color;
    ctx.font = shareFont(weight, size);
    ctx.fillText(label, x, y);
  };
  const bg = ctx.createLinearGradient(0, 0, 1080, 1440);
  bg.addColorStop(0, '#c7defa');
  bg.addColorStop(.48, '#f2f6ff');
  bg.addColorStop(1, '#ffe9d7');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, SHARE_W, canvas.height);
  ctx.save();
  ctx.shadowBlur = 58;
  ctx.shadowColor = 'rgba(41,75,114,.14)';
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = '#fff';
  shareRoundRect(ctx, 48, 48, 984, 1344, 58);
  ctx.fill();
  ctx.restore();
  ctx.save();
  shareRoundRect(ctx, 48, 48, 984, 1344, 58);
  ctx.clip();
  if (scene) {
    ctx.drawImage(scene, 48, 48, 984, 554);
  } else if (logo) {
    ctx.drawImage(logo, 380, 192, 320, 320);
  }
  const fade = ctx.createLinearGradient(0, 520, 0, 602);
  fade.addColorStop(0, 'rgba(255,255,255,0)');
  fade.addColorStop(1, '#fff');
  ctx.fillStyle = fade;
  ctx.fillRect(48, 520, 984, 83);
  ctx.restore();
  if (logo) {
    ctx.save();
    shareRoundRect(ctx, 102, 95, 58, 58, 13);
    ctx.clip();
    ctx.drawImage(logo, 102, 95, 58, 58);
    ctx.restore();
  }
  text('纸飞机', logo ? 174 : 104, 138, 36, 800);
  ctx.textAlign = 'right';
  text('子华 · 三彩 · 一初 · 四初', 970, 138, 25, 700);
  ctx.textAlign = 'left';
  ctx.font = shareFont(700, 46);
  const nickname = wrapShareText(ctx, String(name).replace(/\s+/g, ' ').trim(), 843, 1).lines[0];
  text(nickname || '一位同学', 115, 678, 46, 700, blue);
  text('邀请你加入纸飞机', 110, 797, 98, 850);
  text('分享校园日常，问一道题，找一位搭子。', 115, 895, 42, 500, muted);
  ctx.save();
  ctx.strokeStyle = '#c6d7ed';
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.moveTo(85, 984);
  ctx.lineTo(995, 984);
  ctx.stroke();
  ctx.restore();
  for (const edge of [48, 1032]) {
    ctx.beginPath();
    ctx.arc(edge, 984, 23, 0, 2 * Math.PI);
    ctx.fillStyle = bg;
    ctx.fill();
  }
  drawShareQr(ctx, link, 83, 1010, 350, 350, 4);
  text('扫码注册纸飞机账号', 460, 1120, 50, 800);
  text('在浏览器就能打开', 460, 1196, 37, 500, muted);
  text('也可以用 QQ 或微信扫一扫', 460, 1255, 37, 500, muted);
  text(new URL(link).host, 460, 1326, 29, 650, blue);
  return canvas;
}

function resetShareCard() {
  shareCardJob += 1;
  if (shareCardResult) URL.revokeObjectURL(shareCardResult.url);
  shareCardResult = null;
  $('#shareCardSheetBody')?.replaceChildren();
}

async function openInvitePoster(link, name) {
  return showGeneratedCard({
    link, filename: 'campuswall-invitation.png', title: '邀请海报',
    tip: '海报含你的昵称和邀请二维码，分享前请确认。',
    summary: '纸飞机校园邀请函，扫码注册纸飞机账号',
    fallback: '复制邀请链接',
    draw: () => drawInvitePoster(link, name),
  });
}

async function openShareCard(postId) {
  const post = appState.posts.find((p) => p.id === postId);
  if (!post) return;
  if (!canMakeShareCard(post)) {
    notifyToast('这是好友可见的帖子，只有作者本人能生成分享图', 'orange');
    return;
  }
  const link = publicPostUrl(post.id);
  return showGeneratedCard({
    link, filename: `campuswall-post-${String(post.id).slice(0, 8)}.png`, title: '分享图',
    tip: '发到群里后，同学扫码就能直接打开这条帖子',
    summary: `${post.type ? postTypeLabel(post) : '帖子'}，${post.author || '匿名同学'}：${String(post.content || '').slice(0, 40)}`,
    fallback: '复制帖子链接',
    draw: () => drawShareCard(post, link),
    retry: () => drawShareCard(post, link, { withImage: false }),
  });
}

async function showGeneratedCard({ link, filename, title, tip, summary, fallback, draw, retry }) {
  resetShareCard();
  const job = shareCardJob;
  $('#shareCardSheet .sheet-title').textContent = title;
  $('#shareCardSheet').setAttribute('aria-label', title);
  $('#shareCardSheetBody').innerHTML = `
    <div class="share-card-stage" aria-busy="true">
      <div class="share-card-loading" role="status">正在生成${title}…</div>
    </div>
    <p class="share-card-tip">${esc(tip)}</p>
    <div class="share-card-actions" id="shareCardActions"></div>
  `;
  openSheet('shareCardSheet');
  let blob;
  // 帖子配图的服务器不让画布导出时，去掉配图再画一次。
  for (const render of [draw, retry]) {
    if (!render || job !== shareCardJob) break;
    try {
      blob = await canvasToBlob(await render());
      if (blob) break;
    } catch {}
  }
  if (job !== shareCardJob || ui.activeSheet !== 'shareCardSheet') return;
  const stage = $('#shareCardSheetBody .share-card-stage');
  if (!stage) return;
  stage.removeAttribute('aria-busy');
  if (!blob) {
    stage.innerHTML = `<div class="share-card-loading">${title}没有生成出来。可以先点「${fallback}」发到群里。</div>`;
    return;
  }
  const url = URL.createObjectURL(blob);
  shareCardResult = { blob, url, filename, link };
  stage.innerHTML = `<img class="share-card-img" src="${url}" alt="${esc(`${title}预览。${summary}`)}" />`;
  renderShareCardActions();
}

async function sendShareCard(button) {
  const result = shareCardResult;
  if (!result) return;
  const native = nativeSharePlugins();
  button.disabled = true;
  try {
    if (native && !native.missing) {
      const data = await blobToBase64(result.blob);
      const saved = await native.Filesystem.writeFile({ path: result.filename, data, directory: 'CACHE' });
      if (result !== shareCardResult) return;
      // 只带图片不带文字：微信收到「图片 + 文字」时会提示获取资源失败
      await native.Share.share({ files: [saved.uri], dialogTitle: '把分享图发给…' });
    } else {
      const file = new File([result.blob], result.filename, { type: 'image/png' });
      await navigator.share({ files: [file] });
    }
    fx('like');
  } catch (err) {
    const msg = String((err && (err.message || err.name)) || '');
    if (!/cancel|abort/i.test(msg)) notifyToast(`分享没有完成：${msg || '系统分享打不开'}。可以先点「保存图片」再手动发送`, 'orange');
  } finally {
    button.disabled = false;
  }
}

function saveShareCard() {
  const result = shareCardResult;
  if (!result) return;
  const a = document.createElement('a');
  a.href = result.url;
  a.download = result.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  fx('like');
  notifyToast('已开始下载分享图', 'green');
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）。返回 true 表示已处理。
function handleShareCardClick(e) {
  const send = e.target.closest('#shareCardSendBtn');
  if (send) {
    sendShareCard(send);
    return true;
  }
  if (e.target.closest('#shareCardSaveBtn')) {
    saveShareCard();
    return true;
  }
  return false;
}
