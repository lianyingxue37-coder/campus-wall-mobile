/**
 * 纸飞机校园墙（子华 × 三彩 × 一初 × 四初）官网交互：
 * - 等比例缩小展示原应用界面（390×844 → 自适应缩放，严格禁用画内交互）
 * - 首屏先完成官网渲染再延后载入演示 iframe，兼顾真实界面与打开速度
 * - 支持左侧章节与下方全部 8 个功能卡片一键跳转对应原应用专属演示
 */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const viewport = $('#demoViewport');
  const frame = $('#demoFrame');
  const veil = $('#demoLoadingVeil');
  const caption = $('#demoCaption');
  const chapterList = $('#chapterList');
  const THEME_KEY = 'campus_wall_site_theme';

  let siteTheme = localStorage.getItem(THEME_KEY) ||
    (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

  // ─── 390×844 原应用界面等比例缩放适配 ───────────────────────
  function syncDemoScale() {
    if (!viewport || !frame) return;
    const rect = viewport.getBoundingClientRect();
    if (!rect.width) return;
    const scale = rect.width / 390;
    frame.style.setProperty('--demo-scale', scale.toFixed(4));
  }
  if (viewport && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(syncDemoScale).observe(viewport);
  }
  window.addEventListener('resize', syncDemoScale, { passive: true });

  // ─── 与原应用 showcase iframe 通信 ──────────────────────────
  let frameReady = false;
  let pendingJump = null;

  function send(cmd, value) {
    if (!frameReady || !frame || !frame.contentWindow) return;
    frame.contentWindow.postMessage({ source: 'campus-landing', cmd, value }, '*');
  }

  // ─── 自动演示脚本（驱动真实原应用页面与动效） ────────────────
  const CHAPTERS = [
    {
      title: '墙上广场 · 滚动浏览',
      duration: 5000,
      steps: [
        [0, 'closeSheet'], [80, 'tab', 'feed'], [120, 'category', 'all'], [220, 'scroll', 0],
        [1400, 'scroll', 420], [3400, 'scroll', 0],
      ],
      caption: '原应用等比例演示 · 悬浮液态玻璃导航随滚动浮现',
    },
    {
      title: '校园投票 · 一点即见结果',
      duration: 4400,
      steps: [[0, 'closeSheet'], [60, 'category', 'poll'], [1400, 'demoVote']],
      caption: '弹性进度条实时展开',
    },
    {
      title: '闲置集市 · 双列瀑布流',
      duration: 4200,
      steps: [[0, 'closeSheet'], [60, 'hub', 'market'], [2000, 'scroll', 220]],
      caption: '带商品上下文直达私信',
    },
    {
      title: '拼车搭子 · 实时余座',
      duration: 4000,
      steps: [[0, 'closeSheet'], [60, 'hub', 'carpool']],
      caption: '上车自动建立私信会话',
    },
    {
      title: '蓝色大肥鱼 · DeepSeek 大模型',
      duration: 4600,
      steps: [[0, 'closeSheet'], [80, 'ai']],
      caption: 'DeepSeek 大模型纯文字陪伴与校园答疑',
    },
    {
      title: 'X 风格通知 · 好友私信',
      duration: 4200,
      steps: [[0, 'closeSheet'], [80, 'social', 'chats'], [2200, 'social', 'notifs']],
      caption: '好友 1V1 私信 · 通知流直达原帖',
    },
    {
      title: '深空暗黑 · 双物理材质',
      duration: 4400,
      steps: [[0, 'closeSheet'], [80, 'tab', 'feed'], [320, 'theme', '__invert'], [3500, 'theme', '__site']],
      caption: '纸感白 / 深空黑一键切换',
    },
  ];

  // ─── 下方 8 张功能卡片的专属原应用演示动作 ───────────────────
  const FEATURE_DEMOS = {
    confess: {
      steps: [[0, 'closeSheet'], [60, 'category', 'confess'], [1400, 'scroll', 240]],
      caption: '专属演示 · 表白墙（捞人特征卡与心动瞬间）',
    },
    secret: {
      steps: [[0, 'closeSheet'], [60, 'category', 'secret'], [1400, 'scroll', 220]],
      caption: '专属演示 · 匿名树洞（温暖隔空抱抱）',
    },
    lost: {
      steps: [[0, 'closeSheet'], [60, 'hub', 'lost'], [1400, 'scroll', 180]],
      caption: '专属演示 · 失物招领（寻物/招领双状态）',
    },
    market: {
      steps: [[0, 'closeSheet'], [60, 'hub', 'market'], [1400, 'scroll', 220]],
      caption: '专属演示 · 闲置集市（双列瀑布流）',
    },
    carpool: {
      steps: [[0, 'closeSheet'], [60, 'hub', 'carpool'], [1400, 'scroll', 180]],
      caption: '专属演示 · 拼车搭子（实时余座点阵）',
    },
    poll: {
      steps: [[0, 'closeSheet'], [60, 'category', 'poll'], [1200, 'demoVote']],
      caption: '专属演示 · 校园投票（弹性进度条）',
    },
    ai: {
      steps: [[0, 'closeSheet'], [80, 'ai']],
      caption: '专属演示 · 蓝色大肥鱼（DeepSeek 大模型）',
    },
    social: {
      steps: [[0, 'closeSheet'], [80, 'social', 'chats'], [2200, 'social', 'notifs']],
      caption: '专属演示 · X 风格通知与好友私信',
    },
  };

  let chapterIdx = 0;
  let timers = [];
  let paused = false;
  let lockedFeature = false;

  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  function renderChapters() {
    chapterList.innerHTML = CHAPTERS.map(
      (c, i) => `
      <li class="chapter-item ${!lockedFeature && i === chapterIdx ? 'active' : ''}" data-chapter="${i}" style="--chapter-ms:${c.duration}ms">
        <span class="chapter-idx">${i + 1}</span>
        <span>${c.title}</span>
        <span class="chapter-progress"></span>
      </li>`
    ).join('');
  }

  function resolveValue(v) {
    if (v === '__invert') return siteTheme === 'dark' ? 'light' : 'dark';
    if (v === '__site') return siteTheme;
    return v;
  }

  function playChapter(i) {
    clearTimers();
    lockedFeature = false;
    chapterIdx = (i + CHAPTERS.length) % CHAPTERS.length;
    renderChapters();
    const ch = CHAPTERS[chapterIdx];
    caption.textContent = ch.caption;

    ch.steps.forEach(([at, cmd, value]) => {
      timers.push(setTimeout(() => send(cmd, resolveValue(value)), at));
    });
    if (!paused) {
      timers.push(setTimeout(() => playChapter(chapterIdx + 1), ch.duration));
    }
  }

  function playFeatureJump(kind, label) {
    const spec = FEATURE_DEMOS[kind];
    if (!spec) return;
    clearTimers();
    lockedFeature = true;
    paused = true;
    document.body.classList.add('demo-paused');
    $('#demoToggleIcon').textContent = '▶';
    $('#demoToggleText').textContent = '轮播';
    renderChapters();

    caption.textContent = label ? `专属演示 · ${label}（点「轮播」恢复自动切换）` : spec.caption;

    if (!frameReady) {
      pendingJump = { kind, label };
      return;
    }
    send('theme', siteTheme);
    spec.steps.forEach(([at, cmd, value]) => {
      timers.push(setTimeout(() => send(cmd, resolveValue(value)), at));
    });
  }

  function setPaused(next) {
    paused = next;
    lockedFeature = false;
    document.body.classList.toggle('demo-paused', paused);
    $('#demoToggleIcon').textContent = paused ? '▶' : '❚❚';
    $('#demoToggleText').textContent = paused ? '继续' : '暂停';
    if (paused) {
      clearTimers();
      caption.textContent = '演示已暂停 · 点击「继续」或左侧章节切换';
    } else {
      playChapter(chapterIdx + 1);
    }
  }

  chapterList.addEventListener('click', (e) => {
    const item = e.target.closest('[data-chapter]');
    if (!item) return;
    paused = false;
    lockedFeature = false;
    document.body.classList.remove('demo-paused');
    $('#demoToggleIcon').textContent = '❚❚';
    $('#demoToggleText').textContent = '暂停';
    playChapter(Number(item.dataset.chapter));
  });

  $('#demoToggleBtn').addEventListener('click', () => {
    if (lockedFeature) {
      paused = false;
      lockedFeature = false;
      document.body.classList.remove('demo-paused');
      $('#demoToggleIcon').textContent = '❚❚';
      $('#demoToggleText').textContent = '暂停';
      playChapter(chapterIdx + 1);
      return;
    }
    setPaused(!paused);
  });

  // 下方 8 大功能卡片一键跳转至原应用对应专属演示
  $$('[data-demo-jump]').forEach((card) => {
    card.addEventListener('click', () => {
      const kind = card.dataset.demoJump;
      const titleEl = card.querySelector('h3');
      const label = titleEl ? titleEl.textContent.trim() : '';
      const demoEl = document.querySelector('#demo');
      if (demoEl) demoEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      playFeatureJump(kind, label);
    });
  });

  // 演示机 iframe 加载完成：淡出遮罩、同步主题、启动演示（或执行排队的专属跳转）
  frame.addEventListener('load', () => {
    frameReady = true;
    syncDemoScale();
    frame.classList.add('ready');
    if (veil) veil.classList.add('hidden');
    send('theme', siteTheme);
    if (pendingJump) {
      const target = pendingJump;
      pendingJump = null;
      setTimeout(() => playFeatureJump(target.kind, target.label), 180);
    } else {
      setTimeout(() => playChapter(0), 260);
    }
  });

  // 首屏官网先完成首次绘制，再延后挂载原应用 iframe，避免拖慢官网初始渲染
  requestAnimationFrame(() => {
    syncDemoScale();
    setTimeout(() => {
      if (frame && !frame.getAttribute('src') && frame.dataset.src) {
        frame.src = frame.dataset.src;
      }
    }, 60);
  });

  // ─── 网站主题（同步演示机内原应用主题） ──────────────────────
  function applySiteTheme() {
    document.body.classList.toggle('theme-dark', siteTheme === 'dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', siteTheme === 'dark' ? '#000000' : '#f5f5f7');
    const btn = $('#siteThemeBtn');
    btn.innerHTML = siteTheme === 'dark'
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
    send('theme', siteTheme);
  }
  $('#siteThemeBtn').addEventListener('click', () => {
    siteTheme = siteTheme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, siteTheme);
    applySiteTheme();
  });

  // ─── 下载中心分段 ──────────────────────────────────────────
  function selectDl(key) {
    $$('#dlTabs .lg-tab').forEach((b) => b.classList.toggle('active', b.dataset.dl === key));
    $$('[data-dl-panel]').forEach((p) => p.classList.toggle('active', p.dataset.dlPanel === key));
    window.LiquidGlass && window.LiquidGlass.syncTabGroup($('#dlTabs'));
  }
  $('#dlTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-dl]');
    if (b) selectDl(b.dataset.dl);
  });
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) selectDl('ios');
  else if (/Android/i.test(ua)) selectDl('android');

  // ─── 复制网址 & 轻提示 ─────────────────────────────────────
  const toast = document.createElement('div');
  toast.className = 'site-toast lg-surface lg-surface-strong';
  document.body.appendChild(toast);
  let toastTimer = 0;
  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2000);
  }
  function copy(text, okMsg) {
    const done = () => showToast(okMsg);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => showToast(text));
    } else {
      showToast(text);
    }
  }
  const siteUrl = location.href.split('#')[0].replace(/index\.html$/, '');
  const appUrl = new URL('app.html', siteUrl).href;
  $('#appUrlText').textContent = appUrl;
  $('#copyLinkBtn').addEventListener('click', () => copy(siteUrl, '已复制网址，发到 iPhone 用 Safari 打开'));
  $('#copyAppUrlBtn').addEventListener('click', () => copy(appUrl, '已复制应用网址'));
  $('#copyDevPhoneBtn')?.addEventListener('click', () => copy('18530993088', '已复制开发者电话：18530993088'));
  $('#copyDevQqBtn')?.addEventListener('click', () => copy('1139631444', '已复制官方 QQ 群号：1139631444'));

  // ─── 读取最新 Release 版本号 ───────────────────────────────
  fetch('https://api.github.com/repos/lianyingxue37-coder/campus-wall-mobile/releases/latest')
    .then((r) => (r.ok ? r.json() : null))
    .then((rel) => {
      if (!rel) return;
      const apk = (rel.assets || []).find((a) => /\.apk$/i.test(a.name));
      if (apk) {
        const tag = /^v?\d+\.\d+\.\d+$/.test(rel.tag_name || '') ? `v${rel.tag_name.replace(/^v/, '')}` : '';
        $('#apkDownloadBtn').href = apk.browser_download_url;
        $('#apkMeta').textContent = `${tag || rel.tag_name} · ${(apk.size / 1048576).toFixed(2)} MB · 固定签名，覆盖升级保留数据`;
        if (tag && $('#heroVersion')) $('#heroVersion').textContent = tag;
      }
    })
    .catch(() => {});

  // ─── 滚动渐显 & 导航高亮 ───────────────────────────────────
  const io = new IntersectionObserver(
    (entries) => entries.forEach((en) => en.isIntersecting && en.target.classList.add('in')),
    { threshold: 0.12 }
  );
  $$('.reveal').forEach((el) => io.observe(el));

  const navIo = new IntersectionObserver(
    (entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        $$('#navTabs .lg-tab').forEach((t) => t.classList.toggle('active', t.dataset.nav === en.target.id));
        window.LiquidGlass && window.LiquidGlass.syncTabGroup($('#navTabs'));
      });
    },
    { threshold: 0.45 }
  );
  ['demo', 'features', 'download', 'contact'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) navIo.observe(el);
  });

  // 演示机状态栏时钟
  function tick() {
    const d = new Date();
    const clockEl = $('#deviceClock');
    if (clockEl) clockEl.textContent = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  tick();
  setInterval(tick, 30000);

  if (window.LiquidGlass) window.LiquidGlass.init({ host: document.body, tier: 'lite' });
  renderChapters();
  applySiteTheme();
})();
