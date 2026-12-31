// 在隔离的 Chromium 会话中运行实际页面。只接受本地测试源，所有写入都落在内存里。
// npm install --no-save --package-lock=false playwright-core@1.65.1
// node tests/feedback-browser.mjs  （可用 BROWSER_PATH 指向 Chrome 或 Edge）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const root = path.resolve(process.argv[2] || fileURLToPath(new URL('../', import.meta.url)));
// 传入原生工程内 public 目录时复用同一套检查。这里只模拟 Capacitor 平台标识。
const nativePlatform = process.env.CAMPUS_TEST_PLATFORM || '';
assert.ok(['', 'ios', 'android'].includes(nativePlatform));
const browserPath = [
  process.env.BROWSER_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(p => p && fs.existsSync(p));
const browser = await chromium.launch({
  executablePath: browserPath,
  headless: true,
  args: ['--disable-background-networking', '--host-resolver-rules=EXCLUDE 127.0.0.1, MAP * ~NOTFOUND'],
});
// 图片上传需要浏览器实际传输字节。普通 route.fulfill 模拟不会触发 XHR 上传进度。
let currentFixture;
const server = http.createServer(async (req, res) => {
  const state = currentFixture;
  if (
    req.headers.host !== server.address().address + ':' + server.address().port ||
    !state ||
    req.method !== 'POST' ||
    !req.url.startsWith('/storage/v1/object/campus-')
  ) {
    res.writeHead(404).end();
    return;
  }
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 3_000_000) return res.writeHead(413).end();
  }
  if (!length) return res.writeHead(400).end();
  state.uploads.push(req.url);
  await sleep(state.delay);
  res.writeHead(state.failUpload ? 400 : 200, { 'content-type': 'application/json' }).end('{}');
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
server.unref();
const origin = 'http://127.0.0.1:' + server.address().port;
const me = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const newcomer = 'cccccccc-cccc-4ccc-accc-cccccccccccc';
const peer = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const postId = 'dddddddd-dddd-4ddd-addd-000000000001';
const secretId = 'dddddddd-dddd-4ddd-addd-000000000002';
const ownId = 'dddddddd-dddd-4ddd-addd-000000000003';
const png = fs.readFileSync(path.join(root, 'icons/blue-fat-fish.png'));
const errors = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const passes = [];
function pass(name) {
  passes.push(name);
  console.log('PASS', name);
}
// 元素文字和它实际底色的对比度：底色按祖先的半透明背景一层层叠，直到不透明为止
async function contrastOf(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    const rgba = (c) => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; };
    const over = (top, bottom) => top.slice(0, 3).map((v, i) => v * top[3] + bottom[i] * (1 - top[3])).concat(1);
    const stack = [];
    let opaque = false;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const c = rgba(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) stack.push(c);
      if (c[3] >= 1) { opaque = true; break; }
    }
    let base = opaque ? stack.pop() : document.body.classList.contains('theme-dark') ? [0, 0, 0, 1] : [255, 255, 255, 1];
    for (const c of stack.reverse()) base = over(c, base);
    const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const a = lum(rgba(getComputedStyle(el).color));
    const b = lum(base);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }, sel);
}
// 按应用自己的方式切浅色 / 深色，等背景色过渡结束再量对比度
async function setTheme(page, dark) {
  await page.evaluate((d) => { appState.preferences.theme = d ? 'dark' : 'light'; applyPreferences(); }, dark);
  await sleep(800);
}
// 子华 36 条（34 条学习互助 + 2 条失物）、三彩 3 条失物、1 条只在正文提到子华的表白
function schoolPosts() {
  const list = [];
  for (let i = 0; i < 34; i++) list.push({ ...post(`zh-study-${i}`, 'study', `晚自习第 ${i + 1} 题怎么做`), college: '子华中学 高二' });
  for (let i = 0; i < 2; i++) list.push({ ...post(`zh-lost-${i}`, 'lost', `在操场丢了水杯 ${i + 1}`), college: '子华中学 高一' });
  for (let i = 0; i < 3; i++) list.push({ ...post(`sc-lost-${i}`, 'lost', `捡到一把伞 ${i + 1}`), college: '三彩实验 初三' });
  list.push({ ...post('mention-zh', 'confess', '想对子华的那位同学说谢谢'), college: '模拟班级' });
  return list;
}
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};
const people = [
  { id: me, nickname: '小叶', college: '模拟班级' },
  { id: peer, nickname: '小禾', college: '模拟班级' },
];
function post(id, type, content, meta = {}, author = peer) {
  return {
    id,
    author_id: author,
    author_name: author === me ? '小叶' : '小禾',
    college: '模拟班级',
    type,
    created_at: new Date().toISOString(),
    content,
    tags: ['模拟数据'],
    media_urls: [],
    meta,
    likes_count: 7,
    liked: false,
    status: 'active',
    campus_comments: [],
  };
}
function seed() {
  const posts = [
    post(postId, 'poll', '自习室什么时候开门比较合适？', {
      options: [
        { id: 'a', label: '早上八点', votes: 1 },
        { id: 'b', label: '下午四点', votes: 1 },
      ],
    }),
    post(secretId, 'secret', '树洞测试', { hugs: 6, hugged: false }),
    post(ownId, 'study', '南门见 <script>此处应为纯文本</script>', {}, me),
  ];
  posts[2].media_urls = [origin + '/icons/blue-fat-fish.png'];
  posts[2].campus_comments = [
    {
      id: 'comment-01',
      author_id: me,
      author_name: '小叶',
      content: '今天见',
      created_at: new Date().toISOString(),
    },
  ];
  const messages = Array.from({ length: 22 }, (_, i) => ({
    id: 'from-peer-' + i,
    sender_id: peer,
    receiver_id: me,
    content: '自习安排 第 ' + (i + 1) + ' 条，图书馆见。',
    is_read: true,
    msg_type: 'text',
    created_at: new Date(Date.now() - 60000 * (22 - i)).toISOString(),
  }));
  return {
    posts,
    messages,
    writes: [],
    actions: [],
    deliveries: [],
    uploads: [],
    deleted: [],
    settings: [],
    reads: 0,
    feeds: 0,
    delay: 230,
  };
}

async function fixture({
  admin = false,
  guest = false,
  reduced = false,
  native = nativePlatform,
  tips = false,
  keyboard = false,
  width = 390,
  height = 844,
  ...initial
} = {}) {
  const state = Object.assign(seed(), initial);
  currentFixture = state;
  const ctx = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width, height },
    hasTouch: true,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
    permissions: [],
    locale: 'zh-CN',
  });
  const page = await ctx.newPage();
  if (initial.wishDate) {
    await page.clock.setFixedTime(new Date('2027-01-01T15:00:00+08:00'));
    await page.addInitScript(() => {
      sessionStorage.setItem('campus_ny2027_splash_v1', '1');
      localStorage.setItem('campus_ny2027_greeted_v1', '1');
    });
  }
  page.setDefaultTimeout(4200);
  page.on('pageerror', e => {
    errors.push('JS ' + e.stack);
    console.error('PAGE', e.message);
  });
  const session = {
    user: { id: me, email: 'review@example.test', user_metadata: { nickname: '小叶' } },
    access_token: 'local-test-only',
  };
  await page.addInitScript(
    ({ guest, session, native, tips }) => {
      if (!guest) localStorage.setItem('campus_wall_auth_session_v2', JSON.stringify(session));
      // 一次性的新功能引导会盖住界面，只有专门测它时才打开
      if (!tips) localStorage.setItem('campus.tip.roleplay.v1', '1');
      if (native)
        window.Capacitor = {
          isNativePlatform: () => true,
          getPlatform: () => native,
          Plugins: {
            App: {
              addListener(event, handler) {
                if (event === 'backButton') window.mockSystemBack = handler;
              },
            },
            // 分享图、收款码在安装包里走：先写进缓存目录，再弹系统分享
            Filesystem: {
              async writeFile({ path, data, directory }) {
                (window.nativeFiles = window.nativeFiles || []).push({ path, directory, size: data.length });
                return { uri: 'file:///cache/' + path };
              },
            },
            Share: {
              async share(options) {
                (window.nativeShares = window.nativeShares || []).push(options);
              },
            },
          },
        };
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          async writeText(value) {
            if (window.rejectCopy) throw new Error('模拟权限被拒');
            window.fakeClipboard = value;
          },
        },
      });
      // 兜底的 execCommand('copy') 也走模拟剪贴板，权限被拒时一样失败
      const execCommand = document.execCommand.bind(document);
      document.execCommand = (command, ...rest) => {
        if (command !== 'copy') return execCommand(command, ...rest);
        if (window.rejectCopy) return false;
        const ta = [...document.querySelectorAll('body > textarea[readonly]')].at(-1);
        window.fakeClipboard = ta ? ta.value : '';
        return true;
      };
      // 只替换网络层，真实客户端仍要解析响应头、SSE 和取消信号。
      const original = window.fetch;
      window.mockAI = { requests: [], wakeups: [], headers: null, write: null, abortCount: 0 };
      window.fetch = (input, options = {}) => {
        const url = new URL(String(input), location.href);
        // v2.17 公开助答是独立的边缘请求。只模拟项目两条线路，检查私聊人设不会发到评论区。
        if (url.pathname === '/api/ai/community' &&
            ['https://campus-wall-mobile.pages.dev', 'https://campus-wall-mobile.edgeone.dev'].includes(url.origin)) {
          window.mockAI.wakeups.push({ method: options.method, flag: new Headers(options.headers).get('x-campus-wakeup'), body: options.body });
          return Promise.resolve(Response.json({ ok: true, processed: 0 }));
        }
        if (url.pathname !== '/api/ai/chat') return original(input, options);
        return new Promise((resolve, reject) => {
          const s = window.mockAI;
          const ac = options.signal;
          const row = JSON.parse(options.body);
          s.requests.push(row);
          let stream;
          ac.addEventListener(
            'abort',
            () => {
              s.abortCount++;
              const error = new DOMException('已停止', 'AbortError');
              if (!window.holdLate) {
                if (stream) stream.error(error);
                else reject(error);
              }
            },
            { once: true },
          );
          s.headers = (code = 200) => {
            if (code === 503)
              return resolve(
                new Response('{"code":"LEDGER_UNAVAILABLE","error":"额度服务暂不可用"}', {
                  status: 503,
                  headers: { 'content-type': 'application/json' },
                }),
              );
            if (code !== 200)
              return resolve(
                new Response('{"error":"模拟失败"}', {
                  status: code,
                  headers: { 'content-type': 'application/json' },
                }),
              );
            const body = new ReadableStream({
              start(ctrl) {
                stream = ctrl;
              },
            });
            s.write = (content, finish = false) => {
              const event = { choices: [{ delta: { content } }] };
              stream.enqueue(new TextEncoder().encode('data: ' + JSON.stringify(event) + '\n\n'));
              if (finish) stream.close();
            };
            // 回复结束时边缘函数补发的结算结果（functions/api/ai/chat.js 的 zhifeiji_quota）
            s.quota = (quota) => {
              stream.enqueue(new TextEncoder().encode('data: ' + JSON.stringify({ zhifeiji_quota: quota }) + '\n\n'));
            };
            resolve(new Response(body, { headers: { 'content-type': 'text/event-stream' } }));
          };
        });
      };
    },
    { guest, session, native, tips },
  );
  await ctx.route('**/*', async route => {
    const req = route.request();
    const { pathname, origin: site } = new URL(req.url());
    // 官网读最新安装包版本：没给 githubRelease 时按请求失败处理
    if (site === 'https://api.github.com')
      return state.githubRelease ? route.fulfill({ status: 200, json: state.githubRelease }) : route.fulfill({ status: 503, json: {} });
    if (site !== origin) {
      // 仅连接失败时会尝试备用代理。它也必须被本地拦截。
      if (!pathname.startsWith('/api/sb/')) errors.push('外部请求被拦截 ' + pathname);
      return route.abort();
    }
    const method = req.method();
    const respond = (payload, status = 200) => route.fulfill({ status, json: payload });
    if (pathname === '/js/config.js')
      return route.fulfill({
        contentType: 'text/javascript',
        body: "window.CAMPUS_BACKEND_CONFIG={supabaseUrl:location.origin, supabaseAnonKey:'local-fixture'};",
      });
    if (pathname.startsWith('/storage/v1/object/')) {
      if (pathname.includes('/sign/') && method === 'GET')
        return route.fulfill({ status: 200, contentType: 'image/png', body: png });
      if (pathname.includes('/sign/')) {
        const paths = (req.postDataJSON()?.paths || []).filter(p => p.startsWith('chat/'));
        state.signed = [...(state.signed || []), ...paths];
        return respond(paths.map(path => ({ path, signedURL: `/object/sign/campus-private-media/${path}?token=t` })));
      }
      return route.continue();
    }
    if (pathname === '/auth/v1/token') {
      state.refreshes = (state.refreshes || 0) + 1;
      await sleep(80);
      return respond({
        access_token: 'fresh-token', refresh_token: 'fresh-refresh', expires_in: 3600, token_type: 'bearer',
        user: { id: me, email: 'review@example.test', user_metadata: { nickname: '小叶' } },
      });
    }
    // 注册：返回一个新账号。邀请绑定要用到这次注册返回的 uid
    if (pathname === '/auth/v1/signup') {
      const body = req.postDataJSON();
      state.signups = [...(state.signups || []), body];
      const user = { id: newcomer, email: body.email, user_metadata: body.data };
      return respond({ access_token: 'newcomer-token', refresh_token: 'newcomer-refresh', expires_in: 3600, user });
    }
    if (pathname.startsWith('/rest/v1/')) {
      const v = req.postData() ? req.postDataJSON() : {};
      const name = pathname.split('/').pop();
      if (state.failSave && req.method() !== 'GET' && ['campus_save_profile', 'campus_profiles', 'campus_posts', 'campus_submit_report', 'campus_set_block'].includes(name))
        return respond({ message: '网络不稳定' }, 400);
      // 邀请和体验卡：没给对应 state 时按「线上还没执行迁移」回 404
      const missing = () => respond({ code: 'PGRST202', message: 'Could not find the function public.' + name }, 404);
      const invite = state.invite || {};
      if (name === 'campus_invite_preview') return invite.preview ? respond(invite.preview) : missing();
      if (name === 'campus_invite_bind') {
        state.binds = [...(state.binds || []), { ...v, auth: req.headers().authorization }];
        if (invite.failBind) return respond({ message: '模拟断网' }, 503);
        return invite.bind ? respond(invite.bind) : missing();
      }
      if (name === 'campus_invite_dashboard') {
        if (invite.failDashboard) return respond({ message: '模拟失败' }, 500);
        return invite.dashboard ? respond(invite.dashboard) : missing();
      }
      if (name === 'campus_trial_wallet') return invite.wallet ? respond(invite.wallet) : missing();
      if (name === 'campus_trial_activate') {
        state.activations = [...(state.activations || []), v];
        await sleep(state.delay);
        if (!invite.activate) return missing();
        const card = invite.wallet?.cards.find(c => c.id === v.p_card);
        if (invite.activate.ok && card) Object.assign(card, { state: 'active', expires_at: invite.activate.expires_at });
        return respond(invite.activate);
      }
      if (name === 'campus_admin_invites') {
        state.adminInviteQueries = [...(state.adminInviteQueries || []), v];
        return invite.admin ? respond(invite.admin) : missing();
      }
      if (name === 'campus_admin_invite_cards') return invite.adminCards ? respond(invite.adminCards) : missing();
      // 兑换码：state.redeem 是「码 → 兑换结果」，没列出的码按不存在处理
      if (name === 'campus_redeem_code') {
        state.redeemCalls = [...(state.redeemCalls || []), v];
        await sleep(state.delay);
        if (!state.redeem) return missing();
        if (state.redeem.fail) return respond({ message: '模拟断网' }, 503);
        return respond(state.redeem[v.p_code] || { ok: false, state: 'invalid' });
      }
      if (name === 'campus_admin_redeem_list') {
        if (!state.redeemAdmin) return missing();
        return respond({ items: state.redeemAdmin.items, has_more: false });
      }
      if (name === 'campus_admin_redeem_create') {
        state.redeemCreates = [...(state.redeemCreates || []), v];
        const codes = Array.from({ length: v.p_count }, (_, i) => 'NEWCDE' + 'ABCDEFGHJK'[i] + 'MNPQR');
        state.redeemAdmin.items.unshift(...codes.map(code => ({
          code, days: v.p_days, max_uses: v.p_max_uses, used_count: 0, note: v.p_note, active: true,
          created_at: new Date().toISOString(),
        })));
        return respond({ ok: true, codes, days: v.p_days, max_uses: v.p_max_uses });
      }
      if (name === 'campus_admin_redeem_set_active') {
        state.redeemToggles = [...(state.redeemToggles || []), v];
        const item = state.redeemAdmin.items.find(i => i.code === v.p_code);
        if (item) item.active = v.p_active;
        return respond(item ? { ok: true, active: v.p_active } : { ok: false, state: 'not_found' });
      }
      // 签到：state.checkin 是 campus_checkin_status 的返回；没有就当数据库还没加签到
      if (name === 'campus_checkin_status') {
        if (!state.checkin) return missing();
        if (state.checkinStatusFail) return respond({ message: '模拟失败' }, 503);
        return respond(state.checkin);
      }
      if (name === 'campus_checkin') {
        state.checkinCalls = (state.checkinCalls || 0) + 1;
        await sleep(state.delay);
        if (state.checkinFail) return respond({ message: '模拟断网' }, 503);
        const c = state.checkin;
        if (c.checked_today) return respond({ ...c, ok: true, already: true });
        const streak = c.streak + 1;
        const reward = streak % 7 === 0 ? 30 : 10;
        const unlocked = streak === 7 ? ['sunshine_7d'] : streak === 21 ? ['paperplane_star'] : [];
        Object.assign(c, { streak, points: c.points + reward, checked_today: true, next_reward: (streak + 1) % 7 === 0 ? 30 : 10 });
        return respond({ ...c, ok: true, already: false, reward, unlocked });
      }
      if (name === 'campus_points_redeem_ai') {
        state.pointRedeems = [...(state.pointRedeems || []), v];
        await sleep(state.delay);
        if (state.pointRedeemFail) return respond({ message: '模拟断网' }, 503);
        const c = state.checkin;
        if (c.points < 80) return respond({ ok: false, state: 'not_enough', points: c.points, need: 80 - c.points });
        c.points -= 80;
        return respond({ ok: true, again: false, points: c.points, expires_at: '2026-12-15T16:00:00Z' });
      }
      // 禁言：state.mute 是 campus_my_mute 的返回；state.modLog 有值才算数据库加了禁言和溯源
      // 楼中楼和 @：state.mentions 是 campus_my_mentions 的返回，没给时当数据库还没装
      if (name === 'campus_my_mentions') return state.mentions ? respond(state.mentions) : missing();
      if (name === 'campus_fish_status') return state.fishStatus ? respond(state.fishStatus) : missing();
      if (name === 'campus_my_mute') {
        state.muteChecks = (state.muteChecks || 0) + 1;
        return state.mute ? respond(state.mute) : missing();
      }
      if (name === 'campus_admin_moderation_log') {
        if (!state.modLog) return missing();
        return respond({ items: state.modLog, has_more: false });
      }
      if (name === 'campus_admin_reveal_author') {
        state.reveals = [...(state.reveals || []), v];
        state.modLog.unshift({ id: 100 + state.modLog.length, action: 'reveal', target_uid: peer, target_name: '小禾',
          post_id: v.p_post, comment_id: v.p_comment, admin_name: '小叶', created_at: new Date().toISOString() });
        return respond({ ok: true, uid: peer, nickname: '小禾', college: '模拟班级', muted_until: null, mute_reason: '' });
      }
      if (name === 'campus_admin_mute_author' || name === 'campus_admin_set_mute') {
        state.mutes = [...(state.mutes || []), { name, ...v }];
        const until = v.p_hours ? new Date(Date.now() + v.p_hours * 3600e3).toISOString() : null;
        state.modLog.unshift({ id: 100 + state.modLog.length, action: v.p_hours ? 'mute' : 'unmute', target_uid: peer,
          target_name: '小禾', hours: v.p_hours, reason: v.p_reason, admin_name: '小叶', created_at: new Date().toISOString() });
        return respond({ ok: true, muted_until: until });
      }
      if (name === 'campus_admin_trial_revoke') {
        state.revokes = [...(state.revokes || []), v];
        const card = invite.adminCards?.cards.find(c => c.id === v.p_card);
        if (card) Object.assign(card, { state: 'revoked', remaining_tokens: 0 });
        return respond({ ok: true, state: 'revoked' });
      }
      // 往前翻、单帖直达、收藏存进账号（supabase/community_discovery_migration.sql）。
      // 没给 state.discovery 时按「线上还没执行迁移」回 404；给了就把 discovery.pool（从新到旧）当服务器上的全部帖子
      const disc = state.discovery;
      const withMark = (r) => ({ ...r, bookmarked: (disc.bookmarks || []).includes(r.id) });
      if (['campus_feed_page', 'campus_post_by_id', 'campus_set_bookmark'].includes(name)) {
        if (!disc) return missing();
        (disc.calls ||= []).push({ name, ...v });
        if (disc.delay) await sleep(disc.delay);
        if (disc.fail?.[name]) {
          const message = disc.fail[name];
          delete disc.fail[name]; // 只失败一次
          return respond({ message }, 400);
        }
        const pool = disc.pool || state.posts;
        if (name === 'campus_set_bookmark') {
          disc.bookmarks = (disc.bookmarks || []).filter((id) => id !== v.p_post);
          if (v.p_enabled) disc.bookmarks.push(v.p_post);
          return respond({ id: v.p_post, bookmarked: v.p_enabled });
        }
        if (name === 'campus_post_by_id') {
          const row = pool.find((r) => r.id === v.p_post);
          return respond(row ? withMark(row) : null);
        }
        const scope = v.p_scope || 'all';
        const ids = scope === 'saved' ? disc.bookmarks || [] : (disc.scopes || {})[scope] || [];
        const q = (v.p_query || '').toLowerCase();
        const rows = pool
          .filter((r) => scope === 'all' || (scope === 'mine' ? r.author_id === me : ids.includes(r.id)))
          .filter((r) => !q || [r.content, r.author_name, r.college, ...(r.tags || []), r.meta?.itemName].join(' ').toLowerCase().includes(q))
          .filter((r) => !v.p_before_at || r.created_at < v.p_before_at || (r.created_at === v.p_before_at && r.id < v.p_before_id))
          .slice(0, v.p_limit || 30);
        return respond(rows.map(withMark));
      }
      if (name === 'campus_feed') {
        state.feeds++;
        if (state.feedDelay) await sleep(state.feedDelay);
        if (state.failFeed) return respond({ message: '模拟失败' }, 400);
        // 执行迁移后首页一次给最新 60 条，带上本人的收藏状态
        return respond(disc ? (disc.pool || state.posts).slice(0, disc.feedLimit || 60).map(withMark) : state.posts);
      }
      if (name === 'campus_set_comment_like') {
        state.commentLikes = [...(state.commentLikes || []), v];
        await sleep(state.delay);
        return state.failCommentLike ? respond({ message: '模拟失败，请重试' }, 400) : respond(null);
      }
      if (name === 'campus_post_action') {
        state.actions.push(v);
        state.lastAuth = req.headers().authorization;
        // 热榜里可能有首页最新 60 条之外的旧帖
        const item = state.posts.find(p => p.id === v.p_post) || (state.hot || []).find(p => p.id === v.p_post);
        await sleep(state.delay);
        if (state.failReaction) return respond({ message: '模拟失败，请重试' }, 400);
        if (v.p_action === 'like' && item.liked !== v.p_enabled) {
          item.liked = v.p_enabled;
          item.likes_count += item.liked ? 1 : -1;
        }
        if (v.p_action === 'hug' && item.meta.hugged !== v.p_enabled) {
          item.meta.hugged = v.p_enabled;
          item.meta.hugs += item.meta.hugged ? 1 : -1;
        }
        if (v.p_action === 'vote' && !item.meta.votedOptionId) {
          item.meta.votedOptionId = v.p_choice;
          item.meta.options.find(o => o.id === v.p_choice).votes++;
        }
        return respond({ liked: item.liked, likes: item.likes_count, meta: item.meta });
      }
      if (name === 'campus_admins') return respond([{ email: session.user.email }]);
      if (name === 'campus_hot_posts') {
        (state.hotCalls = state.hotCalls || []).push(v);
        if (state.hotDelay) await sleep(state.hotDelay);
        if (state.hotMissing)
          return respond({ code: 'PGRST202', message: 'Could not find the function public.campus_hot_posts' }, 404);
        if (state.failHot) return respond({ message: '模拟热榜失败' }, 400);
        // 服务端按热度排好；这里按传入顺序原样返回，只模拟合集和学校筛选
        const kw = { zihua: '子华', sancai: '三彩' }[v.p_school];
        return respond((state.hot || []).filter(p =>
          (!v.p_category || p.type === v.p_category) && (!kw || (p.college + ' ' + p.content).includes(kw))));
      }
      if (name === 'campus_my_profile') return respond([people[0]]);
      if (name === 'campus_profiles' || name === 'campus_admin_profiles') return respond(state.people || people);
      if (name === 'campus_settings' && method === 'POST') {
        state.settings.push(v);
        await sleep(state.delay);
        return state.failSetting ? respond({ message: '模拟保存失败' }, 400) : respond([]);
      }
      if (name === 'campus_settings' && admin)
        return respond([
          { key: 'app_release', value: { latestVersion: '2.12.5', minVersion: '2.12.4', forceUpdate: false } },
        ]);
      if (name === 'campus_pay_plans')
        // v2.15.0 起套餐是 Plus/Pro/Max/Ultra 四档，打开订阅页默认选中 Pro（core.js 的 selectedPlanId）
        return respond([{ id: 'ai_pro', tier: 'pro', name: 'Pro · 30天', days: 30, active: true, price_cny: 8 }]);
      if (name === 'campus_ai_roleplay_status') {
        if (state.roleplay === 'fail') return respond({ message: 'function not found' }, 404);
        return respond(state.roleplay || { allowed: false, reason: 'need_month_card' });
      }
      if (name === 'campus_pay_codes')
        return state.failPayCodes ? respond({ message: '模拟失败' }, 500) : respond(state.payCodes || []);
      if (name === 'campus_settings' && method === 'GET' && state.afdian)
        return respond([{ key: 'afdian_pay', value: state.afdian }]);
      if (name === 'campus_pay_orders') return respond(state.orders || []);
      if (name === 'campus_pay_order_create') {
        (state.payCreates = state.payCreates || []).push(v);
        await sleep(state.createDelay || 80);
        return respond({
          id: 11, code: '123456', plan_id: v.p_plan_id, plan_name: 'Pro · 30天', days: 30,
          amount: 7.93, base_amount: 8, discount_cents: 7, is_dynamic_amount: true,
          channel: v.p_channel, status: 'open', claimed_at: null,
          expires_at: new Date(Date.now() + 600000).toISOString(),
          qr_image: origin + '/icons/blue-fat-fish.png',
          ...(v.p_channel === 'afdian' ? { is_dynamic_amount: false, amount: 8, pay_url: 'https://afdian.com/a/test' } : {}),
        });
      }
      if (name === 'campus_pay_order_claim') {
        (state.claims = state.claims || []).push(v);
        return respond({ ok: true });
      }
      if (name === 'campus_ai_status' && state.failAiStatus) return respond({ message: '模拟失败' }, 500);
      if (name === 'campus_ai_status' && state.aiStatus) {
        if (state.aiStatusDelay) await sleep(state.aiStatusDelay);
        return respond(state.aiStatus);
      }
      if (name === 'campus_ai_status')
        return respond({
          remaining_tokens: 100000,
          limit_tokens: 100000,
          used_tokens: 0,
          is_sub: true,
          period: 'week',
        });
      if (name === 'campus_messages') {
        if (method === 'POST') {
          state.deliveries.push(v);
          await sleep(state.delay);
          if (state.failChat) return respond({ message: '模拟消息发送失败' }, 400);
          if (!state.messages.some(m => m.id === v.id))
            state.messages.push({ ...v, created_at: new Date().toISOString() });
          return respond([state.messages.find(m => m.id === v.id)]);
        }
        if (method === 'PATCH') {
          state.reads++;
          for (const m of state.messages) m.is_read = true;
          return respond([]);
        }
        return respond([...state.messages].reverse());
      }
      if ((name === 'campus_posts' || name === 'campus_comments') && method === 'DELETE') {
        state.deleted.push(name);
        await sleep(state.delay);
        if (state.failDelete) return respond({ message: '删除未成功' }, 400);
        if (name === 'campus_posts') state.posts = state.posts.filter(p => p.id !== ownId);
        else state.posts[2].campus_comments = [];
        return respond([]);
      }
      if (name === 'campus_comments' && method === 'POST') {
        (state.commentWrites ||= []).push(v);
        await sleep(state.delay);
        if (state.failComment) return respond({ message: '模拟评论失败' }, 400);
        return respond([{ ...v, created_at: new Date().toISOString() }]);
      }
      if (name === 'campus_set_block') {
        (state.blocks ||= []).push(v);
        state.blockedIds = (state.blockedIds || []).filter((id) => id !== v.p_user);
        if (v.p_enabled) state.blockedIds.push(v.p_user);
        return respond([]);
      }
      if (name === 'campus_blocks') return respond((state.blockedIds || []).map((blocked_id) => ({ blocked_id })));
      if (name === 'campus_posts') {
        if (method === 'POST') {
          state.writes.push(v);
          await sleep(state.delay);
          if (state.failPost) return respond({ message: state.failPost === true ? '发布失败' : state.failPost }, 400);
          state.posts.unshift({ ...v, created_at: new Date().toISOString(), campus_comments: [] });
          return respond([v]);
        }
        return respond(state.posts);
      }
      if (name === 'campus_comments' && method === 'POST') {
        (state.commentWrites = state.commentWrites || []).push(v);
        return respond([{ ...v, created_at: new Date().toISOString() }]);
      }
      return respond([]);
    }
    if (
      !/^\/(icons\/|profiles\/|glass\/|styles\/|js\/|app\.html$|admin\.html$|index\.html$|.*\.webmanifest$)/.test(
        pathname,
      )
    )
      return respond({}, 404);
    const file = path.resolve(root, '.' + pathname);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return respond({}, 404);
    return route.fulfill({ path: file, contentType: types[path.extname(file)] || 'application/octet-stream' });
  });
  const entry = admin
    ? 'admin.html'
    : native && !fs.existsSync(path.join(root, 'app.html'))
      ? 'index.html'
      : 'app.html';
  // 软键盘：浏览器测不到真键盘，换成能手动设定的可见区域和窗口高度，用 fakeKeyboard({...}) 模拟各家手机的行为
  if (keyboard)
    await page.addInitScript(() => {
      const st = { innerHeight: window.innerHeight, vvHeight: null, offsetTop: 0, scrollY: 0 };
      const vv = new EventTarget();
      Object.defineProperties(vv, {
        width: { get: () => window.innerWidth },
        height: { get: () => st.vvHeight ?? st.innerHeight },
        offsetTop: { get: () => st.offsetTop },
        offsetLeft: { get: () => 0 },
        pageTop: { get: () => st.offsetTop + st.scrollY },
        pageLeft: { get: () => 0 },
        scale: { get: () => 1 },
      });
      Object.defineProperty(window, 'visualViewport', { get: () => vv, configurable: true });
      Object.defineProperty(window, 'innerHeight', { get: () => st.innerHeight, configurable: true });
      window.fakeKeyboard = next => {
        Object.assign(st, next);
        vv.dispatchEvent(new Event('resize'));
      };
    });
  await page.goto(origin + '/' + entry, { waitUntil: 'domcontentloaded' });
  const get = s => page.locator(s).first();
  const click = s => get(s).click();
  const fill = (s, value) => get(s).fill(value);
  const visible = s => get(s).waitFor({ state: 'visible' });
  const idle = s => get(s).waitFor({ state: 'hidden' });
  const has = (s, part) =>
    page.waitForFunction(([sel, text]) => document.querySelector(sel)?.textContent.includes(text), [s, part]);
  const capture = async name => {
    if (!process.env.CAMPUS_SCREENSHOTS) return;
    const file = path.join(process.env.CAMPUS_SCREENSHOTS, name + '.png');
    await page.screenshot({ path: file, animations: 'disabled' });
  };
  return { page, state, get, click, fill, visible, idle, has, capture, close: () => ctx.close() };
}

