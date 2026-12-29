/* 大肥鱼兑换码（订阅页）。输入时自动转大写、去掉空格并按 4 位一组加横线；结果写在输入框下面。
 * 码表、次数和试错计数都在服务端（supabase/v2_13_redeem_codes_migration.sql），这里只负责输入和显示。 */
const REDEEM_ERRORS = {
  invalid: '没有这个兑换码，请检查是否输错字符',
  disabled: '这个兑换码已停用',
  exhausted: '这个兑换码已经被领完了',
  used: '你已经用过这个兑换码了',
  throttled: '试错太多次，1 小时后再试',
};

function cleanRedeemCode(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

function formatRedeemCode(value) {
  return (cleanRedeemCode(value).match(/.{1,4}/g) || []).join('-');
}

function redeemState() {
  if (!ui.ai.redeem) ui.ai.redeem = { text: '', note: null, busy: false };
  return ui.ai.redeem;
}

function redeemDay(value) {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '';
  return new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric' }).format(d);
}

function renderRedeemBox() {
  const r = redeemState();
  const ready = cleanRedeemCode(r.text).length === 12;
  const tone = r.note ? (r.note.ok ? 'is-ok' : 'is-error') : '';
  return `<section class="trial-wallet redeem-box" aria-labelledby="redeemTitle">
      <div class="trial-heading"><b id="redeemTitle">兑换码</b><span>活动里拿到的大肥鱼体验码</span></div>
      <form id="redeemForm" class="redeem-form" novalidate>
        <input class="field-input" id="redeemInput" autocomplete="off" autocapitalize="characters" autocorrect="off"
          spellcheck="false" enterkeyhint="done" placeholder="XXXX-XXXX-XXXX" aria-label="兑换码"
          aria-describedby="redeemNote" value="${esc(formatRedeemCode(r.text))}" ${r.busy ? 'disabled' : ''} />
        <button type="submit" class="flight-cta lg-tactile" id="redeemSubmit" ${r.busy || !ready ? 'disabled' : ''}>${r.busy ? '正在兑换…' : '兑换'}</button>
      </form>
      <p id="redeemNote" class="redeem-note ${tone}" role="status">${
        r.note ? `${r.note.ok ? '' : '<span class="redeem-mark" aria-hidden="true">!</span>'}${esc(r.note.text)}` : '12 位字母和数字，大小写、空格和横线都不影响'
      }</p>
    </section>`;
}

async function submitRedeem() {
  const r = redeemState();
  const uid = getActiveUser()?.id;
  const epoch = ui.ai.payEpoch;
  const code = cleanRedeemCode(r.text);
  if (!uid || r.busy || code.length !== 12) return;
  const sameOwner = () => !payStale(epoch) && getActiveUser()?.id === uid;
  r.busy = true;
  r.note = null;
  renderAiSubBody();
  let note;
  let paid = false;
  try {
    // 不自动重发：第一次其实成功了的话，重发只会得到「已用过」
    const res = await Cloud.rpc('campus_redeem_code', { p_code: code }, false, uid);
    if (!sameOwner()) return;
    if (res?.ok) {
      paid = true;
      r.text = '';
      note = { ok: true, text: `已开通到${redeemDay(res.expires_at)}，专属大模型额度、深度思考、角色扮演与评论区 @蓝色大肥鱼 已解锁` };
      fx('like');
    } else {
      note = { ok: false, text: REDEEM_ERRORS[res?.state] || '没兑换成功，请核对兑换码后再试' };
      fx('warn');
    }
  } catch (err) {
    if (!sameOwner()) return;
    note = {
      ok: false,
      text: err.status === 404
        ? '兑换码还没开放，请过几天再试'
        : '没确认兑换结果。先点右上角「刷新」看订阅有没有开通，没开通再兑换一次',
    };
    fx('warn');
  } finally {
    if (sameOwner()) r.busy = false;
  }
  r.note = note;
  if (ui.activeSheet === 'aiSubSheet') renderAiSubBody();
  if (paid) await refreshAfterAiGrant(sameOwner);
}

// 开通后：额度、蓝标称号、「我的」页一起刷新（兑换码、积分兑换、签到解锁称号共用）
async function refreshAfterAiGrant(sameOwner, parts = ['status']) {
  const me = getActiveUser();
  await Promise.all([
    parts.length ? refreshAiSubData(parts) : null,
    me && Cloud.fetchProfile ? Cloud.fetchProfile(me.id).catch(() => null) : null,
    syncSocialData(true).catch(() => null),
  ]);
  if (!sameOwner()) return;
  renderAiStatusStrip();
  renderAiSessionBar();
  renderProfile();
}

document.addEventListener('input', (e) => {
  if (e.target.id !== 'redeemInput') return;
  const r = redeemState();
  const shown = formatRedeemCode(e.target.value);
  r.text = shown;
  if (e.target.value !== shown) e.target.value = shown;
  // 改了码：上一次的结果不再适用
  if (r.note) {
    r.note = null;
    const note = $('#redeemNote');
    if (note) {
      note.className = 'redeem-note';
      note.textContent = '12 位字母和数字，大小写、空格和横线都不影响';
    }
  }
  const submit = $('#redeemSubmit');
  if (submit) submit.disabled = r.busy || cleanRedeemCode(shown).length !== 12;
});

document.addEventListener('submit', (e) => {
  if (e.target.id !== 'redeemForm') return;
  e.preventDefault();
  submitRedeem();
});
