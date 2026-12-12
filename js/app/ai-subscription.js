/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 「蓝色大肥鱼」扫码订阅
 * 套餐展示、创建订单、到账轮询与倒计时、我已付款 / 取消订单。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// 爱发电开启时前台只给爱发电一种付款方式（在爱发电里选微信或支付宝），到账按订单号自动开通。
const AFDIAN_LINK_RE = /^https:\/\/(www\.)?(afdian\.(com|net)|ifdian\.net)\//i;

function afdianPlanLink(planId) {
  const cfg = ui.ai.afdian;
  const link = cfg && cfg.enabled && cfg.links ? String(cfg.links[planId] || '') : '';
  return AFDIAN_LINK_RE.test(link) ? link : '';
}

function payChannelLabel(channel) {
  return channel === 'wechat' ? '微信' : channel === 'afdian' ? '爱发电' : '支付宝';
}

async function celebrateAiOrderPaid() {
  ui.ai.activeOrder = null;
  clearAiCountdown();
  fx('like');
  notifyToast('🎉 已到账！每日 100 万 tok + 3 会话 + 专属蓝标称号已开通', 'green');
  const me = getActiveUser();
  const [st] = await Promise.all([
    Cloud.fetchAiStatus().catch(() => null),
    me && Cloud.fetchProfile ? Cloud.fetchProfile(me.id).catch(() => null) : Promise.resolve(null),
    syncSocialData(true).catch(() => null),
  ]);
  if (st) ui.ai.status = st;
  renderAiSubBody();
  renderAiStatusStrip();
  renderAiSessionBar();
  renderProfile();
}

// 让边缘函数补查爱发电最近的订单（推送没到时用），再刷新自己的订单状态。manual 为 true 时把结果告诉用户。
async function runAfdianSync(manual) {
  const ord = ui.ai.activeOrder;
  if (!ord || ord.channel !== 'afdian') return;
  ui.ai.afdianSyncedAt = Date.now();
  try {
    const res = await Cloud.syncAfdianPayments();
    const list = await Cloud.fetchMyPayOrders();
    ui.ai.orders = list || [];
    const hit = ui.ai.orders.find((o) => String(o.id) === String(ord.id));
    if (hit && hit.status === 'paid') {
      await celebrateAiOrderPaid();
      return;
    }
    renderAiSubBody();
    if (!manual) return;
    if (res && res.skipped === 'cooldown') {
      notifyToast('刚查过一次，过几秒再点', 'blue');
    } else if (res && res.ok === false) {
      notifyToast(res.error === 'not_configured' ? '爱发电到账服务还没配置好，请联系站长' : '查询失败，请稍后再试', 'orange');
    } else {
      notifyToast('还没查到这笔付款。刚付完请等几秒再查；付款时没在留言里填订单号的，点「通知站长核对」', 'orange');
    }
  } catch (err) {
    if (manual) notifyToast(err.message || '查询失败，请稍后再试', 'orange');
  }
}

// 从爱发电付款回来（切回本页或回到应用）时自动查一次到账。
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const ord = ui.ai.activeOrder;
  if (!ord || ord.channel !== 'afdian' || !ui.ai.afdianOpenedAt) return;
  if (Date.now() - ui.ai.afdianSyncedAt < 10000) return;
  runAfdianSync(false);
});

function clearAiCountdown() {
  if (ui.ai.countdownTimer) {
    clearInterval(ui.ai.countdownTimer);
    ui.ai.countdownTimer = 0;
  }
  if (ui.ai.pollTimer) {
    clearInterval(ui.ai.pollTimer);
    ui.ai.pollTimer = 0;
  }
}

function startAiOrderPoll() {
  if (ui.ai.pollTimer) {
    clearInterval(ui.ai.pollTimer);
    ui.ai.pollTimer = 0;
  }
  let busy = false;
  ui.ai.pollTimer = setInterval(async () => {
    const ord = ui.ai.activeOrder;
    const sheetOpen = $('#aiSubSheet')?.classList.contains('open');
    if (!ord || !sheetOpen) {
      if (!ord) clearAiCountdown();
      return;
    }
    if (busy) return;
    busy = true;
    try {
      const list = await Cloud.fetchMyPayOrders();
      if (!Array.isArray(list)) return;
      ui.ai.orders = list;
      const hit = list.find((o) => String(o.id) === String(ord.id));
      if (hit && hit.status === 'paid') {
        await celebrateAiOrderPaid();
      } else if (hit && (hit.status === 'rejected' || hit.status === 'cancelled')) {
        ui.ai.activeOrder = null;
        clearAiCountdown();
        renderAiSubBody();
      }
    } catch {
    } finally {
      busy = false;
    }
  }, 4000);
}

