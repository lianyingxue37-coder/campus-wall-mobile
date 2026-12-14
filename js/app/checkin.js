/**
 * 纸飞机校园墙 · 主应用 · 每日签到和积分兑换（supabase/v2_13_checkin_migration.sql）
 * 「我的」页账号卡下面一张签到小卡；订阅页「用 80 积分兑换 1 天」。数据库还没跑迁移时两处都不出现。
 * 签到成功的动效沿用 motion-pack.js 里改编自 DawnUI 的星标闪耀（Star Spark）和角标（Badge），减弱动态效果时跳过。
 *   DawnUI · PolyForm Noncommercial 1.0.0 · https://polyformproject.org/licenses/noncommercial/1.0.0
 *   Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

const CHECKIN_TITLE_NAMES = { sunshine_7d: '晨光', paperplane_star: '纸飞机之星' };
const CHECKIN_STAR = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 2.2l2.86 6 6.6.78-4.88 4.5 1.3 6.52L12 16.75 6.12 20l1.3-6.52-4.88-4.5 6.6-.78z"/></svg>';
const checkinState = { uid: '', data: null, at: 0, loading: false, busy: false, note: null, missing: false, error: false };
// request：这次积分兑换的编号。没确认结果前再点用同一个，服务端不会扣两次
const pointsState = { busy: false, note: null, request: '' };

// 换了账号就全部清空
function checkinFresh() {
  const uid = (!IN_SHOWCASE && getActiveUser()?.id) || '';
  if (checkinState.uid !== uid) {
    Object.assign(checkinState, { uid, data: null, at: 0, loading: false, busy: false, note: null, missing: false, error: false });
    Object.assign(pointsState, { busy: false, note: null, request: '' });
  }
  return checkinState;
}

// 订阅页的「积分」那块也用它（ai-subscription.js 的 PAY_PARTS.points）。数据库还没加签到时返回 null
async function loadCheckinStatus() {
  const s = checkinFresh();
  const uid = s.uid;
  if (!uid || !Cloud?.getConfig().enabled) return null;
  try {
    const data = await Cloud.rpc('campus_checkin_status', {}, true, uid);
    if (checkinFresh().uid !== uid) return null;
    if (!data || typeof data.points !== 'number') {
      s.missing = true;
      return null;
    }
    Object.assign(s, { data, at: Date.now(), missing: false, error: false });
    return data;
  } catch (err) {
    if (checkinFresh().uid !== uid) return null;
    if (err.status === 404) {
      s.missing = true;
      return null;
    }
    s.error = true;
    throw err;
  }
}

function checkinSubline(d) {
  if (d.streak) return `已连签 ${d.streak} 天 · ${d.points} 积分`;
  return `${d.points} 积分 · 连签 7 天解锁「晨光」称号`;
}

function paintCheckinCard() {
  const host = $('#checkinCard');
  if (!host) return;
  const s = checkinFresh();
  const d = s.data;
  if (!d) {
    host.innerHTML = s.missing || !s.uid ? ''
      : s.error ? `<section class="checkin-card"><span class="checkin-icon" aria-hidden="true">${CHECKIN_STAR}</span>
          <div class="checkin-text"><b>每日签到</b><p>签到状态没加载出来。</p></div>
          <button type="button" class="checkin-btn is-quiet lg-tactile" data-checkin="reload">重新加载</button></section>`
      : `<section class="checkin-card" aria-busy="true"><span class="checkin-icon" aria-hidden="true">${CHECKIN_STAR}</span>
          <div class="checkin-text"><b>每日签到</b><p>正在读取签到记录…</p></div></section>`;
    return;
  }
  const done = d.checked_today;
  host.innerHTML = `
    <section class="checkin-card ${done ? 'is-done' : ''}" aria-labelledby="checkinTitle">
      <span class="checkin-icon" aria-hidden="true">${CHECKIN_STAR}</span>
      <div class="checkin-text">
        <b id="checkinTitle">${done ? '今天已签到' : '每日签到'}</b>
        <p><span class="checkin-streak">${esc(checkinSubline(d))}</span></p>
      </div>
      ${done
        ? `<span class="checkin-next">明天 +${d.next_reward}</span>`
        : `<button type="button" class="checkin-btn lg-tactile" data-checkin="go" ${s.busy ? 'disabled' : ''}>${
          s.busy ? '正在签到…' : `签到 +${d.next_reward}`}</button>`}
      ${s.note ? `<p class="checkin-note ${s.note.ok ? '' : 'is-error'}" role="status">${
        s.note.ok ? '' : '<span class="redeem-mark" aria-hidden="true">!</span>'}${esc(s.note.text)}</p>` : ''}
    </section>`;
}

// renderProfile 每次画完调。一分钟内画过就不再问服务端
async function mountCheckinCard(force = false) {
  const s = checkinFresh();
  if (!s.uid || !$('#checkinCard')) return;
  paintCheckinCard();
  if (s.loading || s.busy || s.missing || (!force && s.data && Date.now() - s.at < 60000)) return;
  s.loading = true;
  try {
    await loadCheckinStatus();
  } catch {}
  if (s !== checkinFresh()) return;
  s.loading = false;
  paintCheckinCard();
}

async function doCheckin() {
  const s = checkinFresh();
  const uid = s.uid;
  if (!uid || s.busy || !s.data || s.data.checked_today) return;
  s.busy = true;
  s.note = null;
  paintCheckinCard();
  let res = null;
  try {
    // 同一天签几次都只算一次，断网重试是安全的
    res = await Cloud.rpc('campus_checkin', {}, true, uid);
    if (checkinFresh().uid !== uid) return;
    s.data = { ...s.data, ...res };
    s.at = Date.now();
    const names = (res.unlocked || []).map((id) => `「${CHECKIN_TITLE_NAMES[id] || id}」`).join('');
    s.note = res.already ? { ok: true, text: '今天已经签过了' } : {
      ok: true,
      text: `签到成功 +${res.reward}，已连签 ${res.streak} 天${names ? `。解锁了${names}称号，可以在「头像与资料」里装配` : ''}`,
    };
  } catch (err) {
    if (checkinFresh().uid !== uid) return;
    s.note = { ok: false, text: err.status === 404 ? '签到还没开放，请过几天再试' : '没签上，网络恢复后再点一次，不会重复加分' };
    res = null;
  } finally {
    if (checkinFresh().uid === uid) s.busy = false;
  }
  if (checkinFresh().uid !== uid) return;
  paintCheckinCard();
  if (!res || res.already) return;
  fx('like');
  // 星标闪耀 + 连签数字弹一下（两个都会先看减弱动态效果的设置）
  bookmarkSpark($('#checkinCard .checkin-icon'));
  const streak = $('#checkinCard .checkin-streak');
  if (streak) badgeGrow(streak, 1);
  if (res.unlocked?.length) refreshAfterAiGrant(() => checkinFresh().uid === uid, []);
}

// ─── 订阅页：积分兑换 ─────────────────────────────────────────
function renderPointsBox() {
  const s = checkinFresh();
  const problem = payPartNote('points', { stale: '积分没更新，下面是 {time}查到的', missing: '积分没加载出来' });
  const d = s.data;
  if (!d) return problem;
  const cost = d.ai_day_cost || 80;
  const short = Math.max(0, cost - d.points);
  const p = pointsState;
  const note = p.note
    ? `${p.note.ok ? '' : '<span class="redeem-mark" aria-hidden="true">!</span>'}${esc(p.note.text)}`
    : short ? `还差 ${short} 积分。每天签到 +10，连签第 7 天 +30` : '兑换后马上开通，已订阅的话往后顺延 1 天';
  return `${problem}<section class="trial-wallet points-box" aria-labelledby="pointsTitle">
      <div class="trial-heading"><b id="pointsTitle">积分兑换</b><span>你有 ${d.points} 积分</span></div>
      <button type="button" class="flight-cta lg-tactile" id="pointsRedeemBtn" data-points-redeem aria-describedby="pointsNote"
        ${short || p.busy ? 'disabled' : ''}>${p.busy ? '正在兑换…' : `用 ${cost} 积分兑换 1 天`}</button>
      <p id="pointsNote" class="redeem-note ${p.note ? (p.note.ok ? 'is-ok' : 'is-error') : ''}" role="status">${note}</p>
    </section>`;
}

async function redeemPoints() {
  const s = checkinFresh();
  const uid = s.uid;
  const epoch = ui.ai.payEpoch;
  const p = pointsState;
  if (!uid || p.busy || !s.data) return;
  const sameOwner = () => !payStale(epoch) && checkinFresh().uid === uid;
  if (!p.request) p.request = Cloud.mutationId();
  p.busy = true;
  p.note = null;
  renderAiSubBody();
  let paid = false;
  try {
    const res = await Cloud.rpc('campus_points_redeem_ai', { p_request: p.request }, true, uid);
    if (!sameOwner()) return;
    p.request = '';
    s.data = { ...s.data, points: res.points };
    if (res.ok) {
      paid = true;
      p.note = { ok: true, text: `已开通到${redeemDay(res.expires_at)}，还剩 ${res.points} 积分` };
      fx('like');
    } else {
      p.note = { ok: false, text: `积分不够，还差 ${res.need} 积分` };
    }
  } catch (err) {
    if (!sameOwner()) return;
    p.note = {
      ok: false,
      text: err.status === 404 ? '积分兑换还没开放，请过几天再试' : '没确认兑换结果，再点一次就行，不会重复扣积分',
    };
  } finally {
    if (checkinFresh().uid === uid) p.busy = false;
  }
  if (!sameOwner()) return;
  renderAiSubBody();
  if (paid) await refreshAfterAiGrant(sameOwner);
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-checkin], [data-points-redeem]');
  if (!btn || btn.disabled) return;
  if (btn.dataset.checkin === 'go') doCheckin();
  else if (btn.dataset.checkin === 'reload') mountCheckinCard(true);
  else if (btn.hasAttribute('data-points-redeem')) redeemPoints();
});
