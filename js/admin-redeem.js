/* 后台「订单与AI」里的大肥鱼兑换码：批量生成、一键复制、列表看用量、停用 / 重新启用。
 * 权限由每个 RPC 检查（supabase/v2_13_redeem_codes_migration.sql）；不列出是谁兑换的。 */
function createRedeemAdmin(Cloud, esc) {
  const root = document.getElementById('redeemAdmin');
  const form = document.getElementById('redeemCreateForm');
  const createBtn = document.getElementById('redeemCreateBtn');
  const made = document.getElementById('redeemMade');
  const status = document.getElementById('redeemAdminStatus');
  const list = document.getElementById('redeemList');
  const more = document.getElementById('redeemMore');
  const session = () => Cloud.getSession()?.user?.id;
  let view;
  const current = (v) => v === view && session() === v?.admin;
  const dashed = (code) => (String(code).match(/.{1,4}/g) || []).join('-');
  const day = (value) => new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });

  function reset() {
    view = null;
    root.hidden = true;
    made.hidden = true;
    made.replaceChildren();
    list.replaceChildren();
    status.textContent = '';
    more.hidden = true;
  }

  function row(item) {
    const left = item.max_uses - item.used_count;
    const state = !item.active ? '已停用' : left <= 0 ? '已领完' : '可兑换';
    return `<div class="redeem-row ${item.active ? '' : 'is-off'}" data-code="${esc(item.code)}">
        <div class="redeem-row-main">
          <code>${esc(dashed(item.code))}</code>
          <small>${item.days} 天 · 已用 ${item.used_count} / ${item.max_uses}${item.note ? ' · ' + esc(item.note) : ''}</small>
          <small>${day(item.created_at)} 生成</small>
        </div>
        <span class="redeem-state">${state}</span>
        <button type="button" data-redeem-toggle="${esc(item.code)}" data-on="${item.active ? '0' : '1'}">${item.active ? '停用' : '重新启用'}</button>
      </div>`;
  }

  function paint(v) {
    if (!current(v)) return;
    list.innerHTML = v.items.length ? v.items.map(row).join('') : '<p class="redeem-empty">还没有生成过兑换码。</p>';
    more.hidden = !v.hasMore;
  }

  async function load(v, append = false) {
    const last = append ? v.items[v.items.length - 1] : null;
    v.busy = true;
    more.disabled = true;
    if (!append) status.textContent = '正在加载兑换码…';
    try {
      const data = await Cloud.rpc('campus_admin_redeem_list', {
        p_before: last ? last.created_at : null, p_before_code: last ? last.code : null, p_limit: 30,
      }, true, v.admin);
      if (!current(v)) return;
      if (!Array.isArray(data?.items)) throw new Error('missing');
      v.items = append ? [...v.items, ...data.items] : data.items;
      v.hasMore = Boolean(data.has_more);
      status.textContent = '';
      paint(v);
    } catch (err) {
      if (!current(v)) return;
      // 数据库还没加兑换码：整块不显示
      if (err.status === 404) root.hidden = true;
      else status.textContent = '兑换码列表没加载出来，点「刷新」再试。';
    } finally {
      v.busy = false;
      more.disabled = false;
    }
  }

  function open() {
    const admin = session();
    if (!admin) return reset();
    const v = view = { admin, items: [], hasMore: false };
    root.hidden = false;
    load(v);
  }

  function showMade(codes, days, uses) {
    const text = codes.map(dashed).join('\n');
    made.hidden = false;
    made.innerHTML = `<p>已生成 ${codes.length} 个 ${days} 天兑换码（每个可用 ${uses} 次）。</p>
      <textarea class="field-input" readonly rows="${Math.min(8, codes.length)}" aria-label="刚生成的兑换码">${esc(text)}</textarea>
      <button type="button" id="redeemCopyAll">复制全部</button>`;
    made.querySelector('#redeemCopyAll').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      let ok = false;
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        const ta = made.querySelector('textarea');
        ta.select();
        try { ok = document.execCommand('copy'); } catch { ok = false; }
      }
      btn.textContent = ok ? '已复制，可以发到 QQ 群了' : '复制没成功，请长按上面的文字手动复制';
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = view;
    if (!v || !current(v) || createBtn.disabled) return;
    const count = Number(document.getElementById('redeemCount').value);
    const days = Number(document.getElementById('redeemDays').value);
    const uses = Number(document.getElementById('redeemUses').value);
    const note = document.getElementById('redeemNoteInput').value.trim();
    const problem = !(count >= 1 && count <= 50 && Number.isInteger(count)) ? '数量填 1 到 50 之间的整数'
      : !(uses >= 1 && uses <= 500 && Number.isInteger(uses)) ? '每码可用次数填 1 到 500 之间的整数' : '';
    if (problem) {
      status.textContent = problem;
      return;
    }
    createBtn.disabled = true;
    createBtn.textContent = '正在生成…';
    status.textContent = '';
    try {
      const res = await Cloud.rpc('campus_admin_redeem_create', {
        p_count: count, p_days: days, p_max_uses: uses, p_note: note,
      }, false, v.admin);
      if (!current(v)) return;
      showMade(res.codes, res.days, res.max_uses);
      await load(v);
    } catch {
      if (current(v)) status.textContent = '没确认生成结果。先点「刷新」看列表里有没有新码，没有再生成。';
    } finally {
      createBtn.disabled = false;
      createBtn.textContent = '生成兑换码';
    }
  });

  list.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-redeem-toggle]');
    const v = view;
    if (!b || b.disabled || !v || !current(v) || v.busy) return;
    const on = b.dataset.on === '1';
    b.disabled = true;
    try {
      const res = await Cloud.rpc('campus_admin_redeem_set_active', { p_code: b.dataset.redeemToggle, p_active: on }, true, v.admin);
      if (!current(v)) return;
      const item = v.items.find((i) => i.code === b.dataset.redeemToggle);
      if (res?.ok && item) item.active = on;
      status.textContent = res?.ok ? (on ? '已重新启用，可以继续兑换。' : '已停用，这个码不能再兑换。') : '没找到这个码，请刷新列表。';
      paint(v);
    } catch {
      if (current(v)) {
        status.textContent = '没改成功，请再点一次。';
        b.disabled = false;
      }
    }
  });

  more.addEventListener('click', () => {
    const v = view;
    if (v && current(v) && !v.busy && v.hasMore) load(v, true);
  });

  window.addEventListener('storage', () => {
    if (view && !current(view)) reset();
  });
  return { open, reset };
}
