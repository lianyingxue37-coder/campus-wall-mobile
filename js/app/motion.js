/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · iOS 式动效
 * - 纸飞机起飞：评论、私信、发帖、问蓝色大肥鱼发送成功时，发送键里的纸飞机飞出去，再弹回一只新的；发送失败时按钮左右轻摇。
 * - 数字滚动：点赞数、评论数、投票百分比变化时，变了的那几位数字上下滚动换位（类似 iOS 的数字内容过渡）；投票条按弹簧长到新比例。
 * - 长按预览：手指按住帖子约 0.4 秒（电脑上右键），帖子浮起、背景虚化，弹出收藏 / 转发 / 复制文字 / 编辑菜单。
 * 思路参考 stringers 动效库（MIT，github.com/komako-workshop/stringers）的 send-paper-plane-micro-flight、
 * motion-blur-rolling-counter 和 contextual-quick-action-popover，用网页技术重写，没有用它的源码。
 * 系统「减弱动态效果」或「我的 → 精简省电动效」打开时：纸飞机和数字滚动直接跳过，长按菜单只淡入淡出。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

const REDUCE_MOTION_QUERY = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

function motionAllowed() {
  if (!Element.prototype.animate) return false;
  if (REDUCE_MOTION_QUERY && REDUCE_MOTION_QUERY.matches) return false;
  return appState.preferences.motionTier !== 'lite';
}

// 读 app.css 动效段里的弹簧曲线（smooth / snappy / bouncy），给 Web Animations 用
const springEasingCache = {};
function springEasing(name = 'snappy') {
  if (!springEasingCache[name]) {
    const prop = name === 'smooth' ? '--motion-spring-smooth' : name === 'bouncy' ? '--motion-spring-bouncy' : '--motion-spring-snappy';
    const value = getComputedStyle(document.documentElement).getPropertyValue(prop).trim();
    springEasingCache[name] = value || 'cubic-bezier(0.25, 1, 0.5, 1)';
  }
  return springEasingCache[name];
}

function playMotion(el, keyframes, options) {
  try {
    return el.animate(keyframes, options);
  } catch {
    // 个别旧 WebView 不认 linear() 曲线
    return el.animate(keyframes, { ...options, easing: 'ease-out' });
  }
}

// ─── 纸飞机起飞（发送成功） ────────────────────────────────
const PAPER_PLANE_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>';

