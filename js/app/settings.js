/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 设置中心
 * 安全（改密码）、隐私、字号、缓存、版本更新入口、震动 / 音效 / 通知 / 外观等个性化偏好。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// ─── SHEET 9：完整独立设置中心（安全、隐私、字号、缓存） ──
function openSettingsSheet() {
  ui.settingsPwdOpen = false;
  renderSettingsSheet();
  openSheet('settingsSheet');
}

function renderSettingsSheet() {
  const me = getActiveUser();
  const prefs = appState.preferences;
  const blocked = appState.blockedUsers || [];
  const draftCount = composeDraftCount();
  const reportedCount = (appState.reportedIds || []).length;

  $('#settingsSheetBody').innerHTML = `
      <div class="settings-group-title" style="margin-top:0">账号与安全</div>
      <div class="settings-group" style="margin-bottom:14px">
        ${
        me
          ? `
          <div class="setting-row" style="cursor:pointer" id="settingsEditProfileRow">
            <div>
              <div class="setting-label">个人资料与头像配色</div>
              <div class="setting-sub">${esc(me.name)} · ${esc(me.college)}</div>
            </div>
            <span style="font-size:13px;color:var(--hig-blue);font-weight:600">编辑 ›</span>
          </div>
          <div class="setting-row" style="cursor:pointer" id="togglePwdPanelRow">
            <div>
              <div class="setting-label">修改登录密码</div>
              <div class="setting-sub">定期更换强密码保护你的纸飞机账号</div>
            </div>
            <span style="font-size:13px;color:var(--hig-blue);font-weight:600">${ui.settingsPwdOpen ? '收起' : '修改 ›'}</span>
          </div>
          ${
          ui.settingsPwdOpen
            ? `<div class="settings-subbox">
                   <input class="field-input" id="settingsNewPwd1" type="password" placeholder="输入新密码（至少 6 位）" style="margin-bottom:8px" />
                   <input class="field-input" id="settingsNewPwd2" type="password" placeholder="再次确认新密码" style="margin-bottom:10px" />
                   <button type="button" class="cta-chip blue lg-tactile" id="submitChangePwdBtn" style="width:100%;justify-content:center;min-height:38px">确认修改密码</button>
                 </div>`
            : ''
        }`
          : `
          <div class="setting-row" style="cursor:pointer" id="openLoginBtn">
            <div>
              <div class="setting-label">尚未登录校园账号</div>
              <div class="setting-sub">登录后可修改密码、跨设备同步好友与私信</div>
            </div>
            <span style="font-size:13px;color:var(--hig-blue);font-weight:600">去登录 ›</span>
          </div>`
      }
      </div>

      <div class="settings-group-title">外观与个性化主题</div>
      <div class="settings-group" style="margin-bottom:14px">
        ${
          typeof shouldShowNy2027Setting === 'function' && shouldShowNy2027Setting()
            ? `<div class="setting-row">
                <div>
                  <div class="setting-label">✨ 2027 元旦跨年限定主题</div>
                  <div class="setting-sub">绯金双主题、底部导航薄雪与大肥鱼新年求签</div>
                </div>
                <button type="button" class="ios-switch ${prefs.ny2027Enabled !== false ? 'on' : ''}" id="prefNy2027Switch" aria-label="切换2027元旦主题"></button>
              </div>`
            : ''
        }
        <div class="setting-row">
          <div>
            <div class="setting-label">深空暗黑外观</div>
            <div class="setting-sub">夜间护眼深黑材质</div>
          </div>
          <button type="button" class="ios-switch ${prefs.theme === 'dark' ? 'on' : ''}" id="prefThemeSwitch" aria-label="切换深色模式"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">主题强调色</div>
            <div class="setting-sub">定制你的专属按钮、标签与高亮色调</div>
          </div>
          <div class="accent-dot-row">
            ${Object.entries(ACCENT_PRESETS)
            .map(
              ([k, v]) =>
                `<button type="button" class="accent-dot ${prefs.accentColor === k ? 'active' : ''}" style="background:${v.light}" data-accent-color="${k}" title="${v.label}" aria-label="${v.label}"></button>`
            )
            .join('')}
          </div>
        </div>
        <div class="setting-row is-stacked">
          <div class="setting-row-head">
            <div>
              <div class="setting-label">阅读字体大小</div>
              <div class="setting-sub">即时调整动态正文与聊天字号</div>
            </div>
          </div>
          <div class="font-scale-pills setting-seg-row">
            <button type="button" class="font-scale-pill lg-tactile ${prefs.fontScale === 'md' ? 'active' : ''}" data-font-scale="md">标准</button>
            <button type="button" class="font-scale-pill lg-tactile ${prefs.fontScale === 'lg' ? 'active' : ''}" data-font-scale="lg">大号</button>
            <button type="button" class="font-scale-pill lg-tactile ${prefs.fontScale === 'xl' ? 'active' : ''}" data-font-scale="xl">超大</button>
          </div>
        </div>
        <div class="setting-row is-stacked">
          <div class="setting-row-head">
            <div>
              <div class="setting-label">按键与页面动效</div>
              <div class="setting-sub">丝滑物理弹簧或精简省电模式</div>
            </div>
          </div>
          <div class="font-scale-pills setting-seg-row cols-2">
            <button type="button" class="font-scale-pill lg-tactile ${prefs.motionTier !== 'lite' ? 'active' : ''}" data-motion-tier="rich">丝滑高级</button>
            <button type="button" class="font-scale-pill lg-tactile ${prefs.motionTier === 'lite' ? 'active' : ''}" data-motion-tier="lite">精简省电</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">WebGL2 真折射（光学实验室）</div>
            <div class="setting-sub">默认轻量 CSS 保障丝滑，高配设备可手动开启</div>
          </div>
          <button type="button" class="ios-switch ${resolveGlassTier() === 'flagship' ? 'on' : ''}" id="prefTierSwitch" aria-label="切换WebGL2折射"></button>
        </div>
      </div>

      <div class="settings-group-title">手机震动与交互音效</div>
      <div class="settings-group" style="margin-bottom:14px">
        <div class="setting-row">
          <div>
            <div class="setting-label">手机触感震动反馈</div>
            <div class="setting-sub">点赞、下拉刷新、发送与切换按键轻震提示</div>
          </div>
          <button type="button" class="ios-switch ${prefs.hapticEnabled ? 'on' : ''}" id="prefHapticSwitch" aria-label="手机震动反馈"></button>
        </div>
        ${
        prefs.hapticEnabled
          ? `<div class="setting-row is-stacked">
                 <div class="setting-row-head">
                   <div>
                     <div class="setting-label">震动细腻强度</div>
                     <div class="setting-sub">按你的手机马达手感自由微调</div>
                   </div>
                   <button type="button" class="setting-try-btn lg-tactile" id="testHapticBtn">试震</button>
                 </div>
                 <div class="font-scale-pills setting-seg-row">
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.hapticLevel === 'light' ? 'active' : ''}" data-haptic-level="light">轻柔</button>
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.hapticLevel === 'medium' ? 'active' : ''}" data-haptic-level="medium">适中</button>
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.hapticLevel === 'strong' ? 'active' : ''}" data-haptic-level="strong">强韧</button>
                 </div>
               </div>`
          : ''
      }
        <div class="setting-row">
          <div>
            <div class="setting-label">交互微音效</div>
            <div class="setting-sub">点赞水滴、发帖起飞、通知叮咚等克制声效</div>
          </div>
          <button type="button" class="ios-switch ${prefs.soundEnabled ? 'on' : ''}" id="prefSoundSwitch" aria-label="交互提示音效"></button>
        </div>
        ${
        prefs.soundEnabled
          ? `<div class="setting-row is-stacked">
                 <div class="setting-row-head">
                   <div>
                     <div class="setting-label">音效风格</div>
                     <div class="setting-sub">纯声学合成，0 延迟离线可用</div>
                   </div>
                   <button type="button" class="setting-try-btn lg-tactile" id="testSoundBtn">试听</button>
                 </div>
                 <div class="font-scale-pills setting-seg-row">
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.soundTheme === 'droplet' ? 'active' : ''}" data-sound-theme="droplet">水滴</button>
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.soundTheme === 'marimba' ? 'active' : ''}" data-sound-theme="marimba">木琴</button>
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.soundTheme === 'minimal' ? 'active' : ''}" data-sound-theme="minimal">极简</button>
                 </div>
               </div>
               <div class="setting-row is-stacked">
                 <div class="setting-row-head">
                   <div>
                     <div class="setting-label">提示音音量</div>
                     <div class="setting-sub">上课时可切轻柔或关闭音效</div>
                   </div>
                 </div>
                 <div class="font-scale-pills setting-seg-row">
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.soundVolume === 'soft' ? 'active' : ''}" data-sound-vol="soft">轻柔</button>
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.soundVolume === 'normal' ? 'active' : ''}" data-sound-vol="normal">适中</button>
                   <button type="button" class="font-scale-pill lg-tactile ${prefs.soundVolume === 'crisp' ? 'active' : ''}" data-sound-vol="crisp">清亮</button>
                 </div>
               </div>`
          : ''
      }
      </div>

      <div class="settings-group-title">通知与互动提醒管理</div>
      <div class="settings-group" style="margin-bottom:14px">
        <div class="setting-row">
          <div>
            <div class="setting-label">新消息悬浮弹窗与提示音</div>
            <div class="setting-sub">收到私信、好友申请或通知时顶部弹出提醒并播提示音</div>
          </div>
          <button type="button" class="ios-switch ${prefs.msgBanner !== false ? 'on' : ''}" id="prefMsgBannerSwitch" aria-label="消息悬浮弹窗"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">后台系统通知栏推送（安卓 / 浏览器）</div>
            <div class="setting-sub" id="sysNotifyPermSub">${getSystemNotifyStatusText()}</div>
          </div>
          <button type="button" class="ios-switch ${prefs.bgSystemNotify !== false ? 'on' : ''}" id="prefBgSysNotifySwitch" aria-label="后台系统通知"></button>
        </div>
        <div class="setting-row" style="gap:8px;flex-wrap:wrap">
          <button type="button" class="friend-mini-btn soft lg-tactile" id="reqSysNotifyPermBtn" style="height:32px">🔑 开启/检查系统通知权限</button>
          <button type="button" class="friend-mini-btn muted lg-tactile" id="testMsgAlertBtn" style="height:32px">🔔 测试弹窗与提示音</button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">评论与回复提醒</div>
            <div class="setting-sub">同学评论你的动态时在通知中聚合提醒</div>
          </div>
          <button type="button" class="ios-switch ${prefs.notifyComment !== false ? 'on' : ''}" id="prefNotifyCommentSwitch" aria-label="评论提醒"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">点赞与助力提醒</div>
            <div class="setting-sub">动态收到同学点赞时展示互动汇总</div>
          </div>
          <button type="button" class="ios-switch ${prefs.notifyLike !== false ? 'on' : ''}" id="prefNotifyLikeSwitch" aria-label="点赞提醒"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">好友申请与约玩提醒</div>
            <div class="setting-sub">好友验证、戳一戳与《断链》约战即时提醒</div>
          </div>
          <button type="button" class="ios-switch ${prefs.notifyFriend !== false ? 'on' : ''}" id="prefNotifyFriendSwitch" aria-label="好友提醒"></button>
        </div>
      </div>

      <div class="settings-group-title">隐私与互动管理</div>
      <div class="settings-group" style="margin-bottom:14px">
        ${
        me
          ? `<div class="setting-row">
                 <div>
                   <div class="setting-label">发帖默认匿名</div>
                   <div class="setting-sub">公开动态默认以「匿名同学」发布</div>
                 </div>
                 <button type="button" class="ios-switch ${me.defaultAnon ? 'on' : ''}" id="prefAnonSwitch" aria-label="默认匿名"></button>
               </div>`
          : ''
      }
        <div class="setting-row">
          <div>
            <div class="setting-label">向好友展示我的在线状态</div>
            <div class="setting-sub">关闭后他人将看不到你的在线绿点</div>
          </div>
          <button type="button" class="ios-switch ${prefs.showOnline ? 'on' : ''}" id="prefOnlineSwitch" aria-label="在线状态"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">允许非好友给我发私信</div>
            <div class="setting-sub">用于闲置交易、失物招领与拼车沟通</div>
          </div>
          <button type="button" class="ios-switch ${prefs.allowStrangerDm ? 'on' : ''}" id="prefStrangerDmSwitch" aria-label="允许陌生人私信"></button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">已屏蔽帖子（${reportedCount}）</div>
            <div class="setting-sub">被你举报折叠的帖子可在此一键恢复</div>
          </div>
          ${
          reportedCount
            ? `<button type="button" class="friend-mini-btn soft lg-tactile" id="clearReportedBtn">全部恢复</button>`
            : `<span style="font-size:12px;color:var(--hig-text-4)">暂无</span>`
        }
        </div>
      </div>

      <div class="settings-group-title">黑名单管理（${blocked.length}）</div>
      <div class="settings-group" style="margin-bottom:14px">
        ${
        blocked.length
          ? blocked
              .map((item) => {
                const bid = typeof item === 'string' ? item : item.id;
                const bname = blockedUserName(bid, item.name);
                return `
                    <div class="setting-row">
                      <div>
                        <div class="setting-label">${esc(bname)}</div>
                        <div class="setting-sub">${bid === CAMPUS_FISH_AI_UID ? '已隐藏 AI 评论，移出后恢复助答' : '已屏蔽其动态、评论与私信'}</div>
                      </div>
                      <button type="button" class="friend-mini-btn muted lg-tactile" data-toggle-block="${esc(bid)}" aria-label="将${esc(bname)}移出黑名单">移出黑名单</button>
                    </div>`;
              })
              .join('')
          : `<div class="setting-row"><div class="setting-sub">暂无拉黑用户（可在对方主页右上角拉黑）</div></div>`
      }
      </div>

      <div class="settings-group-title">存储、缓存与关于</div>
      <div class="settings-group" style="margin-bottom:14px">
        <div class="setting-row" style="cursor:pointer" id="settingsClearDraftRow">
          <div>
            <div class="setting-label">发帖草稿箱</div>
            <div class="setting-sub">${draftCount ? `有 ${draftCount} 份没发布的草稿，点这里全部清空` : '当前没有未发布的草稿'}</div>
          </div>
          <span class="draft-clear-hint ${draftCount ? 'on' : ''}">${draftCount ? '全部清空' : '空'}</span>
        </div>
        <div class="setting-row" style="cursor:pointer" id="clearCacheRow">
          <div>
            <div class="setting-label">清理本地缓存</div>
            <div class="setting-sub">刷新静态资源与公告缓存（不会退出登录）</div>
          </div>
          <span style="font-size:13px;color:var(--hig-link);font-weight:600">清理 ›</span>
        </div>
        <div class="setting-row" style="cursor:pointer" id="toggleGuidelineRow">
          <div>
            <div class="setting-label">纸飞机社区文明公约</div>
            <div class="setting-sub">共建友善、真诚的四校联校校园环境</div>
          </div>
          <span style="font-size:13px;color:var(--hig-link);font-weight:600">${ui.settingsGuidelineOpen ? '收起' : '查看 ›'}</span>
        </div>
        ${
        ui.settingsGuidelineOpen
          ? `<div class="settings-subbox">
                 <div class="guideline-box">
                   1. 尊重每一位子华、三彩、一初、四初及周边同学，禁止人身攻击、造谣传谣与泄露他人隐私（含手机号、微信号、住址）。<br/>
                   2. 闲置交易与失物认领建议放学后在校门口等公共区域当面核对交接，谨防陌生转账诈骗。<br/>
                   3. 遇到不良内容可随时点击「举报」或拉黑用户，累计 3 次举报将自动隐藏并进入人工复审。<br/>
                   4. 问题反馈可联系开发者（18530993088 微信同号）或加入官方 QQ 群 1139631444。
                 </div>
               </div>`
          : ''
      }
        <div class="setting-row" style="cursor:pointer" id="milestoneNoticeRow">
          <div>
            <div class="setting-label">重要更新内容公告</div>
            <div class="setting-sub">每更新 ${MILESTONE_STEP} 个版本自动汇总推送 · 当前第 ${APP_RELEASE_SEQ} 版（下次：第 ${getNextMilestoneSeq()} 版）</div>
          </div>
          <span style="font-size:13px;color:var(--hig-link);font-weight:600">查看 ›</span>
        </div>
        <div class="setting-row" style="cursor:pointer" id="checkUpdateRow">
          <div>
            <div class="setting-label">检查应用更新</div>
            <div class="setting-sub">${
            ui.latestRelease && compareVersions(ui.latestRelease.latestVersion, APP_VERSION) > 0
              ? `发现新版 v${esc(ui.latestRelease.latestVersion)}，点击立即查看`
              : '当前已是最新版本号，支持云端增量检测'
          }</div>
          </div>
          <span class="tabular-nums" style="font-size:12.5px;color:${
          ui.latestRelease && compareVersions(ui.latestRelease.latestVersion, APP_VERSION) > 0
            ? 'var(--hig-blue)'
            : 'var(--hig-text-3)'
        };font-weight:700">v${APP_VERSION} ›</span>
        </div>
      </div>
    `;
  document.querySelectorAll('#settingsSheetBody input[type="password"]').forEach(addPasswordReveal);
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：设置页各行：改密码、字号、隐私开关、清缓存、检查与安装更新。返回 true 表示已处理。
function handleSettingsClick(e) {
  if (e.target.closest('#openSettingsBtn')) {
    openSettingsSheet();
    return true;
  }
  if (e.target.closest('#settingsEditProfileRow')) {
    openEditProfileSheet();
    return true;
  }
  if (e.target.closest('#togglePwdPanelRow')) {
    ui.settingsPwdOpen = !ui.settingsPwdOpen;
    renderSettingsSheet();
    return true;
  }
  if (e.target.closest('#submitChangePwdBtn')) {
    const p1 = ($('#settingsNewPwd1')?.value || '').trim();
    const p2 = ($('#settingsNewPwd2')?.value || '').trim();
    if (p1.length < 6) {
      showFieldError($('#settingsNewPwd1'), `新密码至少 6 位，现在只有 ${p1.length} 位`);
      return true;
    }
    if (p1 !== p2) {
      showFieldError($('#settingsNewPwd2'), '两次填的新密码不一样，再核对一下这一栏');
      return true;
    }
    const btn = $('#submitChangePwdBtn');
    btn.disabled = true;
    btn.textContent = '正在更新密码...';
    Cloud.changePassword(p1)
      .then(() => {
        ui.settingsPwdOpen = false;
        renderSettingsSheet();
        notifyToast('登录密码已成功修改', 'green');
      })
      .catch((err) => {
        btn.disabled = false;
        btn.textContent = '确认修改密码';
        notifyToast(err.message || '密码修改失败', 'orange');
      });
    return true;
  }
  const fontBtn = e.target.closest('[data-font-scale]');
  if (fontBtn) {
    appState.preferences.fontScale = fontBtn.dataset.fontScale;
    save();
    applyPreferences();
    if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
    notifyToast('已调整阅读字体大小', 'blue');
    return true;
  }
  const swatchBtn = e.target.closest('[data-pick-avatar-bg]');
  if (swatchBtn) {
    ui.editAvatarBg = swatchBtn.dataset.pickAvatarBg;
    document.querySelectorAll('[data-pick-avatar-bg]').forEach((b) => b.classList.toggle('active', b === swatchBtn));
    return true;
  }
  if (e.target.closest('#prefOnlineSwitch')) {
    appState.preferences.showOnline = !appState.preferences.showOnline;
    save();
    if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
    notifyToast(appState.preferences.showOnline ? '已开启在线状态展示' : '已隐藏在线状态', 'blue');
    return true;
  }
  if (e.target.closest('#prefStrangerDmSwitch')) {
    appState.preferences.allowStrangerDm = !appState.preferences.allowStrangerDm;
    save();
    if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
    notifyToast(appState.preferences.allowStrangerDm ? '已允许非好友私信' : '已关闭非好友私信', 'blue');
    return true;
  }
  if (e.target.closest('#clearReportedBtn')) {
    appState.reportedIds = [];
    save();
    refreshCurrentTab();
    if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
    notifyToast('已恢复全部被折叠的帖子', 'green');
    return true;
  }
  if (e.target.closest('#clearDraftBtn') || e.target.closest('#settingsClearDraftRow')) {
    // 发帖页里的「清空这份」只清当前类型；设置页清掉全部草稿。清掉就找不回，先确认
    const all = Boolean(e.target.closest('#settingsClearDraftRow'));
    const count = composeDraftCount();
    if (all && !count) return true;
    window.confirmCampusAction(all
      ? { title: `清空全部 ${count} 份发帖草稿？`, detail: '正文、标签和填好的选项都会删掉，清空后找不回来。', cancel: '保留草稿', accept: '全部清空' }
      : { title: '清空这份草稿？', detail: '正文、标签和填好的选项都会删掉，清空后找不回来。', cancel: '继续编辑', accept: '清空' })
      .then((yes) => {
        if (!yes) return;
        clearComposeDraft(all ? '*' : undefined);
        ui.compose.draftText = '';
        ui.compose.draftTags = '';
        ui.compose.draftFields = {};
        ui.compose.restored = false;
        ui.compose.photoLost = false;
        if (ui.activeSheet === 'composeSheet') renderComposeForm(false);
        if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
        notifyToast(all ? '全部发帖草稿已清空' : '这份草稿已清空', 'blue');
      });
    return true;
  }
  if (e.target.closest('#clearCacheRow')) {
    try {
      localStorage.removeItem(ANN_CACHE_KEY);
      if ('caches' in window) {
        caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('campus-wall-'))
          .map((key) => caches.delete(key)))).catch(() => {});
      }
    } catch {}
    notifyToast('本地缓存已清理，正在同步最新数据', 'green');
    if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) syncFromCloud(true);
    return true;
  }
  if (e.target.closest('#toggleGuidelineRow')) {
    ui.settingsGuidelineOpen = !ui.settingsGuidelineOpen;
    renderSettingsSheet();
    return true;
  }
  if (e.target.closest('#milestoneNoticeRow')) {
    const notice = typeof resolveMilestoneNotice === 'function' ? resolveMilestoneNotice(true) : null;
    if (notice) openMilestoneModal(notice, { preview: !notice.published || APP_RELEASE_SEQ < notice.seq });
    else notifyToast(`每更新 ${MILESTONE_STEP} 个版本汇总推送一次重要公告`, 'blue');
    return true;
  }
  if (e.target.closest('#milestoneCloseBtn') || e.target.id === 'milestoneModal') {
    if (typeof closeMilestoneModal === 'function') closeMilestoneModal();
    return true;
  }
  if (e.target.closest('#milestoneSubBtn')) {
    if (typeof closeMilestoneModal === 'function') closeMilestoneModal();
    if (typeof openAiSubSheet === 'function') openAiSubSheet();
    return true;
  }
  if (e.target.closest('#checkUpdateRow')) {
    notifyToast('正在检查云端最新版本…', 'blue');
    (async () => {
      if (Cloud && Cloud.fetchAppRelease) {
        const rel = await Cloud.fetchAppRelease();
        if (rel && rel.latestVersion) ui.latestRelease = rel;
        maybePromptUpdate(ui.latestRelease, true);
        if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
      } else {
        notifyToast(`当前已是最新版本 v${APP_VERSION}`, 'green');
      }
    })();
    return true;
  }
  if (e.target.closest('#updatePillBtn')) {
    if (ui.latestRelease && compareVersions(ui.latestRelease.latestVersion, APP_VERSION) > 0) {
      openUpdateModal(ui.latestRelease);
    } else {
      applyAppUpdate();
    }
    return true;
  }
  if (e.target.closest('#updateLaterBtn')) {
    if (ui.latestRelease && ui.latestRelease.latestVersion) {
      sessionStorage.setItem('campus_dismissed_ver', ui.latestRelease.latestVersion);
    }
    closeUpdateModal();
    hideUpdatePill();
    return true;
  }
  if (e.target.closest('#updateNowBtn')) {
    applyAppUpdate();
    return true;
  }
  // iPhone 安装包：新版装好之前先去网页版用，强制更新时也不会被卡住
  if (e.target.closest('#updateWebBtn')) {
    window.open(PUBLIC_APP_URL, '_blank', 'noopener');
    return true;
  }
  return false;
}

