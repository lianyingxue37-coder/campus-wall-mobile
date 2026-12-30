/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 发帖：草稿、动态表单与提交
 * 发帖草稿自动保存、多类型发帖表单、图片选择、匿名 / 置顶 / 可见范围、提交发帖。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

// 旧版草稿没有记录账号，不能把它自动分给这台设备上下一位登录的同学。
function composeDraftKey(uid = getActiveUser()?.id) {
  return uid && !IN_SHOWCASE ? `campus_wall_compose_draft_v2_${uid}` : '';
}

// 草稿按账号、按帖子类型各存一份：写闲置不会盖掉没写完的投票（审查第 8 项）。
// 存正文、标签、各类型自己的字段（投票选项、价格、成色…）、可见范围、匿名和内置配图；
// 相册里选的实拍图存不进本机草稿，只记下「选过图」，恢复时提醒重新选。
function readDraftStore(uid = getActiveUser()?.id) {
  const key = composeDraftKey(uid);
  if (!key) return { current: '', drafts: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    if (raw && raw.drafts && typeof raw.drafts === 'object') return { current: raw.current || '', drafts: raw.drafts };
    // 2.12.12 及以前：每个账号只有一份草稿
    if (raw && (raw.text || raw.tags)) {
      const type = raw.type || 'confess';
      return { current: type, drafts: { [type]: { ...raw, type } } };
    }
  } catch {}
  return { current: '', drafts: {} };
}

function writeDraftStore(store, uid = getActiveUser()?.id) {
  const key = composeDraftKey(uid);
  if (!key) return;
  try {
    if (Object.keys(store.drafts).length) localStorage.setItem(key, JSON.stringify(store));
    else localStorage.removeItem(key);
  } catch {}
}

function draftHasContent(draft) {
  return Boolean(draft && (String(draft.text || '').trim() || String(draft.tags || '').trim()
    || Object.keys(draft.fields || {}).length));
}

function composeDraftCount() {
  return Object.values(readDraftStore().drafts).filter(draftHasContent).length;
}

function latestDraftType(store) {
  return Object.values(store.drafts).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))[0]?.type || '';
}

// 不传类型：上次在写的那份
function loadComposeDraft(type) {
  const store = readDraftStore();
  const draft = store.drafts[type || store.current];
  return draftHasContent(draft) ? draft : null;
}

// 只记用户改过的字段：没动过的默认值（如「AA 拼车」「9 成新」）不算草稿内容
function composeFieldValues() {
  const fields = {};
  document.querySelectorAll('#composeSheetBody [id^="f_"]').forEach((el) => {
    if (el.type === 'checkbox') {
      if (el.checked !== el.defaultChecked) fields[el.id] = el.checked;
    } else if (el.tagName === 'SELECT') {
      const initial = [...el.options].find((o) => o.defaultSelected) || el.options[0];
      if (el.value !== initial?.value) fields[el.id] = el.value;
    } else if (el.value !== el.defaultValue) {
      fields[el.id] = el.value;
    }
  });
  return fields;
}

function saveComposeDraft() {
  const uid = getActiveUser()?.id;
  if (!composeDraftKey(uid) || uid !== ui.compose.ownerId) return;
  const store = readDraftStore(uid);
  const type = ui.compose.type;
  const formOpen = Boolean($('#composeText'));
  const draft = {
    type,
    visibility: ui.compose.visibility,
    isAnonymous: ui.compose.isAnonymous,
    allowAiReply: ui.compose.allowAiReply !== false,
    text: $('#composeText')?.value ?? ui.compose.draftText,
    tags: $('#composeTags')?.value ?? ui.compose.draftTags,
    fields: formOpen ? composeFieldValues() : ui.compose.draftFields || {},
    mediaId: ui.compose.mediaId || '',
    hadPhoto: Boolean(composePhotos().length || ui.compose.photoLost),
    savedAt: Date.now(),
  };
  if (draftHasContent(draft)) {
    store.drafts[type] = draft;
    store.current = type;
  } else {
    delete store.drafts[type];
    if (store.current === type) store.current = latestDraftType(store);
  }
  writeDraftStore(store, uid);
}

// type 为 '*' 时清掉这个账号的全部草稿（设置页）；不传就清当前类型这一份
function clearComposeDraft(type = ui.compose.type) {
  const store = readDraftStore();
  if (type === '*') store.drafts = {};
  else delete store.drafts[type];
  store.current = store.drafts[store.current] ? store.current : latestDraftType(store);
  writeDraftStore(store);
}

// 把一份草稿（或空白）放进发帖页的状态；字段在 renderComposeForm(false) 时填回表单
function applyComposeDraft(draft, { anonymous = false } = {}) {
  const me = getActiveUser();
  ui.compose.visibility = draft?.visibility || 'public';
  ui.compose.allowAiReply = draft?.allowAiReply !== false;
  // 记录公开时的匿名选择，临时切到好友圈时不覆盖它。
  ui.compose.isAnonymous = anonymous || (draft?.isAnonymous ?? (ui.compose.type === 'secret' || Boolean(me?.defaultAnon)));
  ui.compose.mediaId = draft?.mediaId && D.MEDIA_MAP[draft.mediaId] ? draft.mediaId : '';
  ui.compose.photos = [];
  ui.compose.photoLost = Boolean(draft?.hadPhoto);
  ui.compose.draftText = draft?.text || '';
  ui.compose.draftTags = draft?.tags || '';
  ui.compose.draftFields = draft?.fields || {};
  ui.compose.restored = Boolean(draft);
}

// ─── 发帖身份：标题下和发布键上一直写着这条会以什么身份、发到哪里 ───────────
function composeIdentity() {
  const me = getActiveUser();
  const friends = ui.compose.visibility === 'friends';
  const anon = !friends && Boolean(ui.compose.isAnonymous);
  const official = Boolean(me?.isOfficial && !anon);
  return { me, friends, anon, official, name: me?.name || '同学' };
}

// 树洞发给好友时会带昵称，不能再叫「匿名树洞」
function composeTypeLabel() {
  const t = ui.compose.type;
  if (t !== 'secret') return TYPE_LABELS[t];
  const id = composeIdentity();
  return id.friends ? '好友树洞' : id.anon ? TYPE_LABELS.secret : '树洞';
}

function composePublishLabel() {
  const id = composeIdentity();
  return id.friends ? '发给好友' : id.anon ? '匿名发布' : id.official ? '官方发布' : '实名发布';
}

