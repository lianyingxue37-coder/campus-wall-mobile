/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 账号：登录注册、编辑资料、头像与称号
 * 手机号 / 邮箱登录注册、退出登录、编辑资料（自定义头像、配色、签名）、换花名、称号装配。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// ─── SHEET 5：校园个人账号登录 / 注册 ──────────────────────
// welcome：打开 App 时自动弹出的那一次，标题换成欢迎语，返回键换成「先逛逛」。
function openAuthSheet(mode = 'login', { welcome = false, resume = null } = {}) {
  ui.authMode = mode;
  ui.authWelcome = welcome;
  ui.authResume = resume;
  ui.authForm = null;
  renderAuthSheet();
  const title = $('#authSheet .sheet-title');
  if (title) title.textContent = welcome ? '欢迎来到纸飞机' : '校园账号';
  const back = $('#authSheet [data-close-sheet]');
  if (back) back.textContent = welcome ? '先逛逛' : '‹ 返回';
  openSheet('authSheet');
}

// 打开 App 时还没登录：先弹注册页。每次打开 App 弹一次，点「先逛逛」后这次不再弹，登录后不再出现。
// 从分享链接打开原帖、从游戏返回时不弹，免得挡住要看的内容。
const AUTH_WELCOME_KEY = 'campus_auth_welcome_shown';
function promptSignUpOnLaunch() {
  if (IN_SHOWCASE || !Cloud || !Cloud.getConfig().enabled) return;
  if (getActiveUser() || ui.activeSheet || location.hash) return;
  try {
    if (sessionStorage.getItem(AUTH_WELCOME_KEY) && !window.CampusInviteLink?.current()) return;
    sessionStorage.setItem(AUTH_WELCOME_KEY, '1');
  } catch {}
  openAuthSheet('register', { welcome: true });
}

// 登录后退回的那一页还是游客时画的：大肥鱼对话换成这个账号的会话，订阅页重新加载
function refreshSheetAfterLogin() {
  if (ui.activeSheet === 'aiChatSheet') {
    loadAiHistory();
    renderAiScenarioRow();
    renderAiStatusStrip();
    renderAiSessionBar();
    renderAiChatBody();
    refreshAiStatus().catch(() => {});
  } else if (ui.activeSheet === 'aiSubSheet') {
    refreshAiSubData();
  }
}

// 退出登录或登录失效后，清掉上一个账号的私信、好友和拉黑列表，回到游客状态。
function resetToGuest({ closeSheets = true } = {}) {
  stopAiPrompt();
  postActionsInFlight.clear();
  pendingPostUpload = null;
  ui.compose.ownerId = '';
  ui.compose.photos = [];
  resetChatImages();
  ui.compose.draftText = '';
  ui.compose.draftTags = '';
  $('#composeSheetBody').replaceChildren();
  if (!closeSheets && ui.activeSheet === 'composeSheet') closeAllSheets();
  ui.ai.sessions = [];
  ui.ai.messages = [];
  ui.ai.activeSessionId = '';
  ui.ai.status = null;
  ui.ai.roleplay = null;
  ui.ai.rpEditor = null;
  ui.ai.deepThink = false;
  // 当前付款单、订单列表、倒计时、到账轮询都属于上一个账号
  resetAiPayState();
  CampusInvites.reset();
  $('#aiChatInput').value = '';
  $('#chatInput').value = '';
  ui.chatDrafts = {};
  $('#chatSheetBody').replaceChildren();
  $('#chatSheetTitle').textContent = '私信';
  $('#chatNewMessages').hidden = true;
  $('#chatNewMessages').textContent = '';
  ui.activeChatId = null;
  $('#aiSessionBar').replaceChildren();
  $('#aiChatBody').replaceChildren();
  $('#aiStatusStrip').replaceChildren();
  social.friendships = [];
  social.messages = [];
  social.mentions = [];
  if (!IN_SHOWCASE) {
    appState.chats = [];
    appState.blockedUsers = [];
    appState.posts = D.publicFeedCache(appState.posts);
    // 存在账号里的收藏不留给下一个人；往前翻、搜索补进来的帖子也清掉（discovery.js）
    appState.posts.forEach((p) => {
      if (p.bookmarkKnown) p.bookmarked = false;
    });
    resetDiscovery('');
    if (closeSheets) closeAllSheets();
    syncFromCloud(true);
  }
  save();
  syncHeaderAvatar();
  updateUnreadBadge();
  refreshCurrentTab();
}

