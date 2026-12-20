// 首页往前翻、服务器搜索、分享链接直达、收藏存进账号、「我的足迹」窗口（v2.16.0）。
// 接口在 supabase/community_discovery_migration.sql。数据库还没执行这份迁移时（接口回 404 / PGRST202），
// 每一块都退回原来的做法：首页只有最新一批，搜索只搜已加载的，收藏存在本机，足迹只列已加载的。
//
// 从服务器补进来的帖子都放进 appState.posts（点赞、详情、分享都按 id 在里面找），并打上标记：
//   pagedIn：首页往下翻补进来的更早动态，照常进时间线；
//   extra：搜索结果、足迹、分享直达补进来的，不进时间线。
// 两种都不存进本机缓存（data.js saveState），换账号时清掉（mergeCloudFeed、resetDiscovery）。

const DISCOVERY_PAGE = 30;
const DISCOVERY_EXTRA_KEEP = 400; // 搜索、足迹补进来的帖子最多留这么多，超出的先丢最早补进来的
const FEED_AUTO_STREAK = 3; // 补进来的几页在当前筛选下一条都没显示，就停下来等用户点
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const discovery = {
  uid: null, // 补进来的帖子属于哪个账号（游客是 ''）
  missing: false, // 数据库还没有 campus_feed_page
  bookmarkServer: false, // 动态里带了 bookmarked：收藏已经存在账号里
  bookmarkMissing: false, // 数据库还没有 campus_set_bookmark
  seq: 0,
};

function discoveryUid() {
  return (Cloud && Cloud.getSession && Cloud.getSession()?.user?.id) || '';
}

function discoveryOnline() {
  return Boolean(!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled);
}

function discoveryServer() {
  return discoveryOnline() && !discovery.missing;
}

// ─── 补帖和合并 ─────────────────────────────────────────────
function adoptDiscoveredPost(post, kind) {
  if (discovery.uid === null) discovery.uid = discoveryUid();
  const existing = appState.posts.find((p) => p.id === post.id);
  if (existing) {
    // 首页翻到了之前只为搜索、热榜补进来的帖子：换成这次的内容，放进时间线
    if (kind === 'pagedIn' && (existing.extra || existing.hotOnly)) {
      Object.assign(existing, post, { extra: false, hotOnly: false, pagedIn: true });
    } else if (kind === 'extra' && existing.hotOnly) {
      // 热榜补进来的帖子同步时会清掉；搜索、足迹还要用，改成 extra 留下
      Object.assign(existing, post, { hotOnly: false, extra: true, adoptedSeq: ++discovery.seq });
    } else if (post.bookmarkKnown && !bookmarkPending(post.id)) {
      existing.bookmarked = post.bookmarked;
      existing.bookmarkKnown = true;
    }
    return existing;
  }
  post[kind] = true;
  post.adoptedSeq = ++discovery.seq;
  appState.posts.push(post);
  if (kind === 'extra') trimExtraPosts();
  return post;
}

function trimExtraPosts() {
  const extras = appState.posts.filter((p) => p.extra);
  if (extras.length <= DISCOVERY_EXTRA_KEEP) return;
  const drop = new Set(
    extras
      .filter((p) => p.id !== ui.detailPostId)
      .sort((a, b) => a.adoptedSeq - b.adoptedSeq)
      .slice(0, extras.length - DISCOVERY_EXTRA_KEEP)
      .map((p) => p.id)
  );
  appState.posts = appState.posts.filter((p) => !drop.has(p.id));
}

// 换账号、退出登录：补进来的帖子和翻页、搜索、足迹的进度都不要了
function resetDiscovery(uid = discoveryUid()) {
  discovery.uid = uid;
  appState.posts = appState.posts.filter((p) => !p.extra && !p.pagedIn);
  Object.assign(feedPager, { loading: false, error: '', done: false, paged: false, streak: 0 });
  feedPager.request++;
  clearTimeout(serverSearch.timer);
  Object.assign(serverSearch, { key: '', ids: [], cursor: null, done: false, loading: false, error: '' });
  serverSearch.request++;
  footprints.lists = {};
  bookmarkJobs.clear();
}