function composePlaceholder() {
  const t = ui.compose.type;
  if (t !== 'secret') return COMPOSE_PLACEHOLDERS[t] || '分享此刻的校园新鲜事...';
  const id = composeIdentity();
  return id.friends ? '写下想说的话，只有好友能看到，会显示你的昵称。'
    : id.anon ? '写下想说的话，其他同学会看到「匿名同学」。'
      : '写下想说的话，四校广场的同学会看到你的昵称。';
}

// 范围标识（清单 0620）：公开实名、仅好友、匿名、官方各有自己的图标和颜色，文字照样写明范围，
// 不只靠颜色区分。切换范围时标识外圈亮一下（光圈），提醒「这条的可见范围变了」
const COMPOSE_SCOPE_ICONS = {
  named: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18"/>',
  friends: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.2A4.6 4.6 0 0 1 20.5 19"/>',
  anon: '<path d="M3 9c3-1.5 15-1.5 18 0c0 5-3 8-6 8c-1.2 0-2-1.5-3-1.5S10.2 17 9 17c-3 0-6-3-6-8Z"/><circle cx="8.5" cy="11" r="1.3"/><circle cx="15.5" cy="11" r="1.3"/>',
  official: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10c-4-2-7-5.5-7-10V6l7-3Z"/><path d="m9 12 2 2 4-4"/>',
};

// 每帖单独保存免打扰选择。切换身份只收起这一行，不重建正在输入的表单。
function syncComposeAiNotice() {
  const row = $('#composeAiReplyRow');
  if (!row) return;
  row.hidden = ui.compose.isAnonymous || ui.compose.visibility !== 'public' || ui.compose.type === 'secret';
  if (row.hidden) return;
  const status = ui.fishStatus;
  const ask = status?.mentions && !isUserBlocked(CAMPUS_FISH_AI_UID);
  const auto = status?.proactive && ['study', 'lost'].includes(ui.compose.type) && !isUserBlocked(CAMPUS_FISH_AI_UID);
  const hint = $('#composeAiReplyHint');
  if (ui.compose.allowAiReply === false) {
    hint.textContent = '这条动态不接受 AI 助答，评论里点名也不会触发。';
  } else if (!ask && !auto) {
    hint.textContent = '允许服务开启后处理公开正文和点名评论。请勿填写个人信息。';
  } else {
    const wait = status.waitSeconds % 60 ? status.waitSeconds + ' 秒' : (status.waitSeconds / 60) + ' 分钟';
    const when = [ask && '点名大肥鱼', auto && `求助满 ${wait}无人回应`].filter(Boolean).join('或');
    hint.textContent = `${when}时，${ask ? '公开正文和点名评论' : '公开正文'}可能发给第三方 AI。请勿填写个人信息。`;
  }
}

