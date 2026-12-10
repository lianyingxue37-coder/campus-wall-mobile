/**
 * 纸飞机校园墙（子华 × 三彩）· 冷启动运营管理后台逻辑
 * - 基于 Supabase Auth JWT + public.campus_admins RLS 安全鉴权（绝不暴露 service_role）
 * - 支持全站实时公告、自定义身份冷启动发帖、一键暖场模板包、帖子审核/置顶/删评、举报队列、高清推广海报导出
 */
(function () {
  'use strict';

  const Cloud = window.CampusCloud;
  const Mod = window.CampusModeration;
  const D = window.CampusData;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const state = {
    authMode: 'login',
    panel: 'overview',
    postFilter: 'all',
    postQuery: '',
    adminEmail: '',
    posts: [],
    reports: [],
    users: [],
    announcement: { enabled: false, tag: '官方公告', text: '' },
    posterBgImg: null,
    iconImg: null,
    zihuaImg: null,
    sancaiImg: null,
  };

  // 冷启动精选运营模板包（勾选后一键写入真实云端）
  const COLD_START_PACK = [
    {
      id: 'pack_welcome',
      type: 'study',
      pinned: true,
      author: '纸飞机小助手',
      college: '子华 × 三彩 官方运营',
      avatarBg: '#007AFF',
      avatarText: '纸',
      isAnonymous: false,
      content: '✈️ 欢迎来到纸飞机校园墙！主打服务巩义市子华初级中学 × 巩义市三彩实验学校（也欢迎周边同学加入）。表白传纸条、匿名树洞、失物招领、闲置面交、放学拼车、投票与自研格斗小游戏《断链》一站搞定，点右下角「+」发出你的第一架纸飞机吧！',
      tags: ['官方公告', '纸飞机开站', '子华×三彩'],
      meta: { pinned: true },
    },
    {
      id: 'pack_poll',
      type: 'poll',
      pinned: false,
      author: '纸飞机小助手',
      college: '子华 × 三彩 联校调研',
      avatarBg: '#5856D6',
      avatarText: '投',
      isAnonymous: false,
      content: '【双校首期投票】大家平时在纸飞机里最常用哪类功能？投出你的一票，我们会优先把呼声最高的板块做得更顺手！',
      tags: ['子华×三彩', '校园投票', '功能共创'],
      meta: {
        endsIn: '长期有效',
        options: [
          { id: 'opt1', label: '💘 表白传纸条 & 匿名树洞', votes: 0 },
          { id: 'opt2', label: '🛍️ 校门口二手闲置 & 错题笔记', votes: 0 },
          { id: 'opt3', label: '🔍 失物招领 & 寻校园卡', votes: 0 },
          { id: 'opt4', label: '🎮 课间玩《断链》1V1 格斗', votes: 0 },
        ],
      },
    },
    {
      id: 'pack_secret',
      type: 'secret',
      pinned: false,
      author: '纸飞机折痕 #101',
      college: '匿名树洞',
      avatarBg: '#AF52DE',
      avatarText: '洞',
      isAnonymous: true,
      content: '新开的纸飞机树洞～最近不管是写作业、备考月考，还是有什么不好意思当面开口的小心事，都可以匿名留在评论区，路过的子华和三彩同学互相给个抱抱吧。',
      tags: ['匿名树洞', '互道晚安', '纸飞机'],
      meta: { mood: '温暖开张', hugs: 0 },
    },
    {
      id: 'pack_market',
      type: 'study',
      pinned: false,
      author: '纸飞机小助手',
      college: '安全与认证提醒',
      avatarBg: '#34C759',
      avatarText: '安',
      isAnonymous: false,
      content: '【双校认证 & 闲置安全小贴士】在「我的」里点选「子华中学」或「三彩实验」，发帖就能自动亮出对应小校徽！二手闲置与失物认领建议在放学后校门口当面核对交接，完成后可一键点「标记已出 / 已找回」哦～',
      tags: ['子华中学', '三彩实验', '安全提醒'],
      meta: {},
    },
  ];

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let toastTimer = 0;
  function toast(text, tone = 'green') {
    const colors = { green: '#30D158', blue: '#0A84FF', orange: '#FF9F0A', red: '#FF453A' };
    $('#adminToastDot').style.background = colors[tone] || colors.green;
    $('#adminToastText').textContent = text;
    $('#adminToast').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('#adminToast').classList.remove('show'), 2500);
  }

  async function api(endpoint, options = {}) {
    const cfg = Cloud.getConfig();
    const sess = Cloud.getSession();
    const res = await fetch(`${cfg.url}${endpoint}`, {
      ...options,
      headers: Object.assign(
        {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${(sess && sess.access_token) || cfg.anonKey}`,
        },
        options.headers || {}
      ),
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!res.ok) {
      throw new Error((data && (data.msg || data.message || data.error_description || data.error)) || `HTTP ${res.status}`);
    }
    return data;
  }

  async function verifyAdminAccess() {
    const sess = Cloud.getSession();
    if (!sess || !sess.user || !sess.user.email) return false;
    const rows = await api(`/rest/v1/campus_admins?email=eq.${encodeURIComponent(sess.user.email.toLowerCase())}&limit=1`);
    if (Array.isArray(rows) && rows.length > 0) {
      state.adminEmail = sess.user.email;
      return true;
    }
    return false;
  }

  async function loadAllData() {
    const [posts, reports, users, settings] = await Promise.all([
      api('/rest/v1/campus_posts?order=created_at.desc&limit=120&select=*,campus_comments(*)'),
      api('/rest/v1/campus_reports?order=created_at.desc&limit=100'),
      api('/rest/v1/campus_profiles?order=created_at.desc&limit=200'),
      api('/rest/v1/campus_settings?key=eq.announcement&limit=1'),
    ]);
    state.posts = Array.isArray(posts) ? posts : [];
    state.reports = Array.isArray(reports) ? reports : [];
    state.users = Array.isArray(users) ? users : [];
    const annRow = Array.isArray(settings) && settings[0] ? settings[0].value : null;
    if (annRow) {
      state.announcement = {
        enabled: Boolean(annRow.enabled),
        tag: annRow.tag || '官方公告',
        text: annRow.text || '',
      };
    }
    renderAll();
  }

  function renderAll() {
    renderOverview();
    renderPosts();
    renderReports();
    renderUsers();
    const badge = $('#reportCountBadge');
    badge.textContent = String(state.reports.length);
    badge.classList.toggle('hidden', state.reports.length === 0);
  }

  function renderOverview() {
    const activeCount = state.posts.filter((p) => p.status === 'active').length;
    const reviewCount = state.posts.filter((p) => p.status === 'review').length;
    const commentCount = state.posts.reduce((s, p) => s + ((p.campus_comments && p.campus_comments.length) || 0), 0);

    $('#statGrid').innerHTML = `
      <div class="stat-card">
        <div class="stat-card-label">活跃展示帖子</div>
        <div class="stat-card-value" style="color:var(--hig-blue)">${activeCount}</div>
        <div class="stat-card-sub">总库帖子 ${state.posts.length} 条</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">待审核 / 举报</div>
        <div class="stat-card-value" style="color:${reviewCount + state.reports.length > 0 ? 'var(--hig-orange)' : 'var(--hig-green)'}">${reviewCount} / ${state.reports.length}</div>
        <div class="stat-card-sub">待审帖 / 未处理举报</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">注册校园用户</div>
        <div class="stat-card-value">${state.users.length}</div>
        <div class="stat-card-sub">真实邮箱认证账号</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">累计互动评论</div>
        <div class="stat-card-value">${commentCount}</div>
        <div class="stat-card-sub">全校实时评论总数</div>
      </div>
    `;

    $('#annEnabledSwitch').classList.toggle('on', Boolean(state.announcement.enabled));
    $('#annTagInput').value = state.announcement.tag || '官方公告';
    $('#annTextInput').value = state.announcement.text || '';
  }

  function renderColdStartPack() {
    $('#coldStartPackList').innerHTML = COLD_START_PACK.map(
      (item, idx) => `
      <label class="pack-item">
        <input type="checkbox" data-pack-idx="${idx}" checked />
        <div>
          <div class="pack-meta">${item.pinned ? '📌 置顶 · ' : ''}${esc(item.author)} · ${esc(item.type)}</div>
          <div class="pack-text">${esc(item.content)}</div>
        </div>
      </label>
    `
    ).join('');
  }

  function renderCsExtraFields() {
    const t = $('#csType').value;
    const box = $('#csExtraFields');
    if (t === 'poll') {
      box.innerHTML = `
        <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;">
          <label class="field-label" style="margin-bottom:0">投票选项（至少填 2 项）</label>
          <input class="field-input" id="csOpt1" placeholder="选项 1" />
          <input class="field-input" id="csOpt2" placeholder="选项 2" />
          <input class="field-input" id="csOpt3" placeholder="选项 3（可选）" />
        </div>`;
    } else if (t === 'market') {
      box.innerHTML = `
        <div class="form-row-2" style="margin-top:10px;">
          <div><label class="field-label">价格 (¥)</label><input class="field-input" id="csPrice" type="number" value="99" /></div>
          <div><label class="field-label">自提地点</label><input class="field-input" id="csCampus" value="校内自提" /></div>
        </div>`;
    } else if (t === 'lost') {
      box.innerHTML = `
        <div class="form-row-2" style="margin-top:10px;">
          <div><label class="field-label">物品名称</label><input class="field-input" id="csItemName" placeholder="如：校园卡" /></div>
          <div><label class="field-label">地点</label><input class="field-input" id="csLocation" placeholder="如：二食堂" /></div>
        </div>`;
    } else if (t === 'carpool') {
      box.innerHTML = `
        <div class="form-row-2" style="margin-top:10px;">
          <div><label class="field-label">出发地 → 目的地</label><input class="field-input" id="csRoute" placeholder="子华/三彩校门口 -> 市区" /></div>
          <div><label class="field-label">时间与费用</label><input class="field-input" id="csDepart" placeholder="周五 17:30 · AA ¥25" /></div>
        </div>`;
    } else {
      box.innerHTML = '';
    }
  }

  function renderPosts() {
    let list = state.posts.slice();
    if (state.postFilter === 'active') list = list.filter((p) => p.status === 'active');
    else if (state.postFilter === 'review') list = list.filter((p) => p.status === 'review');
    else if (state.postFilter === 'pinned') list = list.filter((p) => p.meta && p.meta.pinned);

    const q = state.postQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((p) =>
        [p.content, p.author_name, p.college, ...(p.tags || [])].filter(Boolean).join(' ').toLowerCase().includes(q)
      );
    }

    const el = $('#adminPostList');
    if (!list.length) {
      el.innerHTML = `<div class="empty-card">当前筛选下暂无帖子，去「冷启动发帖」发布第一批暖场内容吧！</div>`;
      return;
    }

    el.innerHTML = list
      .map((p) => {
        const pinned = Boolean(p.meta && p.meta.pinned);
        const comments = p.campus_comments || [];
        return `
        <article class="item-card">
          <div class="item-head">
            <div class="item-badges">
              <span class="badge ${p.status === 'active' ? 'green' : 'orange'}">${p.status === 'active' ? '展示中' : '待审核'}</span>
              ${pinned ? '<span class="badge blue">📌 已置顶</span>' : ''}
              <span class="badge blue">${esc(p.type)}</span>
              <strong style="font-size:14px">${esc(p.author_name)}</strong>
              <span style="font-size:12px;color:var(--hig-text-3)">${esc(p.college)} · ${D.formatRelativeTime(new Date(p.created_at).getTime())}</span>
            </div>
            <span style="font-size:12px;color:var(--hig-text-3)" class="tabular-nums">赞 ${p.likes_count || 0} · 评 ${comments.length} · 举报 ${p.report_count || 0}</span>
          </div>
          <div class="item-body">${esc(p.content)}</div>
          <div class="item-actions">
            <button type="button" class="btn-ghost lg-tactile" data-post-op="pin" data-id="${p.id}">${pinned ? '取消置顶' : '📌 置顶'}</button>
            ${
              p.status !== 'active'
                ? `<button type="button" class="btn-ghost lg-tactile" data-post-op="approve" data-id="${p.id}">✅ 恢复上架</button>`
                : `<button type="button" class="btn-ghost lg-tactile" data-post-op="hide" data-id="${p.id}">👁️ 隐藏转审</button>`
            }
            <button type="button" class="btn-ghost btn-danger lg-tactile" data-post-op="delete" data-id="${p.id}">🗑️ 永久删除</button>
          </div>
          ${
            comments.length
              ? `<div style="padding-top:8px;border-top:0.5px solid var(--hig-divider);display:flex;flex-direction:column;gap:6px;">
                   ${comments
                     .map(
                       (c) => `
                     <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;color:var(--hig-text-2)">
                       <span><strong>${esc(c.author_name)}</strong>：${esc(c.content)}</span>
                       <button type="button" class="btn-ghost btn-danger" style="height:26px;padding:0 9px;font-size:11.5px" data-del-comment="${c.id}">删评</button>
                     </div>`
                     )
                     .join('')}
                 </div>`
              : ''
          }
        </article>`;
      })
      .join('');
  }

  function renderReports() {
    const el = $('#adminReportList');
    if (!state.reports.length) {
      el.innerHTML = `<div class="empty-card">🎉 当前没有待处理的举报记录。</div>`;
      return;
    }
    const postMap = new Map(state.posts.map((p) => [p.id, p]));
    el.innerHTML = state.reports
      .map((r) => {
        const post = postMap.get(r.post_id);
        return `
        <article class="item-card">
          <div class="item-head">
            <div class="item-badges">
              <span class="badge red">举报原因：${esc(r.reason)}</span>
              <span style="font-size:12px;color:var(--hig-text-3)">${D.formatRelativeTime(new Date(r.created_at).getTime())}</span>
            </div>
          </div>
          <div class="item-body">${post ? `关联帖子（${esc(post.author_name)}）：${esc(post.content)}` : '关联帖子已被删除'}</div>
          <div class="item-actions">
            ${post ? `<button type="button" class="btn-ghost lg-tactile" data-report-op="keep" data-rid="${r.id}" data-pid="${post.id}">驳回举报并保留</button>` : ''}
            ${post ? `<button type="button" class="btn-ghost btn-danger lg-tactile" data-report-op="remove" data-rid="${r.id}" data-pid="${post.id}">删除该违规帖</button>` : ''}
            <button type="button" class="btn-ghost lg-tactile" data-report-op="dismiss" data-rid="${r.id}">移除记录</button>
          </div>
        </article>`;
      })
      .join('');
  }

  function renderUsers() {
    const el = $('#adminUserList');
    if (!state.users.length) {
      el.innerHTML = `<div class="empty-card">暂无已注册校园用户。</div>`;
      return;
    }
    el.innerHTML = state.users
      .map(
        (u) => `
      <article class="item-card" style="flex-direction:row;align-items:center;justify-content:space-between;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="width:40px;height:40px;border-radius:50%;background:${esc(u.avatar_bg || '#007AFF')};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;">
            ${esc((u.nickname || '校').slice(0, 1))}
          </div>
          <div>
            <div style="font-size:15px;font-weight:700">${esc(u.nickname)} <span style="font-size:12px;font-weight:500;color:var(--hig-text-3)">${esc(u.college)}</span></div>
            <div style="font-size:12.5px;color:var(--hig-text-3)">${esc(u.email)} · 匿名花名：${esc(u.anon_alias)}</div>
          </div>
        </div>
        <span style="font-size:12px;color:var(--hig-text-4)">${D.formatRelativeTime(new Date(u.created_at).getTime())}</span>
      </article>`
      )
      .join('');
  }

  // ─── 高清 1080×1920 冷启动推广海报 Canvas 合成器 ───────────
  function drawPoster() {
    const canvas = $('#posterCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;

    const title = ($('#posterTitleInput')?.value || '纸飞机校园墙').trim();
    const sub = ($('#posterSubInput')?.value || '主打服务子华 × 三彩 · 表白 · 树洞 · 失物 · 闲置 · 拼车 · 《断链》').trim();
    const phone = ($('#posterPhoneInput')?.value || '18530993088').trim();
    const qq = ($('#posterQqInput')?.value || '1139631444').trim();
    const url = ($('#posterUrlInput')?.value || 'https://campus-wall-mobile.pages.dev/').trim();

    // 背景底图（优先使用生成的 Apple 级 Liquid Glass 海报底图，加载前平滑渐变兜底）
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#eef5ff');
    grad.addColorStop(0.5, '#f6f7fb');
    grad.addColorStop(1, '#eaf0ff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    if (state.posterBgImg && state.posterBgImg.complete && state.posterBgImg.naturalWidth > 0) {
      const img = state.posterBgImg;
      const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }

    // 顶部柔和亮白渐变遮罩确保中文字体极致清晰
    const topFade = ctx.createLinearGradient(0, 0, 0, 560);
    topFade.addColorStop(0, 'rgba(248, 250, 255, 0.94)');
    topFade.addColorStop(0.68, 'rgba(248, 250, 255, 0.72)');
    topFade.addColorStop(1, 'rgba(248, 250, 255, 0)');
    ctx.fillStyle = topFade;
    ctx.fillRect(0, 0, W, 560);

    // 顶部应用图标 + 品牌胶囊
    if (state.iconImg && state.iconImg.complete && state.iconImg.naturalWidth > 0) {
      ctx.save();
      roundRectPath(ctx, W / 2 - 64, 92, 128, 128, 30);
      ctx.clip();
      ctx.drawImage(state.iconImg, W / 2 - 64, 92, 128, 128);
      ctx.restore();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#1c1c1e';
    ctx.font = '800 84px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(title, W / 2, 326);

    ctx.fillStyle = '#007aff';
    ctx.font = '700 34px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('一只纸飞机，飞跃子华与三彩', W / 2, 386);

    ctx.fillStyle = '#48484a';
    ctx.font = '500 26px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(sub, W / 2, 444);

    // 子华 × 三彩 双校徽联名磨砂徽章胶囊
    const pillW = 420;
    const pillH = 74;
    const pillX = (W - pillW) / 2;
    const pillY = 472;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 122, 255, 0.14)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    roundRectPath(ctx, pillX, pillY, pillW, pillH, 37);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(0, 122, 255, 0.22)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, pillX, pillY, pillW, pillH, 37);
    ctx.stroke();

    if (state.zihuaImg && state.zihuaImg.complete && state.zihuaImg.naturalWidth > 0) {
      ctx.drawImage(state.zihuaImg, pillX + 16, pillY + 9, 56, 56);
    }
    if (state.sancaiImg && state.sancaiImg.complete && state.sancaiImg.naturalWidth > 0) {
      ctx.drawImage(state.sancaiImg, pillX + pillW - 72, pillY + 9, 56, 56);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#1c1c1e';
    ctx.font = '800 32px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('子华 × 三彩', W / 2, pillY + 49);

    // 底部 Liquid Glass 信息卡（包含网址、电话 18530993088、QQ 1139631444）
    const cardX = 64;
    const cardY = H - 458;
    const cardW = W - 128;
    const cardH = 384;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.14)';
    ctx.shadowBlur = 46;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
    roundRectPath(ctx, cardX, cardY, cardW, cardH, 42);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.98)';
    ctx.lineWidth = 3;
    roundRectPath(ctx, cardX, cardY, cardW, cardH, 42);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#007aff';
    ctx.font = '700 26px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('Web 网页版 · Android APK · iPhone 主屏幕直装', cardX + 48, cardY + 68);

    ctx.fillStyle = '#1c1c1e';
    ctx.font = '700 34px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('浏览器直访：', cardX + 48, cardY + 128);

    ctx.fillStyle = '#3a3a3c';
    ctx.font = '600 24px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(url.replace(/^https?:\/\//, ''), cardX + 48, cardY + 174);

    // 分割线
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 48, cardY + 216);
    ctx.lineTo(cardX + cardW - 48, cardY + 216);
    ctx.stroke();

    // 联系方式：电话（微信同号）+ 官方 QQ 群 并排清晰展示
    ctx.fillStyle = '#6c6c70';
    ctx.font = '600 24px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('开发者电话（微信同号，可搜号添加）', cardX + 48, cardY + 266);
    ctx.fillText('官方 QQ 交流群', cardX + 540, cardY + 266);

    ctx.fillStyle = '#1c1c1e';
    ctx.font = '800 38px -apple-system, "SF Pro Display", sans-serif';
    ctx.fillText(phone, cardX + 48, cardY + 324);
    ctx.fillStyle = '#248a3d';
    ctx.font = '700 22px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('微信同号', cardX + 332, cardY + 321);

    ctx.fillStyle = '#1c1c1e';
    ctx.font = '800 38px -apple-system, "SF Pro Display", sans-serif';
    ctx.fillText(qq, cardX + 540, cardY + 324);
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function preloadPosterAssets() {
    const bg = new Image();
    bg.onload = () => { state.posterBgImg = bg; drawPoster(); };
    bg.src = 'icons/poster-bg.png';

    const ic = new Image();
    ic.onload = () => { state.iconImg = ic; drawPoster(); };
    ic.src = 'icons/icon-512.png';

    const zh = new Image();
    zh.onload = () => { state.zihuaImg = zh; drawPoster(); };
    zh.src = 'icons/school-zihua.png';

    const sc = new Image();
    sc.onload = () => { state.sancaiImg = sc; drawPoster(); };
    sc.src = 'icons/school-sancai.png';
  }

  function switchPanel(name) {
    state.panel = name;
    $$('.admin-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${name}`));
    $$('#adminNavTabs .lg-tab').forEach((b) => b.classList.toggle('active', b.dataset.panel === name));
    window.LiquidGlass && window.LiquidGlass.syncTabGroup($('#adminNavTabs'));
    if (name === 'poster') drawPoster();
  }

  async function enterDashboard() {
    $('#authGate').classList.add('hidden');
    $('#adminApp').classList.remove('hidden');
    $('#adminCurrentEmail').textContent = state.adminEmail;
    window.LiquidGlass && window.LiquidGlass.bindTabs();
    renderColdStartPack();
    renderCsExtraFields();
    preloadPosterAssets();
    await loadAllData();
    switchPanel('overview');
  }

  function bindEvents() {
    // 门禁登录/激活切换
    $('#adminAuthTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-amode]');
      if (!btn) return;
      state.authMode = btn.dataset.amode;
      $$('#adminAuthTabs .lg-tab').forEach((b) => b.classList.toggle('active', b === btn));
      window.LiquidGlass && window.LiquidGlass.syncTabGroup($('#adminAuthTabs'));
      $('#adminAuthSubmit').textContent = state.authMode === 'activate' ? '激活管理员账号并登录' : '登录运营后台';
    });

    $('#adminAuthForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = $('#adminEmail').value.trim().toLowerCase();
      const password = $('#adminPass').value.trim();
      const btn = $('#adminAuthSubmit');
      btn.disabled = true;
      btn.textContent = '验证中...';
      try {
        if (state.authMode === 'activate') {
          await Cloud.signUp({ email, password, nickname: '纸飞机管理员', college: '子华 × 三彩 官方运营', anonAlias: '纸飞机管家 #001' });
        } else {
          await Cloud.signIn(email, password);
        }
        const ok = await verifyAdminAccess();
        if (!ok) {
          Cloud.signOut();
          throw new Error('该邮箱不在管理员白名单内，已拒绝访问');
        }
        toast('超级管理员身份验证通过', 'green');
        await enterDashboard();
      } catch (err) {
        toast(err.message || '登录失败', 'red');
      } finally {
        btn.disabled = false;
        btn.textContent = state.authMode === 'activate' ? '激活管理员账号并登录' : '登录运营后台';
      }
    });

    $('#adminNavTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-panel]');
      if (btn) switchPanel(btn.dataset.panel);
    });

    document.addEventListener('click', (e) => {
      const jump = e.target.closest('[data-jump-panel]');
      if (jump) switchPanel(jump.dataset.jumpPanel);
    });

    $('#adminRefreshBtn').addEventListener('click', () => loadAllData().then(() => toast('数据已刷新', 'blue')));
    $('#adminThemeBtn').addEventListener('click', () => {
      document.body.classList.toggle('theme-dark');
      $('#adminThemeBtn').textContent = document.body.classList.contains('theme-dark') ? '☀️' : '🌙';
    });
    $('#adminLogoutBtn').addEventListener('click', () => {
      Cloud.signOut();
      $('#adminApp').classList.add('hidden');
      $('#authGate').classList.remove('hidden');
      toast('已安全退出后台', 'blue');
    });

    // 全站公告保存
    $('#annEnabledSwitch').addEventListener('click', () => {
      state.announcement.enabled = !state.announcement.enabled;
      $('#annEnabledSwitch').classList.toggle('on', state.announcement.enabled);
    });
    $('#saveAnnBtn').addEventListener('click', async () => {
      const payload = {
        enabled: state.announcement.enabled,
        tag: ($('#annTagInput').value || '官方公告').trim(),
        text: ($('#annTextInput').value || '').trim(),
      };
      try {
        await api('/rest/v1/campus_settings?on_conflict=key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({ key: 'announcement', value: payload, updated_at: new Date().toISOString() }),
        });
        state.announcement = payload;
        toast('全站公告已实时更新', 'green');
      } catch (err) {
        toast(`保存失败：${err.message}`, 'red');
      }
    });

    // 冷启动身份预设联动
    $('#csIdentityPreset').addEventListener('change', () => {
      const v = $('#csIdentityPreset').value;
      if (v === 'official') {
        $('#csAuthorName').value = '纸飞机小助手';
        $('#csCollege').value = '子华 × 三彩 官方运营';
      } else if (v === 'zihua') {
        $('#csAuthorName').value = '子华小助手';
        $('#csCollege').value = '子华中学 · 官方服务';
      } else if (v === 'sancai') {
        $('#csAuthorName').value = '三彩小助手';
        $('#csCollege').value = '三彩实验 · 官方服务';
      } else if (v === 'anon') {
        $('#csAuthorName').value = D.pickAnonAlias();
        $('#csCollege').value = '匿名树洞';
      } else {
        $('#csAuthorName').value = '';
        $('#csCollege').value = '子华中学 · 八年级';
      }
    });
    $('#csType').addEventListener('change', renderCsExtraFields);

    // 单条精发
    $('#csPublishBtn').addEventListener('click', async () => {
      const content = $('#csContent').value.trim();
      if (!content) return toast('请先输入正文内容', 'orange');
      const t = $('#csType').value;
      const preset = $('#csIdentityPreset').value;
      const authorName = ($('#csAuthorName').value || '纸飞机小助手').trim();
      const college = ($('#csCollege').value || '子华 × 三彩 官方运营').trim();
      const tags = ($('#csTags').value || '').trim().split(/[\s,#，]+/).filter(Boolean);
      const pinned = $('#csPinnedCheck').checked;
      const meta = pinned ? { pinned: true } : {};

      if (t === 'poll') {
        const opts = [$('#csOpt1')?.value, $('#csOpt2')?.value, $('#csOpt3')?.value].map((x) => (x || '').trim()).filter(Boolean);
        if (opts.length < 2) return toast('投票至少需要 2 个选项', 'orange');
        meta.endsIn = '进行中';
        meta.options = opts.map((label, i) => ({ id: `opt${i + 1}`, label, votes: 0 }));
      } else if (t === 'market') {
        meta.price = Number($('#csPrice')?.value) || 50;
        meta.condition = '95 新';
        meta.category = '数码';
        meta.campus = ($('#csCampus')?.value || '校内自提').trim();
        meta.sold = false;
      } else if (t === 'lost') {
        meta.lostKind = 'found';
        meta.itemName = ($('#csItemName')?.value || '校园物品').trim();
        meta.location = ($('#csLocation')?.value || '校内').trim();
        meta.area = '教学楼';
        meta.resolved = false;
      } else if (t === 'carpool') {
        const parts = ($('#csRoute')?.value || '子华/三彩校门口 -> 市区').split(/->|→|-/);
        meta.carpoolKind = '拼车出行';
        meta.from = (parts[0] || '校门口').trim();
        meta.to = (parts[1] || '市区').trim();
        meta.departTime = ($('#csDepart')?.value || '本周末').trim();
        meta.cost = 'AA';
        meta.totalSeats = 4;
        meta.takenSeats = 1;
      } else if (t === 'confess') {
        meta.target = '校园里的你';
        meta.mood = '心动瞬间';
      } else if (t === 'secret') {
        meta.mood = '匿名倾诉';
        meta.hugs = 0;
      }

      let mediaUrls = [];
      const file = $('#csPhotoInput').files && $('#csPhotoInput').files[0];
      if (file) {
        try {
          toast('正在压缩并上传实拍图...', 'blue');
          const compressed = await Mod.compressImageFile(file);
          const url = await Cloud.uploadImage(compressed.blob);
          if (url) mediaUrls = [url];
        } catch (err) {
          return toast(`图片上传失败：${err.message}`, 'red');
        }
      }

      const sess = Cloud.getSession();
      try {
        await api('/rest/v1/campus_posts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: t,
            author_id: sess.user.id,
            author_name: authorName,
            college,
            avatar_bg: preset === 'anon' ? '#AF52DE' : '#007AFF',
            avatar_text: preset === 'anon' ? '匿' : authorName.slice(0, 1),
            is_anonymous: preset === 'anon' || t === 'secret',
            content,
            tags: tags.length ? tags : ['官方运营'],
            media_urls: mediaUrls,
            meta,
            likes_count: 0,
            status: 'active',
          }),
        });
        $('#csContent').value = '';
        $('#csTags').value = '';
        $('#csPhotoInput').value = '';
        $('#csPinnedCheck').checked = false;
        toast('已成功发布到全校校园墙', 'green');
        await loadAllData();
      } catch (err) {
        toast(`发布失败：${err.message}`, 'red');
      }
    });

    // 一键暖场模板包
    $('#selectAllPackBtn').addEventListener('click', () => {
      const boxes = $$('[data-pack-idx]');
      const allChecked = boxes.every((b) => b.checked);
      boxes.forEach((b) => (b.checked = !allChecked));
    });

    $('#publishPackBtn').addEventListener('click', async () => {
      const selected = $$('[data-pack-idx]:checked').map((b) => COLD_START_PACK[Number(b.dataset.packIdx)]);
      if (!selected.length) return toast('请至少勾选 1 条暖场模板', 'orange');
      const sess = Cloud.getSession();
      const rows = selected.map((item) => ({
        type: item.type,
        author_id: sess.user.id,
        author_name: item.author,
        college: item.college,
        avatar_bg: item.avatarBg,
        avatar_text: item.avatarText,
        is_anonymous: item.isAnonymous,
        content: item.content,
        tags: item.tags,
        media_urls: [],
        meta: item.meta || {},
        likes_count: 0,
        status: 'active',
      }));
      try {
        await api('/rest/v1/campus_posts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(rows),
        });
        toast(`已批量发布 ${rows.length} 条冷启动暖场帖`, 'green');
        await loadAllData();
      } catch (err) {
        toast(`批量发布失败：${err.message}`, 'red');
      }
    });

    // 帖子筛选与审核操作
    $('#postFilterTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pfilter]');
      if (!btn) return;
      state.postFilter = btn.dataset.pfilter;
      $$('#postFilterTabs .lg-tab').forEach((b) => b.classList.toggle('active', b === btn));
      window.LiquidGlass && window.LiquidGlass.syncTabGroup($('#postFilterTabs'));
      renderPosts();
    });
    $('#postSearchInput').addEventListener('input', (e) => {
      state.postQuery = e.target.value;
      renderPosts();
    });

    $('#adminPostList').addEventListener('click', async (e) => {
      const delCmt = e.target.closest('[data-del-comment]');
      if (delCmt) {
        try {
          await api(`/rest/v1/campus_comments?id=eq.${encodeURIComponent(delCmt.dataset.delComment)}`, { method: 'DELETE' });
          toast('评论已删除', 'orange');
          await loadAllData();
        } catch (err) {
          toast(err.message, 'red');
        }
        return;
      }
      const btn = e.target.closest('[data-post-op]');
      if (!btn) return;
      const op = btn.dataset.postOp;
      const id = btn.dataset.id;
      const post = state.posts.find((p) => p.id === id);
      if (!post) return;
      try {
        if (op === 'pin') {
          const nextMeta = { ...(post.meta || {}), pinned: !(post.meta && post.meta.pinned) };
          await api(`/rest/v1/campus_posts?id=eq.${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ meta: nextMeta }),
          });
          toast(nextMeta.pinned ? '已置顶该帖' : '已取消置顶', 'blue');
        } else if (op === 'approve') {
          await api(`/rest/v1/campus_posts?id=eq.${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'active' }),
          });
          toast('已恢复上架', 'green');
        } else if (op === 'hide') {
          await api(`/rest/v1/campus_posts?id=eq.${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'review' }),
          });
          toast('已隐藏转审', 'orange');
        } else if (op === 'delete') {
          await api(`/rest/v1/campus_posts?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
          toast('已永久删除', 'orange');
        }
        await loadAllData();
      } catch (err) {
        toast(err.message, 'red');
      }
    });

    // 举报操作
    $('#adminReportList').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-report-op]');
      if (!btn) return;
      const { reportOp, rid, pid } = btn.dataset;
      try {
        if (reportOp === 'keep' && pid) {
          await api(`/rest/v1/campus_posts?id=eq.${encodeURIComponent(pid)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'active', report_count: 0 }),
          });
        } else if (reportOp === 'remove' && pid) {
          await api(`/rest/v1/campus_posts?id=eq.${encodeURIComponent(pid)}`, { method: 'DELETE' });
        }
        await api(`/rest/v1/campus_reports?id=eq.${encodeURIComponent(rid)}`, { method: 'DELETE' });
        toast('举报已处理', 'green');
        await loadAllData();
      } catch (err) {
        toast(err.message, 'red');
      }
    });

    // 海报实时重绘与导出 PNG
    ['posterTitleInput', 'posterSubInput', 'posterPhoneInput', 'posterQqInput', 'posterUrlInput'].forEach((id) => {
      $(`#${id}`)?.addEventListener('input', drawPoster);
    });
    $('#redrawPosterBtn').addEventListener('click', () => { drawPoster(); toast('海报已更新', 'blue'); });
    $('#downloadPosterBtn').addEventListener('click', () => {
      drawPoster();
      const link = document.createElement('a');
      link.download = '纸飞机校园墙-冷启动推广海报.png';
      link.href = $('#posterCanvas').toDataURL('image/png');
      link.click();
      toast('高清海报 PNG 已开始下载', 'green');
    });
  }

  async function init() {
    window.LiquidGlass && window.LiquidGlass.init({ host: document.body, tier: 'lite' });
    bindEvents();
    try {
      const ok = await verifyAdminAccess();
      if (ok) {
        await enterDashboard();
      }
    } catch {
      // 保持门禁登录页
    }
  }

  init();
})();