// 打开「后台系统通知」要先拿到系统权限：开关先拨过去，拿到了才算打开；
// 被拒就弹回，并在这一行写清去哪里允许（以前会停在「开」，实际却收不到通知）
let bgNotifyAsking = false;
async function askBgNotifyPermission(btn) {
  if (bgNotifyAsking) return;
  bgNotifyAsking = true;
  const ok = await optimisticSwitch(btn, '正在向系统申请通知权限…', () => requestSystemNotificationPermission(true));
  bgNotifyAsking = false;
  appState.preferences.bgSystemNotify = ok;
  save();
  if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
  if (ok) return;
  let reason = '浏览器没给通知权限：点地址栏左侧的网站设置，把「通知」改成允许，再拨一次这个开关';
  if (alertState.permissionState === 'unsupported') reason = '这个浏览器不支持系统通知，装安卓版后可以打开';
  else if (getCapacitorLocalNotifications()) reason = '系统没给通知权限：到手机「设置 → 应用 → 纸飞机 → 通知」里允许，再拨一次这个开关';
  switchRollback('prefBgSysNotifySwitch', reason);
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：个性化偏好：主题色、动效、震动、音效、消息提醒、联系开发者、重置。返回 true 表示已处理。
function handlePreferenceClick(e) {
  // 个性化主题强调色、震动、音效与通知偏好设置
  const accentBtn = e.target.closest('[data-accent-color]');
  if (accentBtn) {
    appState.preferences.accentColor = accentBtn.dataset.accentColor;
    save();
    applyPreferences();
    fx('switch');
    renderSettingsSheet();
    notifyToast(`已切换「${(ACCENT_PRESETS[appState.preferences.accentColor] || {}).label || '主题'}」强调色`, 'blue');
    return true;
  }
  const motionBtn = e.target.closest('[data-motion-tier]');
  if (motionBtn) {
    appState.preferences.motionTier = motionBtn.dataset.motionTier;
    save();
    applyPreferences();
    fx('switch');
    renderSettingsSheet();
    notifyToast(appState.preferences.motionTier === 'lite' ? '已切至精简省电动效' : '已开启丝滑高级动效', 'blue');
    return true;
  }
  if (e.target.closest('#prefHapticSwitch')) {
    appState.preferences.hapticEnabled = !appState.preferences.hapticEnabled;
    save();
    applyPreferences();
    if (appState.preferences.hapticEnabled) fx('switch', { forceHaptic: true, sound: false });
    renderSettingsSheet();
    notifyToast(appState.preferences.hapticEnabled ? '手机震动反馈已开启' : '手机震动反馈已关闭', 'blue');
    return true;
  }
  const hapLvlBtn = e.target.closest('[data-haptic-level]');
  if (hapLvlBtn) {
    appState.preferences.hapticLevel = hapLvlBtn.dataset.hapticLevel;
    save();
    applyPreferences();
    fx('like', { forceHaptic: true, sound: false });
    renderSettingsSheet();
    return true;
  }
  if (e.target.closest('#testHapticBtn')) {
    fx('send', { forceHaptic: true, sound: false });
    notifyToast('已触发震感测试（若无感请检查系统静音/马达设置）', 'blue');
    return true;
  }
  if (e.target.closest('#prefSoundSwitch')) {
    appState.preferences.soundEnabled = !appState.preferences.soundEnabled;
    save();
    applyPreferences();
    if (appState.preferences.soundEnabled) fx('notify', { forceSound: true, haptic: false });
    renderSettingsSheet();
    notifyToast(appState.preferences.soundEnabled ? '交互提示音效已开启' : '交互提示音效已静音', 'blue');
    return true;
  }
  const sndThemeBtn = e.target.closest('[data-sound-theme]');
  if (sndThemeBtn) {
    appState.preferences.soundTheme = sndThemeBtn.dataset.soundTheme;
    save();
    applyPreferences();
    fx('like', { forceSound: true, haptic: false });
    renderSettingsSheet();
    return true;
  }
  const sndVolBtn = e.target.closest('[data-sound-vol]');
  if (sndVolBtn) {
    appState.preferences.soundVolume = sndVolBtn.dataset.soundVol;
    save();
    applyPreferences();
    fx('notify', { forceSound: true, haptic: false });
    renderSettingsSheet();
    return true;
  }
  if (e.target.closest('#testSoundBtn')) {
    fx('notify', { forceSound: true, haptic: false });
    notifyToast('叮咚～已试听当前声学主题', 'green');
    return true;
  }
  if (e.target.closest('#prefMsgBannerSwitch')) {
    appState.preferences.msgBanner = appState.preferences.msgBanner === false;
    save();
    fx('switch');
    renderSettingsSheet();
    return true;
  }
  if (e.target.closest('#prefBgSysNotifySwitch')) {
    const nextOn = appState.preferences.bgSystemNotify === false;
    fx('switch');
    if (nextOn && alertState.permissionState !== 'granted') {
      askBgNotifyPermission(e.target.closest('#prefBgSysNotifySwitch'));
    } else {
      appState.preferences.bgSystemNotify = nextOn;
      save();
      renderSettingsSheet();
    }
    return true;
  }
  if (e.target.closest('#reqSysNotifyPermBtn')) {
    fx('tap');
    requestSystemNotificationPermission(false);
    return true;
  }
  if (e.target.closest('#testMsgAlertBtn')) {
    fx('tap');
    deliverIncomingAlert({
      title: '纸飞机消息提醒测试',
      body: '收到新私信或通知时，前台会弹出此横幅并响提示音；切后台且已授权时也会推送到系统通知栏！',
      tag: '实时提醒',
      avatarText: '✈',
      target: { kind: 'notif' },
      forceBoth: true,
    });
    return true;
  }
  if (e.target.closest('#prefNotifyCommentSwitch')) {
    appState.preferences.notifyComment = appState.preferences.notifyComment === false;
    save();
    fx('switch');
    updateUnreadBadge();
    renderSettingsSheet();
    return true;
  }
  if (e.target.closest('#prefNotifyLikeSwitch')) {
    appState.preferences.notifyLike = appState.preferences.notifyLike === false;
    save();
    fx('switch');
    updateUnreadBadge();
    renderSettingsSheet();
    return true;
  }
  if (e.target.closest('#prefNotifyFriendSwitch')) {
    appState.preferences.notifyFriend = appState.preferences.notifyFriend === false;
    save();
    fx('switch');
    updateUnreadBadge();
    renderSettingsSheet();
    return true;
  }

  if (e.target.closest('#prefNy2027Switch')) {
    fx('switch');
    if (typeof toggleNy2027ThemePreference === 'function') toggleNy2027ThemePreference();
    if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
    return true;
  }
  if (e.target.closest('#prefThemeSwitch')) {
    fx('switch');
    toggleTheme(e.target.closest('#prefThemeSwitch'));
    return true;
  }
  if (e.target.closest('#prefTierSwitch')) {
    toggleGlassTier();
    if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
    return true;
  }
  if (e.target.closest('#prefAnonSwitch')) {
    appState.user.defaultAnon = !appState.user.defaultAnon;
    save();
    renderProfile();
    if (ui.activeSheet === 'settingsSheet') renderSettingsSheet();
    notifyToast(appState.user.defaultAnon ? '已开启默认匿名发帖' : '已切换默认实名发帖', 'purple');
    return true;
  }
  if (e.target.closest('#copyDevContactRow') && !e.target.closest('[data-stop-prop]')) {
    copyText('18530993088').then((ok) =>
      notifyToast(ok ? '已复制开发者电话：18530993088' : '没能自动复制，开发者电话是 18530993088', ok ? 'blue' : 'orange'));
    return true;
  }
  if (e.target.closest('#copyDevQqRow')) {
    copyText('1139631444').then((ok) =>
      notifyToast(ok ? '已复制官方 QQ 群号：1139631444' : '没能自动复制，官方 QQ 群号是 1139631444', ok ? 'blue' : 'orange'));
    return true;
  }
  if (e.target.closest('#iosPwaGuideRow')) {
    notifyToast('Safari 点底部「分享」→「添加到主屏幕」即可安装', 'blue');
    return true;
  }
  if (e.target.closest('#prefResetRow')) {
    appState = D.resetState();
    appState.reportedIds = [];
    applyPreferences();
    updateUnreadBadge();
    renderProfile();
    notifyToast('已恢复初始演示数据', 'green');
    return true;
  }
  return false;
}