function flyPaperPlane(sourceEl) {
  if (IN_SHOWCASE || !sourceEl || !sourceEl.isConnected || !motionAllowed()) return;
  const icon = sourceEl.querySelector('svg');
  const anchor = (icon || sourceEl).getBoundingClientRect();
  if (!anchor.width) return;
  const host = phoneScreen.getBoundingClientRect();
  const plane = document.createElement('span');
  plane.className = 'paper-plane-flight';
  plane.innerHTML = PAPER_PLANE_SVG;
  plane.style.left = `${anchor.left - host.left + anchor.width / 2}px`;
  plane.style.top = `${anchor.top - host.top + anchor.height / 2}px`;
  phoneScreen.appendChild(plane);

  // 先往后下方蓄一下力，再加速朝右上方飞远、变小、淡出
  const flight = playMotion(
    plane,
    [
      { transform: 'translate(-50%, -50%) translate(0, 0) rotate(0deg) scale(1)', opacity: 1, easing: 'cubic-bezier(0.3, 0, 0.4, 1)' },
      { transform: 'translate(-50%, -50%) translate(-5px, 6px) rotate(-8deg) scale(1.12)', opacity: 1, offset: 0.2, easing: 'cubic-bezier(0.55, 0, 0.8, 0.4)' },
      { transform: 'translate(-50%, -50%) translate(64px, -210px) rotate(14deg) scale(0.42)', opacity: 0 },
    ],
    { duration: 640, fill: 'forwards' }
  );
  flight.onfinish = () => plane.remove();
  flight.oncancel = () => plane.remove();
  // 页面中途被切到后台时动画会暂停，保底按时清掉
  setTimeout(() => plane.remove(), 1500);

  // 按钮里原来的图标先藏起来，飞机离开后弹回一只新的
  if (icon) {
    playMotion(icon, [{ transform: 'scale(0.25)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], {
      duration: 520,
      delay: 260,
      easing: springEasing('bouncy'),
      fill: 'backwards',
    });
  }
}

// 发送失败：按钮像 iOS 输错密码那样左右轻摇，配一次警示触感
function shakeElement(el) {
  if (!el || !el.isConnected) return;
  fx('warn', { sound: false });
  if (!motionAllowed()) return;
  playMotion(
    el,
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-7px)' },
      { transform: 'translateX(6px)' },
      { transform: 'translateX(-4px)' },
      { transform: 'translateX(2px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 420, easing: 'ease-out' }
  );
}

// ─── 数字滚动与投票条 ──────────────────────────────────────
// 模板里给数字加 data-roll="键"、给投票条加 data-fill="键"。每次重新渲染后比较同一个键上次显示的值，
// 变了就播放过渡。只有出现在屏幕里的元素才播放，一次最多 12 个，避免首次同步时满屏一起动。
const lastShownValues = new Map();
let valueScanQueued = false;

function scheduleValueScan() {
  if (valueScanQueued) return;
  valueScanQueued = true;
  requestAnimationFrame(() => {
    valueScanQueued = false;
    scanValueChanges();
  });
}

function scanValueChanges() {
  const fresh = document.querySelectorAll('[data-roll]:not([data-roll-seen]), [data-fill]:not([data-roll-seen])');
  if (!fresh.length) return;
  const animate = motionAllowed();
  const viewHeight = window.innerHeight || 800;
  const updates = new Map();
  let budget = 12;
  fresh.forEach((el) => {
    el.dataset.rollSeen = '1';
    const isFill = el.hasAttribute('data-fill');
    const key = isFill ? `fill:${el.dataset.fill}` : `roll:${el.dataset.roll}`;
    const value = isFill ? parseFloat(el.style.width) || 0 : el.textContent.trim();
    const prev = lastShownValues.get(key);
    updates.set(key, value);
    if (!animate || prev === undefined || prev === value || budget <= 0) return;
    const rect = el.getBoundingClientRect();
    if (!rect.height || rect.bottom < 0 || rect.top > viewHeight) return;
    budget -= 1;
    if (isFill) {
      playMotion(el, [{ width: `${prev}%` }, { width: `${value}%` }], { duration: 760, easing: springEasing('snappy') });
    } else {
      rollText(el, String(prev), String(value));
    }
  });
  updates.forEach((value, key) => lastShownValues.set(key, value));
}

function rollText(el, from, to) {
  // parseFloat 认得「50%」，百分比变小时往下滚
  const goingUp = !(parseFloat(to) < parseFloat(from));
  const width = Math.max(from.length, to.length);
  const a = from.padStart(width, ' ');
  const b = to.padStart(width, ' ');
  const cells = [];
  const frag = document.createDocumentFragment();
  for (let i = 0; i < width; i++) {
    if (a[i] === b[i]) {
      frag.append(b[i] === ' ' ? '' : b[i]);
      continue;
    }
    const cell = document.createElement('span');
    cell.className = 'roll-cell';
    const oldCh = document.createElement('span');
    oldCh.className = 'roll-old';
    oldCh.setAttribute('aria-hidden', 'true');
    oldCh.textContent = a[i] === ' ' ? '' : a[i];
    const newCh = document.createElement('span');
    newCh.className = 'roll-new';
    newCh.textContent = b[i] === ' ' ? '' : b[i];
    cell.append(oldCh, newCh);
    frag.append(cell);
    cells.push([oldCh, newCh]);
  }
  if (!cells.length) return;
  el.textContent = '';
  el.append(frag);
  const dir = goingUp ? 1 : -1;
  const runs = [];
  // 从个位往高位依次滚，间隔 28ms
  cells.reverse().forEach(([oldCh, newCh], idx) => {
    const timing = { duration: 460, delay: idx * 28, easing: springEasing('snappy'), fill: 'both' };
    runs.push(
      playMotion(oldCh, [
        { transform: 'translateY(0)', opacity: 1, filter: 'blur(0)' },
        { transform: `translateY(${-90 * dir}%)`, opacity: 0, filter: 'blur(1.5px)' },
      ], timing).finished,
      playMotion(newCh, [
        { transform: `translateY(${90 * dir}%)`, opacity: 0, filter: 'blur(1.5px)' },
        { transform: 'translateY(0)', opacity: 1, filter: 'blur(0)' },
      ], timing).finished
    );
  });
  Promise.all(runs)
    .catch(() => {})
    .then(() => {
      if (el.isConnected) el.textContent = to;
    });
}

// ─── 长按预览菜单 ──────────────────────────────────────────
const PEEK_HOLD_MS = 420;
const PEEK_ICONS = {
  bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  share: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
};
let postPeek = null;

function bindPostPeek() {
  let hold = null;
  // 长按打开菜单的那根手指还没松开时记下它；它松开后的短时间内，吞掉浏览器补发的那一次点击。
  // 不管这次点击落在哪里都吞掉：浮起的帖子不接收点击，手指下面往往是蒙层甚至菜单项，放过就会立刻关菜单或误触收藏。
  // 之后有意去点菜单项是另一次触摸，不受影响。
  let openedBy = null;
  let swallowClickUntil = 0;
  const cancelHold = () => {
    if (hold) clearTimeout(hold.timer);
    hold = null;
  };

  phoneScreen.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'touch' || postPeek || e.isPrimary === false) return;
      const card = e.target.closest('.post-card[data-post-id]');
      // 只在列表里弹；帖子详情里长按照常选字
      if (!card || card.closest('#detailSheetBody') || e.target.closest('button, a, input, textarea, select, [data-zoom-img], .poll-opt')) return;
      cancelHold();
      const pointerId = e.pointerId;
      hold = {
        pointerId,
        x: e.clientX,
        y: e.clientY,
        timer: setTimeout(() => {
          hold = null;
          if (!card.isConnected) return;
          openPostPeek(card);
          if (postPeek) openedBy = pointerId;
        }, PEEK_HOLD_MS),
      };
    },
    { passive: true }
  );
  phoneScreen.addEventListener(
    'pointermove',
    (e) => {
      if (hold && e.pointerId === hold.pointerId && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) cancelHold();
    },
    { passive: true }
  );
  // 只认按下的那根手指：别的手指或鼠标移动不打断长按
  const endHold = (e) => {
    if (hold && e.pointerId === hold.pointerId) cancelHold();
    if (openedBy !== null && e.pointerId === openedBy) {
      openedBy = null;
      swallowClickUntil = Date.now() + 400;
    }
  };
  document.addEventListener('pointerup', endHold, true);
  document.addEventListener('pointercancel', endHold, true);
  scrollViewport.addEventListener('scroll', cancelHold, { passive: true });

  // 手机浏览器在 touchend 被 preventDefault 时不再补发点击；补发了也由下面的捕获监听吞掉
  phoneScreen.addEventListener(
    'touchend',
    (e) => {
      if (Date.now() < swallowClickUntil) e.preventDefault();
    },
    { passive: false }
  );
  document.addEventListener(
    'click',
    (e) => {
      if (Date.now() < swallowClickUntil) {
        swallowClickUntil = 0;
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true
  );

  // 电脑上右键打开同一个菜单；安卓长按也会发 contextmenu，这里只负责拦掉系统菜单
  phoneScreen.addEventListener('contextmenu', (e) => {
    const card = e.target.closest('.post-card[data-post-id]');
    // 右键链接、图片、输入框时保留浏览器自己的菜单（复制链接等）
    if (!card || e.target.closest('a, input, textarea, [data-zoom-img]') || card.closest('.post-peek-layer, #detailSheetBody')) return;
    if (String(window.getSelection ? window.getSelection() : '').trim()) return;
    e.preventDefault();
    if (postPeek || hold || openedBy !== null || Date.now() < swallowClickUntil) return;
    openPostPeek(card);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && postPeek) closePostPeek();
  });
}

