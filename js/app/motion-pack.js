/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 动效包（v2.12.10）
 * 每个效果只在用户做了对应动作时出现一次，不常驻；系统「减弱动态效果」或「我的 → 精简省电」打开时
 * 一律跳过动画、直接到最终状态，界面上的文字和状态照常变化，不靠动画传达信息。
 *
 * 参考来源：
 * - stringers（MIT，github.com/komako-workshop/stringers）：灵动岛下拉刷新、粒子消散、纪念徽章、极光光弧、
 *   卡片原地展开的思路。原作是 SwiftUI / Expo，这里用网页技术重写，没有用它的源码。
 * - DawnUI（github.com/csuyincs-creator/dawnui）：粘滞标签栏、爱心迸发、顶、角标、星标闪耀、日夜切换、
 *   乐观开关、字数环、云端上传、步骤进度、正在输入、聚光提示、天平投票。按校园墙的样式改编。
 *   许可：PolyForm Noncommercial 1.0.0（https://polyformproject.org/licenses/noncommercial/1.0.0），校园墙为非商业项目。
 *   Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

const MP_SPRING = 'cubic-bezier(.34,1.56,.64,1)';
const mpWait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ─── 纸飞机下拉刷新（思路参考 stringers 灵动岛下拉刷新、DawnUI 棘轮刷新） ───
// 往下拉：纸飞机往后拉、拖出一条虚线，像拉弓蓄力；过了刷新线换成「松手立即刷新」。
// 松手：纸飞机飞出去，同步期间绕着一圈虚线飞；同步完落回原位，文字换成「已是最新」。
const PTR_READY_DIST = 48;
const PTR_STATES = ['is-ready', 'is-launch', 'is-refreshing', 'is-done', 'is-failed'];

function ptrShowProgress(dist) {
  const p = Math.min(1.2, Math.max(0, dist / PTR_READY_DIST));
  ptrIndicator.style.setProperty('--ptr-p', p.toFixed(3));
  ptrIndicator.classList.toggle('is-ready', dist > PTR_READY_DIST);
}

function ptrReset() {
  ptrIndicator.classList.remove('active', ...PTR_STATES);
  ptrIndicator.style.removeProperty('--ptr-p');
}

function ptrLaunch() {
  ptrIndicator.classList.remove('is-ready', 'is-done', 'is-failed');
  ptrIndicator.classList.add('is-launch');
  const launched = ptrIndicator.dataset.launch = String(Date.now());
  setTimeout(() => {
    if (ptrIndicator.dataset.launch !== launched || !ptrIndicator.classList.contains('is-launch')) return;
    ptrIndicator.classList.remove('is-launch');
    ptrIndicator.classList.add('is-refreshing');
  }, motionAllowed() ? 360 : 0);
}

// 同步结束：纸飞机落回来，文字说明结果，停一下再收起
async function ptrLand(ok, startedAt) {
  // 起飞动画至少要看得到；同步太快时补足这点时间
  const minShow = motionAllowed() ? 760 : 0;
  const left = minShow - (Date.now() - startedAt);
  if (left > 0) await mpWait(left);
  delete ptrIndicator.dataset.launch;
  ptrIndicator.classList.remove('is-launch', 'is-refreshing');
  ptrIndicator.classList.add(ok ? 'is-done' : 'is-failed');
  ptrLabel.textContent = ok ? '已是最新' : '没刷新成功';
  await mpWait(motionAllowed() ? 620 : 400);
}

// ─── 推荐 / 好友下划线拉伸（改编自 DawnUI 粘滞标签栏 Gooey Tab Bar 的 stretch 手法） ───
// 前沿用快速曲线先冲向目标，后沿晚 0.08 秒用弹簧跟上，看起来像被拉长又收回。
const FEED_INK_WIDTH = 52;

function stretchTo(el, left, right, dir, fast = 0.25, slow = 0.5) {
  const lead = dir > 0 ? 'right' : 'left';
  const trail = dir > 0 ? 'left' : 'right';
  el.style.transition = `${lead} ${fast}s cubic-bezier(.5,0,.2,1), ${trail} ${slow}s ${MP_SPRING} .08s`;
  el.style.left = `${left}px`;
  el.style.right = `${right}px`;
}

function syncFeedInk(animate = false) {
  const bar = $('#xFeedTabs');
  if (!bar) return;
  let ink = bar.querySelector('.x-feed-ink');
  if (!ink) {
    ink = document.createElement('i');
    ink.className = 'x-feed-ink';
    ink.setAttribute('aria-hidden', 'true');
    bar.append(ink);
    bar.classList.add('has-ink');
  }
  const tab = bar.querySelector('.x-feed-tab.active');
  // 标签栏没显示出来（在别的页面）时量不到尺寸，等它显示时 ResizeObserver 会再叫一次
  if (!tab || !bar.offsetWidth) return;
  const left = tab.offsetLeft + (tab.offsetWidth - FEED_INK_WIDTH) / 2;
  const right = bar.offsetWidth - left - FEED_INK_WIDTH;
  const prev = parseFloat(ink.style.left);
  if (!animate || !motionAllowed() || Number.isNaN(prev)) {
    ink.style.transition = 'none';
    ink.style.left = `${left}px`;
    ink.style.right = `${right}px`;
    return;
  }
  if (Math.abs(prev - left) < 1) return;
  stretchTo(ink, left, right, left > prev ? 1 : -1);
}

