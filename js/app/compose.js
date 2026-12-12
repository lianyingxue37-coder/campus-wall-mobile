/**
 * 纸飞机校园墙（子华 × 三彩）· 主应用 · 发帖：草稿、动态表单与提交
 * 发帖草稿自动保存、多类型发帖表单、图片选择、匿名 / 置顶 / 可见范围、提交发帖。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

const COMPOSE_DRAFT_KEY = 'campus_wall_compose_draft_v1';

function loadComposeDraft() {
  try {
    const raw = JSON.parse(localStorage.getItem(COMPOSE_DRAFT_KEY) || 'null');
    return raw && (raw.text || raw.tags) ? raw : null;
  } catch {
    return null;
  }
}

function saveComposeDraft() {
  if (IN_SHOWCASE) return;
  try {
    const text = ($('#composeText') && $('#composeText').value) || ui.compose.draftText || '';
    const tags = ($('#composeTags') && $('#composeTags').value) || ui.compose.draftTags || '';
    if (!text.trim() && !tags.trim()) {
      localStorage.removeItem(COMPOSE_DRAFT_KEY);
      return;
    }
    localStorage.setItem(
      COMPOSE_DRAFT_KEY,
      JSON.stringify({ type: ui.compose.type, visibility: ui.compose.visibility, text, tags, savedAt: Date.now() })
    );
  } catch {}
}

function clearComposeDraft() {
  try {
    localStorage.removeItem(COMPOSE_DRAFT_KEY);
  } catch {}
}

// ─── SHEET 1：多功能动态表单发帖中心 ───────────────────────
function openComposeSheet(presetType) {
  if (!requireAuth('发布校园动态')) return;
  const me = getActiveUser();
  const savedDraft = !presetType && !IN_SHOWCASE ? loadComposeDraft() : null;
  ui.compose.type = presetType || (savedDraft && savedDraft.type) || 'confess';
  ui.compose.visibility = (savedDraft && savedDraft.visibility) || 'public';
  ui.compose.isAnonymous = ui.compose.visibility === 'friends' ? false : ui.compose.type === 'secret' ? true : Boolean(me && me.defaultAnon);
  ui.compose.mediaId = '';
  ui.compose.uploadedPhoto = null;
  ui.compose.draftText = (savedDraft && savedDraft.text) || '';
  ui.compose.draftTags = (savedDraft && savedDraft.tags) || '';
  renderComposeForm();
  openSheet('composeSheet');
}

function renderComposeForm() {
  const t = ui.compose.type;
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
              <label class="field-label">出售价格 (¥)</label>
              <input class="field-input" id="f_price" type="number" min="0" placeholder="例如 99" />
            </div>
            <div>
              <label class="field-label">原价 (可选)</label>
              <input class="field-input" id="f_origPrice" type="number" min="0" placeholder="例如 249" />
            </div>
          </div>
          <div class="field-grid">
            <div>
              <label class="field-label">分类与成色</label>
              <select class="field-input" id="f_mcat">
                <option value="数码">数码 · 95新</option>
                <option value="教材">教材 · 9成新</option>
                <option value="代步">代步 · 良好</option>
                <option value="日用">日用 · 全新</option>
              </select>
            </div>
            <div>
              <label class="field-label">自提地点</label>
              <input class="field-input" id="f_campus" value="校门口 / 课间面交" />
            </div>
          </div>
        </div>
      `;
  } else if (t === 'carpool') {
    extraFields = `
        <div class="field-card">
          <div class="field-grid" style="margin-bottom: 10px;">
            <div>
              <label class="field-label">出发地 / 地点</label>
              <input class="field-input" id="f_from" placeholder="子华 / 三彩校门口" />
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

  const placeholders = {
    confess: '折一只纸飞机，写下想对 TA 说的话，或者捞人的时间地点特征...',
    secret: '写下想说的话，其他同学会看到「匿名同学」。',
    lost: '详细描述物品特征、遗失或拾获时间以及联系方式...',
    market: '描述物品型号、成色与放学校门口验货方式...',
    carpool: '说明放学/周末行程安排或运动搭子要求...',
    poll: '发起一个子华 × 三彩同学都关心的投票话题吧...',
    study: '分享错题笔记、学习资料或求助校园问题...',
  };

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
      ui.compose.draftText
        ? `<div class="draft-banner">
               <span>📝 已自动保存草稿，随时可继续编辑</span>
               <button type="button" id="clearDraftBtn" style="border:none;background:transparent;color:var(--hig-blue);font-weight:700;cursor:pointer">清空</button>
             </div>`
        : ''
    }

      ${
      getActiveUser() && getActiveUser().isOfficial
        ? `<div class="official-compose-banner">
               <span class="title-badge-icon lg" style="margin:0">${ENTITLEMENT_CATALOG.official.svg}</span>
               <div style="min-width:0">
                 <div style="font-size:13px;font-weight:800;color:var(--hig-text-1)">官方直发特权已激活 · 免校区分区</div>
                 <div style="font-size:11.8px;color:var(--hig-text-3);margin-top:2px">你发布的内容将自动标为「官方内容」，无单校校徽限制并在子华 × 三彩双校全域展示。</div>
               </div>
             </div>`
        : ''
    }

      <div class="field-card">
        <textarea class="field-textarea" id="composeText" placeholder="${placeholders[t] || '分享此刻的校园新鲜事...'}">${esc(ui.compose.draftText || '')}</textarea>
      </div>

      ${extraFields}

      <div class="field-card">
        <label class="field-label">话题标签（空格分隔）</label>
        <input class="field-input" id="composeTags" value="${esc(ui.compose.draftTags || '')}" placeholder="校园日常 期末冲刺" />
      </div>

      <div class="field-card">
        <label class="field-label">附加图片（支持手机相册真图压缩上传或校园内置配图）</label>
        <div class="upload-photo-row">
          <label class="upload-photo-btn lg-tactile" for="composeFileInput">
            <span>📷 从相册选图 / 拍照</span>
            <input type="file" id="composeFileInput" accept="image/*" hidden />
          </label>
          <span style="font-size:11.5px;color:var(--hig-text-3)">自动压缩 ≤ 1200px</span>
        </div>
        ${
        ui.compose.uploadedPhoto
          ? `<div class="uploaded-preview">
                 <img src="${ui.compose.uploadedPhoto.dataUrl}" alt="已选实拍图" />
                 <div class="uploaded-preview-bar">
                   <span class="tabular-nums">实拍原图已压缩 · ${ui.compose.uploadedPhoto.sizeKB} KB</span>
                   <button type="button" id="removeUploadedPhotoBtn" style="border:none;background:transparent;color:#ff453a;font-weight:700;cursor:pointer">移除 ✕</button>
                 </div>
               </div>`
          : ''
      }
        <div class="media-picker">
          <div class="media-thumb ${!ui.compose.uploadedPhoto && ui.compose.mediaId === '' ? 'selected' : ''}" data-pick-media="">
            <div style="height:52px;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--hig-text-3)">无配图</div>
            <span>纯文字</span>
          </div>
          ${D.MEDIA_PRESETS.map(
          (m) => `
            <div class="media-thumb ${!ui.compose.uploadedPhoto && ui.compose.mediaId === m.id ? 'selected' : ''}" data-pick-media="${m.id}">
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
          <button type="button" class="school-pick-btn lg-tactile ${ui.compose.visibility !== 'friends' ? 'active' : ''}" data-compose-vis="public">🌍 公开 · 双校广场</button>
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
            <div class="setting-sub">${ui.compose.visibility === 'friends' ? '好友圈动态自动实名展示给好友' : '其他同学将看到「匿名同学」，姓名和班级不会展示'}</div>
          </div>
          <button type="button" class="ios-switch ${ui.compose.isAnonymous && ui.compose.visibility !== 'friends' ? 'on' : ''}" id="composeAnonSwitch" aria-label="匿名发布"></button>
        </div>
      </div>
    `;
}

let publishingPost = false;
let pendingPostUpload = null;
async function submitNewPost() {
  if (publishingPost) return;
  const content = ($('#composeText') && $('#composeText').value || '').trim();
  const modCheck = Mod ? Mod.checkContent(content) : { ok: Boolean(content), reason: '请先输入要发布的内容' };
  if (!modCheck.ok) {
    notifyToast(modCheck.reason, 'orange');
    return;
  }

  const t = ui.compose.type;
  const rawTags = ($('#composeTags') && $('#composeTags').value || '').trim();
  const tags = rawTags ? rawTags.split(/[\s,#，]+/).filter(Boolean).slice(0, 4) : [TYPE_LABELS[t]];

  const meta = {};
  if (t === 'confess') {
    meta.target = ($('#f_target')?.value || '').trim() || '校园里闪闪发光的你';
    meta.mood = ($('#f_mood')?.value || '').trim() || '心动瞬间';
  } else if (t === 'secret') {
    meta.mood = ($('#f_mood')?.value || '').trim() || '匿名倾诉';
    meta.hugs = 1;
    meta.hugged = false;
  } else if (t === 'lost') {
    meta.lostKind = $('#f_lostKind')?.value || 'lost';
    meta.area = $('#f_area')?.value || '教学楼';
    meta.itemName = ($('#f_itemName')?.value || '').trim() || '校园物品';
    meta.location = ($('#f_location')?.value || '').trim() || '校内';
    meta.resolved = false;
  } else if (t === 'market') {
    meta.price = Number($('#f_price')?.value) || 50;
    meta.originalPrice = Number($('#f_origPrice')?.value) || 0;
    const catVal = $('#f_mcat')?.value || '数码';
    meta.category = catVal;
    meta.condition = catVal === '日用' ? '全新' : '95 新';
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
  const uploadedPhotoRef = ui.compose.uploadedPhoto;
  let initialMedia = [];
  if (uploadedPhotoRef) {
    initialMedia = [uploadedPhotoRef.dataUrl];
  } else if (ui.compose.mediaId && D.MEDIA_MAP[ui.compose.mediaId]) {
    initialMedia = [D.MEDIA_MAP[ui.compose.mediaId]];
  }

  const me = getActiveUser();
  if (!me) {
    openAuthSheet('login');
    notifyToast('请先登录校园账号后再发布', 'blue');
    return;
  }
  const isFriendsOnly = ui.compose.visibility === 'friends';
  if (isFriendsOnly) meta.visibility = 'friends';
  const isAnon = isFriendsOnly ? false : ui.compose.isAnonymous;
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
  const submissionKey = JSON.stringify({ ...newPost, id: null, createdAt: null });
  const isRetry = pendingPostUpload?.owner === me.id && pendingPostUpload.key === submissionKey;
  if (Mod && !isRetry) {
    const rate = Mod.checkRateLimit('post', 4000);
    if (!rate.ok) return notifyToast(rate.reason, 'orange');
  }
  if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) {
    publishingPost = true;
    try {
      const privateMedia = isAnon || isFriendsOnly;
      if (!isRetry) {
        pendingPostUpload = { owner: me.id, key: submissionKey, id: Cloud.mutationId(), fileId: Cloud.mutationId() };
      }
      const upload = pendingPostUpload;
      if (uploadedPhotoRef && uploadedPhotoRef.blob && !upload.media) {
        upload.media = privateMedia
          ? await Cloud.uploadPrivatePostImage(uploadedPhotoRef.blob, upload.id, upload.fileId)
          : await Cloud.uploadImage(uploadedPhotoRef.blob);
      }
      if (privateMedia && !upload.media && initialMedia[0]) {
        const preset = await (await fetch(initialMedia[0])).blob();
        const compressed = await Mod.compressImageFile(preset);
        upload.media = await Cloud.uploadPrivatePostImage(compressed.blob, upload.id, upload.fileId);
      }
      const saved = await Cloud.createPost({
        ...newPost,
        media: upload.media ? [upload.media] : privateMedia ? [] : initialMedia,
      }, upload.id);
      pendingPostUpload = null;
      if (getActiveUser()?.id !== me.id) return;
      newPost.id = saved.id;
      if (!privateMedia && upload.media) newPost.media = [upload.media];
    } catch (error) {
      saveComposeDraft();
      shakeElement($('#submitPostBtn'));
      notifyToast(`发布失败，草稿已保留：${error.message}`, 'orange');
      return;
    } finally {
      publishingPost = false;
    }
  }
  ui.compose.pinned = false;

  if (!appState.posts.some((post) => post.id === newPost.id)) appState.posts.unshift(newPost);
  clearComposeDraft();
  ui.compose.draftText = '';
  ui.compose.draftTags = '';
  save();
  // 纸飞机从「发布」键起飞，要在面板收起前取到按钮位置
  flyPaperPlane($('#submitPostBtn'));
  closeAllSheets();

  ui.feedCategory = 'all';
  ui.feedSort = 'latest';
  document.querySelectorAll('#sortPills .sort-pill').forEach((b) => {
    b.classList.toggle('active', b.dataset.sort === 'latest');
  });
  renderPulseAndCategories();
  switchTab('feed');
  fx('send');
  notifyToast(`已发布到「${TYPE_LABELS[t]}」`, 'green');

  if (!IN_SHOWCASE && Cloud && Cloud.getConfig().enabled) syncFromCloud(true);
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：切换发帖类型、选图、移除已上传图片。返回 true 表示已处理。
function handleComposeMediaClick(e) {
  const cType = e.target.closest('[data-compose-type]');
  if (cType) {
    // 切换帖子类型时保留用户已输入的正文和标签草稿
    ui.compose.draftText = ($('#composeText') && $('#composeText').value) || '';
    ui.compose.draftTags = ($('#composeTags') && $('#composeTags').value) || '';
    ui.compose.type = cType.dataset.composeType;
    if (ui.compose.type === 'secret') ui.compose.isAnonymous = true;
    renderComposeForm();
    return true;
  }

  const mThumb = e.target.closest('[data-pick-media]');
  if (mThumb) {
    ui.compose.mediaId = mThumb.dataset.pickMedia;
    ui.compose.uploadedPhoto = null;
    renderComposeForm();
    return true;
  }

  if (e.target.closest('#removeUploadedPhotoBtn')) {
    ui.compose.uploadedPhoto = null;
    renderComposeForm();
    return true;
  }
  return false;
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：发帖置顶 / 匿名开关。返回 true 表示已处理。
function handleComposeSwitchClick(e) {
  if (e.target.closest('#composePinSwitch')) {
    ui.compose.pinned = !ui.compose.pinned;
    $('#composePinSwitch').classList.toggle('on', ui.compose.pinned);
    fx('switch');
    return true;
  }

  if (e.target.closest('#composeAnonSwitch')) {
    ui.compose.isAnonymous = !ui.compose.isAnonymous;
    $('#composeAnonSwitch').classList.toggle('on', ui.compose.isAnonymous);
    return true;
  }
  return false;
}

// 应用内点击（由 events.js 的 PHONE_CLICK_HANDLERS 按顺序调用）：发帖可见范围。返回 true 表示已处理。
function handleComposeVisibilityClick(e) {
  const composeVisBtn = e.target.closest('[data-compose-vis]');
  if (composeVisBtn) {
    ui.compose.visibility = composeVisBtn.dataset.composeVis;
    if (ui.compose.visibility === 'friends') ui.compose.isAnonymous = false;
    ui.compose.draftText = ($('#composeText') && $('#composeText').value) || '';
    ui.compose.draftTags = ($('#composeTags') && $('#composeTags').value) || '';
    renderComposeForm();
    return true;
  }
  return false;
}