async function Guest() {
  const { page, state, click, visible, idle, has, close } = await fixture({ guest: true });
  await visible('#authSheet.open');
  await has('#authSheet', '注册');
  await click('#authSheet [data-close-sheet]');
  await idle('#authSheet.open');
  await click('#feedList [data-action=like]');
  await visible('#authSheet.open');
  assert.equal(state.actions.length, 0);
  assert.equal(await page.locator('.paper-plane-flight').count(), 0);
  pass('游客浏览、互动前登录拦截');
  await close();
}
async function Feed() {
  const { page, state, get, click, visible, idle, has, capture, close } = await fixture({
    failFeed: true,
    feedDelay: 860,
    failReaction: true,
    delay: 540,
  });
  await visible('#feedList .skeleton-card');
  assert.equal(await get('#feedList').getAttribute('aria-busy'), 'true');
  await visible('[data-retry-feed]');
  await capture('feed-retry');
  state.failFeed = false;
  state.feedDelay = 170;
  await click('[data-retry-feed]');
  await visible('#feedList .post-card');
  assert.equal(await get('#feedList').getAttribute('aria-busy'), 'false');
  pass('首屏骨架、失败、重试恢复');
  const like = '#feedList [data-action="like"][data-id="' + postId + '"]';
  const hug = '#feedList [data-action="hug"]';
  const checkCount = async (sel, expected) =>
    page.waitForFunction(
      ([s, v]) => document.querySelector(s + ' [data-roll]')?.textContent.trim() === v,
      [sel, String(expected)],
    );
  await click(like);
  await visible(like + '[aria-busy=true]');
  assert.equal(await get(like).getAttribute('aria-pressed'), 'true');
  await get(like).evaluate(el => el.click());
  assert.equal(await page.evaluate(() => appState.posts[0].liked), false);
  await idle(like + '[aria-busy=true]');
  await checkCount(like, 7);
  assert.equal(state.actions.length, 1);
  assert.equal(await get(like).getAttribute('aria-pressed'), 'false');
  pass('点赞立即反馈、连点只发一次、失败还原且未污染缓存');
  state.failReaction = false;
  await click(like);
  // 服务器还没回话，爱心已经在弹跳
  await visible(like + '[aria-busy=true].like-pop');
  assert.ok(await page.locator('.heart-spark').count() > 0);
  await idle(like + '[aria-busy=true]');
  await checkCount(like, 8);
  assert.equal(await get(like).getAttribute('aria-pressed'), 'true');
  assert.equal(state.feeds, 2);
  assert.equal(await page.evaluate(() => appState.posts[0].likes), 8);
  pass('点赞点下就弹跳，不等服务器；数字与服务器一致，无整页同步');
  const sentBefore = state.actions.length;
  await click(like);
  await get(like).evaluate(el => el.click());
  assert.equal(await get(like).getAttribute('aria-pressed'), 'true');
  await idle(like + '[aria-busy=true]');
  await checkCount(like, 8);
  assert.deepEqual(state.actions.slice(sentBefore).map(v => v.p_enabled), [false, true]);
  assert.equal(await page.evaluate(() => appState.posts[0].liked), true);
  pass('请求在路上时再点一次撤回，回来后按最后一次补发，结果与服务器一致');
  state.failReaction = true;
  await click(hug);
  await has(hug, '已抱抱');
  await idle(hug + '[aria-busy=true]');
  await checkCount(hug, 6);
  await has(hug, '隔空抱抱');
  await has('#toastText', '抱抱没有成功');
  state.failReaction = false;
  await click(hug);
  await idle(hug + '[aria-busy=true]');
  await has(hug, '已抱抱');
  await checkCount(hug, 7);
  pass('抱抱失败还原，重试后仅增加 1');
  await click('[data-action="vote"][data-opt="a"]');
  await has('#toastText', '投票成功');
  assert.equal(state.actions.filter(v => v.p_action === 'vote').length, 1);
  pass('投票保留动作反馈');
  await close();
}
async function OldFeed() {
  const { page, get, visible, close } = await fixture();
  await visible('#feedList .post-card');
  const result = await page.evaluate(async () => {
    const original = CampusCloud.fetchPosts;
    let rejectOlder;
    CampusCloud.fetchPosts = () =>
      new Promise((resolve, reject) => {
        rejectOlder = reject;
      });
    const older = syncFromCloud(true);
    CampusCloud.fetchPosts = original;
    const newer = await syncFromCloud(true);
    rejectOlder(new Error('早期请求比新请求更晚失败'));
    await older;
    return { newer, failed: ui.cloudSyncFailed, loading: ui.cloudSyncingFirst };
  });
  assert.deepEqual(result, { newer: true, failed: false, loading: false });
  assert.equal(await get('#feedList').getAttribute('aria-busy'), 'false');
  pass('旧同步请求迟到失败不能覆盖已加载的新数据');
  await close();
}
async function Delete() {
  const { state, get, click, page, idle, visible, has, capture, close } = await fixture({ delay: 360 });
  const detail = '.post-body[data-id="' + ownId + '"]';
  await click(detail);
  await visible('#detailSheet.open');
  await click('#detailMoreBtn');
  await click('#detailOwnerOrReportBtn');
  await visible('dialog.campus-confirm');
  assert.equal(await get('dialog.campus-confirm button:focus').getAttribute('value'), 'cancel');
  assert.equal(await page.locator('dialog.campus-confirm script').count(), 0);
  await has('#campusConfirmDetail', '含 1 张配图');
  await capture('delete-confirm');
  await page.keyboard.press('Escape');
  await idle('dialog.campus-confirm');
  assert.equal(state.deleted.length, 0);
  pass('删除前展示转义摘要和图片数，默认保留，Escape 无写入');
  await click('#detailMoreBtn');
  await click('#detailOwnerOrReportBtn');
  await visible('dialog.campus-confirm');
  if (nativePlatform) await page.evaluate(() => window.mockSystemBack());
  else await page.evaluate(() => history.back());
  await idle('dialog.campus-confirm');
  await visible('#detailSheet.open');
  assert.equal(state.deleted.length, 0);
  pass('系统返回只取消删除确认，保留原帖详情且不写入');
  const cmtLike = '#detailSheet [data-like-comment]';
  const feedsBefore = state.feeds;
  await click(cmtLike);
  assert.equal(await get(cmtLike).getAttribute('aria-pressed'), 'true');
  await page.waitForFunction(sel => document.querySelector(sel)?.textContent.trim() === '1', cmtLike + ' [data-roll]');
  await page.waitForFunction(() => !commentLikesInFlight.size);
  assert.equal(state.feeds, feedsBefore);
  state.failCommentLike = true;
  await click(cmtLike);
  assert.equal(await get(cmtLike).getAttribute('aria-pressed'), 'false');
  await has('#toastText', '取消评论点赞没有成功');
  assert.equal(await get(cmtLike).getAttribute('aria-pressed'), 'true');
  await page.waitForFunction(sel => document.querySelector(sel)?.textContent.trim() === '1', cmtLike + ' [data-roll]');
  state.failCommentLike = false;
  assert.deepEqual(state.commentLikes.map(v => v.p_enabled), [true, false]);
  pass('评论点赞点下就变，失败退回并说明原因，不再整页同步');
  await click('[data-delete-comment]');
  await click('.campus-confirm [value=cancel]');
  assert.equal(state.deleted.length, 0);
  await click('[data-delete-comment]');
  await click('.campus-confirm [value=accept]');
  await idle('[data-delete-comment]');
  assert.deepEqual(state.deleted, ['campus_comments']);
  pass('评论取消和确认');
  state.failDelete = true;
  await click('#detailMoreBtn');
  await click('#detailOwnerOrReportBtn');
  await click('.campus-confirm [value=accept]');
  await has('#toastText', '删除失败');
  await visible('#detailSheet.open');
  state.failDelete = false;
  await click('#detailMoreBtn');
  await click('#detailOwnerOrReportBtn');
  await click('.campus-confirm [value=accept]');
  await click('#detailMoreBtn');
  await get('#detailOwnerOrReportBtn').evaluate(b => b.click());
  assert.equal(await page.locator('.campus-confirm').count(), 0);
  await idle(detail);
  assert.deepEqual(state.deleted, ['campus_comments', 'campus_posts', 'campus_posts']);
  pass('帖子删除失败后保留，重试成功后才移除，提交中不能重复删除');
  await close();
}
async function Photo() {
  const { page, click, get, visible, idle, capture, close } = await fixture();
  const picture = '#feedList [data-zoom-img]';
  await click(picture);
  await visible('#lightbox.open img');
  await sleep(420);
  const bounds = await get('#lightboxImg').boundingBox();
  assert.ok(bounds.width <= 390 && bounds.height <= 844 && bounds.width > 80);
  await capture('photo');
  await page.mouse.move(160, 360);
  await page.mouse.down();
  await page.mouse.move(162, 395, { steps: 3 });
  await page.mouse.up();
  assert.ok(await get('#lightbox').isVisible());
  await page.mouse.move(165, 350);
  await page.mouse.down();
  await page.mouse.move(165, 490, { steps: 4 });
  await page.mouse.up();
  await idle('#lightbox');
  await page.waitForFunction(() => !document.querySelector('#lightboxImg').hasAttribute('src'));
  await click(picture);
  await visible('#lightbox');
  await page.keyboard.press('Escape');
  await idle('#lightbox');
  await click(picture);
  await click('#lightbox button');
  await idle('#lightbox');
  pass('展开预览、短拖回弹、下滑关闭、键盘和关闭按钮，退出释放图片地址');
  await close();
}
async function Message() {
  const { page, state, get, click, fill, visible, idle, has, capture, close } = await fixture({
    failChat: true,
    delay: 640,
  });
  const open = async () => {
    await visible('#feedList .post-card');
    await click('[data-tab="messages"]');
    await click('[data-open-chat]');
    await visible('#chatSheet.open');
  };
  await open();
  await fill('#chatInput', '晚点在门口见');
  await click('#chatForm .send-circle-btn');
  await has('#chatSheetBody', '发送中');
  assert.equal(await page.locator('.paper-plane-flight').count(), 0);
  await visible('[data-retry-message]');
  await capture('message-retry');
  const check = await page.evaluate(() => JSON.stringify(localStorage));
  assert.ok(check.includes('晚点在门口见'));
  assert.ok(!check.includes('自习安排'));
  assert.equal(await page.locator('.bubble-row.me').count(), 1);
  await page.reload();
  await open();
  await visible('[data-retry-message]');
  state.failChat = false;
  await click('[data-retry-message]');
  await has('#chatSheetBody', '发送中');
  assert.equal(await page.locator('.paper-plane-flight').count(), 0);
  await visible('.paper-plane-flight');
  await idle('[data-retry-message]');
  assert.equal(state.deliveries.length, 2);
  assert.equal(state.deliveries[0].id, state.deliveries[1].id);
  assert.equal(await page.locator('.bubble-row.me').count(), 1);
  assert.equal(
    await page.evaluate(
      () => Object.keys(localStorage).filter(k => k.startsWith('campus_wall_message_outbox')).length,
    ),
    0,
  );
  pass('私信只缓存本人失败内容，刷新可重试，服务器确认后才飞，重试复用消息编号');
  await idle('.paper-plane-flight');
  await get('#chatSheetBody').evaluate(el => (el.scrollTop = 20));
  await sleep(60);
  const top = await get('#chatSheetBody').evaluate(el => el.scrollTop);
  state.messages.push({
    id: 'm-in',
    sender_id: peer,
    receiver_id: me,
    content: '走到门口了',
    is_read: false,
    msg_type: 'text',
    created_at: new Date().toISOString(),
  });
  await page.evaluate(() => syncSocialData());
  await has('#chatNewMessages', '1 条新消息');
  assert.ok(Math.abs((await get('#chatSheetBody').evaluate(el => el.scrollTop)) - top) < 8);
  await page.evaluate(() => syncSocialData());
  await has('#chatNewMessages', '1 条新消息');
  await capture('message-unread');
  await click('#chatNewMessages');
  await idle('#chatNewMessages');
  await page.waitForFunction(() => chatAtEnd());
  assert.equal(await page.evaluate(() => appState.chats[0].unread), 0);
  pass('阅读历史时新消息不抢滚动位置，重复同步不叠加，点提示返回底部');
  await close();
}
async function Race() {
  const { page, get, state, click, fill, has, visible, idle, close } = await fixture({
    delay: 720,
    failReaction: true,
  });
  await visible('#feedList .post-card');
  const like = '#feedList [data-action="like"][data-id="' + postId + '"]';
  await click(like);
  await visible(like + '[aria-busy=true]');
  state.posts[0].likes_count = 12;
  await page.evaluate(() => syncFromCloud(true));
  await visible(like + '[aria-busy=true]');
  await idle(like + '[aria-busy=true]');
  await page.waitForFunction(sel => document.querySelector(sel + ' [data-roll]').textContent === '12', like);
  assert.equal(await page.evaluate(() => appState.posts[0].likes), 12);
  pass('提交期间有更新，失败只回退本人动作，保留其他同学的新计数');
  await click('[data-tab="messages"]');
  await click('[data-open-chat]');
  state.failChat = true;
  await page.evaluate(() => sendQuickSocialAction(appState.chats[0].peerId, 'poke'));
  await has('#chatSheetBody', '发送中');
  assert.ok(!(await get('#toastText').textContent()).includes('已戳'));
  await visible('[data-retry-message]');
  assert.equal(state.deliveries.length, 1);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('outbox')).length), 0);
  state.failChat = false;
  await click('[data-retry-message]');
  await has('#toastText', '已戳');
  assert.equal(state.deliveries[0].id, state.deliveries[1].id);
  pass('快捷消息等待写入再提示，重试沿用编号，不缓存自动生成的内容');
  await fill('#chatInput', '周末再见');
  await click('#chatForm .send-circle-btn');
  await fill('#chatInput', '周末再见');
  await click('#chatForm .send-circle-btn');
  await has('#toastText', '正在发送');
  await page.evaluate(() => syncSocialData());
  await has('#chatSheetBody', '发送中');
  await visible('.paper-plane-flight');
  assert.equal(state.deliveries.length, 3);
  assert.equal(await get('#chatInput').inputValue(), '周末再见');
  await page.evaluate(() => syncSocialData());
  assert.equal((await get('#chatSheetBody').innerText()).split('周末再见').length, 2);
  pass('同一条私信在途时重复发送被拦住，轮询不会丢失或重复显示');
  await close();
}
async function Token() {
  const { page, state, click, visible, idle, close } = await fixture({ delay: 120 });
  await visible('#feedList .post-card');
  const like = '#feedList [data-action="like"][data-id="' + postId + '"]';
  const saveSession = patch => page.evaluate(p => {
    const s = CampusCloud.getSession();
    localStorage.setItem('campus_wall_auth_session_v2', JSON.stringify({ ...s, ...p, obtained_at: Date.now() - p.age }));
  }, patch);
  // 登录信息已经过期：先换新再点赞，不再先吃一次 401
  await saveSession({ refresh_token: 'old-refresh', expires_in: 3600, age: 3600 * 1000 });
  await click(like);
  await idle(like + '[aria-busy=true]');
  assert.equal(state.refreshes, 1);
  assert.equal(state.lastAuth, 'Bearer fresh-token');
  // 还剩 2 分钟：这次照常发，后台顺手换新
  await saveSession({ access_token: 'still-valid', age: 3480 * 1000 });
  await click(like);
  await idle(like + '[aria-busy=true]');
  assert.equal(state.lastAuth, 'Bearer still-valid');
  await page.waitForFunction(() => CampusCloud.getSession().access_token === 'fresh-token');
  assert.equal(state.refreshes, 2);
  pass('登录信息过期前提前换新，过期后的第一次点赞不再先吃 401');
  await close();
}
async function DraftPrivacy() {
  const { page, state, get, click, fill, visible, idle, has, close } = await fixture();
  const switchAccount = id =>
    page.evaluate(uid => {
      const session = CampusCloud.getSession();
      session.user.id = uid;
      localStorage.setItem('campus_wall_auth_session_v2', JSON.stringify(session));
    }, id);
  await visible('#feedList .post-card');
  await page.evaluate(() =>
    localStorage.setItem(
      'campus_wall_compose_draft_v1',
      JSON.stringify({
        text: '旧设备上的未署名草稿',
      }),
    ),
  );
  await click('#openComposeFab');
  assert.equal(await get('#composeText').inputValue(), '');
  await fill('#composeText', '只想给朋友看这句话');
  if ((await get('#composeAnonSwitch').getAttribute('aria-checked')) === 'false')
    await click('#composeAnonSwitch');
  await click('[data-compose-vis=friends]');
  assert.ok(await get('#composeAnonSwitch').isDisabled());
  assert.equal(await get('#composeAnonSwitch').getAttribute('aria-checked'), 'false');
  await page.evaluate(() => closeAllSheets());
  await idle('#composeSheet.open');
  await click('#openComposeFab');
  assert.equal(await get('#composeText').inputValue(), '只想给朋友看这句话');
  await visible('[data-compose-vis=friends].active');
  await click('[data-compose-vis=public]');
  assert.equal(await get('#composeAnonSwitch').getAttribute('aria-checked'), 'true');
  pass('重开草稿保留可见范围，好友圈禁用匿名，切回广场恢复匿名选择');
  await switchAccount(peer);
  await click('#submitPostBtn');
  await has('#toastText', '账号已切换');
  assert.equal(state.writes.length, 0);
  await click('#openComposeFab');
  assert.equal(await get('#composeText').inputValue(), '');
  await fill('#composeText', '另一位同学的草稿');
  await page.evaluate(() => clearComposeDraft());
  await switchAccount(me);
  const draft = await page.evaluate(() => loadComposeDraft());
  assert.equal(draft.text, '只想给朋友看这句话');
  assert.equal(draft.visibility, 'public');
  assert.equal(draft.isAnonymous, true);
  assert.ok(await page.evaluate(() => localStorage.getItem('campus_wall_compose_draft_v1')));
  pass('两个账号草稿分开，旧草稿保留且不自动归给新账号，切号后不能误发');
  await close();
}
async function Compose() {
  const { page, state, get, click, fill, visible, idle, has, capture, close } = await fixture({
    delay: 500,
    failUpload: true,
    failPost: true,
  });
  await visible('#feedList .post-card');
  await click('#openComposeFab');
  await click('[data-compose-type=poll]');
  await fill('#composeText', '字'.repeat(718) + '😀');
  await has('#composeCount', '还可输入 80 字');
  await fill('#composeText', '字'.repeat(801));
  await has('#composeCount', '已超出 1 字');
  await click('#submitPostBtn');
  await has('#toastText', '800');
  assert.equal(state.writes.length, 0);
  await fill('#composeText', '你想在哪间自习室见面？');
  await fill('#f_opt1', '图书馆');
  await fill('#f_opt2', '教学楼');
  await get('#composeFileInput').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
  await visible('#composePhotoGrid .photo-tile img');
  assert.equal(await get('#f_opt1').inputValue(), '图书馆');
  assert.equal(await get('#f_opt2').inputValue(), '教学楼');
  await click('[data-compose-vis=friends]');
  assert.equal(await get('#f_opt2').inputValue(), '教学楼');
  assert.equal(await get('#composeText').inputValue(), '你想在哪间自习室见面？');
  pass('800 字边界、表单校验、选图和切换可见范围时保留投票选项');
  await click('#submitPostBtn');
  await visible('#composeProgress');
  assert.ok(await get('#submitPostBtn').isDisabled());
  await has('#composeProgressLabel', '等待确认');
  await capture('compose');
  await has('#submitPostBtn', '重试');
  assert.equal(state.writes.length, 0);
  assert.equal(state.uploads.length, 1);
  assert.match(state.uploads[0], /campus-private-media/);
  state.failUpload = false;
  await click('#submitPostBtn');
  await has('#composeProgressLabel', '图片已上传');
  assert.equal(state.uploads.length, 2);
  assert.equal(state.uploads[0], state.uploads[1]);
  assert.equal(state.writes.length, 1);
  state.failPost = false;
  await click('#submitPostBtn');
  await idle('#composeSheet.open');
  assert.equal(state.uploads.length, 2);
  assert.equal(state.writes.length, 2);
  assert.equal(state.writes[0].id, state.writes[1].id);
  assert.match(state.writes[1].media_urls[0], /^private:/);
  assert.equal(state.writes[1].meta.visibility, 'friends');
  assert.equal(state.writes[1].is_anonymous, false);
  assert.equal(await page.evaluate(() => loadComposeDraft()), null);
  assert.equal(state.writes[1].meta.options[0].label, '图书馆');
  pass('真实进度事件、上传失败复用私有路径、发帖失败复用图片和提交编号');
  await close();
}
async function AI() {
  const { page, click, fill, visible, idle, has, get, capture, close } = await fixture();
  await visible('#feedList .post-card');
  await click('#openAiFishTopBtn');
  await visible('#aiChatSheet.open');
  const send = async (text, n) => {
    await fill('#aiChatInput', text);
    await click('#aiSendBtn');
    await page.waitForFunction(n => mockAI.requests.length === n, n);
  };
  await send('请列出两种方案', 1);
  await has('#aiResponseStatus', '正在连接');
  assert.equal(await page.locator('.paper-plane-flight').count(), 0);
  await fill('#aiChatInput', '新问题不要丢');
  await get('#aiChatInput').press('Enter');
  assert.equal(await get('#aiChatInput').inputValue(), '新问题不要丢');
  await click('#aiStopBtn');
  await has('#aiChatBody', '已停止生成');
  assert.equal(await page.evaluate(() => mockAI.abortCount), 1);
  assert.equal(await page.locator('.paper-plane-flight').count(), 0);
  pass('AI 首字前停止不飞，等待时回车不吞下一条草稿');
  await click('[data-ai-regen]');
  await page.waitForFunction(() => mockAI.requests.length === 2);
  await page.evaluate(() => {
    mockAI.headers();
    window.holdLate = true;
  });
  await has('#aiResponseStatus', '思考中');
  assert.equal(await page.locator('.paper-plane-flight').count(), 0);
  await page.evaluate(() => mockAI.write('建议先整理笔记'));
  await has('#aiResponseStatus', '正在生成');
  await visible('.paper-plane-flight');
  await capture('ai-stream');
  await click('#aiStopBtn');
  await has('#aiChatBody', '已停止生成');
  await has('#aiChatBody', '建议先整理笔记');
  await page.evaluate(() => {
    window.lateReply = mockAI.write;
    window.holdLate = false;
  });
  await send('帮我安排一个自习时间', 3);
  await page.evaluate(() => {
    window.lateReply('旧的迟到回复', true);
    mockAI.headers();
  });
  await has('#aiResponseStatus', '思考中');
  await page.evaluate(() => mockAI.write('六点到图书馆', true));
  await idle('#aiStopBtn');
  await has('#aiChatBody', '六点到图书馆');
  assert.ok(!(await get('#aiChatBody').innerText()).includes('旧的迟到回复'));
  assert.equal(await page.evaluate(() => mockAI.abortCount), 2);
  assert.ok(await page.evaluate(() => mockAI.requests[2].messages.every(m => m.content && !('outcome' in m))));
  pass('思考、首字起飞、保留部分回复，旧流晚到不覆盖下一条，状态不进入提示词');
  await page.evaluate(() => {
    window.rejectCopy = true;
  });
  await click('[data-ai-copy]');
  await has('#toastText', '没能自动复制');
  assert.equal(await page.evaluate(() => window.fakeClipboard), undefined);
  await page.evaluate(() => {
    window.rejectCopy = false;
  });
  await click('[data-ai-copy]');
  await page.waitForFunction(() => document.querySelector('[data-ai-copy]')?.classList.contains('done'));
  assert.equal(await page.evaluate(() => window.fakeClipboard), '建议先整理笔记');
  pass('复制失败不误报成功，剪贴板仅在模拟环境中写入');
  await send('再聊一条', 4);
  await page.evaluate(() => mockAI.headers(400));
  await has('#aiChatBody', '没有收到回复');
  await has('#toastText', '模拟失败');
  await visible('[data-ai-regen]');
  pass('请求失败有重试入口，失败回复不显示生成中');
  await click('[data-ai-regen]');
  await page.waitForFunction(() => mockAI.requests.length === 5);
  await page.evaluate(() => mockAI.headers());
  await has('#aiResponseStatus', '思考中');
  await click('#aiChatSheet [data-close-sheet]');
  await idle('#aiChatSheet.open');
  assert.equal(await page.evaluate(() => mockAI.abortCount), 3);
  await click('#openAiFishTopBtn');
  await has('#aiChatBody', '六点到图书馆');
  await has('#aiChatBody', '已停止生成');
  assert.equal(await page.locator('.ai-typing-wave').count(), 0);
  pass('离开会话会停止，再打开不保留空白加载气泡');
  await close();
}
async function Share() {
  const { page, state, click, visible, idle, has, get, close } = await fixture();
  await visible('#feedList .post-card');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).webkitTapHighlightColor), 'rgba(0, 0, 0, 0)');
  assert.equal(await get('.x-feed-tab').evaluate(el => getComputedStyle(el).userSelect), 'none');
  pass('点标签、卡片时不再整片发蓝，标签文字不会被选中');
  await click('#feedList [data-action="share"][data-id="' + postId + '"]');
  await visible('#forwardSheet.open');
  await click('#copyForwardLinkBtn');
  await page.waitForFunction(() => document.querySelector('#copyForwardLinkBtn')?.classList.contains('done'));
  // 测试页跑在 127.0.0.1，和安装包里的 localhost 一样不能发给别人，要换成公开网址
  assert.equal(await page.evaluate(() => window.fakeClipboard), 'https://campus-wall-mobile.edgeone.dev/app.html#' + postId);
  assert.ok(await page.locator('#forwardSheet.open').count());
  pass('复制帖子链接用公开网址，按钮翻成已复制，面板不关');
  await click('#makeShareCardBtn');
  await visible('#shareCardSheet.open');
  await visible('#shareCardSheet .share-card-img');
  assert.equal(await get('#shareCardSheet .share-card-stage').getAttribute('aria-busy'), null);
  assert.equal(await get('#shareCardSheet .share-card-img').evaluate(img => img.naturalWidth), 1080);
  assert.ok((await get('#shareCardSheet .share-card-img').getAttribute('alt')).includes('自习室什么时候开门'));
  if (nativePlatform) {
    // 安装包里系统分享面板自带保存，不再单放「保存图片」
    assert.equal(await page.locator('#shareCardSaveBtn').count(), 0);
    await click('#shareCardSendBtn');
    await page.waitForFunction(() => (window.nativeShares || []).length === 1);
    const shared = await page.evaluate(() => ({ files: window.nativeFiles, share: window.nativeShares[0] }));
    assert.equal(shared.files[0].directory, 'CACHE');
    assert.ok(shared.files[0].size > 1000);
    assert.equal(shared.share.files[0], 'file:///cache/' + shared.files[0].path);
    pass('安装包生成分享图：先显示正在生成，再出 1080 宽的图，点发给好友弹系统分享');
  } else {
    await visible('#shareCardSaveBtn');
    pass('生成分享图：先显示正在生成，再出 1080 宽的图和保存按钮');
  }
  const withPhoto = await page.evaluate(async id => {
    const p = appState.posts.find(x => x.id === id);
    const a = await drawShareCard(p, 'https://example.test/a');
    const b = await drawShareCard(p, 'https://example.test/a', { withImage: false });
    return a.height - b.height;
  }, ownId);
  assert.ok(withPhoto > 300);
  await page.evaluate(id => {
    const p = appState.posts.find(x => x.id === id);
    p.meta = { ...(p.meta || {}), visibility: 'friends' };
    openShareCard(id);
  }, postId);
  await has('#toastText', '只有作者本人能生成分享图');
  pass('分享图画进配图；好友可见的帖子别人不能生成');
  assert.equal(state.writes.length, 0);
  await close();
}
// 本周热榜（js/app/feed.js 末尾、supabase/hot_posts_migration.sql）
const hotOldId = 'dddddddd-dddd-4ddd-addd-0000000000a1';
const hotAnonId = 'dddddddd-dddd-4ddd-addd-0000000000a2';
const hotLostId = 'dddddddd-dddd-4ddd-addd-0000000000a3';
function hotRows() {
  // 五天前的帖子：不在首页最新的那批里，只有热榜里有
  const old = post(hotOldId, 'confess', '五天前的表白，操场见', { target: '你' });
  Object.assign(old, { created_at: new Date(Date.now() - 5 * 86400000).toISOString(), likes_count: 30, college: '子华中学 · 初二' });
  // 服务端遮罩后的匿名帖
  const anon = post(hotAnonId, 'secret', '考试周好累', { hugs: 9, hugged: false });
  Object.assign(anon, {
    author_id: null, author_name: '匿名同学', college: '匿名', avatar_text: '匿', avatar_bg: '#AF52DE', is_anonymous: true, likes_count: 3,
  });
  const lost = post(hotLostId, 'lost', '食堂捡到一张校卡', { lostKind: 'found', resolved: false });
  Object.assign(lost, { likes_count: 2, college: '三彩实验 · 初一' });
  return [old, anon, post(secretId, 'secret', '树洞测试', { hugs: 6, hugged: false }), lost];
}
async function Hot() {
  const { page, state, get, click, visible, has, capture, close } = await fixture({ hot: hotRows(), hotDelay: 320 });
  const ids = () => page.locator('#feedList .post-card').evaluateAll(els => els.map(e => e.dataset.postId));
  await visible('#feedList .post-card');
  await click('#categoryTabs [data-cat=hot]');
  await visible('#feedList .skeleton-card');
  assert.equal(await get('#feedList').getAttribute('aria-busy'), 'true');
  await has('#feedCount', '正在加载本周热榜');
  await visible('#feedList .hot-rank');
  assert.deepEqual(await ids(), [hotOldId, hotAnonId, secretId, hotLostId]);
  assert.deepEqual(await page.locator('#feedList .hot-rank').allTextContents(), ['1', '2', '3', '4']);
  assert.equal(await get('#feedList .hot-rank').getAttribute('aria-label'), '热榜第 1 名');
  assert.equal(await page.locator('#feedList .hot-rank.top').count(), 3);
  await has('#feedCount', '本周前 4 条');
  await has('#feedList .hot-rule', '按点赞、评论人数和抱抱排');
  assert.equal(await get('#sortPills').isHidden(), true);
  assert.equal(await get('#hotPills').isVisible(), true);
  assert.deepEqual(state.hotCalls[0], { p_category: null, p_school: null, p_days: 7 });
  const anonCard = page.locator('#feedList [data-post-id="' + hotAnonId + '"]');
  assert.match(await anonCard.locator('.x-author-name').textContent(), /匿名同学/);
  assert.equal(await anonCard.locator('[data-open-user]').count(), 0);
  await capture('hot-board');
  pass('本周热榜：先出骨架，再按服务端顺序标名次；匿名帖没有作者入口');

  await page.locator('#feedList [data-post-id="' + hotOldId + '"] [data-action=like]').click();
  for (let i = 0; i < 60 && !state.actions.length; i++) await sleep(50);
  assert.equal(state.actions[0].p_post, hotOldId);
  await page.waitForFunction(id => document.querySelector('#feedList [data-post-id="' + id + '"] [data-action=like]')?.textContent.includes('31'), hotOldId);
  await click('#categoryTabs [data-cat=all]');
  await visible('#sortPills');
  assert.equal(await page.locator('#feedList .hot-rank').count(), 0);
  assert.equal(await page.locator('#feedList [data-post-id="' + hotOldId + '"]').count(), 0);
  const cached = await page.evaluate(() => {
    save();
    return (JSON.parse(localStorage.getItem('campus_wall_lg_v2') || '{}').posts || []).map(p => p.id);
  });
  assert.ok(cached.length > 0 && !cached.includes(hotOldId));
  pass('首页没有的旧帖在热榜里能点赞；回到「全部」不混进时间线，也不写进本地缓存');

  await click('#categoryTabs [data-cat=hot]');
  await visible('#feedList .hot-rank');
  await click('#hotPills [data-hot-collection=secret]');
  await has('#feedCount', '本周前 2 条');
  assert.deepEqual(await ids(), [hotAnonId, secretId]);
  assert.equal(state.hotCalls.at(-1).p_category, 'secret');
  assert.equal(await get('#hotPills [data-hot-collection=secret]').getAttribute('aria-pressed'), 'true');
  assert.equal(await get('#hotPills [data-hot-collection=all]').getAttribute('aria-pressed'), 'false');
  await click('#schoolFilterRow [data-school-filter=zihua]');
  await has('#feedList .hot-empty', '这 7 天还没有上榜的树洞帖子');
  assert.deepEqual(state.hotCalls.at(-1), { p_category: 'secret', p_school: 'zihua', p_days: 7 });
  pass('切换合集和学校时按新条件重新请求，合集按钮标出当前选中');

  await click('#feedList [data-hot-latest]');
  await visible('#sortPills');
  assert.match(await get('#categoryTabs [data-cat=all]').getAttribute('class'), /active/);
  pass('热榜为空时说明怎样才会上榜，「看最新动态」回到全部');

  await click('#schoolFilterRow [data-school-filter=all]');
  await click('#categoryTabs [data-cat=hot]');
  state.failHot = true;
  await click('#hotPills [data-hot-collection=lost]');
  await has('#feedList .feed-retry', '本周热榜没加载出来');
  await has('#feedList .feed-retry', '模拟热榜失败');
  state.failHot = false;
  await click('#feedList [data-hot-retry]');
  await visible('#feedList [data-post-id="' + hotLostId + '"] .hot-rank');
  // 已经有榜单时刷新失败：保留旧榜，顶上写明没刷新成功
  state.failHot = true;
  await page.evaluate(() => {
    ui.lastCloudSyncAt = Date.now() + 1000;
    renderFeed();
  });
  await has('#feedList .hot-note', '刚才没刷新成功');
  assert.equal(await page.locator('#feedList [data-post-id="' + hotLostId + '"]').count(), 1);
  pass('加载失败时写清原因并能重试；已有榜单时刷新失败保留旧榜并提示');
  await close();

  // 数据库还没执行热榜迁移：接口 404，本次打开改用已加载的动态在本机排，不再反复请求
  const local = await fixture({ hotMissing: true, reduced: true });
  await local.visible('#feedList .post-card');
  await local.click('#categoryTabs [data-cat=hot]');
  await local.visible('#feedList .hot-rank');
  const localIds = await local.page.locator('#feedList .post-card').evaluateAll(els => els.map(e => e.dataset.postId));
  assert.equal(localIds[0], secretId); // 7 赞 + 6 抱抱
  assert.equal(localIds.length, 3);
  assert.equal(await local.get('#feedList .hot-rank').evaluate(el => getComputedStyle(el).animationName), 'none');
  await local.click('#hotPills [data-hot-collection=confess]');
  await local.has('#feedList .hot-empty', '表白墙帖子');
  assert.equal(local.state.hotCalls.length, 1);
  pass('热榜接口还没上线时用已加载的动态在本机排；减弱动态效果时名次徽标不播动画');
  await local.close();
}
// 软键盘（js/app/events.js keyboardFrame）：评论输入栏要正好落在键盘上方，三种系统行为分别模拟
async function Keyboard() {
  const { page, visible, close } = await fixture({ keyboard: true });
  await visible('#feedList .post-card');
  await page.evaluate(id => openDetailSheet(id), postId);
  await visible('#detailSheet.open');
  await sleep(500);
  await page.focus('#commentInput');
  const K = 336; // 键盘高度
  const H = 844;
  const frame = () =>
    page.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      return {
        top: css.getPropertyValue('--vv-top').trim(),
        height: css.getPropertyValue('--vvh').trim(),
        kb: css.getPropertyValue('--kb-inset').trim(),
        composerBottom: Math.round(document.querySelector('#commentForm').getBoundingClientRect().bottom),
        sheetTop: Math.round(document.querySelector('#detailSheet').getBoundingClientRect().top),
      };
    });
  const settle = () => sleep(380);

  // iPhone：页面不缩，可见区域变矮，系统再把整页往上推 120px。输入栏底边要落在被推之后的可见区域底边
  await page.evaluate(([vvHeight, scrollY]) => fakeKeyboard({ vvHeight, offsetTop: 0, scrollY }), [H - K, 120]);
  await settle();
  let f = await frame();
  assert.deepEqual([f.top, f.height, f.kb], ['120px', H - K + 'px', K + 'px']);
  assert.equal(f.composerBottom, 120 + H - K, 'iPhone：输入栏贴着键盘，不多抬整页被推走的那一段');
  assert.equal(f.sheetTop, 120);

  // 安卓：整页直接缩矮，可见区域和页面一样高
  await page.setViewportSize({ width: 390, height: H - K });
  await page.evaluate(h => fakeKeyboard({ innerHeight: h, vvHeight: null, offsetTop: 0, scrollY: 0 }), H - K);
  await settle();
  f = await frame();
  assert.deepEqual([f.top, f.height, f.kb], ['0px', H - K + 'px', '0px']);
  assert.equal(f.composerBottom, H - K, '安卓：输入栏贴着缩矮后的页面底边');

  // 个别安卓 WebView：页面已经缩矮，可见区域又再扣一次键盘高度。不能扣两次
  await page.evaluate(([h, v]) => fakeKeyboard({ innerHeight: h, vvHeight: v }), [H - K, H - 2 * K]);
  await settle();
  f = await frame();
  assert.equal(f.height, H - K + 'px', '不重复扣键盘高度');
  assert.equal(f.composerBottom, H - K);

  // 收起键盘：回到整页
  await page.setViewportSize({ width: 390, height: H });
  await page.evaluate(h => fakeKeyboard({ innerHeight: h, vvHeight: null, offsetTop: 0, scrollY: 0 }), H);
  await page.evaluate(() => document.activeElement.blur());
  await sleep(300);
  f = await frame();
  assert.deepEqual([f.top, f.height, f.kb], ['0px', H + 'px', '0px']);
  assert.equal(await page.evaluate(() => document.body.classList.contains('kb-open')), false);

  // 大肥鱼输入栏：键盘弹起时不再留底部安全区
  const aiPad = await page.evaluate(() => {
    document.body.classList.add('kb-open');
    const form = document.querySelector('#aiChatForm');
    const sheet = form.closest('.ios-sheet');
    const rules = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } });
    const rule = rules.find(r => r.selectorText === 'body.kb-open .ios-sheet.l2-page .ai-floating-composer');
    document.body.classList.remove('kb-open');
    return { inL2: sheet.classList.contains('l2-page'), padding: rule && rule.style.getPropertyValue('padding-bottom'), important: rule && rule.style.getPropertyPriority('padding-bottom') };
  });
  assert.deepEqual(aiPad, { inL2: true, padding: '10px', important: 'important' });
  pass('软键盘：iPhone 整页被推上去、安卓整页缩矮、个别 WebView 重复扣高度三种情况，输入栏都正好贴着键盘');
  await close();
}
async function Forms() {
  const { page, state, click, fill, visible, has, get, close } = await fixture({ guest: true });
  await visible('#authSheet.open');
  await click('#authSubmitBtn');
  await has('#authAccountInputHint', '先填上手机号');
  await fill('#authAccountInput', '1380013');
  await click('#authSubmitBtn');
  await has('#authAccountInputHint', '手机号要 11 位，现在是 7 位');
  assert.equal(await get('#authAccountInput').getAttribute('aria-invalid'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'authAccountInput');
  await fill('#authAccountInput', '13800138000');
  await page.waitForFunction(() => document.querySelector('#authAccountInput').closest('.field-wrap').classList.contains('ok'));
  assert.equal(await get('#authAccountInputHint').isHidden(), true);
  await fill('#authPassInput', 'abc');
  await click('#authSubmitBtn');
  await has('#authPassInputHint', '密码至少 6 位，现在只有 3 位');
  await get('#authPassInput').press('d');
  assert.equal(await get('#authPassInputHint').isHidden(), true);
  assert.equal(await get('#authPassInput').getAttribute('aria-invalid'), null);
  await click('#authSheet .pw-eye');
  assert.equal(await get('#authPassInput').getAttribute('type'), 'text');
  assert.equal(await get('#authSheet .pw-eye').getAttribute('aria-pressed'), 'true');
  assert.equal(await get('#authSheet .pw-eye').getAttribute('aria-label'), '隐藏密码');
  assert.equal(state.writes.length, 0);
  pass('注册框：错在哪写在输入框下面、填对出对勾、密码可以显示');
  await close();
}
async function AIScenes() {
  const { page, click, fill, visible, has, get, close } = await fixture();
  await visible('#feedList .post-card');
  await click('#openAiFishTopBtn');
  await visible('#aiChatSheet.open');
  await click('[data-ai-scene="essay"]');
  assert.equal(await get('[data-ai-scene="essay"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await get('#aiChatInput').getAttribute('placeholder'), '把作文粘贴进来，我帮你润色');
  await fill('#aiChatInput', '秋天的校园很美');
  await click('#aiSendBtn');
  await page.waitForFunction(() => mockAI.requests.length === 1);
  const sent = await page.evaluate(() => mockAI.requests[0].messages.at(-1).content);
  assert.ok(sent.startsWith('请帮我润色下面这篇作文'));
  assert.ok(sent.endsWith('秋天的校园很美'));
  await has('#aiChatBody .ai-msg-row.user', '作文润色');
  assert.ok(!(await get('#aiChatBody .ai-msg-row.user').innerText()).includes('请帮我润色'));
  assert.equal(await page.locator('[data-ai-scene][aria-pressed="true"]').count(), 0);
  assert.equal(await get('#aiChatInput').getAttribute('placeholder'), '跟蓝色大肥鱼聊聊心事、文案或课业...');
  await click('#aiStopBtn');
  await click('[data-ai-regen]');
  await page.waitForFunction(() => mockAI.requests.length === 2);
  assert.equal(await page.evaluate(() => mockAI.requests[1].messages.at(-1).content), sent);
  pass('大肥鱼场景：发出去带上要求，气泡只显示场景和原文，发完退出场景，重新生成不丢要求');
  await close();
}
// 动效包（js/app/motion-pack.js）：只核对状态和最终位置，动画本身看截图（CAMPUS_SCREENSHOTS=目录）
async function MotionPack() {
  const { page, click, visible, has, get, fill, close, capture } = await fixture({});
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  const cdp = await page.context().newCDPSession(page);
  const ptrHas = (cls) => page.evaluate((c) => document.querySelector('#ptrIndicator').classList.contains(c), cls);

  // 下拉刷新：拉过刷新线换文字，松手起飞、绕圈，同步完落回并写「已是最新」，成功不再弹提示条
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 200 }] });
  for (let d = 20; d <= 240; d += 20) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 200 + d }] });
    await sleep(16);
  }
  assert.equal(await ptrHas('is-ready'), true);
  await has('#ptrLabel', '松手立即刷新');
  assert.ok(Number(await page.evaluate(() => getComputedStyle(document.querySelector('#ptrIndicator')).getPropertyValue('--ptr-p'))) >= 1);
  await capture('ptr-1-ready');
  const toastsBefore = await page.evaluate(() => document.querySelector('#toastText')?.textContent || '');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(await ptrHas('is-launch'), true);
  await page.waitForFunction(() => document.querySelector('#ptrIndicator').classList.contains('is-refreshing'));
  await page.evaluate(() => hideForegroundBanner());
  await capture('ptr-2-refreshing');
  await has('#ptrLabel', '已是最新');
  assert.equal(await ptrHas('is-done'), true);
  await page.evaluate(() => hideForegroundBanner());
  await capture('ptr-3-done');
  await page.waitForFunction(() => !document.querySelector('#ptrIndicator').classList.contains('active'));
  assert.equal(await get('#scrollViewport').evaluate((el) => el.style.transform), '');
  const toastNow = await page.evaluate(() => document.querySelector('#toastText')?.textContent || '');
  assert.ok(!/已是最新/.test(toastNow) || toastNow === toastsBefore);
  pass('下拉刷新：纸飞机拉弓、起飞、绕圈、落回，结果写在指示器上，成功不再弹提示');

  // 推荐 / 好友：只有一条下划线，切换后停在新标签正下方
  const inkCenter = () => page.evaluate(() => {
    const ink = document.querySelector('.x-feed-ink').getBoundingClientRect();
    const tab = document.querySelector('.x-feed-tab.active').getBoundingClientRect();
    return { ink: ink.left + ink.width / 2, tab: tab.left + tab.width / 2, width: ink.width };
  });
  let c = await inkCenter();
  assert.ok(Math.abs(c.ink - c.tab) < 2 && Math.abs(c.width - 52) < 1);
  await click('[data-feed-scope=friends]');
  await sleep(160);
  const mid = await inkCenter();
  assert.ok(mid.width > 60, '切换途中下划线被拉长');
  await sleep(700);
  c = await inkCenter();
  assert.ok(Math.abs(c.ink - c.tab) < 2 && Math.abs(c.width - 52) < 1);
  await click('[data-feed-scope=all]');
  await sleep(800);
  c = await inkCenter();
  assert.ok(Math.abs(c.ink - c.tab) < 2);
  pass('推荐 / 好友：下划线先拉长再收回，停在新标签正下方');

  // 点赞：一圈光环 + 8 颗粒子；抱抱：按钮蹲跳；收藏：图标旋入 + 5 道火花
  const hugId = await page.evaluate(() => document.querySelector('#feedList .post-card [data-action=hug]').dataset.id);
  const firstCard = `#feedList .post-card[data-post-id="${hugId}"]`;
  await click(`${firstCard} [data-action=like]`);
  assert.equal(await page.locator('.like-ring').count(), 1);
  assert.equal(await page.locator('.heart-spark').count(), 8);
  await capture('like-burst');
  await sleep(700);
  assert.equal(await page.locator('.like-ring, .heart-spark').count(), 0);
  await click(`${firstCard} [data-action=hug]`);
  assert.ok(await page.evaluate((sel) => document.querySelector(sel).getAnimations().some((a) => a.effect.getKeyframes().length === 4), `${firstCard} [data-action=hug]`));
  await sleep(600);
  await click(`${firstCard} [data-action=bookmark]`);
  await sleep(160);
  assert.equal(await page.locator('.mp-ray').count(), 5);
  assert.ok(await page.evaluate((sel) => document.querySelector(sel).getAnimations().length > 0, `${firstCard} [data-action=bookmark] svg`));
  await capture('bookmark-spark');
  await sleep(800);
  assert.equal(await page.locator('.mp-bit').count(), 0);
  pass('点赞光环粒子、抱抱蹲跳、收藏旋入火花，播完都清理干净');

  // 消息角标：来新消息时弹大一点；全部读完时角标立刻藏起，替身原地缩没并溅出 5 滴
  await page.evaluate(() => { appState.chats[0].unread = (appState.chats[0].unread || 0) + 3; updateUnreadBadge(); });
  assert.ok(await page.evaluate(() => document.querySelector('#msgBadge').getAnimations().length > 0));
  await sleep(500);
  await page.evaluate(() => {
    window.__realNotifs = buildAllNotifications;
    buildAllNotifications = () => [];
    appState.chats.forEach((c) => { c.unread = 0; });
    updateUnreadBadge();
  });
  assert.equal(await page.evaluate(() => document.querySelector('#msgBadge').classList.contains('hidden')), true);
  assert.equal(await page.locator('.mp-badge-ghost').count(), 1);
  assert.equal(await page.locator('.mp-drop').count(), 5);
  await sleep(1000);
  assert.equal(await page.locator('.mp-badge-ghost, .mp-drop').count(), 0);
  await page.evaluate(() => { buildAllNotifications = window.__realNotifs; });
  pass('消息角标：新消息弹大，读完啪地散开，替身和水滴播完就删');

  // 减弱动态：这些一次性元素都不出现，状态照常变
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await click(`${firstCard} [data-action=like]`);
  await click(`${firstCard} [data-action=like]`);
  assert.equal(await page.locator('.like-ring, .heart-spark, .mp-bit').count(), 0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  pass('减弱动态时点赞不放光环粒子');

  // 墨滴换深色：走页面过渡，新外观从按钮位置漫开；减弱动态时直接换；都不再弹「已切换」提示
  await page.evaluate(() => {
    window.__vt = 0;
    const real = document.startViewTransition?.bind(document);
    if (real) document.startViewTransition = (cb) => { window.__vt++; return real(cb); };
  });
  const dark = () => page.evaluate(() => document.body.classList.contains('theme-dark'));
  const wasDark = await dark();
  await click('.x-orb[data-toggle-theme]');
  await page.waitForFunction((was) => document.body.classList.contains('theme-dark') !== was, wasDark);
  if (await page.evaluate(() => typeof document.startViewTransition === 'function')) {
    assert.equal(await page.evaluate(() => window.__vt), 1);
  }
  await sleep(700);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('mp-ink-flip')), false);
  assert.ok(!/已切换.*外观/.test(await page.evaluate(() => document.querySelector('#toastText')?.textContent || '')));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await click('.x-orb[data-toggle-theme]');
  assert.equal(await dark(), wasDark);
  assert.ok(await page.evaluate(() => window.__vt) <= 1);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  pass('墨滴换深色：从按钮处漫开，减弱动态时直接换，不再弹提示');

  // 设置开关：整页重画后滑块照样有一段滑动；申请系统通知慢了才显示「正在申请」，被拒就弹回并写明原因
  await page.evaluate(() => openSettingsSheet());
  await visible('#settingsSheet.open');
  await sleep(400);
  await click('#prefHapticSwitch');
  assert.ok(await page.evaluate(() => document.querySelector('#prefHapticSwitch').classList.contains('mp-flip')));
  await click('#prefHapticSwitch');
  await page.evaluate(() => {
    appState.preferences.bgSystemNotify = false;
    alertState.permissionState = 'default';
    window.__realAsk = requestSystemNotificationPermission;
    requestSystemNotificationPermission = () => new Promise((r) => setTimeout(() => { alertState.permissionState = 'denied'; r(false); }, 700));
    renderSettingsSheet();
  });
  const bg = '#prefBgSysNotifySwitch';
  await click(bg);
  assert.ok(await page.evaluate((s) => document.querySelector(s).classList.contains('on'), bg), '点下去立刻拨到开');
  await sleep(120);
  assert.equal(await page.locator('.setting-sub.mp-pending').count(), 0, '0.3 秒内不显示正在申请');
  await sleep(300);
  await has('.setting-sub.mp-pending', '正在向系统申请通知权限');
  await capture('switch-pending');
  await page.waitForSelector('.mp-switch-err');
  await has('.mp-switch-err', '没给通知权限');
  assert.equal(await page.evaluate((s) => document.querySelector(s).classList.contains('on'), bg), false);
  assert.equal(await page.evaluate(() => appState.preferences.bgSystemNotify), false);
  await capture('switch-rollback');
  await page.evaluate(() => {
    requestSystemNotificationPermission = () => new Promise((r) => setTimeout(() => { alertState.permissionState = 'granted'; r(true); }, 80));
  });
  await click(bg);
  await sleep(400);
  assert.equal(await page.evaluate((s) => document.querySelector(s).classList.contains('on'), bg), true);
  assert.equal(await page.evaluate(() => appState.preferences.bgSystemNotify), true);
  assert.equal(await page.locator('.mp-switch-err, .setting-sub.mp-pending').count(), 0);
  await page.evaluate(() => { requestSystemNotificationPermission = window.__realAsk; });
  pass('设置开关：滑块补上滑动；申请通知慢了才说「正在申请」，被拒弹回并写明去哪里允许，允许了就保持打开');
  await page.evaluate(() => goBackOneLevel());
  await sleep(500);

  // 发帖字数：超出部分在输入框后标红；配图上传：云朵里箭头上飘，传完打勾
  await click('#openComposeFab');
  await visible('#composeText');
  await fill('#composeText', '字'.repeat(790));
  assert.equal(await page.evaluate(() => document.querySelector('.compose-text-wrap').classList.contains('has-over')), false);
  await fill('#composeText', `  ${'字'.repeat(800)}超出的五个字`);
  await has('#composeCount', '已超出 6 字，删掉标红的部分');
  assert.equal(await page.evaluate(() => document.querySelector('.compose-mirror mark').textContent), '超出的五个字');
  const align = await page.evaluate(() => {
    const ta = document.querySelector('#composeText'), m = document.querySelector('.compose-mirror');
    return { tw: ta.clientWidth, mw: m.clientWidth, th: ta.scrollHeight, mh: m.scrollHeight };
  });
  assert.ok(Math.abs(align.tw - align.mw) < 1 && Math.abs(align.th - align.mh) < 3, JSON.stringify(align));
  await page.evaluate(() => { const ta = document.querySelector('#composeText'); ta.scrollTop = ta.scrollHeight; ta.dispatchEvent(new Event('scroll')); });
  assert.ok(await page.evaluate(() => Math.abs(document.querySelector('.compose-mirror').scrollTop - document.querySelector('#composeText').scrollTop) < 1));
  await capture('compose-over');
  await fill('#composeText', '今天食堂的糖醋里脊回来了');
  assert.equal(await page.evaluate(() => document.querySelector('.compose-text-wrap').classList.contains('has-over')), false);
  await page.evaluate(() => showUploadProgress(30, 100));
  assert.equal(await page.evaluate(() => document.querySelector('#composeProgress').dataset.stage), 'up');
  assert.ok(await page.evaluate(() => document.querySelector('.upload-cloud').offsetWidth > 0));
  await page.evaluate(() => showUploadProgress(100, 100));
  assert.equal(await page.evaluate(() => document.querySelector('#composeProgress').dataset.stage), 'done');
  await capture('upload-cloud');
  await page.evaluate(() => setComposeProgress(''));
  assert.equal(await page.evaluate(() => document.querySelector('#composeProgress').dataset.stage), undefined);
  pass('发帖：超出部分标红且和输入框对齐、跟着滚动；上传云朵上飘再打勾');
  await page.evaluate(() => { ui.compose.draftText = ''; closeAllSheets(); });
  await sleep(500);

  // 删帖碎成粒子：卡片淡出，撒出碎屑，空位收拢；播完碎屑清掉
  // 粒子只在卡片露在屏幕上时播。先把这条帖子滚进屏幕，不靠前面步骤碰巧留下的滚动位置
  await page.evaluate((id) => document.querySelector(`#feedList .post-card[data-post-id="${id}"]`).scrollIntoView({ block: 'center' }), ownId);
  const dissolving = page.evaluate((id) => dissolvePostCard(id), ownId);
  await sleep(60);
  assert.equal(await page.locator('.mp-dust').count(), 36);
  await capture('delete-dust');
  await dissolving;
  assert.equal(await page.evaluate((id) => document.querySelector(`#feedList .post-card[data-post-id="${id}"]`).offsetHeight <= 1, ownId), true);
  await sleep(500);
  assert.equal(await page.locator('.mp-dust').count(), 0);
  pass('删帖：卡片碎成粒子飘散、空位收拢，碎屑播完清掉');

  // 帖子原地展开：从卡片点进详情，裁切框从卡片展开；点返回缩回卡片；从别处打开照常滑入
  const cardSel = `#feedList .post-card[data-post-id="${hugId}"]`;
  const morphing = () => page.evaluate(() => document.querySelector('#detailSheet').classList.contains('card-morph') || phoneScreen.classList.contains('card-morph'));
  const clipAnim = () => page.evaluate(() => document.querySelector('#detailSheet').getAnimations().some((a) => a.effect.getKeyframes().some((k) => k.clipPath)));
  await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), cardSel);
  await page.evaluate(() => hideForegroundBanner());
  // 详情页现在的位移、透明度、可见性，以及身上还在跑的动画 / 过渡
  const sheetNow = () => page.evaluate(() => {
    const sh = document.querySelector('#detailSheet');
    const cs = getComputedStyle(sh);
    return { dy: new DOMMatrix(cs.transform).m42, dx: new DOMMatrix(cs.transform).m41, opacity: Number(cs.opacity), visibility: cs.visibility, running: sh.getAnimations().length };
  });
  const clickBack = () => page.evaluate(() => document.querySelector('#detailSheet [data-close-sheet]').click());
  await click(`${cardSel} .post-body`);
  await visible('#detailSheet.open');
  assert.equal(await clipAnim(), true, '从卡片展开');
  // 展开开头：详情页整体下移，让详情里的帖子卡片顶边对齐列表卡片
  const cardTop = await page.evaluate((s) => document.querySelector(s).getBoundingClientRect().top, cardSel);
  const detailTop = await page.evaluate(() => document.querySelector('#detailSheetBody .post-card').getBoundingClientRect().top);
  assert.ok(Math.abs(detailTop - cardTop) < 40, `展开时详情卡片贴着列表卡片：${detailTop} / ${cardTop}`);
  await sleep(140);
  await capture('card-expand');
  await sleep(500);
  assert.equal(await morphing(), false);
  assert.deepEqual(await sheetNow(), { dy: 0, dx: 0, opacity: 1, visibility: 'visible', running: 0 });
  await click('#detailSheet [data-close-sheet]');
  assert.equal(await morphing(), true, '缩回卡片');
  await sleep(140);
  await capture('card-collapse');
  await sleep(320);
  // 缩回播完：直接藏好，不能再以原样出现、向右滑出一次（v2.12.10 的问题）
  assert.equal(await page.evaluate(() => ui.activeSheet), null);
  assert.equal(await morphing(), false);
  const closed = await sheetNow();
  assert.equal(closed.visibility, 'hidden');
  assert.equal(closed.running, 0, '缩回后没有再播滑出');
  // 展开到一半就返回：从当时的位置缩回去，不先跳回全屏
  await page.evaluate((s) => document.querySelector(s).click(), `${cardSel} .post-body`);
  await sleep(120);
  const midOpen = await sheetNow();
  assert.ok(midOpen.dy > 8, '还在展开');
  await clickBack();
  const midBack = await sheetNow();
  assert.ok(Math.abs(midBack.dy - midOpen.dy) < 30, `从当时的位置缩回：${midOpen.dy} → ${midBack.dy}`);
  await sleep(460);
  assert.equal((await sheetNow()).visibility, 'hidden');
  assert.equal(await morphing(), false);
  // 展开途中侧滑返回：直接到位，跟着手指走
  await page.evaluate((s) => document.querySelector(s).click(), `${cardSel} .post-body`);
  await sleep(90);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 6, y: 420 }] });
  for (let x = 24; x <= 120; x += 24) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: 422 }] });
    await sleep(16);
  }
  const swiping = await sheetNow();
  assert.ok(swiping.dx > 80 && swiping.dy === 0, `侧滑跟手：${swiping.dx}`);
  assert.equal(await morphing(), false);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(500);
  await page.evaluate(() => goBackOneLevel());
  await sleep(500);
  await page.evaluate((id) => openDetailSheet(id), hugId);
  await visible('#detailSheet.open');
  assert.equal(await clipAnim(), false, '别处打开照常滑入');
  await page.evaluate(() => goBackOneLevel());
  await sleep(500);
  assert.equal(await morphing(), false);
  pass('帖子原地展开：卡片对齐着展开、缩回后不再滑出、中途返回从当时位置缩回、侧滑跟手，别处打开照常滑入');

  // 两选项投票天平：投票前水平、托盘空；投完砝码落下、横梁按票数倾斜后停住
  const balanceId = await page.evaluate(() => document.querySelector('#feedList .poll-balance')?.dataset.balance);
  assert.ok(balanceId, '两个选项的投票有天平');
  const bal = `#feedList .poll-balance[data-balance="${balanceId}"]`;
  assert.equal(await page.evaluate((s) => document.querySelector(s).dataset.voted, bal), '0');
  assert.match(await page.evaluate((s) => document.querySelector(`${s} .pb-beam`).getAttribute('transform'), bal), /rotate\(0\.000 /);
  assert.equal(await page.locator(`${bal} .pb-stk rect`).count(), 0);
  await page.evaluate(() => hideForegroundBanner());
  await click(`#feedList [data-action=vote][data-id="${balanceId}"]`);
  await page.waitForFunction((s) => document.querySelector(s)?.dataset.voted === '1', bal);
  await sleep(120);
  await capture('poll-balance-drop');
  await sleep(2400);
  const settled = await page.evaluate((s) => {
    const el = document.querySelector(s);
    const votes = el.dataset.votes.split(',').map(Number);
    const goal = 0.3 * Math.tanh((votes[1] - votes[0]) / 4.5) * 180 / Math.PI;
    const shown = Number(/rotate\((-?[\d.]+)/.exec(el.querySelector('.pb-beam').getAttribute('transform'))[1]);
    return { goal, shown, stacks: el.querySelectorAll('.pb-stk rect').length, drops: el.querySelectorAll('.pb-drop').length };
  }, bal);
  assert.ok(Math.abs(settled.goal - settled.shown) < 0.05 && settled.goal !== 0, JSON.stringify(settled));
  assert.ok(settled.stacks > 0 && settled.drops === 0, JSON.stringify(settled));
  await capture('poll-balance');
  pass('两选项投票天平：投票前不露结果，投完砝码落下、横梁按票数倾斜停住');

  // 大肥鱼：深度思考时输入栏上沿亮极光；第一段字到达时圆点气泡撑开成回复气泡
  await page.evaluate(() => hideForegroundBanner());
  await click('#openAiFishTopBtn');
  await visible('#aiChatSheet.open');
  await page.evaluate(() => { ui.ai.deepThink = true; });
  await fill('#aiChatInput', '讲讲牛顿第一定律');
  await click('#aiSendBtn');
  await page.waitForFunction(() => mockAI.requests.length === 1);
  assert.equal(await page.evaluate(() => document.querySelector('.ai-composer-shell').classList.contains('ai-aurora')), true);
  await capture('ai-aurora');
  await page.evaluate(() => mockAI.headers(200));
  await page.waitForFunction(() => document.querySelector('#aiChatBody .ai-typing-wave'));
  await page.evaluate(() => mockAI.write('物体在不受外力时，会保持静止或匀速直线运动。'));
  await has('#aiChatBody', '保持静止');
  assert.ok(await page.evaluate(() => {
    const bubbles = document.querySelectorAll('#aiChatBody .ai-msg-row.assistant .ai-msg-bubble');
    return bubbles[bubbles.length - 1].getAnimations().some((a) => a.effect.getKeyframes().some((k) => k.clipPath));
  }), '气泡用裁切撑开');
  await page.evaluate(() => mockAI.write('', true));
  await page.waitForFunction(() => !ui.ai.sending);
  assert.equal(await page.evaluate(() => document.querySelector('.ai-composer-shell').classList.contains('ai-aurora')), false);
  pass('大肥鱼：深度思考亮极光、回完熄灭，第一段字到达时气泡弹性撑开');
  await close();

  // 角色扮演聚光引导：第一次打开大肥鱼时出现一次；点「知道了」关掉，下次不再出现
  {
    const t = await fixture({ tips: true });
    await t.visible('#feedList .post-card');
    await t.page.evaluate(() => hideForegroundBanner());
    await t.click('#openAiFishTopBtn');
    await t.visible('.mp-spot-tip');
    await t.has('.mp-spot-tip', '新功能：角色扮演');
    assert.equal(await t.page.evaluate(() => document.activeElement.className), 'mp-spot-go');
    const fit = await t.page.evaluate(() => {
      const h = document.querySelector('.mp-spot-hole').getBoundingClientRect();
      const b = document.querySelector('[data-ai-mode=roleplay]').getBoundingClientRect();
      return h.left <= b.left && h.right >= b.right && h.top <= b.top && h.bottom >= b.bottom;
    });
    assert.ok(fit, '亮圈套住角色扮演按钮');
    for (const sel of ['.mp-spot-go', '.mp-spot-later']) {
      const box = await t.get(sel).boundingBox();
      assert.ok(box.height >= 43.5 && box.width >= 43.5, `${sel} 可点区域 ${box.width}×${box.height}`);
    }
    await t.capture('roleplay-spotlight');
    await t.click('.mp-spot-later');
    await t.idle('.mp-spot');
    assert.equal(await t.page.evaluate(() => localStorage.getItem('campus.tip.roleplay.v1')), '1');
    await t.page.evaluate(() => goBackOneLevel());
    await t.idle('#aiChatSheet.open');
    await t.page.evaluate(() => hideForegroundBanner());
    await t.click('#openAiFishTopBtn');
    await t.visible('#aiChatSheet.open');
    await sleep(1200);
    assert.equal(await t.page.locator('.mp-spot').count(), 0);
    // 清掉记录再来一次：这次点亮圈里的按钮，直接打开角色扮演
    await t.page.evaluate(() => { localStorage.removeItem('campus.tip.roleplay.v1'); goBackOneLevel(); });
    await t.idle('#aiChatSheet.open');
    await t.page.evaluate(() => hideForegroundBanner());
    await t.click('#openAiFishTopBtn');
    await t.visible('.mp-spot-hole');
    const hole = await t.get('.mp-spot-hole').boundingBox();
    await t.page.mouse.click(hole.x + hole.width / 2, hole.y + hole.height / 2);
    await t.idle('.mp-spot');
    await t.visible('#aiChatSheet.ai-rp-editing');
    pass('角色扮演聚光引导：只出现一次，亮圈套住按钮，点亮圈直接打开，按钮够大');
    await t.close();
  }

  // 系统「减弱动态效果」打开时：每个效果都直接到最终状态，文字和功能照常
  {
    const t = await fixture({ reduced: true, tips: true });
    await t.visible('#feedList .post-card');
    await t.page.evaluate(() => hideForegroundBanner());
    const anyMotion = () => t.page.evaluate(() =>
      document.querySelectorAll('.like-ring, .heart-spark, .mp-bit, .mp-badge-ghost').length +
      // 全局减弱规则会把原有动画压到 0.01 毫秒，只算真正看得见的
      document.getAnimations().filter((a) => a.playState === 'running' && Number(a.effect?.getTiming().duration) > 50).length);
    // 下拉刷新：文字照常变化，纸飞机不动
    const cdp = await t.page.context().newCDPSession(t.page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 200 }] });
    for (let d = 20; d <= 240; d += 20) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 200 + d }] });
      await sleep(16);
    }
    await t.has('#ptrLabel', '松手立即刷新');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await t.has('#ptrLabel', '已是最新');
    assert.equal(await t.page.evaluate(() => getComputedStyle(document.querySelector('.ptr-plane-wrap')).animationName), 'none');
    await t.page.waitForFunction(() => !document.querySelector('#ptrIndicator').classList.contains('active'));
    // 点赞、收藏、投票、从卡片进详情：状态照常变，不放粒子、不裁切、天平直接停在结果
    const pid = await t.page.evaluate(() => document.querySelector('#feedList .post-card [data-action=hug]').dataset.id);
    const card = `#feedList .post-card[data-post-id="${pid}"]`;
    await t.click(`${card} [data-action=like]`);
    assert.equal(await t.get(`${card} [data-action=like]`).getAttribute('aria-pressed'), 'true');
    await t.click(`${card} [data-action=bookmark]`);
    assert.equal(await anyMotion(), 0);
    const pollId = await t.page.evaluate(() => document.querySelector('#feedList .poll-balance').dataset.balance);
    await t.click(`#feedList [data-action=vote][data-id="${pollId}"]`);
    await t.page.waitForFunction((id) => document.querySelector(`#feedList .poll-balance[data-balance="${id}"]`)?.dataset.voted === '1', pollId);
    assert.equal(await t.page.locator('.pb-drop').count(), 0);
    assert.doesNotMatch(await t.page.evaluate((id) => document.querySelector(`#feedList .poll-balance[data-balance="${id}"] .pb-beam`).getAttribute('transform'), pollId), /rotate\(0\.000 /);
    await t.click(`${card} .post-body`);
    await t.visible('#detailSheet.open');
    assert.equal(await t.page.evaluate(() => document.querySelector('#detailSheet').getAnimations().some((a) => a.effect.getKeyframes().some((k) => k.clipPath))), false);
    await t.page.evaluate(() => goBackOneLevel());
    await t.idle('#detailSheet.open');
    // 聚光引导照样出现（是说明，不是动画），只是不做光圈收拢
    await t.page.evaluate(() => hideForegroundBanner());
    await t.click('#openAiFishTopBtn');
    await t.visible('.mp-spot-tip');
    assert.equal(await t.page.evaluate(() => document.querySelector('.mp-spot-hole').getAnimations().filter((a) => Number(a.effect?.getTiming().duration) > 50).length), 0);
    await t.click('.mp-spot-later');
    await t.idle('.mp-spot');
    pass('减弱动态效果：刷新、点赞、收藏、投票、进详情、引导都直接到最终状态，文字和功能照常');
    await t.close();
  }

  // 订单步骤条：付款 → 核对到账 → 开通，往前走时连线填过去；到账时套餐页顶部翻出开通徽章，不再弹提示
  {
    const t = await fixture({
      payCodes: [{ id: 1, channel: 'wechat', amount: 20 }],
      orders: [{
        id: 21, code: '654321', plan_id: 'ai_30d', plan_name: '月卡', amount: 20, channel: 'wechat',
        status: 'open', claimed_at: null, created_at: new Date().toISOString(),
      }],
    });
    await t.visible('#feedList .post-card');
    await t.page.evaluate(() => openAiSubSheet());
    await t.visible('#aiSubSheet.open');
    const bar = '.order-steps[data-order="21"]';
    await t.page.waitForSelector(bar);
    assert.equal(await t.get(bar).getAttribute('data-step'), '1');
    await t.has(`${bar} li[aria-current=step]`, '付款');
    t.state.orders[0].claimed_at = new Date().toISOString();
    await t.page.evaluate(async () => { ui.ai.orders = await Cloud.fetchMyPayOrders(); renderAiSubBody(); });
    assert.equal(await t.get(bar).getAttribute('data-step'), '2');
    await t.has(`${bar} li[aria-current=step]`, '核对到账');
    assert.equal(await t.page.evaluate((s) => document.querySelector(s).classList.contains('advancing'), bar), true);
    await sleep(600);
    await t.capture('order-steps');
    await t.page.evaluate(() => { ui.ai.activeOrder = { plan_name: '月卡' }; return celebrateAiOrderPaid(); });
    await t.has('.ai-paid-card', '月卡已开通');
    assert.ok(!/已到账/.test(await t.page.evaluate(() => document.querySelector('#toastText')?.textContent || '')));
    await sleep(900);
    await t.capture('paid-badge');
    await t.page.evaluate(() => renderAiSubBody());
    assert.equal(await t.page.locator('.ai-paid-badge.flip-in').count(), 0, '徽章只翻一次');
    await t.page.evaluate(() => goBackOneLevel());
    await sleep(400);
    await t.page.evaluate(() => openAiSubSheet());
    await t.visible('#aiSubSheet.open');
    assert.equal(await t.page.locator('.ai-paid-card').count(), 0, '再打开套餐页时不再显示');
    pass('订单步骤条往前填、开通徽章原地翻出一次，套餐页里不再弹提示');
    await t.close();
  }
}

