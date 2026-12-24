/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 「蓝色大肥鱼」扫码订阅
 * 套餐展示、创建订单、到账轮询与倒计时、我已付款 / 取消订单。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// 付款方式：微信、支付宝直接扫站长上传的收款码（付完点「我已付款」，站长核对后开通）；
// 爱发电开启时再多一个「爱发电」（在爱发电里选微信或支付宝，到账按订单号自动开通）。
const AFDIAN_LINK_RE = /^https:\/\/(www\.)?(afdian\.(com|net)|ifdian\.net)\//i;

// 在手机上：自己的屏幕扫不了自己，要先保存收款码，再到微信 / 支付宝的扫一扫里从相册选
function payOnPhone() {
  return IS_CAPACITOR || Boolean(window.matchMedia && matchMedia('(pointer: coarse)').matches);
}

const PAY_APPS = {
  wechat: { name: '微信', scheme: 'weixin://' },
  // saId=10000007 直接打开支付宝的扫一扫
  alipay: { name: '支付宝', scheme: 'alipays://platformapi/startapp?saId=10000007' },
};

// ─── 订阅页的五块数据各自加载（审查第 11 项） ───────────────────────────────
// 额度、套餐、收款码、订单记录、爱发电互不牵连：哪块失败只影响哪块，加载到的照常显示。
// 「没配置」（请求成功但没有）和「没加载出来」（请求失败）分开说；失败时留着这个账号上次的数据，写明是几点的，并且每块都能单独重试。
const PAY_PARTS = {
  status: {
    label: '额度',
    // fetchAiStatus 出错时返回 null，这里当作失败
    load: () => Cloud.fetchAiStatus().then((v) => {
      if (!v) throw new Error('empty');
      return v;
    }),
    apply: (v) => { ui.ai.status = v; },
  },
  // 签到积分（checkin.js）：结果存在 checkinState 里，这里不用另外保存
  points: { label: '积分', load: loadCheckinStatus, apply: () => {} },
  wallet: {
    label: '卡包',
    load: loadTrialWallet,
    apply: (v) => { ui.ai.trialWallet = v; },
  },
  plans: { label: '套餐', load: () => Cloud.fetchPayPlans(), apply: (v) => { if (v && v.length) ui.ai.plans = v; } },
  codes: { label: '收款码', load: () => Cloud.fetchPayCodes(), apply: (v) => { ui.ai.codes = v || []; } },
  orders: { label: '订单记录', load: () => Cloud.fetchMyPayOrders(), apply: (v) => { ui.ai.orders = v || []; } },
  afdian: {
    label: '爱发电',
    load: () => (Cloud.fetchAfdianConfig ? Cloud.fetchAfdianConfig() : Promise.resolve(null)),
    apply: (v) => { ui.ai.afdian = v; },
  },
};

// { state: 'loading' | 'ok' | 'error', at: 上次成功的时间 }
function payPart(part) {
  return (ui.ai.load && ui.ai.load[part]) || { state: 'idle', at: 0 };
}

async function loadPayPart(part, epoch) {
  // 同账号快速刷新或刚启用卡后，不让更早发出的慢请求覆盖新余额。
  const loading = payPart(part);
  const uid = getActiveUser()?.id;
  const stale = () => payStale(epoch) || payPart(part) !== loading || getActiveUser()?.id !== uid;
  try {
    const value = await PAY_PARTS[part].load();
    if (stale()) return false;
    PAY_PARTS[part].apply(value);
    ui.ai.load[part] = { state: 'ok', at: Date.now() };
    return true;
  } catch {
    if (stale()) return false;
    ui.ai.load[part] = { state: 'error', at: payPart(part).at };
    return false;
  }
}

// 返回没加载成功的部分（换了账号时返回 null）。每块回来就重画一次，不等最慢的那块。
async function refreshAiSubData(parts = Object.keys(PAY_PARTS)) {
  const epoch = ui.ai.payEpoch;
  if (!ui.ai.load) ui.ai.load = {};
  parts.forEach((p) => { ui.ai.load[p] = { state: 'loading', at: payPart(p).at }; });
  renderAiSubBody();
  const results = await Promise.all(parts.map((p) => loadPayPart(p, epoch).then((ok) => {
    if (!payStale(epoch)) renderAiSubBody();
    return ok;
  })));
  if (payStale(epoch)) return null;
  return parts.filter((_, i) => !results[i]);
}

function payTimeText(ts) {
  return ts ? `${formatClockHHMM(ts)} ` : '';
}