// 同步拿到最新一批动态后和本机已有的合起来（sync.js）
function mergeCloudFeed(cloudPosts, uid = '') {
  if (cloudPosts.some((p) => p.bookmarkKnown)) discovery.bookmarkServer = true;
  const prevMap = new Map(appState.posts.map((p) => [p.id, p]));
  const next = cloudPosts.map((cp) => {
    const old = prevMap.get(cp.id);
    if (!old) return cp;
    // 正在存的收藏以本机为准，免得被这次同步带回旧值
    if (bookmarkPending(cp.id)) return { ...cp, bookmarked: Boolean(old.bookmarked), bookmarkKnown: Boolean(old.bookmarkKnown) };
    if (cp.bookmarkKnown) {
      noteLegacyBookmark(old, cp);
      return cp;
    }
    // 旧库不带收藏状态：沿用本机记录
    return { ...cp, bookmarked: Boolean(old.bookmarked) };
  });
  if (discovery.uid !== uid) {
    resetDiscovery(uid);
    return next;
  }
  const seen = new Set(next.map((p) => p.id));
  const oldest = next.reduce((min, p) => (!min || p.createdAt < min.createdAt ? p : min), null);
  appState.posts.forEach((p) => {
    if (seen.has(p.id)) return;
    if (p.extra) next.push(p);
    // 翻过页才留比最新一批更早的帖子：最新一批没覆盖到的时间段，不能当成已经删除
    else if (feedPager.paged && !p.hotOnly && oldest && p.createdAt < oldest.createdAt) {
      p.pagedIn = true;
      next.push(p);
    }
  });
  return next;
}

// 执行迁移前收藏只存在本机。服务端第一次带回收藏状态时，记下本机收藏了、账号里没有的，
// 让用户自己决定要不要存进当前账号（本机缓存说不清是哪个账号收藏的，不自动导入）
function noteLegacyBookmark(old, cp) {
  if (!old.bookmarked || old.bookmarkKnown || cp.bookmarked) return;
  const ids = appState.legacyBookmarkIds || (appState.legacyBookmarkIds = []);
  if (!ids.includes(cp.id)) ids.push(cp.id);
}

// ─── 首页往前翻 ─────────────────────────────────────────────
const feedPager = {
  loading: false,
  error: '',
  done: false,
  paged: false, // 翻过至少一页
  streak: 0, // 连着几页补进来、当前筛选下一条都没多显示
  request: 0,
  filterKey: '',
  observer: null,
  built: false,
};

function oldestTimelinePost() {
  let oldest = null;
  appState.posts.forEach((p) => {
    if (p.hotOnly || p.extra || !p.createdAtRaw) return;
    if (!oldest || p.createdAt < oldest.createdAt || (p.createdAt === oldest.createdAt && p.createdAtRaw < oldest.createdAtRaw)) oldest = p;
  });
  return oldest;
}

function feedPagerApplies() {
  if (!discoveryServer() || ui.cloudSyncingFirst || !feedCloudSyncedOnce) return false;
  if (ui.feedCategory === 'hot') return false;
  if (ui.feedScope === 'friends' && !getActiveUser()) return false;
  return Boolean(oldestTimelinePost());
}

function visibleFeedCount() {
  return document.querySelectorAll('#feedList .post-card').length;
}

function buildFeedMore(box) {
  box.innerHTML = `
    <div class="inline-error" role="alert" hidden></div>
    <button type="button" class="search-more-btn feed-more-btn" data-feed-more></button>
    <p class="feed-more-note" role="status" tabindex="-1" hidden>已经到最早的一条了</p>`;
  feedPager.built = true;
}

