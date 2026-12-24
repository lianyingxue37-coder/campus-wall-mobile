/* 邀请卡只加文字用量。余额、有效期和是否可用以服务端为准，不修改订阅或称号。 */
function trialDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '';
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
}

function trialBalance(value) {
  return `${Math.max(0,Number(value)||0).toLocaleString('zh-CN')} tok`;
}

async function loadTrialWallet() {
  const uid = getActiveUser()?.id;
  if (!uid || IN_SHOWCASE) return null;
  try {
    const w = await Cloud.rpc('campus_trial_wallet',{},true,uid);
    // 新前端可先于迁移到达；旧服务没有此接口时，保留原订阅流程。
    return w && Array.isArray(w.cards) ? w : null;
  } catch(err) {
    if (err.status === 404) return null;
    throw err;
  }
}

function renderTrialWallet() {
  const state = payPart('wallet').state;
  const problem = payPartNote('wallet',{stale:'卡包未刷新，显示的是 {time}的记录',missing:'暂时没能加载卡包'});
  const w = ui.ai.trialWallet;
  if (!w) return problem;
  const active = w.cards.find(c=>c.state==='active');
  const ready = w.cards.filter(c=>c.state==='ready');
  const card = active || ready[0];
  const history = { expired:'已到期', revoked:'已作废', empty:'已用完' };
  const used = w.cards.filter(c=>Object.hasOwn(history,c.state));
  const paid = w.is_sub || ui.ai.status?.is_sub;
  const blocked = paid || !w.enabled || active || state !== 'ok' || ui.ai.trialBusy;
  const label = paid ? '订阅到期后再用' : !w.enabled ? '服务暂停，稍后再用'
    : active ? '当前卡结束后再用' : ui.ai.trialBusy ? '正在启用…' : '使用 3 天体验卡';
  const balance = active
    ? `<strong class="trial-sum">${trialBalance(active.remaining_tokens)}</strong>
       <p>${paid?'优先使用订阅额度，体验卡仍在计时。':'剩余额度 · '}${trialDate(active.expires_at)} 到期（北京时间）</p>`
    : `<strong class="trial-sum">3 天 <span>合计 50 万 tok</span></strong>
       <p>手动启用后开始计时，支持大肥鱼随聊与评论区 @大肥鱼 助答。</p>`;

  return `<section id="trialWallet" aria-label="大肥鱼体验卡包" class="trial-wallet">
      <div class="trial-heading"><b>我的卡包</b><span>${ready.length} 张待使用</span></div>
      ${problem}
      ${card?`<div class="trial-ticket ${active?'is-active':''}">
        <div class="trial-caption"><span>大肥鱼体验卡</span>${active?'<span>使用中</span>':'<span>邀请奖励</span>'}</div>
        ${balance}
        ${ready.length?`<button type="button" class="flight-cta lg-tactile" data-use-trial="${esc(ready[0].id)}" ${blocked?'disabled':''}>${label}</button>`:''}
      </div>`:'<p class="trial-empty">暂无可用卡。在「我的」邀请新同学，TA 首次正常发帖或评论后，你有机会获得 3 天体验卡。</p>'}
      ${ui.ai.trialFeedback?`<p class="flight-note" role="status">${esc(ui.ai.trialFeedback)}</p>`:''}
      ${used.length?`<details class="trial-old">
        <summary>往期体验卡 · ${used.length} 张</summary>
        ${used.map(c=>`<p><span>大肥鱼 3 天体验卡</span><span>${history[c.state]}</span></p>`).join('')}
      </details>`:''}
    </section>`;
}

async function activateTrial(cardId) {
  const uid = getActiveUser()?.id;
  const epoch = ui.ai.payEpoch;
  const sameOwner = () => uid && !payStale(epoch) && getActiveUser()?.id === uid;
  if (!uid || ui.ai.trialBusy || !cardId) return;
  ui.ai.trialBusy = true;
  try {
    const accepted = await window.confirmCampusAction({
      title:'现在使用 3 天体验卡？',
      detail:'从现在起计时 72 小时，合计可用 50 万 tok，可用于大肥鱼随聊和评论区 @蓝色大肥鱼 助答（先用卡内额度，用完或到期后自动回到免费周额度）。',
      accept:'立即使用',
    });
    if (!accepted || !sameOwner() || ui.activeSheet !== 'aiSubSheet') return;
    ui.ai.trialFeedback = '';
    renderAiSubBody();
    let message = '';
    try {
      // 带着确认时的卡号提交。即使线路重试，也绝不会顺带启用下一张。
      const result = await Cloud.rpc('campus_trial_activate',{p_card:cardId},true,uid);
      if (!sameOwner()) return;
      if (result?.ok) {
        fx('like');
        if (typeof socialPoll !== 'undefined' && socialPoll.at) socialPoll.at.fish = 0;
        if (typeof syncFishStatus === 'function') void syncFishStatus(uid);
        message = `体验卡已启用，${trialDate(result.expires_at)} 到期（北京时间）。`;
      } else {
        message = ({
          subscriber: '订阅到期后再用。',
          disabled: '大肥鱼暂时不可用，体验卡还未启用。',
          already_used: '这张卡已使用，请查看最新余额。',
          active: '已有体验卡在使用，结束后可以启用下一张。',
        })[result?.state] || '这张卡已不可用，请查看最新卡包。';
      }
    } catch {
      message = '尚未确认是否启用，请先核对卡包状态。';
    }
    if (!sameOwner()) return;
    ui.ai.trialFeedback = message;
    await refreshAiSubData(['wallet','status']);
    if (sameOwner() && ui.activeSheet === 'aiChatSheet') renderAiStatusStrip();
  } finally {
    if (sameOwner()) {
      ui.ai.trialBusy = false;
      if (ui.activeSheet === 'aiSubSheet') renderAiSubBody();
    }
  }
}

function handleTrialCardClick(e) {
  const button = e.target.closest('[data-use-trial]');
  if (!button) return false;
  if (!button.disabled) activateTrial(button.dataset.useTrial);
  return true;
}