// 某块没加载出来时的一行说明 + 重试；有上次的数据就说「没更新，下面是几点的」
function payPartNote(part, { stale = '', missing = '' } = {}) {
  const st = payPart(part);
  if (st.state !== 'error') return '';
  const text = st.at && stale ? stale.replace('{time}', payTimeText(st.at)) : missing;
  return `<div class="pay-part-note" role="status">
      <span>${text}</span>
      <button type="button" class="pay-part-retry lg-tactile" data-retry-pay-part="${part}">重试</button>
    </div>`;
}

function payMethodRows(plan, hasWx, hasAli, afdianLink) {
  const price = formatMoney(plan.price_cny);
  const rows = [];
  if (hasWx) rows.push({ ch: 'wechat', mark: '微', title: `用微信付 ¥${price}`, sub: '扫收款码付款，付完点「我已付款」，站长核对后开通' });
  if (hasAli) rows.push({ ch: 'alipay', mark: '支', title: `用支付宝付 ¥${price}`, sub: '扫收款码付款，付完点「我已付款」，站长核对后开通' });
  if (afdianLink) rows.push({ ch: 'afdian', mark: '爱', title: `用爱发电付 ¥${price}`, tag: '自动开通', sub: '在爱发电里选微信或支付宝，付完几秒内自动开通' });
  const codesState = payPart('codes').state;
  const afdianState = payPart('afdian').state;
  // 收款码和爱发电是两次请求：一边失败不影响另一边已经加载到的付款方式
  const notes = `
      ${payPartNote('codes', { stale: '微信、支付宝收款码没更新，下面是 {time}加载的', missing: '微信、支付宝收款码没加载出来' })}
      ${payPartNote('afdian', { stale: '爱发电没更新，下面是 {time}加载的', missing: '爱发电付款方式没加载出来' })}`;
  if (!rows.length) {
    if (codesState === 'loading' || afdianState === 'loading') {
      return `<div class="ai-pay-empty" role="status">正在加载付款方式…</div>`;
    }
    if (codesState === 'ok' && afdianState === 'ok') {
      return `<div class="ai-pay-empty">这个套餐暂时还不能付款：站长还没上传收款码，也没开通爱发电。过一阵再来看看。</div>`;
    }
    return notes;
  }
  return `${notes}
    <div class="ai-pay-methods" role="group" aria-label="选择付款方式">
      ${rows
        .map(
          (m) => `
        <button type="button" class="ai-pay-method ${m.ch} lg-tactile" data-create-order="${esc(plan.id)}" data-channel="${m.ch}">
          <span class="ai-pay-mark" aria-hidden="true">${m.mark}</span>
          <span class="ai-pay-text">
            <span class="ai-pay-title">${m.title}${m.tag ? `<span class="ai-pay-tag">${m.tag}</span>` : ''}</span>
            <span class="ai-pay-sub">${m.sub}</span>
          </span>
          <span class="ai-pay-chev" aria-hidden="true">›</span>
        </button>`
        )
        .join('')}
    </div>`;
}

function blobFromImageSrc(src) {
  return fetch(src).then((r) => {
    if (!r.ok) throw new Error('收款码图片读取失败');
    return r.blob();
  });
}

