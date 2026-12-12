/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 列表局部刷新与新动态提示
 * - 后台每 12 秒同步一次，原来每次都把整个列表推倒重画（图片重新加载、卡片重播入场动画），看起来一闪一闪。
 *   现在按帖子 / 会话 / 通知逐条比较，只替换内容真的变了的那几条，图片地址没变就沿用原来的图片。
 * - 后台同步来的别人的新帖：停在列表顶部时从上方滑入；正往下翻着看时先攒着，顶部出现「N 条新动态」，
 *   点它或自己滑回顶部才放进列表，不会把正在看的内容顶走。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// ─── 逐条比较替换 ──────────────────────────────────────────
function liveListKey(el, index) {
  const d = el.dataset || {};
  return d.postId || d.openChat || d.openNotif || d.listKey || `#${index}:${el.tagName}.${el.className}`;
}

// 新的那条里如果有同一张图，换回原来已经加载好的 <img>，避免图片重新加载闪一下
function keepLoadedImages(oldEl, newEl) {
  const loaded = new Map();
  oldEl.querySelectorAll('img[src]').forEach((img) => {
    if (img.complete && img.naturalWidth) loaded.set(img.getAttribute('src'), img);
  });
  if (!loaded.size) return;
  newEl.querySelectorAll('img[src]').forEach((img) => {
    const old = loaded.get(img.getAttribute('src'));
    if (!old) return;
    loaded.delete(img.getAttribute('src'));
    old.className = img.className;
    if (img.alt !== old.alt) old.alt = img.alt;
    img.replaceWith(old);
  });
}

// 用 html 更新 container 的子元素：没变的原样保留，变了的替换，新增的插入。返回新插入（以前没有这个键）的元素。
function patchListHtml(container, html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const existing = new Map();
  Array.from(container.children).forEach((el, i) => {
    const key = liveListKey(el, i);
    if (!existing.has(key)) existing.set(key, el);
  });
  const added = [];
  const nodes = Array.from(tpl.content.children).map((el, i) => {
    const key = liveListKey(el, i);
    const source = el.outerHTML;
    const prev = existing.get(key);
    existing.delete(key);
    if (prev && prev.__liveHtml === source) return prev;
    el.__liveHtml = source;
    if (prev) {
      keepLoadedImages(prev, el);
      // 原地替换（比如「3 分钟前」变成「4 分钟前」）不重播入场动画，见 app.css 的 [data-live-replaced]
      el.setAttribute('data-live-replaced', '');
    } else {
      added.push(el);
    }
    return el;
  });
  const keep = new Set(nodes);
  let ref = container.firstChild;
  nodes.forEach((node) => {
    while (ref && !keep.has(ref)) ref = ref.nextSibling;
    if (ref === node) {
      ref = ref.nextSibling;
      return;
    }
    container.insertBefore(node, ref);
  });
  Array.from(container.childNodes).forEach((n) => {
    if (!keep.has(n)) n.remove();
  });
  // 列表结构变了，液态玻璃的折射区域跟着更新
  if (typeof LG !== 'undefined' && LG.wake) LG.wake();
  return added;
}

// ─── 新动态：攒着或滑入 ────────────────────────────────────
const feedHeldPostIds = new Set();
const feedSlideInIds = new Set();
let feedCloudSyncedOnce = false;
const FEED_TOP_SLACK = 48;

function feedAtTop() {
  return scrollViewport.scrollTop < FEED_TOP_SLACK;
}

// sync.js 拉到全校帖子后调用：找出别人新发的帖子，决定滑入还是先攒着
function noteIncomingPosts(prevMap, nextPosts) {
  const firstSync = !feedCloudSyncedOnce;
  feedCloudSyncedOnce = true;
  // 打开 App 后的第一次同步照常整列显示
  if (firstSync || !prevMap.size) return;
  const me = getActiveUser();
  const fresh = nextPosts.filter((p) => !prevMap.has(p.id) && !(me && p.authorId === me.id)).map((p) => p.id);
  if (!fresh.length) return;
  const watching = ui.activeTab === 'feed' && !ui.activeSheet;
  if (watching && feedAtTop()) {
    // 一次来太多就不逐条滑入了，直接出现
    if (fresh.length <= 5) fresh.forEach((id) => feedSlideInIds.add(id));
    return;
  }
  fresh.forEach((id) => feedHeldPostIds.add(id));
}

// feed.js 渲染前调用：把攒着的帖子从这次要显示的列表里拿掉，返回 [要显示的, 攒着的数量]
function splitHeldPosts(list) {
  // 已经回到列表顶部（比如从别的标签页切回来）就不用再提示，直接滑入
  if (feedHeldPostIds.size && ui.activeTab === 'feed' && !ui.activeSheet && scrollViewport.scrollTop < 8) {
    if (feedHeldPostIds.size <= 5) feedHeldPostIds.forEach((id) => feedSlideInIds.add(id));
    feedHeldPostIds.clear();
  }
  if (!feedHeldPostIds.size) return [list, 0];
  const shown = [];
  let held = 0;
  list.forEach((p) => {
    if (feedHeldPostIds.has(p.id)) held += 1;
    else shown.push(p);
  });
  return [shown, held];
}