// 首页列表底下那一行（feed.js renderFeed 每次画完列表都调用）
function renderFeedMore() {
  const box = $('#feedMore');
  if (!box) return;
  const filterKey = [ui.feedScope, ui.feedCategory, ui.feedSchool, ui.feedSort].join('|');
  if (filterKey !== feedPager.filterKey) {
    feedPager.filterKey = filterKey;
    feedPager.streak = 0;
  }
  if (!feedPagerApplies()) {
    box.hidden = true;
    return;
  }
  if (!feedPager.built) buildFeedMore(box);
  box.hidden = false;
  const errorBox = box.querySelector('.inline-error');
  const btn = box.querySelector('[data-feed-more]');
  const note = box.querySelector('.feed-more-note');
  const hadFocus = box.contains(document.activeElement);
  errorBox.hidden = !feedPager.error;
  if (feedPager.error) errorBox.innerHTML = `${INLINE_ERROR_ICON}<span>更早的动态没加载出来：${esc(feedPager.error)}。检查网络后再点一次。</span>`;
  btn.hidden = feedPager.done;
  note.hidden = !feedPager.done;
  btn.disabled = feedPager.loading;
  btn.setAttribute('aria-busy', String(feedPager.loading));
  btn.textContent = feedPager.loading
    ? '正在加载更早的动态…'
    : feedPager.error
    ? '重新加载更早的动态'
    : feedPager.streak >= FEED_AUTO_STREAK
    ? '继续往前找更早的动态'
    : '加载更早的动态';
  if (hadFocus && feedPager.done) note.focus({ preventScroll: true });
  observeFeedMore(box);
}

function observeFeedMore(box) {
  if (feedPager.observer || typeof IntersectionObserver !== 'function') return;
  feedPager.observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) autoLoadOlderFeed();
    },
    { root: scrollViewport, rootMargin: '0px 0px 600px 0px' }
  );
  feedPager.observer.observe(box);
}

function feedMoreInView() {
  const box = $('#feedMore');
  if (!box || box.hidden) return false;
  return box.getBoundingClientRect().top < scrollViewport.getBoundingClientRect().bottom + 600;
}

function autoLoadOlderFeed() {
  if (ui.activeTab !== 'feed' || feedPager.loading || feedPager.error || feedPager.done) return;
  if (feedPager.streak >= FEED_AUTO_STREAK) return;
  loadOlderFeed(true);
}

async function loadOlderFeed(auto = false) {
  if (feedPager.loading || feedPager.done || !feedPagerApplies()) return;
  const oldest = oldestTimelinePost();
  const uid = discoveryUid();
  const request = ++feedPager.request;
  if (!auto) feedPager.streak = 0;
  const shownBefore = visibleFeedCount();
  feedPager.loading = true;
  feedPager.error = '';
  renderFeedMore();
  try {
    const rows = await Cloud.fetchFeedPage({ limit: DISCOVERY_PAGE, before: { at: oldest.createdAtRaw, id: oldest.id } });
    if (request !== feedPager.request || uid !== discoveryUid()) return;
    rows.forEach((row) => adoptDiscoveredPost(row, 'pagedIn'));
    if (rows.length) feedPager.paged = true;
    if (rows.length < DISCOVERY_PAGE) feedPager.done = true;
    feedPager.loading = false;
    save();
    renderFeed();
    feedPager.streak = visibleFeedCount() > shownBefore ? 0 : feedPager.streak + 1;
    renderFeedMore();
    // 底部还露着（这页太短，或者当前筛选下没多显示几条）就接着往前翻
    requestAnimationFrame(() => {
      if (feedMoreInView()) autoLoadOlderFeed();
    });
  } catch (error) {
    if (request !== feedPager.request || uid !== discoveryUid()) return;
    feedPager.loading = false;
    if (Cloud.isMissingRpc(error)) discovery.missing = true;
    else feedPager.error = error.message || '网络不稳定';
    renderFeedMore();
  }
}