// 登录凭证在服务器那边已经失效（改了密码、在别的设备退出、长期没打开），supabase-client.js 清掉本地登录后发这个事件。
// 不关掉正在用的页面，免得丢掉正在写的内容；没有打开页面时直接弹登录。
window.addEventListener('campus-auth-expired', () => {
  setTimeout(() => {
    if (IN_SHOWCASE || getActiveUser()) return;
    resetToGuest({ closeSheets: false });
    notifyToast('登录已失效，请重新登录', 'orange');
    if (!ui.activeSheet) openAuthSheet('login');
  }, 0);
});

const isValidPhoneAccount = (value) => /^1[3-9]\d{9}$/.test(String(value).replace(/\D/g, ''));
const isValidEmailAccount = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value));

// 切换登录 / 注册、手机号 / 邮箱时留住已经填的昵称、学校、年级（不敏感的）；
// 密码不留，换了账号方式时账号也不留（手机号和邮箱格式不同）（审查第 23 项）
function keepAuthFields({ channelChanged = false } = {}) {
  const prev = ui.authForm || {};
  const val = (id, fallback = '') => {
    const el = $(id);
    return el ? el.value : fallback;
  };
  ui.authForm = {
    account: channelChanged ? '' : val('#authAccountInput', prev.account || ''),
    nick: val('#authNickInput', prev.nick || ''),
    college: val('#authCollegeInput', prev.college || ''),
  };
}