// 保存收款码：安装包里弹系统分享（可以选「保存图片」或发到微信再长按识别），网页里能分享文件就分享，不能就下载
async function savePayQr(button) {
  const ord = myActiveOrder();
  if (!ord || !ord.qr_image) return;
  const app = PAY_APPS[ord.channel] || PAY_APPS.wechat;
  const filename = `${app.name}收款码-${ord.code}.png`;
  button.disabled = true;
  try {
    const blob = await blobFromImageSrc(ord.qr_image);
    const native = nativeSharePlugins();
    if (native && !native.missing) {
      const data = await blobToBase64(blob);
      const saved = await native.Filesystem.writeFile({ path: `pay-qr-${ord.code}.png`, data, directory: 'CACHE' });
      await native.Share.share({ files: [saved.uri], dialogTitle: '选「保存图片」或「保存到相册」' });
      return;
    }
    const file = new File([blob], filename, { type: blob.type || 'image/png' });
    if (payOnPhone() && webCanShareFile(file)) {
      await navigator.share({ files: [file] });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    fx('like');
    notifyToast(`已开始下载收款码，到${app.name}的扫一扫里点右上角相册选它`, 'green');
  } catch (err) {
    const msg = String((err && (err.message || err.name)) || '');
    if (!/cancel|abort/i.test(msg)) notifyToast('没能保存收款码：长按上面的二维码图片也可以保存', 'orange');
  } finally {
    button.disabled = false;
  }
}

function openPayApp(channel) {
  const app = PAY_APPS[channel];
  if (!app) return;
  fx('tap');
  // 没装这个 App 时系统没有反应：1.6 秒后页面还在前台，就说明没打开
  setTimeout(() => {
    if (document.visibilityState === 'visible') {
      notifyToast(`没能打开${app.name}。请手动打开${app.name}，点「扫一扫」→ 右上角相册，选刚保存的收款码`, 'orange');
    }
  }, 1600);
  location.href = app.scheme;
}

function afdianPlanLink(planId) {
  const cfg = ui.ai.afdian;
  const link = cfg && cfg.enabled && cfg.links ? String(cfg.links[planId] || '') : '';
  return AFDIAN_LINK_RE.test(link) ? link : '';
}

function payChannelLabel(channel) {
  return channel === 'wechat' ? '微信' : channel === 'afdian' ? '爱发电' : '支付宝';
}

// 付款状态只属于当前账号。退出或换号时整体清掉；epoch 加一后，换号前发出的请求晚到也不再写回界面
function resetAiPayState() {
  ui.ai.payEpoch = (ui.ai.payEpoch || 0) + 1;
  clearAiCountdown();
  ui.ai.activeOrder = null;
  ui.ai.orders = [];
  ui.ai.load = {};
  ui.ai.status = null;
  ui.ai.trialWallet = null;
  ui.ai.trialBusy = false;
  ui.ai.trialFeedback = '';
  ui.ai.redeem = null;
  ui.ai.payerNote = null;
  ui.ai.celebrate = null;
  ui.ai.afdianOpenedAt = 0;
  ui.ai.afdianSyncedAt = 0;
  $('#aiSubBody')?.replaceChildren();
}

function payStale(epoch) {
  return epoch !== ui.ai.payEpoch;
}

// 只显示属于当前登录账号的付款单
function myActiveOrder() {
  const ord = ui.ai.activeOrder;
  const me = getActiveUser();
  return ord && me && ord.ownerId === me.id ? ord : null;
}

async function celebrateAiOrderPaid() {
  const epoch = ui.ai.payEpoch;
  const planName = ui.ai.activeOrder?.plan_name || '';
  ui.ai.activeOrder = null;
  clearAiCountdown();
  fx('like');
  // 正看着套餐页：在页面顶部原地翻出一枚开通徽章（motion-pack.js）；不在套餐页才弹提示
  ui.ai.celebrate = { planName, played: false };
  if (ui.activeSheet !== 'aiSubSheet') {
    notifyToast('🎉 已到账！每日 100 万 tok + 3 会话 + 专属蓝标称号已开通', 'green');
  }
  const me = getActiveUser();
  if (typeof socialPoll !== 'undefined' && socialPoll.at) socialPoll.at.fish = 0;
  const [st] = await Promise.all([
    Cloud.fetchAiStatus().catch(() => null),
    me && Cloud.fetchProfile ? Cloud.fetchProfile(me.id).catch(() => null) : Promise.resolve(null),
    syncSocialData(true).catch(() => null),
  ]);
  if (payStale(epoch)) return;
  if (st) ui.ai.status = st;
  renderAiSubBody();
  renderAiStatusStrip();
  renderAiSessionBar();
  renderProfile();
}

// 让边缘函数补查爱发电最近的订单（推送没到时用），再刷新自己的订单状态。manual 为 true 时把结果告诉用户。
async function runAfdianSync(manual) {
  const ord = myActiveOrder();
  if (!ord || ord.channel !== 'afdian') return;
  const epoch = ui.ai.payEpoch;
  ui.ai.afdianSyncedAt = Date.now();
  try {
    const res = await Cloud.syncAfdianPayments();
    const list = await Cloud.fetchMyPayOrders();
    if (payStale(epoch)) return;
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
    if (manual && !payStale(epoch)) notifyToast(err.message || '查询失败，请稍后再试', 'orange');
  }
}

// 从爱发电付款回来（切回本页或回到应用）时自动查一次到账。
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const ord = myActiveOrder();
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
    const ord = myActiveOrder();
    const sheetOpen = $('#aiSubSheet')?.classList.contains('open');
    if (!ord || !sheetOpen) {
      if (!ord) clearAiCountdown();
      return;
    }
    if (busy) return;
    busy = true;
    const epoch = ui.ai.payEpoch;
    try {
      const list = await Cloud.fetchMyPayOrders();
      if (payStale(epoch) || !Array.isArray(list)) return;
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
    const ord = myActiveOrder();
    const el = $('#aiOrderCountdown');
    if (!ord || !el) return clearAiCountdown();
    const expires = new Date(ord.expires_at);
    const leftMs = expires.getTime() - Date.now();
    if (ord.channel === 'afdian') {
      el.textContent = leftMs > 0
        ? `请在 ${expires.getHours()}:${String(expires.getMinutes()).padStart(2, '0')} 前付款`
        : '订单已过期。还没付款的话，请取消订单后重新点「用爱发电付」';
      return;
    }
    if (leftMs <= 0) {
      el.textContent = '收款码已超时：还没付就点「取消订单」重新下单；已经付了照常点「我已付款」';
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
  const ord = myActiveOrder();
  const statusState = payPart('status').state;

  const statusLine = !me
    ? '免费每周 10万 tok · 登录后即可开通 Plus/Pro/Max/Ultra 解锁深度思考与角色扮演'
    : !st && statusState === 'loading'
      ? '正在查询你的额度…'
      : !st && statusState === 'error'
        ? '额度暂时没查到，不影响下单'
    : st && st.is_official
      ? `你的官方账号已内置超大额度（${formatTok(st.limit_tokens)} · 12 会话 · 全功能解锁）`
      : st && st.is_sub && st.period === 'plan' && st.expires_at
        ? `已开通 ${st.tier_name || '订阅'} · 本周期剩 ${formatTok(st.remaining_tokens)} / ${formatTok(st.limit_tokens)}（至 ${new Date(st.expires_at).toLocaleDateString('zh-CN')}，续费叠加）`
        : st && st.is_sub && st.expires_at
          ? `已开通体验订阅 · 今日剩 ${formatTok(st.remaining_tokens)}（至 ${new Date(st.expires_at).toLocaleDateString('zh-CN')}）`
          : st?.period === 'trial'
            ? `体验卡剩 ${trialBalance(st.remaining_tokens)} · ${trialDate(st.trial_expires_at)} 到期（北京时间）`
            : `免费版：每周一 0 点刷新 ${formatTok(st ? st.limit_tokens : 100000)} · 升级 Plus（¥1.9 起）立即享 1000万+ tok + 深度思考 + 角色扮演`;

  const hasGenericForChannel = (ch) =>
    codes.some((c) => c.channel === ch && Math.abs(Number(c.amount)) < 0.005);
  const hasChannelForAmount = (amt, ch) =>
    hasGenericForChannel(ch) || codes.some((c) => c.channel === ch && Math.abs(Number(c.amount) - Number(amt)) < 0.005);

  const plansHtml = plans
    .map((p) => {
      const selected = ui.ai.selectedPlanId === p.id;
      const tier = String(p.tier || (p.id === 'ai_ultra' ? 'ultra' : p.id === 'ai_max' ? 'max' : p.id === 'ai_pro' ? 'pro' : 'plus')).toLowerCase();
      const totalTok = Number(p.total_tokens || (p.days >= 90 ? 500000000 : p.days >= 30 ? 50000000 : 10000000));
      const maxSess = Number(p.max_sessions || (tier === 'ultra' ? 12 : tier === 'max' ? 8 : tier === 'pro' ? 5 : 3));
      const hasWx = hasChannelForAmount(p.price_cny, 'wechat');
      const hasAli = hasChannelForAmount(p.price_cny, 'alipay');
      const afdianLink = afdianPlanLink(p.id);
      return `
          <div class="ai-plan-card tier-${esc(tier)} ${selected ? 'active' : ''}" data-select-ai-plan="${esc(p.id)}">
            <div class="ai-plan-top">
              <div style="min-width:0">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <span class="ai-tier-badge tier-${esc(tier)}">${esc(tier.toUpperCase())}</span>
                  <strong style="font-size:15.5px;color:var(--hig-text-1)">${esc(p.name)}</strong>
                  ${p.badge ? `<span class="ai-llm-tag">${esc(p.badge)}</span>` : ''}
                </div>
                <div class="ai-plan-specs tabular-nums">
                  <span class="ai-plan-quota-pill">⚡ ${esc(formatTok(totalTok))}</span>
                  <span class="ai-plan-spec-chip">💬 ${maxSess} 会话</span>
                  <span class="ai-plan-spec-chip">🧠 深度中/高</span>
                  <span class="ai-plan-spec-chip">🎭 角色扮演</span>
                </div>
                <div style="font-size:12px;color:var(--hig-text-3);margin-top:4px;line-height:1.45">${esc(p.description || 'DeepSeek 大模型驱动（非普通聊天机器人）')}</div>
              </div>
              <div class="ai-plan-price tabular-nums">¥${formatMoney(p.price_cny)}</div>
            </div>
            ${
              selected
                ? me
                  ? payMethodRows(p, hasWx, hasAli, afdianLink)
                  : `<div style="margin-top:10px"><button type="button" class="friend-mini-btn primary lg-tactile" style="width:100%;height:42px" data-guest-auth="开通 ${esc(p.name)}">登录或注册后立即开通</button></div>`
                : ''
            }
          </div>`;
    })
    .join('');

  const plansNote = payPartNote('plans', {
    stale: '套餐没更新，下面是 {time}加载的',
    missing: '套餐没加载出来，下面是默认套餐，下单后以订单上的金额为准',
  });
  const payerNote = ord && ui.ai.payerNote && ui.ai.payerNote.orderId === String(ord.id) ? ui.ai.payerNote.text : '';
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
              <button type="button" class="x-text-btn pay-copy-btn" data-copy-order="${esc(ord.code)}">复制订单号</button>
            </span>
          </div>
          <ol style="text-align:left;margin:10px 0 0;padding-left:20px;font-size:13px;line-height:1.6;color:var(--hig-text-2)">
            <li>点「打开爱发电付款」，选微信或支付宝付 ¥${formatMoney(ord.amount)}，电脑上可以扫码。</li>
            <li>在爱发电的<strong>留言</strong>里粘贴订单号 <strong class="tabular-nums">${esc(ord.code)}</strong>。没有订单号就不能自动开通。</li>
            <li>付完回到这里，一般几秒内自动开通。</li>
          </ol>
          <div class="ai-countdown-pill tabular-nums" id="aiOrderCountdown"></div>
          <button type="button" class="friend-mini-btn primary lg-tactile" style="height:44px;width:100%;margin-top:8px" data-open-afdian="${ord.id}" data-pay-primary data-copy-host>${ui.ai.afdianManualCopy === String(ord.id) ? '我记下订单号了，打开爱发电' : '复制订单号并打开爱发电'}</button>
          <input class="field-input" id="aiPayerNoteInput" maxlength="40" placeholder="选填：爱发电昵称，方便站长核对" style="margin:8px 0" value="${esc(payerNote)}" />
          <div style="display:flex;gap:8px">
            <button type="button" class="friend-mini-btn muted lg-tactile" style="height:38px;flex:1" data-cancel-order="${ord.id}">取消订单</button>
            <button type="button" class="friend-mini-btn soft lg-tactile" style="height:38px;flex:1.6" data-afdian-sync="${ord.id}">我已付款，查询到账</button>
          </div>
          <button type="button" class="x-text-btn" style="margin-top:8px;font-size:12.5px;color:var(--hig-blue);min-height:28px" data-claim-order="${ord.id}">没有自动开通？通知站长核对</button>
        </div>`
    : '';
  const payApp = ord ? PAY_APPS[ord.channel] || PAY_APPS.alipay : null;
  const onPhone = payOnPhone();
  const qrSteps = ord && !afdianHtml
    ? [
        !onPhone
          ? `用手机打开${payApp.name}「扫一扫」，扫下面的收款码。`
          : IS_CAPACITOR
            ? `点「保存收款码」，在弹出的面板里选「保存图片」或「保存到相册」；再点「打开${payApp.name}」，在扫一扫里点右上角相册，选这张收款码。`
            : `点「保存收款码」，再点「打开${payApp.name}」，在扫一扫里点右上角相册，选这张收款码。`,
        ord.is_dynamic_amount
          ? `付款金额填 <strong class="tabular-nums">¥${exactAmtStr}</strong>，带上零头，站长靠这个金额认出是你。`
          : `付款时在备注里填订单号 <strong class="tabular-nums">${esc(ord.code)}</strong>。`,
        '付完点「我已付款」。站长核对到账后开通，进度看下方「我的订阅订单」。',
      ]
    : [];
  const qrHtml = afdianHtml || (ord
    ? `
        <div class="ai-qr-panel" id="aiActiveOrderPanel">
          <div style="font-size:14px;font-weight:800;color:var(--hig-text-1)">
            ${payApp.name}扫码付款 · ${esc(ord.plan_name)}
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
                    <button type="button" class="x-text-btn pay-copy-btn" data-copy-amount="${exactAmtStr}">复制金额</button>
                  </div>
                  <div class="ai-exact-warn">⚠️ 扫码后请输入 <strong>${exactAmtStr}</strong> 元，站长按这个金额核对到账</div>
                </div>
              `
            : `
                <div style="margin-top:8px">
                  <span class="ai-order-code-box tabular-nums">
                    <span>实付 ¥${formatMoney(ord.amount)} · 订单号 ${esc(ord.code)}</span>
                    <button type="button" class="x-text-btn pay-copy-btn" data-copy-order="${esc(ord.code)}">复制订单号</button>
                  </span>
                </div>
                <div style="font-size:12px;color:var(--hig-text-2);margin-top:6px">付款时请务必在转账备注里填写订单号 <strong>${esc(ord.code)}</strong></div>
              `
        }
          <div class="ai-countdown-pill tabular-nums" id="aiOrderCountdown"></div>
          ${ord.qr_image ? `<img class="ai-pay-qr" src="${esc(ord.qr_image)}" alt="${payApp.name}收款码，付 ¥${formatMoney(ord.amount)}" ${onPhone ? '' : 'data-pay-primary'} />` : ''}
          ${
          onPhone && ord.qr_image
            ? `<div class="ai-pay-actions" data-pay-primary>
                 <button type="button" class="friend-mini-btn soft lg-tactile" data-save-pay-qr>保存收款码</button>
                 <button type="button" class="friend-mini-btn soft lg-tactile" data-open-pay-app="${esc(ord.channel)}">打开${payApp.name}</button>
               </div>`
            : ''
        }
          <ol class="ai-pay-steps">${qrSteps.map((s) => `<li>${s}</li>`).join('')}</ol>
          <input class="field-input" id="aiPayerNoteInput" maxlength="40" placeholder="选填：你的${payApp.name}昵称，方便站长核对" style="margin:8px 0" value="${esc(payerNote)}" />
          <div style="display:flex;gap:8px">
            <button type="button" class="friend-mini-btn muted lg-tactile" style="height:44px;flex:1" data-cancel-order="${ord.id}">取消订单</button>
            <button type="button" class="friend-mini-btn primary lg-tactile" style="height:44px;flex:1.6" data-claim-order="${ord.id}">我已付款，通知站长核对</button>
          </div>
        </div>`
    : '');

  const statusBadge = {
    open: { txt: '待确认', cls: 'orange' },
    paid: { txt: '已到账生效', cls: 'green' },
    rejected: { txt: '已驳回', cls: 'red' },
    cancelled: { txt: '已取消', cls: 'muted' },
  };

  const myOrders = me ? (ui.ai.orders || []).filter((o) => !o.uid || o.uid === me.id) : [];
  const ordersState = payPart('orders').state;
  const ordersNote = payPartNote('orders', {
    stale: '订单记录没更新，下面是 {time}的记录',
    missing: '订单记录没加载出来',
  });
  const ordersHtml = !myOrders.length && ordersState === 'loading'
    ? `<div class="setting-row"><div class="setting-sub">正在加载订单记录…</div></div>`
    : !myOrders.length && ordersState === 'error'
      ? ''
      : myOrders.length
    ? myOrders
        .map((o) => {
          const sb = statusBadge[o.status] || statusBadge.open;
          const stText = o.status === 'open' ? (o.claimed_at ? '已提交核单 · 等待站长确认' : '待付款') : sb.txt;
          return `
              <div class="setting-row" style="align-items:flex-start;flex-direction:column;gap:5px">
                <div style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <strong style="font-size:13.5px">${esc(o.plan_name || o.plan_id)} · ¥${formatMoney(o.amount)}</strong>
                  <span class="tabular-nums order-status ${sb.cls}">${stText}</span>
                </div>
                <div style="font-size:11.8px;color:var(--hig-text-3)" class="tabular-nums">
                  订单号 ${esc(o.code)} · ${payChannelLabel(o.channel)} · ${D.formatRelativeTime(new Date(o.created_at).getTime())}
                </div>
                ${o.status === 'open' ? orderStepsHtml(o) : ''}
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
      ${paidBadgeHtml(ui.ai.celebrate)}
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
            ${payPartNote('status', { stale: '额度没更新，上面是 {time}查到的', missing: '点「重试」再查一次额度' })}
          </div>
        </div>
        <div class="ai-perks-grid">
          <div class="ai-perk-item"><span>⚡</span><span>1000万～5亿 tok 超大额度池</span></div>
          <div class="ai-perk-item"><span>💬</span><span>多会话扩容（3 / 5 / 8 / 12 个）</span></div>
          <div class="ai-perk-item"><span>🧠</span><span>深度思考（中/高双档可调）</span></div>
          <div class="ai-perk-item"><span>🎭</span><span>角色扮演全套模板 + 自定义人设</span></div>
          <div class="ai-perk-item"><span>📣</span><span>评论区 @蓝色大肥鱼 公开助答（Grok 同款）</span></div>
          <div class="ai-perk-item"><span class="title-badge-icon blue-seal" style="margin:0;width:16px;height:16px">${renderBadgeSvg('ai_plus')}</span><span>赠送 X 风格专属蓝标称号</span></div>
        </div>
      </div>

      ${me ? renderTrialWallet() : ''}
      ${me ? renderRedeemBox() : ''}
      ${me ? renderPointsBox() : ''}
      ${plansNote}
      <div class="ai-plan-list">${plansHtml}</div>
      ${qrHtml}

      <div class="settings-group-title" style="margin-top:16px">我的订阅订单</div>
      ${ordersNote}
      ${ordersHtml ? `<div class="settings-group" style="margin-bottom:16px">${ordersHtml}</div>` : ''}
    `;

  if (ord) startAiOrderCountdown();
  playOrderMotion(body, ui.ai.celebrate);
}

// 返回没加载成功的部分；没登录时返回 null
async function openAiSubSheet() {
  ui.ai.celebrate = null;
  ui.ai.trialFeedback = '';
  openSheet('aiSubSheet');
  if (!getActiveUser()) {
    renderAiSubBody();
    return null;
  }
  return refreshAiSubData();
}

// 下单后把真正要点的付款动作带到眼前（审查第 18 项）：付款卡片一屏放得下就整张露出来，
// 放不下（360×760 这类小屏）就让「保存收款码 / 打开爱发电」这一步完整出现在屏幕中间。
function revealPayAction() {
  const panel = $('#aiActiveOrderPanel');
  const scroller = $('#aiSubBody');
  if (!panel || !scroller) return;
  const behavior = REDUCE_MOTION_QUERY && REDUCE_MOTION_QUERY.matches ? 'auto' : 'smooth';
  const action = panel.querySelector('[data-pay-primary]');
  if (!action || panel.offsetHeight <= scroller.clientHeight - 24) {
    panel.scrollIntoView({ behavior, block: 'start' });
    return;
  }
  action.scrollIntoView({ behavior, block: 'center' });
}

// 付款昵称跟着这张订单走：重查订单、重画页面都留着；换订单或换账号才清掉（审查第 18 项）
document.addEventListener('input', (e) => {
  if (e.target.id !== 'aiPayerNoteInput') return;
  const ord = myActiveOrder();
  if (ord) ui.ai.payerNote = { orderId: String(ord.id), text: e.target.value };
});

// 复制订单号、金额：按剪贴板真实结果提示；复制不了就在旁边摆出选好的文字（审查第 13 项）
async function copyPayText(button, text, label, okText) {
  const ok = await copyText(text);
  if (ok) {
    fx('like');
    notifyToast(okText, 'green');
  } else {
    fx('warn');
    showCopyFallback(button, text, label);
  }
  return ok;
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：选套餐、下单、复制金额 / 订单号、我已付款、取消订单。返回 true 表示已处理。
function handleAiPayClick(e) {
  const planCard = e.target.closest('[data-select-ai-plan]');
  // 套餐卡里的「重试」不算选套餐
  if (planCard && !e.target.closest('[data-create-order], [data-retry-pay-part]')) {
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
    createOrdBtn.setAttribute('aria-busy', 'true');
    const chev = createOrdBtn.querySelector('.ai-pay-chev');
    if (chev) chev.textContent = '…';
    const epoch = ui.ai.payEpoch;
    const ownerId = getActiveUser()?.id || '';
    Cloud.createPayOrder(planId, channel)
      .then((ord) => {
        // 下单途中退出或换了号：这张单属于上一个账号，不画出来
        if (payStale(epoch) || getActiveUser()?.id !== ownerId) return;
        // 换了一张订单：上一张的付款昵称和「手动记订单号」状态不带过来
        if (!ui.ai.payerNote || ui.ai.payerNote.orderId !== String(ord.id)) ui.ai.payerNote = null;
        ui.ai.afdianManualCopy = '';
        ui.ai.activeOrder = { ...ord, ownerId };
        fx('notify');
        renderAiSubBody();
        // 收款码在套餐卡下面，手机上常在屏幕外：滚过去
        revealPayAction();
        Cloud.fetchMyPayOrders().then((list) => {
          if (payStale(epoch)) return;
          ui.ai.orders = list || [];
          if (ui.ai.load) ui.ai.load.orders = { state: 'ok', at: Date.now() };
          renderAiSubBody();
        }).catch(() => {});
      })
      .catch((err) => {
        if (payStale(epoch)) return;
        createOrdBtn.disabled = false;
        createOrdBtn.removeAttribute('aria-busy');
        if (chev) chev.textContent = '›';
        fx('warn');
        notifyToast(err.message || '没能创建订单，检查网络后再点一次', 'orange');
      });
    return true;
  }
  const openAfdianBtn = e.target.closest('[data-open-afdian]');
  if (openAfdianBtn) {
    const ord = myActiveOrder();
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
    // 先复制再跳走（同步复制，跳转前就知道成没成功）。复制不了就先不跳：把订单号摆出来，
    // 记下后再点一次才打开爱发电，免得到了爱发电手上没有订单号（审查第 13 项）
    const manual = ui.ai.afdianManualCopy === String(ord.id);
    const copied = manual ? false : copyWithTextarea(ord.code);
    if (!copied && !manual) {
      ui.ai.afdianManualCopy = String(ord.id);
      fx('warn');
      openAfdianBtn.textContent = '我记下订单号了，打开爱发电';
      showCopyFallback(openAfdianBtn, ord.code, '订单号');
      return true;
    }
    ui.ai.afdianOpenedAt = Date.now();
    fx('tap');
    if (copied) notifyToast(`已复制订单号 ${ord.code}，付款时粘贴到爱发电的留言里`, 'green');
    window.open(url.toString(), '_blank', 'noopener');
    return true;
  }
  const retryPartBtn = e.target.closest('[data-retry-pay-part]');
  if (retryPartBtn) {
    const part = retryPartBtn.dataset.retryPayPart;
    if (PAY_PARTS[part] && payPart(part).state !== 'loading') {
      fx('tap');
      refreshAiSubData([part]);
    }
    return true;
  }
  const saveQrBtn = e.target.closest('[data-save-pay-qr]');
  if (saveQrBtn) {
    savePayQr(saveQrBtn);
    return true;
  }
  const openAppBtn = e.target.closest('[data-open-pay-app]');
  if (openAppBtn) {
    openPayApp(openAppBtn.dataset.openPayApp);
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
    copyPayText(copyAmtBtn, amt, '金额', `已复制精确金额 ${amt}，扫码后请直接输入该金额`);
    return true;
  }
  const copyOrdBtn = e.target.closest('[data-copy-order]');
  if (copyOrdBtn) {
    const code = copyOrdBtn.dataset.copyOrder;
    const toAfdian = myActiveOrder()?.channel === 'afdian';
    copyPayText(copyOrdBtn, code, '订单号', `已复制订单号 ${code}，请粘贴到${toAfdian ? '爱发电的留言' : '付款备注'}`);
    return true;
  }
  const claimOrdBtn = e.target.closest('[data-claim-order]');
  if (claimOrdBtn) {
    const oid = claimOrdBtn.dataset.claimOrder;
    const note = ($('#aiPayerNoteInput')?.value || '').trim();
    claimOrdBtn.disabled = true;
    const epoch = ui.ai.payEpoch;
    Cloud.claimPayOrder(oid, note)
      .then(() => {
        if (payStale(epoch)) return null;
        ui.ai.activeOrder = null;
        ui.ai.payerNote = null;
        clearAiCountdown();
        fx('send');
        notifyToast('已提交核单！站长确认到账后自动激活订阅', 'green');
        return Cloud.fetchMyPayOrders();
      })
      .then((list) => {
        if (payStale(epoch) || !list) return;
        ui.ai.orders = list;
        renderAiSubBody();
      })
      .catch((err) => {
        if (payStale(epoch)) return;
        claimOrdBtn.disabled = false;
        fx('warn');
        notifyToast(err.message || '提交失败', 'orange');
      });
    return true;
  }
  const cancelOrdBtn = e.target.closest('[data-cancel-order]');
  if (cancelOrdBtn) {
    const oid = cancelOrdBtn.dataset.cancelOrder;
    const epoch = ui.ai.payEpoch;
    Cloud.cancelPayOrder(oid)
      .then(() => {
        if (payStale(epoch)) return null;
        if (ui.ai.activeOrder && String(ui.ai.activeOrder.id) === String(oid)) {
          ui.ai.activeOrder = null;
          ui.ai.payerNote = null;
          clearAiCountdown();
        }
        fx('switch');
        notifyToast('订单已取消', 'blue');
        return Cloud.fetchMyPayOrders();
      })
      .then((list) => {
        if (payStale(epoch) || !list) return;
        ui.ai.orders = list;
        renderAiSubBody();
      })
      .catch((err) => {
        if (payStale(epoch)) return;
        fx('warn');
        notifyToast(err.message || '取消失败', 'orange');
      });
    return true;
  }
  return false;
}