// ─── 服务器搜索 ─────────────────────────────────────────────
const serverSearch = { key: '', ids: [], cursor: null, done: false, loading: false, error: '', request: 0, timer: 0 };
const SERVER_SEARCH_DELAY = 350;

// 搜索框里的词变了（feed.js renderSearchSheet 调用）：停一下再去服务器搜，结果补进 appState.posts（extra）
function syncServerSearch(q) {
  if (!discoveryServer() || !q) {
    clearTimeout(serverSearch.timer);
    if (serverSearch.key) {
      serverSearch.request++;
      Object.assign(serverSearch, { key: '', ids: [], cursor: null, done: false, loading: false, error: '' });
    }
    return;
  }
  const key = `${discoveryUid()}|${q}`;
  if (serverSearch.key === key) return;
  clearTimeout(serverSearch.timer);
  serverSearch.request++;
  Object.assign(serverSearch, { key, ids: [], cursor: null, done: false, loading: true, error: '' });
  serverSearch.timer = setTimeout(runServerSearch, SERVER_SEARCH_DELAY);
}

async function runServerSearch() {
  const key = serverSearch.key;
  if (!key) return;
  const request = ++serverSearch.request;
  const q = key.slice(key.indexOf('|') + 1);
  serverSearch.loading = true;
  serverSearch.error = '';
  try {
    const rows = await Cloud.fetchFeedPage({ query: q, limit: DISCOVERY_PAGE, before: serverSearch.cursor });
    if (request !== serverSearch.request || key !== serverSearch.key) return;
    rows.forEach((row) => {
      const post = adoptDiscoveredPost(row, 'extra');
      if (!serverSearch.ids.includes(post.id)) serverSearch.ids.push(post.id);
    });
    const last = rows[rows.length - 1];
    if (last) serverSearch.cursor = { at: last.createdAtRaw, id: last.id };
    serverSearch.done = rows.length < DISCOVERY_PAGE;
    serverSearch.loading = false;
  } catch (error) {
    if (request !== serverSearch.request || key !== serverSearch.key) return;
    serverSearch.loading = false;
    if (Cloud.isMissingRpc(error)) {
      discovery.missing = true;
      serverSearch.key = '';
    } else {
      serverSearch.error = error.message || '网络不稳定';
    }
  }
  if (ui.activeSheet === 'searchSheet') renderSearchSheet();
}

function continueServerSearch() {
  if (!serverSearch.key || serverSearch.loading || serverSearch.done) return;
  serverSearch.loading = true;
  serverSearch.error = '';
  renderSearchSheet();
  runServerSearch();
}

// 搜索结果底下那一段：正在找、找不到更多、出错重试、继续往前找。没在用服务器搜索时返回空
function serverSearchState(q) {
  if (!q || !serverSearch.key || serverSearch.key !== `${discoveryUid()}|${q}`) return null;
  return serverSearch;
}

function serverSearchFooter(q, { empty = false, rest = 0 } = {}) {
  const st = serverSearchState(q);
  if (!st) return '';
  if (st.loading) {
    return empty
      ? ''
      : `<p class="search-server-note" role="status">正在服务器上找更早的「${esc(q)}」…</p>`;
  }
  if (st.error) {
    return `<div class="inline-error" role="alert">${INLINE_ERROR_ICON}<span>服务器上的搜索没完成：${esc(st.error)}。检查网络后点下面重新搜索。</span></div>
      <button type="button" class="search-more-btn" data-server-search-retry>重新搜索服务器</button>`;
  }
  if (!st.done && rest <= 0) {
    return `<button type="button" class="search-more-btn" data-server-search-more>在服务器上继续找更早的</button>`;
  }
  return '';
}