function renderAuthSheet() {
  const isReg = ui.authMode === 'register';
  const isPhone = ui.authChannel === 'phone';
  const form = ui.authForm || {};
  const resume = ui.authResume;
  $('#authSheetBody').innerHTML = `
      ${
        isReg && window.CampusInviteLink?.current()
          ? '<p class="auth-welcome-lead flight-auth">收到同学的邀请<br />用新账号注册，首次发帖或评论后，邀请人有机会得体验卡。</p>'
          : ui.authWelcome
          ? `<p class="auth-welcome-lead">注册后就能发帖、评论和私信同学。<br />已有账号就点「登录账号」。</p>`
          : resume
            ? `<p class="auth-welcome-lead">登录后回到刚才的「${esc(resume.label)}」，已经填好的内容不会丢。</p>`
            : ''
      }
      <div class="school-auth-pill-wrap">
        <div class="school-auth-pill">
          <span class="school-emblem-stack">
            <img src="icons/school-zihua.png" alt="子华" width="20" height="20" />
            <img src="icons/school-sancai.png" alt="三彩" width="20" height="20" />
            <img src="icons/school-yichu.png" alt="一初" width="20" height="20" />
            <img src="icons/school-sichu.png" alt="四初" width="20" height="20" />
          </span>
          <span>纸飞机 · 四校联校社区</span>
        </div>
      </div>
      <div class="hub-segment-wrap" style="padding: 0 0 12px;">
        <div class="lg-tabs hub-segment" id="authModeTabs">
          <button type="button" class="lg-tab ${!isReg ? 'active' : ''}" data-auth-mode="login">登录账号</button>
          <button type="button" class="lg-tab ${isReg ? 'active' : ''}" data-auth-mode="register">注册新账号</button>
        </div>
      </div>

      <div class="field-card">
        <div class="auth-channel-row">
          <span class="field-label" style="margin-bottom:0">账号方式</span>
          <div class="auth-channel-pills">
            <button type="button" class="filter-chip lg-tactile ${isPhone ? 'active' : ''}" data-auth-channel="phone">📱 手机号</button>
            <button type="button" class="filter-chip lg-tactile ${!isPhone ? 'active' : ''}" data-auth-channel="email">✉️ 邮箱</button>
          </div>
        </div>

        ${
        isPhone
          ? `
          <label class="field-label">手机号码</label>
          <div class="phone-input-row">
            <span class="phone-prefix tabular-nums">+86</span>
            <input class="field-input tabular-nums" id="authAccountInput" type="tel" inputmode="numeric" maxlength="11" placeholder="输入 11 位中国大陆手机号" autocomplete="tel" value="${esc(form.account || '')}" />
          </div>`
          : `
          <label class="field-label">邮箱地址</label>
          <input class="field-input" id="authAccountInput" type="email" placeholder="输入邮箱地址（如 you@school.edu.cn）" autocomplete="email" style="margin-bottom:10px" value="${esc(form.account || '')}" />`
      }

        <label class="field-label">登录密码</label>
        <input class="field-input" id="authPassInput" type="password" placeholder="至少 6 位密码" autocomplete="${isReg ? 'new-password' : 'current-password'}" style="margin-bottom:${isReg ? '10px' : '4px'}" />

        ${
        isReg
          ? `
          <label class="field-label">昵称</label>
          <input class="field-input" id="authNickInput" placeholder="如：小陈 / 晚风" style="margin-bottom:10px" value="${esc(form.nick || '')}" />
          <label class="field-label">所属学校（发帖自动亮出对应校徽）</label>
          <div class="school-picker-grid">
            <button type="button" class="school-pick-btn lg-tactile ${ui.authSchool === '子华中学' ? 'active' : ''}" data-auth-school="子华中学">
              <img src="icons/school-zihua.png" alt="" width="16" height="16" />子华中学
            </button>
            <button type="button" class="school-pick-btn lg-tactile ${ui.authSchool === '三彩实验' ? 'active' : ''}" data-auth-school="三彩实验">
              <img src="icons/school-sancai.png" alt="" width="16" height="16" />三彩实验
            </button>
            <button type="button" class="school-pick-btn lg-tactile ${ui.authSchool === '第一初中' ? 'active' : ''}" data-auth-school="第一初中">
              <img src="icons/school-yichu.png" alt="" width="16" height="16" />第一初中
            </button>
            <button type="button" class="school-pick-btn lg-tactile ${ui.authSchool === '第四初中' ? 'active' : ''}" data-auth-school="第四初中">
              <img src="icons/school-sichu.png" alt="" width="16" height="16" />第四初中
            </button>
            <button type="button" class="school-pick-btn school-pick-other lg-tactile ${ui.authSchool === '其他学校' ? 'active' : ''}" data-auth-school="其他学校">
              其他学校 / 周边同学
            </button>
          </div>
          <label class="field-label">年级与班级（可选）</label>
          <input class="field-input" id="authCollegeInput" placeholder="如：八年级 · 3班 / 九年级 / 校友" value="${esc(form.college || '')}" />
        `
          : ''
      }
      </div>

      <button type="button" class="cta-chip blue lg-tactile" id="authSubmitBtn" style="width:100%;justify-content:center;min-height:46px;font-size:15px">
        ${isReg ? (isPhone ? '手机号注册并登录' : '邮箱注册并登录') : '立即登录'}
      </button>
      <p style="text-align:center;font-size:12px;color:var(--hig-text-4);margin-top:10px;">
        支持手机号或邮箱双通道注册登录，跨设备自动同步你的发帖与资料
      </p>
      ${
        ui.authWelcome
          ? `<button type="button" class="auth-skip-btn" id="authSkipBtn">先逛逛，以后再注册</button>`
          : ''
      }
    `;
  LG.bindTabs($('#authSheetBody'));
  addFieldCheck($('#authAccountInput'), isPhone ? isValidPhoneAccount : isValidEmailAccount);
  addPasswordReveal($('#authPassInput'));
  requestAnimationFrame(() => LG.syncTabGroup($('#authModeTabs')));
}