let feedPillEl = null;
function ensureFeedPill() {
  if (feedPillEl && feedPillEl.isConnected) return feedPillEl;
  const feedEl = $('#feedList');
  if (!feedEl) return null;
  const wrap = document.createElement('div');
  wrap.className = 'feed-new-pill-wrap';
  wrap.innerHTML = `
    <button type="button" class="feed-new-pill lg-tactile" hidden aria-live="polite">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>
      <span></span>
    </button>`;
  feedEl.parentNode.insertBefore(wrap, feedEl);
  feedPillEl = wrap.querySelector('.feed-new-pill');
  feedPillEl.addEventListener('click', () => releaseHeldPosts(true));
  return feedPillEl;
}

function updateFeedPill(heldCount) {
  const pill = heldCount || (feedPillEl && !feedPillEl.hidden) ? ensureFeedPill() : null;
  if (!pill) return;
  const show = heldCount > 0 && ui.activeTab === 'feed';
  if (show) {
    pill.querySelector('span').textContent = `${heldCount > 99 ? '99+' : heldCount} 条新动态`;
    pill.setAttribute('aria-label', `有 ${heldCount} 条新动态，点击回到顶部查看`);
  }
  if (show) placeFeedPill(pill);
  if (show === !pill.hidden) return;
  pill.hidden = !show;
  if (show && motionAllowed()) {
    playMotion(pill, [{ transform: 'translateY(-14px) scale(0.86)', opacity: 0 }, { transform: 'none', opacity: 1 }], {
      duration: 420,
      easing: springEasing('bouncy'),
    });
  }
}

// 提示条吸在首页吸顶栏（含「推荐 / 好友」）下面 8px，按吸顶栏的实际高度算
function placeFeedPill(pill) {
  const head = $('#xFeedTabs') && $('#xFeedTabs').closest('.x-sticky-head');
  if (!head) return;
  const stickyTop = parseFloat(getComputedStyle(head).top) || 0;
  pill.parentNode.style.top = `${Math.round(stickyTop + head.offsetHeight + 8)}px`;
}

// 把攒着的新帖放进列表，从顶部滑入
function releaseHeldPosts(scrollToTop) {
  if (!feedHeldPostIds.size) return;
  if (feedHeldPostIds.size <= 5) feedHeldPostIds.forEach((id) => feedSlideInIds.add(id));
  feedHeldPostIds.clear();
  if (scrollToTop) {
    fx('tap', { sound: false });
    scrollViewport.scrollTo({ top: 0, behavior: motionAllowed() ? 'smooth' : 'auto' });
  }
  renderFeed();
}

// feed.js 渲染后调用：新插入的卡片按需要播放动画
function animateFeedInsertions(added, animateEnter) {
  let stagger = 0;
  added.forEach((el) => {
    const id = el.dataset && el.dataset.postId;
    if (id && feedSlideInIds.has(id)) {
      feedSlideInIds.delete(id);
      slideInFromTop(el);
      return;
    }
    if (animateEnter && el.classList.contains('post-card') && stagger < 8) {
      el.style.setProperty('--stagger', String(stagger));
      el.classList.add('card-enter');
      stagger += 1;
    }
  });
  feedSlideInIds.clear();
}

// 新帖撑开自己的高度从上方滑入，下面的帖子跟着平滑下移
function slideInFromTop(el) {
  if (!motionAllowed()) return;
  const cs = getComputedStyle(el);
  const height = el.offsetHeight;
  if (!height) return;
  const from = { height: '0px', opacity: 0, transform: 'translateY(-16px) scale(0.98)', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px' };
  const to = {
    height: `${height}px`,
    opacity: 1,
    transform: 'none',
    marginBottom: cs.marginBottom,
    paddingTop: cs.paddingTop,
    paddingBottom: cs.paddingBottom,
  };
  el.style.overflow = 'hidden';
  const run = playMotion(el, [from, to], { duration: 460, easing: springEasing('smooth') });
  const done = () => {
    el.style.overflow = '';
  };
  run.onfinish = done;
  run.oncancel = done;
}

// 启动时调用一次：自己滑回顶部时放出攒着的新帖
function bindLiveList() {
  scrollViewport.addEventListener(
    'scroll',
    () => {
      if (feedHeldPostIds.size && ui.activeTab === 'feed' && scrollViewport.scrollTop < 8) releaseHeldPosts(false);
    },
    { passive: true }
  );
}
