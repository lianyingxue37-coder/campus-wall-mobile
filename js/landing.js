/**
 * 纸飞机校园墙（子华 × 三彩）官网交互：自动演示脚本（驱动 iframe 内真实应用）、下载中心、滚动渐显、主题同步
 */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const frame = $('#demoFrame');
  const caption = $('#demoCaption');
  const chapterList = $('#chapterList');
  const THEME_KEY = 'campus_wall_site_theme';

  let siteTheme = localStorage.getItem(THEME_KEY) ||
    (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

  // ─── 与 iframe 应用通信 ────────────────────────────────────
  let frameReady = false;
  function send(cmd, value) {
    if (!frameReady || !frame.contentWindow) return;
    frame.contentWindow.postMessage({ source: 'campus-landing', cmd, value }, '*');
  }

  // ─── 演示脚本（每章若干步骤，ms 为相对章节起点的时间） ─────
  const CHAPTERS = [
    {
      title: '墙上广场 · 滚动浏览',
      duration: 5200,
      steps: [
        [0, 'closeSheet'], [80, 'tab', 'feed'], [200, 'scroll', 0],
        [1400, 'scroll', 460], [3400, 'scroll', 0],
      ],
      caption: '悬浮液态玻璃导航随滚动浮现',
    },
    {
      title: '校园投票 · 一点即见结果',
      duration: 4400,
      steps: [[0, 'category', 'poll'], [1500, 'demoVote']],
      caption: '弹性进度条实时展开',
    },
    {
      title: '闲置集市 · 双列瀑布流',
      duration: 4200,
      steps: [[0, 'hub', 'market'], [2200, 'scroll', 220]],
      caption: '带商品上下文直达私信',
    },
    {
      title: '拼车搭子 · 实时余座',
      duration: 4000,
      steps: [[0, 'hub', 'carpool']],
      caption: '上车自动建立私信会话',
    },
    {
      title: '一键发布 · 七种结构化形态',
      duration: 4600,
      steps: [[0, 'tab', 'feed'], [500, 'compose', 'market'], [3800, 'closeSheet']],
      caption: 'iOS 弹簧 Sheet + 背景景深微缩',
    },
    {
      title: '深空暗黑 · 双物理材质',
      duration: 4400,
      steps: [[0, 'tab', 'feed'], [300, 'theme', '__invert'], [3600, 'theme', '__site']],
      caption: '纸感白 / 深空黑一键切换',
    },
  ];

  let chapterIdx = 0;
  let timers = [];
  let paused = false;

  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  function renderChapters() {
    chapterList.innerHTML = CHAPTERS.map(
      (c, i) => `
      <li class="chapter-item ${i === chapterIdx ? 'active' : ''}" data-chapter="${i}" style="--chapter-ms:${c.duration}ms">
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

  function setPaused(next) {
    paused = next;
    document.body.classList.toggle('demo-paused', paused);
    $('#demoToggleIcon').textContent = paused ? '▶' : '❚❚';
    $('#demoToggleText').textContent = paused ? '继续' : '暂停';
    if (paused) {
      clearTimers();
      caption.textContent = '已暂停 · 可直接在手机里操作';
    } else {
      playChapter(chapterIdx + 1);
    }
  }

  chapterList.addEventListener('click', (e) => {
    const item = e.target.closest('[data-chapter]');
    if (!item) return;
    paused = false;
    document.body.classList.remove('demo-paused');
    $('#demoToggleIcon').textContent = '❚❚';
    $('#demoToggleText').textContent = '暂停';
    playChapter(Number(item.dataset.chapter));
  });

  $('#demoToggleBtn').addEventListener('click', () => setPaused(!paused));

  // 用户手动操作手机时自动暂停演示
  $('#demoDevice').addEventListener('pointerdown', () => {
    if (!paused) setPaused(true);
  });

  // 功能卡片跳转至对应演示
  $$('[data-demo-jump]').forEach((card) => {
    card.addEventListener('click', () => {
      const kind = card.dataset.demoJump;
      setPaused(true);
      document.querySelector('#demo').scrollIntoView({ behavior: 'smooth' });
      setTimeout(() => {
        if (kind === 'market' || kind === 'carpool' || kind === 'lost') send('hub', kind);
        else send('category', kind);
        caption.textContent = `正在展示：${card.querySelector('h3').textContent}`;
      }, 500);
    });
  });

  frame.addEventListener('load', () => {
    frameReady = true;
    send('theme', siteTheme);
    setTimeout(() => playChapter(0), 700);
  });

  // ─── 网站主题（同时同步演示机内应用） ──────────────────────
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
  // 顶部和下载区用同一个版本号：页面里写的是这次网站发布的版本（升级版本号时一起改），
  // 读到 GitHub 上最新安装包后两处都换成安装包的版本，免得上面写一个、下面写另一个（审查第 26 项）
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
    $('#deviceClock').textContent = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  tick();
  setInterval(tick, 30000);

  // 网站本身采用 Liquid Glass 作为根本交互（轻量档，避免与演示机内 WebGL 叠加）
  if (window.LiquidGlass) window.LiquidGlass.init({ host: document.body, tier: 'lite' });
  renderChapters();
  applySiteTheme();
})();