// 发帖有 4 秒冷却（moderation.js 的 checkRateLimit），连发两条前补足间隔
function postCooldown(page) {
  let last = 0;
  return async () => {
    const wait = 4100 - (Date.now() - last);
    if (wait > 0) await page.waitForTimeout(wait);
    await page.locator('#submitPostBtn').first().click();
    last = Date.now();
  };
}

// 审查第 1、2 项：匿名入口沿用匿名，改实名先确认；好友树洞统一写「好友可见 · 显示昵称」
async function Identity() {
  const { page, state, get, click, fill, visible, idle, has, capture, close } = await fixture();
  const publish = postCooldown(page);
  await visible('#feedList .post-card');
  const anonOn = async () => (await get('#composeAnonSwitch').getAttribute('aria-checked')) === 'true';
  await click('#sortPills [data-sort=anon]');
  await click('#openComposeFab');
  await visible('#composeSheet.open');
  assert.ok(await anonOn());
  await has('#composeIdentity', '发到四校广场 · 匿名');
  await has('#submitPostBtn', '匿名发布');
  await page.evaluate(() => closeAllSheets());
  await idle('#composeSheet.open');
  // 上次留下的是实名草稿：从匿名列表进来照样是匿名，正文还在
  await page.evaluate(() =>
    localStorage.setItem(composeDraftKey(), JSON.stringify({
      type: 'confess', visibility: 'public', isAnonymous: false, text: '上次没写完的草稿', tags: '',
    })));
  await click('#openComposeFab');
  assert.equal(await get('#composeText').inputValue(), '上次没写完的草稿');
  assert.ok(await anonOn());
  pass('匿名列表点加号：没有草稿、有实名草稿两种情况，发帖页都是匿名，标题下和发布键写明身份');

  await click('#composeAnonSwitch');
  await visible('#composeAnonConfirm');
  await has('#composeAnonConfirmText', '「小叶」');
  assert.ok(await anonOn());
  assert.equal(await page.evaluate(() => document.activeElement.dataset.anonConfirm), 'keep');
  for (const b of await page.locator('.anon-confirm-btn').all()) assert.ok((await b.boundingBox()).height >= 44);
  await capture('anon-confirm');
  await click('[data-anon-confirm=keep]');
  await idle('#composeAnonConfirm');
  assert.ok(await anonOn());
  await click('#composeAnonSwitch');
  await click('[data-anon-confirm=reveal]');
  assert.ok(!(await anonOn()));
  await has('#composeIdentity', '显示昵称 小叶');
  await has('#submitPostBtn', '实名发布');
  // 从实名切回匿名不用确认
  await click('#composeAnonSwitch');
  assert.ok(await anonOn());
  assert.ok(await get('#composeAnonConfirm').isHidden());
  await fill('#composeText', '匿名列表里发的一条');
  await publish();
  await idle('#composeSheet.open');
  assert.equal(state.writes.at(-1).is_anonymous, true);
  await has('#toastText', '已匿名发布');
  pass('匿名改实名先在开关下确认（默认焦点在「保持匿名」），确认后标题和发布键跟着变；改回匿名直接生效');

  await click('#openComposeFab');
  await click('[data-compose-type=secret]');
  assert.ok(await anonOn());
  await click('[data-compose-vis=friends]');
  await has('#composeIdentity', '仅好友可见 · 显示昵称 小叶');
  await has('#submitPostBtn', '发给好友');
  assert.match(await get('#composeText').getAttribute('placeholder'), /只有好友能看到，会显示你的昵称/);
  await has('#composeSheetBody', '仅好友可见的帖子会显示你的昵称，不能匿名');
  await page.evaluate(() => hideForegroundBanner());
  await capture('friends-secret');
  await fill('#composeText', '只想让好友知道的心事');
  await publish();
  await idle('#composeSheet.open');
  const row = state.writes.at(-1);
  assert.equal(row.is_anonymous, false);
  assert.equal(row.meta.visibility, 'friends');
  assert.deepEqual(row.tags, ['好友树洞']);
  await has('#toastText', '已发给好友');
  await page.waitForFunction(id =>
    document.querySelector(`.post-card[data-post-id="${id}"] .type-badge`)?.textContent.trim() === '好友树洞', row.id);
  assert.equal(await page.evaluate(() => postTypeLabel({ type: 'secret', isAnonymous: true })), '匿名树洞');
  pass('好友树洞：输入框、开关说明、标题、发布键、默认标签、发布提示和卡片都写「好友 · 显示昵称」，不再出现「匿名树洞」');
  await close();
}

// 审查第 3 项：退出或换号后，上一个账号的付款单、倒计时、轮询和晚到的下单结果都不再出现
async function PayAccount() {
  const { page, state, click, visible, get, close } = await fixture({
    payCodes: [
      { id: 1, channel: 'wechat', amount: 8 },
      { id: 2, channel: 'alipay', amount: 8 },
    ],
  });
  await visible('#feedList .post-card');
  const switchTo = (uid, nickname) =>
    page.evaluate(([uid, nickname]) => {
      CampusCloud.signOut();
      resetToGuest();
      localStorage.setItem('campus_wall_auth_session_v2', JSON.stringify({
        user: { id: uid, email: 'switch@example.test', user_metadata: { nickname } },
        access_token: 'local-test-only',
      }));
    }, [uid, nickname]);
  const openSub = async () => {
    await page.evaluate(() => openAiSubSheet());
    await visible('#aiSubSheet.open');
    await page.waitForFunction(() => document.querySelectorAll('.ai-pay-method').length === 2);
  };
  const payState = () => page.evaluate(() => ({
    order: ui.ai.activeOrder, orders: ui.ai.orders.length, poll: ui.ai.pollTimer, tick: ui.ai.countdownTimer,
    panel: Boolean(document.querySelector('#aiActiveOrderPanel')), code: document.querySelector('#aiSubBody').textContent.includes('123456'),
  }));

  await openSub();
  await click('.ai-pay-method.wechat');
  await visible('#aiActiveOrderPanel');
  state.orders = [{ id: 11, uid: me, code: '123456', plan_id: 'ai_pro', plan_name: 'Pro · 30天', amount: 7.93, status: 'open', channel: 'wechat', created_at: new Date().toISOString() }];
  await switchTo(peer, '小林');
  assert.deepEqual(await payState(), { order: null, orders: 0, poll: 0, tick: 0, panel: false, code: false });
  await openSub();
  await page.waitForTimeout(300);
  // 接口照常返回甲的单（模拟缓存或代理串号），界面也按账号过滤
  assert.deepEqual(await payState(), { order: null, orders: 1, poll: 0, tick: 0, panel: false, code: false });
  pass('甲退出、乙登录：付款区、订单号、倒计时和到账轮询都清掉，乙的订单列表不显示甲的单');

  await switchTo(me, '小叶');
  state.orders = [];
  await openSub();
  state.createDelay = 900;
  await click('.ai-pay-method.alipay');
  await switchTo(peer, '小林');
  await openSub();
  await page.waitForTimeout(1200);
  assert.equal(state.payCreates.length, 2);
  assert.deepEqual(await payState(), { order: null, orders: 0, poll: 0, tick: 0, panel: false, code: false });
  pass('甲下单的请求在乙登录后才返回：这张单不画到乙的套餐页上');
  await close();
}

// 审查第 4 项：0 元是免费送，空价要填或选面议，成色单独选，没配图用中性占位
async function MarketPrice() {
  const { page, state, get, click, fill, visible, idle, has, capture, close } = await fixture();
  const publish = postCooldown(page);
  await visible('#feedList .post-card');
  await click('#openComposeFab');
  await click('[data-compose-type=market]');
  await fill('#composeText', '高一数学必修教材，送给需要的学弟学妹');
  await click('#submitPostBtn');
  await has('#f_priceHint', '免费送填 0');
  assert.equal(await get('#f_price').getAttribute('aria-invalid'), 'true');
  assert.equal(state.writes.length, 0);
  await fill('#f_price', '0');
  await get('#f_mcat').selectOption('教材');
  await get('#f_condition').selectOption('9 成新');
  await publish();
  await idle('#composeSheet.open');
  const free = state.writes.at(-1);
  assert.equal(free.meta.price, 0);
  assert.equal(free.meta.priceMode, 'free');
  assert.equal(free.meta.category, '教材');
  assert.equal(free.meta.condition, '9 成新');
  assert.deepEqual(free.media_urls, []);
  await page.waitForFunction(id =>
    document.querySelector(`.post-card[data-post-id="${id}"] .price-now`)?.textContent.trim() === '免费送', free.id);
  pass('没填价格不能发，提示「免费送填 0」；填 0 发出去就是免费送，教材按所选「9 成新」保存');

  await click('#openComposeFab');
  await click('[data-compose-type=market]');
  await fill('#composeText', '二手自行车，价格当面聊');
  await get('#f_mcat').selectOption('代步');
  await get('#f_condition').selectOption('8 成新');
  await click('#f_negotiable');
  assert.ok(await get('#f_price').isDisabled());
  // 切换可见范围会重画表单：勾选和成色都要留着
  await click('[data-compose-vis=friends]');
  await click('[data-compose-vis=public]');
  assert.ok(await get('#f_negotiable').isChecked());
  assert.ok(await get('#f_price').isDisabled());
  assert.equal(await get('#f_condition').inputValue(), '8 成新');
  await publish();
  await idle('#composeSheet.open');
  const nego = state.writes.at(-1);
  assert.equal(nego.meta.price, null);
  assert.equal(nego.meta.priceMode, 'negotiable');
  await page.evaluate(() => { ui.hubTab = 'market'; ui.hubFilter = '全部'; switchTab('hub'); });
  const tile = id => `.market-tile[data-id="${id}"]`;
  await visible(tile(free.id));
  assert.equal((await get(`${tile(free.id)} .market-tile-price`).textContent()).trim(), '免费送');
  assert.match(await get(`${tile(free.id)} .market-tile-meta`).textContent(), /9 成新/);
  assert.equal(await page.locator(`${tile(free.id)} img`).count(), 0);
  assert.equal(await get(`${tile(free.id)} .market-tile-noimg`).getAttribute('aria-label'), '没有实拍图');
  assert.equal((await get(`${tile(nego.id)} .market-tile-price`).textContent()).trim(), '面议');
  assert.match(await get(`${tile(nego.id)} .market-tile-meta`).textContent(), /8 成新/);
  await get(tile(free.id)).scrollIntoViewIfNeeded();
  await capture('market-free');
  pass('集市卡片：0 元写「免费送」、勾当面谈写「面议」，成色照实显示，没配图是写着「没有实拍图」的占位，不再是平板图');
  await close();
}

async function Swipe() {
  // 网页：从左边缘右滑、浏览器后退，都只退一级，不会退出页面（这段测的是浏览器历史，安装包模式下也按网页跑）
  {
    const { page, click, visible, close } = await fixture({ native: '' });
    await visible('#feedList .post-card');
    const cdp = await page.context().newCDPSession(page);
    const edgeSwipe = async (to = 300, y = 420) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 6, y }] });
      for (let x = 30; x <= to; x += 30) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 2 }] });
        await sleep(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(700);
    };
    const where = () =>
      page.evaluate(() => ({ sheet: ui.activeSheet, tab: ui.activeTab, idx: navigation.currentEntry.index }));
    const openFish = async (from = '#openAiFishTopBtn') => {
      // 夹具里的新消息横幅会定时滑下来盖住顶部按钮，和侧滑无关，先收起
      await page.evaluate(() => hideForegroundBanner());
      await click(from);
      await visible('#aiChatSheet.open');
      await sleep(500);
    };
    await openFish();
    await edgeSwipe();
    assert.ok(page.url().endsWith('/app.html'));
    assert.deepEqual(await where(), { sheet: null, tab: 'feed', idx: 0 });
    await openFish();
    await click('#openAiSubBtn');
    await visible('#aiSubSheet.open');
    await sleep(500);
    await edgeSwipe();
    assert.equal((await where()).sheet, 'aiChatSheet');
    await edgeSwipe();
    assert.deepEqual(await where(), { sheet: null, tab: 'feed', idx: 0 });
    pass('网页侧滑：大肥鱼一次退一级，划得再远也不会连浏览器一起退出页面');

    await click('[data-tab=messages]');
    await sleep(300);
    await openFish('#openAiFishMsgCard');
    await edgeSwipe();
    assert.deepEqual(await where(), { sheet: null, tab: 'messages', idx: 1 });
    await edgeSwipe();
    assert.deepEqual(await where(), { sheet: null, tab: 'feed', idx: 0 });
    await click('[data-tab=profile]');
    await sleep(300);
    await page.goBack();
    await sleep(500);
    assert.deepEqual(await where(), { sheet: null, tab: 'feed', idx: 0 });
    pass('网页：不在首页时，侧滑或浏览器后退先回首页，不直接退出');

    await page.evaluate(() => openGameWindow('测试游戏', 'about:blank#g'));
    await sleep(300);
    await page.goBack();
    await sleep(500);
    assert.equal(await page.evaluate(() => gameWindowIsOpen()), false);
    assert.equal((await where()).idx, 0);
    await page.evaluate(() => openGameWindow('测试游戏', 'about:blank#g'));
    await sleep(300);
    await click('#closeGameBtn');
    await sleep(500);
    assert.equal((await where()).idx, 0);
    await click('#feedList .post-card [data-action=share]');
    await visible('#forwardSheet.open');
    await page.goBack();
    await sleep(500);
    assert.deepEqual(await where(), { sheet: null, tab: 'feed', idx: 0 });
    pass('网页：小游戏窗口、底部转发面板按返回先关掉自己');

    // 从别的标签页打开面板，再由代码一起关面板、回首页（发帖成功后就是这样）：两条历史都收回
    await click('[data-tab=messages]');
    await sleep(300);
    await openFish('#openAiFishMsgCard');
    await page.evaluate(() => {
      closeAllSheets();
      switchTab('feed');
    });
    await sleep(700);
    assert.deepEqual(await where(), { sheet: null, tab: 'feed', idx: 0 });

    // 侧滑只认左边缘；面板里的横向滚动条照样能左右滑
    await openFish();
    const row = await page.locator('#aiScenarioRow').boundingBox();
    const y = row.y + row.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y }] });
    for (let x = 270; x >= 60; x -= 30) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
      await sleep(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(400);
    assert.ok((await page.evaluate(() => document.querySelector('#aiScenarioRow').scrollLeft)) > 40);
    assert.equal((await where()).sheet, 'aiChatSheet');
    await edgeSwipe(150);
    assert.deepEqual(await where(), { sheet: null, tab: 'feed', idx: 0 });
    pass('网页：代码里关面板再回首页不留多余历史；场景按钮一排仍可横向滑动');
    await close();
  }
  // 安卓安装包：系统返回（侧边滑动 / 返回键）
  {
    const { page, click, visible, close } = await fixture({ native: 'android' });
    await visible('#feedList .post-card');
    const back = async () => {
      await page.evaluate(() => window.mockSystemBack());
      await sleep(500);
      return page.evaluate(() => ({ sheet: ui.activeSheet, tab: ui.activeTab, game: gameWindowIsOpen() }));
    };
    await click('#openAiFishTopBtn');
    await visible('#aiChatSheet.open');
    await page.locator('#aiChatInput').focus();
    assert.deepEqual(await back(), { sheet: null, tab: 'feed', game: false });
    await click('[data-tab=messages]');
    await click('#openAiFishMsgCard');
    await visible('#aiChatSheet.open');
    assert.deepEqual(await back(), { sheet: null, tab: 'messages', game: false });
    assert.deepEqual(await back(), { sheet: null, tab: 'feed', game: false });
    await page.evaluate(() => openGameWindow('测试游戏', 'about:blank#g'));
    await sleep(300);
    assert.deepEqual(await back(), { sheet: null, tab: 'feed', game: false });
    pass('安卓返回：大肥鱼回到打开它的那一页，再返回回首页；小游戏窗口能关');
    await close();
  }
}

