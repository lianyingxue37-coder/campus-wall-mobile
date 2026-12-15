/**
 * 纸飞机校园墙 · 主应用 · 禁言提示
 * 被禁言的同学打开发帖、评论、私信时，输入区上方直接写明到什么时候、为什么，发送按钮不可用。
 * 只是不让人白写一段再被拒：服务端（supabase/v2_13_moderation_migration.sql 的触发器）照样会拦。
 * 只能查自己（campus_my_mute 没有参数），别人看不到谁被禁言。加载顺序见 core.js 顶部说明。
 */
'use strict';

// 输入区：提示条插在 before 前面；controls 是要停用的发送按钮
const MUTE_SPOTS = [
  { sheet: 'composeSheet', before: '#composeSheetBody', controls: ['#submitPostBtn'] },
  { sheet: 'detailSheet', before: '#commentForm', controls: ['#commentForm .send-circle-btn'] },
  { sheet: 'chatSheet', before: '#quickReplyBar', controls: ['#chatForm .send-circle-btn', '#chatImageBtn', '#quickReplyBar button'] },
];
const MUTE_FRESH_MS = 2 * 60 * 1000;
let muteTimer = 0;

// 当前账号的禁言状态；换了账号就当没查过
function currentMute() {
  const me = getActiveUser();
  const m = ui.mute;
  if (!me || !m || m.uid !== me.id || !m.data?.muted) return null;
  if (Date.parse(m.data.until) <= Date.now()) return null;
  return m.data;
}

function muteClock(iso) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23',
  }).formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${parts.month}月${parts.day}日 ${Number(parts.hour)}点`;
}

function muteText(m) {
  if (m.banned) return '这个账号已被停用，不能发帖、评论和私信。';
  return `你被禁言到${muteClock(m.until)}，原因：${m.reason || '违反校园内容规范'}。到时间会自动恢复，期间不能发帖、评论和私信。`;
}

// 把提示条和按钮状态对上当前的禁言状态。发帖面板重画、私信换会话后都可以再调一次
function applyMuteState() {
  const m = currentMute();
  for (const spot of MUTE_SPOTS) {
    const anchor = $(`#${spot.sheet} ${spot.before}`);
    if (!anchor) continue;
    let bar = anchor.previousElementSibling?.classList.contains('mute-banner') ? anchor.previousElementSibling : null;
    if (m && !bar) {
      bar = document.createElement('p');
      bar.className = 'mute-banner';
      bar.setAttribute('role', 'status');
      anchor.before(bar);
    }
    if (bar && !m) bar.remove();
    if (m) bar.innerHTML = `<span class="mute-mark" aria-hidden="true">!</span>${esc(muteText(m))}`;
    for (const sel of spot.controls) {
      document.querySelectorAll(`#${spot.sheet} ${sel}`).forEach((btn) => {
        if (m) {
          btn.disabled = true;
          btn.dataset.muted = '1';
        } else if (btn.dataset.muted) {
          delete btn.dataset.muted;
          btn.disabled = false;
        }
      });
    }
  }
  clearTimeout(muteTimer);
  // 到点自动恢复（setTimeout 最长约 24 天，更久的封号不用排）
  if (m) {
    const wait = Date.parse(m.until) - Date.now() + 1000;
    if (wait < 2 ** 31 - 1) muteTimer = setTimeout(applyMuteState, wait);
  }
}

// 打开发帖 / 详情 / 私信时调：先按上次查到的显示，再去服务端确认。force 用在发送被服务端拒绝之后
async function refreshMute(force = false) {
  applyMuteState();
  const me = getActiveUser();
  if (!me || IN_SHOWCASE || !Cloud?.getConfig().enabled || !Cloud.getSession()) return;
  const m = ui.mute;
  if (!force && m?.uid === me.id && (m.busy || Date.now() - m.at < MUTE_FRESH_MS)) return;
  ui.mute = { ...(m?.uid === me.id ? m : {}), uid: me.id, busy: true, at: m?.at || 0 };
  let data = ui.mute.data || null;
  try {
    data = await Cloud.rpc('campus_my_mute', {}, true, me.id);
  } catch (err) {
    // 数据库还没加禁言：当没禁言，这次打开不再问
    if (err.status === 404) data = { muted: false };
  }
  if (getActiveUser()?.id !== me.id) return;
  ui.mute = { uid: me.id, at: Date.now(), busy: false, data };
  applyMuteState();
}

// 发送前再挡一次（回车、快捷回复、转发都会走到这里）。挡住时让提示条闪一下，不另弹窗
function blockedByMute(sheet) {
  const m = currentMute();
  if (!m) return false;
  const bar = sheet ? $(`#${sheet} .mute-banner`) : null;
  if (bar) shakeElement(bar);
  else notifyToast(muteText(m), 'orange');
  return true;
}

// 服务端拒绝的原因是禁言：马上重新查一次，把提示条补上
function isMuteError(error) {
  return /^(你被禁言到|这个账号已被停用)/.test(error?.message || '');
}