// ─── 分享链接直达 ───────────────────────────────────────────
async function openSharedPostFromServer(postId) {
  const gone = '这条分享的帖子打不开：可能已经删除，或只有作者的好友能看';
  if (!discoveryServer() || !UUID_RE.test(String(postId))) {
    notifyToast(gone, 'orange');
    return;
  }
  const uid = discoveryUid();
  try {
    const post = await Cloud.fetchPostById(postId);
    if (uid !== discoveryUid()) return;
    if (!post) {
      notifyToast(gone, 'orange');
      return;
    }
    adoptDiscoveredPost(post, 'extra');
    openDetailSheet(post.id);
  } catch (error) {
    if (uid !== discoveryUid()) return;
    if (Cloud.isMissingRpc(error)) {
      discovery.missing = true;
      notifyToast(gone, 'orange');
      return;
    }
    notifyToast(`分享的帖子没打开：${error.message}。检查网络后再点一次链接`, 'orange');
  }
}

// ─── 收藏存进账号 ───────────────────────────────────────────
const bookmarkJobs = new Map(); // 帖子 id → { uid, confirmed：服务端现在的状态 }

function bookmarkPending(postId) {
  return bookmarkJobs.has(postId);
}

// 服务端已经在存收藏（动态里带了 bookmarked）才走账号；旧库照旧存在本机，游客也能收藏
function cloudBookmarkOn() {
  return discoveryOnline() && discovery.bookmarkServer && !discovery.bookmarkMissing;
}

// posts.js 点书签、撤销取消收藏都走这里
function setPostBookmark(postId, want, targetEl = null) {
  const post = appState.posts.find((p) => p.id === postId);
  if (!post) return;
  const cloud = cloudBookmarkOn();
  if (cloud && !requireAuth('收藏帖子')) return;
  const prev = Boolean(post.bookmarked);
  post.bookmarked = want;
  fx(want ? 'like' : 'tap');
  save();
  refreshCurrentTab();
  if (want) bookmarkSpark(reactionButton('bookmark', postId, targetEl));
  if (cloud) sendBookmark(postId, prev);
  if (want) {
    notifyToast('已加入我的收藏', 'orange');
    return;
  }
  // 取消收藏后帖子会从「我的收藏」里消失，给 5 秒撤销
  notifyToast('已取消收藏', 'orange', {
    undo: () => {
      const again = appState.posts.find((p) => p.id === postId);
      if (!again || again.bookmarked) return;
      setPostBookmark(postId, true);
      notifyToast('已放回我的收藏', 'orange');
    },
  });
}

// 一条帖子同时只发一个请求；发完对比本机最新状态，用户中途又点了就再发一次
async function sendBookmark(postId, prev) {
  if (bookmarkJobs.has(postId)) return;
  const job = { uid: discoveryUid(), confirmed: prev };
  bookmarkJobs.set(postId, job);
  let failure = null;
  let wanted = prev;
  for (;;) {
    const current = appState.posts.find((p) => p.id === postId);
    wanted = current ? Boolean(current.bookmarked) : job.confirmed;
    if (wanted === job.confirmed) break;
    try {
      const res = await Cloud.setBookmark(postId, wanted);
      if (bookmarkJobs.get(postId) !== job || job.uid !== discoveryUid()) return;
      job.confirmed = res && typeof res.bookmarked === 'boolean' ? res.bookmarked : wanted;
    } catch (error) {
      if (bookmarkJobs.get(postId) !== job || job.uid !== discoveryUid()) return;
      if (Cloud.isMissingRpc(error)) {
        // 数据库还没有这个接口：收藏照旧只存在本机
        discovery.bookmarkMissing = true;
        bookmarkJobs.delete(postId);
        return;
      }
      failure = error;
      break;
    }
  }
  bookmarkJobs.delete(postId);
  const current = appState.posts.find((p) => p.id === postId);
  if (current) current.bookmarkKnown = true;
  if (!failure) {
    save();
    return;
  }
  if (current) current.bookmarked = job.confirmed;
  save();
  refreshCurrentTab();
  shakeElement(reactionButton('bookmark', postId));
  const what = wanted ? '收藏' : '取消收藏';
  notifyToast(
    /帖子不可见/.test(failure.message || '')
      ? `${what}没有存上：这条帖子已经删除，或你现在看不到了`
      : `${what}没有存上：${failure.message}。检查网络后再点一次书签`,
    'orange'
  );
}