async function Pay() {
  const { page, click, visible, has, get, close, capture } = await fixture({
    payCodes: [
      { id: 1, channel: 'wechat', amount: 8 },
      { id: 2, channel: 'alipay', amount: 8 },
    ],
    afdian: { enabled: true, links: { ai_pro: 'https://afdian.com/a/test' } },
  });
  await visible('#feedList .post-card');
  await click('#openAiFishTopBtn');
  await visible('#aiChatSheet.open');
  await click('#openAiSubBtn');
  await visible('#aiSubSheet.open');
  await page.waitForFunction(() => document.querySelectorAll('.ai-pay-method').length === 3);
  const methods = await page.locator('.ai-pay-method .ai-pay-title').allTextContents();
  assert.deepEqual(methods.map(t => t.trim()), ['用微信付 ¥8', '用支付宝付 ¥8', '用爱发电付 ¥8自动开通']);
  for (const box of await page.locator('.ai-pay-method').all()) assert.ok((await box.boundingBox()).height >= 44);
  await page.locator('.ai-pay-methods').scrollIntoViewIfNeeded();
  await capture('pay-methods');
  pass('套餐页：微信、支付宝直接扫码和爱发电三种付款方式并排，整行可点且不小于 44px');

  await click('.ai-pay-method.wechat');
  await visible('#aiActiveOrderPanel');
  await has('#aiActiveOrderPanel', '微信扫码付款');
  await has('#aiActiveOrderPanel', '¥7.93');
  assert.match(await get('#aiActiveOrderPanel img.ai-pay-qr').getAttribute('alt'), /微信收款码，付 ¥7\.93/);
  await page.waitForFunction(() => { const r = document.querySelector('#aiActiveOrderPanel').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 2; });
  await page.waitForTimeout(400);
  await capture('pay-wechat-order');
  const phone = await page.evaluate(() => payOnPhone());
  assert.equal(await page.locator('[data-save-pay-qr]').count(), phone ? 1 : 0);
  if (phone && nativePlatform) {
    await has('#aiActiveOrderPanel', '选「保存图片」或「保存到相册」');
    await click('[data-save-pay-qr]');
    await page.waitForFunction(() => (window.nativeShares || []).length === 1);
    const shared = await page.evaluate(() => ({ file: window.nativeFiles[0], share: window.nativeShares[0] }));
    assert.equal(shared.file.path, 'pay-qr-123456.png');
    assert.deepEqual(shared.share.files, ['file:///cache/pay-qr-123456.png']);
  } else if (phone) {
    await has('#aiActiveOrderPanel', '保存收款码');
    // 能分享文件的手机浏览器：弹系统分享
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.sharedPayFile = d.files[0].name; } });
    });
    await click('[data-save-pay-qr]');
    await page.waitForFunction(() => window.sharedPayFile === '微信收款码-123456.png');
    // 不能分享文件时改为下载
    await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined }));
    const download = page.waitForEvent('download');
    await click('[data-save-pay-qr]');
    assert.equal((await download).suggestedFilename(), '微信收款码-123456.png');
    await has('#toastText', '已开始下载收款码');
  } else {
    await has('#aiActiveOrderPanel', '用手机打开微信「扫一扫」');
  }
  await page.fill('#aiPayerNoteInput', '小叶');
  await click('[data-claim-order]');
  await page.waitForFunction(() => !document.querySelector('#aiActiveOrderPanel'));
  pass('选微信后显示收款码、带零头的金额和三步说明；手机上能保存收款码；付完能通知站长核对');
  await close();
}

async function Roleplay() {
  // v2.15.0 起「已订阅」也能解锁角色扮演，所以这里明确给免费额度（假后台默认的额度状态带 is_sub: true）
  {
    const { page, click, fill, visible, has, get, close } = await fixture({ aiStatus: { ...freeWeek } });
    await visible('#feedList .post-card');
    await click('#openAiFishTopBtn');
    await visible('#aiChatSheet.open');
    await has('[data-ai-mode=roleplay]', '🎭 扮演🔒');
    await click('[data-ai-mode=roleplay]');
    await visible('.ai-rp-editor');
    await has('.ai-rp-editor', '角色扮演与深度思考均为订阅专属');
    await click('[data-rp-source=custom]');
    await fill('#aiRpName', '小满');
    await fill('#aiRpRelationship', '同龄恋人');
    assert.equal(await page.locator('[data-rp-start]').count(), 0);
    assert.equal(await get('#aiChatForm').isVisible(), false);
    await click('[data-rp-unlock]');
    await visible('#aiSubSheet.open');
    pass('没有订阅：三段切换里的角色扮演带锁，点开有说明，开始按钮换成「开通订阅解锁」');
    await close();
  }
  {
    const { page, click, visible, has, close, state } = await fixture({ roleplay: 'fail', failAiStatus: true });
    await visible('#feedList .post-card');
    await click('#openAiFishTopBtn');
    await visible('#aiChatSheet.open');
    await click('[data-ai-mode=roleplay]');
    await has('.ai-rp-editor', '暂时查不到你的订阅状态');
    assert.equal(await page.locator('[data-rp-unlock]').count(), 0);
    state.roleplay = { allowed: true, reason: 'month_card' };
    await click('[data-rp-recheck]');
    await visible('[data-rp-start]');
    assert.equal(await page.locator('.ai-rp-lock').count(), 0);
    pass('查不到订阅状态时说明原因并能重新查询，不把已开订阅的同学引去付款');
    await close();
  }
  const { page, click, fill, visible, has, get, close, capture } = await fixture({ roleplay: { allowed: true, reason: 'month_card' } });
  await visible('#feedList .post-card');
  await click('#openAiFishTopBtn');
  await visible('#aiChatSheet.open');
  await page.waitForFunction(() => document.querySelector('[data-ai-mode=roleplay]')?.textContent.trim() === '🎭 角色扮演');
  await click('[data-ai-mode=roleplay]');
  await visible('.ai-rp-editor');
  assert.equal(await get('#aiChatForm').isVisible(), false);
  await click('[data-rp-template=cat]');
  assert.equal(await get('#aiRpName').inputValue(), '年糕');
  await fill('#aiRpPersona', '一只猫');
  await click('[data-rp-start]');
  await has('#aiRpPersonaHint', '人设至少写 10 个字，现在是 3 个字');
  assert.equal(await get('#aiRpPersona').getAttribute('aria-invalid'), 'true');
  await capture('roleplay-editor');
  const persona = '你是住在学校图书馆的一只橘猫，慵懒又话痨，喜欢推荐书。';
  await fill('#aiRpPersona', persona);
  await click('[data-rp-start]');
  await visible('.ai-rp-strip');
  await has('.ai-rp-strip .ai-rp-who', '年糕');
  await has('.ai-rp-strip .ai-rp-live-tag', '扮演中');
  await has('#aiSessionBar', '🐱 年糕'); // 会话标题用模板自己的图标
  assert.equal(await get('#aiScenarioRow').isVisible(), false);
  assert.ok(await page.locator('[data-ai-mode=roleplay].active').count(), '三段切换停在角色扮演');
  pass('订阅：选模板、人设太短时在输入框下说明，开始后单独占一个会话，场景按钮收起');

  await fill('#aiChatInput', '你好呀');
  await click('#aiSendBtn');
  await page.waitForFunction(() => mockAI.requests.length === 1);
  const sent = await page.evaluate(() => mockAI.requests[0]);
  // 语气独立传递，避免改标签时旧语气还留在正文里。
  assert.deepEqual(sent.roleplay, { name: '年糕', relationship: '', persona, tones: ['幽默吐槽', '温柔治愈'] });
  assert.equal(sent.messages.at(-1).content, '你好呀');
  await page.evaluate(() => {
    mockAI.headers();
    mockAI.write('喵～你好呀', true);
  });
  await has('#aiChatBody', '喵～你好呀');
  await capture('roleplay-chat');
  pass('角色扮演会话发消息时带上人设，消息本身不改');

  await click('[data-rp-end]');
  await visible('.campus-confirm');
  await has('#campusConfirmDetail', '不能恢复');
  await click('.campus-confirm [value=cancel]');
  assert.equal(await page.locator('.ai-rp-strip').count(), 1);
  await click('[data-rp-end]');
  await visible('.campus-confirm');
  await click('.campus-confirm [value=accept]');
  await page.waitForFunction(() => !document.querySelector('.ai-rp-strip'));
  assert.equal(await get('#aiScenarioRow').isVisible(), true);
  await page.waitForFunction(() => document.querySelector('[data-ai-mode=chat]')?.classList.contains('active'));
  assert.equal(await page.locator('[data-ai-mode=roleplay].active').count(), 0, '三段切换回到随聊');
  pass('结束扮演先确认会删记录，可以取消；结束后回到普通会话');
  await close();
}

async function CustomRoles() {
  const { page, get, click, fill, visible, idle, has, close, capture } = await fixture({ roleplay: { allowed: true } });
  await visible('#feedList .post-card');
  await click('#openAiFishTopBtn');
  await click('[data-ai-mode=roleplay]');
  await visible('[data-rp-start]');
  const preset = '[data-rp-source=preset]';
  const custom = '[data-rp-source=custom]';
  const keys = await page.locator('[data-rp-template]').evaluateAll(btns => btns.map(b => b.dataset.rpTemplate));
  assert.equal(keys.length, 8);
  await capture('roleplay-templates');
  for (const key of keys) {
    await click(`[data-rp-template="${key}"]`);
    assert.equal(await get('[data-rp-template][aria-pressed=true]').getAttribute('data-rp-template'), key);
    assert.equal(await get('#aiRpRelationship').inputValue(), '');
    await fill('#aiRpRelationship', '一起记录晚霞的搭档');
  }
  await click('[data-rp-template=desk]');
  await fill('#aiRpName', '年糕');
  await fill('#aiRpRelationship', '小说里的青梅竹马');
  await click(custom);
  assert.equal(await page.locator('[data-rp-template]').count(), 0);
  for (const field of ['#aiRpName', '#aiRpRelationship', '#aiRpPersona', '#aiRpGreeting']) assert.equal(await get(field).inputValue(), '');
  await has('.ai-rp-rules', '虚构恋人');
  await has('.ai-rp-rules', '请勿冒充真人');
  await capture('roleplay-custom-empty');
  await fill('#aiRpName', '小满');
  await fill('#aiRpRelationship', '故事里的同龄恋人');
  await fill('#aiRpGreeting', '要不要一起收集一百种晚霞？');
  await click('.ai-rp-options summary');
  await click('[data-rp-icon="🌙"]');
  await click('[data-rp-tone="温柔治愈"]');
  for (const selector of [preset, custom, '.ai-rp-options summary', '[data-rp-icon]', '[data-rp-tone]', '[data-rp-start]']) {
    const box = await get(selector).boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, selector + ' 命中区不足');
  }
  await click(preset);
  assert.equal(await get('[data-rp-template][aria-pressed=true]').getAttribute('data-rp-template'), 'desk');
  assert.equal(await get('#aiRpName').inputValue(), '年糕');
  assert.equal(await get('#aiRpRelationship').inputValue(), '小说里的青梅竹马');
  await click(custom);
  await click('[data-ai-mode=roleplay]');
  assert.equal(await get('#aiRpRelationship').inputValue(), '故事里的同龄恋人');
  assert.equal(await get('#aiRpName').inputValue(), '小满');
  await has('#aiRpStyle', '温柔治愈');
  await has('.ai-rp-studio-badge', '🌙');
  pass('八个模板都能自定关系，同名不误选。模板和自定义分开记住人设、语气和开场白');
  for (const dark of [true, false]) {
    await setTheme(page, dark);
    for (const sel of [custom, preset, '.ai-rp-rules', '#aiRpStyle', '[data-rp-start]']) {
      const contrast = await contrastOf(page, sel);
      assert.ok(contrast >= 4.5, sel + ' 对比度 ' + contrast);
    }
    await capture(dark ? 'roleplay-custom-dark' : 'roleplay-custom-light');
  }
  await click('[data-rp-start]');
  await has('.ai-rp-strip', '故事里的同龄恋人');
  await has('#aiChatBody', '要不要一起收集一百种晚霞？');
  assert.equal(await page.locator('[data-ai-regen]').count(), 0);
  await click('[data-rp-edit]');
  await fill('#aiRpGreeting', '今天是橘子汽水色的晚霞。');
  await click('[data-rp-start]');
  await has('#aiChatBody', '今天是橘子汽水色的晚霞。');
  await fill('#aiChatInput', '那就从今天开始吧。');
  await click('#aiSendBtn');
  await page.waitForFunction(() => mockAI.requests.length === 1);
  const first = await page.evaluate(() => mockAI.requests[0]);
  assert.deepEqual(first.roleplay, { name: '小满', relationship: '故事里的同龄恋人', persona: '', tones: ['温柔治愈'] });
  assert.deepEqual(first.messages.map(m => m.content), ['今天是橘子汽水色的晚霞。', '那就从今天开始吧。']);
  await page.evaluate(() => { mockAI.headers(); mockAI.write('好，把它放在第一张。明天会是什么颜色呢？', true); });
  await idle('#aiStopBtn');
  await has('#aiChatBody', '明天会是什么颜色呢？');
  await capture('roleplay-custom-chat');
  pass('自定义只填名字与关系即可开聊。发言前能替换开场白，空人设与语气独立发送');

  await click('[data-rp-new]');
  await click('[data-rp-template=desk]');
  await fill('#aiRpRelationship', '小说里的青梅竹马');
  await click('[data-rp-start]');
  await has('.ai-rp-strip', '小说里的青梅竹马');
  await click('[data-ai-mode=roleplay]');
  await has('.ai-rp-strip', '江澈');
  await click('[data-ai-mode=deep]');
  await click('#aiSessionBar [data-ai-switch-session]:has-text("小满")');
  await visible('[data-ai-mode=roleplay].active');
  await click('[data-rp-edit]');
  await fill('#aiRpRelationship', '观星搭档');
  await fill('#aiRpPersona', '夏'.repeat(500));
  await click('.ai-rp-options summary');
  await click('[data-rp-tone="温柔治愈"]');
  await click('[data-rp-tone="神秘冷静"]');
  await click('[data-rp-start]');
  await has('#aiChatBody', '明天会是什么颜色呢？');
  await fill('#aiChatInput', '给第一张起个名字吧');
  await click('#aiSendBtn');
  await page.waitForFunction(() => mockAI.requests.length === 2);
  const second = await page.evaluate(() => mockAI.requests[1]);
  assert.deepEqual(second.roleplay, { name: '小满', relationship: '观星搭档', persona: '夏'.repeat(500), tones: ['神秘冷静'] });
  assert.equal(second.deepThink, false);
  await page.evaluate(() => { mockAI.headers(); mockAI.write('落日来信。', true); });
  await idle('#aiStopBtn');
  await click('[data-ai-mode=chat]');
  await fill('#aiChatInput', '怎么拍晚霞？');
  await click('#aiSendBtn');
  await page.waitForFunction(() => mockAI.requests.length === 3);
  const normal = await page.evaluate(() => mockAI.requests[2]);
  assert.equal(normal.roleplay, undefined);
  assert.deepEqual(normal.messages, [{ role: 'user', content: '怎么拍晚霞？' }]);
  await page.evaluate(() => { mockAI.headers(); mockAI.write('可以先找一处开阔的地方。', true); });
  await idle('#aiStopBtn');
  pass('新角色另开会话，模板也能改关系。500 字全文与新语气一起发送，切回随聊不携带人设和对话');

  await page.reload();
  await visible('#feedList .post-card');
  await click('#openAiFishTopBtn');
  await click('#aiSessionBar [data-ai-switch-session]:has-text("小满")');
  await has('.ai-rp-strip', '观星搭档');
  await has('#aiChatBody', '落日来信');
  await click('[data-rp-edit]');
  assert.equal(await get(custom).getAttribute('aria-pressed'), 'true');
  await fill('#aiRpRelationship', '未保存的新关系');
  await click('[data-rp-cancel]');
  await has('.ai-rp-strip', '观星搭档');
  await click('#aiSessionBar [data-ai-switch-session]:has-text("江澈")');
  await has('.ai-rp-strip', '小说里的青梅竹马');
  await click('[data-rp-edit]');
  assert.equal(await get('[data-rp-template=desk]').getAttribute('aria-pressed'), 'true');
  pass('重开后找回两份人设和原聊天，取消修改不会覆盖已保存的角色');
  await close();
}

async function StudioRoles() {
  const { page, get, click, fill, visible, has, idle, capture, close } = await fixture({
    width: 360, height: 760, roleplay: { allowed: true }, aiStatus: { is_sub: true, max_sessions: 5 },
  });
  await visible('#feedList .post-card');
  await click('#openAiFishTopBtn');
  const custom = '[data-rp-source=custom]';
  const photo = { name: 'avatar.png', mimeType: 'image/png', buffer: png };
  const choose = () => get('#aiRpPhoto').setInputFiles(photo);
  const again = async () => {
    await click('[data-rp-edit]');
    await click('.ai-rp-options summary');
  };
  const rename = async (value, save = true) => {
    await click('[data-ai-rename]');
    await fill('#aiSessionName', value);
    await page.evaluate(() => renderAiSessionBar());
    assert.equal(await get('#aiSessionName').inputValue(), value);
    await click(save ? '.ai-rename button[type=submit]' : '[data-ai-name-cancel]');
  };
  await rename('  数学   练习  ');
  await has('#aiSessionBar', '数学 练习');
  await click('[data-ai-mode=roleplay]');
  await click(custom);
  await has('.ai-rp-tip', '大肥鱼');
  await capture('studio-tip');
  await click('[data-rp-dismiss]');
  await click('[data-rp-source=preset]');
  await click(custom);
  assert.equal(await page.locator('.ai-rp-tip').count(), 0);
  assert.equal(await page.evaluate(() => mockAI.requests.length), 0);
  pass('首次自定义提示仅出现一次，切换模板不重弹，也不发请求。随聊可独立改名');
  await fill('#aiRpName', '橘子');
  await fill('#aiRpRelationship', '我的英语搭档');
  await fill('#aiRpSessionName', '晚霞英语角');
  await fill('#aiRpGreeting', '喵，日落用英语怎么说？');
  await click('.ai-rp-options summary');
  await click('[data-rp-tone="元气热血"]');
  const tone = '先用短句夸我，答对后轻轻喵一声。';
  await fill('#aiRpCustomTone', tone);
  const pending = page.waitForEvent('filechooser');
  await click('[data-rp-upload]');
  await (await pending).setFiles(photo);
  await visible('[data-rp-upload] img');
  const src = await get('[data-rp-upload] img').getAttribute('src');
  assert.match(src, /^data:image\/jpeg;base64,/);
  assert.ok(src.length < 64001);
  assert.equal(await get('[data-rp-upload] img').evaluate(el => el.naturalWidth), 160);
  await get('#aiRpPhoto').setInputFiles({ name: 'bad.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
  await has('#aiRpAvatarError', '15 MB');
  assert.equal(await get('[data-rp-upload] img').getAttribute('src'), src);
  await get('#aiRpPhoto').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('broken') });
  await has('#aiRpAvatarError', '无法解析');
  assert.equal(await get('[data-rp-upload] img').getAttribute('src'), src);
  await click('[data-rp-remove-photo]');
  assert.equal(await page.locator('[data-rp-upload] img').count(), 0);
  await choose();
  await visible('[data-rp-upload] img');
  await capture('studio-voice');
  for (const selector of ['[data-rp-upload]', '[data-rp-remove-photo]', '#aiRpCustomTone', '#aiRpSessionName']) {
    const rect = await get(selector).boundingBox();
    assert.ok(rect.height >= 44 && rect.width >= 44, selector);
  }
  await click('[data-rp-source=preset]');
  assert.equal(await get('#aiRpSessionName').inputValue(), '');
  assert.equal(await get('#aiRpCustomTone').inputValue(), '');
  await click(custom);
  await has('#aiRpStyle', '自定义语气');
  assert.equal(await get('#aiRpCustomTone').inputValue(), tone);
  await click('[data-rp-start]');
  await has('.ai-session-pill.active', '晚霞英语角');
  await has('.ai-rp-who', '橘子');
  for (const selector of ['.ai-session-pill.active img', '.ai-rp-who-icon img', '.assistant img.ai-msg-avatar']) {
    assert.equal(await get(selector).getAttribute('src'), src);
  }
  pass('照片在本机压缩，格式错误保留原图。模板和自定义分别保留头像、会话名和语气，头像同步到对话中');
  await fill('#aiChatInput', 'Sunset!');
  await click('#aiSendBtn');
  await page.waitForFunction(() => mockAI.requests.length === 1);
  const sent = await page.evaluate(() => mockAI.requests[0]);
  assert.deepEqual(sent.roleplay, { name: '橘子', relationship: '我的英语搭档', persona: '', tones: ['元气热血'], customTone: tone });
  assert.doesNotMatch(JSON.stringify(sent), /data:image|晚霞英语角|数学 练习/);
  await page.evaluate(() => { mockAI.headers(); mockAI.write('答对了，喵！', true); });
  await idle('#aiStopBtn');
  await capture('studio-session');
  assert.equal(await page.locator('.assistant img.ai-msg-avatar').count(), 2);
  await rename('不保存', false);
  await has('.ai-session-pill.active', '晚霞英语角');
  await rename('橘子的英语角');
  await click('[data-ai-mode=chat]');
  await has('.ai-session-pill.active', '数学 练习');
  await fill('#aiChatInput', '抛物线怎么画？');
  await click('#aiSendBtn');
  await page.waitForFunction(() => mockAI.requests.length === 2);
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify(mockAI.requests[1])), /avatar|data:image|英语角|customTone|roleplay|练习/);
  await page.evaluate(() => { mockAI.headers(); mockAI.write('先找出顶点。', true); });
  await idle('#aiStopBtn');
  assert.match(await get('.assistant .ai-msg-avatar').getAttribute('src'), /blue-fat-fish/);
  await click('#aiClearChatBtn');
  await has('.ai-session-pill.active', '数学 练习');
  await rename('');
  await has('.ai-session-pill.active', '会话 1');
  pass('只向聊天接口传文字人设和语气，图片和会话名留在本机。清空聊天保留标题，改名支持取消与恢复默认');
  await page.reload();
  await visible('#feedList .post-card');
  await click('#openAiFishTopBtn');
  await click('[data-ai-switch-session]:has-text("橘子的英语角")');
  await has('#aiChatBody', '答对了，喵！');
  await again();
  assert.equal(await get('#aiRpSessionName').inputValue(), '橘子的英语角');
  assert.equal(await get('#aiRpCustomTone').inputValue(), tone);
  assert.equal(await get('[data-rp-upload] img').getAttribute('src'), src);
  await click('[data-rp-icon="🌙"]');
  await click('[data-rp-cancel]');
  await visible('.ai-rp-who-icon img');
  await again();
  await click('[data-rp-remove-photo]');
  await fill('#aiRpCustomTone', '');
  await fill('#aiRpName', '小橘');
  await click('[data-rp-icon="🌙"]');
  await click('[data-rp-start]');
  await has('.ai-rp-who', '小橘');
  await has('.ai-session-pill.active', '橘子的英语角');
  await has('.assistant .ai-msg-avatar', '🌙');
  await rename('');
  await has('.ai-session-pill.active', '🌙 小橘');
  await click('[data-rp-new]');
  await click(custom);
  assert.equal(await page.locator('.ai-rp-tip').count(), 0);
  pass('重启保留对话、头像和自定义语气，改角色名不影响自定标题，移除头像可退回图标');
  await close();
}

async function LegacyRoles() {
  const { page, get, click, fill, visible, has, capture, close } = await fixture({ width: 320, height: 640, reduced: true, roleplay: { allowed: true } });
  await visible('#feedList .post-card');
  const original = '你是一名很有耐心的星图绘制师。';
  await page.evaluate((persona) => {
    const roleplay = { name: '年糕', tones: ['温柔治愈'], persona: persona + '\n说话风格偏好：温柔治愈。' };
    localStorage.setItem(getAiSessionsKey(), JSON.stringify([{ id: 'old', title: '年糕', roleplay, messages: [] }]));
  }, original);
  await click('#openAiFishTopBtn');
  await click('[data-rp-edit]');
  await visible('[data-rp-source=custom][aria-pressed=true]');
  assert.equal(await get('#aiRpPersona').inputValue(), original);
  await fill('#aiRpRelationship', '一起记录了四十次星河变化的搭档'.repeat(3));
  await click('.ai-rp-options summary');
  await click('[data-rp-tone="温柔治愈"]');
  await click('[data-rp-tone="古风文雅"]');
  const fits = () => page.evaluate(() => {
    const body = document.querySelector('#aiChatBody');
    return body.scrollWidth <= body.clientWidth + 1;
  });
  assert.ok(await fits());
  await capture('roleplay-custom-small');
  await click('[data-rp-start]');
  await has('.ai-rp-strip', 'AI 扮演中');
  assert.ok(await fits());
  await click('[data-rp-edit]');
  assert.equal(await get('#aiRpPersona').inputValue(), original);
  assert.equal(await get('#aiRpStyle').textContent(), '古风文雅');
  assert.equal((await get('#aiRpRelationship').inputValue()).length, 40);
  pass('旧人设不会误认同名模板，换语气无旧后缀，320px 小屏和长关系不溢出');
  await close();
}

async function RoleplayRestore() {
  const { page, click, get, visible, has, close } = await fixture({
    roleplay: { allowed: true }, aiStatus: { is_sub: true, max_sessions: 5, tier: 'pro' }, aiStatusDelay: 450,
  });
  await visible('#feedList .post-card');
  await page.evaluate(() => {
    const sessions = Array.from({ length: 5 }, (_, i) => ({
      id: 'demo-' + i, title: '星星' + i, messages: [],
      roleplay: { templateKey: 'custom', name: '星星' + i, persona: '', relationship: '搭档' + i },
    }));
    localStorage.setItem(getAiSessionsKey(), JSON.stringify(sessions));
    ui.ai.status = { is_sub: true, max_sessions: 3 };
  });
  await click('#openAiFishTopBtn');
  await visible('[data-ai-switch-session=demo-4]');
  await click('[data-ai-switch-session=demo-4]');
  await has('.ai-rp-strip', '搭档4');
  await click('[data-ai-mode=chat]');
  await has('#toastText', '会话已满');
  await has('.ai-rp-strip', '星星4');
  await click('[data-rp-edit]');
  await get('#aiRpRelationship').fill('晚霞记录员');
  await click('[data-rp-start]');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem(getAiSessionsKey())));
  assert.deepEqual(saved.map(s => s.roleplay.relationship), ['搭档0', '搭档1', '搭档2', '搭档3', '晚霞记录员']);
  pass('套餐从暂存的 3 个恢复为 5 个，最后一个自定义角色仍可编辑，满额切随聊不挤掉角色');
  await close();
}

async function Ledger() {
  const { page, click, fill, visible, idle, has, get, capture, close } = await fixture();
  await visible('#feedList .post-card');
  await click('#openAiFishTopBtn');
  await visible('#aiChatSheet.open');
  await fill('#aiChatInput', 'AI 服务是否已恢复？');
  await click('#aiSendBtn');
  await page.waitForFunction(() => mockAI.requests.length === 1);
  await page.evaluate(() => mockAI.headers(503));
  await page.waitForFunction(() => mockAI.requests.length === 2);
  assert.ok(await page.evaluate(() => mockAI.requests[0].requestId !== mockAI.requests[1].requestId));
  await page.evaluate(() => mockAI.headers(503));
  await idle('#aiStopBtn');
  await has('#aiChatBody', 'AI 额度服务暂不可用');
  await visible('[data-ai-regen]');
  assert.equal(await page.locator('.paper-plane-flight').count(), 0);
  const stored = await page.evaluate(() => localStorage.getItem(getAiSessionsKey()));
  assert.ok(stored.includes('AI 服务是否已恢复？') && !stored.includes('LEDGER_UNAVAILABLE'));
  assert.equal(await page.locator('.ai-msg-row.user').count(), 1);
  await click('[data-ai-regen]');
  await page.waitForFunction(() => mockAI.requests.length === 3);
  await page.evaluate(() => {
    mockAI.headers();
    mockAI.write('收到', true);
  });
  await has('#aiChatBody', '收到');
  assert.equal(await page.locator('.ai-msg-row.user').count(), 1);
  assert.ok(!(await get('#aiChatBody').innerText()).includes('AI 额度服务暂不可用'));
  pass('两条 AI 线路额度不可用，换编号重试、保留原问题，不显示虚假成功');
  await close();
}
async function Small() {
  const { page, get, click, has, visible, idle, capture, close } = await fixture({
    reduced: true,
    width: 320,
    height: 640,
  });
  await visible('#feedList .post-card');
  const like = '#feedList [data-action=like]';
  await click(like);
  await idle(like + '[aria-busy=true]');
  assert.equal(await get(like).getAttribute('aria-pressed'), 'true');
  await click('#openAiFishTopBtn');
  await visible('#aiChatSheet.open');
  await get('#aiChatInput').fill('精简动画');
  await click('#aiSendBtn');
  await page.waitForFunction(() => mockAI.requests.length === 1);
  await page.evaluate(() => {
    mockAI.headers();
    mockAI.write('你好');
  });
  await has('#aiResponseStatus', '正在生成');
  assert.equal(await page.locator('.paper-plane-flight').count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const b = await get('#aiStopBtn').boundingBox();
  assert.ok(b.x >= 0 && b.x + b.width <= 320 && b.y + b.height <= 640);
  await idle('#appToast.show');
  await capture('ai-small');
  assert.ok(
    await page.evaluate(() =>
      ['#aiClearChatBtn', '#openAiSubBtn', '.ai-quota-label'].every(s => {
        const a = document.querySelector(s);
        return a.scrollWidth <= a.clientWidth + 1 && a.scrollHeight <= a.clientHeight + 2;
      }),
    ),
  );
  await click('#aiStopBtn');
  await idle('#aiStopBtn');
  await click('#aiChatSheet [data-close-sheet]');
  await idle('#aiChatSheet.open');
  await click('#openComposeFab');
  await get('#composeText').fill('文'.repeat(740));
  await has('#composeCount', '还可输入 60 字');
  await capture('compose-small');
  pass('320 像素小屏和系统减弱动态效果下，关键信息可见，停止按钮可用');
  await close();
}
async function Legacy() {
  const { page, get, state, click, visible, idle, has, capture, close } = await fixture({
    width: 360,
    height: 780,
  });
  await visible('#feedList .post-card');
  await page.evaluate(() => {
    Element.prototype.animate = undefined;
    HTMLDialogElement.prototype.showModal = undefined;
    HTMLDialogElement.prototype.close = undefined;
    document.body.classList.add('theme-dark', 'reduce-fx');
    appState.preferences.motionTier = 'lite';
  });
  await click('#feedList [data-action=like]');
  await idle('#feedList [data-action=like][aria-busy=true]');
  assert.equal(await get('#feedList [data-action=like]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.heart-spark').count(), 0);
  await click('#feedList [data-zoom-img]');
  await visible('#lightbox.open img');
  await page.evaluate(() => goBackOneLevel());
  await idle('#lightbox');
  assert.equal(await get('#lightboxImg').getAttribute('src'), null);
  await click('.post-body[data-id="' + ownId + '"]');
  await visible('#detailSheet.open');
  page.once('dialog', dialog => dialog.dismiss());
  await click('#detailMoreBtn');
  await click('#detailOwnerOrReportBtn');
  assert.equal(state.deleted.length, 0);
  assert.ok(await get('#detailSheet').isVisible());
  pass('缺少 Web Animations 和原生对话框时，降级预览与取消删除仍可用');
  await close();
}
async function Admin() {
  const { page, state, get, click, fill, visible, idle, has, capture, close } = await fixture({
    admin: true,
    width: 1320,
    height: 920,
    delay: 440,
  });
  await click('[data-panel=release]');
  // 云端存的最新版本（2.12.5）比网站旧：提醒「检查更新看不到新版」，填入只改输入框、不保存
  const siteVersion = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  await visible('#relStaleNotice');
  await has('#relStaleNotice', '这里保存的最新版本是 v2.12.5');
  await has('#relStaleNotice', `网站已经发布到 v${siteVersion}`);
  await capture('release-stale');
  // 浅色、深色下提醒文字和「填入」按钮的对比度都要达标
  for (const dark of [false, true]) {
    if (dark) await click('#adminThemeBtn');
    const ratios = await page.evaluate(() => {
      const rgba = (c) => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; };
      const over = (top, bottom) => top.slice(0, 3).map((v, i) => v * top[3] + bottom[i] * (1 - top[3])).concat(1);
      const solidBg = (el) => {
        const stack = [];
        for (let n = el; n; n = n.parentElement) {
          const c = rgba(getComputedStyle(n).backgroundColor);
          if (c[3] > 0) stack.push(c);
          if (c[3] >= 1) break;
        }
        let base = [255, 255, 255, 1];
        for (const c of stack.reverse()) base = over(c, base);
        return base;
      };
      const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const ratio = (el) => { const a = lum(rgba(getComputedStyle(el).color)); const b = lum(solidBg(el)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
      return [ratio(document.querySelector('#relStaleNotice')), ratio(document.querySelector('#relStaleFillBtn'))];
    });
    assert.ok(ratios.every((r) => r >= 4.5), `${dark ? '深色' : '浅色'}下对比度不够：${ratios.map((r) => r.toFixed(2)).join(' / ')}`);
    if (dark) {
      await capture('release-stale-dark');
      await click('#adminThemeBtn');
    }
  }
  await click('#relStaleFillBtn');
  assert.equal(await get('#relLatestVer').inputValue(), siteVersion);
  await has('#relStaleNotice', '才会生效');
  assert.equal(state.settings.length, 0);
  pass('后台版本配置落后于网站时写明「检查更新看不到新版」，一键填入当前版本，保存仍要自己点');
  await fill('#relLatestVer', '2.12.7');
  await fill('#relMinVer', '2.12.6');
  await fill('#relNotesInput', '私信与发帖体验升级');
  await click('#relForceSwitch');
  assert.equal(await get('#relLatestVer').inputValue(), '2.12.7');
  assert.equal(await get('#relNotesInput').inputValue(), '私信与发帖体验升级');
  assert.equal(await get('#relForceSwitch').getAttribute('aria-pressed'), 'true');
  await click('#saveReleaseBtn');
  await has('#campusConfirmDetail', '低于 v2.12.6');
  await has('#campusConfirmDetail', '最新版本为 v2.12.7');
  await capture('release-confirm');
  await click('.campus-confirm [value=cancel]');
  assert.equal(state.settings.length, 0);
  // 取消后对话框收起、控件恢复是异步的，等它恢复而不是立刻检查
  await page.waitForFunction(() => !document.querySelector('#saveReleaseBtn').disabled);
  await fill('#relMinVer', '2.12.8');
  await click('#saveReleaseBtn');
  assert.equal(await page.locator('dialog.campus-confirm').count(), 0);
  assert.equal(state.settings.length, 0);
  await fill('#relMinVer', '2.12.6');
  await click('#saveReleaseBtn');
  await click('.campus-confirm [value=accept]');
  await get('#saveReleaseBtn').evaluate(el => el.click());
  await page.waitForFunction(() => !document.querySelector('#saveReleaseBtn').disabled);
  assert.equal(state.settings.length, 1);
  assert.equal(state.settings[0].key, 'app_release');
  assert.equal(state.settings[0].value.forceUpdate, true);
  assert.equal(state.settings[0].value.notes, '私信与发帖体验升级');
  pass('后台强更保留输入、范围校验、确认内容、取消无写入、防重复保存');
  await click('[data-panel=aipay]');
  await visible('#afdianEnabledSwitch');
  await click('#afdianEnabledSwitch');
  await fill('[data-afdian-link]', 'https://afdian.com/a/local-test');
  await click('#saveAfdianBtn');
  await has('#campusConfirmDetail', 'Pro · 30天');
  await capture('payment-confirm');
  await click('.campus-confirm [value=cancel]');
  assert.equal(state.settings.length, 1);
  state.failSetting = true;
  await click('#saveAfdianBtn');
  await click('.campus-confirm [value=accept]');
  await page.waitForFunction(() => !document.querySelector('#saveAfdianBtn').disabled);
  assert.equal(await get('[data-afdian-link]').inputValue(), 'https://afdian.com/a/local-test');
  await has('#afdianStatusLine', '待保存');
  state.failSetting = false;
  await click('#saveAfdianBtn');
  await click('.campus-confirm [value=accept]');
  await has('#afdianStatusLine', '当前设置');
  assert.equal(state.settings.length, 3);
  assert.deepEqual(state.settings[2].value, {
    enabled: true,
    links: { ai_pro: 'https://afdian.com/a/local-test' },
  });
  pass('爱发电保存前列出套餐、取消无写入、失败保留配置、重试写入一次');

  // 审查第 4 项：后台发闲置，0 元是免费送、留空是面议，分类和成色照所选保存
  await click('[data-panel=coldstart]');
  await get('#csType').selectOption('market');
  const adminPost = async (price, cat, condition) => {
    const before = state.writes.length;
    await fill('#csContent', `后台发的闲置 ${cat}`);
    await fill('#csPrice', price);
    await get('#csMcat').selectOption(cat);
    await get('#csCondition').selectOption(condition);
    await click('#csPublishBtn');
    for (let i = 0; i < 50 && state.writes.length === before; i++) await page.waitForTimeout(100);
    assert.equal(state.writes.length, before + 1);
    await has('#adminToastText', '已成功发布');
    return state.writes.at(-1).meta;
  };
  const freeMeta = await adminPost('0', '教材', '9 成新');
  assert.deepEqual([freeMeta.price, freeMeta.priceMode, freeMeta.category, freeMeta.condition], [0, 'free', '教材', '9 成新']);
  const negoMeta = await adminPost('', '代步', '8 成新');
  assert.deepEqual([negoMeta.price, negoMeta.priceMode, negoMeta.category, negoMeta.condition], [null, 'negotiable', '代步', '8 成新']);
  pass('后台发闲置：0 元存成免费送、价格留空存成面议，不再都变成 50 元；分类和成色按所选保存');
  await close();
}
// ─── 审查第二批 ─────────────────────────────────────────────
// 第 6、7、24 项：匿名帖去评论区联系；私聊开场白只填进输入框；游客和空收件箱各有下一步
async function Contact() {
  const anon = { ...post('market-anon', 'market', '九成新台灯，匿名出', { price: 20, priceMode: 'fixed', condition: '9成新' }, null), is_anonymous: true, author_name: '匿名同学' };
  const named = post('market-named', 'market', '高一物理笔记', { price: 5, priceMode: 'fixed', condition: '8成新' });
  const { page, state, get, click, visible, idle, has, capture, close } = await fixture({ posts: [anon, named, ...seed().posts] });
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  const chatsBefore = await page.evaluate(() => appState.chats.length);
  const anonCta = get('#feedList .post-card[data-post-id="market-anon"] [data-action="comment-contact"]');
  assert.equal((await anonCta.textContent()).trim(), '留言联系');
  await has('#feedList .post-card[data-post-id="market-anon"] .market-meta', '匿名发布，在评论区联系');
  await anonCta.click();
  await visible('#detailSheet.open');
  await page.waitForFunction(() => document.activeElement?.id === 'commentInput');
  assert.match(await get('#commentInput').getAttribute('placeholder'), /TA 会收到通知/);
  assert.equal(await page.evaluate(() => appState.chats.length), chatsBefore);
  assert.equal(await page.locator('#chatSheet.open').count(), 0);
  await capture('anon-contact');
  pass('匿名闲置：按钮写「留言联系」，点了打开详情、光标进评论框，不建没有收件人的私聊');

  await page.evaluate(() => closeAllSheets());
  await idle('#detailSheet.open');
  const sent = state.deliveries.length;
  await click('#feedList .post-card[data-post-id="market-named"] [data-action="inquire"]');
  await visible('#chatSheet.open');
  assert.match(await get('#chatInput').inputValue(), /请问还在吗/);
  await page.waitForTimeout(500);
  assert.equal(state.deliveries.length, sent);
  await click('#chatSheet .send-circle-btn');
  for (let i = 0; i < 30 && state.deliveries.length <= sent; i++) await page.waitForTimeout(100);
  assert.equal(state.deliveries.length, sent + 1);
  assert.match(state.deliveries.at(-1).content, /请问还在吗/);
  pass('点「想要 · 私聊」只把开场白填进输入框，点发送才发出');
  await close();

  const g = await fixture({ guest: true });
  await g.visible('#authSheet.open');
  await g.click('#authSkipBtn');
  await g.idle('#authSheet.open');
  await g.click('[data-tab=messages]');
  await g.has('#msgList', '登录后才能私信同学');
  const login = g.get('#msgList #openLoginBtn');
  assert.ok((await login.boundingBox()).height >= 44);
  await login.click();
  await g.visible('#authSheet.open');
  pass('游客的私信页：说明要登录，直接给「登录后查看私信」');
  await g.close();

  const e = await fixture({ messages: [] });
  await e.visible('#feedList .post-card');
  await e.page.evaluate(() => hideForegroundBanner());
  await e.click('[data-tab=messages]');
  await e.has('#msgList', '还没有私信');
  await e.click('#msgList [data-goto-msgtab=friends]');
  await e.page.waitForFunction(() => document.querySelector('#msgSegment [data-msgtab=friends]')?.classList.contains('active'));
  pass('登录了但没有私信：引导去「好友」找同学');
  await e.close();
}

// 第 8 项：草稿按类型各存一份（含投票选项、价格），切换不丢，实拍图要重选时说清楚
async function Drafts() {
  const { page, get, click, fill, visible, idle, has, capture, close } = await fixture();
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  await click('#openComposeFab');
  await visible('#composeSheet.open');
  await click('.compose-type-btn[data-compose-type=poll]');
  await fill('#composeText', '周五班会选什么主题？');
  await fill('#f_opt1', '看电影');
  await fill('#f_opt2', '辩论赛');
  await click('.compose-type-btn[data-compose-type=market]');
  assert.equal(await get('#composeText').inputValue(), '');
  await has('#composeSheetBody .draft-others', '投票');
  await fill('#composeText', '九成新台灯');
  await fill('#f_price', '20');
  await capture('draft-others');
  await click('.draft-chip[data-compose-type=poll]');
  assert.equal(await get('#composeText').inputValue(), '周五班会选什么主题？');
  assert.equal(await get('#f_opt1').inputValue(), '看电影');
  assert.equal(await get('#f_opt2').inputValue(), '辩论赛');
  const store = await page.evaluate(() => JSON.parse(localStorage.getItem(composeDraftKey())));
  assert.deepEqual(Object.keys(store.drafts).sort(), ['market', 'poll']);
  assert.equal(store.drafts.market.fields.f_price, '20');
  pass('投票写到一半去写闲置：两份草稿各自留着，投票选项和价格都存下，点「还有没写完的草稿」切回去');

  await page.evaluate(() => closeAllSheets());
  await idle('#composeSheet.open');
  await click('#openComposeFab');
  assert.equal(await get('#composeText').inputValue(), '周五班会选什么主题？');
  await page.evaluate(() => closeAllSheets());
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem(composeDraftKey()));
    s.drafts.market.hadPhoto = true;
    localStorage.setItem(composeDraftKey(), JSON.stringify(s));
    openComposeSheet('market');
  });
  assert.equal(await get('#f_price').inputValue(), '20');
  assert.equal(await get('#composeText').inputValue(), '九成新台灯');
  await has('#composeSheetBody', '图片没能存进草稿');
  pass('重新打开回到上次写的那份；从集市入口进来打开闲置那份；选过的实拍图提醒重新选');

  await page.evaluate(() => { closeAllSheets(); openSettingsSheet(); });
  await has('#settingsClearDraftRow', '有 2 份没发布的草稿');
  await click('#settingsClearDraftRow');
  await visible('dialog.campus-confirm[open]');
  await has('dialog.campus-confirm[open]', '清空全部 2 份发帖草稿');
  await click('dialog.campus-confirm[open] button[value=cancel]');
  assert.equal(await page.evaluate(() => composeDraftCount()), 2);
  await click('#settingsClearDraftRow');
  await click('dialog.campus-confirm[open] button[value=accept]');
  await page.waitForFunction(() => composeDraftCount() === 0);
  await has('#settingsClearDraftRow', '当前没有未发布的草稿');
  pass('设置里清空草稿先确认（写明几份、找不回来），取消就不动');
  await close();
}

