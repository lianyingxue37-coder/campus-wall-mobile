/* 管理端按需查询。权限由每个 RPC 检查，不下载被邀请人的身份、帖子或评论。 */
function createInviteAdmin(Cloud, esc) {
  const root = document.getElementById('inviteAdmin');
  const input = document.getElementById('inviteQuery');
  const status = document.getElementById('inviteAdminStatus');
  const list = document.getElementById('inviteAdminList');
  const session = () => Cloud.getSession()?.user?.id;
  let page;
  const current = p => p === page && session() === p?.admin;
  const date = value => {
    if (!value) return '';
    return new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
  };

  function reset() {
    page = null;
    root.hidden = true;
    input.value = '';
    list.replaceChildren();
    status.textContent = '';
  }

  function renderPeople(p) {
    if (!current(p)) return;
    list.innerHTML = `<div class="invite-table">
      ${p.items.map((person,index)=>`
        <div class="invite-user">
          <div class="invite-name"><bdi>${esc(person.nickname || '校园同学')}</bdi><code>${esc(person.id)}</code></div>
          <dl>
            ${[['邀请数',person.total],['已发卡',person.issued],['满额未发',person.full_count],['禁言未发',person.muted],['待发言',person.waiting]].map(
              ([label,count])=>`<div><dt>${label}</dt><dd>${Number(count)||0}</dd></div>`
            ).join('')}
          </dl>
          <button type="button" data-invite-cards="${index}" aria-expanded="false" aria-controls="inviteCardList${index}">查看卡包</button>
          <div id="inviteCardList${index}" class="invite-card-rows" hidden></div>
        </div>`).join('')}
      </div>
      <div class="invite-pager">
        <button type="button" data-invite-page="previous" ${p.cursors.length<2?'disabled':''}>上一页</button>
        <span>第 ${p.cursors.length} 页</span>
        <button type="button" data-invite-page="next" ${!p.hasMore?'disabled':''}>下一页</button>
      </div>`;
  }

  async function search(query='', cursors=[null]) {
    const admin = session();
    if (!admin) return reset();
    if (page?.busy) return;
    const p = page = {admin,query,cursors};
    list.replaceChildren();
    root.hidden = false;
    status.textContent = '正在查询邀请记录…';
    try {
      const data = await Cloud.rpc('campus_admin_invites',{
        p_query:query,p_after:cursors[cursors.length-1],p_limit:15,
      },true,admin);
      if (!current(p)) return;
      if (!Array.isArray(data?.items)) {
        root.hidden = true;
        return;
      }
      p.items = data.items;
      p.hasMore = Boolean(data.has_more && p.items.length);
      status.textContent = p.items.length?'':'没有找到符合条件的同学。';
      renderPeople(p);
    } catch (err) {
      if (!current(p)) return;
      if(err.status===404) root.hidden = true;
      else status.textContent = '邀请统计暂时不可用，请再次查询。';
    }
  }

  function renderCards(slot) {
    const labels = {active:'使用中',ready:'待使用',revoked:'已作废',expired:'已到期',empty:'已用完'};
    slot.el.innerHTML = !slot.cards.length ? '这位同学还没有邀请体验卡。' :
      `<p>以下时间均为北京时间</p>${slot.cards.map((c,i)=>`<div class="invite-card-row">
        <div><strong>${labels[c.state] || '未知'} · 3 天体验卡</strong>
        <small>${date(c.issued_at)} 发卡 ${c.expires_at?` · ${date(c.expires_at)} 到期`:''}</small></div>
        <span>剩余 ${Number(c.remaining_tokens).toLocaleString('zh-CN')} tok</span>
        ${['ready','active'].includes(c.state)?`<button type="button" data-invite-revoke="${i}">作废</button>`:''}
      </div>`).join('')}`;
  }

  async function loadCards(p,slot) {
    slot.el.textContent = '正在加载卡包…';
    try {
      const data = await Cloud.rpc('campus_admin_invite_cards',{p_uid:slot.person.id},true,p.admin);
      if (!current(p) || p.slot!==slot) return;
      if (!Array.isArray(data?.cards)) throw new Error('missing');
      slot.cards = data.cards;
      renderCards(slot);
    } catch {
      if(current(p) && p.slot===slot) slot.el.textContent = '卡包未能加载，请收起后再试。';
    }
  }

  function toggleCards(p,button) {
    const person = p.items[Number(button.dataset.inviteCards)];
    const old = p.slot;
    if (old) {
      old.el.hidden = true;
      old.el.replaceChildren();
      old.button.textContent = '查看卡包';
      old.button.setAttribute('aria-expanded','false');
      p.slot = null;
    }
    if (!person || old?.button === button) return;
    const el = document.getElementById(button.getAttribute('aria-controls'));
    const slot = p.slot = {el,button,person};
    button.textContent = '收起卡包';
    button.setAttribute('aria-expanded','true');
    el.hidden = false;
    loadCards(p,slot);
  }

  async function revoke(p,button) {
    const slot = p.slot;
    const card = slot?.cards?.[Number(button.dataset.inviteRevoke)];
    if (!card || !slot.el.contains(button) || !['ready','active'].includes(card.state)) return;
    p.busy = true;
    let attempted = false;
    try {
      const yes = await window.confirmCampusAction({
        title:'确认作废这张体验卡？',
        detail:`${slot.person.nickname || '校园同学'}（ID 尾号 ${slot.person.id.slice(-6)}）于 ${date(card.issued_at)} 获得，剩余 ${Number(card.remaining_tokens).toLocaleString('zh-CN')} tok。作废后这张卡剩下的额度立即失效。${
          card.state==='active'?'正在生成的回复仍会结算。':''
        }`,
        accept:'确认作废',
      });
      if(!yes || !current(p) || slot!==p.slot || !button.isConnected) return;
      attempted = true;
      button.disabled = true;
      status.textContent = '正在作废…';
      const result = await Cloud.rpc('campus_admin_trial_revoke',{p_card:card.id},true,p.admin);
      if(current(p)) status.textContent = result?.ok?'体验卡已作废。':'未能作废，请核对最新卡包。';
    } catch {
      if(current(p)) status.textContent = '未能确认作废结果，请核对最新卡包。';
    } finally {
      if (current(p) && attempted) await loadCards(p,slot);
      p.busy = false;
    }
  }

  document.getElementById('inviteSearch').addEventListener('submit',e=>{
    e.preventDefault();
    search(input.value.trim());
  });
  list.addEventListener('click',e=>{
    const b = e.target.closest('button');
    const p = page;
    if (!b||b.disabled||!p||!current(p)||p.busy) return;
    if (b.hasAttribute('data-invite-cards')) toggleCards(p,b);
    if (b.hasAttribute('data-invite-revoke')) revoke(p,b);
    if (b.dataset.invitePage==='next'&&p.hasMore) search(p.query,[...p.cursors,p.items[p.items.length-1].id]);
    if (b.dataset.invitePage==='previous'&&p.cursors.length>1) search(p.query,p.cursors.slice(0,-1));
  });
  window.addEventListener('storage',()=>{
    if (page && !current(page)) reset();
  });
  return {open:()=>search(input.value.trim()),reset};
}