// ─── 抱抱蹲跳（改编自 DawnUI 顶 Upvote）：先往下蹲、再跳起来，落地时颜色已经换好，数字照常往上滚 ───
function hugHop(button) {
  if (!button || !motionAllowed()) return;
  playMotion(button, [
    { transform: 'none' },
    { transform: 'translateY(2px) scale(1.06, 0.84)', offset: 0.25 },
    { transform: 'translateY(-7px) scale(0.95, 1.07)', offset: 0.6 },
    { transform: 'none' },
  ], { duration: 540, easing: 'ease-out' });
}

// 在屏幕某个点放几颗一次性的小元素（fixed 定位，动画完就删）
function mpBits(count, x, y, className, setup) {
  const bits = [];
  for (let i = 0; i < count; i++) {
    const bit = document.createElement('span');
    bit.className = `mp-bit ${className}`;
    bit.style.left = `${x}px`;
    bit.style.top = `${y}px`;
    bit.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bit);
    const anim = setup(bit, i);
    if (anim) anim.onfinish = () => bit.remove();
    else bit.remove();
    bits.push(bit);
  }
  setTimeout(() => bits.forEach((bit) => bit.remove()), 1200);
}

// ─── 收藏（改编自 DawnUI 星标闪耀 Star Spark）：图标转着落到位，五个尖角方向迸出短火花 ───
function bookmarkSpark(button) {
  if (!button || !motionAllowed()) return;
  const icon = button.querySelector('svg');
  if (!icon) return;
  playMotion(icon, [
    { transform: 'scale(0.2) rotate(-72deg)' },
    { transform: 'scale(1.15) rotate(8deg)', offset: 0.7 },
    { transform: 'none' },
  ], { duration: 520, easing: 'cubic-bezier(.3,1.5,.5,1)' });
  const r = icon.getBoundingClientRect();
  const color = getComputedStyle(button).color;
  mpBits(5, r.left + r.width / 2, r.top + r.height / 2, 'mp-ray', (bit, k) => {
    bit.style.background = color;
    return bit.animate([
      { transform: `rotate(${k * 72}deg) translateY(-11px) scaleY(1)`, opacity: 1 },
      { transform: `rotate(${k * 72}deg) translateY(-20px) scaleY(0.2)`, opacity: 0 },
    ], { duration: 480, delay: 140, easing: 'ease-out', fill: 'both' });
  });
}

// ─── 底栏「消息」角标（改编自 DawnUI 角标 Badge） ───
function badgeGrow(badge, added) {
  if (!motionAllowed() || !badge.animate) return;
  const peak = 1.12 + Math.min(added, 4) * 0.06;
  playMotion(badge, [{ transform: 'scale(.82)' }, { transform: `scale(${peak})` }, { transform: 'scale(1)' }], {
    duration: 360, easing: springEasing('snappy'),
  });
}

// 读完：真的角标照常立刻藏起来，换一个替身在原地缩没，再溅出几滴
function badgePopAway(badge) {
  if (!motionAllowed()) return;
  const r = badge.getBoundingClientRect();
  if (!r.width) return;
  const ghost = badge.cloneNode(true);
  ghost.removeAttribute('id');
  ghost.classList.add('mp-badge-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.left = `${r.left}px`;
  ghost.style.top = `${r.top}px`;
  ghost.style.width = `${r.width}px`;
  document.body.appendChild(ghost);
  ghost.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)', offset: 0.35 }, { transform: 'scale(0)' }], {
    duration: 260, easing: 'ease-in', fill: 'forwards',
  }).onfinish = () => ghost.remove();
  setTimeout(() => ghost.remove(), 800);
  mpBits(5, r.left + r.width / 2, r.top + r.height / 2, 'mp-drop', (bit, i) => {
    const a = -Math.PI / 2 + (i - 2) * 0.6;
    return bit.animate([
      { transform: 'translate(-50%, -50%)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * 13}px), calc(-50% + ${Math.sin(a) * 13}px)) scale(.9)`, opacity: 1, offset: 0.4 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * 19}px), calc(-50% + ${Math.sin(a) * 5 + 20}px)) scale(.3)`, opacity: 0 },
    ], { duration: 640, delay: 100, easing: 'cubic-bezier(.3,.6,.6,1)', fill: 'both' });
  });
}

// ─── 墨滴换深色（思路参考 stringers 墨滴翻转主题，DawnUI 日夜切换）：新外观从按钮的位置以圆形漫开 ───
// 用浏览器的页面过渡拍下旧画面，再把新画面按圆形裁切逐渐放大；不支持或减弱动态时直接换。
function inkThemeFlip(originEl, apply) {
  if (!(originEl instanceof Element) || !motionAllowed() || typeof document.startViewTransition !== 'function') {
    apply();
    return;
  }
  const r = originEl.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  root.classList.add('mp-ink-flip');
  let transition;
  try {
    transition = document.startViewTransition(apply);
  } catch {
    root.classList.remove('mp-ink-flip');
    apply();
    return;
  }
  transition.ready.then(() => {
    root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] }, {
      duration: 560, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)',
    });
  }).catch(() => {});
  transition.finished.finally(() => root.classList.remove('mp-ink-flip'));
}