// 第 19 项：学校频道里区分作者本校和只是提到校名；发出去的帖子被筛选挡住时切回全部学校
async function SchoolPost() {
  const mention = { ...post('mention-sancai', 'confess', '周末去三彩实验看篮球赛'), college: '子华中学 · 八年级' };
  const { page, state, click, fill, visible, idle, has, close } = await fixture({ posts: [mention, ...seed().posts] });
  const publish = postCooldown(page);
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  await click('#schoolFilterRow [data-school-filter=sancai]');
  await has('#feedList .post-card[data-post-id="mention-sancai"] .x-mention-badge', '提到三彩');
  pass('「三彩」频道里，子华同学提到三彩的帖子标「提到三彩」');
  await click('#openComposeFab');
  await visible('#composeSheet.open');
  await fill('#composeText', '今天食堂的饺子很好吃');
  await publish();
  await idle('#composeSheet.open');
  await has('#toastText', '已切回「全部学校」');
  assert.equal(await page.evaluate(() => ui.feedSchool), 'all');
  const id = state.writes.at(-1).id;
  await visible(`#feedList .post-card[data-post-id="${id}"]`);
  pass('在「三彩」频道发了不带校名的帖子：切回全部学校并找到新帖，不会以为没发出去');
  await close();
}

// 第 25 项：同步失败时列表照常显示，连续失败后写明是几点的内容并给重试，恢复后提示消失
async function StaleFeed() {
  const { page, state, get, click, visible, idle, has, capture, close } = await fixture({ reduced: true });
  await visible('#feedList .post-card');
  await page.waitForFunction(() => ui.lastCloudSyncAt > 0);
  await page.evaluate(() => hideForegroundBanner());
  state.failFeed = true;
  await page.evaluate(() => syncFromCloud(true));
  assert.ok(await get('#feedStaleNotice').isHidden());
  await page.evaluate(() => syncFromCloud(true));
  await visible('#feedStaleNotice');
  await has('#feedStaleNotice', '下面是今天');
  assert.ok((await page.locator('#feedList .post-card').count()) >= 3);
  const retry = get('#feedStaleNotice [data-retry-stale]');
  assert.ok((await retry.boundingBox()).height >= 44);
  await capture('stale-feed');
  await retry.click();
  await has('#feedStaleNotice', '还是没连上');
  // 提示条还在时，后台又同步一次：按钮原地变「正在同步…」，失败后变回来（清单 0822）
  state.feedDelay = 700;
  const background = page.evaluate(() => syncFromCloud(true));
  await has('#feedStaleNotice', '正在同步…');
  assert.ok(await get('#feedStaleNotice [data-retry-stale]').isDisabled());
  await background;
  await has('#feedStaleNotice', '重新同步');
  state.feedDelay = 0;
  state.failFeed = false;
  await click('#feedStaleNotice [data-retry-stale]');
  await has('#feedStaleNotice', '已恢复同步');
  assert.ok(await get('#feedStaleNotice').evaluate((el) => el.classList.contains('recovered')));
  assert.ok((await contrastOf(page, '#feedStaleNotice .feed-stale-text')) >= 4.5);
  await capture('feed-recovered');
  await get('#feedStaleNotice').waitFor({ state: 'hidden', timeout: 6000 });
  pass('同步连续失败：旧帖照常显示，写明几点同步的内容；再同步时显示「正在同步…」，恢复后原地显示「已恢复同步」3 秒再收起');
  await close();
}

// 第 11、13、18 项：付款页分块加载；复制按真实结果提示；小屏下单后露出付款动作，付款昵称不丢
async function PayParts() {
  const { page, state, get, click, fill, visible, idle, has, capture, close } = await fixture({
    failPayCodes: true,
    afdian: { enabled: true, links: { ai_pro: 'https://afdian.com/a/test' } },
    width: 360,
    height: 760,
  });
  await visible('#feedList .post-card');
  await page.evaluate(() => openAiSubSheet());
  await visible('#aiSubSheet.open');
  await visible('.ai-pay-method.afdian');
  await has('#aiSubBody', '微信、支付宝收款码没加载出来');
  assert.ok(!(await get('#aiSubBody').textContent()).includes('站长还没上传收款码'));
  await capture('pay-parts');
  await click('#refreshAiSubBtn');
  await has('#toastText', '收款码没刷新成功');
  state.failPayCodes = false;
  state.payCodes = [{ id: 1, channel: 'wechat', amount: 8 }];
  await click('[data-retry-pay-part=codes]');
  await visible('.ai-pay-method.wechat');
  assert.equal(await page.locator('[data-retry-pay-part]').count(), 0);
  await click('#refreshAiSubBtn');
  await has('#toastText', '订单与订阅状态已刷新');
  pass('收款码没加载出来时爱发电照样能付，写明「没加载出来」可单独重试；全部成功才说「已刷新」');

  await click('.ai-pay-method.wechat');
  await visible('#aiActiveOrderPanel');
  await page.waitForTimeout(600);
  const shown = await page.evaluate(() => {
    const view = document.querySelector('#aiSubBody').getBoundingClientRect();
    const el = document.querySelector('#aiActiveOrderPanel [data-pay-primary]').getBoundingClientRect();
    return el.top >= view.top && el.bottom <= view.bottom;
  });
  assert.ok(shown);
  await fill('#aiPayerNoteInput', '小叶的微信');
  await page.evaluate(() => renderAiSubBody());
  assert.equal(await get('#aiPayerNoteInput').inputValue(), '小叶的微信');
  pass('360×760 下单后付款动作完整露在屏幕里；重画页面后付款昵称还在');

  await page.evaluate(() => { window.rejectCopy = true; });
  await click('[data-copy-amount]');
  await visible('.copy-fallback');
  assert.equal(await get('.copy-fallback-input').inputValue(), '7.93');
  assert.equal(await page.evaluate(() => window.fakeClipboard), undefined);
  await page.evaluate(() => { window.rejectCopy = false; });
  await click('[data-copy-amount]');
  await has('#toastText', '已复制精确金额 7.93');
  assert.equal(await page.evaluate(() => window.fakeClipboard), '7.93');
  pass('复制金额：被拒时不说「已复制」，旁边摆出选好的金额；成功才提示已复制');

  await click('#aiActiveOrderPanel [data-cancel-order]');
  await idle('#aiActiveOrderPanel');
  assert.equal(await page.evaluate(() => ui.ai.payerNote), null);
  await click('.ai-pay-method.afdian');
  await visible('[data-open-afdian]');
  await page.evaluate(() => {
    window.rejectCopy = true;
    window.opened = [];
    window.open = (url) => { window.opened.push(url); return null; };
  });
  await click('[data-open-afdian]');
  await visible('.copy-fallback');
  assert.equal(await get('.copy-fallback-input').inputValue(), '123456');
  assert.equal(await page.evaluate(() => window.opened.length), 0);
  await has('[data-open-afdian]', '我记下订单号了');
  await click('[data-open-afdian]');
  assert.equal(await page.evaluate(() => window.opened.length), 1);
  pass('爱发电：订单号复制不了就先不跳走，把订单号摆出来；记下后再点才打开爱发电');
  await close();
}

// 第 15、22 项：重新生成失败或中途停下都留着原来的回答；首字前停止的问题不带进下一轮
async function AIKeep() {
  const { page, click, fill, visible, idle, has, get, close } = await fixture();
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  await click('#openAiFishTopBtn');
  await visible('#aiChatSheet.open');
  const send = async (text, n) => {
    await fill('#aiChatInput', text);
    await click('#aiSendBtn');
    await page.waitForFunction(n => mockAI.requests.length === n, n);
  };
  const asked = (i) => page.evaluate(i => mockAI.requests[i].messages.map(m => m.content), i);
  await send('第一个问题', 1);
  await click('#aiStopBtn');
  await has('#aiChatBody', '接着提问不会带上这个问题');
  await send('第二个问题', 2);
  assert.deepEqual(await asked(1), ['第二个问题']);
  await page.evaluate(() => { mockAI.headers(); mockAI.write('原来的回答', true); });
  await idle('#aiStopBtn');
  await has('#aiChatBody', '原来的回答');
  pass('第一个字出来前停止：下一个问题单独发出，不连着没答的问题');

  await click('[data-ai-regen]');
  await page.waitForFunction(() => mockAI.requests.length === 3);
  assert.deepEqual(await asked(2), ['第二个问题']);
  await page.evaluate(() => mockAI.headers(400));
  await has('#toastText', '已保留原来的回答');
  await has('#aiChatBody', '原来的回答');
  assert.ok(!(await get('#aiChatBody').innerText()).includes('没有收到回复'));
  await click('[data-ai-regen]');
  await page.waitForFunction(() => mockAI.requests.length === 4);
  await page.evaluate(() => { mockAI.headers(); mockAI.write('新回答写到一半'); });
  await has('#aiChatBody', '新回答写到一半');
  await click('#aiChatSheet [data-close-sheet]');
  await idle('#aiChatSheet.open');
  await click('#openAiFishTopBtn');
  await has('#aiChatBody', '原来的回答');
  assert.ok(!(await get('#aiChatBody').innerText()).includes('新回答写到一半'));
  const stored = await page.evaluate(() => localStorage.getItem(getAiSessionsKey()));
  assert.ok(stored.includes('原来的回答') && !stored.includes('previous'));
  await click('[data-ai-regen]');
  await page.waitForFunction(() => mockAI.requests.length === 5);
  await page.evaluate(() => { mockAI.headers(); mockAI.write('更好的回答', true); });
  await idle('#aiStopBtn');
  await has('#aiChatBody', '更好的回答');
  assert.ok(!(await get('#aiChatBody').innerText()).includes('原来的回答'));
  pass('重新生成：失败、写到一半离开再回来，都还是原来的回答；新回答完整收到才替换');
  await close();
}

// 第 14 项：安卓、iPhone 安装包、网页各走各的更新路，iPhone 不给 APK，强制更新也有出口
async function UpdatePlatform() {
  const { page, get, click, visible, has, capture, close } = await fixture();
  await visible('#feedList .post-card');
  const platform = nativePlatform || 'web';
  await page.evaluate(() => {
    const rel = { latestVersion: '9.9.9', minVersion: '9.9.0', forceUpdate: true, notes: '测试更新' };
    ui.latestRelease = rel;
    window.opened = [];
    window.open = (url) => { window.opened.push(url); return null; };
    openUpdateModal(rel);
  });
  await visible('#updateModal');
  const want = { android: '下载最新安卓安装包', ios: '去下载 iPhone 新版', web: '刷新到最新版' }[platform];
  assert.equal((await get('#updateNowBtn').textContent()).trim(), want);
  assert.ok(await get('#updateLaterBtn').isHidden());
  await capture('update-' + platform);
  if (platform === 'ios') {
    await visible('#updateWebBtn');
    await has('#updateModalHint', 'AltStore');
    await click('#updateNowBtn');
    const [url] = await page.evaluate(() => window.opened);
    assert.match(url, /\/releases\/latest$/);
    await visible('#updateModal');
    await click('#updateWebBtn');
    assert.equal(await page.evaluate(() => window.opened[1]), 'https://campus-wall-mobile.edgeone.dev/app.html');
  } else {
    assert.ok(await get('#updateWebBtn').isHidden());
    if (platform === 'android') {
      await click('#updateNowBtn');
      assert.match(await page.evaluate(() => window.opened[0]), /\.apk$/);
    }
  }
  pass(`${platform}：强制更新的按钮写「${want}」，走这个平台自己的更新方式`);
  await close();
}

// 第 23 项：登录后回到原来那一步但不替你提交；换手机号 / 邮箱时昵称、年级不用重填
async function LoginResume() {
  const { page, state, get, click, fill, visible, idle, has, close } = await fixture({ guest: true });
  await visible('#authSheet.open');
  await fill('#authNickInput', '晚风');
  await fill('#authCollegeInput', '八年级 · 3班');
  await fill('#authPassInput', 'secret123');
  await click('[data-auth-channel=email]');
  assert.equal(await get('#authNickInput').inputValue(), '晚风');
  assert.equal(await get('#authCollegeInput').inputValue(), '八年级 · 3班');
  assert.equal(await get('#authPassInput').inputValue(), '');
  pass('注册时换成邮箱：昵称和年级留着，密码不留');
  await click('#authSkipBtn');
  await idle('#authSheet.open');
  await page.evaluate(() => hideForegroundBanner());
  await click('#openComposeFab');
  await visible('#authSheet.open');
  await has('#authSheetBody', '登录后回到刚才的「发布校园动态」');
  await click('[data-auth-channel=phone]');
  await fill('#authAccountInput', '13800138000');
  await fill('#authPassInput', 'abcdef');
  await click('#authSubmitBtn');
  await visible('#composeSheet.open');
  assert.equal(state.writes.length, 0);
  pass('游客点「+」：登录后直接回到发帖页，什么都不替你发');
  await close();

  const g = await fixture({ guest: true });
  await g.visible('#authSheet.open');
  await g.click('#authSkipBtn');
  await g.idle('#authSheet.open');
  await g.page.evaluate(() => hideForegroundBanner());
  await g.click('#openAiFishTopBtn');
  await g.visible('#aiChatSheet.open');
  await g.fill('#aiChatInput', '帮我想个班会主题');
  await g.click('#aiSendBtn');
  await g.visible('#authSheet.open');
  await g.click('[data-auth-channel=phone]');
  await g.fill('#authAccountInput', '13800138000');
  await g.fill('#authPassInput', 'abcdef');
  await g.click('#authSubmitBtn');
  await g.visible('#aiChatSheet.open');
  assert.equal(await g.get('#aiChatInput').inputValue(), '帮我想个班会主题');
  await g.page.waitForTimeout(300);
  assert.equal(await g.page.evaluate(() => mockAI.requests.length), 0);
  pass('在大肥鱼里没登录就发送：登录后退回对话，写好的问题还在输入框里，没有自动发出');
  await g.close();
}

// v2.13 邀请同学送大肥鱼体验卡：数据库由 Codex 写（tests/backend/invites.test.mjs），这里测页面
const inviteCode = 'K7M2P9QX4R8T3VWB';
const inviteDash = (over = {}) => ({
  ready: true, code: inviteCode, earned: 1, pending: 2, completed: 1, full: 0, muted: 0,
  lifetime_limit: 3, waiting: [{ label: '同学**23' }, { label: '同学**07' }], ...over,
});
const trialCard = (over = {}) => ({
  id: 'eeeeeeee-eeee-4eee-aeee-000000000001', days: 3, tokens: 500000, remaining_tokens: 500000,
  state: 'ready', expires_at: null, ...over,
});
const freeWeek = { remaining_tokens: 80000, limit_tokens: 100000, used_tokens: 20000, is_sub: false, period: 'week', enabled: true };

async function Invite() {
  // 1. 官网邀请页：显示邀请人昵称，按钮带着邀请码进 App 注册
  const g = await fixture({ guest: true, invite: { preview: { nickname: '小叶' }, bind: { ok: true, state: 'bound' } } });
  await g.page.goto(origin + '/index.html?invite=' + inviteCode.toLowerCase(), { waitUntil: 'domcontentloaded' });
  await g.visible('#inviteLanding');
  await g.has('#inviteNickname', '小叶');
  assert.equal(await g.get('#inviteJoin').getAttribute('href'), 'app.html?invite=' + inviteCode);
  assert.equal(await g.page.title(), '一封校园邀请函 · 纸飞机');
  await g.capture('invite-landing');
  pass('官网邀请页：写明「小叶 邀请你加入纸飞机」，「注册纸飞机账号」带着邀请码进 App');

  // 2. 进 App 注册：注册页写明收到邀请，注册成功后用新账号绑定这个码
  await g.click('#inviteJoin');
  await g.visible('#authSheet.open');
  await g.has('#authSheetBody', '收到同学的邀请');
  assert.ok(!(await g.page.url()).includes('invite='), '地址栏去掉邀请码');
  await g.capture('invite-register');
  await g.fill('#authNickInput', '新同学');
  await g.click('[data-auth-channel=phone]');
  await g.fill('#authAccountInput', '13900139000');
  await g.fill('#authPassInput', 'abcdef');
  await g.click('#authSubmitBtn');
  await g.page.waitForFunction(() => document.querySelector('#authSheet.open') === null);
  await g.page.waitForTimeout(400);
  const state = g.state;
  assert.equal(state.binds?.length, 1, '注册后绑定一次');
  assert.equal(state.binds[0].p_code, inviteCode);
  assert.equal(state.binds[0].auth, 'Bearer newcomer-token', '用新注册的账号绑定');
  assert.equal(await g.page.evaluate(() => localStorage.getItem('campus_invite_intent_v1')), null);
  await g.click('[data-tab=profile]');
  await g.has('#inviteNotice', '已接受邀请');
  pass('从邀请链接注册：用新账号绑定一次，暂存的邀请码随即清掉，「我的」页写明已接受邀请');
  await g.close();

  // 链接失效：照常注册，只在「我的」页写一句不算邀请
  const bad = await fixture({ guest: true, invite: { bind: { ok: false, state: 'invalid' } } });
  await bad.page.goto(origin + '/app.html?invite=' + inviteCode, { waitUntil: 'domcontentloaded' });
  await bad.visible('#authSheet.open');
  await bad.click('[data-auth-channel=phone]');
  await bad.fill('#authAccountInput', '13900139000');
  await bad.fill('#authPassInput', 'abcdef');
  await bad.click('#authSubmitBtn');
  await bad.page.waitForFunction(() => document.querySelector('#authSheet.open') === null);
  await bad.click('[data-tab=profile]');
  await bad.has('#inviteNotice', '邀请链接已失效，这次注册不算邀请');
  pass('邀请链接失效：注册照常完成，「我的」页只写一句「这次注册不算邀请」');
  await bad.close();

  // 3. 「我的」页邀请卡片：进度、复制链接、邀请海报、满额
  const { page, state: st, get, click, visible, has, capture, close } = await fixture({
    invite: { dashboard: inviteDash() },
  });
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  await click('[data-tab=profile]');
  await has('#inviteProfile', '累计已得 1 / 3 张（每号限 3 次）');
  await has('#inviteProfile', '1 人已发言 · 2 人待发言');
  assert.equal(await get('#inviteLog').isHidden(), true);
  await click('[data-invite=details]');
  await has('#inviteLog', '同学**23');
  assert.equal(await get('[data-invite=details]').getAttribute('aria-expanded'), 'true');
  await capture('invite-profile');
  await click('[data-invite=copy]');
  await page.waitForFunction(() => window.fakeClipboard);
  assert.equal(await page.evaluate(() => window.fakeClipboard), 'https://campus-wall-mobile.edgeone.dev/?invite=' + inviteCode);
  await has('#toastText', '邀请链接已复制');
  pass('邀请卡显示累计获得数量，昵称打码，复制公开网址的邀请链接');

  await click('[data-invite=poster]');
  await visible('#shareCardSheet.open');
  await has('#shareCardSheet .sheet-title', '邀请海报');
  await visible('#shareCardSheetBody .share-card-img');
  await capture('invite-poster');
  await page.evaluate(() => closeAllSheets());
  pass('生成邀请海报：沿用分享图的出图和保存按钮');

  st.invite.dashboard = inviteDash({ earned: 3, full: 1 });
  await click('[data-invite=refresh]');
  await has('#inviteProfile', '本账号 3 张邀请体验卡已全部领满（终身限 3 次）');
  await click('[data-invite=details]');
  await has('#inviteLog', '超出终身 3 张上限未发卡 1 张，不会补发');
  await has('#inviteLog', '领满后不再按月刷新');
  pass('v2.17 终身 3 张领满，显示未发卡数量，说明不再按月刷新');

  // 4. 卡包：领到的卡手动启用才计时
  st.aiStatus = { ...freeWeek };
  st.invite.wallet = { cards: [trialCard()], is_sub: false, enabled: true, period: 'week' };
  st.invite.activate = { ok: true, state: 'active', expires_at: new Date(Date.now() + 72 * 3600e3).toISOString() };
  await click('[data-invite=wallet]');
  await visible('#aiSubSheet.open');
  await has('#trialWallet', '1 张待使用');
  await has('#trialWallet', '合计 50 万 tok');
  await capture('invite-wallet');
  await click('[data-use-trial]');
  await has('#campusConfirmDetail', '72 小时');
  await click('.campus-confirm [value=accept]');
  await has('#trialWallet', '体验卡已启用');
  assert.deepEqual(st.activations, [{ p_card: trialCard().id }]);
  await has('#trialWallet', '使用中');
  pass('卡包：点「使用 3 天体验卡」先确认，启用的就是确认的那一张，启用后显示使用中');
  await page.evaluate(() => closeAllSheets());
  await close();

  // 订阅中的同学：按钮不可用并写明原因
  const sub = await fixture({ invite: { wallet: { cards: [trialCard()], is_sub: true, enabled: true, period: 'day' } } });
  await sub.visible('#feedList .post-card');
  await sub.page.evaluate(() => openAiSubSheet());
  await sub.has('#trialWallet', '订阅到期后再用');
  assert.equal(await sub.get('[data-use-trial]').isDisabled(), true);
  pass('付费订阅有效期内：体验卡按钮不可用，写明「订阅到期后再用」');
  await sub.close();

  // 5. 大肥鱼页顶部：用卡时显示卡里剩多少和到期时间
  const t = await fixture({
    aiStatus: { remaining_tokens: 320000, limit_tokens: 500000, used_tokens: 180000, is_sub: false, period: 'trial',
      trial_expires_at: '2026-12-16T12:00:00Z', enabled: true },
  });
  await t.visible('#feedList .post-card');
  await t.page.evaluate(() => hideForegroundBanner());
  await t.click('#openAiFishTopBtn');
  await t.visible('#aiChatSheet.open');
  await t.has('.ai-quota-label', '体验卡剩');
  await t.has('.ai-quota-label', '320,000 tok');
  await t.has('#aiChatSheet', '12/16 20:00 到期（北京时间）');
  pass('大肥鱼页顶部：用卡期间显示「体验卡剩 320,000 tok」和到期时间');
  const reply = async (n, quota) => {
    await t.fill('#aiChatInput', '第' + n + '个问题');
    await t.click('#aiSendBtn');
    await t.page.waitForFunction(n => mockAI.requests.length === n, n);
    await t.page.evaluate(q => { mockAI.headers(); mockAI.write('好的'); mockAI.quota(q); mockAI.write('', true); }, quota);
    await t.idle('#aiStopBtn');
  };
  const settled = { ok: true, period: 'trial', limit_tokens: 500000, is_sub: false };
  // 服务器上的额度晚 1.5 秒才读回来：这之间顶部用的是回复结束时的结算结果
  t.state.aiStatusDelay = 1500;
  t.state.aiStatus = { ...t.state.aiStatus, used_tokens: 181000, remaining_tokens: 319000 };
  await reply(1, { ...settled, used_tokens: 181000, remaining_tokens: 319000 });
  await t.has('.ai-quota-label', '319,000 tok');
  assert.ok((await t.get('#aiChatSheet').innerText()).includes('12/16 20:00 到期（北京时间）'), '读回额度之前到期时间也在');
  await t.page.waitForTimeout(1600);
  t.state.aiStatus = { ...freeWeek };
  await reply(2, { ...settled, used_tokens: 500000, remaining_tokens: 0 });
  await t.has('.ai-quota-label', '免费额度 · 本周剩');
  pass('用卡聊天：答完一句余额马上跟着变、到期时间一直在；卡用完后换回「免费额度 · 本周剩」');
  await t.close();

  // 6. 线上还没执行迁移：不出现邀请卡和卡包，也不报错
  const old = await fixture();
  await old.visible('#feedList .post-card');
  await old.page.evaluate(() => hideForegroundBanner());
  await old.click('[data-tab=profile]');
  await old.page.waitForTimeout(500);
  assert.equal((await old.get('#inviteProfile').innerText()).trim(), '');
  await old.page.evaluate(() => openAiSubSheet());
  await old.visible('#aiSubSheet.open');
  await old.page.waitForTimeout(400);
  assert.equal(await old.page.locator('#trialWallet').count(), 0);
  pass('数据库还没加邀请：「我的」页不出现邀请卡，订阅页不出现卡包，其他照常');
  await old.close();
}

async function InviteAdmin() {
  const people = { items: [{ id: me, nickname: '小叶', total: 4, issued: 3, full_count: 1, muted: 0, waiting: 0 }], has_more: false };
  const cards = { cards: [trialCard({ issued_at: '2026-12-13T02:00:00Z' })] };
  const { page, state, click, visible, has, capture, close } = await fixture({ admin: true, invite: { admin: people, adminCards: cards } });
  await visible('#adminApp:not(.hidden)');
  await click('[data-panel=aipay]');
  await visible('#inviteAdmin');
  await has('#inviteAdminList', '小叶');
  await has('#inviteAdminList', '满额未发');
  await click('[data-invite-cards="0"]');
  await has('#inviteCardList0', '待使用 · 3 天体验卡');
  await capture('invite-admin');
  await click('[data-invite-revoke="0"]');
  await has('#campusConfirmDetail', '作废后这张卡剩下的额度立即失效');
  await click('.campus-confirm [value=cancel]');
  assert.equal(state.revokes, undefined, '取消不作废');
  await click('[data-invite-revoke="0"]');
  await click('.campus-confirm [value=accept]');
  await has('#inviteAdminStatus', '体验卡已作废');
  await has('#inviteCardList0', '已作废');
  assert.deepEqual(state.revokes, [{ p_card: trialCard().id }]);
  pass('后台「订单与AI」：按邀请人看邀请数、已发卡、满额未发；作废卡先确认，取消不动');
  await close();
}

// v2.13 大肥鱼兑换码（订阅页输入框 + 后台批量生成）
async function Redeem() {
  const { page, state, get, click, fill, visible, has, capture, close } = await fixture({
    aiStatus: { ...freeWeek },
    redeem: {
      ABCDEFGHJKLM: { ok: true, state: 'ok', days: 3, expires_at: '2026-12-17T04:00:00Z' },
      TOOMANYTRIES: { ok: false, state: 'throttled' },
      USEDCODEUSED: { ok: false, state: 'used' },
    },
  });
  await visible('#feedList .post-card');
  await page.evaluate(() => openAiSubSheet());
  await visible('#redeemInput');
  assert.equal(await get('#redeemSubmit').isDisabled(), true, '没填满 12 位不能点');
  await page.locator('#redeemInput').pressSequentially(' abcd efgh-jkl');
  assert.equal(await get('#redeemInput').inputValue(), 'ABCD-EFGH-JKL');
  assert.equal(await get('#redeemSubmit').isDisabled(), true);
  await page.evaluate(() => renderAiSubBody());
  assert.equal(await get('#redeemInput').inputValue(), 'ABCD-EFGH-JKL', '重画订阅页后输入还在');
  pass('兑换码输入：自动转大写、去空格、4 位一组加横线；没填满 12 位按钮不可用；重画页面输入不丢');

  await fill('#redeemInput', 'zzzz zzzz zzzz');
  await click('#redeemSubmit');
  await has('#redeemNote', '没有这个兑换码，请检查是否输错字符');
  assert.equal(await page.locator('#redeemNote .redeem-mark').count(), 1, '报错不只靠颜色');
  assert.equal(await get('#redeemInput').inputValue(), 'ZZZZ-ZZZZ-ZZZZ', '输错的码留着方便改');
  await capture('redeem-error');
  await page.locator('#redeemInput').press('End');
  await page.locator('#redeemInput').press('Backspace');
  await has('#redeemNote', '12 位字母和数字');
  for (const [code, text] of [['TOOMANYTRIES', '试错太多次，1 小时后再试'], ['USEDCODEUSED', '你已经用过这个兑换码了']]) {
    await fill('#redeemInput', code);
    await click('#redeemSubmit');
    await has('#redeemNote', text);
  }
  pass('兑换失败：原因写在输入框下面（不存在 / 用过 / 试错太多次），带感叹号；改码后提示复原');

  state.aiStatus = { remaining_tokens: 1000000, limit_tokens: 1000000, used_tokens: 0, is_sub: true, period: 'day',
    expires_at: '2026-12-17T04:00:00Z', enabled: true };
  await fill('#redeemInput', 'abcd-efgh-jklm');
  await click('#redeemSubmit');
  await has('#redeemNote', '已开通到12月17日');
  assert.equal(await get('#redeemInput').inputValue(), '');
  assert.deepEqual(state.redeemCalls.at(-1), { p_code: 'ABCDEFGHJKLM' }, '发给服务端的是去掉横线的 12 位');
  await has('#aiSubBody', '已开通体验订阅 · 今日剩 100万 tok');
  await capture('redeem-ok');
  pass('兑换成功：输入框下面写「已开通到 12 月 17 日」，订阅状态跟着刷新成已开通');

  const calls = state.redeemCalls.length;
  state.redeem.fail = true;
  await fill('#redeemInput', 'ABCDEFGHJKLM');
  await click('#redeemSubmit');
  await has('#redeemNote', '没确认兑换结果');
  assert.equal(state.redeemCalls.length, calls + 1, '断网不自动重发，免得第二次说「已用过」');
  pass('断网：不自动重发，提示先刷新看有没有开通');
  await close();

  const old = await fixture();
  await old.visible('#feedList .post-card');
  await old.page.evaluate(() => openAiSubSheet());
  await old.fill('#redeemInput', 'ABCDEFGHJKLM');
  await old.click('#redeemSubmit');
  await old.has('#redeemNote', '兑换码还没开放');
  pass('数据库还没加兑换码：提示还没开放，不报错');
  await old.close();
}

async function RedeemAdmin() {
  const items = [{ code: 'OLDCODEAAAAA', days: 7, max_uses: 5, used_count: 2, note: '老师活动', active: true, created_at: '2026-12-13T02:00:00Z' }];
  const { page, state, get, click, fill, visible, has, capture, close } = await fixture({ admin: true, redeemAdmin: { items } });
  await visible('#adminApp:not(.hidden)');
  await click('[data-panel=aipay]');
  await visible('#redeemAdmin');
  await has('#redeemList', 'OLDC-ODEA-AAAA');
  await has('#redeemList', '7 天 · 已用 2 / 5 · 老师活动');
  await fill('#redeemCount', '3');
  await page.selectOption('#redeemDays', '1');
  await fill('#redeemUses', '20');
  await fill('#redeemNoteInput', 'QQ 群 12 月');
  await click('#redeemCreateBtn');
  await visible('#redeemMade');
  await has('#redeemMade', '已生成 3 个 1 天兑换码（每个可用 20 次）');
  assert.deepEqual(state.redeemCreates, [{ p_count: 3, p_days: 1, p_max_uses: 20, p_note: 'QQ 群 12 月' }]);
  await click('#redeemCopyAll');
  await has('#redeemCopyAll', '已复制');
  assert.equal(await page.evaluate(() => window.fakeClipboard), 'NEWC-DEAM-NPQR\nNEWC-DEBM-NPQR\nNEWC-DECM-NPQR');
  await has('#redeemList', 'NEWC-DEAM-NPQR');
  await capture('redeem-admin');
  pass('后台生成兑换码：填数量、天数、次数、备注；生成后一键复制全部（一行一个），列表马上出现');

  await click('[data-redeem-toggle=OLDCODEAAAAA]');
  await has('#redeemAdminStatus', '已停用');
  await has('[data-code=OLDCODEAAAAA]', '重新启用');
  await click('[data-redeem-toggle=OLDCODEAAAAA]');
  await has('#redeemAdminStatus', '已重新启用');
  assert.deepEqual(state.redeemToggles, [{ p_code: 'OLDCODEAAAAA', p_active: false }, { p_code: 'OLDCODEAAAAA', p_active: true }]);
  await fill('#redeemCount', '60');
  await click('#redeemCreateBtn');
  await has('#redeemAdminStatus', '数量填 1 到 50 之间的整数');
  assert.equal(state.redeemCreates.length, 1);
  pass('后台停用 / 重新启用兑换码；数量超出范围直接说明，不发请求');
  await close();
}