function startAiOrderCountdown() {
  clearAiCountdown();
  const tick = () => {
    const ord = ui.ai.activeOrder;
    const el = $('#aiOrderCountdown');
    if (!ord || !el) return clearAiCountdown();
    const expires = new Date(ord.expires_at);
    const leftMs = expires.getTime() - Date.now();
    if (ord.channel === 'afdian') {
      el.textContent = leftMs > 0
        ? `请在 ${expires.getHours()}:${String(expires.getMinutes()).padStart(2, '0')} 前付款`
        : '订单已过期。还没付款的话，请关掉后重新点「去爱发电付款」';
      return;
    }
    if (leftMs <= 0) {
      el.textContent = '二维码已超时，请点击「重新生成收款码」继续付款';
      clearAiCountdown();
      return;
    }
    const sec = Math.floor(leftMs / 1000);
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    el.textContent = ord.is_dynamic_amount
      ? `⏱ 请在 ${m}:${s} 内付款 ¥${Number(ord.amount).toFixed(2)}（金额精确到分，方便站长核对）`
      : `⏱ 请在 ${m}:${s} 内扫码并备注订单号付款`;
  };
  tick();
  ui.ai.countdownTimer = setInterval(tick, 1000);
  startAiOrderPoll();
}

function formatMoney(n) {
  const v = Number(n || 0);
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function renderAiSubBody() {
  const body = $('#aiSubBody');
  if (!body) return;
  const plans = ui.ai.plans.length ? ui.ai.plans : DEFAULT_AI_PLANS;
  const codes = ui.ai.codes || [];
  const st = ui.ai.status;
  const me = getActiveUser();
  const ord = ui.ai.activeOrder;

  const statusLine = !me
    ? '请先登录校园账号后订阅'
    : st && st.is_official
      ? `你的官方账号已内置超大日额度（每日 ${formatTok(st.limit_tokens)}）`
      : st && st.is_sub && st.expires_at
        ? `已开通 · 每日 100万 tok（有效期至 ${new Date(st.expires_at).toLocaleDateString('zh-CN')}，续费自动顺延）`
        : `免费版：每周一 0 点刷新 ${formatTok(st ? st.limit_tokens : 100000)} · 升级后立即享每天 100万 tok + 深度思考`;

  const hasGenericForChannel = (ch) =>
    codes.some((c) => c.channel === ch && Math.abs(Number(c.amount)) < 0.005);
  const hasChannelForAmount = (amt, ch) =>
    hasGenericForChannel(ch) || codes.some((c) => c.channel === ch && Math.abs(Number(c.amount) - Number(amt)) < 0.005);

  const plansHtml = plans
    .map((p) => {
      const selected = ui.ai.selectedPlanId === p.id;
      const hasWx = hasChannelForAmount(p.price_cny, 'wechat');
      const hasAli = hasChannelForAmount(p.price_cny, 'alipay');
      const noCodes = !hasWx && !hasAli;
      const afdianLink = afdianPlanLink(p.id);
      return `
          <div class="ai-plan-card ${selected ? 'active' : ''}" data-select-ai-plan="${esc(p.id)}">
            <div class="ai-plan-top">
              <div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <strong style="font-size:15.5px;color:var(--hig-text-1)">${esc(p.name)}</strong>
                  ${p.badge ? `<span class="ai-llm-tag">${esc(p.badge)}</span>` : ''}
                </div>
                <div style="font-size:12px;color:var(--hig-text-3);margin-top:4px;line-height:1.45">${esc(p.description || 'DeepSeek 大模型驱动（非普通聊天机器人）')}</div>
              </div>
              <div class="ai-plan-price tabular-nums">¥${formatMoney(p.price_cny)}</div>
            </div>
            ${
            selected
              ? afdianLink
                ? `<div class="ai-channel-row">
                       <button type="button" class="friend-mini-btn primary lg-tactile" style="height:44px;grid-column:1 / -1" data-create-order="${esc(p.id)}" data-channel="afdian">去爱发电付款 ¥${formatMoney(p.price_cny)}</button>
                     </div>
                     <div style="margin-top:6px;font-size:12px;color:var(--hig-text-3)">在爱发电里用微信或支付宝付款，电脑上可以扫码。</div>`
                : noCodes
                ? `<div style="margin-top:10px;padding:9px 11px;border-radius:12px;background:var(--hig-card-subtle);font-size:12px;color:var(--hig-text-3)">
                       暂未在后台上传 ¥${formatMoney(p.price_cny)} 对应收款码。管理员在桌面「纸飞机管理后台 → 订单与AI」上传微信/支付宝收款码后即可直接扫码开通！
                     </div>`
                : `<div class="ai-channel-row">
                       <button type="button" class="friend-mini-btn ${hasWx ? 'primary' : 'muted'} lg-tactile" style="height:36px;background:${hasWx ? '#07C160' : ''}" data-create-order="${esc(p.id)}" data-channel="wechat" ${hasWx ? '' : 'disabled'}>${hasWx ? '💚 微信扫码开通' : '微信码未上架'}</button>
                       <button type="button" class="friend-mini-btn ${hasAli ? 'primary' : 'muted'} lg-tactile" style="height:36px;background:${hasAli ? '#1677FF' : ''}" data-create-order="${esc(p.id)}" data-channel="alipay" ${hasAli ? '' : 'disabled'}>${hasAli ? '💙 支付宝扫码开通' : '支付宝码未上架'}</button>
                     </div>`
              : ''
          }
          </div>`;
    })
    .join('');

  const exactAmtStr = ord ? Number(ord.amount).toFixed(2) : '';
  const discountCents = ord
    ? Number(
        ord.discount_cents != null
          ? ord.discount_cents
          : Math.max(0, Math.round((Number(ord.base_amount || ord.amount) - Number(ord.amount)) * 100))
      )
    : 0;
  const afdianHtml = ord && ord.channel === 'afdian'
    ? `
        <div class="ai-qr-panel" id="aiActiveOrderPanel">
          <div style="font-size:14px;font-weight:800;color:var(--hig-text-1)">爱发电付款 · ${esc(ord.plan_name)}</div>
          <div style="margin-top:8px">
            <span class="ai-order-code-box tabular-nums">
              <span>¥${formatMoney(ord.amount)} · 订单号 ${esc(ord.code)}</span>
              <button type="button" class="x-text-btn" data-copy-order="${esc(ord.code)}" style="font-size:12px;color:var(--hig-blue);min-height:32px;min-width:44px;padding:0 8px">复制</button>
            </span>
          </div>
          <ol style="text-align:left;margin:10px 0 0;padding-left:20px;font-size:13px;line-height:1.6;color:var(--hig-text-2)">
            <li>点「打开爱发电付款」，选微信或支付宝付 ¥${formatMoney(ord.amount)}，电脑上可以扫码。</li>
            <li>在爱发电的<strong>留言</strong>里粘贴订单号 <strong class="tabular-nums">${esc(ord.code)}</strong>。没有订单号就不能自动开通。</li>
            <li>付完回到这里，一般几秒内自动开通。</li>
          </ol>
          <div class="ai-countdown-pill tabular-nums" id="aiOrderCountdown"></div>
          <button type="button" class="friend-mini-btn primary lg-tactile" style="height:44px;width:100%;margin-top:8px" data-open-afdian="${ord.id}">打开爱发电付款</button>
          <input class="field-input" id="aiPayerNoteInput" maxlength="40" placeholder="选填：爱发电昵称，方便站长核对" style="margin:8px 0" />
          <div style="display:flex;gap:8px">
            <button type="button" class="friend-mini-btn muted lg-tactile" style="height:38px;flex:1" data-cancel-order="${ord.id}">取消订单</button>
            <button type="button" class="friend-mini-btn soft lg-tactile" style="height:38px;flex:1.6" data-afdian-sync="${ord.id}">我已付款，查询到账</button>
          </div>
          <button type="button" class="x-text-btn" style="margin-top:8px;font-size:12.5px;color:var(--hig-blue);min-height:28px" data-claim-order="${ord.id}">没有自动开通？通知站长核对</button>
        </div>`
    : '';
  const qrHtml = afdianHtml || (ord
    ? `
        <div class="ai-qr-panel" id="aiActiveOrderPanel">
          <div style="font-size:14px;font-weight:800;color:var(--hig-text-1)">
            ${ord.channel === 'wechat' ? '💚 微信' : '💙 支付宝'}扫码支付 · ${esc(ord.plan_name)}
          </div>
          ${
          ord.is_dynamic_amount
            ? `
                <div class="ai-exact-pay-box">
                  <div style="display:flex;align-items:baseline;justify-content:center;gap:8px;flex-wrap:wrap">
                    <span class="ai-exact-amt tabular-nums">¥${exactAmtStr}</span>
                    ${
                    discountCents > 0
                      ? `<span class="ai-discount-pill tabular-nums">随机立减 ¥${(discountCents / 100).toFixed(2)}</span>`
                      : ''
                  }
                    <button type="button" class="x-text-btn" data-copy-amount="${exactAmtStr}" style="font-size:12px;color:var(--hig-blue);min-height:24px;padding:0 6px">复制金额</button>
                  </div>
                  <div class="ai-exact-warn">⚠️ 扫码后请输入 <strong>${exactAmtStr}</strong> 元，站长按这个金额核对到账</div>
                </div>
              `
            : `
                <div style="margin-top:8px">
                  <span class="ai-order-code-box tabular-nums">
                    <span>实付 ¥${formatMoney(ord.amount)} · 订单号 ${esc(ord.code)}</span>
                    <button type="button" class="x-text-btn" data-copy-order="${esc(ord.code)}" style="font-size:12px;color:var(--hig-blue);min-height:24px;padding:0 6px">复制</button>
                  </span>
                </div>
                <div style="font-size:12px;color:var(--hig-text-2);margin-top:6px">付款时请务必在转账备注里填写订单号 <strong>${esc(ord.code)}</strong></div>
              `
        }
          <div class="ai-countdown-pill tabular-nums" id="aiOrderCountdown"></div>
          ${ord.qr_image ? `<img src="${esc(ord.qr_image)}" alt="收款码" />` : ''}
          <input class="field-input" id="aiPayerNoteInput" maxlength="40" placeholder="选填：你的微信/支付宝昵称（方便站长核对）" style="margin:8px 0" />
          <div style="display:flex;gap:8px">
            <button type="button" class="friend-mini-btn muted lg-tactile" style="height:38px;flex:1" data-cancel-order="${ord.id}">取消订单</button>
            <button type="button" class="friend-mini-btn primary lg-tactile" style="height:38px;flex:1.6" data-claim-order="${ord.id}">✓ 我已付款，通知站长核对</button>
          </div>
        </div>`
    : '');

  const statusBadge = {
    open: { txt: '待确认', cls: 'orange' },
    paid: { txt: '已到账生效', cls: 'green' },
    rejected: { txt: '已驳回', cls: 'red' },
    cancelled: { txt: '已取消', cls: 'muted' },
  };

  const ordersHtml = (ui.ai.orders || []).length
    ? ui.ai.orders
        .map((o) => {
          const sb = statusBadge[o.status] || statusBadge.open;
          const stText = o.status === 'open' ? (o.claimed_at ? '已提交核单 · 等待站长确认' : '待付款') : sb.txt;
          return `
              <div class="setting-row" style="align-items:flex-start;flex-direction:column;gap:5px">
                <div style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <strong style="font-size:13.5px">${esc(o.plan_name || o.plan_id)} · ¥${formatMoney(o.amount)}</strong>
                  <span class="tabular-nums" style="font-size:11.5px;font-weight:700;color:var(--hig-${sb.cls === 'muted' ? 'text-4' : sb.cls})">${stText}</span>
                </div>
                <div style="font-size:11.8px;color:var(--hig-text-3)" class="tabular-nums">
                  订单号 ${esc(o.code)} · ${payChannelLabel(o.channel)} · ${D.formatRelativeTime(new Date(o.created_at).getTime())}
                </div>
                ${o.reason ? `<div style="font-size:11.8px;color:var(--hig-text-2)">说明：${esc(o.reason)}</div>` : ''}
                ${
                o.status === 'open' && !o.claimed_at
                  ? `<div style="display:flex;gap:8px;margin-top:2px">
                         <button type="button" class="friend-mini-btn soft lg-tactile" data-create-order="${esc(o.plan_id)}" data-channel="${esc(o.channel)}">继续付款</button>
                         <button type="button" class="friend-mini-btn muted lg-tactile" data-cancel-order="${o.id}">取消</button>
                       </div>`
                  : ''
              }
              </div>`;
        })
        .join('')
    : `<div class="setting-row"><div class="setting-sub">暂无订阅订单记录</div></div>`;

  body.innerHTML = `
      <div class="ai-welcome-box ai-sub-hero" style="padding:18px;margin-bottom:14px">
        <div style="display:flex;align-items:center;gap:12px;text-align:left">
          <img src="icons/blue-fat-fish.png?v=2.7.1" alt="蓝色大肥鱼" style="width:52px;height:52px;margin:0;flex-shrink:0" />
          <div style="min-width:0">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <strong style="font-size:16px">蓝色大肥鱼 · 大模型订阅</strong>
              <span class="ai-llm-tag">DeepSeek</span>
            </div>
            <div style="font-size:12px;color:#0284c7;font-weight:700;margin-top:3px">※ 真实大语言模型驱动，非普通聊天机器人（仅纯净文字聊天）</div>
            <div style="font-size:11.8px;color:var(--hig-text-3);margin-top:4px">${esc(statusLine)}</div>
          </div>
        </div>
        <div class="ai-perks-grid">
          <div class="ai-perk-item"><span>⚡</span><span>每天 100 万 tok（免费每周 10 万）</span></div>
          <div class="ai-perk-item"><span>💬</span><span>最多 3 个独立会话（免费单会话）</span></div>
          <div class="ai-perk-item"><span class="title-badge-icon blue-seal" style="margin:0;width:16px;height:16px">${ENTITLEMENT_CATALOG.ai_plus.svg}</span><span>赠送 X 风格专属蓝标称号</span></div>
          <div class="ai-perk-item"><span>🧠</span><span>解锁深度思考推理模式</span></div>
        </div>
      </div>

      <div class="ai-plan-list">${plansHtml}</div>
      ${qrHtml}

      <div class="settings-group-title" style="margin-top:16px">我的订阅订单</div>
      <div class="settings-group" style="margin-bottom:16px">${ordersHtml}</div>
    `;

  if (ord) startAiOrderCountdown();
}

async function openAiSubSheet() {
  if (!requireAuth('订阅蓝色大肥鱼大模型')) return;
  openSheet('aiSubSheet');
  renderAiSubBody();
  try {
    const [st, plans, codes, orders, afdian] = await Promise.all([
      Cloud.fetchAiStatus(),
      Cloud.fetchPayPlans(),
      Cloud.fetchPayCodes(),
      Cloud.fetchMyPayOrders(),
      Cloud.fetchAfdianConfig ? Cloud.fetchAfdianConfig().catch(() => null) : Promise.resolve(null),
    ]);
    if (st) ui.ai.status = st;
    if (plans && plans.length) ui.ai.plans = plans;
    ui.ai.codes = codes || [];
    ui.ai.orders = orders || [];
    ui.ai.afdian = afdian;
    renderAiSubBody();
  } catch {}
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：选套餐、下单、复制金额 / 订单号、我已付款、取消订单。返回 true 表示已处理。
function handleAiPayClick(e) {
  const planCard = e.target.closest('[data-select-ai-plan]');
  if (planCard && !e.target.closest('[data-create-order]')) {
    ui.ai.selectedPlanId = planCard.dataset.selectAiPlan;
    fx('tap');
    renderAiSubBody();
    return true;
  }
  const createOrdBtn = e.target.closest('[data-create-order]');
  if (createOrdBtn) {
    const planId = createOrdBtn.dataset.createOrder;
    const channel = createOrdBtn.dataset.channel;
    createOrdBtn.disabled = true;
    Cloud.createPayOrder(planId, channel)
      .then((ord) => {
        ui.ai.activeOrder = ord;
        fx('notify');
        renderAiSubBody();
        Cloud.fetchMyPayOrders().then((list) => {
          ui.ai.orders = list || [];
          renderAiSubBody();
        });
      })
      .catch((err) => {
        createOrdBtn.disabled = false;
        fx('warn');
        notifyToast(err.message || '下单失败', 'orange');
      });
    return true;
  }
  const openAfdianBtn = e.target.closest('[data-open-afdian]');
  if (openAfdianBtn) {
    const ord = ui.ai.activeOrder;
    const link = ord ? ord.pay_url || afdianPlanLink(ord.plan_id) : '';
    if (!ord || !AFDIAN_LINK_RE.test(link)) {
      fx('warn');
      notifyToast('这个套餐的爱发电链接还没配置好，请联系站长', 'orange');
      return true;
    }
    // 爱发电没有公开说明这两个参数；页面认得就自动带上订单号，不认得也不影响付款，所以同时复制订单号让同学粘贴到留言。
    const url = new URL(link);
    url.searchParams.set('custom_order_id', ord.code);
    url.searchParams.set('remark', ord.code);
    navigator.clipboard?.writeText(ord.code).catch(() => {});
    ui.ai.afdianOpenedAt = Date.now();
    fx('tap');
    notifyToast(`已复制订单号 ${ord.code}，付款时粘贴到爱发电的留言里`, 'green');
    window.open(url.toString(), '_blank', 'noopener');
    return true;
  }
  const afdianSyncBtn = e.target.closest('[data-afdian-sync]');
  if (afdianSyncBtn) {
    afdianSyncBtn.disabled = true;
    afdianSyncBtn.textContent = '正在查询到账…';
    runAfdianSync(true).finally(() => {
      afdianSyncBtn.disabled = false;
      afdianSyncBtn.textContent = '我已付款，查询到账';
    });
    return true;
  }
  const copyAmtBtn = e.target.closest('[data-copy-amount]');
  if (copyAmtBtn) {
    const amt = copyAmtBtn.dataset.copyAmount;
    try { navigator.clipboard.writeText(amt); } catch {}
    fx('like');
    notifyToast(`已复制精确金额 ${amt}，扫码后请直接输入该金额`, 'green');
    return true;
  }
  const copyOrdBtn = e.target.closest('[data-copy-order]');
  if (copyOrdBtn) {
    const code = copyOrdBtn.dataset.copyOrder;
    navigator.clipboard?.writeText(code).catch(() => {});
    fx('like');
    const toAfdian = ui.ai.activeOrder && ui.ai.activeOrder.channel === 'afdian';
    notifyToast(`已复制订单号 ${code}，请粘贴到${toAfdian ? '爱发电的留言' : '付款备注'}`, 'green');
    return true;
  }
  const claimOrdBtn = e.target.closest('[data-claim-order]');
  if (claimOrdBtn) {
    const oid = claimOrdBtn.dataset.claimOrder;
    const note = ($('#aiPayerNoteInput')?.value || '').trim();
    claimOrdBtn.disabled = true;
    Cloud.claimPayOrder(oid, note)
      .then(() => {
        ui.ai.activeOrder = null;
        clearAiCountdown();
        fx('send');
        notifyToast('已提交核单！站长确认到账后自动激活订阅', 'green');
        return Cloud.fetchMyPayOrders();
      })
      .then((list) => {
        ui.ai.orders = list || [];
        renderAiSubBody();
      })
      .catch((err) => {
        claimOrdBtn.disabled = false;
        fx('warn');
        notifyToast(err.message || '提交失败', 'orange');
      });
    return true;
  }
  const cancelOrdBtn = e.target.closest('[data-cancel-order]');
  if (cancelOrdBtn) {
    const oid = cancelOrdBtn.dataset.cancelOrder;
    Cloud.cancelPayOrder(oid)
      .then(() => {
        if (ui.ai.activeOrder && String(ui.ai.activeOrder.id) === String(oid)) {
          ui.ai.activeOrder = null;
          clearAiCountdown();
        }
        fx('switch');
        notifyToast('订单已取消', 'blue');
        return Cloud.fetchMyPayOrders();
      })
      .then((list) => {
        ui.ai.orders = list || [];
        renderAiSubBody();
      })
      .catch((err) => {
        fx('warn');
        notifyToast(err.message || '取消失败', 'orange');
      });
    return true;
  }
  return false;
}