function buildPeekItems(post) {
  const me = getActiveUser();
  const own = Boolean(me && post.authorId === me.id);
  const items = [];
  if (!own) items.push({ attrs: `data-action="bookmark" data-id="${esc(post.id)}"`, label: post.bookmarked ? '取消收藏' : '收藏', icon: 'bookmark' });
  items.push({ attrs: `data-action="share" data-id="${esc(post.id)}"`, label: '转发给好友', icon: 'share' });
  items.push({ attrs: 'data-peek-copy="1"', label: '复制文字', icon: 'copy' });
  if (own && !IN_SHOWCASE) items.push({ attrs: `data-action="edit-post" data-id="${esc(post.id)}"`, label: '编辑', icon: 'edit' });
  return items
    .map(
      (item) => `
        <button type="button" role="menuitem" class="post-peek-item" ${item.attrs}>
          <span>${item.label}</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PEEK_ICONS[item.icon]}</svg>
        </button>`
    )
    .join('');
}

function openPostPeek(card) {
  const post = appState.posts.find((p) => p.id === card.dataset.postId);
  if (!post || postPeek) return;
  const opener = document.activeElement;
  const sheetAtOpen = ui.activeSheet;
  const layer = document.createElement('div');
  layer.className = 'post-peek-layer';
  try {
    const host = phoneScreen.getBoundingClientRect();
    const rect = card.getBoundingClientRect();
    const animate = motionAllowed();
    layer.innerHTML = `
      <div class="post-peek-backdrop"></div>
      <div class="post-peek-card" aria-hidden="true"></div>
      <div class="post-peek-menu" role="menu" aria-label="帖子快捷操作">${buildPeekItems(post)}</div>
    `;
    const holder = layer.querySelector('.post-peek-card');
    const clone = card.cloneNode(true);
    clone.inert = true;
    holder.appendChild(clone);
    holder.style.left = `${rect.left - host.left}px`;
    holder.style.top = `${rect.top - host.top}px`;
    holder.style.width = `${rect.width}px`;
    phoneScreen.appendChild(layer);

    const menu = layer.querySelector('.post-peek-menu');
    const menuH = menu.offsetHeight;
    const menuW = menu.offsetWidth;
    // 顶部留出状态栏：和轻提示用同一个安全区高度
    const toastWrap = $('.app-toast-wrap');
    const safeTop = Math.max(16, (toastWrap && parseFloat(getComputedStyle(toastWrap).top)) || 16);
    const safeBottom = 24;
    const gap = 10;
    // 帖子太高时按 iOS 的做法缩小，保证帖子和菜单一起放得下
    const room = host.height - safeTop - safeBottom - gap - menuH;
    const scale = Math.max(0.5, Math.min(1.02, room / rect.height));
    const startTop = rect.top - host.top;
    const targetTop = Math.min(Math.max(safeTop, startTop), host.height - safeBottom - menuH - gap - rect.height * scale);
    const dy = targetTop - startTop;
    menu.style.top = `${targetTop + rect.height * scale + gap}px`;
    menu.style.left = `${Math.min(Math.max(12, rect.left - host.left + 12), host.width - menuW - 12)}px`;

    card.classList.add('peek-source');
    postPeek = { layer, holder, card, dy, scale, opener, sheetAtOpen };
    fx('lift', { sound: false });

    const lift = [{ transform: 'translateY(0) scale(1)' }, { transform: `translateY(${dy}px) scale(${scale})` }];
    if (animate) {
      playMotion(layer.querySelector('.post-peek-backdrop'), [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out', fill: 'both' });
      playMotion(holder, lift, { duration: 520, easing: springEasing('snappy'), fill: 'both' });
      playMotion(menu, [{ transform: 'scale(0.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], {
        duration: 460,
        delay: 60,
        easing: springEasing('bouncy'),
        fill: 'both',
      });
    } else {
      holder.style.transform = lift[1].transform;
      if (layer.animate) playMotion(layer, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
    }

    layer.addEventListener('click', (e) => {
      if (e.target.closest('.post-peek-backdrop')) {
        closePostPeek();
        return;
      }
      const item = e.target.closest('.post-peek-item');
      if (!item) return;
      if (item.dataset.peekCopy) {
        e.stopPropagation();
        copyPostText(post);
      }
      // 收藏 / 转发 / 编辑照常交给 PHONE_CLICK_HANDLERS 处理，处理完再收起菜单
      requestAnimationFrame(() => closePostPeek());
    });
    const first = menu.querySelector('.post-peek-item');
    if (first) first.focus({ preventScroll: true });
  } catch {
    // 中途出错就整层撤掉，别留下关不掉的半成品蒙层
    layer.remove();
    card.classList.remove('peek-source');
    postPeek = null;
  }
}

// 找列表里当前显示的那张帖子（列表刷新过就是新渲染的那张），排除浮起层里的克隆和帖子详情里的那张
function findLivePostCard(postId) {
  const cards = document.querySelectorAll('.post-card[data-post-id]');
  for (let i = 0; i < cards.length; i++) {
    if (cards[i].dataset.postId === postId && !cards[i].closest('.post-peek-layer, #detailSheetBody')) return cards[i];
  }
  return null;
}

// 菜单关掉后焦点回到这条帖子；菜单项打开了别的面板（转发、编辑）时焦点留给那个面板
function restorePeekFocus(peek) {
  if (ui.activeSheet !== peek.sheetAtOpen) return;
  const active = document.activeElement;
  if (active && active !== document.body && document.contains(active)) return;
  const live = findLivePostCard(peek.card.dataset.postId);
  if (!live) return;
  const target = peek.opener && live.contains(peek.opener) ? peek.opener : live.querySelector('button');
  if (target) target.focus({ preventScroll: true });
}

function closePostPeek() {
  const peek = postPeek;
  if (!peek) return;
  postPeek = null;
  const { layer, holder, card } = peek;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    layer.remove();
    card.classList.remove('peek-source');
    restorePeekFocus(peek);
  };
  // 保底放在最前面：动画被暂停（切到后台）或下面任何一步出错，都按时收尾，不让蒙层挡住页面
  setTimeout(finish, 700);
  if (!motionAllowed()) {
    finish();
    return;
  }
  try {
    // 帖子落回原位（列表刷新过就落回新渲染的同一条），菜单收拢
    const current = findLivePostCard(card.dataset.postId);
    const host = phoneScreen.getBoundingClientRect();
    const holderTop = parseFloat(holder.style.top) || 0;
    const backTop = current ? current.getBoundingClientRect().top - host.top : holderTop;
    layer.classList.add('closing');
    playMotion(layer.querySelector('.post-peek-menu'), [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(0.6)', opacity: 0 }], {
      duration: 180,
      easing: 'ease-in',
      fill: 'forwards',
    });
    playMotion(layer.querySelector('.post-peek-backdrop'), [{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' });
    const land = playMotion(
      holder,
      [
        { transform: `translateY(${peek.dy}px) scale(${peek.scale})` },
        { transform: `translateY(${backTop - holderTop}px) scale(1)` },
      ],
      { duration: 380, easing: springEasing('smooth'), fill: 'forwards' }
    );
    land.onfinish = finish;
    land.oncancel = finish;
  } catch {
    finish();
  }
}

async function copyPostText(post) {
  const text = post.content || '';
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {
    copied = copyWithTextarea(text);
  }
  if (copied) {
    fx('tap', { sound: false });
    notifyToast('已复制帖子文字', 'blue');
  } else {
    // 列表里的帖子在手机上不能选中文字（按住会弹菜单），详情里的正文可以
    notifyToast('复制失败：浏览器不允许写入剪贴板。可以点开帖子，在详情里按住正文手动复制', 'orange');
  }
}

// ─── 失败后冷却重发（清单 0634） ─────────────────────────────
// 连续失败越多等得越久：3 → 5 → 10 秒，成功后清零。等待中的按钮带 data-retry-at（到点的时间戳），
// 每秒更新里面 [data-retry-count] 的数字，到点放开并换回可点的文字。数字不进读屏，免得每秒念一次
const RETRY_COOLDOWN_SECONDS = [3, 5, 10];
let retryTicker = 0;

function retryCooldownMs(failCount = 1) {
  const i = Math.min(Math.max(failCount, 1), RETRY_COOLDOWN_SECONDS.length) - 1;
  return RETRY_COOLDOWN_SECONDS[i] * 1000;
}

function retrySecondsLeft(retryAt) {
  return Math.max(0, Math.ceil((Number(retryAt) - Date.now()) / 1000));
}

function tickRetryCountdowns() {
  const waiting = document.querySelectorAll('[data-retry-at]');
  waiting.forEach((el) => {
    const left = retrySecondsLeft(el.dataset.retryAt);
    if (left > 0) {
      el.disabled = true;
      const count = el.querySelector('[data-retry-count]');
      if (count) count.textContent = String(left);
      return;
    }
    delete el.dataset.retryAt;
    el.disabled = false;
    if (el._retryRestore) {
      el.innerHTML = el._retryRestore.html;
      if (el._retryRestore.label == null) el.removeAttribute('aria-label');
      else el.setAttribute('aria-label', el._retryRestore.label);
      el.classList.remove('is-cooling');
      delete el._retryRestore;
    } else if (el.dataset.retryReady) {
      el.textContent = el.dataset.retryReady;
      el.removeAttribute('aria-label');
    }
  });
  if (!document.querySelector('[data-retry-at]')) {
    clearInterval(retryTicker);
    retryTicker = 0;
  }
}

function ensureRetryTicker() {
  if (retryTicker || !document.querySelector('[data-retry-at]')) return;
  retryTicker = setInterval(tickRetryCountdowns, 250);
}

// 给一个按钮挂上冷却：按钮内容换成剩余秒数，到点恢复原样
function startRetryCooldown(button, ms, waitLabel) {
  if (!button) return;
  if (!button._retryRestore) {
    button._retryRestore = { html: button.innerHTML, label: button.getAttribute('aria-label') };
  }
  button.dataset.retryAt = String(Date.now() + ms);
  button.disabled = true;
  button.classList.add('is-cooling');
  button.setAttribute('aria-label', waitLabel);
  button.innerHTML = `<span class="retry-count-num tabular-nums" data-retry-count aria-hidden="true">${retrySecondsLeft(button.dataset.retryAt)}</span>`;
  ensureRetryTicker();
}

function clearRetryCooldown(button) {
  if (!button?.dataset.retryAt) return;
  button.dataset.retryAt = '0';
  tickRetryCountdowns();
}

// 复制文字，返回是否真的复制成功：先试系统剪贴板，不行再用临时文本框。提示要按这个结果写（审查第 13 项）
async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  return copyWithTextarea(text);
}

// 复制不了时：在按钮所在那一块下面摆一个只读文本框，文字已选中，长按就能手动复制
function showCopyFallback(anchor, text, label) {
  document.querySelectorAll('.copy-fallback').forEach((el) => el.remove());
  if (!anchor || !anchor.isConnected) {
    notifyToast(`没能自动复制${label}：${text}`, 'orange');
    return;
  }
  const host = anchor.closest('[data-copy-host]') || anchor.parentElement;
  const box = document.createElement('div');
  box.className = 'copy-fallback';
  box.setAttribute('role', 'status');
  box.innerHTML = `<span>没能自动复制${esc(label)}，长按下面的文字手动复制</span>
    <input class="copy-fallback-input" readonly value="${esc(text)}" aria-label="${esc(label)}" />`;
  host.after(box);
  const input = box.querySelector('input');
  input.focus({ preventScroll: true });
  input.select();
  box.scrollIntoView({ block: 'nearest' });
}

// 没有剪贴板权限或旧 WebView 时的兜底：临时文本框 + execCommand('copy')
function copyWithTextarea(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  // 16px 防止 iPhone 聚焦时放大页面
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;pointer-events:none;';
  document.body.appendChild(ta);
  let ok = false;
  try {
    ta.select();
    ta.setSelectionRange(0, text.length);
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

// 只放大已展示的图片，不重新签名。退出预览时释放图片地址和拖动状态。
// 多图帖：左右滑、左右方向键或两侧按钮切换，往下拖关闭。
function openPhotoPreview(thumbnail) {
  const box = $('#lightbox');
  if (box.classList.contains('open')) return;
  const image = $('#lightboxImg');
  const status = $('#lightboxStatus');
  const prevBtn = $('#lightboxPrev');
  const nextBtn = $('#lightboxNext');
  const count = $('#lightboxCount');
  const group = thumbnail.closest('.post-media-grid');
  const items = group ? Array.from(group.querySelectorAll('[data-zoom-img]')) : [thumbnail];
  let index = Math.max(0, items.indexOf(thumbnail));
  let start = thumbnail.getBoundingClientRect();
  const closeBtn = box.querySelector('button');
  let pointer = null;
  let dragged = false;
  let animation;
  let slideFrom = 0;
  const finish = () => {
    animation?.cancel();
    box.classList.remove('open');
    box.removeAttribute('open');
    image.onload = image.onerror = null;
    image.removeAttribute('src');
    image.style.transform = '';
    status.textContent = '';
    status.classList.remove('is-quiet');
    prevBtn.hidden = nextBtn.hidden = count.hidden = true;
    prevBtn.onclick = nextBtn.onclick = null;
    box.onclick = box.onkeydown = box.onclose = null;
    box.onpointerdown = box.onpointermove = box.onpointerup = box.onpointercancel = null;
    const back = items[index];
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
  const dismiss = () => {
    if (box.open && box.close) box.close();
    else finish();
  };
  // dir：-1 从左边进来，1 从右边进来，0 是第一次打开（从缩略图放大）
  const show = (i, dir = 0) => {
    if (i < 0 || i >= items.length) return;
    index = i;
    slideFrom = dir;
    if (dir) start = { width: 0 };
    const many = items.length > 1;
    prevBtn.hidden = nextBtn.hidden = count.hidden = !many;
    prevBtn.disabled = index === 0;
    nextBtn.disabled = index === items.length - 1;
    count.textContent = `${index + 1} / ${items.length}`;
    status.classList.remove('is-quiet');
    status.textContent = many ? `正在加载第 ${index + 1} 张，共 ${items.length} 张` : '正在加载图片';
    image.hidden = true;
    image.src = items[index].dataset.zoomImg;
  };
  box.onclose = finish;
  box.classList.add('open');
  try {
    box.showModal?.();
  } catch {}
  if (!box.open) {
    box.setAttribute('open', '');
    closeBtn.focus();
  }
  box.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      dismiss();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      show(index + (e.key === 'ArrowLeft' ? -1 : 1), e.key === 'ArrowLeft' ? -1 : 1);
    }
  };
  prevBtn.onclick = (e) => { e.stopPropagation(); show(index - 1, -1); };
  nextBtn.onclick = (e) => { e.stopPropagation(); show(index + 1, 1); };
  image.onerror = () => {
    status.classList.remove('is-quiet');
    status.textContent = items.length > 1 ? '这张没加载出来，可以先看别的，或关闭后重试' : '图片加载失败，请关闭后重试';
  };
  image.onload = () => {
    // 加载好以后，第几张只读给读屏软件听（画面上有底部的「3 / 5」）
    status.classList.add('is-quiet');
    status.textContent = items.length > 1 ? `第 ${index + 1} 张，共 ${items.length} 张` : '';
    image.hidden = false;
    if (!motionAllowed() || pointer) return;
    if (slideFrom) {
      animation = playMotion(image, [
        { transform: `translateX(${slideFrom * 48}px)`, opacity: 0.35 },
        { transform: 'none', opacity: 1 },
      ], { duration: 240, easing: springEasing('snappy') });
      return;
    }
    if (!start.width) return;
    const end = image.getBoundingClientRect();
    if (!end.width || !end.height) return;
    const dx = start.left - end.left + (start.width - end.width) / 2;
    const dy = start.top - end.top + (start.height - end.height) / 2;
    const scale = Math.min(start.width / end.width, start.height / end.height);
    animation = playMotion(image, [
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: .65 },
      { transform: 'none', opacity: 1 },
    ], { duration: 330, easing: springEasing('smooth') });
  };
  show(index);
  const isNav = (target) => target === closeBtn || target.closest?.('.lightbox-nav');
  box.onclick = (e) => {
    if (isNav(e.target) && e.target !== closeBtn) return;
    if (!dragged || e.target === closeBtn || e.detail === 0) dismiss();
    dragged = false;
  };
  box.onpointerdown = (e) => {
    if (!e.isPrimary) {
      pointer = null;
      dragged = true;
      image.style.transform = '';
      return;
    }
    if (isNav(e.target) || e.button !== 0) return;
    dragged = false;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    box.setPointerCapture?.(e.pointerId);
  };
  box.onpointermove = (e) => {
    if (e.pointerId !== pointer?.id) return;
    const dx = e.clientX - pointer.x;
    const dy = e.clientY - pointer.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= 8 && !dragged) return;
    dragged = true;
    animation?.cancel();
    if (!motionAllowed()) return;
    // 横着拖切换（只有多图时），竖着往下拖关闭
    if (items.length > 1 && Math.abs(dx) > Math.abs(dy)) image.style.transform = `translateX(${dx}px)`;
    else image.style.transform = `translateY(${Math.max(0, dy)}px) scale(${1 - Math.min(.16, Math.abs(dy) / 1250)})`;
  };
  box.onpointerup = box.onpointercancel = (e) => {
    if (e.pointerId !== pointer?.id) return;
    const dy = e.clientY - pointer.y;
    const dx = e.clientX - pointer.x;
    pointer = null;
    if (e.type === 'pointerup' && dy > 82 && dy > Math.abs(dx)) return dismiss();
    const from = image.style.transform;
    image.style.transform = '';
    if (e.type === 'pointerup' && items.length > 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
      const to = index + (dx < 0 ? 1 : -1);
      if (to >= 0 && to < items.length) return show(to, dx < 0 ? 1 : -1);
    }
    if (from && motionAllowed()) animation = playMotion(image, [{ transform: from }, { transform: 'none' }],
      { duration: 220, easing: springEasing('snappy') });
  };
}

// ─── 以下三处改编自 DawnUI（github.com/csuyincs-creator/dawnui）──────────────
// 许可：PolyForm Noncommercial 1.0.0（https://polyformproject.org/licenses/noncommercial/1.0.0），校园墙为非商业项目。
// Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)

// 图片渐显（Blur-up Image）：配图还没到时露出占位底色，到了以后从模糊、略放大过渡到清晰。
// 已在缓存里的图片插入时就标成已加载，局部刷新不会闪一下。
function markPostImage(img, state) {
  const frame = img.closest && img.closest('.post-media');
  if (frame && frame.dataset.img !== state) frame.dataset.img = state;
}
function markReadyPostImages(root) {
  if (!root.querySelectorAll) return;
  root.querySelectorAll('.post-media:not([data-img]) img').forEach((img) => {
    if (img.complete) markPostImage(img, img.naturalWidth ? 'loaded' : 'failed');
  });
}
function bindImageReveal() {
  const onImage = (state) => (e) => {
    if (e.target instanceof HTMLImageElement) markPostImage(e.target, state);
  };
  document.addEventListener('load', onImage('loaded'), true);
  document.addEventListener('error', onImage('failed'), true);
  markReadyPostImages(phoneScreen);
  if (typeof MutationObserver === 'function') {
    new MutationObserver((records) => {
      records.forEach((r) => r.addedNodes.forEach((node) => {
        if (node.nodeType === 1) markReadyPostImages(node);
      }));
    }).observe(phoneScreen, { childList: true, subtree: true });
  }
}

// 复制完成（Copy Done）：图标和文字向上滚成对勾，1.6 秒后滚回。成功不再弹提示，失败仍说明原因。
function flipCopyButton(btn) {
  if (!btn || !btn.isConnected) return;
  clearTimeout(btn._flipTimer);
  const [idle, done] = btn.querySelectorAll('.cf > span');
  const set = (on) => {
    btn.classList.toggle('done', on);
    if (idle && done) {
      idle.setAttribute('aria-hidden', String(on));
      done.setAttribute('aria-hidden', String(!on));
    }
  };
  set(true);
  if (motionAllowed()) {
    playMotion(btn, [{ transform: 'scale(1)' }, { transform: 'scale(.93)' }, { transform: 'scale(1)' }], { duration: 260 });
  }
  btn._flipTimer = setTimeout(() => set(false), 1600);
}

// 关注按钮（Follow Button）：加号弯成对勾，按钮宽度随新文字弹性收放。
const FRIEND_PLUS_PATH = 'M12 5L12 19M5 12L19 12';
const FRIEND_CHECK_PATH = 'M5 12.5L9.5 17M9.5 17L19 7.5';
function friendAddLabel() {
  return `<svg class="fo-ic" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="${FRIEND_PLUS_PATH}"/></svg><span class="fo-tx">加好友</span>`;
}
function morphFriendButton(btn, sent) {
  if (!btn || !btn.isConnected) return;
  const before = btn.offsetWidth;
  const path = btn.querySelector('.fo-ic path');
  if (path) path.setAttribute('d', sent ? FRIEND_CHECK_PATH : FRIEND_PLUS_PATH);
  const label = btn.querySelector('.fo-tx');
  if (label) label.textContent = sent ? '已申请' : '加好友';
  btn.classList.toggle('is-sent', sent);
  btn.disabled = sent;
  if (!motionAllowed()) return;
  const after = btn.offsetWidth;
  if (before && after && Math.abs(before - after) > 1) {
    playMotion(btn, [{ width: `${before}px` }, { width: `${after}px` }], { duration: 520, easing: springEasing('bouncy') });
  }
  playMotion(btn, [{ transform: 'scale(.93)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
}

// 下面两处也改编自 DawnUI，许可同上。
// 密码可见（Eye Reveal）：眼睛眨一下、斜线收回，密码改成明文；再点一次眨眼、斜线画回去。
const EYE_SVG =
  '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4l16 16" pathLength="1"/></svg>';
const FIELD_CHECK_SVG =
  '<svg class="fc-mark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12.5L9.5 17L19 7.5" pathLength="1"/></svg>';

// 给输入框套一层定位用的外壳，原来写在输入框上的下边距挪到外壳上，排版不变
function wrapField(input) {
  const parent = input.parentElement;
  if (parent && parent.classList.contains('field-wrap')) return parent;
  const wrap = document.createElement('div');
  wrap.className = 'field-wrap';
  if (input.style.marginBottom) {
    wrap.style.marginBottom = input.style.marginBottom;
    input.style.marginBottom = '0';
  }
  input.replaceWith(wrap);
  wrap.appendChild(input);
  return wrap;
}

function addPasswordReveal(input) {
  if (!input || input.dataset.pwReveal) return;
  input.dataset.pwReveal = '1';
  const wrap = wrapField(input);
  wrap.classList.add('has-eye');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pw-eye';
  btn.setAttribute('aria-label', '显示密码');
  btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = EYE_SVG;
  // 按下时不抢走输入框的焦点：键盘开着就继续开着，光标也不跳
  btn.addEventListener('pointerdown', (e) => e.preventDefault());
  btn.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.classList.toggle('on', show);
    btn.setAttribute('aria-pressed', String(show));
    btn.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
    if (motionAllowed()) {
      playMotion(btn.firstElementChild, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0.1)' }, { transform: 'scaleY(1)' }], {
        duration: 240,
        easing: 'ease-in-out',
      });
    }
  });
  wrap.appendChild(btn);
}

// 输入校验（Field Check）：内容合格时输入框右侧画出对勾；提交时不合格就轻摇一下，并在输入框下面写清哪里不对。
function addFieldCheck(input, isValid) {
  if (!input || input.dataset.fieldCheck) return;
  input.dataset.fieldCheck = '1';
  const wrap = wrapField(input);
  wrap.classList.add('has-check');
  wrap.insertAdjacentHTML('beforeend', FIELD_CHECK_SVG);
  const update = () => wrap.classList.toggle('ok', isValid(input.value.trim()));
  input.addEventListener('input', () => {
    update();
    clearFieldError(input);
  });
  update();
}

function fieldHint(input) {
  const id = `${input.id}Hint`;
  let hint = document.getElementById(id);
  if (!hint) {
    hint = document.createElement('p');
    hint.id = id;
    hint.className = 'field-hint';
    hint.setAttribute('role', 'alert');
    const wrap = input.closest('.field-wrap') || input;
    // 手机号输入框和 +86 在同一行，提示放到整行下面
    const row = wrap.parentElement && wrap.parentElement.classList.contains('phone-input-row') ? wrap.parentElement : wrap;
    row.insertAdjacentElement('afterend', hint);
  }
  return hint;
}

function showFieldError(input, message) {
  if (!input) {
    notifyToast(message, 'orange');
    return;
  }
  const wrap = input.closest('.field-wrap') || input;
  wrap.classList.add('bad');
  const hint = fieldHint(input);
  hint.textContent = message;
  hint.hidden = false;
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', hint.id);
  // 一开始改就把红框和提示收起来
  input.addEventListener('input', () => clearFieldError(input), { once: true });
  shakeElement(wrap);
  input.focus({ preventScroll: true });
}

function clearFieldError(input) {
  if (!input || input.getAttribute('aria-invalid') !== 'true') return;
  const wrap = input.closest('.field-wrap') || input;
  wrap.classList.remove('bad');
  input.removeAttribute('aria-invalid');
  input.removeAttribute('aria-describedby');
  const hint = document.getElementById(`${input.id}Hint`);
  if (hint) hint.hidden = true;
}

// 启动时调用一次：长按菜单 + 渲染后自动检查数字变化
function bindMotion() {
  bindPostPeek();
  bindImageReveal();
  bindMotionPack();
  if (typeof MutationObserver === 'function') {
    new MutationObserver(scheduleValueScan).observe(phoneScreen, { childList: true, subtree: true });
  }
  scheduleValueScan();
}