// v2.13 禁言：输入区上方直接说明，发送按钮不可用；服务端拒绝后马上补上提示
async function Mute() {
  const soon = new Date(Date.now() + 26 * 3600e3);
  const { page, state, get, click, fill, visible, idle, has, capture, close } = await fixture({
    mute: { muted: true, until: soon.toISOString(), reason: '多次发布广告', banned: false },
  });
  await visible('#feedList .post-card');
  const bj = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(soon).reduce((o, p) => ({ ...o, [p.type]: p.value }), {});
  const when = `${bj.month}月${bj.day}日 ${Number(bj.hour)}点`;
  await page.evaluate(() => openComposeSheet('study'));
  await has('#composeSheet .mute-banner', `你被禁言到${when}，原因：多次发布广告`);
  assert.equal(await get('#submitPostBtn').isDisabled(), true);
  assert.equal(await page.locator('#composeSheet .mute-banner .mute-mark').count(), 1, '不只靠颜色');
  await fill('#composeText', '想发个广告');
  await page.evaluate(() => submitNewPost());
  assert.equal(state.writes.length, 0, '没发请求');
  await capture('mute-compose');
  pass('被禁言：打开发帖时正文上方写明禁言到几点、原因，发布按钮不可用，草稿照样能写');

  await page.evaluate(() => closeAllSheets());
  await page.evaluate((id) => openDetailSheet(id), postId);
  await has('#detailSheet .mute-banner', '原因：多次发布广告');
  assert.equal(await get('#commentForm .send-circle-btn').isDisabled(), true);
  await fill('#commentInput', '顶');
  await page.locator('#commentInput').press('Enter');
  await page.waitForTimeout(300);
  assert.equal((state.commentWrites || []).length, 0);
  await page.evaluate(() => closeAllSheets());
  await click('[data-tab="messages"]');
  await click('[data-open-chat]');
  await visible('#chatSheet.open');
  await has('#chatSheet .mute-banner', '期间不能发帖、评论和私信');
  assert.equal(await get('#chatForm .send-circle-btn').isDisabled(), true);
  assert.equal(await page.locator('#quickReplyBar button:enabled').count(), 0, '快捷回复也停用');
  await fill('#chatInput', '在吗');
  await page.locator('#chatInput').press('Enter');
  await page.waitForTimeout(300);
  assert.equal(state.deliveries.length, 0);
  await capture('mute-chat');
  pass('被禁言：评论框、私信框上方同样提示，回车和快捷回复都发不出去');

  // 到点自动恢复：不用重开页面
  await page.evaluate(() => { ui.mute.data.until = new Date(Date.now() + 600).toISOString(); applyMuteState(); });
  await idle('#chatSheet .mute-banner');
  assert.equal(await get('#chatForm .send-circle-btn').isDisabled(), false);
  assert.equal(await page.locator('#quickReplyBar button:disabled').count(), 0);
  pass('禁言到点后提示自动消失，发送按钮恢复');
  await close();

  // 打开时还没被禁言，发布时被服务端拒绝：提示条马上补上，按钮不再显示「重试」
  const late = await fixture({ mute: { muted: false } });
  await late.visible('#feedList .post-card');
  await late.page.evaluate(() => openComposeSheet('study'));
  await late.idle('#composeSheet .mute-banner');
  late.state.mute = { muted: true, until: soon.toISOString(), reason: '刷屏', banned: false };
  late.state.failPost = `你被禁言到${when}，原因：刷屏`;
  await late.fill('#composeText', '再发一条');
  await late.click('#submitPostBtn');
  await late.has('#composeSheet .mute-banner', '原因：刷屏');
  assert.equal(await late.get('#submitPostBtn').isDisabled(), true);
  assert.notEqual(await late.get('#submitPostBtn').textContent(), '重试');
  assert.equal(await late.get('#composeText').inputValue(), '再发一条', '草稿留着');
  pass('发布时才被服务端拒绝：马上补上禁言提示，草稿保留，不提示「重试」');
  await late.close();

  const ban = await fixture({ mute: { muted: true, until: new Date(Date.now() + 3650 * 864e5).toISOString(), reason: '', banned: true } });
  await ban.visible('#feedList .post-card');
  await ban.page.evaluate(() => openComposeSheet('study'));
  await ban.has('#composeSheet .mute-banner', '这个账号已被停用，不能发帖、评论和私信');
  await ban.close();
  const old = await fixture();
  await old.visible('#feedList .post-card');
  await old.page.evaluate(() => openComposeSheet('study'));
  await old.page.waitForTimeout(400);
  assert.equal(await old.page.locator('.mute-banner').count(), 0);
  assert.equal(await old.get('#submitPostBtn').isDisabled(), false);
  pass('封号写明账号已停用；数据库还没加禁言时不出提示、不影响发帖');
  await old.close();
}

async function ModerationAdmin() {
  const anonPost = { ...post('anon-post', 'secret', '匿名吐槽食堂', { hugs: 0 }), author_name: '匿名同学', is_anonymous: true,
    campus_comments: [{ id: 'anon-cmt', author_id: peer, author_name: '匿名同学', is_anonymous: true, content: '同感', created_at: new Date().toISOString() }] };
  const { page, state, get, click, fill, visible, idle, has, capture, close } = await fixture({
    admin: true,
    modLog: [{ id: 1, action: 'mute', target_uid: peer, target_name: '小禾', hours: 24, reason: '刷屏', admin_name: '小叶', created_at: '2026-12-13T02:00:00Z' }],
    posts: [anonPost, ...seed().posts],
    people: [people[0], { ...people[1], muted_until: new Date(Date.now() + 5 * 3600e3).toISOString(), mute_reason: '刷屏' }],
  });
  await visible('#adminApp:not(.hidden)');
  await click('[data-panel=posts]');
  const card = page.locator('#adminPostList .item-card').filter({ hasText: '匿名吐槽食堂' });
  await card.locator('summary', { hasText: '处理匿名作者' }).click();
  assert.equal(state.reveals, undefined, '列表里不批量拉真实作者');
  await card.locator('button', { hasText: '查看真实作者' }).first().click();
  await has('#adminPostList .mod-who', '真实作者：小禾 · 模拟班级');
  assert.deepEqual(state.reveals, [{ p_post: 'anon-post', p_comment: null }]);
  await card.locator('[data-mod-reason]').first().fill('辱骂同学');
  await card.locator('button', { hasText: '禁言 7 天' }).first().click();
  await has('#adminPostList .mod-status', '已禁言到');
  assert.deepEqual(state.mutes[0], { name: 'campus_admin_mute_author', p_post: 'anon-post', p_comment: null, p_hours: 168, p_reason: '辱骂同学' });
  await capture('moderation-post');
  pass('后台匿名帖：点「查看真实作者」才查（每次留痕），按帖子禁言 7 天并写原因');

  await card.locator('button', { hasText: '封号' }).first().click();
  await has('dialog.campus-confirm', '这个账号将不能发帖、评论和私信');
  await click('dialog.campus-confirm [value=cancel]');
  await idle('dialog.campus-confirm');
  assert.equal(state.mutes.length, 1, '取消后不封');
  await card.locator('button', { hasText: '封号' }).first().click();
  await click('dialog.campus-confirm [value=accept]');
  await has('#adminPostList .mod-status', '已封号');
  assert.equal(state.mutes[1].p_hours, 87600);
  await card.locator('summary', { hasText: '处理匿名评论者' }).click();
  await card.locator('.admin-comment-row button', { hasText: '查看真实作者' }).click();
  assert.deepEqual(state.reveals[1], { p_post: 'anon-post', p_comment: 'anon-cmt' });
  pass('封号先弹确认框写明后果，取消就不封；匿名评论也能单独查看作者');

  await click('[data-panel=reports]');
  await visible('#modLog');
  await has('#modLogList', '封号：小禾');
  await has('#modLogList', '查看了匿名评论的真实作者：小禾');
  await has('#modLogList', '禁言 24 小时：小禾，原因：刷屏');
  await click('[data-panel=users]');
  const row = page.locator('#adminUserList .item-card').filter({ hasText: '小禾' });
  assert.match(await row.locator('[data-mute-badge]').textContent(), /^禁言到 /);
  assert.equal(await page.locator('#adminUserList [data-mute-badge]:visible').count(), 1, '没被禁言的不显示');
  await row.locator('summary', { hasText: '解除禁言 / 改禁言' }).click();
  await row.locator('button', { hasText: '解除禁言' }).click();
  await row.locator('.mod-status', { hasText: '已解除禁言' }).waitFor();
  assert.equal(await row.locator('[data-mute-badge]').isHidden(), true);
  await capture('moderation-users');
  assert.deepEqual(state.mutes.at(-1), { name: 'campus_admin_set_mute', p_uid: peer, p_hours: 0, p_reason: '' });
  pass('处理记录按时间倒序列出查看、禁言、封号；用户列表标出禁言中的账号，可以按账号解除');
  await close();

  const old = await fixture({ admin: true });
  await old.visible('#adminApp:not(.hidden)');
  await old.click('[data-panel=posts]');
  await old.visible('#adminPostList .item-card');
  assert.equal(await old.page.locator('.mod-tools').count(), 0);
  assert.equal(await old.get('#modLog').isHidden(), true);
  pass('数据库还没加禁言和溯源：后台不出现处理按钮和处理记录');
  await old.close();
}

// v2.13 每日签到：「我的」页小卡片 + 订阅页积分兑换
async function Checkin() {
  const base = { points: 60, streak: 6, checked_today: false, next_reward: 30, ai_day_cost: 80,
    titles: { sunshine_7d: false, paperplane_star: false } };
  const { page, state, get, click, visible, idle, has, capture, close } = await fixture({ checkin: { ...base } });
  await visible('#feedList .post-card');
  await click('[data-tab=profile]');
  await has('#checkinCard', '已连签 6 天 · 60 积分');
  await has('#checkinCard .checkin-btn', '签到 +30');
  await page.evaluate(() => document.querySelector('#checkinCard').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); await capture('checkin-ready');
  await click('#checkinCard [data-checkin=go]');
  await has('#checkinCard .checkin-note', '签到成功 +30，已连签 7 天。解锁了「晨光」称号，可以在「头像与资料」里装配');
  await has('#checkinTitle', '今天已签到');
  await has('#checkinCard', '已连签 7 天 · 90 积分');
  await has('#checkinCard .checkin-next', '明天 +10');
  assert.equal(await page.locator('#checkinCard button').count(), 0, '签过之后不再给按钮');
  await page.evaluate(() => document.querySelector('#checkinCard').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
  await capture('checkin-done');
  await page.evaluate(() => renderProfile());
  await has('#checkinTitle', '今天已签到');
  assert.equal(state.checkinCalls, 1);
  assert.match(await page.evaluate(() => renderTitleBadge('sunshine_7d')), /晨光 · 连签 7 天/);
  assert.match(await page.evaluate(() => renderTitleBadge('paperplane_star')), /纸飞机之星 · 连签 21 天/);
  pass('签到：「我的」页写明连签天数和积分，第 7 天按钮写 +30；签完写明解锁的称号，按钮换成「明天 +10」');

  await page.evaluate(() => openAiSubSheet());
  await has('.points-box', '你有 90 积分');
  state.pointRedeemFail = true;
  await click('#pointsRedeemBtn');
  await has('#pointsNote', '没确认兑换结果，再点一次就行，不会重复扣积分');
  state.pointRedeemFail = false;
  await click('#pointsRedeemBtn');
  await has('#pointsNote', '已开通到12月16日，还剩 10 积分');
  assert.equal(state.pointRedeems.length, 2);
  assert.equal(state.pointRedeems[0].p_request, state.pointRedeems[1].p_request, '没确认结果前重点用同一个编号');
  assert.equal(await get('#pointsRedeemBtn').isDisabled(), true, '只剩 10 积分');
  await capture('checkin-points');
  pass('积分兑换：80 积分换 1 天；断网后再点用同一个请求编号，服务端不会扣两次；兑换后写明开通到哪天');
  await close();

  const poor = await fixture({ checkin: { ...base, points: 30, streak: 2, next_reward: 10 }, checkinFail: true });
  await poor.visible('#feedList .post-card');
  await poor.page.evaluate(() => openAiSubSheet());
  await poor.has('#pointsNote', '还差 50 积分。每天签到 +10，连签第 7 天 +30');
  assert.equal(await poor.get('#pointsRedeemBtn').isDisabled(), true);
  await poor.page.evaluate(() => closeAllSheets());
  await poor.click('[data-tab=profile]');
  await poor.click('#checkinCard [data-checkin=go]');
  await poor.has('#checkinCard .checkin-note', '没签上，网络恢复后再点一次，不会重复加分');
  assert.equal(await poor.page.locator('#checkinCard .checkin-note .redeem-mark').count(), 1, '报错不只靠颜色');
  assert.equal(await poor.get('#checkinCard [data-checkin=go]').isDisabled(), false, '可以再点');
  pass('积分不够时按钮不可用并写明还差多少；签到失败写明可以再点、不会重复加分');
  await poor.close();

  const calm = await fixture({ checkin: { ...base }, reduced: true });
  await calm.visible('#feedList .post-card');
  await calm.click('[data-tab=profile]');
  await calm.click('#checkinCard [data-checkin=go]');
  await calm.has('#checkinTitle', '今天已签到');
  assert.equal(await calm.page.locator('.mp-ray').count(), 0, '减弱动态效果时不放星光');
  await calm.close();
  const old = await fixture();
  await old.visible('#feedList .post-card');
  await old.click('[data-tab=profile]');
  await old.page.waitForTimeout(400);
  assert.equal(await old.page.locator('#checkinCard .checkin-card').count(), 0);
  await old.page.evaluate(() => openAiSubSheet());
  await old.visible('#redeemInput');
  assert.equal(await old.page.locator('.points-box').count(), 0);
  pass('减弱动态效果时签到不放星光；数据库还没加签到时「我的」页和订阅页都不出现');
  await old.close();
}

// v2.13 发帖多图：最多 6 张，删、拖动和方向键排序，每张单独上传；列表按张数排宫格，大图可以左右切换
async function MultiPhoto() {
  const { page, state, get, click, fill, visible, idle, has, capture, close } = await fixture({ failUpload: true });
  await visible('#feedList .post-card');
  await click('#openComposeFab');
  const files = Array.from({ length: 7 }, (_, i) => ({ name: `p${i}.png`, mimeType: 'image/png', buffer: png }));
  await get('#composeFileInput').setInputFiles(files);
  await has('#composePhotoHint', '已加上 6 张，共 6 张；最多 6 张，多选的 1 张没加上');
  assert.equal(await page.locator('#composePhotoGrid .photo-tile').count(), 6);
  assert.equal(await page.locator('#composePhotoGrid .photo-add').count(), 0, '满 6 张不再给加图');
  assert.equal(await get('.media-picker').isHidden(), true, '有实拍图时不显示内置配图');
  const order = () => page.$$eval('#composePhotoGrid .photo-tile', (els) => els.map((el) => el.dataset.photoKey));
  const first = await order();
  await click('#composePhotoGrid .photo-tile:nth-child(2) .photo-remove');
  await has('#composePhotoHint', '已删除第 2 张，还剩 5 张');
  assert.deepEqual(await order(), [first[0], ...first.slice(2)]);
  assert.equal(await page.locator('#composePhotoGrid .photo-add').count(), 1);
  await has('#composePhotoGrid .photo-add', '还能加 1 张');
  pass('多图：一次选 7 张只加 6 张并说明；删掉一张后焦点落到下一张，「加图」重新出现');

  await page.locator('#composePhotoGrid .photo-tile').first().focus();
  await page.keyboard.press('ArrowRight');
  await has('#composePhotoHint', '已移到第 2 张');
  let now = await order();
  assert.deepEqual(now.slice(0, 2), [first[2], first[0]]);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.photoKey), first[0], '焦点跟着这张走');
  const box = async (n) => page.locator(`#composePhotoGrid .photo-tile:nth-child(${n})`).boundingBox();
  const a = await box(1);
  const b = await box(3);
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await has('#composePhotoHint', '已移到第 3 张');
  assert.deepEqual((await order()).slice(0, 3), [now[1], now[2], now[0]]);
  assert.equal(await page.locator('#composePhotoGrid .photo-tile').count(), 5, '拖完没有误删');
  await capture('multi-photo-compose');
  pass('排序：方向键左右移一格，按住拖到别的位置；第一张标「封面」');

  const finalOrder = await order();
  await fill('#composeText', '社团招新海报');
  await click('#submitPostBtn');
  await has('#submitPostBtn', '重试');
  assert.equal(state.uploads.length, 1, '第一张失败就停');
  state.failUpload = false;
  await click('#submitPostBtn');
  await idle('#composeSheet.open');
  assert.equal(state.writes.length, 1);
  assert.equal(state.writes[0].media_urls.length, 5);
  assert.equal(state.uploads.length, 6, '失败那张重传一次，其余各传一次');
  assert.equal(new Set(state.writes[0].media_urls).size, 5);
  assert.deepEqual(await page.evaluate(() => ui.compose.photos.length), 0, '发完清空');
  // 按排好的顺序上传，发出的地址顺序和上传顺序一致
  state.writes[0].media_urls.forEach((url, i) => assert.ok(url.includes(state.uploads[i + 1].split('/').pop()), `第 ${i + 1} 张顺序对不上`));
  assert.equal(finalOrder.length, 5);
  pass('发布：5 张按排好的顺序依次上传，失败后重试，发出的帖子带 5 张图');
  await close();

  const urls = (n) => Array.from({ length: n }, (_, i) => `${origin}/icons/blue-fat-fish.png?n=${i}`);
  const posts = [
    { ...post('m5', 'study', '五张图', {}), media_urls: urls(5) },
    { ...post('m2', 'study', '两张图', {}), media_urls: urls(2) },
    { ...post('m1', 'study', '一张图', {}), media_urls: urls(1) },
  ];
  const view = await fixture({ posts });
  await view.visible('#feedList .post-card');
  const card = (id) => `#feedList [data-post-id="${id}"]`;
  assert.equal(await view.page.locator(`${card('m5')} .post-media-grid.cols-3 .post-media`).count(), 5);
  assert.equal(await view.page.locator(`${card('m2')} .post-media-grid.cols-2 .post-media`).count(), 2);
  assert.equal(await view.page.locator(`${card('m1')} .post-media-grid`).count(), 0);
  assert.equal(await view.page.locator(`${card('m1')} .post-media`).count(), 1);
  await view.page.locator(`${card('m5')} .post-media`).nth(1).click();
  await view.visible('#lightbox.open #lightboxImg');
  await view.has('#lightboxCount', '2 / 5');
  await view.page.keyboard.press('ArrowRight');
  await view.has('#lightboxCount', '3 / 5');
  await view.click('#lightboxNext');
  await view.has('#lightboxCount', '4 / 5');
  assert.equal(await view.page.locator('#lightbox.open').count(), 1, '点切换键不会关掉预览');
  await view.visible('#lightboxImg');
  assert.ok((await view.page.locator('#lightboxStatus').boundingBox()).width <= 1, '加载好后位置只给读屏软件，不挤在图旁边');
  await view.has('#lightboxStatus', '第 4 张，共 5 张');
  const lb = await view.page.locator('#lightboxImg').boundingBox();
  await view.page.mouse.move(lb.x + lb.width * 0.2, lb.y + lb.height / 2);
  await view.page.mouse.down();
  await view.page.mouse.move(lb.x + lb.width * 0.2 + 120, lb.y + lb.height / 2, { steps: 6 });
  await view.page.mouse.up();
  await view.has('#lightboxCount', '3 / 5');
  await view.capture('multi-photo-lightbox');
  await view.page.keyboard.press('Escape');
  await view.idle('#lightbox.open');
  assert.equal(await view.page.evaluate(() => document.activeElement.getAttribute('aria-label')), '查看第 3 张大图，共 5 张', '关掉后回到正在看的那张');
  pass('列表：1 张大图、2 张两列、5 张三列；大图里方向键、按钮、横滑切换，关掉后焦点回到看的那张');
  await view.close();
}

// v2.13 私信发图：只收 JPG/PNG/WebP；先传到 chat/<我>/<消息编号>.jpg 再发消息，内容是路径；
// 上传失败能重试且路径不变；对方的图签名后显示；会话列表写「[图片]」；图不写进本地存储
async function ChatImage() {
  const peerImg = `chat/${peer}/eeeeeeee-eeee-4eee-aeee-000000000001.jpg`;
  const { page, state, get, click, visible, idle, has, capture, close } = await fixture({ failUpload: true });
  state.messages.push({
    id: 'from-peer-img', sender_id: peer, receiver_id: me, content: peerImg, is_read: true, msg_type: 'image',
    created_at: new Date().toISOString(),
  });
  await visible('#feedList .post-card');
  await click('[data-tab="messages"]');
  await has('.chat-preview', '[图片]');
  await click('[data-open-chat]');
  await visible('#chatSheet.open');
  await visible('[data-chat-msg="from-peer-img"] .bubble-image img');
  assert.deepEqual(state.signed, [peerImg]);
  assert.equal(await page.locator('[data-chat-msg="from-peer-img"]').textContent().then(t => t.includes('chat/')), false, '不把路径当文字显示');
  pass('对方发来的图：签名后显示成缩略图，会话列表写「[图片]」');

  await get('#chatImageInput').setInputFiles({ name: 'a.gif', mimeType: 'image/gif', buffer: png });
  await has('#toastText', '只能发 JPG、PNG 或 WebP');
  assert.equal(state.uploads.length, 0);
  await get('#chatImageInput').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png });
  await visible('.bubble-row.me:last-child .bubble-image img');
  await visible('[data-retry-message]');
  assert.equal(state.uploads.length, 1);
  assert.match(state.uploads[0], new RegExp(`/campus-private-media/chat/${me}/[0-9a-f-]{36}\\.jpg$`));
  assert.equal(state.deliveries.length, 0, '图没传上就不发消息');
  await capture('chat-image-failed');
  state.failUpload = false;
  await click('[data-retry-message]');
  await idle('[data-retry-message]');
  await page.waitForFunction(() => !document.querySelector('#chatSheetBody').textContent.includes('发送中'));
  assert.equal(state.uploads.length, 2);
  assert.equal(state.uploads[1], state.uploads[0], '重试沿用同一个路径');
  assert.equal(state.deliveries.length, 1);
  assert.equal(state.deliveries[0].msg_type, 'image');
  assert.equal(state.deliveries[0].content, state.uploads[0].split('/campus-private-media/')[1]);
  const stored = await page.evaluate(() => JSON.stringify(localStorage));
  assert.equal(stored.includes('data:image'), false, '图片数据不写进本地存储');
  await capture('chat-image-sent');
  pass('发图：不支持的格式直接说明；先显示本地预览，上传失败可重试且路径不变，传上后才发消息');

  state.mute = { muted: true, until: new Date(Date.now() + 3600e3).toISOString(), reason: '刷屏', banned: false };
  await page.evaluate(() => refreshMute(true));
  await visible('#chatSheet .mute-banner');
  assert.equal(await get('#chatImageBtn').isDisabled(), true);
  pass('禁言时图片键和发送键一起停用');
  await close();
}

// 公开助答通过数据库标记识别。网络只走当前 fixture，不调用外部模型。
async function Fish() {
  const bot = '00000000-0000-4000-8000-00000000f157';
  const source = 'c0000000-0000-4000-a000-000000000011';
  const reply = 'c0000000-0000-4000-a000-000000000012';
  const base = post(postId, 'study', '三角形的面积为什么要除以二？');
  const feedback = '把两个完全相同的三角形拼成一个平行四边形。它们的底和高不变，每个三角形正好占一半。';
  base.campus_comments = [
    { id: source, author_id: me, author_name: '小叶', content: '@蓝色大肥鱼 能举个例子吗？', created_at: new Date(Date.now() - 10000).toISOString() },
    { id: reply, author_id: bot, author_name: '蓝色大肥鱼 · AI', content: feedback, created_at: new Date().toISOString(),
      is_ai: true, ai_reply_to: source, parent_id: source, reply_to: source },
  ];
  const fishStatus = { mentions: true, proactive: true, wait_seconds: 600 };
  const { state, page, get, click, fill, visible, idle, has, capture, close } = await fixture({
    posts: [base], mentions: [], fishStatus, width: 375,
  });
  await visible('#feedList .post-card');
  await page.waitForFunction(() => ui.fishStatus?.mentions && ui.threadsReady);
  await page.evaluate(id => { hideForegroundBanner(); openDetailSheet(id); }, postId);
  const row = '#detailSheetBody .is-ai-comment';
  const ask = row + ' [data-fish-reply]';
  const block = row + ' [data-toggle-block]';
  await visible(row + '.is-reply');
  await has(row + ' .comment-reply-to', '回应 小叶：');
  assert.equal(await get(row + ' .ai-comment-pill').textContent(), 'AI 助答');
  assert.equal(await get(block).getAttribute('data-toggle-block'), bot);
  assert.equal(await page.locator(row + ' [data-delete-comment]').count(), 0);
  const hit = async (sel) => {
    await get(sel).click({ trial: true }); // 等入场动画结束，确认真实触点未被遮挡
    const rect = await get(sel).boundingBox();
    assert.ok(rect && rect.height >= 44 && rect.width >= 44, sel + ' 热区过小 ' + JSON.stringify(rect));
  };
  await hit(ask);
  await hit(block);
  for (const dark of [false, true]) {
    await setTheme(page, dark);
    for (const sel of [row + ' .ai-comment-pill', ask, block]) {
      const ratio = await contrastOf(page, sel);
      assert.ok(ratio >= 4.5, sel + ' 对比度 ' + ratio);
    }
    await get(block).scrollIntoViewIfNeeded();
    await capture(dark ? 'fish-answer-dark' : 'fish-answer');
  }
  await setTheme(page, false);
  const flags = await page.evaluate((id) => {
    const p = appState.posts.find(x => x.id === id);
    const [human, ai] = p.comments;
    return [ai.isAi, ai.aiReplyTo, hotHeat({ ...p, comments: [ai] }), hotHeat(p),
      hotHeat({ ...p, comments: [human, human, ai] })];
  }, postId);
  assert.deepEqual(flags, [true, source, base.likes_count, base.likes_count + 2, base.likes_count + 2]);
  pass('公开助答按服务端身份和引用展示，浅深色对比度、44px 热区、去重热度正确');

  await fill('#commentInput', '底是 6 呢？');
  await click(ask);
  await has('#replyChip', '蓝色大肥鱼');
  assert.equal(await get('#commentInput').inputValue(), '@蓝色大肥鱼 底是 6 呢？');
  await click('#cancelReplyBtn');
  assert.equal(await get('#commentInput').inputValue(), '底是 6 呢？');
  await click(ask);
  await click('#commentAnonToggle');
  await idle(ask);
  await idle('#replyChip');
  assert.equal(await get('#commentInput').inputValue(), '底是 6 呢？');
  await fill('#commentInput', '@');
  await visible('#mentionPicker');
  assert.equal(await page.locator('#mentionPicker .ai-comment-pill').count(), 0);
  await click('#commentAnonToggle');
  await visible(ask);
  await fill('#commentInput', '＠大肥鱼');
  await visible('#mentionPicker .ai-comment-pill');
  await capture('fish-mention');
  await click('#mentionPicker [data-mention-pick]');
  assert.equal(await get('#commentInput').inputValue(), '@蓝色大肥鱼 ');
  assert.deepEqual(await page.evaluate(() => commentThreadFields($('#commentInput').value).mentionUids), []);
  assert.equal((state.commentWrites || []).length, 0);
  await page.keyboard.insertText('再举个例子');
  await click('#commentForm .send-circle-btn');
  await page.waitForFunction(() => !$('#commentInput').value);
  assert.equal(state.commentWrites.at(-1).content, '@蓝色大肥鱼 再举个例子');
  assert.equal(state.commentWrites.at(-1).mention_uids, undefined);
  await page.waitForFunction(() => mockAI.wakeups.length > 0);
  assert.deepEqual(await page.evaluate(() => mockAI.wakeups), [{ method: 'POST', flag: '1', body: '{}' }]);
  pass('全角 @ 补全不代发、不占真人名额，点追问保留原文，切匿名移除自动补入的点名');

  const eligible = await page.evaluate((id) => {
    const p = appState.posts.find(x => x.id === id);
    return [{}, { isAnonymous: true }, { type: 'secret' }, { meta: { visibility: 'friends' } },
      { meta: { visibility: 'unknown' } }, { meta: { aiReplies: false } }, { content: '请不要ＡＩ回答' }]
      .map((data) => mentionCandidates({ ...p, ...data }).some((o) => o.isAi));
  }, postId);
  assert.deepEqual(eligible, [true, false, false, false, false, false, false]);
  await click(block);
  await has('#toastText', '已屏蔽 AI');
  await idle(row);
  await hit('#toastAction');
  await click('#toastAction');
  await visible(row);
  assert.deepEqual(state.blocks.map((b) => b.p_enabled), [true, false]);
  await click(block);
  await idle(row);
  await click('#detailSheet [data-close-sheet]');
  await page.waitForFunction(() => !history.state?.l2 && !ui.activeSheet);
  await page.evaluate(async () => { await syncSocialData(true); hideToast(); openSettingsSheet(); });
  const restore = '#settingsSheetBody [data-toggle-block="' + bot + '"]';
  await visible(restore);
  await has('#settingsSheetBody', '蓝色大肥鱼 · AI');
  await hit(restore);
  await click(restore);
  await idle(restore);
  await click('#settingsSheet [data-close-sheet]');
  await page.waitForFunction(() => !history.state?.l2 && !ui.activeSheet && !ui.feedSyncing);
  await page.evaluate((id) => openDetailSheet(id), postId);
  await visible(row);
  assert.deepEqual(state.blocks.map((b) => b.p_enabled), [true, false, true, false]);
  pass('匿名、仅好友、树洞与免打扰帖不推荐 AI，屏蔽立即隐藏，撤销和同步后黑名单恢复都生效');
  await close();
}

// 助答通知：「回复我」先到、帖子评论后到，前后是同一条提醒，已读不会变回未读；AI 没有「查看 TA 的主页」
async function FishNotify() {
  const postId = 'dddddddd-dddd-4ddd-addd-0000000000f1';
  const bot = '00000000-0000-4000-8000-00000000f157';
  const source = 'c0000000-0000-4000-a000-0000000000f1';
  const reply = 'c0000000-0000-4000-a000-0000000000f2';
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const mine = { ...post(postId, 'study', '分数除法怎么理解？'), author_id: me, author_name: '小叶' };
  const sourceRow = { id: source, author_id: me, author_name: '小叶', content: '@蓝色大肥鱼 讲讲思路', created_at: ago(5), parent_id: null, reply_to: null, mention_uids: [] };
  const aiRow = { id: reply, author_id: bot, author_name: '蓝色大肥鱼 · AI', content: '除以一个数等于乘它的倒数。', created_at: ago(1),
    is_ai: true, ai_reply_to: source, parent_id: source, reply_to: source, mention_uids: [] };
  mine.campus_comments = [sourceRow];
  // 「回复我」返回的帖子不带评论列表
  const mentions = [{ id: reply, post_id: postId, kind: 'reply', author_id: bot, author_name: '蓝色大肥鱼 · AI', is_anonymous: false,
    content: aiRow.content, created_at: aiRow.created_at, post: { ...mine, campus_comments: undefined } }];
  const fishStatus = { mentions: true, proactive: false, wait_seconds: 600 };
  const { state, page, visible, close } = await fixture({ posts: [mine], mentions, fishStatus });
  await visible('#feedList .post-card');
  const items = () => page.evaluate((rid) => buildAllNotifications()
    .filter((n) => n.commentId === rid || n.id.endsWith(rid))
    .map((n) => ({ id: n.id, unread: n.unread, actorId: n.actorId })), reply);
  await page.waitForFunction((rid) => buildAllNotifications().some((n) => n.id.endsWith(rid)), reply);
  let got = await items();
  assert.deepEqual(got, [{ id: `cmt_${postId}_${reply}`, unread: true, actorId: '' }], '先从「回复我」到达时就用评论那条的编号');
  await page.evaluate((id) => markNotifRead(id), got[0].id);

  // 帖子同步回来，带上这条 AI 评论：仍是同一条、仍然已读
  state.posts.find((p) => p.id === postId).campus_comments = [sourceRow, aiRow];
  await page.evaluate(async () => { await syncFromCloud(true); await syncSocialData(true); });
  await page.waitForFunction((id) => appState.posts.find((p) => p.id === id)?.comments.some((c) => c.isAi), postId);
  got = await items();
  assert.deepEqual(got, [{ id: `cmt_${postId}_${reply}`, unread: false, actorId: '' }], '帖子评论到了以后不重复提醒');

  // 「回复我」这次没再带回它，只剩评论那条：依旧已读
  state.mentions = [];
  await page.evaluate(async () => { await syncSocialData(true); });
  got = await items();
  assert.deepEqual(got, [{ id: `cmt_${postId}_${reply}`, unread: false, actorId: '' }]);

  // 通知卡片里没有去 AI 主页的按钮
  const html = await page.evaluate((rid) => {
    openNotifDetailSheet(buildAllNotifications().find((x) => x.id.endsWith(rid)));
    return $('#notifDetailSheetBody').innerHTML;
  }, reply);
  assert.ok(html.includes('除以一个数'), '详情里是这条助答');
  assert.ok(!html.includes('data-open-user'), 'AI 通知不出「查看 TA 的主页」');
  await close();
  pass('助答通知：先从「回复我」、后从帖子评论到达都是同一条，已读不回退，没有去 AI 主页的入口');
}

// 断网恢复只同步一次：恢复联网的监听只绑在 events.js，main.js 不再重复绑
async function OnlineOnce() {
  const { page, visible, close } = await fixture({});
  await visible('#feedList .post-card');
  const calls = await page.evaluate(async () => {
    let n = 0;
    const orig = window.syncFromCloud;
    window.syncFromCloud = (...args) => { n += 1; return orig(...args); };
    window.dispatchEvent(new Event('offline'));
    window.dispatchEvent(new Event('online'));
    await new Promise((r) => setTimeout(r, 400));
    window.syncFromCloud = orig;
    return n;
  });
  assert.equal(calls, 1, '恢复联网只同步一次');
  await close();
  pass('断网后恢复联网只整批同步一次');
}

async function FishDraft() {
  const fishStatus = { mentions: true, proactive: true, wait_seconds: 600 };
  const { page, get, click, fill, state, has, visible, idle, capture, close } = await fixture({
    fishStatus, mentions: [], width: 360, height: 740,
  });
  const sw = '#composeAiReplySwitch';
  const text = '长方形的对角线相等，该怎么证明？';
  const open = async () => {
    await visible('#feedList .post-card');
    await page.waitForFunction(() => ui.fishStatus?.proactive);
    await page.evaluate(() => { hideForegroundBanner(); openComposeSheet('study'); });
    await visible('#composeSheet.open');
  };
  await open();
  if (await get('#composeAnonSwitch').getAttribute('aria-checked') === 'true') {
    await click('#composeAnonSwitch');
    await click('[data-anon-confirm=reveal]');
  }
  await visible(sw);
  await has('#composeAiReplyHint', '10 分钟');
  await has('#composeAiReplyHint', '第三方 AI');
  const bounds = await get(sw).boundingBox();
  assert.ok(bounds.width >= 44 && bounds.height >= 44);
  await fill('#composeText', text);
  await get(sw).scrollIntoViewIfNeeded();
  for (const dark of [false, true]) {
    await setTheme(page, dark);
    assert.ok(await contrastOf(page, '#composeAiReplyHint') >= 4.5);
    await capture(dark ? 'fish-opt-in-dark' : 'fish-opt-in');
  }
  await setTheme(page, false);
  await click(sw);
  await has('#composeAiReplyHint', '不会触发');
  await capture('fish-opt-out');
  assert.equal(await get(sw).getAttribute('aria-checked'), 'false');
  await click('#composeAnonSwitch');
  await idle(sw);
  assert.equal(await get('#composeText').inputValue(), text);
  await click('#composeAnonSwitch');
  await click('[data-anon-confirm=reveal]');
  await visible(sw);
  assert.equal(await get(sw).getAttribute('aria-checked'), 'false');
  await click('[data-compose-vis=friends]');
  await idle(sw);
  await click('[data-compose-vis=public]');
  assert.equal(await get(sw).getAttribute('aria-checked'), 'false');
  assert.equal(await get('#composeText').inputValue(), text);
  pass('AI 助答说明与等待时间可读，切换匿名或仅好友不丢正文和免打扰选择');
  await page.reload();
  await open();
  assert.equal(await get(sw).getAttribute('aria-checked'), 'false');
  assert.equal(await get('#composeText').inputValue(), text);
  await click('#submitPostBtn');
  await idle('#composeSheet.open');
  assert.equal(state.writes.length, 1);
  assert.equal(state.writes[0].meta.aiReplies, false);
  assert.equal(state.writes[0].content, text);
  assert.equal(state.writes[0].is_anonymous, false);
  pass('重启恢复草稿，公开实名发帖写入 aiReplies=false');
  await close();
}

