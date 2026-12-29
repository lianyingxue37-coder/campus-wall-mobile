/* 邀请关系只由新账号注册成功时创建。个人页只读汇总和脱敏标签，不请求新人的内容。 */
const CampusInvites = (() => {
  const link = window.CampusInviteLink;
  const currentId = () => !IN_SHOWCASE && Cloud?.getSession()?.user?.id;
  const key = (uid) => `campus_invite_for_v1:${uid}`;
  const DEVICE_GUARD_KEY = 'campus_device_invite_guard_v1';
  let view;
  let retryTimer;

  function readDeviceInviteGuard() {
    try {
      const g = JSON.parse(localStorage.getItem(DEVICE_GUARD_KEY) || 'null');
      if (g && g.until > Date.now()) return g;
    } catch {}
    return null;
  }

  function markDeviceInviteBound(uid) {
    try {
      localStorage.setItem(DEVICE_GUARD_KEY, JSON.stringify({ uid, until: Date.now() + 86400000 }));
    } catch {}
  }

  function reset() {
    clearTimeout(retryTimer);
    view = null;
    $('#inviteNotice')?.replaceChildren();
    $('#inviteProfile')?.replaceChildren();
    resetShareCard();
  }

  function context() {
    const uid = currentId();
    if (!uid) return null;
    if (view?.uid !== uid) {
      clearTimeout(retryTimer);
      let binding;
      try { binding = JSON.parse(localStorage.getItem(key(uid))); } catch {}
      if (binding && !(binding.until > Date.now())) {
        try { localStorage.removeItem(key(uid)); } catch {}
        binding = null;
      }
      view = { uid, binding, tries: 0, at: 0, expanded: false };
    }
    return view;
  }

  const live = (v) => v && v === view && v.uid === currentId();

  function saveBinding(uid, binding) {
    try { localStorage.setItem(key(uid), JSON.stringify(binding)); } catch {}
    if (view?.uid === uid) view.binding = binding;
  }

  function afterAuth(register, result) {
    reset();
    const invitation = link?.current();
    // 邮箱待确认时没有会话。只为这一次注册返回的 uid 暂存，不能留给下一位登录者。
    const registeredId = result?.user?.id || result?.id;
    if (register && invitation && registeredId) {
      // 同设备 24 小时轻防刷：不拦正常注册，但同一台设备 24 小时内换小号重复吃邀新卡时不计入有效邀请
      const guard = readDeviceInviteGuard();
      const sameDeviceRepeat = Boolean(guard && guard.uid && guard.uid !== registeredId);
      const b = {
        state: invitation.code && !sameDeviceRepeat ? 'pending' : 'invalid',
        code: sameDeviceRepeat ? '' : invitation.code,
        until: Date.now() + 86400000,
      };
      context();
      saveBinding(registeredId,b);
    }
    link?.clear();
    resume();
  }

  async function bind(v) {
    const b = v.binding;
    if (!live(v) || v.bindingBusy || b?.state !== 'pending' || !link?.valid(b.code)) return;
    if (b.until <= Date.now()) {
      saveBinding(v.uid,{state:'invalid',until:Date.now()+86400000});
      paintNotice(v);
      return;
    }
    clearTimeout(retryTimer);
    v.bindingBusy = true;
    paintNotice(v);
    try {
      const ack = await Cloud.rpc('campus_invite_bind',{p_code:b.code},true,v.uid);
      if (!live(v)) return;
      const states = ['bound','expired','already_bound','invalid','throttled'];
      if (!states.includes(ack?.state)) throw new Error('unknown');
      // 成功、确已失效或已绑定过都不再保存邀请码。
      if (ack.ok) markDeviceInviteBound(v.uid);
      saveBinding(v.uid, {
        state: ack.ok || ack.state === 'already_bound' ? 'bound' : 'invalid',
        until: b.until,
      });
    } catch {
      if (!live(v)) return;
      const wait = [3500, 15000, 60000][v.tries++];
      if (wait) retryTimer = setTimeout(() => bind(v),wait);
    } finally {
      v.bindingBusy = false;
      if (live(v)) paintNotice(v);
    }
  }

  function resume() {
    const v = context();
    if (!v) return;
    bind(v);
    if (ui.activeTab === 'profile') mount();
  }

  function paintNotice(v) {
    const el = $('#inviteNotice');
    if (!el || !live(v)) return;
    const b = v.binding;
    let message = '';
    if (b?.until > Date.now()) {
      if (b.state === 'invalid') message = '邀请链接已失效，这次注册不算邀请';
      if (b.state === 'bound') message = '已接受邀请。首次正常发帖或评论后，邀请人就能看到邀请进度。';
      if (b.state === 'pending') message = v.bindingBusy ? '正在确认邀请…' :
        '账号已注册，邀请还没确认。<button type="button" data-invite="bind">重试绑定</button>';
    }
    el.innerHTML = message ? `<div class="flight-note">${message}</div>` : '';
  }

  const lines = {
    copy: '<path d="M10 13a5 5 0 0 0 7 .1l3-3a5 5 0 0 0-7-7L11.4 5M14 11a5 5 0 0 0-7-.1l-3 3a5 5 0 0 0 7 7l1.6-1.7"/>',
    poster:'<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m4 18 4-4 3 3 5-6 5 5"/>',
    wallet:'<path d="M3 7V6a3 3 0 0 1 3-3h11v4M5 7h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a3 3 0 0 1-3-3V6m18 6h-5a2 2 0 0 0 0 4h5"/>',
    chevron:'<path d="m9 5 7 7-7 7"/>',
    refresh:'<path d="M21 3v6h-6M3 21v-6h6M5 8a8 8 0 0 1 13-2l3 3M19 16a8 8 0 0 1-13 2l-3-3"/>',
  };
  function icon(name) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${lines[name]}</svg>`;
  }
  function stats(d) {
    const limit = Number(d.lifetime_limit) || Number(d.monthly_limit) || 3;
    const count = Math.min(limit, Math.max(0, Number(d.earned) || 0));
    return `<div class="flight-stat"><b>累计已得 ${count} / ${limit} 张（每号限 ${limit} 次）</b>
      <span class="flight-meter" aria-hidden="true">${[1,2,3].map(n=>`<i class="${count>=n?'filled':''}"></i>`).join('')}</span>
      <button type="button" class="flight-inline" data-invite="wallet">我的卡包 ${icon('chevron')}</button>
    </div>
    ${count>=limit?`<p class="flight-limit">本账号 ${limit} 张邀请体验卡已全部领满（终身限 ${limit} 次）</p>`:''}`;
  }

  function progress(v) {
    const d = v.data;
    const waiting = Array.isArray(d.waiting) ? d.waiting : [];
    return `<div class="flight-records">
      <button type="button" class="flight-disclose" data-invite="details" aria-expanded="${v.expanded}" aria-controls="inviteLog">
        邀请记录 <span>${Number(d.completed)||0} 人已发言 · ${Number(d.pending)||0} 人待发言</span>${icon('chevron')}
      </button>
      <button type="button" class="flight-refresh" data-invite="refresh" aria-label="刷新邀请进度" ${v.loading?'disabled':''}>${icon('refresh')}</button>
    </div>
    <div class="flight-log" id="inviteLog" ${v.expanded?'':'hidden'}>
      ${d.completed?`<p>${Number(d.completed)} 位同学已发出第一条内容</p>`:''}
      ${waiting.map(p=>`<p><b>${esc(p.label)}</b> 等 TA 发第一条帖子或评论</p>`).join('')}
      ${Number(d.pending)>waiting.length?'只展示最近 12 位待发言的同学。':''}
      ${Number(d.full)>0?`<p>超出终身 3 张上限未发卡 ${Number(d.full)} 张，不会补发。</p>`:''}
      ${Number(d.muted)>0?`<p>禁言期间未发卡 ${Number(d.muted)} 张。</p>`:''}
      ${!d.completed&&!d.pending?'<p>还没有同学通过你的链接注册。</p>':''}
      <p>每个账号终身最多领取 3 张邀请体验卡（共 150 万 tok），领满后不再按月刷新。禁言期间不发卡。你看不到同学发了哪条内容。</p>
    </div>`;
  }

  function paint(v) {
    const host = $('#inviteProfile');
    if (!host || !live(v)) return;
    const d = v.data;
    if (!d?.ready) {
      host.innerHTML = v.unsupported ? '' : `<div class="flight-note" role="status">${
        v.loading?'正在查询邀请进度…':
        `${v.error?'邀请进度暂时没有加载出来。':'正在同步你的账号资料。'}<button type="button" data-invite="refresh">重新加载</button>`
      }</div>`;
      return;
    }
    const enabled = link.valid(d.code);
    host.innerHTML = `<section class="flight-pass" aria-labelledby="inviteTitle">
      <div class="flight-postcard"><img src="icons/invite-flight.webp" alt="" width="1600" height="900" /></div>
      <div class="flight-content">
        <h3 id="inviteTitle">邀请同学，得大肥鱼体验卡</h3>
        <p>新同学通过你的链接注册，首次正常发帖或评论后，你得 1 张卡。每张 3 天合计 50 万 tok。</p>
        ${stats(d)}
        ${enabled ? `<div class="flight-actions" data-copy-host>
          <button type="button" data-invite="copy" class="flight-cta lg-tactile">${icon('copy')}复制邀请链接</button>
          <button type="button" data-invite="poster" class="flight-cta flight-alt lg-tactile">${icon('poster')}生成邀请海报</button>
        </div>`:'<p>邀请链接已停用，已获得的卡可在卡包中查看。</p>'}
        ${v.error?'<p class="flight-limit" role="status">进度未更新，显示的是上次查询结果。</p>':''}
      </div>
      <div class="flight-tear"></div>
      ${progress(v)}
    </section>`;
  }

  async function mount(force=false) {
    const v = context();
    if (!v || !$('#inviteProfile')) return;
    paintNotice(v);
    if (v.loading || (!force && Date.now()-v.at<20000)) return paint(v);
    v.loading = true;
    paint(v);
    try {
      const d = await Cloud.rpc('campus_invite_dashboard',{},true,v.uid);
      if (!live(v)) return;
      v.data = d;
      v.unsupported = !d;
      v.error = false;
    } catch (err) {
      v.unsupported = err.status===404;
      v.error = true;
    } finally {
      v.at = Date.now();
      v.loading = false;
      if (live(v)) paint(v);
    }
  }

  async function copy(v,button,url) {
    const ok = await copyText(url);
    if (!live(v)) return;
    if (ok) {
      fx('like');
      notifyToast('邀请链接已复制，发给同学吧','green');
    } else if(button.isConnected) showCopyFallback(button,url,'邀请链接');
  }

  function click(e) {
    const button = e.target.closest('[data-invite]');
    if (!button) return false;
    const v = context();
    if (!v || button.disabled) return true;
    const action = button.dataset.invite;
    if(action==='bind') bind(v);
    if(action==='refresh') mount(true);
    if(action==='details'){
      v.expanded = !v.expanded;
      button.setAttribute('aria-expanded', String(v.expanded));
      $('#inviteLog').hidden = !v.expanded;
    }
    if(action==='wallet') openAiSubSheet();
    if((action==='copy'||action==='poster') && link?.valid(v.data?.code)) {
      const linkUrl = new URL('/',PUBLIC_APP_URL);
      linkUrl.searchParams.set('invite', v.data.code);
      if(action==='copy') copy(v,button,linkUrl.href);
      else openInvitePoster(linkUrl.href,getActiveUser()?.name || '一位同学');
    }
    return true;
  }

  return { afterAuth, click, mount, reset, resume };
})();