// ─── SHEET 6：编辑个人资料（自定义头像、配色、签名与权益称号装配） ─
function renderEditProfileSheet(me, gradeVal) {
  const previewUrl = (ui.editAvatarFile && ui.editAvatarFile.dataUrl) || ui.editAvatarUrl || '';
  const unlockedIds = Array.isArray(me.entitlements) ? me.entitlements : [];
  const entitlementHtml = unlockedIds.length
    ? `<div class="entitlement-list">
          ${unlockedIds
          .map((tid) => {
            const info = ENTITLEMENT_CATALOG[tid];
            if (!info) return '';
            const equipped = ui.editEquippedTitle === tid;
            return `
                <div class="entitlement-card ${equipped ? 'equipped' : ''}">
                  <div class="entitlement-left">
                    <span class="title-badge-icon lg" style="margin:0">${renderBadgeSvg(info.id)}</span>
                    <div style="min-width:0">
                      <div class="entitlement-name">${esc(info.fullTitle)} <span class="verified-chip" style="font-size:10px;padding:1px 6px">已解锁</span></div>
                      <div class="entitlement-desc">${esc(info.desc)}</div>
                    </div>
                  </div>
                  <button type="button" class="friend-mini-btn ${equipped ? 'muted' : 'primary'} lg-tactile" data-equip-title="${esc(tid)}">
                    ${equipped ? '卸下' : '装配'}
                  </button>
                </div>`;
          })
          .join('')}
        </div>`
    : `<div style="font-size:12.5px;color:var(--hig-text-3);line-height:1.55;padding:6px 2px">
           暂无已解锁权益称号。拥有官方认证等权益后，可在此自由装配到昵称右侧（如 X 认证蓝标）。
         </div>`;

  $('#editProfileSheetBody').innerHTML = `
      <div class="field-card">
        <label class="field-label">自定义头像（支持相册选图并自动居中裁剪）</label>
        <div class="avatar-editor-row">
          <label class="avatar-editor-preview" style="background:${esc(ui.editAvatarBg || me.avatarBg)}" for="editAvatarInput">
            ${renderAvatarInner(previewUrl, me.avatarText)}
            <span class="avatar-editor-cam">更换</span>
          </label>
          <input type="file" id="editAvatarInput" accept="image/*" style="display:none" />
          <div class="avatar-editor-actions">
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <label for="editAvatarInput" class="friend-mini-btn primary lg-tactile" style="cursor:pointer">📷 上传头像</label>
              ${previewUrl ? `<button type="button" class="friend-mini-btn muted lg-tactile" id="clearCustomAvatarBtn">恢复文字头像</button>` : ''}
            </div>
            <span style="font-size:11.5px;color:var(--hig-text-3)">自动压缩为 256×256 高清圆头像，点右上角「保存」生效</span>
          </div>
        </div>

        <label class="field-label">默认文字头像配色</label>
        <div class="color-swatch-row">
          ${AVATAR_COLORS.map(
          (c) =>
            `<button type="button" class="color-swatch ${ui.editAvatarBg === c ? 'active' : ''}" data-pick-avatar-bg="${c}" style="background:${c}" aria-label="头像配色"></button>`
        ).join('')}
        </div>
        <label class="field-label">个人昵称</label>
        <input class="field-input" id="editNickInput" value="${esc(me.name)}" placeholder="输入昵称" style="margin-bottom:10px" />
        ${
        me.isOfficial
          ? `<div class="official-compose-banner" style="margin-bottom:10px">
                 <span class="title-badge-icon lg" style="margin:0">${renderBadgeSvg('official')}</span>
                 <div>
                   <div style="font-size:13px;font-weight:700;color:var(--hig-text-1)">官方认证账户 · 免校区分区绑定</div>
                   <div style="font-size:11.5px;color:var(--hig-text-3);margin-top:2px">无需选择单校校徽，你的所有公开发帖自动作为全站官方内容展示。</div>
                 </div>
               </div>`
          : `<label class="field-label">所属学校（发帖亮出对应小校徽）</label>
               <div class="school-picker-grid">
                 <button type="button" class="school-pick-btn lg-tactile ${ui.editSchool === '子华中学' ? 'active' : ''}" data-edit-school="子华中学">
                   <img src="icons/school-zihua.png" alt="" width="16" height="16" />子华中学
                 </button>
                 <button type="button" class="school-pick-btn lg-tactile ${ui.editSchool === '三彩实验' ? 'active' : ''}" data-edit-school="三彩实验">
                   <img src="icons/school-sancai.png" alt="" width="16" height="16" />三彩实验
                 </button>
                 <button type="button" class="school-pick-btn lg-tactile ${ui.editSchool === '第一初中' ? 'active' : ''}" data-edit-school="第一初中">
                   <img src="icons/school-yichu.png" alt="" width="16" height="16" />第一初中
                 </button>
                 <button type="button" class="school-pick-btn lg-tactile ${ui.editSchool === '第四初中' ? 'active' : ''}" data-edit-school="第四初中">
                   <img src="icons/school-sichu.png" alt="" width="16" height="16" />第四初中
                 </button>
                 <button type="button" class="school-pick-btn school-pick-other lg-tactile ${ui.editSchool === '其他学校' ? 'active' : ''}" data-edit-school="其他学校">
                   其他学校 / 周边同学
                 </button>
               </div>
               <label class="field-label">年级与班级（可选）</label>
               <input class="field-input" id="editCollegeInput" value="${esc(gradeVal)}" placeholder="如：八年级 · 3班 / 九年级" style="margin-bottom:10px" />`
      }
        <label class="field-label">个性签名（展示在你的主页与好友列表）</label>
        <input class="field-input" id="editBioInput" value="${esc(me.bio || '')}" maxlength="80" placeholder="写一句介绍一下自己吧～" />
      </div>

      <div class="field-card" style="margin-top:12px">
        <label class="field-label">我的权益与称号（装配后展示在昵称右侧）</label>
        ${entitlementHtml}
      </div>
    `;
}