// ─── 设置开关（改编自 DawnUI 乐观开关 Optimistic Switch） ───
// 点开关后设置页整页重画，新开关一出来就在终点；先把它放回原处再拨过去，滑块才看得见滑动。
function replaySwitchFlip(id, wasOn) {
  const el = document.getElementById(id);
  if (!el || !el.classList.contains('ios-switch') || !motionAllowed()) return;
  const isOn = el.classList.contains('on');
  if (isOn === wasOn) return;
  el.classList.toggle('on', wasOn);
  void el.offsetWidth;
  el.classList.toggle('on', isOn);
  el.classList.remove('mp-flip');
  void el.offsetWidth;
  el.classList.add('mp-flip');
}

// 要等别人回答的开关（比如向系统申请通知权限）：开关先拨过去；超过 0.3 秒还没回答，才在这一行写「正在…」。
// 返回是否成功；失败时由调用方重画后再调 switchRollback 说明原因。
async function optimisticSwitch(btn, pendingText, run) {
  const sub = btn.closest('.setting-row')?.querySelector('.setting-sub');
  btn.classList.add('on');
  btn.setAttribute('aria-busy', 'true');
  const slow = setTimeout(() => {
    if (!sub?.isConnected) return;
    sub.textContent = pendingText;
    sub.classList.add('mp-pending');
  }, 300);
  let ok = false;
  try {
    ok = Boolean(await run());
  } catch {
    ok = false;
  }
  clearTimeout(slow);
  if (btn.isConnected) btn.removeAttribute('aria-busy');
  return ok;
}

// 失败：开关弹回原位、抖一下，并在这一行写清原因和怎么改
function switchRollback(id, reason) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('on');
  if (motionAllowed()) {
    el.classList.add('on');
    void el.offsetWidth;
    el.classList.remove('on');
    el.classList.remove('mp-shake');
    void el.offsetWidth;
    el.classList.add('mp-shake');
  }
  // 原因直接写进这一行的副标题（原来的说明多半也是在讲同一件事），不另起一行
  const text = el.closest('.setting-row')?.querySelector('.setting-label')?.parentElement;
  if (!text) return;
  let note = text.querySelector('.setting-sub');
  if (!note) {
    note = document.createElement('div');
    note.className = 'setting-sub';
    text.append(note);
  }
  note.classList.add('mp-switch-err');
  note.setAttribute('role', 'status');
  note.textContent = reason;
}

// ─── 发帖字数（改编自 DawnUI 字数环 Count Ring） ───
// 输入框后面垫一层同样排版的镜像，只把超出上限的那段画成红底，用户一眼看到要删哪些字；
// 输入框本身不动，输入法、选中、撤销都还是浏览器自己的。圆环临近上限时放大，刚超出时抖一下。
function markComposeOverflow(input, limit, room) {
  const wrap = input.closest('.compose-text-wrap');
  const mirror = wrap?.querySelector('.compose-mirror');
  const meter = $('.compose-meter');
  const state = room < 0 ? 'over' : room <= 80 ? 'near' : 'ok';
  if (meter && meter.dataset.state !== state) {
    if (state === 'over' && meter.dataset.state && motionAllowed()) {
      playMotion(meter.querySelector('.compose-ring'), [
        { transform: 'scale(1.3)' }, { transform: 'scale(1.3) translateX(-3px)' }, { transform: 'scale(1.3) translateX(3px)' },
        { transform: 'scale(1.3) translateX(-2px)' }, { transform: 'scale(1.3)' },
      ], { duration: 320, easing: 'ease-out' });
    }
    meter.dataset.state = state;
  }
  if (!wrap || !mirror) return;
  wrap.classList.toggle('has-over', room < 0);
  if (room >= 0) {
    mirror.textContent = '';
    return;
  }
  const value = input.value;
  const cut = value.length - value.trimStart().length + limit;
  const cs = getComputedStyle(input);
  ['font', 'letterSpacing', 'lineHeight', 'padding', 'textIndent', 'tabSize', 'wordSpacing'].forEach((key) => {
    mirror.style[key] = cs[key];
  });
  mirror.style.width = `${input.clientWidth}px`;
  mirror.style.height = `${input.clientHeight}px`;
  mirror.innerHTML = `${esc(value.slice(0, cut))}<mark>${esc(value.slice(cut))}</mark>\u200b`;
  mirror.scrollTop = input.scrollTop;
  if (!input.dataset.mirrorBound) {
    input.dataset.mirrorBound = '1';
    input.addEventListener('scroll', () => {
      const m = input.closest('.compose-text-wrap')?.querySelector('.compose-mirror');
      if (m) m.scrollTop = input.scrollTop;
    }, { passive: true });
  }
}

