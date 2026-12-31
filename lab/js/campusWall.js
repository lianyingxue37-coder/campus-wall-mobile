/**
 * ChemBench · 校园墙本地融合与标准化宿主桥接模块 (Campus Wall Integration Layer v2.0)
 * 仅本地运行与持久化 (localStorage)，提供安全防 XSS 渲染、Origin 校验握手、入站配方消毒与零拷贝 Blob 截图
 */
(function (global) {
  'use strict';

  const ChemLab = (global.ChemLab = global.ChemLab || {});
  const STORAGE_KEY_POSTS = 'chembench_campus_wall_posts_v2';
  const STORAGE_KEY_CHALLENGES = 'chembench_campus_challenges_v2';
  const MAX_RECIPE_BYTES = 8192;
  const MAX_RECIPE_OBJECTS = 12;

  const ALLOWED_PRESETS = new Set([
    'titration', 'sodium_water', 'golden_rain', 'iron_complex', 'oxygen_cat',
    'copper_ammonia', 'copper_nitric', 'kmno4_redox', 'thermal_decomp', 'flame_test',
    'glucose_cu', 'silver_displacement', 'chemical_volcano', 'black_snake',
    'electrolysis_demo', 'luminol_glow', 'co2_marble'
  ]);

  const ALLOWED_UNITS = new Set(['mL', 'g', 'mol']);

  const SUB_MAP = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
    '+': '₊', '-': '₋', '−': '₋'
  };
  const SUP_MAP = {
    '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
    '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
    '+': '⁺', '-': '⁻', '−': '⁻'
  };

  /** 严格 HTML 转义，彻底杜绝存储型 XSS */
  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** 将含 <sub>/<sup> 的方程式安全转换为纯文本 Unicode 上下标 */
  function htmlEquationToUnicode(str) {
    if (!str) return '';
    return String(str)
      .replace(/<sub>([^<]*)<\/sub>/gi, (_, inner) =>
        inner.split('').map((c) => SUB_MAP[c] || c).join('')
      )
      .replace(/<sup>([^<]*)<\/sup>/gi, (_, inner) =>
        inner.split('').map((c) => SUP_MAP[c] || c).join('')
      )
      .replace(/<[^>]*>/g, '')
      .trim();
  }

  /** 仅允许安全图片地址（防止 javascript: 协议注入） */
  function safeImageUrl(url) {
    if (typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return trimmed;
    if (/^https:\/\/[^\s"'<>]+$/i.test(trimmed)) return trimmed;
    if (/^blob:[^\s"'<>]+$/i.test(trimmed)) return trimmed;
    return '';
  }

  /** 校验宿主 Origin 是否在白名单内 */
  function isAllowedOrigin(origin) {
    if (!origin || typeof origin !== 'string') return false;
    if (origin === global.location.origin) return true;
    try {
      const u = new URL(origin);
      const host = u.hostname.toLowerCase();
      if (origin === 'https://campus-wall-mobile.pages.dev') return true;
      if (host.endsWith('.pages.dev') && u.protocol === 'https:') return true;
      if (host.endsWith('.github.io') && u.protocol === 'https:') return true;
      if (host === 'localhost' || host === '127.0.0.1') return true;
    } catch (_) {
      return false;
    }
    return false;
  }

  function clampNum(v, min, max, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  /** 入站实验配方白名单与体积上限消毒 */
  function sanitizeRecipe(recipe) {
    if (!recipe || typeof recipe !== 'object') return null;
    try {
      const raw = JSON.stringify(recipe);
      if (!raw || raw.length > MAX_RECIPE_BYTES) return null;
    } catch (_) {
      return null;
    }

    if (typeof recipe.preset === 'string') {
      const key = recipe.preset.trim();
      if (ALLOWED_PRESETS.has(key)) return { preset: key };
      return null;
    }

    const equipDict = ChemLab.EQUIPMENT_MAP || {};
    const chemDict = ChemLab.CHEMICALS || {};

    if (Array.isArray(recipe.custom)) {
      const items = [];
      for (const rawItem of recipe.custom.slice(0, MAX_RECIPE_OBJECTS)) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        if (!equipDict[rawItem.equipId]) continue;
        const reagents = [];
        if (Array.isArray(rawItem.reagents)) {
          for (const r of rawItem.reagents.slice(0, 12)) {
            if (!r || typeof r !== 'object' || !chemDict[r.id]) continue;
            const unit = ALLOWED_UNITS.has(r.unit) ? r.unit : 'mL';
            reagents.push({
              id: r.id,
              amt: clampNum(r.amt, 0.01, 500, 20),
              unit,
              conc: clampNum(r.conc, 0.01, 18, 1.0)
            });
          }
        }
        items.push({
          equipId: rawItem.equipId,
          wx: clampNum(rawItem.wx, -4.4, 4.4, 0),
          wy: clampNum(rawItem.wy, 0, 3.0, 0),
          wz: clampNum(rawItem.wz, -2.2, 2.2, 0.2),
          powerOn: !!rawItem.powerOn,
          stirOn: !!rawItem.stirOn,
          heatLevel: clampNum(rawItem.heatLevel, 0.1, 1.0, 0.65),
          reagents
        });
      }
      return items.length ? { custom: items } : null;
    }

    if (Array.isArray(recipe.snapshot)) {
      const items = [];
      for (const rawItem of recipe.snapshot.slice(0, MAX_RECIPE_OBJECTS)) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        if (!equipDict[rawItem.equipId]) continue;
        const cleanContents = {};
        if (rawItem.contents && typeof rawItem.contents === 'object') {
          let chemCount = 0;
          for (const [k, v] of Object.entries(rawItem.contents)) {
            if (chemCount >= 20) break;
            if (!chemDict[k]) continue;
            const mol = Number(v);
            if (!Number.isFinite(mol) || mol <= 0) continue;
            cleanContents[k] = Math.min(50, mol);
            chemCount++;
          }
        }
        items.push({
          equipId: rawItem.equipId,
          wx: clampNum(rawItem.wx, -4.4, 4.4, 0),
          wy: clampNum(rawItem.wy, 0, 3.0, 0),
          wz: clampNum(rawItem.wz, -2.2, 2.2, 0.2),
          powerOn: !!rawItem.powerOn,
          stirOn: !!rawItem.stirOn,
          heatLevel: clampNum(rawItem.heatLevel, 0.1, 1.0, 0.65),
          contents: cleanContents
        });
      }
      return items.length ? { snapshot: items } : null;
    }

    return null;
  }

  /** 校园实验打卡挑战任务（贴合人教版九年级初中化学 + 高人气趣味实验） */
  const CHALLENGES = [
    {
      id: 'ch_oxygen_cat',
      title: '双氧水催化制取氧气',
      desc: '向 H₂O₂ 加入 MnO₂ 催化剂剧烈制氧，并用带火星木条检验',
      tag: '#九年级必考实验',
      check: (eng) => eng.reactionLog.some((e) => e.rxn.id === 'h2o2_cat_decomp')
    },
    {
      id: 'ch_co2_marble',
      title: '大理石与稀盐酸制 CO₂',
      desc: '用 CaCO₃ 与稀盐酸制取二氧化碳气体并观察持续冒泡',
      tag: '#九年级必考实验',
      check: (eng) => eng.reactionLog.some((e) => e.rxn.id === 'caco3_hcl')
    },
    {
      id: 'ch_iron_copper',
      title: '湿法炼铜（铁置换硫酸铜）',
      desc: '将铁粉加入蓝色 CuSO₄ 溶液，观察变浅绿并析出紫红铜',
      tag: '#化学实验打卡',
      check: (eng) => eng.reactionLog.some((e) => e.rxn.id === 'fe_cuso4')
    },
    {
      id: 'ch_titration_end',
      title: '精准酸碱中和滴定终点',
      desc: '用 NaOH 中和 HCl 并使含酚酞溶液 pH 处于 8.2–10.5',
      tag: '#期中复习实验',
      check: (eng) => eng.objects.some((o) => {
        if (!eng.isContainer(o) || !o.contents.Phenolphthalein || !o.contents.NaCl) return false;
        const m = eng.computeMetrics(o);
        return m.ph >= 8.2 && m.ph <= 10.5;
      })
    },
    {
      id: 'ch_cuoh2_decomp',
      title: '氢氧化铜沉淀与受热变黑',
      desc: '先制取蓝色 Cu(OH)₂ 沉淀，再加热分解得到黑色 CuO',
      tag: '#高颜值沉淀',
      check: (eng) => eng.reactionLog.some((e) => e.rxn.id === 'cuoh2_thermal_decomp')
    },
    {
      id: 'ch_golden_rain',
      title: '制备「黄金雨」晶体沉淀',
      desc: '混合 Pb(NO₃)₂ 与 KI，观察金黄色 PbI₂↓ 晶粒沉降',
      tag: '#高颜值沉淀',
      check: (eng) => eng.reactionLog.some((e) => e.rxn.id === 'pb_ki_golden_rain')
    }
  ];

  /** 预置本地校园墙精选实验动态（贴合初中生语境，全部纯文本 Unicode 方程式） */
  const SEED_POSTS = [
    {
      id: 'seed_1',
      author: '匿名同学 · 九年级(3)班',
      anonymous: true,
      time: '12 分钟前',
      topic: '#九年级必考实验',
      text: '化学课前预习自己做了一遍双氧水加二氧化锰制氧气！冒气泡的速度超真实，把左边带火星的木条拖到瓶口真的复燃了，考前复习必备。',
      equations: ['2H₂O₂ —(MnO₂ / KI)→ 2H₂O + O₂↑'],
      metricsText: 'T 46.2 °C · O₂ 持续逸出',
      likes: 56,
      liked: false,
      comments: [
        { author: '初三化学课代表', text: '别忘了用木条点一下锥形瓶口，看到火星复燃才算检验成功！' }
      ],
      recipe: { preset: 'oxygen_cat' }
    },
    {
      id: 'seed_2',
      author: '匿名同学 · 实验小组',
      anonymous: true,
      time: '35 分钟前',
      topic: '#高颜值沉淀',
      text: '点下面一键复现试了一下黄金雨，碘化钾倒进硝酸铅瞬间飘出金黄色 PbI₂ 晶粒，玻璃杯质感绝了！',
      equations: ['Pb(NO₃)₂ + 2KI → PbI₂↓ + 2KNO₃'],
      metricsText: 'T 25.4 °C · pH 6.82 · 沉淀 PbI₂',
      likes: 74,
      liked: false,
      comments: [
        { author: '理化小达人', text: '把烧杯放上本生灯微热溶解再冷却，沉淀分层更清晰' }
      ],
      recipe: { preset: 'golden_rain' }
    },
    {
      id: 'seed_3',
      author: '九年级化学课代表',
      anonymous: false,
      time: '1 小时前',
      topic: '#期中复习实验',
      text: '把酸碱中和滴定和湿法炼铜放进来了：用 1M NaOH 滴定 25 mL 1M HCl，滴到 24.5 mL 后每次点 +0.5 mL，可以直观看到酚酞一滴变粉红、pH 曲线瞬间拉升！',
      equations: ['HCl + NaOH → NaCl + H₂O'],
      metricsText: '终点 pH 8.6–12.4 · ΔH = -57.3 kJ/mol',
      likes: 63,
      liked: false,
      comments: [],
      recipe: { preset: 'titration' }
    },
    {
      id: 'seed_4',
      author: '匿名同学 · 初三(5)班',
      anonymous: true,
      time: '2 小时前',
      topic: '#热力学奇观',
      text: '考题里常考的硝酸铵溶于水吸热终于亲眼见到了！往 80 mL 水里倒 20 g NH₄NO₃ 固体，不用加冰块温度直接降到 11°C 左右。',
      equations: ['NH₄NO₃(s) —(H₂O)→ NH₄⁺ + NO₃⁻ (ΔH_sol = +25.7 kJ/mol)'],
      metricsText: 'T 11.4 °C · T_b 104.8 °C · 吸热溶解',
      likes: 38,
      liked: false,
      comments: [],
      recipe: {
        custom: [
          { equipId: 'beaker_250', wx: -0.7, wz: 0.2, reagents: [{ id: 'H2O', amt: 80, unit: 'mL', conc: 1.0 }] },
          { equipId: 'evap_dish', wx: 0.85, wz: 0.25, reagents: [{ id: 'NH4NO3', amt: 20, unit: 'g', conc: 1.0 }] },
          { equipId: 'thermometer', wx: -1.65, wz: 0.35, reagents: [] }
        ]
      }
    }
  ];

  class CampusWallManager {
    constructor(engine, renderer, ui) {
      this.engine = engine;
      this.renderer = renderer;
      this.ui = ui;
      this.activeTopic = 'all';
      this.subTab = 'feed'; // 'feed' | 'challenges'
      this.embedMode = false;
      this.hostOrigin = null;
      this.theme = 'light';
      this.posts = this._loadPosts();
      this.completedChallenges = this._loadChallenges();
      this._pendingShot = null;
      this._lastCompletedChallengeId = null;
      this._openCommentPostId = null;

      this._onWindowMessage = this._handleWindowMessage.bind(this);

      this._applyUrlQueryConfig();
      this._bindUI();
      this.renderFeed();
      this.renderChallenges();
      this._exposeBridge();
      this._notifyHostReady();
    }

    /** 支持通过 URL 参数快速预览嵌入态、深色模式与流畅档 (?embed=1&theme=dark&tier=lite) */
    _applyUrlQueryConfig() {
      try {
        const params = new URLSearchParams(global.location.search);
        if (params.get('embed') === '1' || params.get('embedMode') === '1') {
          this.setEmbedMode(true);
        }
        const theme = params.get('theme');
        if (theme === 'dark' || theme === 'light') {
          this.setTheme(theme);
        }
        const tier = params.get('tier') || params.get('motionTier');
        if (tier === 'lite' || tier === 'full') {
          this.renderer.setQualityTier(tier);
        }
        const preset = params.get('preset');
        if (preset && ALLOWED_PRESETS.has(preset) && !(this.embedMode && global.parent !== global)) {
          setTimeout(() => this.replayRecipe({ preset }), 80);
        }
      } catch (_) {}
    }

    setEmbedMode(enabled) {
      this.embedMode = !!enabled;
      document.body.classList.toggle('embed-mode', this.embedMode);
      if (this.embedMode) {
        document.body.classList.remove('mobile-preview');
        this.closeWallDrawer();
        const modal = document.getElementById('campusPostModal');
        if (modal) modal.style.display = 'none';
      }
      setTimeout(() => {
        this.renderer.resize();
        this.ui.update3DOverlays();
      }, 50);
    }

    setTheme(theme) {
      this.theme = theme === 'dark' ? 'dark' : 'light';
      document.body.classList.toggle('theme-dark', this.theme === 'dark');
      if (this.renderer && typeof this.renderer.setTheme === 'function') {
        this.renderer.setTheme(this.theme);
      }
    }

    _applySafeArea(safeTop, safeBottom) {
      const root = document.documentElement;
      if (Number.isFinite(Number(safeTop))) {
        root.style.setProperty('--host-safe-top', `${Math.max(0, Math.min(80, Number(safeTop)))}px`);
      }
      if (Number.isFinite(Number(safeBottom))) {
        root.style.setProperty('--host-safe-bottom', `${Math.max(0, Math.min(80, Number(safeBottom)))}px`);
      }
      setTimeout(() => this.renderer.resize(), 40);
    }

    _loadPosts() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_POSTS);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.map((p) => ({
              ...p,
              equations: Array.isArray(p.equations) ? p.equations.map(htmlEquationToUnicode) : [],
              image: safeImageUrl(p.image)
            }));
          }
        }
      } catch (_) {}
      return SEED_POSTS.map((p) => JSON.parse(JSON.stringify(p)));
    }

    _savePosts() {
      const subset = this.posts.slice(0, 30);
      try {
        localStorage.setItem(STORAGE_KEY_POSTS, JSON.stringify(subset));
      } catch (_) {
        // 触发 QuotaExceededError 时自动裁剪旧帖图片再重试，防止静默丢失
        try {
          const slim = subset.map((p, idx) => (idx >= 6 ? { ...p, image: '' } : p));
          localStorage.setItem(STORAGE_KEY_POSTS, JSON.stringify(slim));
        } catch (__) {}
      }
    }

    _loadChallenges() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_CHALLENGES);
        if (raw) return JSON.parse(raw);
      } catch (_) {}
      return {};
    }

    _saveChallenges() {
      try {
        localStorage.setItem(STORAGE_KEY_CHALLENGES, JSON.stringify(this.completedChallenges));
      } catch (_) {}
    }

    /** 定时检查校园墙实验打卡任务是否达成 */
    checkChallenges() {
      let changed = false;
      for (const ch of CHALLENGES) {
        if (this.completedChallenges[ch.id]) continue;
        try {
          if (ch.check(this.engine)) {
            const ts = Date.now();
            this.completedChallenges[ch.id] = ts;
            this._lastCompletedChallengeId = ch.id;
            changed = true;
            this.engine.emitFeedback(`校园实验打卡达成：【${ch.title}】！可点击「发实验」晒出实验成果`, 'gas');
            this._postToHost({
              type: 'chembench:challengeCompleted',
              payload: { challengeId: ch.id, title: ch.title, tag: ch.tag, completedAt: ts }
            });
          }
        } catch (_) {}
      }
      if (changed) {
        this._saveChallenges();
        this.renderChallenges();
      }
    }

    /** 在 preserveDrawingBuffer:false 下安全同步绘制一帧并导出压缩 Blob（长边 <= maxSide） */
    captureCanvasBlob(maxSide = 1280, quality = 0.82) {
      return new Promise((resolve) => {
        try {
          this.renderer.renderForCapture();
          const src = this.renderer.canvas;
          const sw = src.width || 800;
          const sh = src.height || 600;
          const scale = Math.min(1, maxSide / Math.max(sw, sh));
          const tw = Math.max(1, Math.round(sw * scale));
          const th = Math.max(1, Math.round(sh * scale));

          const off = document.createElement('canvas');
          off.width = tw;
          off.height = th;
          const ctx = off.getContext('2d');
          ctx.drawImage(src, 0, 0, tw, th);

          if (off.toBlob) {
            off.toBlob((blob) => resolve(blob || null), 'image/jpeg', quality);
          } else {
            resolve(null);
          }
        } catch (_) {
          resolve(null);
        }
      });
    }

    /** 生成小尺寸本地缩略图 dataURL（仅限独立本地预览，避免撑爆 localStorage） */
    _captureLocalThumbnail(maxSide = 640, quality = 0.72) {
      try {
        this.renderer.renderForCapture();
        const src = this.renderer.canvas;
        const sw = src.width || 800;
        const sh = src.height || 600;
        const scale = Math.min(1, maxSide / Math.max(sw, sh));
        const off = document.createElement('canvas');
        off.width = Math.max(1, Math.round(sw * scale));
        off.height = Math.max(1, Math.round(sh * scale));
        off.getContext('2d').drawImage(src, 0, 0, off.width, off.height);
        return off.toDataURL('image/jpeg', quality);
      } catch (_) {
        return '';
      }
    }

    /** 提取当前实验快照（纯文本 Unicode 方程式 + 结构化 metrics + 已消毒配方） */
    captureExperimentSnapshot(options = {}) {
      const includeDataUrl = options.includeDataUrl !== false;
      const image = includeDataUrl ? this._captureLocalThumbnail(640, 0.74) : '';

      const eqs = [];
      const seen = new Set();
      for (const item of this.engine.reactionLog) {
        if (!seen.has(item.rxn.id)) {
          seen.add(item.rxn.id);
          eqs.push(htmlEquationToUnicode(item.rxn.eqHtml));
        }
        if (eqs.length >= 3) break;
      }

      const sel = this.engine.getObject(this.engine.selectedId) || this.engine.objects.find((o) => this.engine.isContainer(o));
      let metrics = {
        tempC: 25.0,
        ph: null,
        bulkDensity: 1.0,
        summary: `台面器材 ${this.engine.objects.length} 件`
      };
      if (sel && this.engine.isContainer(sel)) {
        const m = this.engine.computeMetrics(sel);
        const tempC = Number(sel.temp.toFixed(1));
        const ph = m.hasLiquid ? Number(m.ph.toFixed(2)) : null;
        const bulkDensity = Number(m.bulkDensity.toFixed(2));
        metrics = {
          tempC,
          ph,
          bulkDensity,
          summary: `${sel.label} · T ${tempC.toFixed(1)} °C · pH ${ph !== null ? ph.toFixed(2) : '--'} · ρ ${bulkDensity.toFixed(2)} g/mL`
        };
      }

      const recipeItems = this.engine.objects.slice(0, MAX_RECIPE_OBJECTS).map((o) => ({
        equipId: o.equipId,
        wx: Number(o.wx.toFixed(2)),
        wy: Number(o.wy.toFixed(2)),
        wz: Number(o.wz.toFixed(2)),
        powerOn: !!o.powerOn,
        stirOn: !!o.stirOn,
        heatLevel: Number((o.heatLevel || 0.65).toFixed(2)),
        contents: Object.assign({}, o.contents)
      }));

      return {
        kind: 'chembench_3d',
        schemaVersion: 1,
        image,
        equations: eqs,
        metrics,
        metricsText: metrics.summary,
        challengeId: this._lastCompletedChallengeId,
        recipe: { snapshot: recipeItems }
      };
    }

    /** 异步抓取带 JPEG Blob 的宿主发帖数据包 */
    async captureExperimentWithBlob() {
      const snap = this.captureExperimentSnapshot({ includeDataUrl: false });
      const blob = await this.captureCanvasBlob(1280, 0.82);
      return { ...snap, imageBlob: blob };
    }

    /** 将墙友分享的实验配方经白名单消毒后一键复现到 3D 实验台 */
    replayRecipe(rawRecipe) {
      const recipe = sanitizeRecipe(rawRecipe);
      if (!recipe) {
        this.engine.emitFeedback('实验配方格式无效或超出安全上限，已拒绝加载', 'warn');
        return false;
      }

      if (recipe.preset) {
        this.ui.loadPreset(recipe.preset);
        this.closeWallDrawer();
        return true;
      }

      this.engine.clearBench();
      this.ui.currentExperimentName = '复现实验';
      document.getElementById('presetSelect').value = '';
      this.renderer.setCameraPreset('default');

      if (Array.isArray(recipe.custom)) {
        let firstCont = null;
        for (const item of recipe.custom) {
          const obj = this.engine.createObject(item.equipId, item.wx, item.wy, item.wz);
          if (!obj) continue;
          obj.powerOn = item.powerOn;
          obj.stirOn = item.stirOn;
          obj.heatLevel = item.heatLevel;
          if (!firstCont && this.engine.isContainer(obj)) firstCont = obj;
          for (const r of item.reagents) {
            this.engine.addReagent(obj, r.id, r.amt, r.unit, r.conc);
          }
        }
        this.engine.particles = [];
        if (firstCont) this.engine.selectedId = firstCont.id;
      } else if (Array.isArray(recipe.snapshot)) {
        let firstCont = null;
        for (const item of recipe.snapshot) {
          const obj = this.engine.createObject(item.equipId, item.wx, item.wy, item.wz);
          if (!obj) continue;
          obj.powerOn = item.powerOn;
          obj.stirOn = item.stirOn;
          obj.heatLevel = item.heatLevel;
          obj.contents = Object.assign({}, item.contents);
          if (!firstCont && this.engine.isContainer(obj)) firstCont = obj;
        }
        this.engine.particles = [];
        if (firstCont) this.engine.selectedId = firstCont.id;
      }

      this.ui.refreshInspector(true);
      this.ui.rebuildFloatingControls();
      this.closeWallDrawer();
      this.engine.emitFeedback('已将校园墙实验配方一键复现到当前 3D 实验台！', 'gas');
      return true;
    }

    /** 嵌入态直接向校园墙宿主发送零拷贝 ArrayBuffer 快照，唤醒原生 #composeSheet */
    async publishToHostComposer() {
      // 快门定格柔光一闪（尊重减弱动态偏好）
      try {
        const flash = document.createElement('div');
        flash.className = 'chem-shutter-flash';
        document.body.appendChild(flash);
        setTimeout(() => flash.remove(), 300);
      } catch (_) {}
      const data = await this.captureExperimentWithBlob();
      let imageBuffer = null;
      const transfer = [];
      if (data.imageBlob && typeof data.imageBlob.arrayBuffer === 'function') {
        try {
          imageBuffer = await data.imageBlob.arrayBuffer();
          transfer.push(imageBuffer);
        } catch (_) {}
      }

      const payload = {
        kind: 'chembench_3d',
        schemaVersion: 1,
        equations: data.equations,
        metrics: data.metrics,
        metricsText: data.metricsText,
        challengeId: data.challengeId,
        recipe: data.recipe,
        imageMime: imageBuffer ? 'image/jpeg' : null,
        imageBuffer
      };

      const sent = this._postToHost({ type: 'chembench:publishPost', payload }, transfer);
      try {
        window.dispatchEvent(new CustomEvent('chembench:publishPost', { detail: { ...payload, imageBlob: data.imageBlob } }));
      } catch (_) {}

      if (sent) {
        this.engine.emitFeedback('已抓取 3D 实验画面与配方，正在打开校园墙发布页…', 'gas');
      } else {
        this.engine.emitFeedback('已生成实验快照数据包（等待校园墙宿主监听接收）', 'info');
      }
      return payload;
    }

    /** 打开“发布实验动态到校园墙”弹窗（embedMode 下直接交给宿主原生发布器） */
    openComposer() {
      if (this.embedMode) {
        this.publishToHostComposer();
        return;
      }

      this._pendingShot = this.captureExperimentSnapshot({ includeDataUrl: true });
      const modal = document.getElementById('campusPostModal');
      if (!modal) return;

      const img = document.getElementById('postPreviewImg');
      const safeSrc = safeImageUrl(this._pendingShot.image);
      if (safeSrc) {
        img.src = safeSrc;
        img.style.display = 'block';
      } else {
        img.removeAttribute('src');
        img.style.display = 'none';
      }

      document.getElementById('postPreviewMetrics').textContent = this._pendingShot.metricsText;
      const eqBox = document.getElementById('postPreviewEqs');
      eqBox.innerHTML = '';
      if (this._pendingShot.equations.length) {
        for (const eq of this._pendingShot.equations) {
          const line = document.createElement('div');
          line.className = 'cw-eq-line';
          line.textContent = eq;
          eqBox.appendChild(line);
        }
      } else {
        const muted = document.createElement('div');
        muted.className = 'cw-eq-muted';
        muted.textContent = '暂无触发方程式（将附带当前实验台配方）';
        eqBox.appendChild(muted);
      }

      const ta = document.getElementById('postTextInput');
      if (!ta.value.trim()) {
        ta.value = this._pendingShot.equations.length
          ? '刚刚在 3D 化学实验室完成了这组实验，附上配平方程式和配方，点一键复现就能自己动手试！'
          : '在 3D 实验室搭了一套新装置，大家来帮忙看看现象！';
      }
      modal.style.display = 'flex';
    }

    /** 提交发布动态到本地校园墙（纯文本 + 安全转义） */
    async submitPost() {
      const text = document.getElementById('postTextInput').value.trim();
      if (!text) return;
      const topic = document.getElementById('postTopicSelect').value;
      const anonymous = document.getElementById('postAnonCheck').checked;
      const nick = document.getElementById('postNickInput').value.trim() || '九年级化学同学';
      const attachRecipe = document.getElementById('postAttachRecipe').checked;

      const snap = this._pendingShot || this.captureExperimentSnapshot({ includeDataUrl: true });
      const post = {
        id: 'local_' + Date.now(),
        author: anonymous ? '匿名同学 · 化学实验室' : nick.slice(0, 24),
        anonymous,
        time: '刚刚',
        topic,
        text: text.slice(0, 500),
        image: safeImageUrl(snap.image),
        equations: snap.equations.map(htmlEquationToUnicode),
        metrics: snap.metrics,
        metricsText: snap.metricsText,
        challengeId: snap.challengeId,
        likes: 1,
        liked: true,
        comments: [],
        recipe: attachRecipe ? snap.recipe : null
      };

      this.posts.unshift(post);
      this._savePosts();
      this.renderFeed();

      // 若同时处于 iframe 内，按标准安全通道转发零拷贝 Blob 包给宿主
      if (this.hostOrigin) {
        const blob = await this.captureCanvasBlob(1280, 0.82);
        let imageBuffer = null;
        const transfer = [];
        if (blob && blob.arrayBuffer) {
          imageBuffer = await blob.arrayBuffer();
          transfer.push(imageBuffer);
        }
        this._postToHost({
          type: 'chembench:publishPost',
          payload: {
            kind: 'chembench_3d',
            schemaVersion: 1,
            content: post.text,
            topic: post.topic,
            equations: post.equations,
            metrics: post.metrics,
            challengeId: post.challengeId,
            recipe: post.recipe,
            imageMime: imageBuffer ? 'image/jpeg' : null,
            imageBuffer
          }
        }, transfer);
      }

      try {
        window.dispatchEvent(new CustomEvent('chembench:publishPost', { detail: post }));
      } catch (_) {}

      document.getElementById('postTextInput').value = '';
      document.getElementById('campusPostModal').style.display = 'none';
      this.openWallDrawer();
      this.engine.emitFeedback('实验动态已发布到本地校园墙广场（支持墙友一键复现）！', 'gas');
    }

    openWallDrawer() {
      if (this.embedMode) return;
      const el = document.getElementById('campusWallDrawer');
      if (el) el.classList.add('open');
      this.renderFeed();
      this.renderChallenges();
    }

    closeWallDrawer() {
      const el = document.getElementById('campusWallDrawer');
      if (el) el.classList.remove('open');
    }

    _bindUI() {
      const btnOpenWall = document.getElementById('btnCampusWall');
      const btnShare = document.getElementById('btnShareWall');
      const btnDrawerClose = document.getElementById('btnCloseWallDrawer');
      const btnDrawerCompose = document.getElementById('btnDrawerCompose');
      const btnSubmitPost = document.getElementById('btnSubmitWallPost');

      if (btnOpenWall) btnOpenWall.addEventListener('click', () => this.openWallDrawer());
      if (btnShare) btnShare.addEventListener('click', () => this.openComposer());
      if (btnDrawerClose) btnDrawerClose.addEventListener('click', () => this.closeWallDrawer());
      if (btnDrawerCompose) btnDrawerCompose.addEventListener('click', () => this.openComposer());
      if (btnSubmitPost) btnSubmitPost.addEventListener('click', () => this.submitPost());

      document.querySelectorAll('[data-cwtab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('[data-cwtab]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.subTab = btn.dataset.cwtab;
          document.getElementById('cwFeedPane').style.display = this.subTab === 'feed' ? 'flex' : 'none';
          document.getElementById('cwChallengePane').style.display = this.subTab === 'challenges' ? 'flex' : 'none';
        });
      });

      const topicBar = document.getElementById('cwTopicBar');
      if (topicBar) {
        topicBar.addEventListener('click', (e) => {
          const btn = e.target.closest('.cat-btn');
          if (!btn) return;
          topicBar.querySelectorAll('.cat-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.activeTopic = btn.dataset.topic;
          this.renderFeed();
        });
      }
    }

    renderFeed() {
      const list = document.getElementById('cwFeedList');
      if (!list) return;
      const filtered = this.posts.filter((p) => this.activeTopic === 'all' || p.topic === this.activeTopic);

      list.innerHTML = filtered.map((p) => {
        const safeImg = safeImageUrl(p.image);
        const eqs = Array.isArray(p.equations) ? p.equations.map(htmlEquationToUnicode) : [];
        const comments = Array.isArray(p.comments) ? p.comments : [];
        const showCommentBox = this._openCommentPostId === p.id;
        return `
          <article class="cw-card" data-pid="${esc(p.id)}">
            <div class="cw-card-head">
              <div class="cw-author-wrap">
                <span class="cw-avatar">${p.anonymous ? '匿' : esc((p.author || '同').slice(0, 1))}</span>
                <div>
                  <div class="cw-author">${esc(p.author)}</div>
                  <div class="cw-time">${esc(p.time)}</div>
                </div>
              </div>
              <span class="cw-topic-tag">${esc(p.topic)}</span>
            </div>
            <p class="cw-body">${esc(p.text)}</p>
            ${safeImg ? `<img class="cw-shot" src="${esc(safeImg)}" alt="3D实验快照" loading="lazy" />` : ''}
            ${eqs.length ? `<div class="cw-eq-box">${eqs.map((e) => `<div>${esc(e)}</div>`).join('')}</div>` : ''}
            <div class="cw-metrics-line">${esc(p.metricsText || '')}</div>
            <div class="cw-card-foot">
              <button class="btn btn-xs ${p.liked ? 'btn-primary' : 'btn-default'}" data-act="like">赞 ${Number(p.likes) || 0}</button>
              <button class="btn btn-xs btn-default" data-act="comment">评论 (${comments.length})</button>
              ${p.recipe ? '<button class="btn btn-xs btn-primary" data-act="replay">一键复现实验</button>' : ''}
            </div>
            ${showCommentBox ? `
              <form class="cw-inline-comment" data-act="comment-form">
                <input type="text" class="text-input cw-comment-input" maxlength="160" placeholder="写一句本地评论（不使用弹窗）..." />
                <button type="submit" class="btn btn-xs btn-primary">发送</button>
              </form>
            ` : ''}
            ${comments.length ? `
              <div class="cw-comments">
                ${comments.map((c) => `<div class="cw-comment-item"><b>${esc(c.author)}：</b>${esc(c.text)}</div>`).join('')}
              </div>
            ` : ''}
          </article>
        `;
      }).join('');

      list.querySelectorAll('.cw-card').forEach((card) => {
        const pid = card.dataset.pid;
        const post = this.posts.find((x) => x.id === pid);
        if (!post) return;

        const likeBtn = card.querySelector('[data-act="like"]');
        if (likeBtn) {
          likeBtn.addEventListener('click', () => {
            post.liked = !post.liked;
            post.likes = (Number(post.likes) || 0) + (post.liked ? 1 : -1);
            this._savePosts();
            this.renderFeed();
          });
        }

        // 内联评论输入框（彻底移除 WebView 禁用的 window.prompt）
        const cmtBtn = card.querySelector('[data-act="comment"]');
        if (cmtBtn) {
          cmtBtn.addEventListener('click', () => {
            this._openCommentPostId = this._openCommentPostId === pid ? null : pid;
            this.renderFeed();
            if (this._openCommentPostId === pid) {
              const inp = list.querySelector(`.cw-card[data-pid="${CSS.escape(pid)}"] .cw-comment-input`);
              if (inp) inp.focus();
            }
          });
        }

        const cmtForm = card.querySelector('[data-act="comment-form"]');
        if (cmtForm) {
          cmtForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const inp = cmtForm.querySelector('.cw-comment-input');
            const val = inp ? inp.value.trim() : '';
            if (!val) return;
            post.comments = post.comments || [];
            post.comments.push({ author: '我 (本地)', text: val.slice(0, 160) });
            this._openCommentPostId = null;
            this._savePosts();
            this.renderFeed();
          });
        }

        const repBtn = card.querySelector('[data-act="replay"]');
        if (repBtn) {
          repBtn.addEventListener('click', () => this.replayRecipe(post.recipe));
        }
      });
    }

    renderChallenges() {
      const box = document.getElementById('cwChallengeList');
      if (!box) return;
      const doneCount = Object.keys(this.completedChallenges).length;
      const badge = document.getElementById('cwChallengeBadge');
      if (badge) badge.textContent = `${doneCount}/${CHALLENGES.length}`;

      box.innerHTML = CHALLENGES.map((ch) => {
        const done = !!this.completedChallenges[ch.id];
        return `
          <div class="cw-ch-card ${done ? 'done' : ''}">
            <div class="cw-ch-top">
              <strong>${esc(ch.title)}</strong>
              <span class="cw-ch-status">${done ? '已达成' : '进行中'}</span>
            </div>
            <p>${esc(ch.desc)}</p>
            <div class="cw-ch-foot">
              <span class="cw-topic-tag">${esc(ch.tag)}</span>
              ${done ? '<button class="btn btn-xs btn-primary" data-share-ch="1">晒到校园墙</button>' : ''}
            </div>
          </div>
        `;
      }).join('');

      box.querySelectorAll('[data-share-ch]').forEach((btn) => {
        btn.addEventListener('click', () => this.openComposer());
      });
    }

    /** 仅向已锁定且在白名单内的宿主 Origin 发送 postMessage（绝不使用 '*'） */
    _postToHost(message, transfer) {
      if (!global.parent || global.parent === global) return false;
      const target = this.hostOrigin;
      if (!target || !isAllowedOrigin(target)) return false;
      try {
        if (Array.isArray(transfer) && transfer.length) {
          global.parent.postMessage(message, target, transfer);
        } else {
          global.parent.postMessage(message, target);
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    /** 向上层宿主发出握手就绪信号（优先使用白名单 referrer origin 或同源） */
    _notifyHostReady() {
      if (!global.parent || global.parent === global) return;
      let candidateOrigin = global.location.origin;
      if (document.referrer) {
        try {
          const refOrigin = new URL(document.referrer).origin;
          if (isAllowedOrigin(refOrigin)) candidateOrigin = refOrigin;
        } catch (_) {}
      }
      if (!isAllowedOrigin(candidateOrigin)) return;
      try {
        global.parent.postMessage({
          type: 'chembench:ready',
          version: '2.0.0',
          capabilities: ['toBlob', 'embedMode', 'theme', 'motionTier', 'dispose', 'challenges', 'observation']
        }, candidateOrigin);
      } catch (_) {}
    }

    /** 入站 postMessage 严格校验 ev.source 与 ev.origin */
    _handleWindowMessage(ev) {
      if (ev.source !== global.parent) return;
      if (!isAllowedOrigin(ev.origin)) return;
      if (this.hostOrigin && ev.origin !== this.hostOrigin) return;
      if (!ev.data || typeof ev.data !== 'object') return;

      const msg = ev.data;
      if (msg.type === 'chembench:init') {
        const declared = typeof msg.hostOrigin === 'string' && isAllowedOrigin(msg.hostOrigin)
          ? msg.hostOrigin
          : ev.origin;
        if (declared !== ev.origin) return;
        this.hostOrigin = ev.origin;

        if (typeof msg.embedMode === 'boolean') this.setEmbedMode(msg.embedMode);
        if (msg.theme === 'dark' || msg.theme === 'light') this.setTheme(msg.theme);
        if (msg.motionTier === 'lite' || msg.motionTier === 'full') {
          this.renderer.setQualityTier(msg.motionTier);
        }
        if (msg.safeTop != null || msg.safeBottom != null) {
          this._applySafeArea(msg.safeTop, msg.safeBottom);
        }
        if (msg.recipe) {
          this.replayRecipe(msg.recipe);
        }
        this._postToHost({ type: 'chembench:inited', version: '2.0.0', embedMode: this.embedMode, theme: this.theme });
      } else if (msg.type === 'chembench:loadRecipe' && msg.recipe) {
        this.hostOrigin = this.hostOrigin || ev.origin;
        this.replayRecipe(msg.recipe);
      } else if (msg.type === 'chembench:setTheme' && (msg.theme === 'dark' || msg.theme === 'light')) {
        this.setTheme(msg.theme);
      } else if (msg.type === 'chembench:setMotionTier' && (msg.motionTier === 'lite' || msg.motionTier === 'full')) {
        this.renderer.setQualityTier(msg.motionTier);
      } else if (msg.type === 'chembench:pauseView' && this.embedMode && this.hostOrigin) {
        ChemLab.instance?.pauseView?.(msg.paused === true);
      } else if (msg.type === 'chembench:question' && this.embedMode && this.hostOrigin) {
        const snap = this.captureExperimentSnapshot({ includeDataUrl: false });
        // 提问不传照片、配方、同学信息或历史消息。
        this._postToHost({
          type: 'chembench:observation',
          requestId: msg.requestId,
          observation: {
            title: this.ui.currentExperimentName || '自由实验',
            equations: snap.equations,
            metricsText: snap.metricsText,
          },
        });
      } else if (msg.type === 'chembench:dispose') {
        if (global.ChemLabCampusBridge && typeof global.ChemLabCampusBridge.dispose === 'function') {
          global.ChemLabCampusBridge.dispose();
        }
      }
    }

    dispose() {
      global.removeEventListener('message', this._onWindowMessage);
    }

    /** 标准化接入桥接对象 v2.0.0 */
    _exposeBridge() {
      global.ChemLabCampusBridge = {
        version: '2.0.0',
        captureExperiment: () => this.captureExperimentSnapshot({ includeDataUrl: true }),
        captureExperimentBlob: () => this.captureExperimentWithBlob(),
        loadRecipe: (recipe) => this.replayRecipe(recipe),
        sanitizeRecipe,
        getLocalPosts: () => this.posts.slice(),
        getCompletedChallenges: () => Object.assign({}, this.completedChallenges),
        openCampusWall: () => this.openWallDrawer(),
        openPostComposer: () => this.openComposer(),
        setEmbedMode: (on) => this.setEmbedMode(on),
        setTheme: (theme) => this.setTheme(theme),
        setMotionTier: (tier) => this.renderer.setQualityTier(tier),
        dispose: () => {
          if (ChemLab.instance && typeof ChemLab.instance.dispose === 'function') {
            ChemLab.instance.dispose();
          }
        }
      };

      global.addEventListener('message', this._onWindowMessage);
    }
  }

  ChemLab.CampusWallManager = CampusWallManager;
  ChemLab.CampusWallUtils = { esc, htmlEquationToUnicode, sanitizeRecipe, isAllowedOrigin };
})(window);