function openEditProfileSheet() {
  const me = getActiveUser();
  if (!me) return openAuthSheet('login');
  const parsed = parseSchoolCollege(me.college);
  ui.editSchool = parsed.school;
  ui.editAvatarBg = me.avatarBg || '#007AFF';
  ui.editAvatarUrl = me.avatarUrl || '';
  ui.editAvatarFile = null;
  ui.editEquippedTitle = me.equippedTitle || '';
  renderEditProfileSheet(me, parsed.grade);
  openSheet('editProfileSheet');
}

// 登录 / 注册 / 编辑资料入口、登录表单与退出登录。
function handleAccountClick(e) {
  const guestAuthBtn = e.target.closest('[data-guest-auth]');
  if (guestAuthBtn) {
    requireAuth(guestAuthBtn.dataset.guestAuth || '使用此功能', () => {
      if (ui.activeTab === 'profile') renderProfile();
    });
    return true;
  }
  if (e.target.closest('#openLoginBtn')) {
    openAuthSheet('login');
    return true;
  }
  if (e.target.closest('#openRegisterBtn')) {
    openAuthSheet('register');
    return true;
  }
  if (e.target.closest('#openEditProfileBtn')) {
    openEditProfileSheet();
    return true;
  }
  if (e.target.closest('#authSkipBtn')) {
    closeAllSheets();
    return true;
  }

  const authTab = e.target.closest('[data-auth-mode]');
  if (authTab) {
    keepAuthFields();
    ui.authMode = authTab.dataset.authMode;
    renderAuthSheet();
    return true;
  }

  const channelBtn = e.target.closest('[data-auth-channel]');
  if (channelBtn) {
    const changed = channelBtn.dataset.authChannel !== ui.authChannel;
    keepAuthFields({ channelChanged: changed });
    ui.authChannel = channelBtn.dataset.authChannel;
    renderAuthSheet();
    return true;
  }

  const authSchoolBtn = e.target.closest('[data-auth-school]');
  if (authSchoolBtn) {
    ui.authSchool = authSchoolBtn.dataset.authSchool;
    document.querySelectorAll('[data-auth-school]').forEach((b) => b.classList.toggle('active', b === authSchoolBtn));
    return true;
  }

  const editSchoolBtn = e.target.closest('[data-edit-school]');
  if (editSchoolBtn) {
    ui.editSchool = editSchoolBtn.dataset.editSchool;
    document.querySelectorAll('[data-edit-school]').forEach((b) => b.classList.toggle('active', b === editSchoolBtn));
    return true;
  }

  if (e.target.closest('#authSubmitBtn')) {
    const account = ($('#authAccountInput')?.value || '').trim();
    const password = ($('#authPassInput')?.value || '').trim();
    const channel = ui.authChannel;

    if (channel === 'phone') {
      if (!isValidPhoneAccount(account)) {
        const digits = account.replace(/\D/g, '').length;
        showFieldError(
          $('#authAccountInput'),
          !digits ? '先填上手机号' : digits !== 11 ? `手机号要 11 位，现在是 ${digits} 位` : '手机号要以 1 开头，第二位是 3 到 9'
        );
        return true;
      }
    } else if (!isValidEmailAccount(account)) {
      showFieldError($('#authAccountInput'), account ? '邮箱格式不对，要像 you@school.edu.cn 这样' : '先填上邮箱地址');
      return true;
    }
    if (password.length < 6) {
      showFieldError($('#authPassInput'), password ? `密码至少 6 位，现在只有 ${password.length} 位` : '先填上登录密码');
      return true;
    }

    const btn = $('#authSubmitBtn');
    btn.disabled = true;
    btn.textContent = ui.authMode === 'register' ? '正在注册...' : '正在登录...';

    const registering = ui.authMode === 'register';
    const task =
      registering
        ? Cloud.signUp({
            account,
            channel,
            password,
            nickname: ($('#authNickInput')?.value || '').trim(),
            college: formatSchoolCollege(ui.authSchool, ($('#authCollegeInput')?.value || '').trim()),
            anonAlias: D.pickAnonAlias(),
          })
        : Cloud.signIn(account, password, channel);

    task
      .then((result) => {
        const resume = ui.authResume;
        ui.authResume = null;
        ui.authForm = null;
        // 登录前留下的付款状态（比如登录失效后没清干净）一律不带给新账号
        resetAiPayState();
        CampusInvites.afterAuth(registering, result);
        // 从别的页面（比如帖子详情、大肥鱼对话）点进来登录的：退回那一页，写到一半的内容还在
        if (resume && hasSheetToReturnTo()) goBackOneLevel();
        else closeAllSheets();
        refreshSheetAfterLogin();
        restoreMessageOutbox();
        syncHeaderAvatar();
        refreshCurrentTab();
        syncFromCloud(true);
        const meNow = getActiveUser();
        notifyToast(
          registering
            ? `注册成功，欢迎 ${meNow ? meNow.name : ''}`
            : `欢迎回来，${meNow ? meNow.name : ''}`,
          'green'
        );
        // 再把原来那一步打开（只打开，不提交）
        if (resume && resume.run) resume.run();
      })
      .catch((err) => {
        btn.disabled = false;
        btn.textContent =
          ui.authMode === 'register'
            ? channel === 'phone'
              ? '手机号注册并登录'
              : '邮箱注册并登录'
            : '立即登录';
        notifyToast(err.message || '账号验证失败', 'orange');
      });
    return true;
  }

  if (e.target.closest('#signOutRow')) {
    Cloud.signOut();
    resetToGuest();
    notifyToast('已退出登录', 'blue');
    return true;
  }

  return false;
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：称号说明、更换 / 清除头像、装配称号。返回 true 表示已处理。
function handleProfileBadgeClick(e) {
  const badgeInfoEl = e.target.closest('[data-badge-info]');
  if (badgeInfoEl) {
    e.stopPropagation();
    const item = ENTITLEMENT_CATALOG[badgeInfoEl.dataset.badgeInfo];
    if (item) {
      fx('notify');
      notifyToast(`✓ ${item.fullTitle} · ${item.desc.split('，')[0]}`, 'blue');
    }
    return true;
  }
  if (e.target.closest('#profileAvatarEditBtn')) {
    openEditProfileSheet();
    return true;
  }
  if (e.target.closest('#clearCustomAvatarBtn')) {
    ui.editAvatarUrl = '';
    ui.editAvatarFile = null;
    const me = getActiveUser();
    if (me) {
      const gradeNow = ($('#editCollegeInput')?.value || '').trim();
      const nickNow = ($('#editNickInput')?.value || me.name).trim();
      const bioNow = ($('#editBioInput')?.value || '').trim();
      renderEditProfileSheet({ ...me, name: nickNow, bio: bioNow }, gradeNow);
    }
    fx('switch');
    return true;
  }
  const equipBtn = e.target.closest('[data-equip-title]');
  if (equipBtn) {
    const tid = equipBtn.dataset.equipTitle;
    ui.editEquippedTitle = ui.editEquippedTitle === tid ? '' : tid;
    const me = getActiveUser();
    if (me) {
      const gradeNow = ($('#editCollegeInput')?.value || '').trim();
      const nickNow = ($('#editNickInput')?.value || me.name).trim();
      const bioNow = ($('#editBioInput')?.value || '').trim();
      renderEditProfileSheet({ ...me, name: nickNow, bio: bioNow }, gradeNow);
    }
    fx('like');
    notifyToast(ui.editEquippedTitle ? '已选中装配，点击右上角保存生效' : '已取消装配，点击保存生效', 'blue');
    return true;
  }
  return false;
}