// ─── 「我的足迹」窗口 ───────────────────────────────────────
const FOOTPRINT_TABS = [
  { id: 'mine', label: '发布', empty: '还没有发布过动态。点右下角「+」发第一条。' },
  { id: 'saved', label: '收藏', empty: '还没有收藏。看到想留着的帖子，点卡片上的书签就会存到这里。' },
  { id: 'liked', label: '赞过', empty: '还没有赞过的动态。' },
  { id: 'commented', label: '评论过', empty: '还没有评论过的动态。' },
  { id: 'reported', label: '举报过', empty: '没有举报过的动态。' },
];

const footprints = {
  tab: 'mine',
  lists: {}, // 分栏 → { ids, cursor, done, loading, error, request }
  observer: null,
  importing: false,
  importError: '',
  importedCount: 0,
};

function footprintList(tab) {
  if (!footprints.lists[tab]) {
    footprints.lists[tab] = { ids: [], cursor: null, done: false, loading: false, error: '', request: 0 };
  }
  return footprints.lists[tab];
}

function openFootprints(tab = footprints.tab) {
  if (!requireAuth('查看我的足迹', () => openFootprints(tab))) return;
  footprints.tab = FOOTPRINT_TABS.some((t) => t.id === tab) ? tab : 'mine';
  // 每次打开都从第一页重新取：刚收藏、刚评论的都在
  footprints.lists = {};
  footprints.importError = '';
  footprints.importedCount = 0;
  renderFootprints();
  openSheet('footprintSheet');
  const body = $('#footprintBody');
  if (body) body.scrollTop = 0;
  loadFootprintPage(footprints.tab);
}

function switchFootprintTab(tab) {
  if (tab === footprints.tab) return;
  footprints.tab = tab;
  renderFootprints();
  const body = $('#footprintBody');
  if (body) body.scrollTop = 0;
  // 这一栏取过就不再自动多取一页，往下滑到底才接着取
  const list = footprintList(tab);
  if (!list.ids.length && !list.done) loadFootprintPage(tab);
}

async function loadFootprintPage(tab) {
  if (!discoveryServer()) return;
  const list = footprintList(tab);
  if (list.loading || list.done) return;
  const uid = discoveryUid();
  const request = ++list.request;
  list.loading = true;
  list.error = '';
  if (ui.activeSheet === 'footprintSheet') renderFootprints();
  try {
    const rows = await Cloud.fetchFeedPage({ scope: tab, limit: DISCOVERY_PAGE, before: list.cursor });
    if (request !== list.request || footprints.lists[tab] !== list || uid !== discoveryUid()) return;
    rows.forEach((row) => {
      const post = adoptDiscoveredPost(row, 'extra');
      if (!list.ids.includes(post.id)) list.ids.push(post.id);
    });
    const last = rows[rows.length - 1];
    if (last) list.cursor = { at: last.createdAtRaw, id: last.id };
    list.done = rows.length < DISCOVERY_PAGE;
  } catch (error) {
    if (request !== list.request || footprints.lists[tab] !== list || uid !== discoveryUid()) return;
    if (Cloud.isMissingRpc(error)) discovery.missing = true;
    else list.error = error.message || '网络不稳定';
  }
  list.loading = false;
  if (ui.activeSheet === 'footprintSheet') renderFootprints();
}

