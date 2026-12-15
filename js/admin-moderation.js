// 后台禁言、封号和匿名溯源（supabase/v2_13_moderation_migration.sql）。
// 「查看真实作者」只在点按钮时调一次 campus_admin_reveal_author，服务端每次都记一行，列表里不批量拉。
// 数据库还没跑这份迁移时（函数 404），这些按钮和处理记录整块不出现。
'use strict';

function createModerationAdmin(Cloud, esc, toast) {
  let ready = null;
  const revealed = new Map();
  const log = { items: [], more: false, busy: false };
  const OPS = [
    { hours: 24, label: '禁言 24 小时' },
    { hours: 168, label: '禁言 7 天' },
    { hours: 0, label: '解除禁言' },
    { hours: 87600, label: '封号', danger: true },
  ];
  const $ = (sel) => document.querySelector(sel);
  const clock = (iso) => new Date(iso).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  const banned = (iso) => iso && Date.parse(iso) > Date.now() + 5 * 365 * 864e5;
  const muteLabel = (iso) => (banned(iso) ? '已封号' : `禁言到 ${clock(iso)}`);
  const missing = (err) => err?.status === 404;

  // 用 1 条处理记录探一下数据库有没有这份迁移
  async function probe() {
    try {
      const res = await Cloud.rpc('campus_admin_moderation_log', { p_limit: 30 });
      ready = true;
      log.items = res?.items || [];
      log.more = Boolean(res?.has_more);
    } catch (err) {
      ready = missing(err) ? false : ready;
    }
    renderLog();
    return ready;
  }

  function whoText(info) {
    if (!info.ok) return '找不到这条内容（可能已删除）';
    const parts = [`真实作者：${info.nickname}`];
    if (info.college) parts.push(info.college);
    if (info.muted_until) parts.push(muteLabel(info.muted_until));
    return parts.join(' · ');
  }

  // target：{ post, comment } 按帖子 / 评论找作者；{ uid } 直接按账号
  function tools({ post = '', comment = '', uid = '', anonymous = false, summary = '处理作者' }) {
    if (ready !== true) return '';
    const key = uid || `${post}:${comment}`;
    const info = revealed.get(key);
    return `
      <details class="mod-tools" data-mod-post="${esc(post)}" data-mod-comment="${esc(comment)}" data-mod-uid="${esc(uid)}">
        <summary>${esc(summary)}</summary>
        ${anonymous ? `
          <div class="mod-reveal">
            <button type="button" data-mod-op="reveal">${info ? '再查一次' : '查看真实作者'}</button>
            <span class="mod-who">${info ? esc(whoText(info)) : '每次查看都会记进「处理记录」'}</span>
          </div>` : ''}
        <label class="mod-reason">禁言原因（对方会看到）
          <input class="field-input" maxlength="80" placeholder="违反校园内容规范" data-mod-reason />
        </label>
        <div class="mod-actions">
          ${OPS.map((op) => `<button type="button" class="${op.danger ? 'is-danger' : ''}" data-mod-op="${op.hours}">${op.label}</button>`).join('')}
        </div>
        <p class="mod-status" role="status"></p>
      </details>`;
  }

  async function reveal(box, btn) {
    const key = `${box.dataset.modPost}:${box.dataset.modComment}`;
    btn.disabled = true;
    const who = box.querySelector('.mod-who');
    try {
      const info = await Cloud.rpc('campus_admin_reveal_author', {
        p_post: box.dataset.modPost, p_comment: box.dataset.modComment || null,
      });
      revealed.set(key, info);
      who.textContent = whoText(info);
      btn.textContent = '再查一次';
      loadLog(true);
    } catch (err) {
      who.textContent = `没查到：${err.message}`;
    } finally {
      btn.disabled = false;
    }
  }

  async function mute(box, btn) {
    const hours = Number(btn.dataset.modOp);
    const reason = box.querySelector('[data-mod-reason]').value.trim();
    const status = box.querySelector('.mod-status');
    if (hours === 87600 && !await window.confirmCampusAction({
      title: '封号',
      detail: '这个账号将不能发帖、评论和私信。之后可以在这里点「解除禁言」恢复。',
      accept: '封号',
    })) return;
    box.querySelectorAll('[data-mod-op]').forEach((b) => { b.disabled = true; });
    status.textContent = '正在处理…';
    try {
      const uid = box.dataset.modUid;
      const res = uid
        ? await Cloud.rpc('campus_admin_set_mute', { p_uid: uid, p_hours: hours, p_reason: reason })
        : await Cloud.rpc('campus_admin_mute_author', {
          p_post: box.dataset.modPost, p_comment: box.dataset.modComment || null, p_hours: hours, p_reason: reason,
        });
      if (!res?.ok) {
        status.textContent = '找不到这条内容的作者（可能已删除）';
        return;
      }
      const done = hours === 0 ? '已解除禁言' : hours === 87600 ? '已封号' : `已${muteLabel(res.muted_until)}`;
      status.textContent = `${done}。`;
      toast(done, hours === 0 ? 'green' : 'orange');
      if (uid) {
        document.querySelectorAll(`[data-mute-badge="${CSS.escape(uid)}"]`).forEach((el) => {
          el.textContent = res.muted_until ? muteLabel(res.muted_until) : '';
          el.hidden = !res.muted_until;
        });
      }
      loadLog(true);
    } catch (err) {
      status.textContent = `没处理成功：${err.message}`;
    } finally {
      box.querySelectorAll('[data-mod-op]').forEach((b) => { b.disabled = false; });
    }
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.mod-tools [data-mod-op]');
    if (btn) {
      const box = btn.closest('.mod-tools');
      if (btn.dataset.modOp === 'reveal') reveal(box, btn);
      else mute(box, btn);
      return;
    }
    if (e.target.closest('#modLogMore')) loadLog(false);
  });

  function logLine(i) {
    const target = i.target_name || (i.target_uid ? '已注销的账号' : '');
    const kind = i.comment_id ? '匿名评论' : '匿名帖子';
    if (i.action === 'reveal') return target ? `查看了${kind}的真实作者：${target}` : `查看了一条${kind}，内容已删除`;
    if (i.action === 'unmute') return `解除了 ${target} 的禁言`;
    const len = i.hours === 87600 ? '封号' : i.hours === 168 ? '禁言 7 天' : '禁言 24 小时';
    return `${len}：${target}${i.reason ? `，原因：${i.reason}` : ''}`;
  }

  function renderLog() {
    const box = $('#modLog');
    if (!box) return;
    box.hidden = ready !== true;
    if (ready !== true) return;
    $('#modLogList').innerHTML = log.items.length
      ? log.items.map((i) => `
        <div class="mod-log-row">
          <span>${esc(logLine(i))}</span>
          <small>${esc(i.admin_name || '管理员')} · ${esc(clock(i.created_at))}</small>
        </div>`).join('')
      : '<p class="mod-log-empty">还没有处理记录。查看匿名作者、禁言、解除禁言都会记在这里。</p>';
    const more = $('#modLogMore');
    more.hidden = !log.more;
    more.disabled = log.busy;
  }

  // fresh：从最新一条重新读；否则接着往下翻
  async function loadLog(fresh) {
    if (ready !== true || log.busy) return;
    log.busy = true;
    renderLog();
    try {
      const before = fresh ? null : log.items.at(-1)?.id ?? null;
      const res = await Cloud.rpc('campus_admin_moderation_log', { p_before: before, p_limit: 30 });
      log.items = fresh ? res.items : [...log.items, ...res.items];
      log.more = Boolean(res.has_more);
    } catch (err) {
      toast(`处理记录没读到：${err.message}`, 'red');
    } finally {
      log.busy = false;
      renderLog();
    }
  }

  function reset() {
    ready = null;
    revealed.clear();
    log.items = [];
    log.more = false;
    renderLog();
  }

  return { probe, tools, muteLabel, loadLog, reset, get ready() { return ready; } };
}
