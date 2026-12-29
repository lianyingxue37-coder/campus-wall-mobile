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
  const AFDIAN_LINK_RE = /^https:\/\/(www\.)?(afdian\.(com|net)|ifdian\.net)\//i;
  // 这次网站发布的版本：升级版本号时 admin.html 里脚本地址的 ?v= 会跟着改
  const SITE_VERSION = (() => {
    try {
      const v = new URL(document.currentScript.src).searchParams.get('v') || '';
      return /^\d+\.\d+\.\d+$/.test(v) ? v : '';
    } catch {
      return '';
    }
  })();
  const versionBehind = (a, b) => {
    const x = String(a || '0').split('.').map(Number);
    const y = String(b || '0').split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0);
    return false;
  };
  const payChannelLabel = (ch) => (ch === 'wechat' ? '💚 微信' : ch === 'afdian' ? '⚡ 爱发电' : ch === 'alipay' ? '💙 支付宝' : '自动');

  const state = {
    authMode: 'login',
    panel: 'overview',
    postFilter: 'all',
    postSchool: 'all',
    postQuery: '',
    userSchool: 'all',
    userQuery: '',
    editingPostId: null,
    adminEmail: '',
    posts: [],
    reports: [],
    users: [],
    orders: [],
    payCodes: [],
    payPlans: [],
    orderFilter: 'open',
    aiConfig: { enabled: true, freeWeeklyTokens: 100000, subDailyTokens: 1000000, orderLimitSeconds: 600 },
    payNotify: { enabled: false, has_url: false, masked: '' },
    afdian: { enabled: false, links: {} },
    afdianLinksDirty: false,
    callbackLogs: [],
    announcement: { enabled: false, tag: '官方公告', text: '' },
    release: {
      latestVersion: '2.13.0',
      minVersion: '2.0.0',
      forceUpdate: false,
      notes: '1. 新增服务学校：巩义市第一初级中学（第一初中）、巩义市第四初级中学（第四初中），升级为子华 × 三彩 × 一初 × 四初四校联校社区\n2. 全站补齐四校注册/资料选项、专属分校专区、校徽自动识别、分享卡/海报四校徽与蓝色大肥鱼四校人设',
      apkUrl: 'https://github.com/lianyingxue37-coder/campus-wall-mobile/releases/latest/download/CampusWall-Android.apk',
    },
    sensitiveWords: [],
    posterBgImg: null,
    iconImg: null,
    zihuaImg: null,
    sancaiImg: null,
    yichuImg: null,
    sichuImg: null,
  };

  // 冷启动精选运营模板包（勾选后一键写入真实云端）
  const COLD_START_PACK = [
    {
      id: 'pack_welcome',
      type: 'study',
      pinned: true,
      author: '纸飞机小助手',
      college: '四校联校 · 官方运营',
      avatarBg: '#007AFF',
      avatarText: '纸',
      isAnonymous: false,
      content: '✈️ 欢迎来到纸飞机校园墙！主打服务巩义市子华初级中学 × 三彩实验学校 × 第一初级中学 × 第四初级中学（也欢迎周边同学加入）。表白传纸条、匿名树洞、失物招领、闲置面交、放学拼车、投票与自研格斗小游戏《断链》一站搞定，点右下角「+」发出你的第一架纸飞机吧！',
      tags: ['官方公告', '纸飞机开站', '四校联校'],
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
      content: '【四校认证 & 闲置安全小贴士】在「我的」里点选「子华中学」「三彩实验」「第一初中」或「第四初中」，发帖就能自动亮出对应小校徽！二手闲置与失物认领建议在放学后校门口当面核对交接，完成后可一键点「标记已出 / 已找回」哦～',
      tags: ['子华中学', '三彩实验', '第一初中', '第四初中', '安全提醒'],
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
    if (Cloud && Cloud.requestJson) {
      return Cloud.requestJson(endpoint, options);
    }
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
    const [posts, reports, users, settings, orders, payCodes, payPlans, notifyInfo, cbLogs] = await Promise.all([
      api('/rest/v1/campus_posts?order=created_at.desc&limit=160&select=*,campus_comments(*)'),
      api('/rest/v1/campus_reports?order=created_at.desc&limit=100'),
      Cloud.rpc('campus_admin_profiles'),
      api('/rest/v1/campus_settings?select=key,value'),
      api('/rest/v1/campus_pay_orders?order=created_at.desc&limit=120').catch(() => []),
      api('/rest/v1/campus_pay_codes?order=channel.asc,amount.asc').catch(() => []),
      api('/rest/v1/campus_pay_plans?order=sort_order.asc').catch(() => []),
      api('/rest/v1/rpc/campus_admin_get_notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => null),
      api('/rest/v1/campus_pay_callback_logs?order=created_at.desc&limit=20').catch(() => []),
      // 顺便确认数据库有没有禁言和溯源；没有的话「处理作者」不出现
      moderation.probe(),
    ]);
    state.posts = Array.isArray(posts) ? await Cloud.resolvePostMedia(posts) : [];
    state.reports = Array.isArray(reports) ? reports : [];
    state.users = Array.isArray(users) ? users : [];
    state.orders = Array.isArray(orders) ? orders : [];
    state.payCodes = Array.isArray(payCodes) ? payCodes : [];
    state.payPlans = Array.isArray(payPlans) ? payPlans : [];
    if (notifyInfo) state.payNotify = notifyInfo;
    state.callbackLogs = Array.isArray(cbLogs) ? cbLogs : [];
    const map = {};
    (Array.isArray(settings) ? settings : []).forEach((row) => {
      if (row && row.key) map[row.key] = row.value;
    });
    if (map.announcement) {
      state.announcement = {
        enabled: Boolean(map.announcement.enabled),
        tag: map.announcement.tag || '官方公告',
        text: map.announcement.text || '',
      };
    }
    if (map.ai_config) {
      state.aiConfig = { ...state.aiConfig, ...map.ai_config };
    }
    if (map.afdian_pay && typeof map.afdian_pay === 'object' && !state.afdianLinksDirty) {
      state.afdian = {
        enabled: map.afdian_pay.enabled === true,
        links: map.afdian_pay.links && typeof map.afdian_pay.links === 'object' ? map.afdian_pay.links : {},
      };
    }
    if (map.app_release && map.app_release.latestVersion) {
      state.release = { ...state.release, ...map.app_release };
    }
    if (map.sensitive_words && Array.isArray(map.sensitive_words.words)) {
      state.sensitiveWords = map.sensitive_words.words;
    }
    renderAll();
  }

  function renderAll() {
    renderOverview();
    renderPosts();
    renderReports();
    renderAiPayPanel();
    renderUsers();
    renderReleasePanel();
    const badge = $('#reportCountBadge');
    badge.textContent = String(state.reports.length);
    badge.classList.toggle('hidden', state.reports.length === 0);
    const openOrdCount = state.orders.filter((o) => o.status === 'open').length;
    const payBadge = $('#payOrderBadge');
    if (payBadge) {
      payBadge.textContent = String(openOrdCount);
      payBadge.classList.toggle('hidden', openOrdCount === 0);
    }
  }

  function renderAfdianStatus() {
    const af = state.afdian;
    const activePlans = state.payPlans.filter((p) => p.active !== false);
    const linked = state.afdianLinksDirty
      ? $$('[data-afdian-link]').filter((el) => AFDIAN_LINK_RE.test(el.value.trim())).length
      : activePlans.filter((p) => AFDIAN_LINK_RE.test(String(af.links[p.id] || ''))).length;
    $('#afdianStatusLine').textContent =
      `${state.afdianLinksDirty ? '待保存' : '当前设置'} · ${af.enabled ? '爱发电收款' : '收款码收款'} · 已填链接的套餐 ${linked}/${activePlans.length}`;
  }

  function renderAiPayPanel() {
    const ordEl = $('#adminOrderList');
    if (ordEl) {
      const userMap = new Map(state.users.map((u) => [u.id, u]));
      let list = state.orders.slice();
      if (state.orderFilter === 'open') list = list.filter((o) => o.status === 'open');
      else if (state.orderFilter === 'paid') list = list.filter((o) => o.status === 'paid');
      if (!list.length) {
        ordEl.innerHTML = `<div class="empty-card">当前筛选下暂无扫码订阅订单。</div>`;
      } else {
        ordEl.innerHTML = list
          .map((o) => {
            const u = userMap.get(o.uid);
            const chText = payChannelLabel(o.channel);
            const badgeCls = o.status === 'paid' ? 'green' : o.status === 'open' ? (o.claimed_at ? 'orange' : 'blue') : 'red';
            const badgeTxt =
              o.status === 'paid' ? '已到账发货' : o.status === 'open' ? (o.claimed_at ? '待确认到账' : '等待付款') : o.status === 'rejected' ? '已驳回' : '已取消';
            return `
              <article class="item-card">
                <div class="item-head">
                  <div class="item-badges">
                    <span class="badge ${badgeCls}">${badgeTxt}</span>
                    ${o.auto_matched ? '<span class="badge green">自动到账</span>' : ''}
                    <span class="badge blue tabular-nums">订单号 ${esc(o.code)}</span>
                    <strong>¥${Number(o.amount).toFixed(2)} · ${esc(o.plan_name || o.plan_id)}</strong>
                    <span style="font-size:12px;color:var(--hig-text-3)">${chText} · ${D.formatRelativeTime(new Date(o.created_at).getTime())}</span>
                  </div>
                </div>
                <div style="font-size:13px;color:var(--hig-text-2)">
                  用户：<strong>${esc((u && u.nickname) || o.uid)}</strong>（${esc((u && u.email) || '')}） · 付款备注：<strong>${esc(o.payer_note || '未填')}</strong>
                </div>
                ${o.reason ? `<div style="font-size:12px;color:var(--hig-text-3)">处理说明：${esc(o.reason)}</div>` : ''}
                ${
                  o.status === 'open'
                    ? `<div class="item-actions">
                         <button type="button" class="btn-primary lg-tactile" style="height:32px;padding:0 14px;font-size:12.5px" data-order-decide="ok" data-oid="${o.id}">✅ 确认到账并发货 (${o.days}天)</button>
                         <button type="button" class="btn-ghost btn-danger lg-tactile" data-order-decide="reject" data-oid="${o.id}">✕ 驳回</button>
                       </div>`
                    : ''
                }
              </article>`;
          })
          .join('');
      }
    }

    const qrEl = $('#adminQrList');
    if (qrEl) {
      if (!state.payCodes.length) {
        qrEl.innerHTML = `<div style="grid-column:1/-1;font-size:12.5px;color:var(--hig-text-3);text-align:center;padding:12px;background:var(--hig-card-subtle);border-radius:12px">还没有上传收款码。用爱发电收款时可以不传；想在爱发电关闭时也能收款，请上传微信/支付宝的「无固定金额通用码」</div>`;
      } else {
        qrEl.innerHTML = state.payCodes
          .map((c) => {
            const isGen = Math.abs(Number(c.amount)) < 0.005;
            return `
          <div style="background:var(--hig-card-subtle);border-radius:14px;padding:10px;border:${isGen ? '1.5px solid #0ea5e9' : '0.5px solid var(--hig-border)'};text-align:center">
            <div style="font-size:12px;font-weight:700;margin-bottom:6px">${c.channel === 'wechat' ? '💚 微信' : '💙 支付宝'} ${isGen ? '<span style="color:#0284c7">⚡ 通用码</span>' : `¥${Number(c.amount)}`}</div>
            <img src="${esc(c.image)}" alt="收款码" style="width:100%;aspect-ratio:1/1;object-fit:contain;background:#fff;border-radius:10px;padding:4px" />
            <button type="button" class="btn-ghost btn-danger" style="height:26px;padding:0 10px;font-size:11.5px;margin-top:6px;width:100%" data-del-qr="${c.id}">删除</button>
          </div>`;
          })
          .join('');
      }
    }

    if ($('#afdianEnabledSwitch')) {
      const af = state.afdian;
      $('#afdianEnabledSwitch').classList.toggle('on', Boolean(af.enabled));
      $('#afdianEnabledSwitch').setAttribute('aria-pressed', af.enabled ? 'true' : 'false');
      const activePlans = state.payPlans.filter((p) => p.active !== false);
      renderAfdianStatus();
      const linksEl = $('#afdianPlanLinks');
      if (linksEl && !state.afdianLinksDirty) {
        linksEl.innerHTML = activePlans.length
          ? activePlans
              .map(
                (p) => `
            <div>
              <label class="field-label" for="afdianLink-${esc(p.id)}">${esc(p.name)} · ¥${Number(p.price_cny).toFixed(2)} 的爱发电付款链接</label>
              <input class="field-input" id="afdianLink-${esc(p.id)}" data-afdian-link="${esc(p.id)}" data-plan-name="${esc(p.name)}" type="url" inputmode="url" autocomplete="off" placeholder="https://afdian.com/…（爱发电里的价格要和 ¥${Number(p.price_cny).toFixed(2)} 一样）" value="${esc(af.links[p.id] || '')}" />
            </div>`
              )
              .join('')
          : '<div style="font-size:12px;color:var(--hig-text-3)">还没有上架的套餐。</div>';
      }
    }

    const cbEl = $('#adminCallbackLogs');
    if (cbEl) {
      const outcomeMap = {
        paid: { txt: '✅ 自动核销到账', cls: 'green' },
        ignored_no_order: { txt: '已忽略(无对应订单)', cls: 'blue' },
        collision_manual_review: { txt: '⚠️ 撞单转人工', cls: 'orange' },
        receipt_manual_review: { txt: '待人工核对', cls: 'orange' },
        disabled: { txt: '已暂停未核销', cls: 'orange' },
        invalid_secret: { txt: '❌ 密钥不匹配', cls: 'red' },
        invalid_amount: { txt: '金额无效', cls: 'red' },
      };
      if (!state.callbackLogs.length) {
        cbEl.innerHTML = `<div style="font-size:12px;color:var(--hig-text-3);padding:8px 10px;background:var(--hig-card-subtle);border-radius:10px">暂无到账回调记录。</div>`;
      } else {
        cbEl.innerHTML = state.callbackLogs
          .map((log) => {
            const om = outcomeMap[log.outcome] || { txt: log.outcome || '已记录', cls: 'blue' };
            const ch = payChannelLabel(log.channel);
            return `
              <div style="padding:7px 10px;border-radius:10px;background:var(--hig-card-subtle);font-size:11.5px;display:flex;flex-direction:column;gap:3px">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                  <span class="badge ${om.cls}" style="font-size:10.5px">${om.txt}${log.order_code ? ` #${esc(log.order_code)}` : ''}</span>
                  <strong class="tabular-nums">${ch} ¥${log.amount != null ? Number(log.amount).toFixed(2) : '-'}</strong>
                  <span style="color:var(--hig-text-3)">${D.formatRelativeTime(new Date(log.created_at).getTime())}</span>
                </div>
                ${log.raw_text ? `<div style="color:var(--hig-text-3);word-break:break-all">${esc(log.raw_text)}</div>` : ''}
              </div>`;
          })
          .join('');
      }
    }

    if ($('#aiEnabledSwitch')) {
      $('#aiEnabledSwitch').classList.toggle('on', Boolean(state.aiConfig.enabled));
      $('#aiFreeLimitInput').value = state.aiConfig.freeWeeklyTokens ?? 100000;
      $('#aiSubLimitInput').value = state.aiConfig.subDailyTokens ?? 1000000;
    }

    const planRowsEl = $('#adminPlanPriceRows');
    const activePricePlans = state.payPlans.filter((p) => p.active !== false);
    if (planRowsEl && activePricePlans.length) {
      planRowsEl.innerHTML = activePricePlans
        .map(
          (p) => `
        <div style="display:grid;grid-template-columns:1.2fr 0.8fr 0.8fr;gap:8px;align-items:center">
          <span style="font-size:13px;font-weight:700">${esc(p.name)}</span>
          <input class="field-input tabular-nums" style="height:34px" type="number" step="0.01" data-plan-price="${esc(p.id)}" value="${Number(p.price_cny)}" title="价格(元)" />
          <input class="field-input tabular-nums" style="height:34px" type="number" data-plan-days="${esc(p.id)}" value="${Number(p.days)}" title="天数" />
        </div>`
        )
        .join('');
    }

    if ($('#payNotifySwitch')) {
      $('#payNotifySwitch').classList.toggle('on', Boolean(state.payNotify.enabled));
      $('#payNotifyStatus').textContent = state.payNotify.has_url
        ? `已绑定推送：${state.payNotify.masked}（${state.payNotify.enabled ? '已开启' : '已暂停'}）`
        : '尚未配置推送地址';
    }
  }

  function isUserOnline(u) {
    if (!u || !u.last_seen_at) return false;
    return Date.now() - new Date(u.last_seen_at).getTime() < 5 * 60 * 1000;
  }

  function renderOverview() {
    const activeCount = state.posts.filter((p) => p.status === 'active').length;
    const reviewCount = state.posts.filter((p) => p.status === 'review').length;
    const commentCount = state.posts.reduce((s, p) => s + ((p.campus_comments && p.campus_comments.length) || 0), 0);
    const totalLikes = state.posts.reduce((s, p) => s + Number(p.likes_count || 0), 0);
    const onlineCount = state.users.filter(isUserOnline).length;

    $('#statGrid').innerHTML = `
      <div class="stat-card">
        <div class="stat-card-label">活跃展示帖子</div>
        <div class="stat-card-value" style="color:var(--hig-blue)">${activeCount}</div>
        <div class="stat-card-sub">总库帖子 ${state.posts.length} 条 · 累计点赞 ${totalLikes}</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">待审核 / 举报</div>
        <div class="stat-card-value" style="color:${reviewCount + state.reports.length > 0 ? 'var(--hig-orange)' : 'var(--hig-green)'}">${reviewCount} / ${state.reports.length}</div>
        <div class="stat-card-sub">待审帖 / 未处理举报</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">注册同学 / 在线</div>
        <div class="stat-card-value">${state.users.length} <span style="font-size:16px;color:var(--hig-green)">· ${onlineCount} 在线</span></div>
        <div class="stat-card-sub">手机号 / 邮箱认证账号</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">累计互动评论</div>
        <div class="stat-card-value">${commentCount}</div>
        <div class="stat-card-sub">全校实时评论总数 · 当前 v${esc(state.release.latestVersion)}</div>
      </div>
    `;

    // 四校用户分布与频道热度可视化条
    const totalU = Math.max(1, state.users.length);
    const hasYichu = (s) => /第一初|一初|巩义一中/.test(String(s || ''));
    const hasSichu = (s) => /第四初|四初|巩义四中/.test(String(s || ''));
    const zihuaU = state.users.filter((u) => String(u.college || '').includes('子华')).length;
    const sancaiU = state.users.filter((u) => String(u.college || '').includes('三彩')).length;
    const yichuU = state.users.filter((u) => hasYichu(u.college)).length;
    const sichuU = state.users.filter((u) => hasSichu(u.college)).length;
    const otherU = Math.max(0, state.users.length - zihuaU - sancaiU - yichuU - sichuU);

    const typeLabels = {
      confess: '💘 表白墙',
      secret: '🌑 匿名树洞',
      lost: '🔍 失物招领',
      market: '🛍️ 闲置集市',
      carpool: '🚗 拼车搭子',
      poll: '📊 校园投票',
      study: '📚 互助公告',
    };
    const typeCounts = {};
    state.posts.forEach((p) => {
      typeCounts[p.type] = (typeCounts[p.type] || 0) + 1;
    });
    const topTypes = Object.entries(typeCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const maxType = Math.max(1, ...topTypes.map((x) => x[1]));

    const analyticsEl = $('#analyticsWrap');
    if (analyticsEl) {
      analyticsEl.innerHTML = `
        <div class="bar-group">
          <div class="bar-row">
            <div class="bar-meta"><span>子华初级中学用户</span><span class="tabular-nums">${zihuaU} 人 (${Math.round((zihuaU / totalU) * 100)}%)</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((zihuaU / totalU) * 100)}%;background:#007AFF"></div></div>
          </div>
          <div class="bar-row">
            <div class="bar-meta"><span>三彩实验学校用户</span><span class="tabular-nums">${sancaiU} 人 (${Math.round((sancaiU / totalU) * 100)}%)</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((sancaiU / totalU) * 100)}%;background:#FF9500"></div></div>
          </div>
          <div class="bar-row">
            <div class="bar-meta"><span>第一初级中学用户</span><span class="tabular-nums">${yichuU} 人 (${Math.round((yichuU / totalU) * 100)}%)</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((yichuU / totalU) * 100)}%;background:#1D4ED8"></div></div>
          </div>
          <div class="bar-row">
            <div class="bar-meta"><span>第四初级中学用户</span><span class="tabular-nums">${sichuU} 人 (${Math.round((sichuU / totalU) * 100)}%)</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((sichuU / totalU) * 100)}%;background:#EA580C"></div></div>
          </div>
          ${
            otherU > 0
              ? `<div class="bar-row">
                   <div class="bar-meta"><span>其他/周边同学</span><span class="tabular-nums">${otherU} 人</span></div>
                   <div class="bar-track"><div class="bar-fill" style="width:${Math.round((otherU / totalU) * 100)}%;background:#5856D6"></div></div>
                 </div>`
              : ''
          }
          ${
            topTypes.length
              ? `<div style="margin-top:6px;padding-top:10px;border-top:0.5px solid var(--hig-divider);display:flex;flex-direction:column;gap:8px;">
                  ${topTypes
                    .map(
                      ([k, c]) => `
                    <div class="bar-row">
                      <div class="bar-meta"><span>${typeLabels[k] || k}</span><span class="tabular-nums">${c} 条</span></div>
                      <div class="bar-track"><div class="bar-fill" style="width:${Math.round((c / maxType) * 100)}%;background:#34C759"></div></div>
                    </div>`
                    )
                    .join('')}
                 </div>`
              : ''
          }
        </div>
      `;
    }

    $('#annEnabledSwitch').classList.toggle('on', Boolean(state.announcement.enabled));
    $('#annTagInput').value = state.announcement.tag || '官方公告';
    $('#annTextInput').value = state.announcement.text || '';
  }

  function renderReleasePanel() {
    if (!$('#relLatestVer')) return;
    $('#relLatestVer').value = state.release.latestVersion || '2.4.0';
    $('#relMinVer').value = state.release.minVersion || '2.0.0';
    $('#relNotesInput').value = state.release.notes || '';
    $('#relApkUrl').value = state.release.apkUrl || '';
    renderForceSwitch(Boolean(state.release.forceUpdate));
    renderReleaseStale();
    if ($('#sensitiveWordsInput')) {
      $('#sensitiveWordsInput').value = (state.sensitiveWords || []).join(', ');
    }
  }

  // 这里存的「最新版本」比网站已发布的旧：用户在应用里点「检查更新」会说已是最新、看不到新版。
  // 写明差在哪，给一个「填入」按钮；只填进输入框，保存仍要点「保存并下发版本配置」
  function renderReleaseStale() {
    const box = $('#relStaleNotice');
    if (!box) return;
    const saved = String(state.release.latestVersion || '').replace(/^v/i, '');
    const stale = SITE_VERSION && versionBehind(saved, SITE_VERSION);
    box.hidden = !stale;
    if (!stale) return;
    const filled = ($('#relLatestVer').value || '').trim().replace(/^v/i, '') === SITE_VERSION;
    box.innerHTML = filled
      ? `已填入 v${SITE_VERSION}。改好下面的更新日志，再点「保存并下发版本配置」才会生效。`
      : `用户「检查更新」看不到新版：这里保存的最新版本是 v${saved || '未填写'}，网站已经发布到 v${SITE_VERSION}。
         确认安卓安装包能下载后，把最新版本改成 v${SITE_VERSION} 并保存。
         <button type="button" class="rel-stale-fill" id="relStaleFillBtn">填入 v${SITE_VERSION}</button>`;
  }

  function renderForceSwitch(enabled) {
    const control = $('#relForceSwitch');
    control.classList.toggle('on', enabled);
    control.setAttribute('aria-pressed', String(enabled));
    const prefix = enabled === Boolean(state.release.forceUpdate) ? '' : '待保存 · ';
    $('#relForceHint').textContent = prefix + (enabled
      ? '强制升级开启，低于最低版本的客户端必须更新'
      : '强制升级关闭，仅提醒更新');
  }

  // 预览和实际写入共用同一份 payload；等待时锁定相关输入，避免二次提交。
  async function confirmSetting(key, value, prompt, controls) {
    const uid = Cloud.getSession()?.user?.id;
    const locked = controls.filter((el) => el && !el.disabled);
    locked.forEach((el) => { el.disabled = true; });
    try {
      if (!await window.confirmCampusAction(prompt)) return false;
      if (!uid || Cloud.getSession()?.user?.id !== uid) throw new Error('当前账号已变化，请重新登录');
      await api('/rest/v1/campus_settings?on_conflict=key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
      });
      return Cloud.getSession()?.user?.id === uid;
    } finally {
      locked.forEach((el) => { el.disabled = false; });
    }
  }

  async function runHealthProbe() {
    const box = $('#healthProbeList');
    if (!box || !Cloud || !Cloud.probeRoutes) return;
    box.innerHTML = `<div class="health-tip">正在并行探测三路云端服务延迟...</div>`;
    const results = await Cloud.probeRoutes();
    box.innerHTML = results
      .map((r) => {
        const color = r.ok ? (r.ms < 500 ? 'var(--hig-green)' : 'var(--hig-orange)') : 'var(--hig-red)';
        const statusText = r.ok ? `${r.ms} ms · 正常` : `异常 (${r.status || '超时'})`;
        return `
          <div class="health-row">
            <div><span class="health-dot" style="background:${color}"></span><strong>${esc(r.label)}</strong></div>
            <span class="tabular-nums" style="font-weight:700;color:${color}">${statusText}</span>
          </div>`;
      })
      .join('');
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
          <div><label class="field-label" for="csPrice">价格 (¥，免费送填 0，留空写「面议」)</label><input class="field-input" id="csPrice" type="number" min="0" step="0.01" value="99" /></div>
          <div><label class="field-label" for="csCampus">自提地点</label><input class="field-input" id="csCampus" value="校内自提" /></div>
        </div>
        <div class="form-row-2" style="margin-top:10px;">
          <div><label class="field-label" for="csMcat">分类</label>
            <select class="field-input" id="csMcat"><option>数码</option><option>教材</option><option>代步</option><option>日用</option></select></div>
          <div><label class="field-label" for="csCondition">成色</label>
            <select class="field-input" id="csCondition"><option>全新</option><option>95 新</option><option selected>9 成新</option><option>8 成新</option><option>有明显使用痕迹</option></select></div>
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

    if (state.postSchool !== 'all') {
      const kwsMap = { zihua: ['子华'], sancai: ['三彩'], yichu: ['第一初', '一初', '巩义一中'], sichu: ['第四初', '四初', '巩义四中'] };
      const kws = kwsMap[state.postSchool] || [];
      list = list.filter((p) => {
        const hay = `${p.college || ''} ${p.content || ''} ${(p.tags || []).join(' ')}`;
        return kws.some((kw) => hay.includes(kw));
      });
    }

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
        const isFriendsOnly = Boolean(p.meta && p.meta.visibility === 'friends');
        const comments = p.campus_comments || [];
        const imgs = Array.isArray(p.media_urls) ? p.media_urls.filter((u) => /^https?:\/\//i.test(u)) : [];
        return `
        <article class="item-card">
          <div class="item-head">
            <div class="item-badges">
              <span class="badge ${p.status === 'active' ? 'green' : 'orange'}">${p.status === 'active' ? '展示中' : '待审核'}</span>
              ${pinned ? '<span class="badge blue">📌 已置顶</span>' : ''}
              ${isFriendsOnly ? '<span class="badge orange">🔒 仅好友可见</span>' : ''}
              <span class="badge blue">${esc(p.type)}</span>
              <strong style="font-size:14px">${esc(p.author_name)}</strong>
              <span style="font-size:12px;color:var(--hig-text-3)">${esc(p.college)} · ${D.formatRelativeTime(new Date(p.created_at).getTime())}</span>
            </div>
            <span style="font-size:12px;color:var(--hig-text-3)" class="tabular-nums">赞 ${p.likes_count || 0} · 评 ${comments.length} · 举报 ${p.report_count || 0}</span>
          </div>
          <div class="item-body">${esc(p.content)}</div>
          ${
            imgs.length
              ? `<div class="admin-post-thumbs">${imgs.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="帖子附图" loading="lazy" /></a>`).join('')}</div>`
              : ''
          }
          <div class="item-actions">
            <button type="button" class="btn-ghost lg-tactile" data-post-op="edit" data-id="${p.id}">✏️ 编辑</button>
            <button type="button" class="btn-ghost lg-tactile" data-post-op="pin" data-id="${p.id}">${pinned ? '取消置顶' : '📌 置顶'}</button>
            ${
              p.status !== 'active'
                ? `<button type="button" class="btn-ghost lg-tactile" data-post-op="approve" data-id="${p.id}">✅ 恢复上架</button>`
                : `<button type="button" class="btn-ghost lg-tactile" data-post-op="hide" data-id="${p.id}">👁️ 隐藏转审</button>`
            }
            <button type="button" class="btn-ghost btn-danger lg-tactile" data-post-op="delete" data-id="${p.id}">🗑️ 永久删除</button>
          </div>
          ${moderation.tools({ post: p.id, anonymous: p.is_anonymous, summary: p.is_anonymous ? '处理匿名作者' : '处理作者' })}
          <div class="admin-reply-row">
            <input class="field-input" data-reply-input="${p.id}" placeholder="以「纸飞机小助手」官方身份快捷回复该帖..." />
            <button type="button" class="btn-ghost lg-tactile" style="height:34px;padding:0 14px;font-size:12.5px" data-post-op="reply" data-id="${p.id}">💬 官方回复</button>
          </div>
          ${
            comments.length
              ? `<div style="padding-top:8px;border-top:0.5px solid var(--hig-divider);display:flex;flex-direction:column;gap:6px;">
                   ${comments
                     .map(
                       (c) => `
                     <div class="admin-comment-row">
                       <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;color:var(--hig-text-2)">
                         <span><strong>${esc(c.author_name)}</strong>：${esc(c.content)}</span>
                         <button type="button" class="btn-ghost btn-danger" style="height:26px;padding:0 9px;font-size:11.5px" data-del-comment="${c.id}">删评</button>
                       </div>
                       ${moderation.tools({ post: p.id, comment: c.id, anonymous: c.is_anonymous, summary: c.is_anonymous ? '处理匿名评论者' : '处理评论者' })}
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
          ${post ? moderation.tools({ post: post.id, anonymous: post.is_anonymous, summary: post.is_anonymous ? '处理匿名作者' : '处理作者' }) : ''}
        </article>`;
      })
      .join('');
  }

  function renderUsers() {
    const el = $('#adminUserList');
    let list = state.users.slice();
    if (state.userSchool === 'zihua') list = list.filter((u) => String(u.college || '').includes('子华'));
    else if (state.userSchool === 'sancai') list = list.filter((u) => String(u.college || '').includes('三彩'));
    else if (state.userSchool === 'yichu') list = list.filter((u) => /第一初|一初|巩义一中/.test(String(u.college || '')));
    else if (state.userSchool === 'sichu') list = list.filter((u) => /第四初|四初|巩义四中/.test(String(u.college || '')));
    else if (state.userSchool === 'online') list = list.filter(isUserOnline);

    const q = state.userQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((u) =>
        [u.nickname, u.college, u.email, u.anon_alias, u.bio].filter(Boolean).join(' ').toLowerCase().includes(q)
      );
    }

    if (!list.length) {
      el.innerHTML = `<div class="empty-card">当前筛选下暂无已注册校园用户。</div>`;
      return;
    }
    const postCountMap = {};
    state.posts.forEach((p) => {
      if (p.author_id) postCountMap[p.author_id] = (postCountMap[p.author_id] || 0) + 1;
    });

    const officialSvg = `<svg style="width:17px;height:17px;vertical-align:-3px;margin-left:4px" viewBox="0 0 24 24"><defs><linearGradient id="admSnow" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38BDF8"/><stop offset="100%" stop-color="#0284C7"/></linearGradient><linearGradient id="admSakura" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FF5C97"/><stop offset="100%" stop-color="#FFB8D4"/></linearGradient></defs><g stroke="url(#admSnow)" stroke-width="1.5" stroke-linecap="round" fill="none"><path d="M12 1.4v21.2M2.8 6.7l18.4 10.6M21.2 6.7L2.8 17.3"/></g><g fill="url(#admSakura)" stroke="#fff" stroke-width="0.4"><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z"/><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z" transform="rotate(72 12 12)"/><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z" transform="rotate(144 12 12)"/><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z" transform="rotate(216 12 12)"/><path d="M12 12c-1.4-2.4-2.8-5.1-1.6-6.9.5-.7 1.1-.4 1.6.4.5-.8 1.1-1.1 1.6-.4 1.2 1.8-.2 4.5-1.6 6.9z" transform="rotate(288 12 12)"/></g><circle cx="12" cy="12" r="4.3" fill="#FF3B7F" stroke="#fff" stroke-width="0.9"/><path fill="#fff" d="M12 14.75l-.34-.31C10.1 13.02 9.1 12.1 9.1 11.02c0-.89.7-1.58 1.58-1.58.5 0 .98.24 1.32.61.34-.37.82-.61 1.32-.61.88 0 1.58.69 1.58 1.58 0 1.08-1 2-2.56 3.42l-.34.31z"/></svg>`;

    el.innerHTML = list
      .map((u) => {
        const online = isUserOnline(u);
        const pCount = postCountMap[u.id] || 0;
        const ents = Array.isArray(u.entitlements) ? u.entitlements : [];
        const hasOfficial = ents.includes('official');
        const hasAiSub = Boolean(u.ai_expires_at && new Date(u.ai_expires_at).getTime() > Date.now());
        const aiExpLabel = hasAiSub ? ` · 🐟AI至 ${new Date(u.ai_expires_at).toLocaleDateString('zh-CN')}` : '';
        const muted = Boolean(u.muted_until && Date.parse(u.muted_until) > Date.now());
        const avatarInner = u.avatar_url
          ? `<img src="${esc(u.avatar_url)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%" />`
          : esc((u.nickname || '校').slice(0, 1));
        return `
      <article class="item-card" style="flex-direction:row;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="width:42px;height:42px;border-radius:50%;overflow:hidden;background:${esc(u.avatar_bg || '#007AFF')};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px;flex-shrink:0;">
            ${avatarInner}
          </div>
          <div>
            <div style="font-size:15px;font-weight:700">
              ${esc(u.nickname)}
              ${hasOfficial ? officialSvg : ''}
              ${online ? '<span class="online-dot-inline" title="5 分钟内在线"></span>' : ''}
              <span style="font-size:12px;font-weight:500;color:var(--hig-text-3);margin-left:4px">${esc(u.college)}${esc(aiExpLabel)}</span>
              <span class="badge mute-badge" data-mute-badge="${esc(u.id)}" ${muted ? '' : 'hidden'}>${muted ? esc(moderation.muteLabel(u.muted_until)) : ''}</span>
            </div>
            <div style="font-size:12.5px;color:var(--hig-text-3)">账号：${esc(u.email)} · 花名：${esc(u.anon_alias)} · 发帖 ${pCount} 条</div>
            ${u.bio ? `<div style="font-size:12px;color:var(--hig-text-2);margin-top:2px">签名：${esc(u.bio)}</div>` : ''}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn-ghost lg-tactile" style="height:32px;padding:0 11px;font-size:12px" data-grant-ai="${esc(u.id)}">🐟 赠30天AI</button>
          <button type="button" class="btn-ghost ${hasOfficial ? 'btn-danger' : ''} lg-tactile" style="height:32px;padding:0 12px;font-size:12px" data-toggle-official="${esc(u.id)}">
            ${hasOfficial ? '收回官方权益' : '❄️🌸 授予官方权益并装配'}
          </button>
          <span style="font-size:12px;color:var(--hig-text-4)" class="tabular-nums">注册于 ${D.formatRelativeTime(new Date(u.created_at).getTime())}</span>
        </div>
        ${moderation.tools({ uid: u.id, summary: muted ? '解除禁言 / 改禁言' : '禁言 / 封号' })}
      </article>`;
      })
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

    // 子华 × 三彩 × 一初 × 四初 四校徽联名磨砂徽章胶囊
    const pillW = 640;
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

    const posterEmblems = [state.zihuaImg, state.sancaiImg, state.yichuImg, state.sichuImg].filter(
      (im) => im && im.complete && im.naturalWidth > 0
    );
    posterEmblems.forEach((im, idx) => {
      const ex = pillX + 18 + idx * 42;
      const ey = pillY + 11;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ex + 26, ey + 26, 28, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
      ctx.drawImage(im, ex, ey, 52, 52);
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1c1c1e';
    ctx.font = '800 30px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('子华 × 三彩 × 一初 × 四初', pillX + 210, pillY + 48);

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

    const yc = new Image();
    yc.onload = () => { state.yichuImg = yc; drawPoster(); };
    yc.src = 'icons/school-yichu.png';

    const s4 = new Image();
    s4.onload = () => { state.sichuImg = s4; drawPoster(); };
    s4.src = 'icons/school-sichu.png';
  }

  const inviteAdmin = createInviteAdmin(Cloud, esc);
  const redeemAdmin = createRedeemAdmin(Cloud, esc);
  const moderation = createModerationAdmin(Cloud, esc, toast);

  function switchPanel(name) {
    state.panel = name;
    $$('.admin-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${name}`));
    $$('#adminNavTabs .lg-tab').forEach((b) => b.classList.toggle('active', b.dataset.panel === name));
    window.LiquidGlass && window.LiquidGlass.syncTabGroup($('#adminNavTabs'));
    if (name === 'poster') drawPoster();
    if (name === 'aipay') {
      redeemAdmin.open();
      inviteAdmin.open();
    }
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
          await Cloud.signUp({ email, password, nickname: '纸飞机管理员', college: '纸飞机四校官方运营', anonAlias: '纸飞机管家 #001' });
        } else {
          await Cloud.signIn(email, password);
        }
        const ok = await verifyAdminAccess();
        if (!ok) {
          Cloud.signOut();
          throw new Error('该邮箱不在管理员白名单内，已拒绝访问');
        }
        try { localStorage.setItem('campus_admin_last_email_v1', email); } catch {}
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
      inviteAdmin.reset();
      redeemAdmin.reset();
      moderation.reset();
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
        $('#csCollege').value = '四校联校 · 官方运营';
      } else if (v === 'zihua') {
        $('#csAuthorName').value = '子华小助手';
        $('#csCollege').value = '子华中学 · 官方服务';
      } else if (v === 'sancai') {
        $('#csAuthorName').value = '三彩小助手';
        $('#csCollege').value = '三彩实验 · 官方服务';
      } else if (v === 'yichu') {
        $('#csAuthorName').value = '一初小助手';
        $('#csCollege').value = '第一初中 · 官方服务';
      } else if (v === 'sichu') {
        $('#csAuthorName').value = '四初小助手';
        $('#csCollege').value = '第四初中 · 官方服务';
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
        // 0 元是免费送，留空是面议；不再把这两种情况都改成 50 元
        const rawPrice = String($('#csPrice')?.value ?? '').trim();
        if (!rawPrice) {
          meta.price = null;
          meta.priceMode = 'negotiable';
        } else {
          const price = Number(rawPrice);
          if (!Number.isFinite(price) || price < 0) return toast('价格只能填 0 或正数，免费送填 0', 'orange');
          meta.price = Math.round(price * 100) / 100;
          if (meta.price === 0) meta.priceMode = 'free';
        }
        meta.condition = $('#csCondition')?.value || '9 成新';
        meta.category = $('#csMcat')?.value || '数码';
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

      const postId = Cloud.mutationId();
      const isAnonymous = preset === 'anon' || t === 'secret';
      let mediaUrls = [];
      const file = $('#csPhotoInput').files && $('#csPhotoInput').files[0];
      if (file) {
        try {
          toast('正在压缩并上传实拍图...', 'blue');
          const compressed = await Mod.compressImageFile(file);
          const url = isAnonymous
            ? await Cloud.uploadPrivatePostImage(compressed.blob, postId, Cloud.mutationId())
            : await Cloud.uploadImage(compressed.blob);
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
            id: postId,
            type: t,
            author_id: sess.user.id,
            author_name: authorName,
            college,
            avatar_bg: preset === 'anon' ? '#AF52DE' : '#007AFF',
            avatar_text: preset === 'anon' ? '匿' : authorName.slice(0, 1),
            is_anonymous: isAnonymous,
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
    $('#postSchoolFilter')?.addEventListener('change', (e) => {
      state.postSchool = e.target.value;
      renderPosts();
    });
    $('#probeHealthBtn')?.addEventListener('click', runHealthProbe);

    // 用户筛选与搜索
    $('#userSchoolTabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-uschool]');
      if (!btn) return;
      state.userSchool = btn.dataset.uschool;
      $$('#userSchoolTabs .lg-tab').forEach((b) => b.classList.toggle('active', b === btn));
      window.LiquidGlass && window.LiquidGlass.syncTabGroup($('#userSchoolTabs'));
      renderUsers();
    });
    $('#userSearchInput')?.addEventListener('input', (e) => {
      state.userQuery = e.target.value;
      renderUsers();
    });
    $('#adminUserList')?.addEventListener('click', async (e) => {
      const grantBtn = e.target.closest('[data-grant-ai]');
      if (grantBtn) {
        const uid = grantBtn.dataset.grantAi;
        grantBtn.disabled = true;
        try {
          await api('/rest/v1/rpc/campus_admin_grant_ai', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ p_uid: uid, p_days: 30 }),
          });
          toast('已为该用户赠送/顺延 30 天蓝色大肥鱼大模型权益', 'green');
          await loadAllData();
        } catch (err) {
          grantBtn.disabled = false;
          toast(`操作失败：${err.message}`, 'red');
        }
        return;
      }
      const btn = e.target.closest('[data-toggle-official]');
      if (!btn) return;
      const uid = btn.dataset.toggleOfficial;
      const u = state.users.find((x) => x.id === uid);
      if (!u) return;
      const prevEnts = Array.isArray(u.entitlements) ? u.entitlements : [];
      const hasOfficial = prevEnts.includes('official');
      btn.disabled = true;
      try {
        await Cloud.rpc('campus_admin_set_official', { p_user: uid, p_enabled: !hasOfficial });
        toast(hasOfficial ? `已收回 ${u.nickname} 的官方权益` : `已为 ${u.nickname} 授予并装配官方徽章`, 'green');
        await loadAllData();
      } catch (err) {
        btn.disabled = false;
        toast(`操作失败：${err.message}`, 'red');
      }
    });

    // 订单与 AI 控制面板事件
    $('#orderFilterTabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ofilter]');
      if (!btn) return;
      state.orderFilter = btn.dataset.ofilter;
      $$('#orderFilterTabs .lg-tab').forEach((b) => b.classList.toggle('active', b === btn));
      window.LiquidGlass && window.LiquidGlass.syncTabGroup($('#orderFilterTabs'));
      renderAiPayPanel();
    });
    $('#adminOrderList')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-order-decide]');
      if (!btn) return;
      const ok = btn.dataset.orderDecide === 'ok';
      const oid = Number(btn.dataset.oid);
      let reason = '';
      if (!ok) {
        reason = window.prompt('请输入驳回原因（将展示给用户）：', '未查到对应金额收款，请核对账单后重新提交') || '';
        if (!reason.trim()) return;
      }
      btn.disabled = true;
      try {
        await api('/rest/v1/rpc/campus_admin_pay_decide', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_order_id: oid, p_ok: ok, p_reason: reason }),
        });
        toast(ok ? '已确认到账并自动发放蓝色大肥鱼订阅权益' : '已驳回该订单', ok ? 'green' : 'orange');
        await loadAllData();
      } catch (err) {
        btn.disabled = false;
        toast(`操作失败：${err.message}`, 'red');
      }
    });
    $('#qrModeSelect')?.addEventListener('change', () => {
      const isGeneric = $('#qrModeSelect').value === 'generic';
      $('#qrAmountInput')?.classList.toggle('hidden', isGeneric);
    });
    $('#uploadQrCodeBtn')?.addEventListener('click', async () => {
      const channel = $('#qrChannelSelect').value;
      const isGeneric = ($('#qrModeSelect')?.value || 'generic') === 'generic';
      const amount = isGeneric ? 0 : Number($('#qrAmountInput').value);
      const file = $('#qrFileInput').files && $('#qrFileInput').files[0];
      if (!isGeneric && (!amount || amount <= 0)) return toast('请填写正确的固定金额', 'orange');
      if (!file) return toast('请先选择收款码图片', 'orange');
      try {
        const compressed = await Mod.compressImageFile(file, 560, 0.85);
        await api('/rest/v1/campus_pay_codes?on_conflict=channel,amount', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({ channel, amount, image: compressed.dataUrl, active: true }),
        });
        $('#qrFileInput').value = '';
        toast(
          isGeneric
            ? `已启用 ${channel === 'wechat' ? '微信' : '支付宝'} 无固定金额通用码（前台会用随机立减的金额区分订单）`
            : `已上传 ${channel === 'wechat' ? '微信' : '支付宝'} ¥${amount} 收款码`,
          'green'
        );
        await loadAllData();
      } catch (err) {
        toast(`上传失败：${err.message}`, 'red');
      }
    });
    $('#afdianEnabledSwitch')?.addEventListener('click', () => {
      state.afdian = { ...state.afdian, enabled: !state.afdian.enabled };
      state.afdianLinksDirty = true;
      renderAiPayPanel();
    });
    $('#afdianPlanLinks')?.addEventListener('input', () => {
      state.afdianLinksDirty = true;
      renderAfdianStatus();
    });
    $('#saveAfdianBtn')?.addEventListener('click', async () => {
      const links = {};
      for (const input of $$('[data-afdian-link]')) {
        const value = input.value.trim();
        if (!value) continue;
        if (!AFDIAN_LINK_RE.test(value)) {
          input.focus();
          return toast(`「${input.dataset.planName}」的链接不是爱发电地址，请粘贴以 https://afdian.com/ 开头的付款链接`, 'orange');
        }
        links[input.dataset.afdianLink] = value;
      }
      if (state.afdian.enabled && !Object.keys(links).length) {
        return toast('开启爱发电前，请至少填一个套餐的爱发电付款链接', 'orange');
      }
      const value = { enabled: Boolean(state.afdian.enabled), links };
      const btn = $('#saveAfdianBtn');
      if (btn.disabled) return;
      try {
        const inputs = $$('[data-afdian-link]');
        const plans = inputs.filter((el) => links[el.dataset.afdianLink]).map((el) => el.dataset.planName);
        const missing = inputs.length - plans.length;
        const saved = await confirmSetting('afdian_pay', value, {
          title: value.enabled ? '确认使用爱发电收款？' : '确认使用收款码收款？',
          detail: value.enabled
            ? `已填链接的套餐有 ${plans.join('、')}。${missing ? `另有 ${missing} 个套餐未填链接。` : ''}\n保存前请核对价格、连接和到账开通结果。`
            : '保存后前台改用收款码。请确认有效收款码已配置，并及时人工核对到账。',
          accept: '确认保存', cancel: '返回检查',
        }, [btn, $('#afdianEnabledSwitch'), ...inputs]);
        if (!saved) return;
        state.afdian = value;
        state.afdianLinksDirty = false;
        renderAiPayPanel();
        toast(value.enabled ? '已保存，前台现在用爱发电收款' : '已保存，前台现在用收款码收款', 'green');
      } catch (err) {
        toast(`保存失败：${err.message}`, 'red');
      }
    });
    $('#copyAfdianWebhookBtn')?.addEventListener('click', async () => {
      const val = ($('#afdianWebhookUrl')?.value || '').trim();
      try {
        await navigator.clipboard.writeText(val);
        toast('已复制 Webhook 地址，请粘贴到爱发电开发者后台', 'green');
      } catch {
        $('#afdianWebhookUrl')?.select();
        toast('无法访问剪贴板，请手动复制输入框里的地址', 'blue');
      }
    });
    $('#checkAfdianBtn')?.addEventListener('click', async () => {
      const btn = $('#checkAfdianBtn');
      btn.disabled = true;
      try {
        const res = await Cloud.checkAfdianSetup();
        if (res.ok) {
          toast('连接正常：爱发电签名和数据库密钥都对上了', 'green');
        } else if (res.error === 'not_configured') {
          toast('边缘函数还没配置 AFDIAN_USER_ID、AFDIAN_TOKEN 和 CAMPUS_AI_LEDGER_SECRET，配置后重新部署再检查', 'orange');
        } else if (res.httpStatus === 401) {
          toast('登录已过期，请重新登录后台再检查', 'orange');
        } else {
          const problems = [];
          if (!res.afdian) problems.push('爱发电签名不对（检查 AFDIAN_USER_ID 和 AFDIAN_TOKEN）');
          if (!res.ledger) problems.push('数据库里的密钥摘要和 CAMPUS_AI_LEDGER_SECRET 对不上');
          toast(problems.join('；') || '检查失败，请稍后再试', 'red');
        }
      } catch (err) {
        toast(`检查失败：${err.message}`, 'red');
      } finally {
        btn.disabled = false;
      }
    });
    $('#adminQrList')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-del-qr]');
      if (!btn) return;
      try {
        await api(`/rest/v1/campus_pay_codes?id=eq.${encodeURIComponent(btn.dataset.delQr)}`, { method: 'DELETE' });
        toast('收款码已删除', 'orange');
        await loadAllData();
      } catch (err) {
        toast(err.message, 'red');
      }
    });
    $('#aiEnabledSwitch')?.addEventListener('click', () => {
      state.aiConfig.enabled = !state.aiConfig.enabled;
      $('#aiEnabledSwitch').classList.toggle('on', state.aiConfig.enabled);
    });
    $('#saveAiConfigBtn')?.addEventListener('click', async () => {
      const nextCfg = {
        ...state.aiConfig,
        enabled: Boolean(state.aiConfig.enabled),
        freeWeeklyTokens: Math.max(0, Number($('#aiFreeLimitInput').value) || 0),
        subDailyTokens: Math.max(10000, Number($('#aiSubLimitInput').value) || 1000000),
      };
      try {
        await api('/rest/v1/campus_settings?on_conflict=key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({ key: 'ai_config', value: nextCfg, updated_at: new Date().toISOString() }),
        });
        for (const p of state.payPlans) {
          const prEl = document.querySelector(`[data-plan-price="${p.id}"]`);
          const dyEl = document.querySelector(`[data-plan-days="${p.id}"]`);
          if (prEl && dyEl) {
            await api(`/rest/v1/campus_pay_plans?id=eq.${encodeURIComponent(p.id)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                price_cny: Number(prEl.value) || p.price_cny,
                days: Math.max(1, Number(dyEl.value) || p.days),
                updated_at: new Date().toISOString(),
              }),
            });
          }
        }
        toast('AI 配置与套餐价格已保存生效', 'green');
        await loadAllData();
      } catch (err) {
        toast(`保存失败：${err.message}`, 'red');
      }
    });
    $('#payNotifySwitch')?.addEventListener('click', () => {
      state.payNotify.enabled = !state.payNotify.enabled;
      $('#payNotifySwitch').classList.toggle('on', state.payNotify.enabled);
    });
    $('#savePayNotifyBtn')?.addEventListener('click', async () => {
      const url = ($('#payNotifyUrlInput').value || '').trim();
      try {
        const res = await api('/rest/v1/rpc/campus_admin_save_notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_url: url, p_enabled: Boolean(state.payNotify.enabled) }),
        });
        if (res) state.payNotify = res;
        $('#payNotifyUrlInput').value = '';
        renderAiPayPanel();
        toast('手机订单推送配置已保存', 'green');
      } catch (err) {
        toast(`保存失败：${err.message}`, 'red');
      }
    });

    // 版本更新与热发布控制
    $('#relForceSwitch')?.addEventListener('click', () => {
      renderForceSwitch(!$('#relForceSwitch').classList.contains('on'));
    });
    $('#relStaleNotice')?.addEventListener('click', (e) => {
      if (!e.target.closest('#relStaleFillBtn')) return;
      $('#relLatestVer').value = SITE_VERSION;
      renderReleaseStale();
      $('#relNotesInput').focus();
    });
    $('#saveReleaseBtn')?.addEventListener('click', async () => {
      const btn = $('#saveReleaseBtn');
      if (btn.disabled) return;
      const latestVersion = ($('#relLatestVer').value || '').trim().replace(/^v/i, '');
      const minVersion = $('#relMinVer').value.trim().replace(/^v/i, '');
      const notes = ($('#relNotesInput').value || '').trim();
      const apkUrl = ($('#relApkUrl').value || '').trim();
      if (!latestVersion) return toast('请填写最新版本号（如 2.4.0）', 'orange');
      const payload = {
        latestVersion,
        minVersion: minVersion || '2.0.0',
        forceUpdate: $('#relForceSwitch').classList.contains('on'),
        notes,
        apkUrl,
      };
      if (payload.forceUpdate) {
        const valid = /^\d+\.\d+\.\d+$/;
        if (!valid.test(minVersion) || !valid.test(latestVersion)) return toast('请填写完整版本号，例如 2.12.5', 'orange');
        const minimum = minVersion.split('.').map(Number);
        const diff = latestVersion.split('.').map((n, i) => Number(n) - minimum[i]).find((n) => n !== 0);
        if (diff < 0) return toast('最低版本不能高于最新版本', 'orange');
      }
      try {
        const saved = await confirmSetting('app_release', payload, {
          title: payload.forceUpdate ? '确认下发强制更新？' : '确认下发普通更新？',
          detail: payload.forceUpdate
            ? `低于 v${minVersion} 的客户端必须更新，最新版本为 v${latestVersion}。\n请先确认安装包可下载、各站点和后台已验证。`
            : `最新版本为 v${latestVersion}。保存后仅提示更新，旧版仍可继续使用。`,
          accept: '确认下发', cancel: '返回检查',
        }, [btn, $('#relForceSwitch'), $('#relLatestVer'), $('#relMinVer'), $('#relNotesInput'), $('#relApkUrl')]);
        if (!saved) return;
        state.release = payload;
        renderForceSwitch(payload.forceUpdate);
        renderReleaseStale();
        renderOverview();
        toast(`已下发 v${latestVersion} 版本更新配置`, 'green');
      } catch (err) {
        toast(`保存失败：${err.message}`, 'red');
      }
    });

    // 云端敏感词热更新
    $('#saveWordsBtn')?.addEventListener('click', async () => {
      const raw = ($('#sensitiveWordsInput').value || '').trim();
      const words = raw
        .split(/[\n,，、]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      try {
        await api('/rest/v1/campus_settings?on_conflict=key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({ key: 'sensitive_words', value: { words }, updated_at: new Date().toISOString() }),
        });
        state.sensitiveWords = words;
        toast(`云端敏感词库已同步（共 ${words.length} 个词）`, 'green');
      } catch (err) {
        toast(`保存失败：${err.message}`, 'red');
      }
    });

    // 全站数据备份导出 JSON
    $('#exportBackupBtn')?.addEventListener('click', () => {
      const dump = {
        exportedAt: new Date().toISOString(),
        announcement: state.announcement,
        release: state.release,
        sensitiveWords: state.sensitiveWords,
        posts: state.posts,
        reports: state.reports,
        users: state.users,
      };
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `纸飞机校园墙-云端备份-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('全站云端数据备份已导出', 'green');
    });

    // 在线编辑帖子弹窗关闭与保存
    const closeEditModal = () => {
      state.editingPostId = null;
      $('#adminEditModal')?.classList.add('hidden');
    };
    $('#closeAdminEditModal')?.addEventListener('click', closeEditModal);
    $('#cancelAdminEditBtn')?.addEventListener('click', closeEditModal);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeEditModal();
    });
    $('#saveAdminEditBtn')?.addEventListener('click', async () => {
      if (!state.editingPostId) return;
      const content = ($('#adminEditContent').value || '').trim();
      const tags = ($('#adminEditTags').value || '').trim().split(/[\s,#，]+/).filter(Boolean);
      if (!content) return toast('正文内容不能为空', 'orange');
      try {
        await api(`/rest/v1/campus_posts?id=eq.${encodeURIComponent(state.editingPostId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content, tags }),
        });
        closeEditModal();
        toast('帖子内容已修改并同步', 'green');
        await loadAllData();
      } catch (err) {
        toast(`修改失败：${err.message}`, 'red');
      }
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
        if (op === 'edit') {
          state.editingPostId = id;
          $('#adminEditContent').value = post.content || '';
          $('#adminEditTags').value = Array.isArray(post.tags) ? post.tags.join(' ') : '';
          $('#adminEditModal').classList.remove('hidden');
          return;
        } else if (op === 'reply') {
          const inp = document.querySelector(`[data-reply-input="${id}"]`);
          const text = (inp && inp.value || '').trim();
          if (!text) return toast('请先输入官方回复内容', 'orange');
          const sess = Cloud.getSession();
          await api('/rest/v1/campus_comments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              post_id: id,
              author_id: sess.user.id,
              author_name: '纸飞机小助手',
              is_anonymous: false,
              content: text,
            }),
          });
          toast('官方回复已发送', 'green');
        } else if (op === 'pin') {
          const pinned = !(post.meta && post.meta.pinned);
          await Cloud.rpc('campus_admin_pin_post', { p_post: id, p_pinned: pinned });
          toast(pinned ? '已置顶该帖' : '已取消置顶', 'blue');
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
    // 仅从本机缓存回填上次成功登录的管理员邮箱，源码中不硬编码暴露隐私邮箱
    try {
      const savedEmail = localStorage.getItem('campus_admin_last_email_v1');
      if (savedEmail && $('#adminEmail') && !$('#adminEmail').value) {
        $('#adminEmail').value = savedEmail;
      }
    } catch {}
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