// ─── 删帖碎成粒子（思路参考 stringers pow 粒子消散） ───
// 卡片原地淡出，同时在它的范围里撒一把小碎屑往上飘散；随后空位收拢。减弱动态时直接移除。
function dissolvePostCard(postId) {
  if (!motionAllowed()) return Promise.resolve();
  const card = [...document.querySelectorAll(`.post-card[data-post-id="${CSS.escape(postId)}"]`)]
    .find((el) => el.isConnected && !el.closest('.ios-sheet') && el.getBoundingClientRect().height > 0);
  if (!card) return Promise.resolve();
  const r = card.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) return Promise.resolve();
  const cs = getComputedStyle(card);
  const tones = [cs.color, getComputedStyle(document.body).getPropertyValue('--hig-text-3').trim() || '#8e8e93', '#007aff'];
  const top = Math.max(r.top, 0);
  const bottom = Math.min(r.bottom, innerHeight);
  mpBits(36, 0, 0, 'mp-dust', (bit, i) => {
    const x = r.left + Math.random() * r.width;
    const y = top + Math.random() * (bottom - top);
    const size = 3 + Math.random() * 4;
    bit.style.left = `${x}px`;
    bit.style.top = `${y}px`;
    bit.style.width = `${size}px`;
    bit.style.height = `${size}px`;
    bit.style.background = tones[i % tones.length];
    const dx = (Math.random() - 0.3) * 70;
    const dy = -30 - Math.random() * 70;
    return bit.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 0 },
      { transform: `translate(${dx * 0.2}px, ${dy * 0.15}px) scale(1)`, opacity: 0.9, offset: 0.2 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.3)`, opacity: 0 },
    ], { duration: 520 + Math.random() * 260, delay: (x - r.left) / r.width * 140, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'both' });
  });
  const fade = card.animate([
    { opacity: 1, filter: 'blur(0)', transform: 'scale(1)' },
    { opacity: 0, filter: 'blur(6px)', transform: 'scale(.97)' },
  ], { duration: 320, easing: 'ease-in', fill: 'forwards' });
  return fade.finished.then(() => {
    const h = card.offsetHeight;
    return card.animate([{ height: `${h}px`, marginBottom: cs.marginBottom }, { height: '0px', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px' }], {
      duration: 240, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards',
    }).finished;
  }).catch(() => {});
}

// ─── 大肥鱼「正在输入」撑成气泡（改编自 DawnUI 正在输入 Typing Bubble） ───
// 第一段文字到达时，气泡从三个跳动圆点的大小弹性撑开到文字的大小。用裁切做，文字继续流进来、气泡继续长也不会跳。
function growAiBubble(bubble, update) {
  if (!bubble || !motionAllowed()) {
    update();
    return;
  }
  const from = bubble.getBoundingClientRect();
  update();
  const to = bubble.getBoundingClientRect();
  const dx = Math.max(0, to.width - from.width);
  const dy = Math.max(0, to.height - from.height);
  if (!dx && !dy) return;
  const round = getComputedStyle(bubble).borderRadius || '16px';
  playMotion(bubble, [
    { clipPath: `inset(0 ${dx}px ${dy}px 0 round ${round})` },
    { clipPath: `inset(0 0 0 0 round ${round})` },
  ], { duration: 480, easing: MP_SPRING });
  const text = bubble.firstElementChild;
  if (text) {
    playMotion(text, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], {
      duration: 300, delay: 120, easing: 'ease-out', fill: 'backwards',
    });
  }
}

// ─── 角色扮演聚光引导（改编自 DawnUI 聚光提示 Spotlight Hint） ───
// 老用户第一次在新版里打开大肥鱼：屏幕暗下来，只在「🎭 角色扮演」周围留一圈亮光，旁边一句说明。
// 只出现一次。点亮光里的按钮就直接打开；点暗处、按 Esc、点「知道了」或返回都会关掉。
// 打开后用户已经开始点或打字就不弹，免得打断。
const ROLEPLAY_TIP_KEY = 'campus.tip.roleplay.v1';
let mpLastPointer = 0;
document.addEventListener('pointerdown', () => { mpLastPointer = Date.now(); }, true);

function maybeSpotlightRoleplay(openedAt) {
  try {
    if (localStorage.getItem(ROLEPLAY_TIP_KEY)) return;
  } catch {
    return;
  }
  const sheet = $('#aiChatSheet');
  // v2.15.0 起入口是三段切换里的「🎭 角色扮演」
  const target = sheet?.querySelector('[data-ai-mode="roleplay"]');
  if (ui.activeSheet !== 'aiChatSheet' || !target || roleplaySession() || ui.ai.rpEditor) return;
  if (mpLastPointer > openedAt || sheet.contains(document.activeElement) && document.activeElement.matches('input, textarea')) return;
  const r = target.getBoundingClientRect();
  if (!r.width || r.top < 0 || r.bottom > innerHeight) return;
  try {
    localStorage.setItem(ROLEPLAY_TIP_KEY, '1');
  } catch {}
  showSpotlight(target, {
    title: '新功能：角色扮演',
    text: roleplayAllowed()
      ? '写一段人设，大肥鱼就换成那个角色陪你聊。'
      : '写一段人设，大肥鱼就换成那个角色陪你聊。开通任意订阅后可用。',
    go: '打开角色扮演',
  });
}

function showSpotlight(target, { title, text, go }) {
  const pad = 6;
  const r = target.getBoundingClientRect();
  const radius = Math.min(r.height / 2 + pad, 999);
  const layer = document.createElement('div');
  layer.className = 'mp-spot';
  layer.innerHTML = `
    <div class="mp-spot-hole" style="left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;border-radius:${radius}px"></div>
    <div class="mp-spot-tip" role="dialog" aria-modal="false" aria-labelledby="mpSpotTitle" aria-describedby="mpSpotText">
      <strong id="mpSpotTitle">${esc(title)}</strong>
      <p id="mpSpotText">${esc(text)}</p>
      <div class="mp-spot-actions">
        <button type="button" class="mp-spot-later">知道了</button>
        <button type="button" class="mp-spot-go">${esc(go)}</button>
      </div>
    </div>`;
  document.body.appendChild(layer);
  const tip = layer.querySelector('.mp-spot-tip');
  const hole = layer.querySelector('.mp-spot-hole');
  // 说明放在有空的一侧：下方放得下就放下方
  const below = r.bottom + pad + 12 + tip.offsetHeight < innerHeight - 12;
  tip.style.top = below ? `${r.bottom + pad + 12}px` : `${Math.max(12, r.top - pad - 12 - tip.offsetHeight)}px`;
  tip.style.left = `${Math.min(Math.max(12, r.left + r.width / 2 - tip.offsetWidth / 2), innerWidth - tip.offsetWidth - 12)}px`;
  tip.classList.toggle('above', !below);
  tip.style.setProperty('--arrow-x', `${r.left + r.width / 2 - parseFloat(tip.style.left)}px`);

  const returnFocus = document.activeElement;
  const sheet = target.closest('.ios-sheet');
  let closed = false;
  const watcher = sheet && typeof MutationObserver === 'function'
    ? new MutationObserver(() => { if (!sheet.classList.contains('open')) close(); })
    : null;
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
  function close(openTarget = false) {
    if (closed) return;
    closed = true;
    watcher?.disconnect();
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('popstate', onPop);
    const done = () => layer.remove();
    if (motionAllowed()) layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180 }).onfinish = done;
    else done();
    if (openTarget && target.isConnected) target.click();
    else if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  }
  function onPop() {
    close();
  }
  watcher?.observe(sheet, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('popstate', onPop);
  layer.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target.closest('.mp-spot-go')) return close(true);
    if (e.target.closest('.mp-spot-later')) return close();
    if (e.target.closest('.mp-spot-tip')) return;
    const h = hole.getBoundingClientRect();
    const inHole = e.clientX >= h.left && e.clientX <= h.right && e.clientY >= h.top && e.clientY <= h.bottom;
    close(inHole);
  });
  layer.querySelector('.mp-spot-go').focus({ preventScroll: true });
  if (motionAllowed()) {
    layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    // 光圈从大往里收，落到按钮上，再轻轻呼吸两下
    hole.animate([
      { transform: 'scale(2.4)', opacity: 0 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
    tip.animate([{ opacity: 0, transform: `translateY(${below ? -6 : 6}px)` }, { opacity: 1, transform: 'none' }], {
      duration: 260, delay: 220, easing: 'ease-out', fill: 'backwards',
    });
  }
  return { close };
}

// ─── 订单步骤条（改编自 DawnUI 步骤进度 Step Progress）：付款 → 核对到账 → 开通 ───
// 没付完的订单在「我的订阅订单」里显示走到哪一步；步骤往前走时连线往前填、新的一步弹一下。
const ORDER_STEPS = ['付款', '核对到账', '开通'];
const orderStepSeen = new Map();

function orderStep(o) {
  if (o.status === 'paid') return 3;
  return o.claimed_at ? 2 : 1;
}

function orderStepsHtml(o) {
  const step = orderStep(o);
  const items = ORDER_STEPS.map((label, i) => {
    const n = i + 1;
    const state = n < step ? 'done' : n === step ? 'current' : 'todo';
    return `<li class="${state}"${state === 'current' ? ' aria-current="step"' : ''}><i aria-hidden="true"></i><span>${label}</span></li>`;
  }).join('');
  return `<ol class="order-steps" data-order="${esc(o.id)}" data-step="${step}" aria-label="订单进度：第 ${step} 步，共 3 步"
    style="--fill:${(step - 1) / 2}">${items}</ol>`;
}

// ─── 开通庆祝徽章（思路参考 stringers 3D 黑曜石纪念徽章）：到账时套餐页顶部翻出一枚蓝色徽章 ───
function paidBadgeHtml(celebrate) {
  if (!celebrate) return '';
  const name = celebrate.planName || '订阅';
  return `
    <div class="ai-paid-card" role="status">
      <div class="ai-paid-badge${celebrate.played ? '' : ' flip-in'}" aria-hidden="true">
        <span class="title-badge-icon blue-seal">${renderBadgeSvg('ai_plus')}</span>
      </div>
      <div class="ai-paid-text">
        <strong>${esc(name)}已开通</strong>
        <span>专属额度、多会话、深度思考、自定义角色扮演、评论区 @蓝色大肥鱼 与专属蓝标现已全部解锁</span>
      </div>
    </div>`;
}

function playOrderMotion(body, celebrate) {
  const allowed = motionAllowed();
  body.querySelectorAll('.order-steps[data-order]').forEach((bar) => {
    const id = bar.dataset.order;
    const step = Number(bar.dataset.step);
    const before = orderStepSeen.get(id);
    orderStepSeen.set(id, step);
    if (!allowed || !before || before >= step) return;
    bar.style.setProperty('--fill-from', String((before - 1) / 2));
    bar.classList.add('advancing');
    const dot = bar.querySelector('li.current i');
    if (dot) {
      playMotion(dot, [{ transform: 'scale(.4)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], {
        duration: 420, delay: 260, easing: MP_SPRING, fill: 'backwards',
      });
    }
  });
  if (celebrate && !celebrate.played) {
    celebrate.played = true;
    const card = body.querySelector('.ai-paid-card');
    card?.scrollIntoView({ block: 'start', behavior: allowed ? 'smooth' : 'auto' });
  }
}

// ─── 两选项投票天平（改编自 DawnUI 天平投票 Balance Poll） ───
// 只给两个选项的投票用，放在选项按钮上面，是装饰（票数和百分比照常写在按钮上）。
// 投票前不露结果：横梁水平、托盘空着；投完一块砝码落进选的那边，横梁按真实票数倾斜、晃几下停住。
const BAL_PX = 80;
const BAL_PY = 14;
const BAL_ARM = 56;
const BAL_STR = 24;
const balanceSeen = new Map();

function balanceGoal(votes, voted) {
  return voted ? 0.3 * Math.tanh((votes[1] - votes[0]) / 4.5) : 0;
}

function balanceStack(count) {
  return Array.from({ length: Math.min(count, 6) }, (_, j) =>
    `<rect x="${-7 + (j % 2) * 1.5}" y="${-4.5 - j * 3.4}" width="13" height="3" rx="1"/>`).join('');
}

function balancePanAt(angle, side) {
  const sd = side ? 1 : -1;
  const x = BAL_PX + sd * BAL_ARM * Math.cos(angle);
  const y = BAL_PY + sd * BAL_ARM * Math.sin(angle) + BAL_STR;
  return `translate(${x.toFixed(2)} ${y.toFixed(2)})`;
}

function pollBalanceHtml(postId, options, voted, chosenId) {
  const votes = options.map((o) => Number(o.votes || 0));
  const chosen = options.findIndex((o) => o.id === chosenId);
  const angle = balanceGoal(votes, voted);
  const short = (s) => {
    const t = String(s || '');
    return t.length > 5 ? `${t.slice(0, 5)}…` : t;
  };
  const pans = [0, 1].map((i) => `
      <g class="pb-pan" transform="${balancePanAt(angle, i)}">
        <path class="pb-sl" d="M0 ${-BAL_STR}L-15 0M0 ${-BAL_STR}L15 0"/>
        <path class="pb-dish" d="M-17 0Q0 8 17 0Z"/>
        <g class="pb-stk">${voted ? balanceStack(votes[i]) : ''}</g>
        <text class="pb-lab" y="20" text-anchor="middle">${esc(short(options[i].label))}</text>
      </g>`).join('');
  return `
    <div class="poll-balance" aria-hidden="true" data-balance="${esc(postId)}" data-votes="${votes.join(',')}" data-voted="${voted ? 1 : 0}" data-chosen="${chosen}">
      <svg viewBox="0 0 160 100" width="176" height="110">
        <path class="pb-post" d="M${BAL_PX} ${BAL_PY}V78M${BAL_PX - 14} 80H${BAL_PX + 14}"/>
        <g class="pb-beam" transform="rotate(${(angle * 180 / Math.PI).toFixed(3)} ${BAL_PX} ${BAL_PY})"><path d="M${BAL_PX - BAL_ARM} ${BAL_PY}H${BAL_PX + BAL_ARM}"/></g>
        <circle class="pb-piv" cx="${BAL_PX}" cy="${BAL_PY}" r="3"/>
        ${pans}
      </svg>
    </div>`;
}

function drawBalance(el, angle) {
  el.querySelector('.pb-beam')?.setAttribute('transform', `rotate(${(angle * 180 / Math.PI).toFixed(3)} ${BAL_PX} ${BAL_PY})`);
  el.querySelectorAll('.pb-pan').forEach((pan, i) => pan.setAttribute('transform', balancePanAt(angle, i)));
}

// 新画出来的天平：和上次看到的状态比，刚投完票就放砝码、让横梁带着弹簧晃到位
function scanBalances() {
  document.querySelectorAll('.poll-balance:not([data-seen])').forEach((el) => {
    el.dataset.seen = '1';
    const id = el.dataset.balance;
    const votes = el.dataset.votes.split(',').map(Number);
    const voted = el.dataset.voted === '1';
    const chosen = Number(el.dataset.chosen);
    const goal = balanceGoal(votes, voted);
    const prev = balanceSeen.get(id);
    balanceSeen.set(id, { goal, voted });
    if (!prev || prev.voted || !voted || chosen < 0 || !motionAllowed()) return;
    // 刚投完：先回到投票前的样子（水平、空托盘），砝码落进去以后再放出其他砝码、开始晃
    const stacks = el.querySelectorAll('.pb-stk');
    const finalStacks = [...stacks].map((g) => g.innerHTML);
    stacks.forEach((g) => { g.innerHTML = ''; });
    drawBalance(el, 0);
    const pan = el.querySelectorAll('.pb-pan')[chosen];
    const drop = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    drop.setAttribute('class', 'pb-drop');
    drop.setAttribute('x', '-6.5');
    drop.setAttribute('width', '13');
    drop.setAttribute('height', '3');
    drop.setAttribute('rx', '1');
    pan.append(drop);
    const t0 = performance.now();
    const fall = (now) => {
      const u = Math.min(1, (now - t0) / 260);
      drop.setAttribute('y', (-56 + 51.5 * u * u).toFixed(2));
      if (u < 1) return requestAnimationFrame(fall);
      drop.remove();
      stacks.forEach((g, i) => { g.innerHTML = finalStacks[i]; });
      springBalance(el, 0, (chosen ? 1 : -1) * 0.9, goal);
    };
    requestAnimationFrame(fall);
  });
}

function springBalance(el, from, velocity, goal) {
  let a = from;
  let v = velocity;
  let last = performance.now();
  const start = last;
  const step = (now) => {
    if (!el.isConnected) return;
    const dt = Math.min(0.032, (now - last) / 1000);
    last = now;
    v += (-140 * (a - goal) - 7 * v) * dt;
    a += v * dt;
    const settled = Math.abs(a - goal) < 0.0008 && Math.abs(v) < 0.002;
    drawBalance(el, settled || now - start > 2200 ? goal : a);
    if (!settled && now - start <= 2200) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ─── 帖子原地展开（思路参考 stringers 共享元素卡片展开） ───
// 从列表里点卡片进详情：详情页先整体下移，让详情里那张帖子卡片的顶边对齐列表里的卡片，裁切框只露出这张卡片；
// 然后裁切框展开到全屏、详情页上移归位，看上去是卡片本身长成了整页。背后的首页这时不往左推。
// 点返回 / 系统返回时反过来缩回卡片，落定后淡出、露出列表。展开中途按返回，从当时的样子直接缩回去。
// 手指侧滑返回照常滑出、跟手；从通知、私信等别处进来照常滑入。
// 只在开头和结尾各淡入淡出一小段：中途半透明会透出底下的首页，看起来像晕开的一团。
const MORPH_EASE = 'cubic-bezier(.4,0,.2,1)';
const MORPH_OPEN_MS = 420;
const MORPH_CLOSE_MS = 360;
const MORPH_FULL = { clipPath: 'inset(0px 0px 0px 0px round 0px)', transform: 'translateY(0px)' };
let detailMorph = null; // 正在播的展开 / 缩回：{ sheet, anim }

function detailSourceCard(postId) {
  return [...document.querySelectorAll(`.post-card[data-post-id="${CSS.escape(postId)}"]`)]
    .find((el) => !el.closest('.ios-sheet, .post-peek-layer')) || null;
}

function cardOnScreen(card) {
  const r = card?.getBoundingClientRect();
  return Boolean(r && r.height && r.bottom > 40 && r.top < innerHeight - 40);
}

const insetPx = (n) => `${Math.max(0, n).toFixed(1)}px`;

// 详情页「停在卡片上」时的裁切框和位移。量的时候详情页必须在最终位置（card-morph 下没有位移）
function detailCardFrame(sheet, card) {
  const c = card.getBoundingClientRect();
  const s = sheet.getBoundingClientRect();
  const inner = sheet.querySelector('#detailSheetBody .post-card');
  const d = inner?.getBoundingClientRect();
  // 详情里的卡片已经滚出视野（看评论看到下面了）：不对齐内容，只把裁切框收到卡片的位置
  if (!d || !d.height || d.top < s.top || d.top > s.bottom - 80) {
    return {
      clipPath: `inset(${insetPx(c.top - s.top)} ${insetPx(s.right - c.right)} ${insetPx(s.bottom - c.bottom)} ${insetPx(c.left - s.left)} round 16px)`,
      transform: 'translateY(0px)',
    };
  }
  // 横向贴详情卡片自己的边，纵向取列表卡片的高度；位移把它挪到列表卡片那里
  const radius = parseFloat(getComputedStyle(inner).borderTopLeftRadius) || 16;
  return {
    clipPath: `inset(${insetPx(d.top - s.top)} ${insetPx(s.right - d.right)} ${insetPx(s.bottom - d.top - c.height)} ${insetPx(d.left - s.left)} round ${radius}px)`,
    transform: `translateY(${(c.top - d.top).toFixed(1)}px)`,
  };
}

// 撤掉 card-morph 时不带过渡，直接到「打开」或「关闭」的最终位置。
// 带着过渡撤的话：缩回之后，已经关掉的详情页会以原样重新出现、再向右滑出一次；展开之后首页也会在底下再推一次。
function endCardMorph(sheet) {
  const stage = $('#appStage');
  sheet.style.transition = 'none';
  if (stage) stage.style.transition = 'none';
  sheet.classList.remove('card-morph');
  phoneScreen.classList.remove('card-morph');
  void sheet.offsetWidth;
  sheet.style.transition = '';
  if (stage) stage.style.transition = '';
}

function stopDetailMorph() {
  if (!detailMorph) return;
  const { sheet, anim } = detailMorph;
  detailMorph = null;
  anim.cancel();
  endCardMorph(sheet);
}

// 侧滑返回开始跟手时调用：展开还没播完就直接到位，不和手指抢位置
function settleDetailMorph() {
  if (detailMorph) detailMorph.anim.finish();
}

function playDetailMorph(sheet, frames, duration) {
  const anim = sheet.animate(frames, { duration, fill: 'forwards' });
  const run = { sheet, anim };
  detailMorph = run;
  anim.finished.then(() => {
    if (detailMorph !== run) return; // 已经被新的展开 / 缩回接替
    detailMorph = null;
    endCardMorph(sheet);
    anim.cancel(); // 先到最终位置再撤动画，最后一帧不会闪回
  }, () => {});
}

function expandDetailFromCard(sheet, card) {
  if (!sheet) return;
  stopDetailMorph();
  sheet.dataset.fromCard = card?.dataset?.postId || '';
  if (!card || !card.isConnected || !motionAllowed() || !cardOnScreen(card)) return;
  phoneScreen.classList.add('card-morph');
  sheet.classList.add('card-morph');
  const from = detailCardFrame(sheet, card);
  playDetailMorph(sheet, [
    { ...from, opacity: 0, easing: MORPH_EASE },
    { opacity: 1, offset: 0.16 },
    { ...MORPH_FULL, opacity: 1 },
  ], MORPH_OPEN_MS);
}

// closeAllSheets 关详情页时先调用：能缩回卡片就缩回，返回 true；否则照常滑出
function collapseDetailToCard(sheet) {
  const id = sheet.dataset.fromCard;
  delete sheet.dataset.fromCard;
  // 有内联位移说明是手指侧滑拖出来的，照原样滑走
  if (!id || !motionAllowed() || sheet.style.transform) {
    stopDetailMorph();
    return false;
  }
  // 展开还没播完：记下当时的样子，从那里缩回
  let now = null;
  if (detailMorph && detailMorph.sheet === sheet) {
    const cs = getComputedStyle(sheet);
    now = { clipPath: cs.clipPath, transform: cs.transform, opacity: cs.opacity };
    detailMorph.anim.cancel();
    detailMorph = null;
  }
  // 先让首页回到原位再量卡片位置（打开详情时首页往左推了）
  phoneScreen.classList.add('card-morph');
  sheet.classList.add('card-morph');
  const card = detailSourceCard(id);
  if (!card || !cardOnScreen(card)) {
    endCardMorph(sheet);
    return false;
  }
  const to = detailCardFrame(sheet, card);
  playDetailMorph(sheet, [
    { ...(now || MORPH_FULL), opacity: now ? Number(now.opacity) : 1, easing: MORPH_EASE },
    { opacity: 1, offset: 0.8 },
    { ...to, opacity: 0 },
  ], MORPH_CLOSE_MS);
  return true;
}

// ─── 列表卡片双击居中大红心爆裂（纯 GPU 合成，省电模式下自动跳过） ───
function spawnDoubleTapHeart(x, y) {
  if (!motionAllowed()) return;
  const host = document.body;
  const burst = document.createElement('span');
  burst.className = 'dbltap-heart-burst';
  burst.style.left = `${x}px`;
  burst.style.top = `${y}px`;
  burst.setAttribute('aria-hidden', 'true');
  burst.innerHTML =
    '<span class="dbltap-heart-ring"></span>' +
    '<svg class="dbltap-heart-svg" width="58" height="58" viewBox="0 0 24 24" fill="#ff2d55"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>';
  host.appendChild(burst);
  const svg = burst.querySelector('.dbltap-heart-svg');
  const ring = burst.querySelector('.dbltap-heart-ring');
  const tilt = (Math.random() > 0.5 ? 1 : -1) * (6 + Math.round(Math.random() * 8));
  const anim = playMotion(
    svg,
    [
      { transform: `scale(0.28) rotate(${tilt}deg)`, opacity: 0 },
      { transform: `scale(1.16) rotate(${tilt * 0.5}deg)`, opacity: 1, offset: 0.32 },
      { transform: `scale(0.96) rotate(${tilt * 0.2}deg)`, opacity: 1, offset: 0.56 },
      { transform: `scale(1.24) translateY(-18px) rotate(0deg)`, opacity: 0 },
    ],
    { duration: 680, easing: springEasing('bouncy'), fill: 'forwards' }
  );
  playMotion(
    ring,
    [
      { transform: 'translate(-50%, -50%) scale(0.35)', opacity: 0.8 },
      { transform: 'translate(-50%, -50%) scale(1.45)', opacity: 0 },
    ],
    { duration: 540, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' }
  );
  if (typeof spawnNy2027GoldSparks === 'function') spawnNy2027GoldSparks(x, y, 6);
  anim.onfinish = () => burst.remove();
  anim.oncancel = () => burst.remove();
  setTimeout(() => burst.remove(), 900);
}

// 启动时调用一次（motion.js 的 bindMotion 里）
function bindMotionPack() {
  const bar = $('#xFeedTabs');
  if (bar) {
    syncFeedInk(false);
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => syncFeedInk(false)).observe(bar);
  }
  // 天平在 DOM 变化的微任务里检查：页面还没画出来，先退回投票前的样子不会闪
  if (typeof MutationObserver === 'function') {
    new MutationObserver(scanBalances).observe(phoneScreen, { childList: true, subtree: true });
  }
  scanBalances();
}
