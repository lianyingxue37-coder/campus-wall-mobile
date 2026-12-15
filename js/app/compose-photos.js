/**
 * 纸飞机校园墙 · 主应用 · 发帖多图：最多 6 张，可删、可拖动排序（也能用左右方向键），每张单独显示上传进度。
 * 状态在 ui.compose.photos：[{ key, dataUrl, blob, sizeKB, media, progress }]，media 是上传完的地址（重试时跳过已传的）。
 * 服务端同样限 6 张（supabase/v2_13_media_migration.sql）。加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

const MAX_COMPOSE_PHOTOS = 6;

function composePhotos() {
  if (!Array.isArray(ui.compose.photos)) ui.compose.photos = [];
  return ui.compose.photos;
}

function composePhotoKey() {
  return `ph_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function renderComposePhotos() {
  const list = composePhotos();
  const n = list.length;
  const tiles = list.map((p, i) => `
      <div class="photo-tile" role="listitem" tabindex="0" data-photo-key="${p.key}"
        aria-label="第 ${i + 1} 张，共 ${n} 张${n > 1 ? '。按左右方向键调整顺序' : ''}">
        <img src="${p.dataUrl}" alt="" draggable="false" />
        ${p.progress != null && !p.media ? `<span class="photo-progress" style="--p:${p.progress}%" aria-hidden="true"><b>${p.progress}%</b></span>` : ''}
        ${p.media ? '<span class="photo-done" aria-hidden="true">✓</span>' : ''}
        <button type="button" class="photo-remove" data-remove-photo="${p.key}" aria-label="删除第 ${i + 1} 张"><span class="photo-remove-dot" aria-hidden="true">×</span></button>
      </div>`).join('');
  const add = n < MAX_COMPOSE_PHOTOS ? `
      <label class="photo-add lg-tactile" for="composeFileInput">
        <span class="photo-add-plus" aria-hidden="true">＋</span>
        <span>${n ? `还能加 ${MAX_COMPOSE_PHOTOS - n} 张` : '从相册选图'}</span>
        <input type="file" id="composeFileInput" accept="image/*" multiple hidden />
      </label>` : '';
  return `
      <div class="photo-grid" id="composePhotoGrid" role="list" aria-label="已选的图片">${tiles}${add}</div>
      <p class="photo-hint" id="composePhotoHint" role="status">${n > 1 ? '按住图片拖动可以调整顺序，第 1 张是封面' : `最多 ${MAX_COMPOSE_PHOTOS} 张，每张自动压缩到长边 1200 像素`}</p>`;
}

// 选了新图：压缩后接在后面，超出 6 张的部分说清楚没加上
async function addComposePhotos(files) {
  const list = composePhotos();
  const room = MAX_COMPOSE_PHOTOS - list.length;
  const picked = Array.from(files || []).slice(0, Math.max(0, room));
  const dropped = (files?.length || 0) - picked.length;
  const failed = [];
  for (const file of picked) {
    try {
      const c = await Mod.compressImageFile(file);
      list.push({ key: composePhotoKey(), dataUrl: c.dataUrl, blob: c.blob, sizeKB: c.sizeKB, media: null, progress: null });
    } catch (err) {
      failed.push(err.message || '图片读取失败');
    }
  }
  return { added: picked.length - failed.length, dropped, failed };
}

function removeComposePhoto(key) {
  const list = composePhotos();
  const i = list.findIndex((p) => p.key === key);
  if (i >= 0) list.splice(i, 1);
  return i;
}

function moveComposePhoto(key, to) {
  const list = composePhotos();
  const from = list.findIndex((p) => p.key === key);
  if (from < 0) return -1;
  const target = Math.max(0, Math.min(list.length - 1, to));
  const [item] = list.splice(from, 1);
  list.splice(target, 0, item);
  return target;
}

// 重画图片区（不重画整个表单，正在输入的正文不受影响）
function repaintComposePhotos(focusKey = '') {
  const grid = $('#composePhotoGrid');
  if (!grid) return;
  const holder = document.createElement('div');
  holder.innerHTML = renderComposePhotos();
  grid.replaceWith(holder.firstElementChild);
  $('#composePhotoHint')?.replaceWith(holder.lastElementChild);
  if (focusKey) $(`#composePhotoGrid [data-photo-key="${focusKey}"]`)?.focus({ preventScroll: true });
}

// 上传过程中只改那一张的进度，不重画
function paintPhotoProgress(key, percent) {
  const tile = $(`#composePhotoGrid [data-photo-key="${key}"]`);
  if (!tile) return;
  let bar = tile.querySelector('.photo-progress');
  if (percent == null) {
    bar?.remove();
    if (!tile.querySelector('.photo-done')) tile.insertAdjacentHTML('beforeend', '<span class="photo-done" aria-hidden="true">✓</span>');
    return;
  }
  if (!bar) {
    tile.insertAdjacentHTML('beforeend', '<span class="photo-progress" aria-hidden="true"><b></b></span>');
    bar = tile.querySelector('.photo-progress');
  }
  bar.style.setProperty('--p', `${percent}%`);
  bar.querySelector('b').textContent = `${percent}%`;
}

// 依次上传还没传的图。upload：发帖时的 pendingPostUpload，重试时沿用同一个（已传的不再传）
async function uploadComposePhotos(upload, privateMedia, onStatus) {
  const list = composePhotos();
  const total = list.length;
  upload.photoFiles = upload.photoFiles || {};
  for (let i = 0; i < total; i++) {
    const p = list[i];
    if (p.media) continue;
    const fileId = upload.photoFiles[p.key] || (upload.photoFiles[p.key] = Cloud.mutationId());
    const progress = (loaded, size) => {
      p.progress = Math.floor(100 * loaded / size);
      paintPhotoProgress(p.key, p.progress);
      const overall = Math.round(((i + loaded / size) / total) * 100);
      onStatus(p.progress < 100 ? `正在上传第 ${i + 1} / ${total} 张 · ${p.progress}%` : `第 ${i + 1} / ${total} 张已传输，等待确认`,
        overall, p.progress >= 100);
    };
    onStatus(`正在上传第 ${i + 1} / ${total} 张`, Math.round((i / total) * 100), false);
    p.media = privateMedia
      ? await Cloud.uploadPrivatePostImage(p.blob, upload.id, fileId, progress)
      : await Cloud.uploadImage(p.blob, 'post', progress);
    p.progress = null;
    paintPhotoProgress(p.key, null);
  }
  return list.map((p) => p.media);
}

// ─── 拖动排序 ────────────────────────────────────────────────
// 按住一张图移动超过 6 像素开始拖：被拖的那张跟着手指走，经过别的图时它们让位（减弱动态效果时直接换位不做动画）
let photoDrag = null;

function photoTiles() {
  return Array.from(document.querySelectorAll('#composePhotoGrid .photo-tile'));
}

function slideOthers(before) {
  if (!motionAllowed()) return;
  for (const tile of photoTiles()) {
    if (tile === photoDrag?.tile) continue;
    const old = before.get(tile);
    const now = tile.getBoundingClientRect();
    if (!old || (old.left === now.left && old.top === now.top)) continue;
    playMotion(tile, [
      { transform: `translate(${old.left - now.left}px, ${old.top - now.top}px)` },
      { transform: 'none' },
    ], { duration: 220, easing: springEasing('snappy') });
  }
}

function placeDragged(e) {
  const d = photoDrag;
  const grid = d.tile.parentNode.getBoundingClientRect();
  const x = e.clientX - d.grabX - (grid.left + d.tile.offsetLeft);
  const y = e.clientY - d.grabY - (grid.top + d.tile.offsetTop);
  d.tile.style.transform = `translate(${x}px, ${y}px) scale(1.04)`;
}

function startDragging(d) {
  d.active = true;
  d.tile.classList.add('is-dragging');
  fx('tap', { sound: false });
}

document.addEventListener('pointerdown', (e) => {
  const tile = e.target.closest('#composePhotoGrid .photo-tile');
  if (!tile || e.target.closest('.photo-remove') || e.button !== 0 || photoTiles().length < 2) return;
  const r = tile.getBoundingClientRect();
  const d = { tile, id: e.pointerId, x: e.clientX, y: e.clientY, grabX: e.clientX - r.left, grabY: e.clientY - r.top,
    touch: e.pointerType === 'touch', active: false, timer: 0 };
  // 手指要按住一下才开始拖，直接滑动还是滚动页面
  if (d.touch) d.timer = setTimeout(() => { if (photoDrag === d) startDragging(d); }, 260);
  photoDrag = d;
});

document.addEventListener('pointermove', (e) => {
  const d = photoDrag;
  if (!d || e.pointerId !== d.id) return;
  if (!d.active) {
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    if (d.touch) {
      clearTimeout(d.timer);
      photoDrag = null;
      return;
    }
    startDragging(d);
    d.tile.setPointerCapture?.(e.pointerId);
  }
  e.preventDefault();
  placeDragged(e);
  // 手指底下是哪一格，就挪到那一格。按排版位置算（offsetLeft/Top 不含动画位移），
  // 否则让位动画还没走完时会判断成压在旧位置上，来回换个不停
  const grid = d.tile.parentNode.getBoundingClientRect();
  const over = photoTiles().find((t) => {
    if (t === d.tile) return false;
    const left = grid.left + t.offsetLeft;
    const top = grid.top + t.offsetTop;
    return e.clientX > left && e.clientX < left + t.offsetWidth && e.clientY > top && e.clientY < top + t.offsetHeight;
  });
  if (!over) return;
  const tiles = photoTiles();
  const before = new Map(tiles.map((t) => [t, t.getBoundingClientRect()]));
  const from = tiles.indexOf(d.tile);
  const to = tiles.indexOf(over);
  over.parentNode.insertBefore(d.tile, from < to ? over.nextSibling : over);
  placeDragged(e);
  slideOthers(before);
}, { passive: false });

// 拖动中不让页面跟着滚
document.addEventListener('touchmove', (e) => {
  if (photoDrag?.active) e.preventDefault();
}, { passive: false });

function endPhotoDrag(e) {
  const d = photoDrag;
  if (!d || e.pointerId !== d.id) return;
  clearTimeout(d.timer);
  photoDrag = null;
  if (!d.active) return;
  d.tile.style.transform = '';
  // 以拖完的顺序为准
  const order = photoTiles().map((t) => t.dataset.photoKey);
  ui.compose.photos.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  // 松手后浏览器还会补一次 click：等它过去再重画
  setTimeout(() => {
    d.tile.classList.remove('is-dragging');
    repaintComposePhotos();
    const at = order.indexOf(d.tile.dataset.photoKey) + 1;
    const hint = $('#composePhotoHint');
    if (hint) hint.textContent = `已移到第 ${at} 张${at === 1 ? '，现在是封面' : ''}`;
  }, 0);
}
document.addEventListener('pointerup', endPhotoDrag);
document.addEventListener('pointercancel', endPhotoDrag);

// 拖完松手时浏览器还会补一次 click，别让它误点到删除
document.addEventListener('click', (e) => {
  if (e.target.closest('#composePhotoGrid .photo-tile.is-dragging')) e.stopPropagation();
}, true);

// 键盘：左右方向键调整顺序
document.addEventListener('keydown', (e) => {
  const tile = e.target.closest?.('#composePhotoGrid .photo-tile');
  if (!tile || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  e.preventDefault();
  const key = tile.dataset.photoKey;
  const from = composePhotos().findIndex((p) => p.key === key);
  const at = moveComposePhoto(key, from + (e.key === 'ArrowLeft' ? -1 : 1));
  if (at === from) return;
  repaintComposePhotos(key);
  const hint = $('#composePhotoHint');
  if (hint) hint.textContent = `已移到第 ${at + 1} 张${at === 0 ? '，现在是封面' : ''}`;
});
