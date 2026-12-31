/**
 * ChemBench 3D · 交互控制器、3D 射线拖放、视角轨道、右侧物化面板与 12 组立体经典实验
 */
(function (global) {
  'use strict';

  const ChemLab = (global.ChemLab = global.ChemLab || {});

  class LabUI {
    constructor(engine, renderer) {
      this.engine = engine;
      this.renderer = renderer;

      this.reagentCat = 'all';
      this.reagentSearch = '';
      this.equipCat = 'all';
      this.selectedConc = 1.0;

      // 3D 拖拽与相机轨道状态（支持手机端多指捏合缩放 + 单手点选倾倒/放置）
      this.draggingObj = null;
      this.isDragging = false;
      this.dragOffsetX = 0;
      this.dragOffsetZ = 0;
      this.isOrbiting = false;
      this.lastPointerX = 0;
      this.lastPointerY = 0;
      this._activePointers = new Map();
      this._lastPinchDist = 0;
      this.pendingAction = null; // null | 'pour' | 'place'
      this._activeMobileSheet = null;
      this._floatWidgets = new Map(); // objId -> { el, obj }

      this._bindDOM();
      this._renderReagentList();
      this._renderEquipmentList();
      this._buildPeriodicTable();
      this._buildReactionsModal();
      this._bindCanvas3DEvents();
      this._bindHTML5DragAndDrop();

      // 绑定引擎回调
      this.engine.onReactionEvent = (entry) => {
        this._showToast(entry.rxn.eqHtml, `${entry.vesselLabel} · ${entry.rxn.phenomenon}`, this._rxnClass(entry.rxn));
        this._renderReactionLog();
      };
      this.engine.onToolFeedback = (text, kind) => {
        this._showToast(text, '', kind);
      };
    }

    _bindDOM() {
      // 左侧分页切换（限定为带 data-tab 的左侧标签，避免与校园墙内 data-cwtab 标签冲突）
      document.querySelectorAll('.seg-tab[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.seg-tab[data-tab]').forEach((b) => b.classList.remove('active'));
          document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
          btn.classList.add('active');
          const pane = document.getElementById(`tab-${btn.dataset.tab}`);
          if (pane) pane.classList.add('active');
        });
      });

      // 3D 相机预设切换
      document.querySelectorAll('[data-cam]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.renderer.setCameraPreset(btn.dataset.cam);
        });
      });

      // 3D 画质档位切换（流畅档 / 极致档）
      const btnQuality = document.getElementById('btnQualityTier');
      if (btnQuality) {
        btnQuality.addEventListener('click', () => {
          const next = this.renderer.qualityTier === 'lite' ? 'full' : 'lite';
          this.renderer.setQualityTier(next);
          this.engine.emitFeedback(next === 'lite' ? '已切换为流畅档（省电低负载，适配移动端）' : '已切换为极致档（开启台面实时倒影与光学泛光）', 'info');
        });
      }

      // 药品分类与搜索
      document.getElementById('reagentCategories').addEventListener('click', (e) => {
        const btn = e.target.closest('.cat-btn');
        if (!btn) return;
        document.querySelectorAll('#reagentCategories .cat-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.reagentCat = btn.dataset.cat;
        this._renderReagentList();
      });

      document.getElementById('reagentSearch').addEventListener('input', (e) => {
        this.reagentSearch = e.target.value.trim().toLowerCase();
        this._renderReagentList();
      });

      document.querySelectorAll('.conc-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.conc-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.selectedConc = parseFloat(btn.dataset.conc);
        });
      });

      // 器材分类
      document.getElementById('equipCategories').addEventListener('click', (e) => {
        const btn = e.target.closest('.cat-btn');
        if (!btn) return;
        document.querySelectorAll('#equipCategories .cat-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.equipCat = btn.dataset.cat;
        this._renderEquipmentList();
      });

      // 顶部仿真控制
      document.getElementById('btnToggleSim').addEventListener('click', () => this.togglePause());
      document.getElementById('speedSelect').addEventListener('change', (e) => {
        this.engine.speed = parseFloat(e.target.value);
      });
      document.getElementById('btnSoundToggle').addEventListener('click', (e) => {
        this.engine.soundEnabled = !this.engine.soundEnabled;
        e.currentTarget.textContent = `音效: ${this.engine.soundEnabled ? '开' : '关'}`;
      });
      document.getElementById('btnClearBench').addEventListener('click', () => {
        this.currentExperimentName = '';
        this.engine.clearBench();
        this.refreshInspector(true);
        this.rebuildFloatingControls();
      });

      // 经典实验一键载入
      document.getElementById('btnLoadPreset').addEventListener('click', () => {
        this.loadPreset(document.getElementById('presetSelect').value);
      });
      document.getElementById('presetSelect').addEventListener('change', (e) => {
        if (e.target.value) this.loadPreset(e.target.value);
      });

      // 选中容器快捷按钮（含手机单手点选倾倒/放上设备）
      const pourSteps = [0.25, 0.5, 1.0];
      const setPending = (mode, msg) => {
        this.pendingAction = mode;
        const bar = document.getElementById('pendingActionBar');
        if (bar) {
          bar.style.display = mode ? 'flex' : 'none';
          if (msg) document.getElementById('pendingActionText').textContent = msg;
        }
      };
      this._setPendingAction = setPending;

      const btnTapPour = document.getElementById('btnTapPour');
      if (btnTapPour) {
        btnTapPour.addEventListener('click', () => {
          const src = this.engine.getObject(this.engine.selectedId);
          if (!src || !this.engine.isContainer(src)) return;
          setPending('pour', `请点击目标容器，将 ${src.label} 倾倒过去 (${Math.round(this.engine.pourFraction * 100)}%)`);
          this._closeMobileSheets();
        });
      }
      const btnTapPlace = document.getElementById('btnTapPlace');
      if (btnTapPlace) {
        btnTapPlace.addEventListener('click', () => {
          const src = this.engine.getObject(this.engine.selectedId);
          if (!src) return;
          setPending('place', `请点击目标设备（本生灯/热台/天平/马弗炉/冰浴等）放置 ${src.label}`);
          this._closeMobileSheets();
        });
      }
      const btnCancelPending = document.getElementById('btnCancelPending');
      if (btnCancelPending) {
        btnCancelPending.addEventListener('click', () => setPending(null));
      }

      // 桌面端「手机视图」一键切换（嵌入模式禁用）
      const btnMobPrev = document.getElementById('btnMobilePreview');
      if (btnMobPrev) {
        btnMobPrev.addEventListener('click', () => {
          if (document.body.classList.contains('embed-mode')) return;
          const on = document.body.classList.toggle('mobile-preview');
          btnMobPrev.classList.toggle('btn-primary', on);
          btnMobPrev.textContent = on ? '退出手机视图' : '手机视图';
          this._closeMobileSheets();
          setTimeout(() => {
            this.renderer.resize();
            this.update3DOverlays();
          }, 60);
        });
      }

      // 手机嵌入态下将 #selectedActions 从带 backdrop-filter 的 .bench-subbar 移到 .bench-area 底部，彻底避免定位劫持与遮挡
      const selActionsEl = document.getElementById('selectedActions');
      const benchAreaEl = document.querySelector('.bench-area');
      if (selActionsEl && benchAreaEl && window.innerWidth <= 900) {
        benchAreaEl.appendChild(selActionsEl);
      }

      // 手机端底部导航栏 + 上滑抽屉切换（含点击 3D 空白处平滑收起遮罩）
      const leftSheet = document.getElementById('leftDrawer');
      const rightSheet = document.getElementById('rightDrawer');
      let backdrop = document.getElementById('mobileSheetBackdrop');
      if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'mobileSheetBackdrop';
        backdrop.className = 'mobile-sheet-backdrop';
        document.body.appendChild(backdrop);
      }
      const readouts = document.querySelectorAll('#rightDrawer [data-lab-view]');
      const pickReadout = (name) => {
        rightSheet.classList.toggle('show-log', name === 'log');
        readouts.forEach((btn) => btn.setAttribute('aria-pressed', String(name === btn.dataset.labView)));
      };
      readouts.forEach((btn) => btn.addEventListener('click', () => pickReadout(btn.dataset.labView)));
      pickReadout('data');
      const dataNav = document.querySelector('[data-mnav="data"]');
      const closeSheets = () => {
        dataNav?.setAttribute('aria-expanded', 'false');
        if (leftSheet) leftSheet.classList.remove('sheet-open');
        if (rightSheet) rightSheet.classList.remove('sheet-open');
        backdrop.classList.remove('open');
        document.body.classList.remove('sheet-any-open');
        if (ChemLab.instance && ChemLab.instance.campusWall) {
          ChemLab.instance.campusWall.closeWallDrawer();
        }
        document.querySelectorAll('.mob-nav-btn').forEach((b) => b.classList.remove('active'));
        this._activeMobileSheet = null;
      };
      this._closeMobileSheets = closeSheets;
      rightSheet?.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this._activeMobileSheet === 'data') {
          e.preventDefault();
          closeSheets();
          dataNav?.focus({ preventScroll: true });
        }
      });
      backdrop.addEventListener('click', closeSheets);

      // 首次进入嵌入态手机端显示 3.5 秒轻手势指引
      let showHint = window.innerWidth <= 900;
      if (showHint) {
        // 跨站内嵌或隐私模式可能禁止临时存储，指引不能阻塞实验台就绪。
        try {
          showHint = !sessionStorage.getItem('chembench_hint_shown');
          if (showHint) sessionStorage.setItem('chembench_hint_shown', '1');
        } catch {}
      }
      if (showHint) {
        const hint = document.createElement('div');
        hint.className = 'chem-gesture-hint';
        hint.textContent = '单指拖移器材 · 空白处旋视角 · 点底部加试剂';
        document.body.appendChild(hint);
        requestAnimationFrame(() => hint.classList.add('show'));
        setTimeout(() => {
          hint.classList.remove('show');
          setTimeout(() => hint.remove(), 360);
        }, 3600);
      }

      document.querySelectorAll('[data-close-sheet]').forEach((b) => {
        b.addEventListener('click', closeSheets);
      });

      document.querySelectorAll('.mob-nav-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const target = btn.dataset.mnav;
          if (target === 'share') {
            closeSheets();
            if (ChemLab.instance && ChemLab.instance.campusWall) {
              ChemLab.instance.campusWall.openComposer();
            }
            return;
          }
          if (this._activeMobileSheet === target) {
            closeSheets();
            return;
          }
          closeSheets();
          this._activeMobileSheet = target;
          btn.classList.add('active');
          if (target === 'reagents' || target === 'equipment') {
            document.querySelectorAll('.seg-tab[data-tab]').forEach((t) => {
              t.classList.toggle('active', t.dataset.tab === target);
            });
            document.querySelectorAll('.tab-pane').forEach((p) => {
              p.classList.toggle('active', p.id === `tab-${target}`);
            });
            if (leftSheet) {
              leftSheet.classList.add('sheet-open');
              backdrop.classList.add('open');
              document.body.classList.add('sheet-any-open');
            }
          } else if (target === 'data') {
            if (rightSheet) {
              rightSheet.classList.add('sheet-open');
              dataNav?.setAttribute('aria-expanded', 'true');
              if (document.body.classList.contains('embed-mode') && e.detail === 0) {
                rightSheet.querySelector('[data-lab-view][aria-pressed="true"]')?.focus({ preventScroll: true });
              }
              backdrop.classList.add('open');
              document.body.classList.add('sheet-any-open');
            }
            this.refreshInspector(true);
          } else if (target === 'wall') {
            if (ChemLab.instance && ChemLab.instance.campusWall) {
              ChemLab.instance.campusWall.openWallDrawer();
            }
          }
        });
      });

      document.getElementById('btnPourMode').addEventListener('click', () => {
        const idx = pourSteps.indexOf(this.engine.pourFraction);
        this.engine.pourFraction = pourSteps[(idx + 1) % pourSteps.length];
        document.getElementById('pourPctLabel').textContent = `${Math.round(this.engine.pourFraction * 100)}%`;
      });

      document.getElementById('btnStirVessel').addEventListener('click', () => {
        const obj = this.engine.getObject(this.engine.selectedId);
        if (obj && this.engine.isContainer(obj)) {
          obj.stirEnergy = 1.0;
          obj.sloshAmp = 0.85;
          this.engine.playSound('clink');
        }
      });

      document.getElementById('btnFilterVessel').addEventListener('click', () => {
        const obj = this.engine.getObject(this.engine.selectedId);
        if (obj) {
          const fil = this.engine.filterVessel(obj);
          if (fil) {
            this.engine.selectedId = fil.id;
            this.refreshInspector(true);
            this.rebuildFloatingControls();
          }
        }
      });

      document.getElementById('btnCloneVessel').addEventListener('click', () => {
        const obj = this.engine.getObject(this.engine.selectedId);
        if (!obj) return;
        const clone = this.engine.createObject(obj.equipId, Math.min(4.0, obj.wx + 1.15), 0, obj.wz);
        if (clone) {
          clone.contents = { ...obj.contents };
          clone.temp = obj.temp;
          this.engine.selectedId = clone.id;
          this.refreshInspector(true);
          this.rebuildFloatingControls();
        }
      });

      document.getElementById('btnEmptyVessel').addEventListener('click', () => {
        const obj = this.engine.getObject(this.engine.selectedId);
        if (obj && this.engine.isContainer(obj)) {
          obj.contents = {};
          obj.gasProduced = {};
          obj.temp = 25.0;
          obj.history = [];
          this.engine.recordSample(obj);
          this.engine.playSound('pour');
          this.refreshInspector(true);
        }
      });

      document.getElementById('btnDeleteVessel').addEventListener('click', () => {
        if (this.engine.selectedId) {
          this.engine.removeObject(this.engine.selectedId);
          this.refreshInspector(true);
          this.rebuildFloatingControls();
        }
      });

      // 右侧数据控制
      document.getElementById('btnResetChart').addEventListener('click', () => {
        const obj = this.engine.getObject(this.engine.selectedId);
        if (obj) {
          obj.history = [];
          this.engine.recordSample(obj);
          this._drawTelemetryChart(obj);
        }
      });
      document.getElementById('btnClearLog').addEventListener('click', () => {
        this.engine.reactionLog = [];
        this._renderReactionLog();
      });
      document.getElementById('btnExportCSV').addEventListener('click', () => this._exportSelectedCSV());

      // 弹窗开关
      const openModal = (id) => { document.getElementById(id).style.display = 'flex'; };
      const closeModal = (id) => { document.getElementById(id).style.display = 'none'; };

      document.getElementById('btnPeriodicTable').addEventListener('click', () => openModal('periodicModal'));
      document.getElementById('btnReactionsModal').addEventListener('click', () => openModal('reactionsModal'));
      document.getElementById('btnHelpModal').addEventListener('click', () => openModal('helpModal'));

      document.querySelectorAll('.dialog-close').forEach((btn) => {
        btn.addEventListener('click', () => closeModal(btn.dataset.close));
      });
      document.querySelectorAll('.dialog-backdrop').forEach((el) => {
        el.addEventListener('click', (e) => {
          if (e.target === el) el.style.display = 'none';
        });
      });

      // 快捷键
      window.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
        if (e.code === 'Space') {
          e.preventDefault();
          this.togglePause();
        } else if (e.code === 'Delete' || e.code === 'Backspace') {
          if (this.engine.selectedId) {
            this.engine.removeObject(this.engine.selectedId);
            this.refreshInspector(true);
            this.rebuildFloatingControls();
          }
        } else if (e.key === 'r' || e.key === 'R') {
          const obj = this.engine.getObject(this.engine.selectedId);
          if (obj && this.engine.isContainer(obj)) {
            obj.stirEnergy = 1.0;
            obj.sloshAmp = 0.85;
            this.engine.playSound('clink');
          }
        }
      });
    }

    togglePause() {
      this.engine.paused = !this.engine.paused;
      document.getElementById('simIcon').textContent = this.engine.paused ? '▶' : '❚❚';
      document.getElementById('simLabel').textContent = this.engine.paused ? '已暂停' : '运行中';
    }

    /** 渲染左侧试剂列表 */
    _renderReagentList() {
      const listEl = document.getElementById('reagentList');
      const allReagents = Object.values(ChemLab.CHEMICALS).filter((c) => c.reagent);
      document.getElementById('reagentCount').textContent = String(allReagents.length);

      const filtered = allReagents.filter((c) => {
        if (this.reagentCat !== 'all' && c.category !== this.reagentCat) return false;
        if (this.reagentSearch) {
          const q = this.reagentSearch;
          const hay = `${c.name} ${c.formula} ${c.id} ${c.desc || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      listEl.innerHTML = '';
      for (const c of filtered) {
        const card = document.createElement('div');
        card.className = 'reagent-card';
        card.draggable = true;
        card.title = c.desc || c.name;

        const swColor = c.state === 's' && c.solidColor
          ? `rgb(${c.solidColor[0]},${c.solidColor[1]},${c.solidColor[2]})`
          : `rgba(${c.color[0]},${c.color[1]},${c.color[2]},${Math.max(0.45, c.color[3])})`;

        card.innerHTML = `
          <div class="reagent-swatch ${c.state === 's' ? 'solid' : ''}" style="background:${swColor}"></div>
          <div class="reagent-info">
            <div class="reagent-top">
              <span class="reagent-name">${c.name}</span>
              <span class="reagent-formula">${c.formulaHtml}</span>
            </div>
            <div class="reagent-meta">
              <span class="state-tag ${c.state}">${c.state}</span>
              <span>M=${c.M.toFixed(1)}</span>
              ${c.hazard ? `<span class="hazard-tag">${c.hazard}</span>` : ''}
            </div>
          </div>
        `;

        card.addEventListener('click', () => {
          let target = this.engine.getObject(this.engine.selectedId);
          if (!target || !this.engine.isContainer(target)) {
            target = this.engine.objects.find((o) => this.engine.isContainer(o));
            if (!target) {
              target = this.engine.createObject('beaker_250', 0, 0, 0.2);
            }
            this.engine.selectedId = target.id;
          }
          const amt = parseFloat(document.getElementById('doseAmount').value) || 25;
          const unit = document.getElementById('doseUnit').value;
          this.engine.addReagent(target, c.id, amt, unit, this.selectedConc);
          this.refreshInspector(true);
          this.rebuildFloatingControls();
        });

        card.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'reagent', chemId: c.id }));
        });

        listEl.appendChild(card);
      }
    }

    /** 渲染左侧仪器器材架 */
    _renderEquipmentList() {
      const gridEl = document.getElementById('equipmentList');
      document.getElementById('equipCount').textContent = String(ChemLab.EQUIPMENT.length);

      const filtered = ChemLab.EQUIPMENT.filter((eq) => this.equipCat === 'all' || eq.category === this.equipCat);
      gridEl.innerHTML = '';

      for (const eq of filtered) {
        const card = document.createElement('div');
        card.className = 'equip-card';
        card.draggable = true;
        card.title = eq.desc;
        card.innerHTML = `
          <div class="equip-svg">${eq.svg}</div>
          <div class="equip-name">${eq.name}</div>
          <div class="equip-desc">${eq.desc}</div>
        `;

        card.addEventListener('click', () => {
          // 智能寻找台面不与已有器材重叠的空位
          const candidates = [];
          for (const wz of [0.35, -0.55, 0.95]) {
            for (const wx of [0, -1.35, 1.35, -2.55, 2.55]) {
              candidates.push([wx, wz]);
            }
          }
          let chosen = candidates[0];
          for (const [cx, cz] of candidates) {
            const occupied = this.engine.objects.some((o) => Math.hypot(o.wx - cx, o.wz - cz) < 1.05);
            if (!occupied) { chosen = [cx, cz]; break; }
          }
          const obj = this.engine.createObject(eq.id, chosen[0], 0, chosen[1]);
          if (obj) {
            this.engine.selectedId = obj.id;
            this.engine.playSound('clink');
            this.refreshInspector(true);
            this.rebuildFloatingControls();
            if (window.innerWidth <= 900 || document.body.classList.contains('mobile-preview')) {
              this._closeMobileSheets && this._closeMobileSheets();
            }
          }
        });

        card.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'equipment', equipId: eq.id }));
        });

        gridEl.appendChild(card);
      }
    }

    /** 绑定左侧药品/器材直接拖放到 3D 实验台 */
    _bindHTML5DragAndDrop() {
      const wrap = document.getElementById('canvasWrapper');
      wrap.addEventListener('dragover', (e) => {
        e.preventDefault();
        wrap.classList.add('drag-over');
      });
      wrap.addEventListener('dragleave', () => {
        wrap.classList.remove('drag-over');
      });
      wrap.addEventListener('drop', (e) => {
        e.preventDefault();
        wrap.classList.remove('drag-over');
        const raw = e.dataTransfer.getData('text/plain');
        if (!raw) return;
        let payload;
        try { payload = JSON.parse(raw); } catch (_) { return; }

        const rect = this.renderer.canvas.getBoundingClientRect();
        const lx = e.clientX - rect.left;
        const ly = e.clientY - rect.top;

        if (payload.kind === 'equipment') {
          const pos = this.renderer.screenToBench(lx, ly, 0);
          const obj = this.engine.createObject(payload.equipId, pos.wx, 0, pos.wz);
          if (obj) {
            this.engine.selectedId = obj.id;
            this.engine.playSound('clink');
            this.refreshInspector(true);
            this.rebuildFloatingControls();
            if (window.innerWidth <= 900 || document.body.classList.contains('mobile-preview')) {
              this._closeMobileSheets && this._closeMobileSheets();
            }
          }
        } else if (payload.kind === 'reagent') {
          let target = this.renderer.hitTest(lx, ly);
          if (!target || !this.engine.isContainer(target)) {
            const pos = this.renderer.screenToBench(lx, ly, 0);
            target = this.engine.createObject('beaker_250', pos.wx, 0, pos.wz);
          }
          const amt = parseFloat(document.getElementById('doseAmount').value) || 25;
          const unit = document.getElementById('doseUnit').value;
          this.engine.addReagent(target, payload.chemId, amt, unit, this.selectedConc);
          this.engine.selectedId = target.id;
          this.refreshInspector(true);
          this.rebuildFloatingControls();
        }
      });
    }

    /** 3D 画布鼠标交互：左键拖器材（倾倒/放上热台/天平/本生灯）、右键或空白处拖拽旋转 3D 镜头、滚轮缩放 */
    _bindCanvas3DEvents() {
      const canvas = this.renderer.canvas;
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      const getLocal = (e) => {
        const r = canvas.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };

      canvas.addEventListener('pointerdown', (e) => {
        const { x, y } = getLocal(e);
        this._activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;

        // 双指触控：进入手机双指捏合缩放模式，取消单指拖拽防误触
        if (this._activePointers.size >= 2) {
          this.isDragging = false;
          this.draggingObj = null;
          this.isOrbiting = false;
          if (this.engine.physics) this.engine.physics.draggingId = null;
          const pts = Array.from(this._activePointers.values());
          this._lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          return;
        }

        // 若处于「点选倾倒」或「点选放上设备」单手引导模式，点中目标立即执行！
        if (this.pendingAction) {
          const src = this.engine.getObject(this.engine.selectedId);
          const dst = this.renderer.hitTest(x, y, src ? src.id : null);
          if (src && dst) {
            if (this.pendingAction === 'pour' && this.engine.isContainer(dst)) {
              this.engine.transfer(src, dst, this.engine.pourFraction);
              this.engine.selectedId = dst.id;
              this.refreshInspector(true);
              this._setPendingAction(null);
              return;
            }
            if (this.pendingAction === 'place' && this._canInteract(src, dst)) {
              if (dst.kind === 'heater') {
                src.wx = dst.wx; src.wz = dst.wz; src.wy = 1.24;
              } else if (['hotplate', 'balance', 'waterbath', 'furnace', 'ultrasonic', 'vortex'].includes(dst.kind)) {
                src.wx = dst.wx; src.wz = dst.wz; src.wy = (dst.height3d || 0.42) + 0.20;
              } else if (dst.kind === 'cooler' || dst.kind === 'cryo') {
                src.wx = dst.wx; src.wz = dst.wz; src.wy = 0.22;
              } else {
                this.engine.handleToolDrop(src, dst);
              }
              this.refreshInspector(true);
              this._setPendingAction(null);
              return;
            }
          }
          this._setPendingAction(null);
        }

        // 右键或中键直接旋转 3D 镜头
        if (e.button === 2 || e.button === 1 || e.altKey) {
          this.isOrbiting = true;
          canvas.setPointerCapture(e.pointerId);
          canvas.style.cursor = 'move';
          return;
        }

        const hit = this.renderer.hitTest(x, y);
        if (hit) {
          this.engine.selectedId = hit.id;
          this.draggingObj = hit;
          this.isDragging = true;
          this.renderer.dragId = hit.id;
          if (this.engine.physics) this.engine.physics.draggingId = hit.id;
          const bp = this.renderer.screenToBench(x, y, hit.wy);
          this.dragOffsetX = hit.wx - bp.wx;
          this.dragOffsetZ = hit.wz - bp.wz;
          canvas.setPointerCapture(e.pointerId);
          canvas.style.cursor = 'grabbing';
          this.refreshInspector(true);
        } else {
          this.isOrbiting = true;
          canvas.setPointerCapture(e.pointerId);
          canvas.style.cursor = 'move';
        }
      });

      canvas.addEventListener('pointermove', (e) => {
        const { x, y } = getLocal(e);
        if (this._activePointers.has(e.pointerId)) {
          this._activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }

        // 双指捏合缩放处理
        if (this._activePointers.size >= 2) {
          const pts = Array.from(this._activePointers.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (this._lastPinchDist > 0) {
            const delta = this._lastPinchDist - dist;
            if (Math.abs(delta) > 1.2) {
              this.renderer.zoomBy(delta * 4);
            }
          }
          this._lastPinchDist = dist;
          return;
        }

        if (this.isOrbiting) {
          const dx = e.clientX - this.lastPointerX;
          const dy = e.clientY - this.lastPointerY;
          this.lastPointerX = e.clientX;
          this.lastPointerY = e.clientY;
          this.renderer.orbitBy(dx, dy);
          return;
        }

        if (this.isDragging && this.draggingObj) {
          const obj = this.draggingObj;
          const bp = this.renderer.screenToBench(x, y, 0);
          obj.wx = Math.max(-4.3, Math.min(4.3, bp.wx + this.dragOffsetX));
          obj.wz = Math.max(-1.85, Math.min(1.85, bp.wz + this.dragOffsetZ));

          // 检查 3D 邻近设备（支持自动吸附放置于热台/天平/本生灯三脚架/冰浴，或倾倒至其他容器）
          const near = this._findNearestInteractable3D(obj);
          if (near) {
            this.renderer.dragTargetId = near.id;
            if (obj.kind === 'vessel' && near.kind === 'vessel') {
              obj.liftY = 0.78;
              obj.tiltAngle = obj.wx <= near.wx ? -0.52 : 0.52;
            } else if (obj.kind === 'vessel' && near.kind === 'heater') {
              obj.liftY = 1.06 - obj.wy;
              obj.tiltAngle = 0;
            } else if (obj.kind === 'vessel' && (near.kind === 'hotplate' || near.kind === 'balance')) {
              obj.liftY = (near.height3d || 0.36) - obj.wy;
              obj.tiltAngle = 0;
            } else {
              obj.liftY = 0.25;
              obj.tiltAngle = 0;
            }
          } else {
            this.renderer.dragTargetId = null;
            obj.liftY = 0.08;
            obj.tiltAngle = 0;
            obj.wy = 0;
          }
        } else {
          const hit = this.renderer.hitTest(x, y);
          this.renderer.hoverId = hit ? hit.id : null;
          canvas.style.cursor = hit ? 'grab' : 'default';
        }
      });

      const endPointer = (e) => {
        if (e && e.pointerId !== undefined) {
          this._activePointers.delete(e.pointerId);
          if (this._activePointers.size < 2) this._lastPinchDist = 0;
        }
        if (this.isOrbiting) {
          this.isOrbiting = false;
          canvas.style.cursor = 'default';
          return;
        }
        if (!this.isDragging || !this.draggingObj) return;

        const obj = this.draggingObj;
        const target = this.renderer.dragTargetId ? this.engine.getObject(this.renderer.dragTargetId) : null;
        obj.tiltAngle = 0;
        obj.liftY = 0;

        if (target) {
          if (obj.kind === 'dropper' || obj.kind === 'rod' || obj.kind === 'splint' || obj.kind === 'flamewire' || obj.kind === 'washbottle' || obj.kind === 'phpaper' || obj.kind === 'funnel' || obj.kind === 'gassyringe') {
            this.engine.handleToolDrop(obj, target);
            obj.wy = 0;
          } else if (obj.kind === 'vessel' && target.kind === 'heater') {
            // 释放至三脚架上方微小高度，由重力真实轻落到石棉网上！
            obj.wx = target.wx;
            obj.wz = target.wz;
            obj.wy = 1.24;
          } else if (obj.kind === 'vessel' && (target.kind === 'hotplate' || target.kind === 'balance' || target.kind === 'waterbath' || target.kind === 'furnace' || target.kind === 'ultrasonic' || target.kind === 'vortex')) {
            obj.wx = target.wx;
            obj.wz = target.wz;
            obj.wy = (target.height3d || 0.42) + 0.20;
          } else if (obj.kind === 'vessel' && target.kind === 'cooler') {
            obj.wx = target.wx;
            obj.wz = target.wz;
            obj.wy = 0.22;
            this.engine.playSound('pour');
          } else if (this.engine.isContainer(obj) && this.engine.isContainer(target)) {
            this.engine.transfer(obj, target, this.engine.pourFraction);
            obj.wx = Math.max(-4.1, Math.min(4.1, target.wx + (obj.wx <= target.wx ? -1.05 : 1.05)));
            obj.wz = target.wz;
            obj.wy = 0.26; // 倾倒完毕后以真实重力轻放回实验台面
          }
          this.refreshInspector(true);
        } else {
          // 自由释放时保留当前抬升高度，让重力引擎自然落地并保留轻推滑行惯性！
          obj.wy = Math.max(0.14, obj.wy);
        }

        if (this.engine.physics) this.engine.physics.draggingId = null;
        this.draggingObj = null;
        this.isDragging = false;
        this.renderer.dragId = null;
        this.renderer.dragTargetId = null;
        canvas.style.cursor = 'default';
      };

      canvas.addEventListener('pointerup', endPointer);
      canvas.addEventListener('pointercancel', endPointer);
      canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        this.renderer.zoomBy(e.deltaY);
      }, { passive: false });
    }

    /** 查找与被拖拽器材在 3D XZ 平面最接近的可交互目标 */
    _findNearestInteractable3D(src) {
      let best = null;
      let bestD = 0.88;
      for (const dst of this.engine.objects) {
        if (dst.id === src.id) continue;
        if (!this._canInteract(src, dst)) continue;
        const d = Math.hypot(src.wx - dst.wx, src.wz - dst.wz);
        if (d < bestD) {
          bestD = d;
          best = dst;
        }
      }
      return best;
    }

    _canInteract(src, dst) {
      if (src.kind === 'vessel' && ['vessel', 'heater', 'hotplate', 'balance', 'cooler', 'centrifuge', 'waterbath', 'furnace', 'ultrasonic', 'vortex', 'cryo'].includes(dst.kind)) return true;
      if (['rod', 'splint', 'dropper', 'washbottle', 'phpaper', 'funnel', 'gassyringe'].includes(src.kind) && this.engine.isContainer(dst)) return true;
      if (src.kind === 'flamewire' && (this.engine.isContainer(dst) || dst.kind === 'heater')) return true;
      return false;
    }

    /** 重建设备专属浮动控制条（仅在增删设备或按钮状态切换时调用，避免每帧销毁 DOM） */
    rebuildFloatingControls() {
      const layer = document.getElementById('floatingControls');
      layer.innerHTML = '';
      this._floatWidgets.clear();

      for (const obj of this.engine.objects) {
        let w = null;
        if (obj.kind === 'heater') {
          w = document.createElement('div');
          w.className = 'float-widget';
          w.innerHTML = `
            <button class="btn btn-xs ${obj.powerOn ? 'btn-primary' : 'btn-default'}" data-act="toggle">${obj.powerOn ? '熄火' : '点火'}</button>
            <input type="range" min="0.2" max="1" step="0.05" value="${obj.heatLevel}" title="调节火力" />
          `;
          w.querySelector('[data-act="toggle"]').addEventListener('click', () => {
            obj.powerOn = !obj.powerOn;
            this.engine.playSound('clink');
            this.rebuildFloatingControls();
          });
          w.querySelector('input').addEventListener('input', (e) => {
            obj.heatLevel = parseFloat(e.target.value);
          });
        } else if (obj.kind === 'waterbath' || obj.kind === 'furnace') {
          const isFurn = obj.kind === 'furnace';
          w = document.createElement('div');
          w.className = 'float-widget';
          w.innerHTML = `
            <button class="btn btn-xs ${obj.powerOn ? 'btn-primary' : 'btn-default'}" data-act="pwr">${obj.powerOn ? (isFurn ? '停止升温' : '关闭水浴') : (isFurn ? '开启马弗炉' : '开启水浴')}</button>
            <input type="range" min="0.1" max="1" step="0.05" value="${obj.heatLevel}" title="设定目标温度" />
          `;
          w.querySelector('[data-act="pwr"]').addEventListener('click', () => {
            obj.powerOn = !obj.powerOn;
            this.rebuildFloatingControls();
          });
          w.querySelector('input').addEventListener('input', (e) => {
            obj.heatLevel = parseFloat(e.target.value);
          });
        } else if (obj.kind === 'ultrasonic' || obj.kind === 'vortex' || obj.kind === 'rotovap' || obj.kind === 'uvlamp') {
          const lblMap = { ultrasonic: ['关闭超声', '40kHz 超声'], vortex: ['停止振荡', '3000RPM 振荡'], rotovap: ['停止旋蒸', '开启旋蒸'], uvlamp: ['关闭紫光', '开启 365nm UV'] };
          const [onLbl, offLbl] = lblMap[obj.kind];
          w = document.createElement('div');
          w.className = 'float-widget';
          w.innerHTML = `<button class="btn btn-xs ${obj.powerOn ? 'btn-primary' : 'btn-default'}" data-act="pwr">${obj.powerOn ? onLbl : offLbl}</button>`;
          w.querySelector('[data-act="pwr"]').addEventListener('click', () => {
            obj.powerOn = !obj.powerOn;
            this.rebuildFloatingControls();
          });
        } else if (obj.kind === 'hotplate') {
          w = document.createElement('div');
          w.className = 'float-widget';
          w.innerHTML = `
            <button class="btn btn-xs ${obj.powerOn ? 'btn-primary' : 'btn-default'}" data-act="heat">${obj.powerOn ? '加热:开' : '加热:关'}</button>
            <button class="btn btn-xs ${obj.stirOn ? 'btn-primary' : 'btn-default'}" data-act="stir">${obj.stirOn ? '搅拌:开' : '搅拌:关'}</button>
            <input type="range" min="0.1" max="1" step="0.05" value="${obj.heatLevel}" title="设定温度" />
          `;
          w.querySelector('[data-act="heat"]').addEventListener('click', () => {
            obj.powerOn = !obj.powerOn;
            this.rebuildFloatingControls();
          });
          w.querySelector('[data-act="stir"]').addEventListener('click', () => {
            obj.stirOn = !obj.stirOn;
            this.rebuildFloatingControls();
          });
          w.querySelector('input').addEventListener('input', (e) => {
            obj.heatLevel = parseFloat(e.target.value);
          });
        } else if (obj.kind === 'waterbath' || obj.kind === 'furnace') {
          const isFurn = obj.kind === 'furnace';
          w = document.createElement('div');
          w.className = 'float-widget';
          w.innerHTML = `
            <button class="btn btn-xs ${obj.powerOn ? 'btn-primary' : 'btn-default'}" data-act="pwr">${obj.powerOn ? (isFurn ? '停止升温' : '关闭水浴') : (isFurn ? '开启马弗炉' : '开启水浴')}</button>
            <input type="range" min="0.1" max="1" step="0.05" value="${obj.heatLevel}" title="设定目标温度" />
          `;
          w.querySelector('[data-act="pwr"]').addEventListener('click', () => {
            obj.powerOn = !obj.powerOn;
            this.rebuildFloatingControls();
          });
          w.querySelector('input').addEventListener('input', (e) => {
            obj.heatLevel = parseFloat(e.target.value);
          });
        } else if (obj.kind === 'ultrasonic' || obj.kind === 'vortex' || obj.kind === 'rotovap' || obj.kind === 'uvlamp') {
          const lblMap = { ultrasonic: ['关闭超声', '40kHz 超声'], vortex: ['停止振荡', '3000RPM 振荡'], rotovap: ['停止旋蒸', '开启旋蒸'], uvlamp: ['关闭紫光', '开启 365nm UV'] };
          const [onLbl, offLbl] = lblMap[obj.kind];
          w = document.createElement('div');
          w.className = 'float-widget';
          w.innerHTML = `<button class="btn btn-xs ${obj.powerOn ? 'btn-primary' : 'btn-default'}" data-act="pwr">${obj.powerOn ? onLbl : offLbl}</button>`;
          w.querySelector('[data-act="pwr"]').addEventListener('click', () => {
            obj.powerOn = !obj.powerOn;
            this.rebuildFloatingControls();
          });
        } else if (obj.kind === 'burette') {
          w = document.createElement('div');
          w.className = 'float-widget';
          w.innerHTML = `
            <button class="btn btn-xs btn-default" data-act="drop">+0.5 mL</button>
            <button class="btn btn-xs btn-default" data-act="drop2">+2 mL</button>
            <button class="btn btn-xs ${obj.valveOpen ? 'btn-primary' : 'btn-default'}" data-act="valve">${obj.valveOpen ? '关旋塞' : '连滴'}</button>
          `;
          const doDrop = (vol) => {
            const under = this.engine.findVesselBelow(obj);
            if (!under) {
              this.engine.emitFeedback('请将锥形瓶或烧杯放置于滴定管尖嘴正下方', 'warn');
              return;
            }
            this.engine.dispenseVolume(obj, under, vol);
            this.engine.selectedId = under.id;
            this.refreshInspector(true);
          };
          w.querySelector('[data-act="drop"]').addEventListener('click', () => doDrop(0.5));
          w.querySelector('[data-act="drop2"]').addEventListener('click', () => doDrop(2.0));
          w.querySelector('[data-act="valve"]').addEventListener('click', () => {
            obj.valveOpen = !obj.valveOpen;
            this.rebuildFloatingControls();
          });
        } else if (obj.kind === 'balance') {
          w = document.createElement('div');
          w.className = 'float-widget';
          w.innerHTML = `
            <button class="btn btn-xs btn-default" data-act="tare">去皮 (Tare)</button>
            <button class="btn btn-xs btn-default" data-act="zero">清零</button>
          `;
          w.querySelector('[data-act="tare"]').addEventListener('click', () => {
            obj.tareOffset = obj._lastMeasuredGross || 0;
          });
          w.querySelector('[data-act="zero"]').addEventListener('click', () => {
            obj.tareOffset = 0;
          });
        } else if (obj.kind === 'centrifuge') {
          w = document.createElement('div');
          w.className = 'float-widget';
          w.innerHTML = `<button class="btn btn-xs ${obj.powerOn ? 'btn-primary' : 'btn-default'}" data-act="spin">${obj.powerOn ? '停止离心' : '6000 RPM 离心'}</button>`;
          w.querySelector('[data-act="spin"]').addEventListener('click', () => {
            obj.powerOn = !obj.powerOn;
            this.rebuildFloatingControls();
          });
        } else if (obj.kind === 'electrolysis') {
          w = document.createElement('div');
          w.className = 'float-widget';
          w.innerHTML = `
            <button class="btn btn-xs ${obj.powerOn ? 'btn-primary' : 'btn-default'}" data-act="pwr">${obj.powerOn ? '断电' : '通电电解'}</button>
            <input type="range" min="0.1" max="1" step="0.05" value="${obj.heatLevel}" title="调节直流电压 (2-24V)" />
          `;
          w.querySelector('[data-act="pwr"]').addEventListener('click', () => {
            obj.powerOn = !obj.powerOn;
            this.engine.playSound('clink');
            this.rebuildFloatingControls();
          });
          w.querySelector('input').addEventListener('input', (e) => {
            obj.heatLevel = parseFloat(e.target.value);
          });
        } else if (obj.kind === 'waterbath' || obj.kind === 'furnace') {
          const isFurn = obj.kind === 'furnace';
          w = document.createElement('div');
          w.className = 'float-widget';
          w.innerHTML = `
            <button class="btn btn-xs ${obj.powerOn ? 'btn-primary' : 'btn-default'}" data-act="pwr">${obj.powerOn ? (isFurn ? '停止升温' : '关闭水浴') : (isFurn ? '开启马弗炉' : '开启水浴')}</button>
            <input type="range" min="0.1" max="1" step="0.05" value="${obj.heatLevel}" title="设定目标温度" />
          `;
          w.querySelector('[data-act="pwr"]').addEventListener('click', () => {
            obj.powerOn = !obj.powerOn;
            this.rebuildFloatingControls();
          });
          w.querySelector('input').addEventListener('input', (e) => {
            obj.heatLevel = parseFloat(e.target.value);
          });
        } else if (obj.kind === 'ultrasonic' || obj.kind === 'vortex' || obj.kind === 'rotovap' || obj.kind === 'uvlamp') {
          const lblMap = { ultrasonic: ['关闭超声', '40kHz 超声'], vortex: ['停止振荡', '3000RPM 振荡'], rotovap: ['停止旋蒸', '开启旋蒸'], uvlamp: ['关闭紫光', '开启 365nm UV'] };
          const [onLbl, offLbl] = lblMap[obj.kind];
          w = document.createElement('div');
          w.className = 'float-widget';
          w.innerHTML = `<button class="btn btn-xs ${obj.powerOn ? 'btn-primary' : 'btn-default'}" data-act="pwr">${obj.powerOn ? onLbl : offLbl}</button>`;
          w.querySelector('[data-act="pwr"]').addEventListener('click', () => {
            obj.powerOn = !obj.powerOn;
            this.rebuildFloatingControls();
          });
        }

        if (w) {
          layer.appendChild(w);
          this._floatWidgets.set(obj.id, { el: w, obj });
        }
      }
      this.update3DOverlays();
    }

    /** 每帧将 3D 世界坐标实时投影到屏幕，更新浮动控制条与简洁 3D 标签 */
    update3DOverlays() {
      const W = this.renderer.width;
      const H = this.renderer.height;

      // 1. 同步浮动控制条屏幕位置
      for (const { el, obj } of this._floatWidgets.values()) {
        let p;
        if (obj.kind === 'burette') {
          p = this.renderer.projectToScreen(obj.wx + 0.62, obj.wy + 1.88, obj.wz);
        } else {
          p = this.renderer.projectToScreen(obj.wx, obj.wy - 0.05, obj.wz + 0.55);
        }
        if (!p.visible) {
          el.style.display = 'none';
        } else {
          el.style.display = 'flex';
          const cx = Math.max(84, Math.min(W - 84, p.x));
          const maxBottom = W <= 900 ? Math.max(96, H - 76) : Math.max(60, H - 36);
          const cy = Math.max(14, Math.min(maxBottom, p.y));
          el.style.left = `${cx}px`;
          el.style.top = `${cy}px`;
        }
      }

      // 2. 更新简洁 3D 器材名称与拖拽提示（手机窄屏启用紧凑胶囊 + 碰撞避让防重叠）
      const labelLayer = document.getElementById('labels3DLayer');
      const isCompact = W <= 600;
      const placed = [];
      let html = '';
      for (const obj of this.engine.objects) {
        const isSel = obj.id === this.engine.selectedId;
        const isHov = obj.id === this.renderer.hoverId;
        const m = this.engine.isContainer(obj) ? this.engine.computeMetrics(obj) : null;
        if (!isSel && !isHov && !(m && m.volumeMl > 0.1)) continue;

        const yOff = obj.kind === 'burette' ? (obj.wy + 2.88) : (obj.wy + (obj.height3d || 1.0) + 0.16);
        const p = this.renderer.projectToScreen(obj.wx, yOff, obj.wz);
        if (!p.visible || p.x < 10 || p.x > W - 10 || p.y < 10 || p.y > H - 20) continue;

        if (isCompact) {
          const shortName = String(obj.label || '').replace(/^\d+\s*mL\s*/i, '');
          const estW = Math.max(54, Math.min(108, shortName.length * 10 + 18));
          const estH = 22;
          const cx = Math.max(estW / 2 + 6, Math.min(W - estW / 2 - 6, p.x));
          let top = Math.max(84, p.y - 24);
          // 与已有胶囊碰撞时向上错位 26px，杜绝遮挡
          for (let tries = 0; tries < 4; tries++) {
            const hit = placed.some((b) => Math.abs(b.cx - cx) < (b.w + estW) * 0.48 && Math.abs(b.top - top) < estH + 3);
            if (!hit) break;
            top = Math.max(58, top - 26);
          }
          placed.push({ cx, top, w: estW });
          html += `<div class="label-3d compact ${isSel ? 'selected' : ''}" style="left:${cx.toFixed(1)}px;top:${top.toFixed(1)}px"><div class="label-3d-name">${shortName}</div></div>`;
        } else {
          const sub = m && m.volumeMl > 0.05
            ? `<div class="label-3d-sub">${m.volumeMl.toFixed(0)}mL · ${obj.temp.toFixed(1)}°C · pH ${m.ph.toFixed(1)}</div>`
            : '';
          html += `<div class="label-3d ${isSel ? 'selected' : ''}" style="left:${p.x.toFixed(1)}px;top:${Math.max(6, p.y - 26).toFixed(1)}px"><div class="label-3d-name">${obj.label}</div>${sub}</div>`;
        }
      }

      // 拖拽交互悬浮提示
      if (this.isDragging && this.draggingObj && this.renderer.dragTargetId) {
        const src = this.draggingObj;
        const dst = this.engine.getObject(this.renderer.dragTargetId);
        if (dst) {
          let tip = '';
          if (src.kind === 'vessel' && dst.kind === 'vessel') tip = `松开倾倒 ${Math.round(this.engine.pourFraction * 100)}%`;
          else if (src.kind === 'vessel' && dst.kind === 'heater') tip = '松开置于三脚架石棉网加热';
          else if (src.kind === 'vessel' && dst.kind === 'hotplate') tip = '松开置于磁力搅拌加热台';
          else if (src.kind === 'vessel' && dst.kind === 'balance') tip = '松开置于分析天平称量';
          else if (src.kind === 'vessel' && dst.kind === 'cooler') tip = '松开浸入冰水浴制冷';
          else if (src.kind === 'rod') tip = '松开搅拌溶液';
          else if (src.kind === 'splint') tip = '松开检验瓶口气体';
          else if (src.kind === 'flamewire') tip = dst.kind === 'heater' ? '松开进行焰色反应' : '松开蘸取金属离子';
          else if (src.kind === 'washbottle') tip = '松开喷淋 20 mL 蒸馏水';
          else if (src.kind === 'phpaper') tip = '松开蘸取试液比色测 pH';
          else if (src.kind === 'funnel') tip = '松开过滤分离沉淀与滤液';
          else if (src.kind === 'gassyringe') tip = '松开收集并测量气体体积';
          else if (src.kind === 'vessel' && dst.kind === 'furnace') tip = '松开置于 1000°C 马弗炉高温煅烧';
          else if (src.kind === 'vessel' && dst.kind === 'waterbath') tip = '松开置于恒温水浴锅加热';
          else if (src.kind === 'vessel' && dst.kind === 'ultrasonic') tip = '松开置于超声波分散仪';
          else if (src.kind === 'vessel' && dst.kind === 'vortex') tip = '松开置于漩涡振荡器混匀';
          else if (src.kind === 'vessel' && dst.kind === 'cryo') tip = '松开靠近液氮杜瓦急冷至 -78°C';
          else if (src.kind === 'dropper') tip = this.engine.computeMetrics(src).volumeMl < 0.15 ? '松开吸取溶液' : '松开精准滴加';

          if (tip) {
            const p = this.renderer.projectToScreen(dst.wx, dst.wy + (dst.height3d || 1.0) + 0.45, dst.wz);
            html += `<div class="action-3d-pill" style="left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px">${tip}</div>`;
          }
        }
      }

      labelLayer.innerHTML = html;
    }

    /** 刷新右侧物化数据、化学式组分表、顶部快捷栏和状态栏 */
    refreshInspector(forceTable) {
      document.getElementById('statVesselCount').textContent = String(this.engine.objects.length);
      document.getElementById('statReactionCount').textContent = String(this.engine.totalReactionEvents);

      const obj = this.engine.getObject(this.engine.selectedId);
      const quickBar = document.getElementById('selectedActions');
      const emptyEl = document.getElementById('inspectorEmpty');
      const contentEl = document.getElementById('inspectorContent');

      if (!obj) {
        quickBar.style.display = 'none';
        emptyEl.style.display = 'block';
        contentEl.style.display = 'none';
        return;
      }

      quickBar.style.display = 'flex';
      document.getElementById('selectedNameBadge').textContent = obj.label;
      const isCont = this.engine.isContainer(obj);
      document.getElementById('btnStirVessel').style.display = isCont ? '' : 'none';
      document.getElementById('btnFilterVessel').style.display = isCont ? '' : 'none';
      document.getElementById('btnEmptyVessel').style.display = isCont ? '' : 'none';
      document.getElementById('btnPourMode').style.display = isCont ? '' : 'none';
      const btnTP = document.getElementById('btnTapPour');
      const btnTPl = document.getElementById('btnTapPlace');
      if (btnTP) btnTP.style.display = isCont ? '' : 'none';
      if (btnTPl) btnTPl.style.display = (isCont || ['rod', 'splint', 'flamewire', 'dropper', 'washbottle', 'phpaper', 'funnel', 'gassyringe'].includes(obj.kind)) ? '' : 'none';

      // 更新手机端顶部实时 HUD 精简条
      const mobHud = document.getElementById('mobileHudBar');
      if (mobHud) {
        if (isCont) {
          const hm = this.engine.computeMetrics(obj);
          document.getElementById('mobHudName').textContent = obj.label;
          document.getElementById('mobHudMetrics').textContent = `${obj.temp.toFixed(1)}°C · pH ${hm.hasLiquid ? hm.ph.toFixed(2) : '--'} · ${hm.volumeMl.toFixed(0)}mL`;
          mobHud.style.display = '';
        } else {
          document.getElementById('mobHudName').textContent = obj.label;
          document.getElementById('mobHudMetrics').textContent = '已选中设备';
          mobHud.style.display = '';
        }
      }

      if (!isCont) {
        emptyEl.style.display = 'block';
        emptyEl.querySelector('.empty-title').textContent = obj.label;
        emptyEl.querySelector('p').textContent = obj.spec.desc;
        contentEl.style.display = 'none';
        return;
      }

      emptyEl.style.display = 'none';
      contentEl.style.display = 'flex';

      const m = this.engine.computeMetrics(obj);
      document.getElementById('inspName').textContent = obj.label;
      document.getElementById('inspCapacity').textContent = `${m.volumeMl.toFixed(1)} / ${obj.spec.capacity} mL`;

      let stateText = '室温平衡';
      if (m.isBoiling) stateText = `沸腾汽化中 (沸点 ${m.boilingPoint.toFixed(1)} °C)`;
      else if (this.engine.simTime - obj.lastActiveRxnTime < 1.2) stateText = '化学反应进行中';
      else if (obj.temp > 45) stateText = '受热升温状态';
      else if (obj.temp < 10) stateText = '低温冷却状态';
      else if (m.solidVolMl > 0.01 && m.hasLiquid) stateText = '固液共存（可过滤分离）';
      else if (m.volumeMl <= 0.01) stateText = '空容器';
      document.getElementById('inspStateSummary').textContent = stateText;

      const swatch = document.getElementById('inspColorSwatch');
      if (m.hasLiquid) {
        const c = m.liquidColor;
        swatch.style.background = `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0.35, c[3])})`;
      } else if (m.solidColor) {
        swatch.style.background = `rgb(${m.solidColor[0]},${m.solidColor[1]},${m.solidColor[2]})`;
      } else {
        swatch.style.background = '#f1f5f9';
      }

      document.getElementById('kpiTemp').textContent = `${obj.temp.toFixed(1)} °C`;
      document.getElementById('kpiKelvin').textContent = `${(obj.temp + 273.15).toFixed(1)} K`;
      document.getElementById('kpiPH').textContent = m.hasLiquid ? m.ph.toFixed(2) : '--';
      document.getElementById('kpiPHDesc').textContent = !m.hasLiquid ? '无液相'
        : m.ph < 3 ? '强酸性' : m.ph < 6.5 ? '弱酸性' : m.ph <= 7.5 ? '中性' : m.ph < 11 ? '弱碱性' : '强碱性';
      document.getElementById('kpiMass').textContent = `${m.totalMass.toFixed(2)} g`;
      document.getElementById('kpiVol').textContent = `总重 ${m.grossMass.toFixed(1)} g`;
      document.getElementById('kpiCond').textContent = `${m.conductivity.toFixed(1)} mS/cm`;
      document.getElementById('kpiIonic').textContent = `I = ${m.ionicStrength.toFixed(2)} M`;

      // 实时物理热力学条：密度、依数性沸点、安托万蒸气压、实时热通量
      document.getElementById('physRho').textContent = m.bulkDensity > 0 ? m.bulkDensity.toFixed(2) : '--';
      document.getElementById('physTb').textContent = m.hasLiquid ? m.boilingPoint.toFixed(1) : '--';
      document.getElementById('physPvap').textContent = m.hasLiquid ? m.vaporPressureKPa.toFixed(1) : '--';
      const heatW = obj.phys ? obj.phys.heatFluxW : 0;
      document.getElementById('physHeat').textContent = `${heatW >= 0 ? '+' : ''}${Math.round(heatW)}`;

      const phPct = m.hasLiquid ? (m.ph / 14) * 100 : 50;
      document.getElementById('phPointer').style.left = `${phPct.toFixed(1)}%`;

      this._drawTelemetryChart(obj);

      if (forceTable) {
        const tbody = document.getElementById('compTableBody');
        const rows = Object.entries(obj.contents)
          .filter(([, mol]) => mol > 1e-7)
          .map(([id, mol]) => ({ id, mol, chem: ChemLab.CHEMICALS[id] }))
          .filter((r) => r.chem)
          .sort((a, b) => (b.mol * b.chem.M) - (a.mol * a.chem.M));

        document.getElementById('compCount').textContent = `${rows.length} 种`;
        const volL = Math.max(0.0001, m.liquidVolMl / 1000);

        if (rows.length === 0) {
          tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#768296;padding:10px;">容器为空</td></tr>';
        } else {
          tbody.innerHTML = rows.map((r) => {
            const massG = r.mol * r.chem.M;
            const molText = r.mol < 0.01 ? `${(r.mol * 1000).toFixed(2)} mmol` : `${r.mol.toFixed(4)} mol`;
            const isSolidNow = !r.chem.soluble || (r.chem.state === 's' && !m.hasLiquid);
            const stateLbl = r.chem.state === 'l' ? 'l' : isSolidNow ? 's' : 'aq';
            const concText = stateLbl === 'aq' ? `${(r.mol / volL).toFixed(2)} M` : `${((massG / Math.max(1e-6, m.totalMass)) * 100).toFixed(1)}%`;
            return `
              <tr>
                <td>
                  <span class="comp-formula">${r.chem.formulaHtml}</span>
                  <span class="comp-name">${r.chem.name}</span>
                </td>
                <td><span class="state-tag ${stateLbl}">${stateLbl}</span></td>
                <td class="r num-cell">${molText}</td>
                <td class="r num-cell">${massG.toFixed(2)} g<br/><span style="color:#768296">${concText}</span></td>
              </tr>
            `;
          }).join('');
        }

        const gasEntries = Object.entries(obj.gasProduced).filter(([, mol]) => mol > 1e-6);
        const gasSec = document.getElementById('gasSection');
        if (gasEntries.length > 0) {
          gasSec.style.display = 'block';
          document.getElementById('gasBadges').innerHTML = gasEntries.map(([gid, gmol]) => {
            const gc = ChemLab.CHEMICALS[gid];
            const volMlSTP = gmol * 24500;
            return `<span class="gas-badge">${gc ? gc.formulaHtml : gid}↑ ${(gmol * 1000).toFixed(1)} mmol (${volMlSTP.toFixed(0)} mL)</span>`;
          }).join('');
        } else {
          gasSec.style.display = 'none';
        }
      }
    }

    _drawTelemetryChart(obj) {
      const canvas = document.getElementById('telemetryChart');
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = '#e5e9f0';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        const gy = (h * i) / 4;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      const data = obj.history;
      if (!data || data.length < 2) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('实时采集中...', w / 2, h / 2 + 4);
        return;
      }

      const maxT = Math.max(100, ...data.map((d) => d.temp + 10));
      const minT = Math.min(0, ...data.map((d) => d.temp - 5));
      const n = data.length;

      ctx.strokeStyle = '#d95319';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      data.forEach((pt, idx) => {
        const px = (idx / (n - 1)) * (w - 8) + 4;
        const py = h - 6 - ((pt.temp - minT) / Math.max(1, maxT - minT)) * (h - 14);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.strokeStyle = '#1d4ed8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      data.forEach((pt, idx) => {
        const px = (idx / (n - 1)) * (w - 8) + 4;
        const py = h - 6 - (pt.ph / 14) * (h - 14);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '9px Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${Math.round(maxT)}°C`, 4, 10);
      ctx.fillText(`${Math.round(minT)}°C`, 4, h - 3);
      ctx.textAlign = 'right';
      ctx.fillText('pH 14', w - 4, 10);
      ctx.fillText('pH 0', w - 4, h - 3);
    }

    _renderReactionLog() {
      const container = document.getElementById('reactionLogList');
      if (this.engine.reactionLog.length === 0) {
        container.innerHTML = '<div class="log-placeholder">混合反应物或加热触发化学反应后，此处将记录配平化学方程式、离子方程式、反应焓 ΔH 及宏观现象。</div>';
        return;
      }
      container.innerHTML = this.engine.reactionLog.map((item) => {
        const rxn = item.rxn;
        const cls = this._rxnClass(rxn);
        const dhSign = rxn.enthalpy < 0 ? `${rxn.enthalpy} kJ/mol (放热)` : `+${rxn.enthalpy} kJ/mol (吸热)`;
        return `
          <div class="log-entry ${cls}">
            <div class="log-top">
              <span>${item.vesselLabel} · t=${item.time.toFixed(1)}s</span>
              <span class="log-type-badge">${rxn.type}</span>
            </div>
            <div class="log-eq">${rxn.eqHtml}</div>
            ${rxn.ionicHtml ? `<div class="log-ionic">离子式: ${rxn.ionicHtml}</div>` : ''}
            <div class="log-meta"><span>ΔH = ${dhSign}</span></div>
            <div class="log-phenom">${rxn.phenomenon}</div>
          </div>
        `;
      }).join('');
    }

    _rxnClass(rxn) {
      if (rxn.effects && rxn.effects.precip) return 'precip';
      if (rxn.effects && rxn.effects.gas) return 'gas';
      return rxn.enthalpy < 0 ? 'exo' : 'endo';
    }

    _showToast(titleHtml, desc, kind) {
      const stack = document.getElementById('reactionToastContainer');
      const el = document.createElement('div');
      el.className = `rxn-toast ${kind || ''}`;
      el.innerHTML = `
        <div class="rxn-toast-eq">${titleHtml}</div>
        ${desc ? `<div class="rxn-toast-desc">${desc}</div>` : ''}
      `;
      stack.appendChild(el);
      while (stack.children.length > 3) stack.removeChild(stack.firstChild);
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 4500);
    }

    _exportSelectedCSV() {
      const obj = this.engine.getObject(this.engine.selectedId);
      if (!obj || !this.engine.isContainer(obj)) {
        this.engine.emitFeedback('请先选中一个容器以导出监测数据', 'warn');
        return;
      }
      const lines = ['Time(s),Temperature(C),pH,Volume(mL)'];
      for (const pt of obj.history) lines.push(`${pt.t},${pt.temp},${pt.ph},${pt.vol}`);
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chembench_${obj.label.replace(/\s+/g, '_')}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }

    _buildPeriodicTable() {
      const grid = document.getElementById('periodicGrid');
      const bar = document.getElementById('ptDetailBar');
      grid.innerHTML = '';
      for (const el of ChemLab.ELEMENTS) {
        const [num, sym, name, mass, row, col, cat, val] = el;
        const cell = document.createElement('div');
        cell.className = `pt-cell pt-${cat}`;
        cell.style.gridRow = String(row);
        cell.style.gridColumn = String(col);
        cell.innerHTML = `<div class="pt-num">${num}</div><div class="pt-sym">${sym}</div><div class="pt-name">${name}</div><div class="pt-mass">${mass}</div>`;
        const showInfo = () => {
          bar.innerHTML = `
            <strong>${num} ${sym} · ${name}</strong>
            <span>相对原子质量: <b>${mass}</b></span>
            <span>分类: <b>${ChemLab.ELEMENT_CAT_NAMES[cat] || cat}</b></span>
            <span>周期/族: 第 ${row > 7 ? (row === 9 ? '6 (镧系)' : '7 (锕系)') : row} 周期 · 第 ${col} 纵列</span>
            <span>常见化合价: <b>${val}</b></span>
          `;
        };
        cell.addEventListener('mouseenter', showInfo);
        cell.addEventListener('click', showInfo);
        grid.appendChild(cell);
      }
    }

    _buildReactionsModal() {
      const list = document.getElementById('rxnEncyclopediaList');
      const search = document.getElementById('rxnSearch');
      document.getElementById('totalRxnCount').textContent = String(ChemLab.REACTIONS.length);
      const render = (q) => {
        const filtered = ChemLab.REACTIONS.filter((r) => !q || `${r.name} ${r.type} ${r.eqHtml} ${r.phenomenon}`.toLowerCase().includes(q));
        list.innerHTML = filtered.map((r) => `
          <div class="rxn-card">
            <div class="rxn-card-eq">${r.eqHtml}</div>
            <div class="rxn-card-meta">
              <span>${r.type}</span>
              <span>ΔH = ${r.enthalpy > 0 ? '+' : ''}${r.enthalpy} kJ/mol</span>
              ${r.minTemp ? `<span>需加热 ≥ ${r.minTemp}°C</span>` : ''}
              ${r.catalyst ? `<span>催化剂: ${r.catalyst.join('/')}</span>` : ''}
            </div>
            <div class="rxn-card-desc">${r.phenomenon}</div>
          </div>
        `).join('');
      };
      render('');
      search.addEventListener('input', (e) => render(e.target.value.trim().toLowerCase()));
    }

    /** 12 组立体 3D 经典实验一键布置 */
    loadPreset(key) {
      const selector = document.getElementById('presetSelect');
      selector.value = key;
      this.currentExperimentName = key ? (selector.selectedOptions[0]?.textContent?.split(' (')[0].replace(/^\d+\s*·\s*/, '') || '预设实验') : '自由实验';
      this.engine.clearBench();
      this.renderer.setCameraPreset('default');
      const place = (id, wx, wy, wz) => this.engine.createObject(id, wx, wy || 0, wz || 0.15);

      if (!key) {
        const b1 = place('beaker_250', -0.9, 0, 0.2);
        place('erlenmeyer_250', 0.9, 0, 0.2);
        this.engine.selectedId = b1.id;
      } else if (key === 'titration') {
        const bur = place('burette_50', 0.1, 0, 0.15);
        this.engine.addReagent(bur, 'NaOH', 45, 'mL', 1.0);
        const flask = place('erlenmeyer_250', 0.1, 0, 0.15);
        this.engine.addReagent(flask, 'HCl', 25, 'mL', 1.0);
        this.engine.addReagent(flask, 'Phenolphthalein', 3, 'mL', 0.05);
        place('ph_meter', -1.05, 0, 0.35);
        this.engine.selectedId = flask.id;
        this._showToast('已布置：3D 酸碱中和滴定装置', '点击滴定管右侧 "+0.5 mL" 或 "连滴" 观察酚酞变色与 pH 滴定曲线，可右键拖动旋转 3D 视角', 'info');
      } else if (key === 'sodium_water') {
        const b1 = place('beaker_500', -0.45, 0, 0.2);
        this.engine.addReagent(b1, 'H2O', 220, 'mL', 1.0);
        this.engine.addReagent(b1, 'Phenolphthalein', 4, 'mL', 0.05);
        const dish = place('evap_dish', 1.45, 0, 0.3);
        this.engine.addReagent(dish, 'Na', 1.2, 'g', 1.0);
        place('splint', -1.95, 0, 0.45);
        this.engine.selectedId = b1.id;
        this._showToast('已布置：金属钠与水剧烈反应', '将右侧蒸发皿中的金属钠拖至 500 mL 大烧杯上方倾倒！', 'exo');
      } else if (key === 'golden_rain') {
        const b1 = place('beaker_250', -0.95, 0, 0.25);
        this.engine.addReagent(b1, 'PbNO32', 85, 'mL', 1.0);
        const b2 = place('beaker_250', 0.95, 0, 0.25);
        this.engine.addReagent(b2, 'KI', 85, 'mL', 2.0);
        this.engine.selectedId = b1.id;
        this._showToast('已布置：黄金雨实验', '将碘化钾烧杯拖至硝酸铅烧杯上方倾倒，瞬间析出金黄色 PbI₂ 沉淀！', 'precip');
      } else if (key === 'iron_complex') {
        const b1 = place('beaker_250', -1.6, 0, 0.25);
        this.engine.addReagent(b1, 'FeCl3', 70, 'mL', 1.0);
        const b2 = place('beaker_250', 0.0, 0, 0.25);
        this.engine.addReagent(b2, 'KSCN', 45, 'mL', 1.0);
        const b3 = place('beaker_250', 1.6, 0, 0.25);
        this.engine.addReagent(b3, 'K4FeCN6', 45, 'mL', 1.0);
        this.engine.selectedId = b1.id;
        this._showToast('已布置：Fe³⁺ 特征显色与普鲁士蓝', '将 KSCN 或黄血盐倒入 FeCl₃ 观察血红色与普鲁士蓝！', 'info');
      } else if (key === 'oxygen_cat') {
        const flask = place('erlenmeyer_250', -0.3, 0, 0.2);
        this.engine.addReagent(flask, 'H2O2', 90, 'mL', 6.0);
        const dish = place('evap_dish', 1.35, 0, 0.3);
        this.engine.addReagent(dish, 'MnO2', 2.0, 'g', 1.0);
        place('splint', -1.7, 0, 0.4);
        this.engine.selectedId = flask.id;
        this._showToast('已布置：双氧水催化制氧', '将二氧化锰倒入双氧水，再用左侧带火星木条检验瓶口氧气复燃！', 'gas');
      } else if (key === 'copper_ammonia') {
        const b1 = place('beaker_250', -1.6, 0, 0.2);
        this.engine.addReagent(b1, 'CuSO4', 70, 'mL', 1.0);
        const b2 = place('beaker_250', 0.0, 0, 0.2);
        this.engine.addReagent(b2, 'NaOH', 65, 'mL', 2.0);
        const b3 = place('beaker_250', 1.6, 0, 0.2);
        this.engine.addReagent(b3, 'NH3H2O', 90, 'mL', 6.0);
        this.engine.selectedId = b1.id;
        this._showToast('已布置：氢氧化铜沉淀与深蓝铜氨络合', '先加 NaOH 生成蓝色沉淀，再加过量氨水变为宝石蓝络合物', 'info');
      } else if (key === 'copper_nitric') {
        const flask = place('erlenmeyer_250', -0.5, 0, 0.2);
        this.engine.addReagent(flask, 'HNO3', 70, 'mL', 12.0);
        const dish = place('evap_dish', 1.25, 0, 0.3);
        this.engine.addReagent(dish, 'Cu', 3.0, 'g', 1.0);
        this.engine.selectedId = flask.id;
        this._showToast('已布置：铜与浓硝酸反应', '将铜粉倒入浓硝酸，观察 3D 红棕色 NO₂ 烟雾升腾！', 'exo');
      } else if (key === 'kmno4_redox') {
        const b1 = place('beaker_250', -0.95, 0, 0.2);
        this.engine.addReagent(b1, 'KMnO4', 55, 'mL', 0.2);
        this.engine.addReagent(b1, 'H2SO4', 35, 'mL', 2.0);
        const b2 = place('beaker_250', 0.95, 0, 0.2);
        this.engine.addReagent(b2, 'H2O2', 55, 'mL', 2.0);
        this.engine.selectedId = b1.id;
        this._showToast('已布置：高锰酸钾褪色实验', '将双氧水倒入酸性高锰酸钾，观察紫红色褪去并剧烈产氧', 'gas');
      } else if (key === 'thermal_decomp') {
        const burner = place('bunsen_burner', -0.82, 0, 0.15);
        burner.powerOn = true;
        burner.heatLevel = 0.85;
        const flask = place('round_flask', -0.82, 1.06, 0.15);
        this.engine.addReagent(flask, 'CuSO4_5H2O', 10, 'g', 1.0);
        const dish = place('evap_dish', 0.88, 0, 0.25);
        this.engine.addReagent(dish, 'NaHCO3', 8, 'g', 1.0);
        this.engine.selectedId = flask.id;
        this._showToast('已布置：高温加热分解实验', '蓝色胆矾正在本生灯三脚架上受热失水变白，可滚轮放大观察', 'exo');
      } else if (key === 'flame_test') {
        const burner = place('bunsen_burner', -2.1, 0, 0.2);
        burner.powerOn = true;
        burner.heatLevel = 0.72;
        place('flame_wire', -1.05, 0, 0.35);
        const salts = [['NaCl', -0.1], ['KCl', 0.75], ['CuSO4', 1.6], ['SrCl2', 2.45], ['BaCl2', 3.3]];
        salts.forEach(([id, wx]) => {
          const tt = place('test_tube', wx, 0, 0.1);
          this.engine.addReagent(tt, id, 18, 'mL', 1.0);
          tt.label = ChemLab.CHEMICALS[id].formula;
        });
        this.engine.selectedId = burner.id;
        this._showToast('已布置：3D 金属离子焰色反应', '拖动铂丝棒蘸取右侧任意试管盐溶液，再拖到本生灯火焰中观察实时 3D 彩色焰光！', 'info');
      } else if (key === 'glucose_cu') {
        const hp = place('hotplate', -0.75, 0, 0.15);
        hp.powerOn = true;
        hp.stirOn = true;
        hp.heatLevel = 0.7;
        const b1 = place('beaker_250', -0.75, 0.37, 0.11);
        this.engine.addReagent(b1, 'CuSO4', 30, 'mL', 1.0);
        this.engine.addReagent(b1, 'NaOH', 65, 'mL', 2.0);
        const b2 = place('beaker_250', 1.25, 0, 0.2);
        this.engine.addReagent(b2, 'Glucose', 40, 'mL', 1.0);
        this.engine.selectedId = b1.id;
        this._showToast('已布置：葡萄糖还原新制氢氧化铜', '将葡萄糖倒入加热台上的蓝色悬浊液，升温至 70°C 以上析出砖红色 Cu₂O 沉淀！', 'precip');
      } else if (key === 'silver_displacement') {
        const b1 = place('beaker_250', -1.1, 0, 0.2);
        this.engine.addReagent(b1, 'CuSO4', 80, 'mL', 1.0);
        this.engine.addReagent(b1, 'Fe', 2.5, 'g', 1.0);
        const b2 = place('beaker_250', 1.1, 0, 0.2);
        this.engine.addReagent(b2, 'AgNO3', 80, 'mL', 1.0);
        this.engine.addReagent(b2, 'Cu', 2.0, 'g', 1.0);
        this.engine.selectedId = b1.id;
        this._showToast('已布置：湿法炼铜与银树置换', '左烧杯发生 Fe+CuSO₄ 变浅绿析铜；右烧杯发生 Cu+2AgNO₃ 变蓝析银！', 'precip');
      } else if (key === 'chemical_volcano') {
        const burner = place('bunsen_burner', -0.4, 0, 0.2);
        burner.powerOn = true;
        burner.heatLevel = 0.85;
        const cruc = place('crucible', -0.4, 1.06, 0.2);
        this.engine.addReagent(cruc, 'NH42Cr2O7', 12, 'g', 1.0);
        const jar = place('gas_jar', 1.15, 0, 0.2);
        this.engine.selectedId = cruc.id;
        this._showToast('已布置：重铬酸铵“化学火山”实验', '高温陶瓷坩埚内橙红晶体正在本生灯三脚架上升温，达 150°C 立即喷发翠绿火山灰与火星！', 'exo');
      } else if (key === 'black_snake') {
        const b1 = place('beaker_250', -0.85, 0, 0.25);
        this.engine.addReagent(b1, 'Sucrose', 18, 'g', 1.0);
        const b2 = place('beaker_100', 0.85, 0, 0.25);
        this.engine.addReagent(b2, 'H2SO4', 45, 'mL', 12.0);
        this.engine.selectedId = b1.id;
        this._showToast('已布置：浓硫酸蔗糖“黑面包”脱水实验', '将右侧 12M 浓硫酸拖至白砂糖烧杯上方倾倒，瞬间炭化放热冒烟！', 'exo');
      } else if (key === 'electrolysis_demo') {
        const pwr = place('dc_power', -1.05, 0, 0.2);
        pwr.powerOn = true;
        pwr.heatLevel = 0.65;
        const b1 = place('beaker_250', 0.45, 0, 0.2);
        this.engine.addReagent(b1, 'CuSO4', 110, 'mL', 1.0);
        place('cond_meter', 1.65, 0, 0.35);
        this.engine.selectedId = b1.id;
        this._showToast('已布置：直流电源电解硫酸铜装置', '双石墨电极已自动浸入烧杯，正持续在阴极析出紫铜、阳极冒氧；也可换入 NaCl 演示氯碱工业！', 'gas');
      } else if (key === 'luminol_glow') {
        const b1 = place('erlenmeyer_250', -0.95, 0, 0.2);
        this.engine.addReagent(b1, 'Luminol', 45, 'mL', 1.0);
        this.engine.addReagent(b1, 'NaOH', 25, 'mL', 1.0);
        this.engine.addReagent(b1, 'FeCl3', 5, 'mL', 0.2);
        const b2 = place('beaker_100', 0.95, 0, 0.2);
        this.engine.addReagent(b2, 'H2O2', 40, 'mL', 6.0);
        this.engine.selectedId = b1.id;
        this._showToast('已布置：鲁米诺冷蓝化学发光', '将右侧双氧水倒入含铁催化剂的碱性鲁米诺溶液中，绽放刑侦同款冷蓝荧光！', 'info');
      } else if (key === 'co2_marble') {
        const flask = place('erlenmeyer_250', -0.6, 0, 0.2);
        this.engine.addReagent(flask, 'CaCO3', 8, 'g', 1.0);
        const b2 = place('beaker_100', 0.95, 0, 0.25);
        this.engine.addReagent(b2, 'HCl', 60, 'mL', 2.0);
        place('gas_jar', -1.85, 0, 0.2);
        this.engine.selectedId = flask.id;
        this._showToast('已布置：大理石与稀盐酸制二氧化碳', '将右侧稀盐酸倒入碳酸钙锥形瓶中，观察剧烈冒出 CO₂ 气泡并触发反应方程式！', 'gas');
      }

      this.engine.particles = [];
      this.refreshInspector(true);
      this.rebuildFloatingControls();
    }
  }

  ChemLab.LabUI = LabUI;
})(window);