// 楼中楼和真人 @。通知不露匿名身份，没装楼中楼的旧库仍可回复。
async function Threads() {
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const top = 'c0000000-0000-4000-a000-000000000001';
  const r1 = 'c0000000-0000-4000-a000-000000000002';
  const r2 = 'c0000000-0000-4000-a000-000000000003';
  const base = post(postId, 'study', '期末复习资料谁有？', {});
  base.campus_comments = [
    { id: top, author_id: peer, author_name: '小禾', content: '我有一份', created_at: ago(5), parent_id: null, reply_to: null, mention_uids: [] },
    { id: r1, author_id: newcomer, author_name: '阿青', content: '能分享吗', created_at: ago(4), parent_id: top, reply_to: top, mention_uids: [] },
    { id: 'c0000000-0000-4000-a000-000000000004', author_id: null, author_name: '匿名同学', is_anonymous: true, content: '路过', created_at: ago(3.5), parent_id: null, reply_to: null, mention_uids: [] },
    { id: r2, author_id: peer, author_name: '小禾', content: '可以呀', created_at: ago(3), parent_id: top, reply_to: r1, mention_uids: [] },
  ];
  const oldId = 'dddddddd-dddd-4ddd-addd-0000000000aa';
  const oldCmt = 'c0000000-0000-4000-a000-0000000000aa';
  const oldPost = { ...post(oldId, 'confess', '很早以前的表白帖', {}), author_id: null, author_name: '匿名同学', is_anonymous: true, created_at: ago(60 * 24 * 9) };
  oldPost.campus_comments = [
    { id: 'c0000000-0000-4000-a000-0000000000ab', author_id: me, author_name: '小叶', content: '加油', created_at: ago(60 * 24 * 8), parent_id: null, reply_to: null, mention_uids: [] },
    { id: oldCmt, author_id: null, author_name: '匿名同学', is_anonymous: true, content: '谢谢你的鼓励', created_at: ago(60), parent_id: 'c0000000-0000-4000-a000-0000000000ab', reply_to: 'c0000000-0000-4000-a000-0000000000ab', mention_uids: [] },
  ];
  const mentions = [{
    id: oldCmt, post_id: oldId, kind: 'reply', author_id: null, author_name: '匿名同学', is_anonymous: true,
    content: '谢谢你的鼓励', created_at: ago(60), post: oldPost,
  }];
  const { page, state, get, click, fill, visible, idle, has, capture, close } = await fixture({ posts: [base], mentions });
  await visible('#feedList .post-card');
  await page.evaluate((id) => openDetailSheet(id), postId);
  await visible('#detailSheet.open');
  const rows = () => page.$$eval('#detailSheetBody [data-comment-row]', (els) => els.map((el) => [el.dataset.commentRow, el.classList.contains('is-reply')]));
  assert.deepEqual(await rows(), [[top, false], [r1, true], [r2, true], ['c0000000-0000-4000-a000-000000000004', false]]);
  await has(`[data-comment-row="${r2}"] .comment-text`, '回复 阿青：可以呀');
  assert.equal(await page.locator(`[data-comment-row="${r1}"] .comment-reply-to`).count(), 0, '直接回复楼主那条不写「回复谁」');
  pass('楼中楼：回复排在所在的楼下面并缩进，回复的回复写明回复谁');

  await click(`[data-reply-comment="${r1}"]`);
  await visible('#replyChip');
  await has('#replyChip', '回复 阿青');
  assert.equal(await get('#commentInput').getAttribute('placeholder'), '回复 阿青…');
  await page.locator('#commentInput').pressSequentially('好的 @');
  await visible('#mentionPicker');
  const names = await page.$$eval('#mentionPicker [role=option]', (els) => els.map((el) => el.textContent.replace('@', '').trim()));
  assert.deepEqual(names.sort(), ['小禾', '阿青'].sort(), '只有实名参与者，没有匿名同学，也没有自己');
  await page.keyboard.type('禾');
  assert.equal(await page.locator('#mentionPicker [role=option]').count(), 1);
  assert.equal(await get('#commentInput').getAttribute('aria-activedescendant'), 'mentionOpt0');
  await page.keyboard.press('Enter');
  await idle('#mentionPicker');
  assert.equal(await get('#commentInput').inputValue(), '好的 @小禾 ');
  assert.equal(await page.locator('#detailSheet.open').count(), 1, '回车选人不会把评论发出去');
  await capture('threads-reply');
  await page.keyboard.type('一起看');
  await click('#commentForm .send-circle-btn');
  await page.waitForFunction(() => document.querySelector('#replyChip')?.hidden);
  const sent = state.commentWrites.at(-1);
  assert.equal(sent.reply_to, r1);
  assert.deepEqual(sent.mention_uids, [peer]);
  assert.equal(sent.parent_id, undefined, '楼层由服务端算，前端不写');
  assert.equal(await get('#commentInput').inputValue(), '');
  pass('点「回复」出现「回复 某某 ×」；打 @ 弹出本帖实名参与者，方向键和回车选人；发出去带上回复对象和 @ 的人');

  await page.locator('#commentInput').fill('');
  await page.locator('#commentInput').pressSequentially('@小禾 @阿青 ');
  await page.evaluate(() => {
    ['小禾', '阿青', '甲', '乙', '丙', '丁'].forEach((n, i) => mentionState.picks.set(n, `00000000-0000-4000-a000-00000000000${i}`));
    document.querySelector('#commentInput').value = '@小禾 @阿青 @甲 @乙 @丙 @丁 都来';
  });
  const before = state.commentWrites.length;
  await click('#commentForm .send-circle-btn');
  await has('#toastText', '一条评论最多 @ 5 个人');
  assert.equal(state.commentWrites.length, before);
  await click(`[data-reply-comment="${top}"]`);
  await click('#cancelReplyBtn');
  await idle('#replyChip');
  pass('超过 5 个 @ 不发并说明；回复可以取消');

  await page.evaluate(() => closeAllSheets());
  await idle('#detailSheet.open');
  await click('[data-tab="messages"]');
  await click('#msgSegment [data-msgtab="notifs"]');
  const card = page.locator(`[data-open-notif="mention_${oldCmt}"]`);
  await card.waitFor();
  assert.ok((await card.textContent()).includes('匿名同学 回复了你'));
  await card.click();
  await visible('#detailSheet.open');
  await has('#detailSheetBody', '很早以前的表白帖');
  await visible(`[data-comment-row="${oldCmt}"].comment-flash`);
  pass('通知：「匿名同学 回复了你」；点开不在列表里的较早帖子，并定位到那条回复');
  await close();

  const legacy = await fixture({ posts: [base] });
  await legacy.visible('#feedList .post-card');
  await legacy.page.evaluate((id) => openDetailSheet(id), postId);
  await legacy.visible('#detailSheet.open');
  await legacy.click(`[data-reply-comment="${r1}"]`);
  assert.equal(await legacy.get('#commentInput').inputValue(), '回复 @阿青：');
  await legacy.page.locator('#commentInput').pressSequentially('@');
  assert.equal(await legacy.page.locator('#mentionPicker').isHidden(), true);
  pass('数据库还没装楼中楼：回复照旧填「回复 @名字：」，不弹 @ 列表');
  await legacy.close();
}

// 第 26 项：官网顶部和下载区是同一个版本号
async function Landing() {
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const { page, state, get, close } = await fixture();
  await page.goto(origin + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);
  assert.equal(await get('#heroVersion').textContent(), 'v' + version);
  assert.ok(!(await get('.hero-kicker').textContent()).includes('v2.9 '));
  state.githubRelease = {
    tag_name: 'v9.8.7',
    assets: [{ name: 'CampusWall-Android.apk', size: 9000000, browser_download_url: 'https://github.com/x/CampusWall-Android.apk' }],
  };
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#heroVersion')?.textContent === 'v9.8.7');
  assert.ok((await get('#apkMeta').textContent()).startsWith('v9.8.7'));
  pass('官网顶部的版本号和下载区一致：先写本次发布的版本，读到最新安装包后两处一起换');
  await close();
}

// 第 17 项附带：分享链接指向的帖子打不开时说明原因
async function DeepLinkMissing() {
  const { page, has, close } = await fixture();
  await page.goto(origin + '/app.html?from=share#no-such-post', { waitUntil: 'domcontentloaded' });
  await has('#toastText', '这条分享的帖子打不开');
  pass('分享链接的帖子已删除或仅好友可见：提示打不开的原因，不再停在首页没反应');
  await close();
}

// v2.16：往前翻、服务器搜索、分享直达、收藏存进账号、我的足迹（js/app/discovery.js）
// 服务端时间带微秒：翻页游标必须原样带回这个字符串，换成毫秒会漏帖或重复
function olderPool(n, { prefix = 'c', base = Date.UTC(2026, 11, 10, 8, 0, 0), text = (i) => `第 ${i + 1} 条动态` } = {}) {
  const p = prefix;
  return Array.from({ length: n }, (_, i) => ({
    ...post(`${p.repeat(8)}-${p.repeat(4)}-4${p.repeat(3)}-a${p.repeat(3)}-${String(i).padStart(12, '0')}`, 'study', text(i)),
    created_at: new Date(base - i * 60000).toISOString().replace('Z', '456+00:00'),
  }));
}
const cardCount = (page, sel = '#feedList') => page.evaluate((s) => document.querySelectorAll(`${s} .post-card`).length, sel);
const waitCards = (page, n, sel = '#feedList') =>
  page.waitForFunction(([s, want]) => document.querySelectorAll(`${s} .post-card`).length === want, [sel, n]);

async function FeedPaging() {
  const pool = olderPool(45);
  const { page, state, get, click, has, capture, close } = await fixture({
    posts: pool,
    discovery: { pool, feedLimit: 20, fail: { campus_feed_page: '模拟失败' } },
    reduced: true,
  });
  await waitCards(page, 20);
  await page.evaluate(() => { scrollViewport.scrollTop = scrollViewport.scrollHeight; });
  // 滑到底自动加载；第一次失败就地说明原因，按钮换成重试
  await has('#feedMore .inline-error', '更早的动态没加载出来：模拟失败');
  await has('#feedMore [data-feed-more]', '重新加载更早的动态');
  assert.equal(await cardCount(page), 20);
  await capture('feed-more-error');
  const btn = await get('#feedMore [data-feed-more]').boundingBox();
  assert.ok(btn.height >= 44);
  await click('#feedMore [data-feed-more]');
  await waitCards(page, 45);
  await has('#feedMore', '已经到最早的一条了');
  await page.evaluate(() => { scrollViewport.scrollTop = scrollViewport.scrollHeight; });
  await capture('feed-more-done');
  assert.ok(await get('#feedMore .inline-error').isHidden());
  const pages = state.discovery.calls.filter((c) => c.name === 'campus_feed_page');
  assert.equal(pages.length, 2);
  assert.deepEqual(pages[1], {
    name: 'campus_feed_page', p_limit: 30, p_scope: 'all', p_before_at: pool[19].created_at, p_before_id: pool[19].id,
  });
  // 往前翻出来的不存进本机缓存；再同步一次，翻出来的更早动态还在，不会被当成已经删除
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('campus_wall_lg_v2')).posts.length), 20);
  assert.ok(await page.evaluate(() => syncFromCloud(true)));
  assert.equal(await cardCount(page), 45);
  await close();

  // 数据库还没执行迁移：滑到底悄悄退回原来的样子，不报错
  const old = await fixture({ posts: olderPool(25), reduced: true });
  await waitCards(old.page, 25);
  await old.page.evaluate(() => { scrollViewport.scrollTop = scrollViewport.scrollHeight; });
  await old.page.waitForFunction(() => discovery.missing);
  assert.ok(await old.get('#feedMore').isHidden());
  assert.equal(await cardCount(old.page), 25);
  pass('首页往前翻：滑到底自动加载更早的动态，游标原样带回服务端时间；失败就地写原因给重试；到底写明；同步后翻出来的还在；旧库悄悄退回');
  await old.close();
}

async function ServerSearch() {
  // 首页一屏放满 20 条，底部不露出来，不会自动往前翻
  const recent = olderPool(20);
  const cups = olderPool(35, { prefix: 'e', base: Date.UTC(2026, 10, 1), text: (i) => `操场捡到水杯 ${i + 1}` });
  const books = olderPool(5, { prefix: 'f', base: Date.UTC(2026, 9, 1), text: (i) => `出旧课本 ${i + 1}` });
  const pool = [...recent, ...cups, ...books];
  const { page, state, click, fill, has, visible, capture, close } = await fixture({
    posts: pool, discovery: { pool, feedLimit: 20 }, reduced: true,
  });
  await waitCards(page, 20);
  await page.evaluate(() => openSearchSheet());
  await visible('#searchSheet.open');
  await fill('#searchInput', '水杯');
  await has('#searchSheetBody', '找到 30 条相关动态');
  await has('#searchSheetBody [data-server-search-more]', '在服务器上继续找更早的');
  await page.evaluate(() => { $('#searchSheetBody').scrollTop = 1e6; });
  await capture('server-search-more');
  await click('#searchSheetBody [data-server-search-more]');
  await has('#searchSheetBody', '找到 35 条相关动态');
  assert.equal(await page.locator('#searchSheetBody [data-server-search-more]').count(), 0);
  const calls = state.discovery.calls.filter((c) => c.name === 'campus_feed_page' && c.p_query);
  assert.deepEqual(calls.map((c) => [c.p_query, c.p_before_id || null]), [['水杯', null], ['水杯', cups[29].id]]);
  // 搜到的更早动态能直接打开，但不进首页时间线
  await click(`#searchSheetBody .post-card[data-post-id="${cups[0].id}"] .post-body`);
  await visible('#detailSheet.open');
  await has('#detailSheet', '操场捡到水杯 1');
  await page.evaluate(() => closeAllSheets());
  assert.equal(await cardCount(page), 20);
  // 服务器搜索出错：就地说明，点「重新搜索服务器」再试
  state.discovery.fail = { campus_feed_page: '模拟失败' };
  await page.evaluate(() => openSearchSheet());
  await fill('#searchInput', '旧课本');
  await has('#searchSheetBody .inline-error', '服务器上的搜索没完成：模拟失败');
  await has('#searchSheetBody', '没有找到包含「旧课本」的同学或动态');
  await click('#searchSheetBody [data-server-search-retry]');
  await has('#searchSheetBody', '找到 5 条相关动态');
  assert.equal(await page.locator('#searchSheetBody .inline-error').count(), 0);
  // 只选了学校范围时，一初、四初的同学也按学校筛（以前只认子华、三彩）
  const names = await page.evaluate(() => {
    social.profiles.push({ id: 'yi-1', nickname: '阿禾一初', college: '第一初中 初二' }, { id: 'zh-1', nickname: '阿禾子华', college: '子华中学 高一' });
    ui.searchScope = { school: 'yichu', type: 'all' };
    ui.searchQuery = '阿禾';
    renderSearchSheet();
    return document.querySelector('#searchSheetBody').textContent;
  });
  assert.ok(names.includes('阿禾一初') && !names.includes('阿禾子华'));
  pass('服务器搜索：关键词去服务器找更早的动态，可继续往前找；结果能打开、不混进首页；出错就地说明能重试；一初四初同学按学校筛');
  await close();
}

async function DeepLinkServer() {
  const older = olderPool(5, { prefix: 'e', base: Date.UTC(2026, 10, 1), text: (i) => `很早以前的旧帖 ${i + 1}` });
  const pool = [...olderPool(20), ...older];
  const { page, has, visible, close } = await fixture({ posts: pool, discovery: { pool, feedLimit: 20 }, reduced: true });
  await page.goto(`${origin}/app.html?from=share#${older[4].id}`, { waitUntil: 'domcontentloaded' });
  await visible('#detailSheet.open');
  await has('#detailSheet', '很早以前的旧帖 5');
  await page.evaluate(() => closeAllSheets());
  assert.equal(await cardCount(page), 20);
  await page.goto(`${origin}/app.html?from=share&n=2#cccccccc-cccc-4ccc-accc-999999999999`, { waitUntil: 'domcontentloaded' });
  await has('#toastText', '这条分享的帖子打不开');
  pass('分享链接直达：比首页最新一批更早的帖子单独向服务器要来打开，要不到再说明原因');
  await close();
}

async function CloudBookmark() {
  const pool = olderPool(3);
  const { page, state, click, has, visible, get, capture, close } = await fixture({
    posts: pool, discovery: { pool, bookmarks: [pool[2].id] }, reduced: true,
  });
  await waitCards(page, 3);
  const mark = (id) => `#feedList .post-card[data-post-id="${id}"] [data-action=bookmark]`;
  // 服务端带回本人的收藏状态
  await page.waitForFunction((sel) => document.querySelector(sel)?.getAttribute('aria-pressed') === 'true', mark(pool[2].id));
  await click(mark(pool[0].id));
  await has('#toastText', '已加入我的收藏');
  await page.waitForFunction(() => !bookmarkJobs.size);
  assert.deepEqual(
    state.discovery.calls.filter((c) => c.name === 'campus_set_bookmark'),
    [{ name: 'campus_set_bookmark', p_post: pool[0].id, p_enabled: true }]
  );
  assert.ok(state.discovery.bookmarks.includes(pool[0].id));
  // 存失败：书签退回原样，提示写明原因
  state.discovery.fail = { campus_set_bookmark: '模拟失败' };
  await click(mark(pool[1].id));
  await has('#toastText', '收藏没有存上：模拟失败');
  await page.waitForFunction((sel) => document.querySelector(sel)?.getAttribute('aria-pressed') === 'false', mark(pool[1].id));
  assert.equal(await page.evaluate((id) => appState.posts.find((p) => p.id === id).bookmarked, pool[1].id), false);
  // 以前存在本机的收藏：服务端第一次带回状态时记下，用户点了才存进账号
  await page.evaluate((id) => {
    const p = appState.posts.find((x) => x.id === id);
    p.bookmarked = true;
    p.bookmarkKnown = false;
  }, pool[1].id);
  assert.ok(await page.evaluate(() => syncFromCloud(true)));
  assert.deepEqual(await page.evaluate(() => appState.legacyBookmarkIds), [pool[1].id]);
  await click('[data-tab=profile]');
  await click('.footprint-entry[data-open-footprints=saved]');
  await visible('#footprintSheet.open');
  await has('#footprintBody', '这台设备上还有 1 条以前的收藏没存进账号');
  await capture('footprint-legacy');
  const btn = await get('[data-footprint-import]').boundingBox();
  assert.ok(btn.height >= 44);
  await click('[data-footprint-import]');
  await has('#footprintBody', '已把 1 条以前的收藏存进账号');
  await waitCards(page, 3, '#footprintBody');
  assert.ok(state.discovery.bookmarks.includes(pool[1].id));
  assert.deepEqual(await page.evaluate(() => appState.legacyBookmarkIds), []);
  await close();

  // 游客：收藏存在账号里以后，点书签先去登录
  const guest = await fixture({ guest: true, posts: pool, discovery: { pool }, reduced: true });
  await guest.visible('#authSheet.open');
  await guest.click('#authSheet [data-close-sheet]');
  await guest.idle('#authSheet.open');
  await waitCards(guest.page, 3);
  await guest.click(mark(pool[0].id));
  await guest.visible('#authSheet.open');
  assert.equal((guest.state.discovery.calls || []).filter((c) => c.name === 'campus_set_bookmark').length, 0);
  pass('收藏存进账号：先在界面上点亮再存，失败退回并写明原因；以前存在本机的收藏由用户点了才存进账号；游客先登录');
  await guest.close();
}

async function Footprints() {
  const pool = olderPool(6);
  [1, 4].forEach((i) => Object.assign(pool[i], { author_id: me, author_name: '小叶', content: `我发的第 ${i} 条` }));
  pool[0].liked = true; // 服务端给本人赞过的帖子带 liked: true
  const { page, state, click, has, visible, get, capture, close } = await fixture({
    posts: pool,
    discovery: { pool, bookmarks: [pool[2].id], scopes: { liked: [pool[0].id], commented: [pool[3].id], reported: [] } },
    reduced: true,
  });
  await waitCards(page, 6);
  await click('[data-tab=profile]');
  const entry = '.footprint-entry[data-open-footprints=mine]';
  await visible(entry);
  const box = await get(entry).boundingBox();
  assert.ok(box.height >= 44);
  assert.ok((await contrastOf(page, entry)) >= 4.5);
  await get(entry).scrollIntoViewIfNeeded();
  await capture('profile-footprint-entry');
  await click(entry);
  await visible('#footprintSheet.open');
  await waitCards(page, 2, '#footprintBody');
  await has('#footprintBody', '我发的第 1 条');
  await has('#footprintBody', '已经到最早的一条了');
  await capture('footprints-mine');
  const show = async (tab, n, text) => {
    await click(`[data-footprint-tab=${tab}]`);
    await page.waitForFunction((t) => document.querySelector(`[data-footprint-tab=${t}]`)?.getAttribute('aria-pressed') === 'true', tab);
    if (n) await waitCards(page, n, '#footprintBody');
    await has('#footprintBody', text);
  };
  await show('saved', 1, '第 3 条动态');
  await show('liked', 1, '第 1 条动态');
  await show('commented', 1, '第 4 条动态');
  await show('reported', 0, '没有举报过的动态。');
  const scopes = state.discovery.calls.filter((c) => c.name === 'campus_feed_page' && c.p_scope !== 'all').map((c) => c.p_scope);
  assert.deepEqual(scopes, ['mine', 'saved', 'liked', 'commented', 'reported']);
  // 来回切换，取过的分栏不重复取
  await show('mine', 2, '我发的第 4 条');
  assert.equal(state.discovery.calls.filter((c) => c.p_scope === 'mine').length, 1);
  // 足迹里取消收藏：先从列表里拿掉，撤销后回来
  await show('saved', 1, '第 3 条动态');
  await click(`#footprintBody .post-card[data-post-id="${pool[2].id}"] [data-action=bookmark]`);
  await waitCards(page, 0, '#footprintBody');
  await click('#toastAction');
  await waitCards(page, 1, '#footprintBody');
  // 从足迹点开详情，返回回到足迹
  await click(`#footprintBody .post-card[data-post-id="${pool[2].id}"] .post-body`);
  await visible('#detailSheet.open');
  await page.evaluate(() => document.querySelector('#detailSheet [data-close-sheet]').click());
  await visible('#footprintSheet.open');
  await close();

  // 数据库还没执行迁移：只列这台设备上加载过的，并写明
  const old = await fixture({ reduced: true });
  await old.visible('#feedList .post-card');
  await old.click('[data-tab=profile]');
  await old.click('.footprint-entry[data-open-footprints=mine]');
  await old.visible('#footprintSheet.open');
  await old.has('#footprintBody', '现在只能列出这台设备上加载过的动态');
  await old.has('#footprintBody', '南门见');
  await old.close();

  // 游客：先登录
  const guest = await fixture({ guest: true, reduced: true });
  await guest.visible('#authSheet.open');
  await guest.click('#authSheet [data-close-sheet]');
  await guest.idle('#authSheet.open');
  await guest.click('[data-tab=profile]');
  await guest.click('.footprint-entry[data-open-footprints=saved]');
  await guest.visible('#authSheet.open');
  pass('我的足迹：发布、收藏、赞过、评论过、举报过按页从服务器取，切回不重复取；取消收藏先拿掉可撤销；返回回到足迹；旧库只列本机并写明；游客先登录');
  await guest.close();
}

// 帖子卡片收色：类型标签、话题、置顶、卡内按钮在浅色深色下都过 4.5:1，卡内按钮同一个样子；
// 标题小字写真实状态；热搜不重复四校；系统「降低透明度」时液态玻璃变实色
async function Polish() {
  const types = [
    post('pl-confess', 'confess', '表白一下', { target: '窗边的你', mood: '心动瞬间' }),
    post('pl-secret', 'secret', '有点难过', { mood: '需要抱抱', hugs: 2, hugged: false }),
    post('pl-lost', 'lost', '丢了水杯', { lostKind: 'lost', itemName: '水杯', location: '操场', resolved: false }),
    post('pl-market', 'market', '出一本书', { price: 18, originalPrice: 56, condition: '九成新', campus: '校内面交', sold: false }),
    post('pl-carpool', 'carpool', '一起去车站', { from: '北门', to: '巩义站', departTime: '周五 17:30', cost: '6 元', totalSeats: 4, takenSeats: 1, joined: false }),
    post('pl-poll', 'poll', '选哪个', { options: [{ id: 'a', label: '甲', votes: 1 }, { id: 'b', label: '乙', votes: 2 }] }),
    { ...post('pl-study', 'study', '置顶的学习帖', { pinned: true }), tags: ['期中复习'] },
  ];
  const { page, visible, capture, close } = await fixture({ posts: types });
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  const card = (id) => `#feedList .post-card[data-post-id="${id}"]`;
  for (const dark of [false, true]) {
    await setTheme(page, dark);
    const mode = dark ? '深色' : '浅色';
    for (const p of types) {
      const sel = `${card(p.id)} .type-badge`;
      const bg = await page.$eval(sel, (el) => getComputedStyle(el).backgroundColor);
      assert.equal(bg, 'rgba(0, 0, 0, 0)', `${mode} ${p.type} 类型标签不再有底色`);
      const c = await contrastOf(page, sel);
      assert.ok(c >= 4.5, `${mode} ${p.type} 类型标签对比度 ${c.toFixed(2)}`);
    }
    const tag = await contrastOf(page, `${card('pl-study')} .post-tags .tag-chip`);
    assert.ok(tag >= 4.5, `${mode} 话题对比度 ${tag.toFixed(2)}`);
    const pin = await contrastOf(page, `${card('pl-study')} .pinned-chip`);
    assert.ok(pin >= 4.5, `${mode} 置顶标签对比度 ${pin.toFixed(2)}`);
    const ctaBgs = [];
    for (const id of ['pl-lost', 'pl-market', 'pl-carpool']) {
      const sel = `${card(id)} .structured-box .cta-chip`;
      const c = await contrastOf(page, sel);
      assert.ok(c >= 4.5, `${mode} ${id} 卡内按钮对比度 ${c.toFixed(2)}`);
      ctaBgs.push(await page.$eval(sel, (el) => getComputedStyle(el).backgroundColor));
    }
    assert.equal(new Set(ctaBgs).size, 1, `${mode} 失物、闲置、拼车的卡内按钮同一个底色：${ctaBgs.join(' / ')}`);
    await capture(`polish-feed-${dark ? 'dark' : 'light'}`);
  }
  await setTheme(page, false);

  // 消息页标题小字：有未读写几条，读完写「没有未读消息」
  await page.evaluate(() => { switchTab('messages'); appState.chats[0].unread = 2; updateUnreadBadge(); });
  assert.match(await page.textContent('#msgKicker'), /^2 条未读私信( · \d+ 条未读通知)?$/);
  await page.click('#markAllReadBtn');
  await sleep(300);
  assert.equal(await page.textContent('#msgKicker'), '没有未读消息');
  // 「我的」页：标题小字写学校全称；身份卡排在四校联名卡前面
  await page.evaluate(() => { social.profileMap[Cloud.getSession().user.id] = { ...(social.profileMap[Cloud.getSession().user.id] || {}), college: '子华中学 初二' }; switchTab('profile'); renderProfile(); });
  assert.equal(await page.textContent('#profileKicker'), '巩义市子华初级中学');
  assert.ok(await page.evaluate(() => {
    const a = document.querySelector('#profileWrap .profile-card');
    const b = document.querySelector('#profileWrap .school-collab-card');
    return a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  }), '身份卡在四校联名卡前面');
  assert.ok(await contrastOf(page, '#profileKicker') >= 4.5, '标题小字对比度够');

  // 搜索页热搜：四所学校已经在上面的范围按钮里，热搜里不再重复
  await page.evaluate(() => { switchTab('feed'); openSearchSheet(); });
  await visible('#searchSheet.open .hot-grid');
  const hot = await page.evaluate(() => [...document.querySelectorAll('#searchSheetBody [data-hot-word]')].map((e) => e.dataset.hotWord));
  assert.ok(hot.length > 0, '热搜还在');
  for (const s of ['子华中学', '三彩实验', '第一初中', '第四初中']) assert.ok(!hot.includes(s), `热搜里不再有「${s}」`);
  // 搜索页开着也一起量：浮层标题栏同样不该再毛玻璃

  // 系统「降低透明度」：看得见的元素都不再毛玻璃，底部导航是实色
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  assert.ok(await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches), '浏览器认得「降低透明度」');
  for (const dark of [false, true]) {
    await setTheme(page, dark);
    const blurred = await page.evaluate(() => [...document.querySelectorAll('body *')]
      .filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
      .filter((e) => { const f = getComputedStyle(e).backdropFilter; return f && f !== 'none'; })
      .map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')}`));
    assert.deepEqual(blurred, [], `${dark ? '深色' : '浅色'}下还有毛玻璃：${blurred.join(', ')}`);
    const alpha = await page.$eval('#bottomTabBar', (el) => { const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g).map(Number); return m[3] ?? 1; });
    assert.equal(alpha, 1, '底部导航是实色');
    await capture(`polish-reduced-transparency-${dark ? 'dark' : 'light'}`);
  }
  await cdp.send('Emulation.setEmulatedMedia', { features: [] });
  await close();
  pass('收色与质感：类型标签、话题、置顶、卡内按钮浅色深色都过 4.5:1；标题小字写真实状态；热搜不重复四校；降低透明度时玻璃变实色');
}

async function HelpLine() {
  const { page, get, visible, capture, close } = await fixture({ reduced: true });
  await visible('#feedList .post-card');
  await page.evaluate(() => openComposeSheet('secret'));
  await visible('#composeSheet.open');
  const call = '#composeSheet .help-line-call';
  await visible(call);
  assert.equal(await get(call).getAttribute('href'), 'tel:12355');
  assert.ok((await get(call).boundingBox()).height >= 44);
  assert.ok((await contrastOf(page, call)) >= 4.5);
  assert.ok((await contrastOf(page, '#composeSheet .help-line p')) >= 4.5);
  await get(call).scrollIntoViewIfNeeded();
  await capture('help-line-compose');
  await page.evaluate(() => { closeAllSheets(); openComposeSheet('lost'); });
  await visible('#composeSheet.open');
  assert.equal(await page.locator('#composeSheet .help-line').count(), 0);
  await close();
  // 大肥鱼欢迎页（另开一页：连着在页面里关弹层会把浏览器历史退过头）
  const ai = await fixture({ reduced: true });
  await ai.visible('#feedList .post-card');
  await ai.click('#openAiFishTopBtn');
  await ai.visible('#aiChatSheet.open');
  await ai.visible('#aiChatSheet .help-line-call');
  assert.equal(await ai.get('#aiChatSheet .help-line-call').getAttribute('href'), 'tel:12355');
  assert.ok((await contrastOf(ai.page, '#aiChatSheet .help-line-call')) >= 4.5);
  await ai.get('#aiChatSheet .help-line-call').scrollIntoViewIfNeeded();
  await ai.capture('help-line-ai');
  await setTheme(ai.page, true);
  assert.ok((await contrastOf(ai.page, '#aiChatSheet .help-line-call')) >= 4.5);
  await ai.capture('help-line-ai-dark');
  assert.ok((await contrastOf(ai.page, '#aiChatSheet .help-line p')) >= 4.5);
  pass('求助入口：树洞发帖页和大肥鱼欢迎页都有 12355 一键拨打，按钮够大，浅色深色都看得清；别的类型不出现');
  await ai.close();
}

// 清单 0819：回顶部滑过第一屏才出现，悬在发帖球正上方，隐藏时读屏和 Tab 键选不到
async function BackToTop() {
  const { page, get, click, visible, capture, close } = await fixture({ posts: schoolPosts(), reduced: true });
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  const btn = get('#backToTopBtn');
  assert.equal(await btn.getAttribute('aria-hidden'), 'true');
  assert.equal(await btn.getAttribute('tabindex'), '-1');
  assert.ok(!(await btn.isVisible()));
  await page.evaluate(() => { scrollViewport.scrollTop = scrollViewport.clientHeight * 0.6; });
  await sleep(150);
  assert.ok(!(await btn.isVisible()), '还在第一屏不出现');
  await page.evaluate(() => { scrollViewport.scrollTop = scrollViewport.clientHeight + 240; });
  await visible('#backToTopBtn');
  assert.equal(await btn.getAttribute('aria-hidden'), 'false');
  assert.equal(await btn.getAttribute('tabindex'), '0');
  const box = await btn.boundingBox();
  const fab = await get('#openComposeFab').boundingBox();
  assert.ok(box.width >= 44 && box.height >= 44);
  assert.ok(box.y + box.height <= fab.y, '回顶部不能压住发帖球');
  assert.ok(Math.abs(box.x + box.width / 2 - (fab.x + fab.width / 2)) < 4, '回顶部和发帖球对齐');
  assert.ok((await contrastOf(page, '#backToTopBtn')) >= 3);
  await capture('back-to-top');
  await click('#backToTopBtn');
  await page.waitForFunction(() => scrollViewport.scrollTop === 0);
  await page.waitForFunction(() => !document.querySelector('#backToTopBtn').classList.contains('show'));
  assert.equal(await btn.getAttribute('aria-hidden'), 'true');
  pass('回顶部：滑过第一屏才出现，悬在发帖球正上方不挡发帖，点了回到顶上并收起');
  await close();
}

// 清单 0634：评论和私信发送失败后先倒计时，到点才能再发
async function RetryCooldown() {
  const { page, state, get, click, fill, visible, idle, has, capture, close } = await fixture({
    reduced: true,
    failChat: true,
    failComment: true,
  });
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  await page.evaluate((id) => openDetailSheet(id), postId);
  await visible('#detailSheet.open');
  const send = get('#commentForm .send-circle-btn');
  await fill('#commentInput', '我也想去');
  await send.click();
  await page.waitForFunction(() => document.querySelector('#commentForm .send-circle-btn').disabled);
  await has('#commentForm .send-circle-btn', '3');
  await has('#toastText', '3 秒后可以重发');
  assert.equal(await get('#commentInput').inputValue(), '我也想去');
  assert.match(await send.getAttribute('aria-label'), /倒计时结束后可以重发/);
  const tries = state.commentWrites.length;
  await page.focus('#commentInput');
  await page.keyboard.press('Enter');
  await sleep(250);
  assert.equal(state.commentWrites.length, tries, '倒计时里按回车不发');
  await capture('comment-cooldown');
  state.failComment = false;
  await page.waitForFunction(() => !document.querySelector('#commentForm .send-circle-btn').disabled, null, { timeout: 6000 });
  assert.equal(await send.getAttribute('aria-label'), '发送评论');
  assert.equal(await page.locator('#commentForm .send-circle-btn svg').count(), 1);
  await send.click();
  await has('#toastText', '评论已送达');
  assert.equal(await get('#commentInput').inputValue(), '');
  pass('评论发送失败：发送键原地倒计时，期间点按和回车都不发，到点恢复，内容一直留在输入框');

  await page.evaluate(() => closeAllSheets());
  await click('[data-tab="messages"]');
  await click('[data-open-chat]');
  await visible('#chatSheet.open');
  await fill('#chatInput', '晚点在门口见');
  await click('#chatForm .send-circle-btn'); // 前面还有「发图片」按钮（v2.14 私信发图）
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-retry-message]');
    return b && b.disabled && b.textContent.includes('秒后可重试');
  });
  await has('#toastText', '秒后可以重试');
  await capture('chat-cooldown');
  state.failChat = false;
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-retry-message]');
    return b && !b.disabled && b.textContent.trim() === '发送失败，重试';
  }, null, { timeout: 6000 });
  await click('[data-retry-message]');
  await idle('[data-retry-message]');
  pass('私信发送失败：重试键先倒计时，到点变成「发送失败，重试」，点了送达');
  await close();
}

// 清单 0715：搜索的学校、分类是可单独去掉的条件；条件一变回到第一页
async function SearchScope() {
  const { page, get, click, fill, visible, has, capture, close } = await fixture({ posts: schoolPosts(), reduced: true });
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  await page.evaluate(() => openSearchSheet());
  await visible('#searchSheet.open');
  await visible('#searchSheetBody .hot-grid');
  const chip = (kind, value) => `#searchScopeRow [data-search-scope=${kind}][data-scope-value=${value}]`;
  const cards = () => page.locator('#searchSheetBody .post-card').count();
  for (const b of await page.locator('#searchScopeRow .scope-chip').all()) assert.ok((await b.boundingBox()).height >= 40);
  await click(chip('type', 'lost'));
  await has('#searchSheetBody', '找到 5 条动态（失物招领）');
  assert.equal(await get(chip('type', 'lost')).getAttribute('aria-pressed'), 'true');
  assert.ok((await get(chip('type', 'lost')).textContent()).includes('✕'));
  await click(chip('school', 'sancai'));
  await has('#searchSheetBody', '找到 3 条动态（三彩实验 · 失物招领）');
  assert.equal(await cards(), 3);
  await click(chip('school', 'zihua'));
  await has('#searchSheetBody', '找到 2 条动态（子华中学 · 失物招领）');
  assert.equal(await get(chip('school', 'sancai')).getAttribute('aria-pressed'), 'false');
  await capture('search-scope');
  // 再点一次「失物招领」去掉分类：子华 37 条，先给 30 条
  await click(chip('type', 'lost'));
  await has('#searchSheetBody', '找到 37 条动态（子华中学）');
  assert.equal(await cards(), 30);
  await has('#searchSheetBody [data-search-more]', '再显示 7 条（还有 7 条）');
  await click('[data-search-more]');
  await page.waitForFunction(() => document.querySelectorAll('#searchSheetBody .post-card').length === 37);
  await has('#searchSheetBody .post-card[data-post-id="mention-zh"]', '提到子华');
  // 换条件：回到第一页、滚回顶上
  await page.evaluate(() => { $('#searchSheetBody').scrollTop = 600; });
  await click(chip('type', 'study'));
  await has('#searchSheetBody', '找到 34 条动态（子华中学 · 学习互助）');
  assert.equal(await cards(), 30);
  assert.equal(await page.evaluate(() => $('#searchSheetBody').scrollTop), 0);
  for (const dark of [false, true]) {
    await setTheme(page, dark);
    assert.ok((await contrastOf(page, chip('type', 'study'))) >= 4.5, `${dark ? '深色' : '浅色'}选中条件对比度`);
    assert.ok((await contrastOf(page, chip('type', 'lost'))) >= 4.5, `${dark ? '深色' : '浅色'}未选条件对比度`);
  }
  await setTheme(page, false);
  // 关键词 + 学校，没结果时说清范围并给「去掉学校和分类」
  await click(chip('type', 'study'));
  await fill('#searchInput', '水杯');
  await has('#searchSheetBody', '找到 2 条相关动态（子华中学）');
  await click(chip('school', 'sancai'));
  await has('#searchSheetBody', '没有找到包含「水杯」的同学或动态（范围：三彩实验）');
  await click('[data-clear-search-scope]');
  await has('#searchSheetBody', '找到 2 条相关动态');
  assert.equal(await page.locator('#searchScopeRow [aria-pressed=true]').count(), 0);
  pass('范围搜索：学校、分类各一排可单独去掉的条件，只选范围也能浏览；条件一变回到第一页，没结果时写明范围');
  await close();
}

// 清单 0620：发帖页的范围标识有图标、文字和颜色，切换时外圈亮一下；发布键跟着变色
async function ComposeScope() {
  const { page, get, click, visible, has, capture, close } = await fixture();
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  await click('#openComposeFab');
  await visible('#composeSheet.open');
  const mode = () => get('#composeIdentity').getAttribute('data-mode');
  if ((await mode()) === 'anon') {
    await click('#composeAnonSwitch');
    await click('[data-anon-confirm=reveal]');
  }
  assert.equal(await mode(), 'named');
  assert.equal(await page.locator('#composeIdentity svg').count(), 1);
  const icons = { named: await get('#composeIdentity svg').innerHTML() };
  const checkContrast = async (name) => {
    for (const dark of [false, true]) {
      await setTheme(page, dark);
      assert.ok((await contrastOf(page, '#composeIdentity .ci-text')) >= 4.5, `${name}${dark ? '深色' : '浅色'}标识对比度`);
      assert.ok((await contrastOf(page, '#submitPostBtn')) >= 4.5, `${name}${dark ? '深色' : '浅色'}发布键对比度`);
    }
    await setTheme(page, false);
  };
  await checkContrast('实名');
  await click('#composeAnonSwitch');
  assert.equal(await mode(), 'anon');
  assert.equal(await get('#submitPostBtn').getAttribute('data-mode'), 'anon');
  await has('#submitPostBtn', '匿名发布');
  assert.ok(await get('#composeIdentity').evaluate((el) => el.classList.contains('scope-ring')), '切换范围时外圈亮一下');
  icons.anon = await get('#composeIdentity svg').innerHTML();
  await checkContrast('匿名');
  await capture('compose-scope-anon');
  await click('[data-compose-vis=friends]');
  assert.equal(await mode(), 'friends');
  await has('#composeIdentity', '仅好友可见');
  await has('#submitPostBtn', '发给好友');
  icons.friends = await get('#composeIdentity svg').innerHTML();
  await checkContrast('好友');
  await capture('compose-scope-friends');
  assert.equal(new Set(Object.values(icons)).size, 3, '三种范围的图标各不相同');
  pass('发帖范围：实名、匿名、仅好友各有图标、文字和颜色，切换时外圈亮一下，发布键同色，浅色深色对比度都达标');
  await close();
}