// 数据库还没执行迁移、或者官网演示：只能列这台设备上加载过的动态
function localFootprintPosts(tab, me, reportedSet) {
  const mine = (p) => me && p.authorId === me.id;
  const pick = {
    mine,
    saved: (p) => p.bookmarked,
    liked: (p) => p.liked,
    commented: (p) => me && (p.comments || []).some((c) => c.authorId === me.id),
    reported: (p) => reportedSet.has(p.id),
  }[tab];
  return appState.posts.filter((p) => !p.hotOnly && pick(p)).sort((a, b) => b.createdAt - a.createdAt);
}

// 列表里的帖子本机状态变了（取消收藏、取消点赞、删掉了）就先不显示，撤销后再出来
function footprintStillFits(tab, p, me) {
  if (tab === 'mine') return Boolean(me && p.authorId === me.id);
  if (tab === 'saved') return Boolean(p.bookmarked);
  if (tab === 'liked') return Boolean(p.liked);
  return true;
}

function renderFootprints() {
  const tabsEl = $('#footprintTabs');
  const body = $('#footprintBody');
  if (!tabsEl || !body) return;
  const tab = footprints.tab;
  const meta = FOOTPRINT_TABS.find((t) => t.id === tab);
  const me = getActiveUser();
  const reportedSet = new Set(appState.reportedIds || []);
  tabsEl.innerHTML = FOOTPRINT_TABS.map(
    (t) => `<button type="button" class="lg-tab ${t.id === tab ? 'active' : ''}" data-footprint-tab="${t.id}" aria-pressed="${t.id === tab}">${t.label}</button>`
  ).join('');
  const server = discoveryServer();
  const list = footprintList(tab);
  const byId = new Map(appState.posts.map((p) => [p.id, p]));
  let posts = server
    ? list.ids.map((id) => byId.get(id)).filter((p) => p && footprintStillFits(tab, p, me))
    : localFootprintPosts(tab, me, reportedSet);
  if (tab !== 'mine' && tab !== 'reported') posts = posts.filter((p) => !reportedSet.has(p.id) && !isUserBlocked(p.authorId));

  const note = server
    ? ''
    : `<p class="footprint-note" role="note">现在只能列出这台设备上加载过的动态，更早的暂时看不到。</p>`;
  const cards = posts
    .map((p) =>
      renderPostCard(p, {
        allowDelete: tab === 'mine',
        allowUnreport: tab === 'reported' && reportedSet.has(p.id),
      })
    )
    .join('');
  let footer = '';
  if (server) {
    if (list.error) {
      footer = `<div class="inline-error" role="alert">${INLINE_ERROR_ICON}<span>足迹没加载出来：${esc(list.error)}。检查网络后点下面重新加载。</span></div>
        <button type="button" class="search-more-btn" data-footprint-more>重新加载</button>`;
    } else if (list.loading) {
      footer = `<button type="button" class="search-more-btn" disabled aria-busy="true">正在加载${posts.length ? '更早的' : ''}…</button>`;
    } else if (!list.done) {
      footer = `<button type="button" class="search-more-btn" data-footprint-more>加载更早的</button>`;
    } else if (posts.length) {
      footer = `<p class="feed-more-note" role="status">已经到最早的一条了</p>`;
    }
  }
  const waiting = server && !posts.length && (list.loading || (!list.done && !list.error));
  const empty = !posts.length && !waiting && !list.error ? `<div class="empty-box">${esc(meta.empty)}</div>` : '';
  body.innerHTML = `${note}${tab === 'saved' ? legacyBookmarkRow(server) : ''}
    ${cards ? `<div class="feed-list x-timeline footprint-list">${cards}</div>` : ''}
    ${empty}${footer}`;
  LG.bindTabs($('#footprintSheet'));
  requestAnimationFrame(() => LG.syncTabGroup(tabsEl));
  observeFootprintMore(body);
}

function observeFootprintMore(body) {
  if (typeof IntersectionObserver !== 'function') return;
  if (!footprints.observer) {
    footprints.observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        const list = footprintList(footprints.tab);
        if (!list.error && ui.activeSheet === 'footprintSheet') loadFootprintPage(footprints.tab);
      },
      { root: body, rootMargin: '0px 0px 400px 0px' }
    );
  }
  footprints.observer.disconnect();
  const btn = body.querySelector('[data-footprint-more]');
  if (btn && !footprintList(footprints.tab).error) footprints.observer.observe(btn);
}