function syncComposeIdentity() {
  syncComposeAiNotice();
  const id = composeIdentity();
  const mode = id.friends ? 'friends' : id.anon ? 'anon' : id.official ? 'official' : 'named';
  const line = $('#composeIdentity');
  if (line) {
    const text = id.friends ? `仅好友可见 · 显示昵称 ${id.name}`
      : id.anon ? '发到四校广场 · 匿名' : id.official ? '发到四校广场 · 官方身份' : `发到四校广场 · 显示昵称 ${id.name}`;
    const before = line.dataset.mode;
    line.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${COMPOSE_SCOPE_ICONS[mode]}</svg><span class="ci-text">${esc(text)}</span>`;
    line.dataset.mode = mode;
    if (before && before !== mode && motionAllowed()) {
      line.classList.remove('scope-ring');
      void line.offsetWidth; // 连着切换时让光圈重新播
      line.classList.add('scope-ring');
    }
  }
  const text = $('#composeText');
  if (text) text.placeholder = composePlaceholder();
  const button = $('#submitPostBtn');
  if (button) button.dataset.mode = mode;
  if (button && !button.disabled && button.textContent !== '重试') button.textContent = composePublishLabel();
}

// 匿名改实名会让全校看到昵称，先在开关下面问一句，不直接切
function showAnonConfirm(show) {
  const box = $('#composeAnonConfirm');
  const sw = $('#composeAnonSwitch');
  if (!box || !sw) return;
  box.hidden = !show;
  sw.setAttribute('aria-expanded', String(show));
  if (show) box.querySelector('[data-anon-confirm="keep"]')?.focus();
}

const COMPOSE_PLACEHOLDERS = {
  confess: '折一只纸飞机，写下想对 TA 说的话，或者捞人的时间地点特征...',
  lost: '详细描述物品特征、遗失或拾获时间以及联系方式...',
  market: '描述物品型号、成色与放学校门口验货方式...',
  carpool: '说明放学/周末行程安排或运动搭子要求...',
  poll: '发起一个四校同学都关心的投票话题吧...',
  study: '分享错题笔记、学习资料或求助校园问题...',
};

// ─── SHEET 1：多功能动态表单发帖中心 ───────────────────────
// anonymous：从首页「匿名」筛选点加号进来，沿用匿名的意图（有草稿也一样，匿名只会更保密）
function openComposeSheet(presetType, { anonymous = false, chemLabPayload = null } = {}) {
  if (publishingPost) return notifyToast('上一条动态正在发布，请稍候', 'blue');
  if (!requireAuth('发布校园动态', () => openComposeSheet(presetType, { anonymous, chemLabPayload }))) return;
  const me = getActiveUser();
  // 从集市「+ 出闲置」等入口进来时打开那个类型自己的草稿，其他类型的草稿原样留着
  const store = readDraftStore();
  ui.compose.ownerId = me?.id || '';
  ui.compose.pinned = false;
  ui.compose.type = presetType || store.current || 'confess';
  if (chemLabPayload && chemLabPayload.meta) {
    ui.compose.chemLabMeta = chemLabPayload.meta;
    ui.compose.draftText = chemLabPayload.text || '';
    ui.compose.draftTags = Array.isArray(chemLabPayload.tags) ? chemLabPayload.tags.join(' ') : '';
    ui.compose.mediaId = '';
    ui.compose.photos = [];
    ui.compose.restored = false;
    ui.compose.photoLost = false;
    if (anonymous) ui.compose.isAnonymous = true;
    renderComposeForm(false);
    openSheet('composeSheet');
    refreshMute();
    if (chemLabPayload.photoFile && typeof addComposePhotos === 'function') {
      addComposePhotos([chemLabPayload.photoFile]).then(() => {
        if (typeof repaintComposePhotos === 'function') repaintComposePhotos();
        $('.media-picker')?.setAttribute('hidden', '');
      }).catch(() => {});
    }
    notifyToast('已带入 3D 实验画面与配方，编辑后即可发到校园墙 🧪', 'green');
    return;
  }
  ui.compose.chemLabMeta = null;
  applyComposeDraft(loadComposeDraft(ui.compose.type), { anonymous });
  renderComposeForm(false);
  openSheet('composeSheet');
  refreshMute();
}

function renderComposeForm(preserveFields = true) {
  const form = $('#composeSheetBody');
  const extra = preserveFields
    ? Array.from(form.querySelectorAll('[id^="f_"]'), (el) => [el.id, el.type === 'checkbox' ? el.checked : el.value])
    : [];
  const oldTop = preserveFields ? form.scrollTop : 0;
  const t = ui.compose.type;
  const otherDrafts = Object.values(readDraftStore().drafts).filter((d) => d.type !== t && draftHasContent(d));
  const types = [
    { id: 'confess', icon: '💘', label: '表白' },
    { id: 'secret', icon: '🌑', label: '树洞' },
    { id: 'lost', icon: '🔍', label: '失物' },
    { id: 'market', icon: '🛍️', label: '闲置' },
    { id: 'carpool', icon: '🚗', label: '拼车' },
    { id: 'poll', icon: '📊', label: '投票' },
    { id: 'study', icon: '📚', label: '互助' },
  ];

  let extraFields = '';
  if (t === 'confess') {
    extraFields = `
        <div class="field-card field-grid">
          <div>
            <label class="field-label">表白对象 / 特征</label>
            <input class="field-input" id="f_target" placeholder="教学楼穿白卫衣同学" />
          </div>
          <div>
            <label class="field-label">心动氛围</label>
            <input class="field-input" id="f_mood" value="心跳加速" />
          </div>
        </div>
      `;
  } else if (t === 'secret') {
    extraFields = `
        <div class="field-card">
          <label class="field-label">此刻心情标签</label>
          <input class="field-input" id="f_mood" value="深夜倾诉" placeholder="需要抱抱 / 期末解压" />
        </div>
        ${renderHelpLine()}
      `;
  } else if (t === 'lost') {
    extraFields = `
        <div class="field-card">
          <div class="field-grid" style="margin-bottom: 10px;">
            <div>
              <label class="field-label">信息类型</label>
              <select class="field-input" id="f_lostKind">
                <option value="lost">寻物启事</option>
                <option value="found">拾到招领</option>
              </select>
            </div>
            <div>
              <label class="field-label">区域分类</label>
              <select class="field-input" id="f_area">
                <option value="教学楼">教学楼</option>
                <option value="操场">操场</option>
                <option value="食堂">食堂</option>
                <option value="校门口">校门口</option>
              </select>
            </div>
          </div>
          <div class="field-grid">
            <div>
              <label class="field-label">物品名称</label>
              <input class="field-input" id="f_itemName" placeholder="校园卡 / 水杯 / 耳机" />
            </div>
            <div>
              <label class="field-label">具体地点</label>
              <input class="field-input" id="f_location" placeholder="一楼走廊 / 操场看台" />
            </div>
          </div>
        </div>
      `;
  } else if (t === 'market') {
    extraFields = `
        <div class="field-card">
          <div class="field-grid" style="margin-bottom: 10px;">
            <div>
              <label class="field-label" for="f_price">出售价格 (¥)</label>
              <input class="field-input" id="f_price" type="number" min="0" step="0.01" inputmode="decimal" placeholder="免费送填 0" />
            </div>
            <div>
              <label class="field-label">原价 (可选)</label>
              <input class="field-input" id="f_origPrice" type="number" min="0" placeholder="例如 249" />
            </div>
          </div>
          <label class="price-nego-row">
            <input type="checkbox" id="f_negotiable" />
            <span>价格当面谈（不填价格，卡片上写「面议」）</span>
          </label>
          <div class="field-grid" style="margin-bottom: 10px;">
            <div>
              <label class="field-label" for="f_mcat">分类</label>
              <select class="field-input" id="f_mcat">
                <option value="数码">数码</option>
                <option value="教材">教材</option>
                <option value="代步">代步</option>
                <option value="日用">日用</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="f_condition">成色</label>
              <select class="field-input" id="f_condition">
                <option value="全新">全新</option>
                <option value="95 新">95 新</option>
                <option value="9 成新" selected>9 成新</option>
                <option value="8 成新">8 成新</option>
                <option value="有明显使用痕迹">有明显使用痕迹</option>
              </select>
            </div>
          </div>
          <div>
            <label class="field-label" for="f_campus">自提地点</label>
            <input class="field-input" id="f_campus" value="校门口 / 课间面交" />
          </div>
        </div>
      `;
  } else if (t === 'carpool') {
    extraFields = `
        <div class="field-card">
          <div class="field-grid" style="margin-bottom: 10px;">
            <div>
              <label class="field-label">出发地 / 地点</label>
              <input class="field-input" id="f_from" placeholder="子华 / 三彩 / 一初 / 四初校门口" />
            </div>
            <div>
              <label class="field-label">目的地 / 场地</label>
              <input class="field-input" id="f_to" placeholder="市区 / 体育馆" />
            </div>
          </div>
          <div class="field-grid">
            <div>
              <label class="field-label">出发时间</label>
              <input class="field-input" id="f_time" placeholder="周五放学 17:30" />
            </div>
            <div>
              <label class="field-label">费用说明</label>
              <input class="field-input" id="f_cost" value="AA 拼车" />
            </div>
          </div>
        </div>
      `;
  } else if (t === 'poll') {
    extraFields = `
        <div class="field-card" style="display:flex; flex-direction:column; gap:8px;">
          <label class="field-label" style="margin-bottom:0">投票选项（至少填写 2 项）</label>
          <input class="field-input" id="f_opt1" placeholder="选项 1（如：周末约篮球友谊赛）" />
          <input class="field-input" id="f_opt2" placeholder="选项 2（如：约羽毛球双打）" />
          <input class="field-input" id="f_opt3" placeholder="选项 3（可选）" />
        </div>
      `;
  }


  $('#composeSheetBody').innerHTML = `
      <div class="compose-type-grid">
        ${types
        .map(
          (item) => `
          <button type="button" class="compose-type-btn lg-tactile ${t === item.id ? 'active' : ''}" data-compose-type="${item.id}">
            <span style="font-size: 18px">${item.icon}</span>
            <span>${item.label}</span>
          </button>
        `
        )
        .join('')}
      </div>

      ${
      ui.compose.draftText || ui.compose.restored
        ? `<div class="draft-banner">
               <span>📝 ${composePhotos().length ? '文字和选项已自动保存；图片存不进草稿' : '已自动保存这份草稿，随时可继续编辑'}</span>
               <button type="button" id="clearDraftBtn" class="draft-clear-btn">清空这份</button>
             </div>`
        : ''
    }
      ${
      ui.compose.photoLost && !composePhotos().length
        ? `<div class="draft-banner warn" role="status"><span>上次选的图片没能存进草稿，需要的话请重新选</span></div>`
        : ''
    }
      ${
      otherDrafts.length
        ? `<div class="draft-others" role="group" aria-label="其他没写完的草稿">
               <span>还有没写完的草稿：</span>
               ${otherDrafts.map((d) => `<button type="button" class="draft-chip lg-tactile" data-compose-type="${esc(d.type)}">
                 ${esc((types.find((x) => x.id === d.type) || {}).label || '动态')} · ${esc(String(d.text || d.tags || '只填了选项').trim().slice(0, 8))}</button>`).join('')}
             </div>`
        : ''
    }

      ${
      getActiveUser() && getActiveUser().isOfficial
        ? `<div class="official-compose-banner">
               <span class="title-badge-icon lg" style="margin:0">${renderBadgeSvg('official')}</span>
               <div style="min-width:0">
                 <div style="font-size:13px;font-weight:800;color:var(--hig-text-1)">官方直发特权已激活 · 免校区分区</div>
                 <div style="font-size:11.8px;color:var(--hig-text-3);margin-top:2px">你发布的内容将自动标为「官方内容」，无单校校徽限制并在子华 × 三彩 × 一初 × 四初全域展示。</div>
               </div>
             </div>`
        : ''
    }

      ${
      ui.compose.chemLabMeta
        ? `<div class="chem-compose-banner">
               <div class="chem-compose-banner-main">
                 <div class="chem-compose-title">🧪 已附带 3D 化学实验室配方</div>
                 <div class="chem-compose-sub">${esc((ui.compose.chemLabMeta.equations && ui.compose.chemLabMeta.equations[0]) || ui.compose.chemLabMeta.metricsText || '发出后同学点卡片即可一键 3D 复现')}</div>
               </div>
               <button type="button" class="draft-clear-btn" data-clear-chem-meta="1">移除配方</button>
             </div>`
        : ''
    }

      <div class="field-card">
        <div class="compose-text-wrap">
          <div class="compose-mirror" aria-hidden="true"></div>
          <textarea class="field-textarea" id="composeText" aria-label="动态正文" aria-describedby="composeCount" placeholder="${esc(composePlaceholder())}">${esc(ui.compose.draftText || '')}</textarea>
        </div>
        <div class="compose-meter"><span class="compose-ring" aria-hidden="true"></span><span class="tabular-nums" id="composeCount"></span></div>
      </div>

      ${extraFields}

      ${renderTagField('composeTags', ui.compose.draftTags || '', '校园日常 期末冲刺')}

      <div class="field-card">
        <label class="field-label">图片（最多 ${MAX_COMPOSE_PHOTOS} 张，也可以用校园内置配图）</label>
        ${renderComposePhotos()}
        <div class="media-picker" ${composePhotos().length ? 'hidden' : ''}>
          <div class="media-thumb ${ui.compose.mediaId === '' ? 'selected' : ''}" data-pick-media="">
            <div style="height:52px;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--hig-text-3)">无配图</div>
            <span>纯文字</span>
          </div>
          ${D.MEDIA_PRESETS.map(
          (m) => `
            <div class="media-thumb ${ui.compose.mediaId === m.id ? 'selected' : ''}" data-pick-media="${m.id}">
              <img src="${esc(m.url)}" alt="${esc(m.label)}" />
              <span>${esc(m.label)}</span>
            </div>
          `
        ).join('')}
        </div>
      </div>

      <div class="field-card">
        <label class="field-label">可见范围</label>
        <div class="vis-picker-row">
          <button type="button" class="school-pick-btn lg-tactile ${ui.compose.visibility !== 'friends' ? 'active' : ''}" data-compose-vis="public">🌍 公开 · 四校广场</button>
          <button type="button" class="school-pick-btn lg-tactile ${ui.compose.visibility === 'friends' ? 'active' : ''}" data-compose-vis="friends">👥 仅好友可见</button>
        </div>
      </div>

      <div class="settings-group">
        ${
        getActiveUser() && getActiveUser().isOfficial
          ? `<div class="setting-row">
                 <div>
                   <div class="setting-label">📌 设为首页置顶官方帖</div>
                   <div class="setting-sub">开启后将固定置顶在全校广场最上方</div>
                 </div>
                 <button type="button" class="ios-switch ${ui.compose.pinned ? 'on' : ''}" id="composePinSwitch" aria-label="置顶官方帖"></button>
               </div>`
          : ''
      }
        <div class="setting-row">
          <div>
            <div class="setting-label">开启匿名隐身发布</div>
            <div class="setting-sub">${ui.compose.visibility === 'friends' ? '仅好友可见的帖子会显示你的昵称，不能匿名；想匿名请选「公开 · 四校广场」'
              : ['market', 'lost', 'carpool'].includes(t) ? '其他同学看到「匿名同学」，但没法私信你，只能在评论区留言联系'
                : '其他同学将看到「匿名同学」，姓名和班级不会展示'}</div>
          </div>
          <button type="button" class="ios-switch ${ui.compose.isAnonymous && ui.compose.visibility !== 'friends' ? 'on' : ''}" id="composeAnonSwitch"
            role="switch" aria-label="匿名发布" aria-checked="${ui.compose.isAnonymous && ui.compose.visibility !== 'friends'}"
            aria-controls="composeAnonConfirm" aria-expanded="false"
            ${ui.compose.visibility === 'friends' ? 'disabled' : ''}></button>
        </div>
        <div class="anon-confirm" id="composeAnonConfirm" role="group" aria-labelledby="composeAnonConfirmText" hidden>
          <p id="composeAnonConfirmText">改成实名后，四校广场上的同学都会看到你的昵称「${esc(getActiveUser()?.name || '同学')}」。</p>
          <div class="anon-confirm-actions">
            <button type="button" class="anon-confirm-btn lg-tactile" data-anon-confirm="keep">保持匿名</button>
            <button type="button" class="anon-confirm-btn reveal lg-tactile" data-anon-confirm="reveal">改成实名</button>
          </div>
        </div>
        ${ui.compose.visibility === 'public' && t !== 'secret' ? `
        <div class="setting-row" id="composeAiReplyRow" hidden>
          <div>
            <div class="setting-label">允许蓝色大肥鱼助答</div>
            <div class="setting-sub" id="composeAiReplyHint" aria-live="polite"></div>
          </div>
          <button type="button" class="ios-switch ${ui.compose.allowAiReply !== false ? 'on' : ''}" id="composeAiReplySwitch"
            role="switch" aria-label="允许蓝色大肥鱼 AI 评论助答" aria-describedby="composeAiReplyHint"
            aria-checked="${ui.compose.allowAiReply !== false}"></button>
        </div>` : ''}
      </div>
    `;
  // 重画时留住表单里的字段；打开或切换到一份草稿时，填回草稿里存的字段
  const restore = preserveFields ? extra : Object.entries(ui.compose.draftFields || {});
  ui.compose.draftFields = {};
  for (const [id, value] of restore) {
    const field = document.getElementById(id);
    if (!field) continue;
    if (field.type === 'checkbox') field.checked = value;
    else field.value = value;
  }
  syncPriceNegotiable();
  form.scrollTop = oldTop;
  updateComposeMeter();
  setComposeProgress();
  syncComposeIdentity();
}

function updateComposeMeter() {
  const input = $('#composeText');
  const limit = Mod?.CONTENT_LIMIT || 800;
  const length = input.value.trim().length;
  const room = limit - length;
  const meter = $('.compose-meter');
  meter.style.setProperty('--filled', `${Math.min(100, length / limit * 100)}%`);
  meter.classList.toggle('near', room >= 0 && room <= 80);
  meter.classList.toggle('over', room < 0);
  input.setAttribute('aria-invalid', String(room < 0));
  $('#composeCount').textContent = room < 0 ? `已超出 ${-room} 字，删掉标红的部分`
    : room <= 80 ? `还可输入 ${room} 字` : `${length} / ${limit}`;
  markComposeOverflow(input, limit, room);
}

// ─── 话题标签：输入后按空格、逗号或回车变成一个个小标签，点 ✕ 删，最多 4 个 ───────
// 真正提交的还是隐藏输入框 #composeTags / #editPostTags 里用空格连起来的字符串，
// 草稿、发布、编辑保存都照旧读它；没敲空格的那段也算进去，不会丢
const TAG_LIMIT = 4;
const TAG_SPLIT = /[\s,，#＃]+/;

function parseTagText(raw) {
  const seen = new Set();
  return String(raw || '')
    .split(TAG_SPLIT)
    .map((t) => t.trim().slice(0, 20))
    .filter((t) => {
      const key = t.toLowerCase();
      if (!t || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function tagTokenHtml(tag) {
  return `<span class="tag-token" data-tag="${esc(tag)}">#${esc(tag)}<button type="button" class="tag-token-x" data-remove-tag aria-label="删除标签 ${esc(tag)}"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button></span>`;
}

function renderTagField(hiddenId, value, placeholder) {
  const tags = parseTagText(value).slice(0, TAG_LIMIT);
  return `
      <div class="field-card">
        <label class="field-label" for="${hiddenId}Input">话题标签</label>
        <div class="tag-field" data-tag-field="${hiddenId}" data-placeholder="${esc(placeholder)}">
          ${tags.map(tagTokenHtml).join('')}
          <input class="tag-field-input" id="${hiddenId}Input" enterkeyhint="done" autocomplete="off" aria-describedby="${hiddenId}Hint" placeholder="${tags.length ? (tags.length >= TAG_LIMIT ? '' : '再加一个') : esc(placeholder)}" />
          <input type="hidden" id="${hiddenId}" value="${esc(tags.join(' '))}" />
        </div>
        <div class="tag-field-hint" id="${hiddenId}Hint"><span>按空格或回车加成标签，最多 ${TAG_LIMIT} 个</span><span class="tabular-nums" data-tag-count>${tags.length}/${TAG_LIMIT}</span></div>
      </div>`;
}

function tagFieldTags(field) {
  return [...field.querySelectorAll('.tag-token')].map((el) => el.dataset.tag);
}

// 把小标签和输入框里还没敲空格的那段写回隐藏输入框，并更新计数和占位提示
function syncTagField(field, { over = false } = {}) {
  const tags = tagFieldTags(field);
  const input = field.querySelector('.tag-field-input');
  const hidden = field.querySelector('input[type=hidden]');
  const pending = tags.length < TAG_LIMIT ? parseTagText(input.value).filter((t) => !tags.some((x) => x.toLowerCase() === t.toLowerCase())) : [];
  hidden.value = [...tags, ...pending].slice(0, TAG_LIMIT).join(' ');
  input.placeholder = tags.length >= TAG_LIMIT ? '' : tags.length ? '再加一个' : field.dataset.placeholder || '';
  const count = field.parentElement.querySelector('[data-tag-count]');
  if (count) {
    count.textContent = over ? `最多 ${TAG_LIMIT} 个` : `${tags.length}/${TAG_LIMIT}`;
    count.classList.toggle('over', over);
  }
  // 发帖页靠 input 事件存草稿
  hidden.dispatchEvent(new Event('input', { bubbles: true }));
}

// 把文字变成小标签；最后一段（还在打的）留在输入框里，除非 all = true
function commitTagText(field, all = false) {
  const input = field.querySelector('.tag-field-input');
  const raw = input.value;
  const endsWithSep = TAG_SPLIT.test(raw.slice(-1));
  const parts = raw.split(TAG_SPLIT);
  const rest = all || endsWithSep ? '' : parts.pop();
  let over = false;
  const tags = tagFieldTags(field);
  for (const part of parseTagText(parts.join(' '))) {
    if (tags.some((t) => t.toLowerCase() === part.toLowerCase())) continue;
    if (tags.length >= TAG_LIMIT) {
      over = true;
      continue;
    }
    tags.push(part);
    input.insertAdjacentHTML('beforebegin', tagTokenHtml(part));
    const added = input.previousElementSibling;
    if (motionAllowed()) added.animate([{ transform: 'scale(.82)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.3,1.4,.5,1)' });
  }
  input.value = over ? '' : rest;
  if (over) shakeElement(field.parentElement.querySelector('[data-tag-count]'));
  syncTagField(field, { over });
}

function removeTagToken(token) {
  const field = token.closest('[data-tag-field]');
  token.remove();
  syncTagField(field);
  field.querySelector('.tag-field-input').focus();
}

function bindTagFields() {
  document.addEventListener('keydown', (e) => {
    const input = e.target.closest?.('.tag-field-input');
    if (!input || e.isComposing || e.keyCode === 229) return;
    const field = input.closest('[data-tag-field]');
    if (e.key === 'Enter' || e.key === ',' || e.key === '，' || (e.key === ' ' && input.value.trim())) {
      e.preventDefault();
      commitTagText(field, true);
    } else if (e.key === 'Backspace' && !input.value) {
      const last = field.querySelector('.tag-token:last-of-type');
      if (last) {
        e.preventDefault();
        removeTagToken(last);
      }
    }
  });
  const onType = (e) => {
    const input = e.target.closest?.('.tag-field-input');
    if (!input || e.isComposing) return;
    const field = input.closest('[data-tag-field]');
    if (TAG_SPLIT.test(input.value)) commitTagText(field);
    else syncTagField(field);
  };
  document.addEventListener('input', onType);
  document.addEventListener('compositionend', onType);
  document.addEventListener('focusout', (e) => {
    const input = e.target.closest?.('.tag-field-input');
    if (input && input.value.trim()) commitTagText(input.closest('[data-tag-field]'), true);
  });
  document.addEventListener('click', (e) => {
    const x = e.target.closest('[data-remove-tag]');
    if (x) {
      fx('tap');
      removeTagToken(x.closest('.tag-token'));
      return;
    }
    const field = e.target.closest('[data-tag-field]');
    if (field && !e.target.closest('.tag-field-input')) field.querySelector('.tag-field-input').focus();
  });
}

function setComposeProgress(label = '', percent = null, failed = false) {
  const banner = $('#composeProgress');
  const bar = $('#composeProgressBar');
  const button = $('#submitPostBtn');
  banner.hidden = !label;
  delete banner.dataset.stage;
  banner.classList.toggle('failed', failed);
  $('#composeProgressLabel').textContent = label;
  bar.hidden = failed;
  if (percent == null) bar.removeAttribute('value');
  else bar.value = percent;
  button.disabled = Boolean(label && !failed) || Boolean(currentMute());
  button.textContent = failed ? '重试' : label ? '处理中' : composePublishLabel();
}

function showUploadProgress(loaded, total) {
  const percent = Math.floor(100 * loaded / total);
  setComposeProgress(percent < 100 ? `正在上传图片 · ${percent}%` : '图片已传输，等待确认', percent);
  // 上传中云朵里的箭头往上飘，传完云朵填满、打勾（motion-pack.js 的样式）
  $('#composeProgress').dataset.stage = percent < 100 ? 'up' : 'done';
}

let publishingPost = false;
let pendingPostUpload = null;
async function submitNewPost() {
  if (publishingPost || blockedByMute('composeSheet') || $('#submitPostBtn').disabled) return;
  const content = ($('#composeText') && $('#composeText').value || '').trim();
  const modCheck = Mod ? Mod.checkContent(content) : { ok: Boolean(content), reason: '请先输入要发布的内容' };
  if (!modCheck.ok) {
    notifyToast(modCheck.reason, 'orange');
    return;
  }

  const t = ui.compose.type;
  const typeLabel = composeTypeLabel();
  const rawTags = ($('#composeTags') && $('#composeTags').value || '').trim();
  const tags = rawTags ? rawTags.split(/[\s,#，]+/).filter(Boolean).slice(0, 4) : [typeLabel];

  const meta = {};
  if (t === 'confess') {
    meta.target = ($('#f_target')?.value || '').trim() || '校园里闪闪发光的你';
    meta.mood = ($('#f_mood')?.value || '').trim() || '心动瞬间';
  } else if (t === 'secret') {
    meta.mood = ($('#f_mood')?.value || '').trim() || (composeIdentity().anon ? '匿名倾诉' : '树洞倾诉');
    meta.hugs = 1;
    meta.hugged = false;
  } else if (t === 'lost') {
    meta.lostKind = $('#f_lostKind')?.value || 'lost';
    meta.area = $('#f_area')?.value || '教学楼';
    meta.itemName = ($('#f_itemName')?.value || '').trim() || '校园物品';
    meta.location = ($('#f_location')?.value || '').trim() || '校内';
    meta.resolved = false;
  } else if (t === 'market') {
    // 0 元就是免费送；没填价格要么填上，要么勾「价格当面谈」，不再替用户填 50
    const priceInput = $('#f_price');
    const rawPrice = String(priceInput?.value ?? '').trim();
    if ($('#f_negotiable')?.checked) {
      meta.price = null;
      meta.priceMode = 'negotiable';
    } else if (!rawPrice) {
      showFieldError(priceInput, priceInput?.validity?.badInput
        ? '价格只能填数字，免费送填 0'
        : '先填出售价格：免费送填 0，想当面谈就勾下面的「价格当面谈」');
      priceInput?.focus();
      return;
    } else {
      const price = Number(rawPrice);
      if (!Number.isFinite(price) || price < 0) {
        showFieldError(priceInput, '价格只能填 0 或正数，免费送填 0');
        priceInput?.focus();
        return;
      }
      meta.price = Math.round(price * 100) / 100;
      if (meta.price === 0) meta.priceMode = 'free';
    }
    meta.originalPrice = Number($('#f_origPrice')?.value) || 0;
    meta.category = $('#f_mcat')?.value || '数码';
    meta.condition = $('#f_condition')?.value || '9 成新';
    meta.campus = ($('#f_campus')?.value || '').trim() || '校内自提';
    meta.sold = false;
  } else if (t === 'carpool') {
    meta.carpoolKind = '拼车出行';
    meta.from = ($('#f_from')?.value || '').trim() || '校门口';
    meta.to = ($('#f_to')?.value || '').trim() || '市区';
    meta.departTime = ($('#f_time')?.value || '').trim() || '本周末';
    meta.cost = ($('#f_cost')?.value || '').trim() || 'AA 拼车';
    meta.totalSeats = 4;
    meta.takenSeats = 1;
    meta.joined = true;
  } else if (t === 'poll') {
    const opts = [$('#f_opt1')?.value, $('#f_opt2')?.value, $('#f_opt3')?.value]
      .map((v) => (v || '').trim())
      .filter(Boolean);
    if (opts.length < 2) {
      notifyToast('投票至少需要填写 2 个选项', 'orange');
      return;
    }
    meta.endsIn = '剩 3 天';
    meta.votedOptionId = null;
    meta.options = opts.map((label, idx) => ({ id: `opt_${idx + 1}`, label, votes: 0 }));
  }

  // 保留表单，等云端确认后再清除草稿。
  const tempId = `post_${Date.now()}`;
  const photos = composePhotos();
  let initialMedia = [];
  if (photos.length) {
    initialMedia = photos.map((p) => p.dataUrl);
  } else if (ui.compose.mediaId && D.MEDIA_MAP[ui.compose.mediaId]) {
    initialMedia = [D.MEDIA_MAP[ui.compose.mediaId]];
  }

  const me = getActiveUser();
  if (!me) {
    // 登录失效：登录后退回发帖页，写好的内容都在，再点一次发布才发出
    openAuthSheet('login', { resume: { label: '发布校园动态', run: null } });
    notifyToast('请先登录校园账号后再发布', 'blue');
    return;
  }
  if (ui.compose.ownerId !== me.id) {
    closeAllSheets();
    notifyToast('账号已切换，请重新打开发帖页', 'orange');
    return;
  }
  if (ui.compose.chemLabMeta) {
    meta.chemLab = ui.compose.chemLabMeta;
  }
  const isFriendsOnly = ui.compose.visibility === 'friends';
  if (isFriendsOnly) meta.visibility = 'friends';
  const isAnon = isFriendsOnly ? false : ui.compose.isAnonymous;
  if (!isFriendsOnly && !isAnon && t !== 'secret' && ui.compose.allowAiReply === false) {
    meta.aiReplies = false;
  }
  const publishAsOfficial = Boolean(me.isOfficial && !isAnon);
  if (publishAsOfficial) {
    meta.isOfficial = true;
    meta.equippedTitle = me.equippedTitle || 'official';
    if (me.avatarUrl) meta.avatarUrl = me.avatarUrl;
    if (ui.compose.pinned) meta.pinned = true;
  }
  const newPost = {
    id: tempId,
    type: t,
    authorId: me.id,
    author: isAnon ? '匿名同学' : me.name,
    college: isAnon ? '已认证 · 匿名' : publishAsOfficial ? '纸飞机官方' : me.college,
    avatarBg: isAnon ? '#AF52DE' : me.avatarBg,
    avatarText: isAnon ? '匿' : me.avatarText,
    isAnonymous: isAnon,
    createdAt: Date.now(),
    content,
    tags,
    media: initialMedia,
    meta,
    likes: 0,
    liked: false,
    bookmarked: false,
    comments: [],
  };
  // 图片用各自的编号算：顺序变了、删了加了都算另一次发布
  const submissionKey = JSON.stringify({ ...newPost, id: null, createdAt: null, media: photos.length ? photos.map((p) => p.key) : initialMedia });
  const isRetry = pendingPostUpload?.owner === me.id && pendingPostUpload.key === submissionKey;
  if (Mod && !isRetry) {
    const rate = Mod.checkRateLimit('post', 4000);
    if (!rate.ok) return notifyToast(rate.reason, 'orange');
  }
  if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) {
    publishingPost = true;
    const form = $('#composeSheetBody');
    form.setAttribute('aria-busy', 'true');
    form.inert = true;
    const fields = Array.from(form.querySelectorAll('input:enabled, textarea:enabled, button:enabled, select:enabled'));
    fields.forEach((el) => { el.disabled = true; });
    try {
      const privateMedia = isAnon || isFriendsOnly;
      if (!isRetry) {
        pendingPostUpload = { owner: me.id, key: submissionKey, id: Cloud.mutationId(), fileId: Cloud.mutationId() };
      }
      const upload = pendingPostUpload;
      if (photos.length) {
        // 一张一张传，每张有自己的进度；传过的重试时跳过
        upload.photoMedia = await uploadComposePhotos(upload, privateMedia, (label, percent, fileDone) => {
          if (pendingPostUpload !== upload) return;
          setComposeProgress(label, percent);
          // 云朵动效：传输中箭头往上飘，这一张传完打勾（motion-pack.js）
          $('#composeProgress').dataset.stage = fileDone ? 'done' : 'up';
        });
        if (getActiveUser()?.id !== me.id || pendingPostUpload !== upload) return;
      } else if (initialMedia[0] && !upload.media) setComposeProgress('正在上传图片');
      if (privateMedia && !photos.length && !upload.media && initialMedia[0]) {
        const preset = await (await fetch(initialMedia[0])).blob();
        const compressed = await Mod.compressImageFile(preset);
        if (getActiveUser()?.id !== me.id) return;
        upload.media = await Cloud.uploadPrivatePostImage(compressed.blob, upload.id, upload.fileId, showUploadProgress);
      }
      if (getActiveUser()?.id !== me.id || pendingPostUpload !== upload) return;
      setComposeProgress(upload.media || upload.photoMedia ? '图片已就绪，正在发布动态' : '正在发布动态');
      const saved = await Cloud.createPost({
        ...newPost,
        media: upload.photoMedia || (upload.media ? [upload.media] : privateMedia ? [] : initialMedia),
      }, upload.id);
      if (getActiveUser()?.id !== me.id || pendingPostUpload !== upload) return;
      pendingPostUpload = null;
      newPost.id = saved.id;
      if (!privateMedia && upload.photoMedia) newPost.media = upload.photoMedia;
      if (!privateMedia && upload.media) newPost.media = [upload.media];
    } catch (error) {
      if (getActiveUser()?.id !== me.id) return;
      saveComposeDraft();
      if (isMuteError(error)) {
        setComposeProgress();
        refreshMute(true);
        notifyToast(`没发出去，草稿已保留：${error.message}`, 'orange');
        return;
      }
      const allUp = pendingPostUpload?.media || (photos.length && photos.every((p) => p.media));
      // 原因直接写在发帖页的进度条里，不再另弹提示条
      setComposeProgress(
        allUp
          ? `没发出去：${error.message}。图片已上传，点「重试」直接发布`
          : `没发出去：${error.message}。内容都还在，点「重试」再发一次（已传的图片不用重传）`,
        null,
        true
      );
      shakeElement($('#submitPostBtn'));
      fx('warn');
      return;
    } finally {
      publishingPost = false;
      form.inert = false;
      form.removeAttribute('aria-busy');
      fields.forEach((el) => { el.disabled = false; });
      if (!$('#composeProgress').classList.contains('failed')) setComposeProgress();
    }
  }
  ui.compose.pinned = false;
  ui.compose.chemLabMeta = null;

  if (!appState.posts.some((post) => post.id === newPost.id)) appState.posts.unshift(newPost);
  clearComposeDraft(t);
  ui.compose.draftText = '';
  ui.compose.draftTags = '';
  ui.compose.restored = false;
  ui.compose.photoLost = false;
  ui.compose.photos = [];
  save();
  const doneText = isFriendsOnly ? `已发给好友：「${typeLabel}」，好友会看到你的昵称`
    : isAnon ? `已匿名发布到「${typeLabel}」` : `已发布到「${typeLabel}」`;
  if (ui.activeSheet !== 'composeSheet') {
    refreshCurrentTab();
    notifyToast(doneText, 'green');
    if (!IN_SHOWCASE) syncFromCloud(true);
    return;
  }
  // 纸飞机从「发布」键起飞，要在面板收起前取到按钮位置
  flyPaperPlane($('#submitPostBtn'));
  closeAllSheets();

  ui.feedCategory = 'all';
  ui.feedSort = 'latest';
  document.querySelectorAll('#sortPills .sort-pill').forEach((b) => {
    b.classList.toggle('active', b.dataset.sort === 'latest');
  });
  // 新帖被当前学校筛选挡住（比如在「三彩」里发了不带校名的匿名帖）：切回全部学校，免得以为没发出去
  let schoolReset = false;
  if (ui.feedSchool !== 'all' && !matchesFeedSchool(newPost, ui.feedSchool)) {
    ui.feedSchool = 'all';
    $('#schoolFilterRow')?.querySelectorAll('.school-filter-chip')
      .forEach((b) => b.classList.toggle('active', b.dataset.schoolFilter === 'all'));
    schoolReset = true;
  }
  renderPulseAndCategories();
  switchTab('feed');
  fx('send');
  notifyToast(schoolReset ? `${doneText}。这条没写校名，已切回「全部学校」` : doneText, 'green');
  revealNewPost(newPost.id);

  if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) syncFromCloud(true);
}

// 发布后把新帖滚到眼前并描一圈边，一眼找到刚发的那条
function revealNewPost(postId) {
  requestAnimationFrame(() => {
    const card = document.querySelector(`#feedList .post-card[data-post-id="${CSS.escape(String(postId))}"]`);
    if (!card) return;
    card.scrollIntoView({ block: 'nearest', behavior: motionAllowed() ? 'smooth' : 'auto' });
    card.classList.add('just-posted');
    setTimeout(() => card.classList.remove('just-posted'), 2400);
  });
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：切换发帖类型、选图、移除已上传图片。返回 true 表示已处理。
function handleComposeMediaClick(e) {
  const cType = e.target.closest('[data-compose-type]');
  if (cType) {
    const prevType = ui.compose.type;
    const next = cType.dataset.composeType;
    if (next === prevType) return true;
    ui.compose.draftText = ($('#composeText') && $('#composeText').value) || '';
    ui.compose.draftTags = ($('#composeTags') && $('#composeTags').value) || '';
    saveComposeDraft(); // 先把当前类型这份存好
    const saved = loadComposeDraft(next);
    ui.compose.type = next;
    if (saved) {
      // 那个类型有没写完的草稿：切回那一份
      applyComposeDraft(saved);
    } else {
      // 没有：原来那份只有正文和标签，算「换了个类型」，正文带过去、不留重复草稿；
      // 原来那份已经填了选项、价格等，算另起一份，它留在「还有没写完的草稿」里，新类型从空白开始
      const prev = loadComposeDraft(prevType);
      if (prev && Object.keys(prev.fields || {}).length) {
        ui.compose.draftText = '';
        ui.compose.draftTags = '';
      } else if (prev) {
        clearComposeDraft(prevType);
      }
      ui.compose.draftFields = {};
      ui.compose.restored = false;
      if (next === 'secret') ui.compose.isAnonymous = true;
    }
    renderComposeForm(false);
    saveComposeDraft();
    return true;
  }

  if (e.target.closest('[data-clear-chem-meta]')) {
    ui.compose.chemLabMeta = null;
    e.target.closest('.chem-compose-banner')?.remove();
    notifyToast('已移除附带的 3D 实验配方', 'blue');
    return true;
  }

  const mThumb = e.target.closest('[data-pick-media]');
  if (mThumb) {
    ui.compose.mediaId = mThumb.dataset.pickMedia;
    ui.compose.photoLost = false;
    renderComposeForm();
    saveComposeDraft();
    return true;
  }

  const removeBtn = e.target.closest('[data-remove-photo]');
  if (removeBtn) {
    if (publishingPost) return true;
    const at = removeComposePhoto(removeBtn.dataset.removePhoto);
    ui.compose.photoLost = false;
    renderComposeForm();
    saveComposeDraft();
    // 焦点落到原来位置的下一张（没有就落到「加图」）
    const next = document.querySelectorAll('#composePhotoGrid .photo-tile')[at] || document.querySelector('#composePhotoGrid .photo-add');
    next?.focus({ preventScroll: true });
    const hint = document.querySelector('#composePhotoHint');
    if (hint) hint.textContent = `已删除第 ${at + 1} 张，还剩 ${composePhotos().length} 张`;
    return true;
  }
  return false;
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：发帖置顶 / 匿名开关。返回 true 表示已处理。
function handleComposeSwitchClick(e) {
  if (e.target.closest('#composeAiReplySwitch')) {
    ui.compose.allowAiReply = !ui.compose.allowAiReply;
    const sw = $('#composeAiReplySwitch');
    sw.classList.toggle('on', ui.compose.allowAiReply);
    sw.setAttribute('aria-checked', String(ui.compose.allowAiReply));
    syncComposeAiNotice();
    saveComposeDraft();
    fx('switch');
    return true;
  }

  if (e.target.closest('#composePinSwitch')) {
    ui.compose.pinned = !ui.compose.pinned;
    $('#composePinSwitch').classList.toggle('on', ui.compose.pinned);
    fx('switch');
    return true;
  }

  if (e.target.closest('#composeAnonSwitch')) {
    if (ui.compose.visibility === 'friends') return true;
    if (ui.compose.isAnonymous) {
      // 再点一次开关等于「保持匿名」
      showAnonConfirm($('#composeAnonConfirm')?.hidden !== false);
      return true;
    }
    setComposeAnonymous(true);
    return true;
  }

  const anonChoice = e.target.closest('[data-anon-confirm]');
  if (anonChoice) {
    const reveal = anonChoice.dataset.anonConfirm === 'reveal';
    showAnonConfirm(false);
    if (reveal) setComposeAnonymous(false);
    $('#composeAnonSwitch')?.focus();
    return true;
  }
  return false;
}

// 勾了「价格当面谈」就不用再填价格：价格框变灰、提示写「面议」
function syncPriceNegotiable() {
  const box = $('#f_negotiable');
  const price = $('#f_price');
  if (!box || !price) return;
  price.disabled = box.checked;
  price.placeholder = box.checked ? '面议，不用填' : '免费送填 0';
}

function setComposeAnonymous(on) {
  ui.compose.isAnonymous = on;
  const sw = $('#composeAnonSwitch');
  sw.classList.toggle('on', on);
  sw.setAttribute('aria-checked', String(on));
  saveComposeDraft();
  syncComposeIdentity();
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：发帖可见范围。返回 true 表示已处理。
function handleComposeVisibilityClick(e) {
  const composeVisBtn = e.target.closest('[data-compose-vis]');
  if (composeVisBtn) {
    ui.compose.visibility = composeVisBtn.dataset.composeVis;
    saveComposeDraft();
    ui.compose.draftText = ($('#composeText') && $('#composeText').value) || '';
    ui.compose.draftTags = ($('#composeTags') && $('#composeTags').value) || '';
    renderComposeForm();
    return true;
  }
  return false;
}