// 首页吸顶栏：停着时贴在最顶上；往下滑时也贴着最顶上，上方不能露出帖子。
// 测试浏览器没有刘海，用 --safe-top 模拟 47px 的状态栏
async function StickyHead() {
  const { page, visible, capture, close } = await fixture({ posts: schoolPosts() });
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.target?.classList?.contains('tab-view')).map((a) => a.finished)));
  const measure = () => page.evaluate(() => {
    const head = document.querySelector('.x-sticky-head');
    const box = head.getBoundingClientRect();
    const vp = scrollViewport.getBoundingClientRect();
    let leaks = 0;
    for (let y = Math.ceil(vp.top) + 1; y < box.bottom; y += 3) {
      for (const x of [vp.left + 30, vp.left + vp.width / 2, vp.right - 30]) {
        if (document.elementFromPoint(x, y)?.closest('.post-card, #feedList')) leaks++;
      }
    }
    return { gap: Math.round(box.top - vp.top), pad: parseFloat(getComputedStyle(head).paddingTop), leaks };
  });
  for (const notch of [0, 47]) {
    await page.evaluate((n) => document.documentElement.style.setProperty('--safe-top', `${n}px`), notch);
    await page.evaluate(() => { scrollViewport.scrollTop = 0; });
    await sleep(80);
    const rest = await measure();
    assert.equal(rest.gap, 0, `停着时吸顶栏离顶上 ${rest.gap}px（状态栏 ${notch}px）`);
    assert.ok(rest.pad >= Math.max(10, notch), `吸顶栏要让出状态栏（状态栏 ${notch}px）`);
    await page.evaluate(() => { scrollViewport.scrollTop = 900; });
    await sleep(80);
    const moved = await measure();
    assert.equal(moved.gap, 0, `滑动后吸顶栏离顶上 ${moved.gap}px（状态栏 ${notch}px）`);
    assert.equal(moved.leaks, 0, `滑动后吸顶栏上方露出帖子（状态栏 ${notch}px）`);
    if (notch) await capture('sticky-head-notch');
  }
  // 别的标签页（集市等）没有吸顶栏，内容照常让出状态栏
  await page.evaluate(() => switchTab('hub'));
  const hubPad = await page.evaluate(() => parseFloat(getComputedStyle(scrollViewport).paddingTop));
  assert.ok(hubPad >= 47 + 10, `集市页内容要让出状态栏，现在只有 ${hubPad}px`);
  await page.evaluate(() => switchTab('feed'));
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.target?.classList?.contains('tab-view')).map((a) => a.finished)));
  assert.equal((await measure()).gap, 0);
  await close();
  // 减少动画时切页没有位移入场，吸顶栏照样贴顶
  const reduced = await fixture({ posts: schoolPosts(), reduced: true });
  await reduced.visible('#feedList .post-card');
  await reduced.page.evaluate(() => { hideForegroundBanner(); scrollViewport.scrollTop = 900; });
  await sleep(80);
  assert.equal(await reduced.page.evaluate(() => Math.round(document.querySelector('.x-sticky-head').getBoundingClientRect().top - scrollViewport.getBoundingClientRect().top)), 0, '减少动画时吸顶栏也要贴顶');
  pass('首页吸顶栏：停着和往下滑时都贴着最顶上，上方不露帖子，刘海屏也让出状态栏；切到别的页再回来照样贴顶');
  await reduced.close();
}

// 撤销：取消收藏、拉黑、全部已读之后，提示条给 5 秒「撤销」，点了原样退回；收藏、没有未读时不给
async function UndoToast() {
  const { page, state, click, visible, has, close, capture } = await fixture({});
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  const actionHidden = () => page.evaluate(() => document.querySelector('#toastAction').hidden);
  const pid = await page.evaluate(() => document.querySelector('#feedList .post-card [data-action=bookmark]').dataset.id);
  const mark = `#feedList .post-card[data-post-id="${pid}"] [data-action=bookmark]`;
  await click(mark);
  await has('#toastText', '已加入我的收藏');
  assert.equal(await actionHidden(), true, '加收藏不需要撤销');
  await click(mark);
  await has('#toastText', '已取消收藏');
  assert.equal(await actionHidden(), false);
  await sleep(300);
  await capture('undo-toast');
  assert.ok((await contrastOf(page, '#toastAction')) >= 4.5, '撤销按钮对比度');
  // 普通提示 2.3 秒就收起；带撤销的 2.6 秒时还在
  await sleep(2300);
  assert.ok(await page.evaluate(() => appToast.classList.contains('show')), '带撤销的提示多停一会');
  await click('#toastAction');
  assert.equal(await page.evaluate((id) => appState.posts.find((p) => p.id === id).bookmarked, pid), true);
  await has('#toastText', '已放回我的收藏');
  assert.equal(await actionHidden(), true);
  await page.waitForFunction(() => document.querySelector(`#feedList [data-action=bookmark].bookmarked`));

  // 拉黑后撤销：云端先拉黑再解除，最后不在黑名单里
  await page.evaluate((id) => openUserProfileSheet(id), peer);
  await click(`#userProfileSheet [data-toggle-block="${peer}"]`);
  await has('#toastText', '已拉黑');
  assert.equal(await page.evaluate((id) => isUserBlocked(id), peer), true);
  await click('#toastAction');
  await page.waitForFunction((id) => !isUserBlocked(id), peer);
  assert.deepEqual((state.blocks || []).map((b) => b.p_enabled), [true, false]);
  await has('#toastText', '已移出黑名单');
  // 收起后焦点不留在提示条里
  assert.equal(await page.evaluate(() => appToast.contains(document.activeElement)), false);
  await page.evaluate(() => { closeAllSheets(); hideToast(); hideForegroundBanner(); });
  await sleep(400);

  // 全部已读后撤销：未读数原样回来，角标重新出现
  await page.evaluate(() => { hideForegroundBanner(); switchTab('messages'); appState.chats[0].unread = 3; updateUnreadBadge(); renderMessages(); });
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.target?.classList?.contains('tab-view')).map((a) => a.finished)));
  await click('#markAllReadBtn');
  assert.equal(await page.evaluate(() => appState.chats[0].unread), 0);
  await capture('undo-mark-read');
  await click('#toastAction');
  assert.equal(await page.evaluate(() => appState.chats[0].unread), 3);
  await has('#toastText', '已恢复成未读');
  assert.equal(await page.evaluate(() => document.querySelector('#msgBadge').classList.contains('hidden')), false);
  // 提示条盖在「全部已读」上时，先点掉它（点提示条别处只是收起）
  await page.evaluate(() => hideToast());
  await click('#markAllReadBtn');
  await page.evaluate(() => { hideToast(); hideForegroundBanner(); buildAllNotifications().forEach((n) => markNotifRead(n.id)); });
  await click('#markAllReadBtn');
  await has('#toastText', '没有未读的消息和通知');
  assert.equal(await actionHidden(), true, '没有未读时不给撤销');
  pass('撤销：取消收藏、拉黑、全部已读后提示条多停 5 秒给「撤销」，点了原样退回；加收藏、没有未读时不给');
  await close();
}

// 通知合并：横幅还在时又来私信，合成一条数着显示，不再一条挤掉一条；几个人的合成「N 位同学」，点开去私信列表
async function AlertMerge() {
  const { page, visible, has, close, capture } = await fixture({});
  await visible('#feedList .post-card');
  await page.evaluate(() => {
    hideForegroundBanner();
    alertState.initialized = false;
    detectAndAlertNewActivity(getActiveUser(), []);
  });
  const third = 'cccccccc-cccc-4ccc-accc-cccccccccccc';
  let n = 0;
  const send = (from, text) => page.evaluate(({ id, from, text }) => {
    const me = getActiveUser();
    (window.__msgs ||= []).push({ id, sender_id: from, receiver_id: me.id, content: text, msg_type: 'text', is_read: false, created_at: new Date().toISOString() });
    detectAndAlertNewActivity(me, window.__msgs);
  }, { id: `merge-${++n}`, from, text });
  const banner = () => page.evaluate(() => ({
    show: document.querySelector('#msgAlertBanner').classList.contains('show'),
    title: document.querySelector('#msgAlertTitle').textContent,
    text: document.querySelector('#msgAlertText').textContent,
    kind: alertState.activeTarget?.kind,
  }));
  const peerName = await page.evaluate((id) => resolveUserProfile(id).nickname, peer);

  await send(peer, '在吗');
  let b = await banner();
  assert.ok(b.show);
  assert.equal(b.title, peerName);
  assert.equal(b.text, '在吗', '只有一条时照常显示内容');
  await send(peer, '明天几点集合');
  await send(peer, '我带伞');
  b = await banner();
  assert.equal(b.text, '发来 3 条新私信', '同一个人连发合成一条，不显示正文');
  assert.equal(b.kind, 'chat');
  await capture('alert-merge-one');
  await send(third, '借下笔记');
  b = await banner();
  assert.equal(b.title, '2 位同学');
  assert.equal(b.text, `${peerName}等发来 4 条新私信`);
  assert.equal(b.kind, 'chats');
  await capture('alert-merge-many');
  await page.evaluate(() => { ui.msgTab = 'friends'; });
  await page.locator('#msgAlertBanner .msg-alert-body').click();
  assert.equal(await page.evaluate(() => ui.activeTab), 'messages');
  assert.equal(await page.evaluate(() => ui.msgTab), 'chats', '点开去私信列表');
  // 横幅收起后重新数
  await page.evaluate(() => hideForegroundBanner());
  await send(peer, '收到');
  b = await banner();
  assert.equal(b.text, '收到');
  assert.equal(b.title, peerName);
  pass('通知合并：同一个人连发合成「发来 3 条新私信」，几个人合成「2 位同学」点开去私信列表；横幅收起后重新数');
  await close();
}

// 话题标签：按空格、逗号或回车变成小标签，重复的不加，最多 4 个；退格、✕ 能删；草稿记得；发布时带上
async function TagField() {
  const { page, state, click, fill, visible, has, close, capture } = await fixture({});
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  await click('#openComposeFab');
  await visible('#composeTagsInput');
  const tags = (sheet = '#composeSheet') => page.evaluate((s) => [...document.querySelectorAll(`${s} .tag-token`)].map((t) => t.dataset.tag), sheet);
  const hidden = () => page.evaluate(() => document.querySelector('#composeTags').value);
  await page.locator('#composeTagsInput').click();
  await page.keyboard.type('期末冲刺 ');
  assert.deepEqual(await tags(), ['期末冲刺']);
  await page.keyboard.type('食堂');
  await page.keyboard.press('Enter');
  await page.keyboard.type('#图书馆，');
  assert.deepEqual(await tags(), ['期末冲刺', '食堂', '图书馆']);
  await page.keyboard.type('期末冲刺 ');
  assert.deepEqual(await tags(), ['期末冲刺', '食堂', '图书馆'], '重复的不加');
  await page.keyboard.type('社团');
  assert.equal(await hidden(), '期末冲刺 食堂 图书馆 社团', '没敲空格的那段也算');
  await page.keyboard.press('Enter');
  await page.keyboard.type('第五个 ');
  assert.equal((await tags()).length, 4);
  await has('#composeTagsHint [data-tag-count]', '最多 4 个');
  await capture('tag-field');
  assert.ok((await contrastOf(page, '#composeSheet .tag-token')) >= 4.5, '标签文字对比度');
  assert.ok((await contrastOf(page, '#composeTagsHint [data-tag-count]')) >= 4.5, '超出提示对比度');
  await page.keyboard.press('Backspace');
  assert.deepEqual(await tags(), ['期末冲刺', '食堂', '图书馆'], '输入框空着时退格删最后一个');
  await has('#composeTagsHint [data-tag-count]', '3/4');
  await click('#composeSheet .tag-token[data-tag="食堂"] [data-remove-tag]');
  assert.deepEqual(await tags(), ['期末冲刺', '图书馆']);
  assert.equal(await hidden(), '期末冲刺 图书馆');
  assert.equal(await page.evaluate(() => ui.compose.draftTags), '期末冲刺 图书馆', '草稿记得标签');
  await page.keyboard.type('晚自习');
  await fill('#composeText', '标签输入测试正文');
  await click('#submitPostBtn');
  for (let i = 0; i < 50 && !state.writes.length; i++) await sleep(100);
  assert.deepEqual(state.writes.at(-1).tags, ['期末冲刺', '图书馆', '晚自习'], '发布带上全部标签');
  await sleep(600);
  // 编辑自己的帖子：原有标签显示成小标签
  await page.evaluate((id) => { closeAllSheets(); openEditPostSheet(id); }, ownId);
  await visible('#editPostTagsInput');
  const own = await page.evaluate((id) => appState.posts.find((p) => p.id === id).tags, ownId);
  assert.deepEqual(await tags('#editPostSheet'), own.slice(0, 4));
  assert.equal(await page.evaluate(() => document.querySelector('#editPostTags').value), own.slice(0, 4).join(' '));
  pass('话题标签：空格、逗号、回车变成小标签，重复的不加，最多 4 个；退格和 ✕ 能删，草稿记得，发布带上没敲空格的最后一段；编辑帖子也一样');
  await close();
}

// 报错写在出错的地方：资料保存、改帖、举报、拉黑、发帖失败时，在按钮附近留一条说明（读屏会念，按钮指向它），
// 不再只闪一下顶部提示条；下次再点或重新打开页面时清掉
async function InlineErrors() {
  const { page, state, click, fill, visible, has, idle, close, capture } = await fixture({});
  await visible('#feedList .post-card');
  // 替身同步时会弹新消息横幅，挡住标题栏的按钮；这个用例不看横幅
  await page.evaluate(() => { appState.preferences.msgBanner = false; hideForegroundBanner(); });
  // 二级页从右边滑进来，滑完再点
  const settle = (sel) => page.evaluate((s) => Promise.all(document.querySelector(s).getAnimations().map((a) => a.finished)), sel);
  // 顶部提示条里不该出现这次的失败（别的成功提示可能还没消失）
  const toastSays = (re) => page.evaluate((src) => appToast.classList.contains('show') && new RegExp(src).test(toastText.textContent), re);
  const linked = (btn, box) => page.evaluate(({ btn, box }) => {
    const b = document.querySelector(btn);
    const e = document.querySelector(box);
    return Boolean(b && e && e.getAttribute('role') === 'alert' && (b.getAttribute('aria-describedby') || '').split(' ').includes(e.id));
  }, { btn, box });

  // 资料保存失败：标题栏下面写明原因和怎么办，页面不关
  await page.evaluate(() => openEditProfileSheet());
  await visible('#saveProfileBtn');
  await settle('#editProfileSheet');
  state.failSave = true;
  await click('#saveProfileBtn');
  const profErr = '#editProfileSheet > .inline-error';
  await has(profErr, '资料没保存上');
  await has(profErr, '网络不稳定');
  assert.equal(await toastSays('保存|失败'), false, '不再弹顶部提示条');
  assert.ok(await linked('#saveProfileBtn', profErr), '保存键指向报错');
  assert.ok(await page.evaluate(() => document.querySelector('#editProfileSheet').classList.contains('open')));
  await capture('inline-error-profile');
  assert.ok((await contrastOf(page, profErr)) >= 4.5, '报错文字对比度（浅色）');
  await setTheme(page, true);
  assert.ok((await contrastOf(page, profErr)) >= 4.5, '报错文字对比度（深色）');
  await setTheme(page, false);
  state.failSave = false;
  await click('#saveProfileBtn');
  await idle('#editProfileSheet.open');
  await page.evaluate(() => openEditProfileSheet());
  assert.equal(await page.evaluate(() => document.querySelector('#editProfileSheet > .inline-error')?.hidden ?? true), true, '重新打开时清掉');
  assert.equal(await page.evaluate(() => document.querySelector('#saveProfileBtn').hasAttribute('aria-describedby')), false);
  await page.evaluate(() => closeAllSheets());
  await sleep(400);

  // 改帖：正文空着、保存失败都写在标题栏下面
  await page.evaluate((id) => openEditPostSheet(id), ownId);
  await visible('#editPostContent');
  await settle('#editPostSheet');
  await fill('#editPostContent', '');
  await click('#saveEditPostBtn');
  await visible('#editPostSheet > .inline-error');
  await fill('#editPostContent', '改过的正文');
  state.failSave = true;
  await click('#saveEditPostBtn');
  await has('#editPostSheet > .inline-error', '动态没更新');
  assert.ok(await linked('#saveEditPostBtn', '#editPostSheet > .inline-error'));
  state.failSave = false;
  await page.evaluate(() => closeAllSheets());
  await sleep(400);

  // 举报失败：写在举报原因下面
  const pid = await page.evaluate(() => document.querySelector('#feedList .post-card').dataset.postId);
  await page.evaluate((id) => { openDetailSheet(id); ui.detailReporting = true; renderDetailSheet(appState.posts.find((p) => p.id === id)); }, pid);
  await visible('#detailSheet [data-submit-report]');
  await settle('#detailSheet');
  state.failSave = true;
  await click('#detailSheet [data-submit-report]');
  await has('#detailSheet .report-grid + .inline-error', '举报没提交上');
  assert.equal(await toastSays('举报'), false);
  await capture('inline-error-report');
  state.failSave = false;
  await page.evaluate(() => closeAllSheets());
  await sleep(400);

  // 拉黑失败：写在按钮那一行下面，人没被拉黑
  await page.evaluate((id) => openUserProfileSheet(id), peer);
  await settle('#userProfileSheet');
  state.failSave = true;
  await click(`#userProfileSheet [data-toggle-block="${peer}"]`);
  await page.waitForSelector('#userProfileSheet .inline-error:not([hidden])');
  await has('#userProfileSheet .inline-error', '没拉黑成功');
  assert.equal(await page.evaluate((id) => isUserBlocked(id), peer), false);
  state.failSave = false;
  await page.evaluate(() => closeAllSheets());
  await sleep(400);

  // 发帖失败：原因写在发帖页的进度条里，不另弹提示条
  await click('#openComposeFab');
  await fill('#composeText', '会失败的一条');
  state.failPost = true;
  await click('#submitPostBtn');
  await has('#composeProgressLabel', '没发出去：');
  await has('#composeProgressLabel', '内容都还在');
  await has('#submitPostBtn', '重试');
  assert.equal(await toastSays('发出去|发布失败'), false);
  state.failPost = false;
  pass('报错写在出错的地方：资料、改帖、举报、拉黑、发帖失败时在按钮附近说清原因和怎么办，读屏会念，不再闪顶部提示条；重新打开时清掉');
  await close();
}

// 长帖折叠：列表里超过 8 行先收起，「展开全文」原地展开、「收起」收回；不到 8 行不给按钮；详情页永远全文
async function LongPost() {
  const longId = 'eeeeeeee-eeee-4eee-aeee-000000000001';
  const midId = 'eeeeeeee-eeee-4eee-aeee-000000000002';
  const posts = [
    post(longId, 'study', '今天下午三点在图书馆二楼自习，有没有一起的同学，带好错题本。'.repeat(12)),
    post(midId, 'study', '这条超过一百字但不到八行：周五社团活动改到体育馆，记得带运动鞋和水杯，'.repeat(3)),
    ...schoolPosts().slice(0, 2),
  ];
  const { page, click, visible, has, close, capture } = await fixture({ posts });
  await visible('#feedList .post-card');
  await page.evaluate(() => { appState.preferences.msgBanner = false; hideForegroundBanner(); });
  const card = (id) => `#feedList .post-card[data-post-id="${id}"]`;
  // 展开、收起有高度动画，播完再量
  const body = (id) => page.evaluate(async (s) => {
    const b = document.querySelector(`${s} .post-body`);
    await Promise.all(b.getAnimations().map((x) => x.finished));
    const lh = parseFloat(getComputedStyle(b).lineHeight);
    return { clamped: b.classList.contains('is-clamped'), lines: Math.round(b.clientHeight / lh), overflow: b.scrollHeight > b.clientHeight + 2 };
  }, card(id));
  await page.waitForFunction((s) => !document.querySelector(`${s} [data-expand-post]`).hidden, card(longId));
  let b = await body(longId);
  assert.ok(b.clamped && b.overflow);
  assert.equal(b.lines, 8, '收起时正好 8 行');
  assert.equal(await page.evaluate((s) => document.querySelector(`${s} [data-expand-post]`).hidden, card(midId)), true, '不到 8 行不给按钮');
  assert.ok((await contrastOf(page, `${card(longId)} [data-expand-post]`)) >= 4.5, '展开按钮对比度');
  await capture('long-post-clamped');
  await click(`${card(longId)} [data-expand-post]`);
  b = await body(longId);
  assert.ok(!b.clamped && !b.overflow && b.lines > 8, '展开后显示全文');
  assert.equal(await page.locator(`${card(longId)} [data-expand-post]`).getAttribute('aria-expanded'), 'true');
  await has(`${card(longId)} [data-expand-post]`, '收起');
  // 列表重画后还是展开的
  await page.evaluate(() => refreshCurrentTab());
  await sleep(100);
  assert.equal((await body(longId)).clamped, false, '重画列表后保持展开');
  await click(`${card(longId)} [data-expand-post]`);
  b = await body(longId);
  assert.ok(b.clamped && b.lines === 8, '收起后回到 8 行');
  await has(`${card(longId)} [data-expand-post]`, '展开全文');
  // 点正文进详情：详情里是全文，没有折叠按钮
  await page.evaluate((s) => document.querySelector(`${s} .post-body`).click(), card(longId));
  await visible('#detailSheet .post-body');
  assert.equal(await page.evaluate(() => document.querySelector('#detailSheet .post-body').classList.contains('is-clamped')), false);
  assert.equal(await page.locator('#detailSheet [data-expand-post]').count(), 0);
  pass('长帖折叠：列表里超过 8 行收起，展开全文原地展开、收起收回，重画列表记得展开；不到 8 行不给按钮；详情页全文');
  await close();
}
// 我的帖子收到的赞：首次同步时帖子比私信晚到，旧帖身上的历史点赞不弹提醒；
// 之后来了新赞，静默的动态刷新就会提醒，不用等私信有变化
async function PostAlerts() {
  const { page, state, visible, close } = await fixture({});
  await visible('#feedList .post-card');
  await page.waitForFunction(() => alertState.initialized && appState.posts.length > 0);
  const banner = () => page.evaluate(() => ({
    show: document.querySelector('#msgAlertBanner').classList.contains('show'),
    notifId: alertState.activeTarget?.notifId || '',
  }));
  // 按首次同步的真实顺序重放：社交同步先建基线（这时帖子还没到），帖子随后到
  await page.evaluate(() => {
    hideForegroundBanner();
    const posts = appState.posts;
    appState.posts = [];
    alertState.initialized = false;
    detectAndAlertNewActivity(getActiveUser(), []);
    appState.posts = posts;
  });
  const oldLike = `like_${ownId}_7`;
  assert.ok(await page.evaluate((id) => buildAllNotifications().some((n) => n.id === id && n.unread), oldLike), '旧赞在通知里仍是未读');
  await page.evaluate(() => syncFromCloud(true));
  await sleep(300);
  assert.equal((await banner()).show, false, '旧帖的历史点赞不弹提醒');
  await page.evaluate(() => syncFromCloud(true));
  await sleep(300);
  assert.equal((await banner()).show, false, '再同步一次也不弹');
  pass('首次同步帖子晚到：旧帖身上的历史点赞只记下，不弹「新点赞」');

  state.posts.find((p) => p.id === ownId).likes_count += 1;
  await page.evaluate(() => syncFromCloud(true));
  await page.waitForFunction(() => document.querySelector('#msgAlertBanner').classList.contains('show'));
  assert.equal((await banner()).notifId, `like_${ownId}_8`);
  pass('见过的帖子来了新赞：静默的动态刷新就弹提醒，不用等私信有变化');
  await close();
}

// 私信轮询减量：没变化只问编号和已读，不拉全文、不写本地；有新私信才拉全文，陌生人按编号补资料；
// 好友等按各自间隔拉，有待处理订单时每轮拉订单；点按钮、手动刷新（force）全拉
async function SocialPoll() {
  const { page, state, close } = await fixture({});
  await page.waitForFunction(() => ui.lastCloudSyncAt > 0 && socialPoll.messagesKey !== null);
  await page.evaluate(() => {
    appState.preferences.msgBanner = false;
    window.__saves = 0;
    const original = window.save;
    window.save = (...args) => {
      window.__saves += 1;
      return original(...args);
    };
  });
  const calls = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.includes('/rest/v1/')) calls.push({ method: r.method(), name: u.pathname.split('/').pop(), search: decodeURIComponent(u.search) });
  });
  const SOCIAL = ['campus_profiles', 'campus_friendships', 'campus_messages', 'campus_blocks', 'campus_pay_orders', 'campus_my_mentions'];
  const take = () => calls.splice(0).filter((c) => SOCIAL.includes(c.name));
  const isMarks = (c) => c.name === 'campus_messages' && c.search.includes('select=id,is_read');
  const isFull = (c) => c.name === 'campus_messages' && c.method === 'GET' && !c.search.includes('select=id,is_read');
  const sync = (force) => page.evaluate((f) => syncSocialData(f), force);
  await page.waitForTimeout(300);
  take();

  await sync(false);
  let got = take();
  assert.ok(got.length >= 1 && got.every(isMarks), '没变化只问编号和已读：' + JSON.stringify(got));
  assert.equal(await page.evaluate(() => window.__saves), 0, '没变化不写本地');
  pass('私信没变化：每轮只发一个只含编号和已读的请求，资料、好友、拉黑、订单、@我都不拉，也不写本地、不重画');

  const stranger = 'ffffffff-ffff-4fff-afff-ffffffffffff';
  state.people = [...people, { id: stranger, nickname: '小林', college: '第四初中 初一' }];
  state.messages.push({
    id: 'm-stranger', sender_id: stranger, receiver_id: me, content: '你好，我是新来的',
    is_read: false, msg_type: 'text', created_at: new Date().toISOString(),
  });
  await sync(false);
  got = take();
  assert.ok(got.some(isMarks) && got.some(isFull), '有变化才拉全文：' + JSON.stringify(got));
  assert.ok(got.some((c) => c.name === 'campus_profiles' && c.search.includes(`id=in.(${stranger})`)), '陌生人按编号补资料');
  assert.ok(!got.some((c) => c.name === 'campus_profiles' && c.search.includes('last_seen_at.desc')), '不重拉 80 人列表');
  assert.equal(await page.evaluate((id) => appState.chats.find((c) => c.peerId === id)?.peerName, stranger), '小林');
  assert.ok((await page.evaluate(() => window.__saves)) >= 1);
  await sync(false);
  got = take();
  assert.ok(got.length >= 1 && got.every(isMarks), '拉完又回到只问指纹：' + JSON.stringify(got));
  pass('来了新私信才拉全文；不在最近活跃名单里的同学按编号补资料，会话显示真名；之后又回到只问指纹');

  await page.evaluate(() => { socialPoll.at.friendships -= 61000; });
  await sync(false);
  got = take();
  assert.ok(got.some((c) => c.name === 'campus_friendships'), '好友关系到点再拉');
  assert.ok(!got.some((c) => ['campus_blocks', 'campus_pay_orders'].includes(c.name) || (c.name === 'campus_profiles' && c.method === 'GET')), JSON.stringify(got));
  state.orders = [{ id: 'o1', uid: me, status: 'open', plan_id: 'plus', code: 'A1B2', amount: 9.9, channel: 'wechat', created_at: new Date().toISOString() }];
  await page.evaluate(() => { ui.ai.orders = [{ id: 'o1', status: 'open' }]; });
  await sync(false);
  assert.ok(take().some((c) => c.name === 'campus_pay_orders'), '有待处理订单时每轮拉订单');
  await sync(false);
  assert.ok(take().some((c) => c.name === 'campus_pay_orders'), '订单还没处理完，下一轮照样拉');
  pass('好友关系 1 分钟、资料 2 分钟、拉黑和订单 5 分钟拉一次；有待付款或待核对的订单时每轮都拉，到账通知不慢');

  await sync(true);
  got = take();
  for (const name of ['campus_friendships', 'campus_blocks', 'campus_pay_orders', 'campus_my_mentions'])
    assert.ok(got.some((c) => c.name === name), '强制刷新要拉 ' + name);
  assert.ok(got.some((c) => c.name === 'campus_profiles' && c.search.includes('last_seen_at.desc')), '强制刷新重拉资料');
  assert.ok(got.some(isFull) && !got.some(isMarks), '强制刷新直接拉全文');
  pass('点好友按钮、开通会员、手动刷新时全部重拉，不等间隔');
  await close();
}

// 固定测试日期只用于许愿，不依赖运行回归的日期。
async function WishTopic() {
  const { page, get, state, click, fill, visible, idle, close } = await fixture({ wishDate: true });
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  await click('#ny2027QuickWishBtn');
  await visible('#composeSheet.open');
  const tag = '2027新年愿望';
  assert.equal(await get('#composeTags').inputValue(), tag);
  assert.equal(await get('#f_target').inputValue(), '');
  assert.equal(await get('#f_mood').inputValue(), '心跳加速');
  await click('#composeSheet [data-remove-tag]');
  assert.equal(await get('#composeTags').inputValue(), '');
  await fill('#composeText', '留在朋友之间的小记');
  await click('[data-compose-vis=friends]');
  await fill('#composeTagsInput', '晚霞 运动 美术 校园 ');
  await get('#composeTagsInput').press('Enter');
  await page.evaluate(() => closeAllSheets());
  await idle('#composeSheet.open');
  await click('#ny2027QuickWishBtn');
  await visible('[data-compose-vis=friends].active');
  await click('.ny-join-draft');
  assert.equal(await get('#composeTags').inputValue(), '晚霞 运动 美术 校园');
  assert.equal(await get('#composeText').inputValue(), '留在朋友之间的小记');
  await page.locator('#composeSheet [data-remove-tag]').last().click();
  await click('.ny-join-draft');
  assert.equal(await get('#composeTags').inputValue(), '晚霞 运动 美术 ' + tag);
  await page.evaluate(() => closeAllSheets());
  await idle('#composeSheet.open');
  await click('#ny2027QuickWishBtn');
  await visible('[data-compose-vis=friends].active');
  assert.equal(await page.locator('.ny-join-draft').count(), 0);
  await click('#submitPostBtn');
  await idle('#composeSheet.open');
  assert.deepEqual(state.writes[0].tags, ['晚霞', '运动', '美术', tag]);
  assert.equal(state.writes[0].meta.visibility, 'friends');
  pass('新帖可移除许愿标签，旧草稿主动加入，四个标签不挤掉，重进和提交不重复');
  await close();
}

async function SchoolAndSession() {
  const { page, click, visible, idle, close } = await fixture({ width: 320, height: 668, reduced: true });
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  const bounds = await page.locator('#schoolFilterRow button').evaluateAll((buttons) =>
    buttons.map((b) => {
      const { left, right, height, width } = b.getBoundingClientRect();
      return left >= 0 && right <= innerWidth && width >= 44 && height >= 44;
    }));
  assert.deepEqual(bounds, Array(6).fill(true));
  for (const school of ['sichu', 'sancai', 'all']) {
    await click('[data-school-filter="' + school + '"]');
    const selected = page.locator('#schoolFilterRow [aria-pressed=true]');
    assert.equal(await selected.count(), 1);
    assert.equal(await selected.getAttribute('data-school-filter'), school);
  }
  pass('320px 宽度完整显示四校、全部和找同学，切换后只有当前频道处于按下状态');
  await click('#openAiFishTopBtn');
  await visible('#aiChatSheet.open');
  await page.evaluate(() => {
    const current = ui.ai.sessions[0];
    current.messages = [{ role: 'user', content: '我想保留这段对话' }];
    ui.ai.sessions.push({ id: 'other-session', title: '另一段会话', messages: [{ role: 'user', content: '你好' }] });
    renderAiSessionBar();
  });
  const other = '[data-ai-del-session="other-session"]';
  assert.equal(await page.locator('[data-ai-switch-session] [data-ai-del-session]').count(), 0);
  await click(other);
  await visible('dialog.campus-confirm[open]');
  await click('dialog.campus-confirm [value=cancel]');
  await idle('dialog.campus-confirm[open]');
  assert.equal(await page.evaluate(() => ui.ai.sessions.length), 2);
  assert.notEqual(await page.evaluate(() => ui.ai.activeSessionId), 'other-session');
  await click(other);
  await click('dialog.campus-confirm [value=accept]');
  await page.waitForFunction(() => ui.ai.sessions.length === 1);
  assert.equal(await page.evaluate(() => ui.ai.sessions[0].messages[0].content), '我想保留这段对话');
  pass('会话关闭和切换各自独立，保留与确认都不影响另一段对话');
  await close();
}

// 用本地空白子页控制握手顺序。即使在 CI 中没有 WebGL 也可覆盖加载超时与问题带入。
async function LabHandoff() {
  const { page, get, click, visible, idle, close } = await fixture({});
  await page.route(/\/lab\/index\.html(?:\?|$)/, route =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><body>实验台测试页</body>' }));
  await visible('#feedList .post-card');
  await page.evaluate(() => hideForegroundBanner());
  await click('[data-tab=games]');
  assert.equal(await page.locator('link[rel=prefetch][as=document]').count(), 0);
  await click('[data-chem-preset=titration]');
  const frame = page.frameLocator('#chemLabFrame').locator('body');
  const reply = msg => frame.evaluate((_, { msg, target }) => window.parent.postMessage(msg, target), { msg, target: origin });
  await reply({ type: 'chembench:inited' });
  await get('#chemLabRetryBtn').waitFor({ state: 'visible', timeout: 12500 });
  assert.equal(await get('#chemLabAskFishBtn').isDisabled(), true);
  const before = await page.evaluate(() => history.length);
  await click('#chemLabRetryBtn');
  assert.equal(await page.evaluate(() => history.length), before);
  assert.ok((await get('#chemLabFrame').getAttribute('src')).includes('preset=titration'));
  await frame.evaluate(() => {
    window.labMessages = [];
    window.addEventListener('message', e => {
      window.labMessages.push(e.data);
      if (e.data?.type === 'chembench:init') document.body.dataset.init = e.data.recipe?.preset;
      if (e.data?.type === 'chembench:question') document.body.dataset.question = e.data.requestId;
      if (e.data?.type === 'chembench:pauseView') document.body.dataset.paused = String(e.data.paused);
    });
  });
  await reply({ type: 'chembench:ready', capabilities: ['observation'] });
  const sent = selector => page.frameLocator('#chemLabFrame').locator('body' + selector).waitFor({ state: 'attached' });
  await sent('[data-init=titration]');
  await visible('#chemLabLoadingTip');
  await reply({ type: 'chembench:inited' });
  await idle('#chemLabLoadingTip');
  pass('实验台须完成双向确认，超时重试保留预设和返回层级，进入游戏页不预取其他游戏');

  const observe = async () => {
    await frame.evaluate(() => { delete document.body.dataset.question; });
    await click('#chemLabAskFishBtn');
    await sent('[data-question]');
    const requestId = Number(await frame.getAttribute('data-question'));
    const observation = { title: '模拟滴定', metricsText: 'pH 7.0', equations: ['H⁺ + OH⁻ → H₂O'] };
    await reply({ type: 'chembench:observation', requestId, observation });
    await visible('#chemQuestionPreview');
  };
  await observe();
  const text = get('#chemQuestionPreview textarea');
  assert.match(await text.inputValue(), /pH 7\.0.*H₂O/);
  await text.fill('为什么曲线在这里变陡？');
  await click('#chemQuestionPreview [value=use]');
  await visible('#aiChatSheet.open');
  assert.equal(await get('#aiChatInput').inputValue(), '为什么曲线在这里变陡？');
  await click('#aiChatSheet [data-close-sheet]');
  await visible('#chemLabOverlay');
  await sent('[data-paused=false]');
  assert.deepEqual(await frame.evaluate(() => window.labMessages.filter(m => m.type === 'chembench:pauseView').map(m => m.paused)), [true, false]);
  await observe();
  assert.equal(await get('#chemQuestionPreview [value=use]').isDisabled(), true);
  assert.equal(await get('#aiChatInput').inputValue(), '为什么曲线在这里变陡？');
  assert.equal(await page.evaluate(() => window.mockAI.requests.length), 0);
  pass('实验问题可改、带入不发送，按返回恢复原实验，已有大肥鱼草稿不能被覆盖');
  await close();
}

// CAMPUS_ONLY=Swipe,AI 只跑列出的用例
const only = (process.env.CAMPUS_ONLY || '').split(',').filter(Boolean);
const run = async (test) => {
  if (!only.length || only.includes(test.name)) await test();
};
try {
  await run(Guest);
  await run(Feed);
  await run(Hot);
  await run(OldFeed);
  await run(Delete);
  await run(Photo);
  await run(Message);
  await run(Race);
  await run(Token);
  await run(DraftPrivacy);
  await run(Compose);
  await run(AI);
  await run(AIScenes);
  await run(Pay);
  await run(Roleplay);
  await run(CustomRoles);
  await run(LegacyRoles);
  await run(RoleplayRestore);
  await run(StudioRoles);
  await run(Share);
  await run(Forms);
  await run(Ledger);
  await run(Small);
  await run(Swipe);
  await run(Keyboard);
  await run(MotionPack);
  await run(Identity);
  await run(PayAccount);
  await run(MarketPrice);
  await run(Contact);
  await run(Drafts);
  await run(SchoolPost);
  await run(StaleFeed);
  await run(PayParts);
  await run(AIKeep);
  await run(UpdatePlatform);
  await run(LoginResume);
  await run(Invite);
  if (!nativePlatform) await run(InviteAdmin);
  await run(Redeem);
  if (!nativePlatform) await run(RedeemAdmin);
  await run(Mute);
  await run(Checkin);
  await run(MultiPhoto);
  await run(ChatImage);
  await run(Threads);
  await run(FishDraft);
  await run(Fish);
  await run(FishNotify);
  await run(OnlineOnce);
  if (!nativePlatform) await run(ModerationAdmin);
  await run(Landing);
  await run(BackToTop);
  await run(RetryCooldown);
  await run(SearchScope);
  await run(ComposeScope);
  await run(StickyHead);
  await run(UndoToast);
  await run(AlertMerge);
  await run(TagField);
  await run(WishTopic);
  await run(SchoolAndSession);
  await run(LabHandoff);
  await run(InlineErrors);
  await run(LongPost);
  await run(SocialPoll);
  await run(PostAlerts);
  await run(DeepLinkMissing);
  await run(FeedPaging);
  await run(ServerSearch);
  await run(DeepLinkServer);
  await run(CloudBookmark);
  await run(Footprints);
  await run(HelpLine);
  await run(Polish);
  await run(Legacy);
  if (!nativePlatform) await run(Admin);
  assert.deepEqual(errors, []);
  console.log('PASS total', passes.length);
} finally {
  server.close();
  await browser.close();
}