// 「收藏」分栏顶上：以前存在这台设备上的收藏，用户点了才存进当前账号
function legacyBookmarkRow(server) {
  const ids = appState.legacyBookmarkIds || [];
  if (!server || !cloudBookmarkOn()) return '';
  if (footprints.importedCount && !ids.length) {
    return `<p class="footprint-legacy" role="status">已把 ${footprints.importedCount} 条以前的收藏存进账号。</p>`;
  }
  if (!ids.length) return '';
  return `<div class="footprint-legacy">
      <span>这台设备上还有 ${ids.length} 条以前的收藏没存进账号，换手机会看不到。</span>
      <button type="button" class="footprint-legacy-btn lg-tactile" data-footprint-import ${footprints.importing ? 'disabled aria-busy="true"' : ''}>${footprints.importing ? '正在存…' : '存进当前账号'}</button>
    </div>${footprints.importError ? `<div class="inline-error" role="alert">${INLINE_ERROR_ICON}<span>${esc(footprints.importError)}</span></div>` : ''}`;
}

async function importLegacyBookmarks() {
  if (footprints.importing || !cloudBookmarkOn() || !requireAuth('保存收藏')) return;
  const uid = discoveryUid();
  footprints.importing = true;
  footprints.importError = '';
  renderFootprints();
  let saved = 0;
  try {
    for (const id of [...(appState.legacyBookmarkIds || [])]) {
      try {
        await Cloud.setBookmark(id, true);
        saved++;
        const post = appState.posts.find((p) => p.id === id);
        if (post) Object.assign(post, { bookmarked: true, bookmarkKnown: true });
      } catch (error) {
        // 帖子已经删除或看不到了，存不进去，也不用再提
        if (!/帖子不可见/.test(error.message || '')) throw error;
      }
      if (uid !== discoveryUid()) return;
      appState.legacyBookmarkIds = (appState.legacyBookmarkIds || []).filter((x) => x !== id);
    }
  } catch (error) {
    if (uid !== discoveryUid()) return;
    footprints.importError = `还有 ${(appState.legacyBookmarkIds || []).length} 条没存上：${error.message}。检查网络后再点一次「存进当前账号」`;
  } finally {
    footprints.importing = false;
  }
  footprints.importedCount += saved;
  save();
  // 重新取一遍收藏，刚存进去的排到对应的位置
  footprints.lists.saved = null;
  delete footprints.lists.saved;
  renderFootprints();
  if (footprints.tab === 'saved') loadFootprintPage('saved');
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）。返回 true 表示已处理。
function handleDiscoveryClick(e) {
  const open = e.target.closest('[data-open-footprints]');
  if (open) {
    openFootprints(open.dataset.openFootprints || 'mine');
    return true;
  }
  const tab = e.target.closest('[data-footprint-tab]');
  if (tab) {
    switchFootprintTab(tab.dataset.footprintTab);
    return true;
  }
  if (e.target.closest('[data-footprint-more]')) {
    footprintList(footprints.tab).error = '';
    loadFootprintPage(footprints.tab);
    return true;
  }
  if (e.target.closest('[data-footprint-import]')) {
    importLegacyBookmarks();
    return true;
  }
  if (e.target.closest('[data-feed-more]')) {
    feedPager.error = '';
    loadOlderFeed(false);
    return true;
  }
  if (e.target.closest('[data-server-search-more]')) {
    continueServerSearch();
    return true;
  }
  if (e.target.closest('[data-server-search-retry]')) {
    serverSearch.error = '';
    serverSearch.loading = true;
    renderSearchSheet();
    runServerSearch();
    return true;
  }
  return false;
}
