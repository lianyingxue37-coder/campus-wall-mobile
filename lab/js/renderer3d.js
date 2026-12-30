/**
 * ChemBench 3D · 现实画风 WebGL/Three.js 实时渲染引擎
 * 包含 ACES 色调映射、阴影、PMREM 实验室环境反射、3D 轨道镜头、射线拾取与 3D 粒子特效
 */
(function (global) {
  'use strict';

  const ChemLab = (global.ChemLab = global.ChemLab || {});

  class LabRenderer3D {
    constructor(canvas, engine) {
      this.canvas = canvas;
      this.engine = engine;
      this.width = 800;
      this.height = 600;

      this.hoverId = null;
      this.dragId = null;
      this.dragTargetId = null;
      this.contextLost = false;
      this.disposed = false;

      // 默认根据设备屏幕判断初始画质档位：手机/小屏默认流畅档(lite)，桌面默认极致档(full)
      const isCompactDevice = (window.innerWidth <= 900) || (navigator.maxTouchPoints > 0 && window.innerWidth <= 1024);
      this.qualityTier = isCompactDevice ? 'lite' : 'full';
      this.useComposer = false;

      // 关闭常驻 preserveDrawingBuffer，改用截图前按需 renderForCapture() 消除移动端分块 GPU 拷贝开销
      this.renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.qualityTier === 'lite' ? 1.5 : 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.12;
      this.renderer.outputEncoding = THREE.sRGBEncoding;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x232931);
      this.scene.fog = new THREE.Fog(0x232931, 11.5, 23);

      // 真实实验室环境反射贴图
      this.scene.environment = ChemLab.Models3D.createLabEnvMap(this.renderer);

      // 相机与平滑阻尼轨道参数（广角 42° 并在 resize 时按宽高比自适应距离，保证台面全部器材入镜）
      this.camera = new THREE.PerspectiveCamera(42, 1.2, 0.1, 40);
      this.camState = {
        theta: 0.0,
        phi: 1.18,
        radius: 8.4,
        target: new THREE.Vector3(0, 0.85, 0)
      };
      this.camGoal = {
        theta: 0.0,
        phi: 1.18,
        radius: 8.4,
        target: new THREE.Vector3(0, 0.85, 0)
      };

      this._setupLighting();
      this.envGroup = ChemLab.Models3D.buildLabEnvironment(this.scene);

      // 3D 模型实例表 Map<objId, modelEntry>
      this.modelMap = new Map();

      // 选中/交互地面指示环
      this.selectRing = new THREE.Mesh(
        new THREE.RingGeometry(0.46, 0.51, 36),
        new THREE.MeshBasicMaterial({ color: 0x3b82f6, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      this.selectRing.rotation.x = -Math.PI * 0.5;
      this.selectRing.position.y = 0.008;
      this.selectRing.visible = false;
      this.scene.add(this.selectRing);

      this.targetRing = new THREE.Mesh(
        new THREE.RingGeometry(0.50, 0.56, 36),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
      );
      this.targetRing.rotation.x = -Math.PI * 0.5;
      this.targetRing.position.y = 0.012;
      this.targetRing.visible = false;
      this.scene.add(this.targetRing);

      // 3D 粒子对象池与倾倒液流容器（零每帧 new/dispose，避免移动端 WebView GC 卡顿）
      this.particleGroup = new THREE.Group();
      this.scene.add(this.particleGroup);
      this.pourGroup = new THREE.Group();
      this.scene.add(this.pourGroup);
      this.smokeTex = ChemLab.Models3D.createSmokeTexture();

      // 复用的基础几何体
      this._bubbleGeo = new THREE.SphereGeometry(1, 10, 10);
      this._dropGeo = new THREE.SphereGeometry(1, 8, 8);
      this._sparkGeo = new THREE.SphereGeometry(1, 6, 6);
      this._initParticlePools();

      // 射线拾取工具
      this.raycaster = new THREE.Raycaster();
      this.benchPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

      // 后期光学泛光管线 (EffectComposer + UnrealBloomPass：仅在极致档启用)
      this.composer = null;
      this.bloomPass = null;
      if (THREE.EffectComposer && THREE.RenderPass && THREE.UnrealBloomPass) {
        this.composer = new THREE.EffectComposer(this.renderer);
        this.composer.addPass(new THREE.RenderPass(this.scene, this.camera));
        this.bloomPass = new THREE.UnrealBloomPass(
          new THREE.Vector2(this.width, this.height),
          0.36,  // 柔和光学泛光强度
          0.42,  // 散射半径
          0.92   // 高阈值，只让真实 HDR 火焰/炽热电炉丝/极亮反光辉光
        );
        this.composer.addPass(this.bloomPass);
      }

      // WebGL 上下文丢失与自动恢复监听（解决安卓 WebView 切后台黑屏）
      this._onContextLost = (e) => {
        e.preventDefault();
        this.contextLost = true;
      };
      this._onContextRestored = () => {
        this.contextLost = false;
        this.resize();
        this.render(performance.now() / 1000);
      };
      canvas.addEventListener('webglcontextlost', this._onContextLost, false);
      canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);

      this.setQualityTier(this.qualityTier);
      this.resize();
      this._updateCameraImmediate();
    }

    /** 预分配 3D 粒子对象池，消除每帧新建与销毁 Mesh/Material 的 GC 抖动 */
    _initParticlePools() {
      this._bubblePool = [];
      for (let i = 0; i < 64; i++) {
        const m = new THREE.Mesh(
          this._bubbleGeo,
          new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.65 })
        );
        m.visible = false;
        this.particleGroup.add(m);
        this._bubblePool.push(m);
      }

      this._smokePool = [];
      for (let i = 0; i < 48; i++) {
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: this.smokeTex, color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false })
        );
        sp.visible = false;
        this.particleGroup.add(sp);
        this._smokePool.push(sp);
      }

      this._sparkPool = [];
      for (let i = 0; i < 48; i++) {
        const m = new THREE.Mesh(
          this._sparkGeo,
          new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 1 })
        );
        m.visible = false;
        this.particleGroup.add(m);
        this._sparkPool.push(m);
      }

      this._dropPool = [];
      for (let i = 0; i < 64; i++) {
        const m = new THREE.Mesh(
          this._dropGeo,
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, transparent: true, opacity: 0.9 })
        );
        m.visible = false;
        this.particleGroup.add(m);
        this._dropPool.push(m);
      }

      this._pourPool = [];
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(
          new THREE.BufferGeometry(),
          new THREE.MeshPhysicalMaterial({ color: 0x3b82f6, roughness: 0.08, transparent: true, opacity: 0.85 })
        );
        m.visible = false;
        this.pourGroup.add(m);
        this._pourPool.push(m);
      }
    }

    /** 切换画质档位：'lite' (手机流畅档：dpr<=1.5, 1024阴影, 关Reflector/Bloom) | 'full' (极致档) */
    setQualityTier(tier) {
      this.qualityTier = tier === 'lite' ? 'lite' : 'full';
      const isLite = this.qualityTier === 'lite';

      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isLite ? 1.5 : 2));
      this.useComposer = !isLite && !!this.composer;

      if (this._keySpotLight) {
        const targetSize = isLite ? 1024 : 2048;
        if (this._keySpotLight.shadow.mapSize.width !== targetSize) {
          this._keySpotLight.shadow.mapSize.set(targetSize, targetSize);
          if (this._keySpotLight.shadow.map) {
            this._keySpotLight.shadow.map.dispose();
            this._keySpotLight.shadow.map = null;
          }
          this._keySpotLight.shadow.needsUpdate = true;
        }
      }

      const ud = this.envGroup && this.envGroup.userData;
      if (ud && ud.mirror && ud.topMat) {
        ud.mirror.visible = !isLite;
        ud.topMat.transparent = !isLite;
        ud.topMat.opacity = isLite ? 1.0 : 0.84;
        ud.topMat.roughness = isLite ? 0.28 : 0.38;
        ud.topMat.metalness = isLite ? 0.24 : 0.18;
        ud.topMat.needsUpdate = true;
      }

      const btn = document.getElementById('btnQualityTier');
      if (btn) {
        btn.textContent = isLite ? '画质: 流畅' : '画质: 极致';
        btn.classList.toggle('btn-primary', !isLite);
      }

      this.resize();
    }

    /** 跟随宿主切换浅/深色背景协调度 */
    setTheme(theme) {
      const hex = theme === 'dark' ? 0x111419 : 0x232931;
      this.scene.background.setHex(hex);
      if (this.scene.fog) this.scene.fog.color.setHex(hex);
    }

    _setupLighting() {
      // 低强度环境半球光，保留丰富暗部立体层次（影视/Blender 对比度关键！）
      const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x12161d, 0.36);
      this.scene.add(hemi);

      // 顶部实验台聚焦聚光灯（营造中心光池与四周电影级层次衰减）
      const spot = new THREE.SpotLight(0xfff7ec, 2.25, 18, Math.PI * 0.36, 0.52, 1.2);
      spot.position.set(2.4, 7.2, 3.6);
      spot.target.position.set(0, 0.4, 0);
      spot.castShadow = true;
      const initShadowSize = this.qualityTier === 'lite' ? 1024 : 2048;
      spot.shadow.mapSize.width = initShadowSize;
      spot.shadow.mapSize.height = initShadowSize;
      spot.shadow.camera.near = 1.5;
      spot.shadow.camera.far = 18;
      spot.shadow.bias = -0.0004;
      this.scene.add(spot);
      this.scene.add(spot.target);
      this._keySpotLight = spot;

      // 左侧冷调窗户轮廓补光（突出玻璃与不锈钢边缘）
      const fill = new THREE.DirectionalLight(0xa8d4ff, 0.65);
      fill.position.set(-5.8, 3.8, 2.2);
      this.scene.add(fill);

      // 后侧强轮廓背光（在深色瓷砖墙前勾勒出极其通透的硼硅玻璃高光轮廓）
      const rim = new THREE.DirectionalLight(0xeef6ff, 1.05);
      rim.position.set(-1.2, 4.4, -5.0);
      this.scene.add(rim);
    }

    resize() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      this.width = Math.max(300, rect.width);
      this.height = Math.max(260, rect.height);
      this.renderer.setSize(this.width, this.height, false);
      if (this.composer) {
        this.composer.setSize(this.width, this.height);
      }
      if (this.bloomPass) {
        this.bloomPass.setSize(this.width, this.height);
      }
      this.camera.aspect = this.width / this.height;
      this.camera.updateProjectionMatrix();
      // 自适应默认距离，防止偏竖画幅裁切左右两侧器材
      if (this._currentPreset === 'default' || !this._currentPreset) {
        const autoR = Math.max(7.2, Math.min(10.8, 6.9 / Math.max(0.62, this.camera.aspect)));
        this.camGoal.radius = autoR;
        if (!this._initializedCam) {
          this.camState.radius = autoR;
          this._initializedCam = true;
        }
      }
    }

    /** 相机预设视角切换 */
    setCameraPreset(preset) {
      this._currentPreset = preset;
      const autoR = Math.max(7.2, Math.min(10.8, 6.9 / Math.max(0.62, this.camera.aspect)));
      if (preset === 'default') {
        this.camGoal.theta = 0.0;
        this.camGoal.phi = 1.17;
        this.camGoal.radius = autoR;
        this.camGoal.target.set(0, 0.92, 0);
      } else if (preset === 'top') {
        this.camGoal.theta = 0.0;
        this.camGoal.phi = 0.44;
        this.camGoal.radius = autoR + 0.6;
        this.camGoal.target.set(0, 0.4, 0);
      } else if (preset === 'side') {
        this.camGoal.theta = 0.22;
        this.camGoal.phi = 1.36;
        this.camGoal.radius = autoR - 0.5;
        this.camGoal.target.set(0, 0.95, 0);
      } else if (preset === 'closeup') {
        const sel = this.engine.getObject(this.engine.selectedId);
        if (sel) {
          this.camGoal.target.set(sel.wx, sel.wy + 0.55, sel.wz);
        } else {
          this.camGoal.target.set(0, 0.65, 0);
        }
        this.camGoal.phi = 1.24;
        this.camGoal.radius = 3.2;
      }
    }

    orbitBy(dx, dy) {
      this.camGoal.theta -= dx * 0.0065;
      this.camGoal.theta = Math.max(-1.25, Math.min(1.25, this.camGoal.theta));
      this.camGoal.phi -= dy * 0.0055;
      this.camGoal.phi = Math.max(0.32, Math.min(1.48, this.camGoal.phi));
    }

    zoomBy(deltaY) {
      this.camGoal.radius *= (1 + Math.sign(deltaY) * 0.09);
      this.camGoal.radius = Math.max(2.3, Math.min(11.5, this.camGoal.radius));
    }

    _updateCameraImmediate() {
      const s = this.camState;
      const sinP = Math.sin(s.phi);
      this.camera.position.set(
        s.target.x + s.radius * sinP * Math.sin(s.theta),
        s.target.y + s.radius * Math.cos(s.phi),
        s.target.z + s.radius * sinP * Math.cos(s.theta)
      );
      this.camera.lookAt(s.target);
    }

    /** 将客户端鼠标像素坐标转换为标准化 NDC */
    _toNDC(localX, localY) {
      return new THREE.Vector2(
        (localX / this.width) * 2 - 1,
        -(localY / this.height) * 2 + 1
      );
    }

    /** 射线检测台面水平坐标 (Y = planeY) */
    screenToBench(localX, localY, planeY) {
      const ndc = this._toNDC(localX, localY);
      this.raycaster.setFromCamera(ndc, this.camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(planeY || 0));
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(plane, hit)) {
        return {
          wx: Math.max(-4.5, Math.min(4.5, hit.x)),
          wz: Math.max(-1.95, Math.min(1.95, hit.z))
        };
      }
      return { wx: 0, wz: 0 };
    }

    /** 3D 射线拾取器材对象 */
    hitTest(localX, localY, excludeId) {
      const ndc = this._toNDC(localX, localY);
      this.raycaster.setFromCamera(ndc, this.camera);
      const meshes = [];
      for (const [id, entry] of this.modelMap.entries()) {
        if (id === excludeId) continue;
        meshes.push(entry.hitMesh);
      }
      const hits = this.raycaster.intersectObjects(meshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.objId;
        return this.engine.getObject(hitId);
      }
      return null;
    }

    /** 将 3D 世界坐标投影到画布 2D 像素坐标（供浮动控件与 3D 标签同步跟随） */
    projectToScreen(wx, wy, wz) {
      const v = new THREE.Vector3(wx, wy, wz);
      v.project(this.camera);
      return {
        x: (v.x * 0.5 + 0.5) * this.width,
        y: (-v.y * 0.5 + 0.5) * this.height,
        visible: v.z < 1
      };
    }

    /** 同步场景中器材 3D 模型增删与物理动画状态 */
    _syncModels(nowSec) {
      const liveIds = new Set();

      for (const obj of this.engine.objects) {
        liveIds.add(obj.id);
        let entry = this.modelMap.get(obj.id);
        if (!entry) {
          entry = ChemLab.Models3D.createEquipmentModel(obj);
          entry.group.position.set(obj.wx, obj.wy + (obj.liftY || 0), obj.wz);
          this.modelMap.set(obj.id, entry);
          this.scene.add(entry.group);
          obj.height3d = entry.height3d;
          obj.radius3d = entry.radius3d;
        }

        // 平滑位置与刚体物理晃动/倾倒姿态
        const targetY = obj.wy + (obj.liftY || 0);
        entry.group.position.x += (obj.wx - entry.group.position.x) * 0.55;
        entry.group.position.y += (targetY - entry.group.position.y) * 0.55;
        entry.group.position.z += (obj.wz - entry.group.position.z) * 0.55;

        const rockX = obj.phys ? obj.phys.rockX : 0;
        const rockZ = obj.phys ? obj.phys.rockZ : 0;
        const targetTilt = (obj.tiltAngle || 0) + rockZ;
        entry.group.rotation.z += (targetTilt - entry.group.rotation.z) * 0.32;
        entry.group.rotation.x += (rockX - entry.group.rotation.x) * 0.32;

        // 按设备类型同步内部视觉细节
        this._updateModelVisuals(obj, entry, nowSec);
      }

      // 清理已移除的对象模型
      for (const [id, entry] of this.modelMap.entries()) {
        if (!liveIds.has(id)) {
          this.scene.remove(entry.group);
          this.modelMap.delete(id);
        }
      }

      // 更新选中环与目标环
      const sel = this.engine.getObject(this.engine.selectedId);
      if (sel) {
        const rad = (sel.radius3d || 0.42) + 0.08;
        this.selectRing.visible = true;
        this.selectRing.position.set(sel.wx, Math.max(0.008, sel.wy + 0.008), sel.wz);
        this.selectRing.scale.setScalar(rad / 0.48);
      } else {
        this.selectRing.visible = false;
      }

      const tgt = this.dragTargetId ? this.engine.getObject(this.dragTargetId) : null;
      if (tgt) {
        const rad = (tgt.radius3d || 0.45) + 0.14;
        this.targetRing.visible = true;
        this.targetRing.position.set(tgt.wx, Math.max(0.012, tgt.wy + 0.012), tgt.wz);
        this.targetRing.scale.setScalar(rad / 0.53);
      } else {
        this.targetRing.visible = false;
      }
    }

    _updateModelVisuals(obj, entry, nowSec) {
      const p = entry.parts;

      // 1. 玻璃 / 陶瓷容器：液体高度、颜色、弯月面、沉淀堆、磁力搅拌子、钠钾水面火焰
      if (obj.kind === 'vessel') {
        const m = this.engine.computeMetrics(obj);
        const fillFrac = Math.min(0.92, m.volumeMl / Math.max(1, obj.spec.capacity));
        const prof = p.prof;

        if (m.hasLiquid && m.liquidVolMl > 0.05) {
          const liqH = Math.max(0.04, prof.innerH * fillFrac);
          const rTop = prof.radiusAt(fillFrac);

          p.liqMesh.visible = true;
          // 锥形瓶、圆底烧瓶、三颈瓶、容量瓶、坩埚、研钵、蒸发皿、特种容器使用精确贴壁 Lathe 几何体
          if (p.isUTube) {
            p.liqMesh.scale.set(1, 1, 1);
            p.liqMesh.position.y = 0;
          } else if (['erlenmeyer', 'roundflask', 'threeneck', 'volumetric', 'crucible', 'mortar', 'dish', 'flatflask', 'distillflask', 'iodineflask', 'buchner', 'watchglass', 'kipps', 'soxhlet'].includes(obj.spec.shape)) {
            const qFill = Math.round(fillFrac * 40);
            if (p._lastLiqQ !== qFill) {
              p._lastLiqQ = qFill;
              const pts = [new THREE.Vector2(0, 0)];
              const segs = 10;
              for (let s = 0; s <= segs; s++) {
                const f = (s / segs) * fillFrac;
                pts.push(new THREE.Vector2(prof.radiusAt(f), (s / segs) * liqH));
              }
              pts.push(new THREE.Vector2(0, liqH));
              p.liqMesh.geometry.dispose();
              p.liqMesh.geometry = new THREE.LatheGeometry(pts, 32);
              p.liqMesh.scale.set(1, 1, 1);
            }
            p.liqMesh.position.y = prof.baseY;
          } else {
            p.liqMesh.scale.set(rTop, liqH, rTop);
            p.liqMesh.position.y = prof.baseY + liqH * 0.5;
          }
          // 2D 耦合阻尼单摆流体晃动角位移 + 涡流弯月面响应
          const ph = obj.phys;
          const sloshZ = ph ? ph.sloshX : Math.sin(obj.sloshPhase) * obj.sloshAmp * 0.08;
          const sloshX = ph ? ph.sloshZ : Math.cos(obj.sloshPhase * 0.8) * obj.sloshAmp * 0.05;
          p.liqMesh.rotation.z = sloshZ;
          p.liqMesh.rotation.x = sloshX;
          p.meniscusMesh.rotation.y = sloshZ;
          p.meniscusMesh.rotation.x = -Math.PI * 0.5 + sloshX;

          const c = m.liquidColor;
          // 真实 Beer-Lambert 深邃有色溶液饱和度增强
          const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          const deepFactor = sat > 0.12 ? 0.72 : 0.92;
          p.liqMat.color.setRGB(r * deepFactor, g * deepFactor, b * deepFactor);
          p.liqMat.emissive.setRGB(r * sat * 0.24, g * sat * 0.24, b * sat * 0.24);
          const hasSolid = m.solidVolMl > 0.01;
          const maxOp = hasSolid ? 0.54 : (sat > 0.25 ? 0.90 : 0.42);
          p.liqMat.opacity = Math.max(0.24, Math.min(maxOp, sat > 0.25 ? Math.max(0.72, c[3]) : c[3]));

          // 同步台面彩色液体焦散光斑 (Caustics)
          if (p.causticMat) {
            p.causticMat.color.setRGB(r, g, b);
            p.causticMat.opacity = sat > 0.12 ? Math.min(0.45, 0.16 + sat * 0.34) : 0.05;
          }

          // 弯月面高光圈（高涡流转速时向内微微凹陷呈现旋转漩涡感）
          const vortexDip = ph ? Math.min(0.06, ph.vortexOmega * 0.0022) : 0;
          p.meniscusMesh.visible = true;
          p.meniscusMesh.scale.setScalar(rTop);
          p.meniscusMesh.position.y = prof.baseY + liqH + 0.002 - vortexDip;
          p.meniscusMat.color.setRGB(
            Math.min(1, (c[0] + 95) / 255),
            Math.min(1, (c[1] + 95) / 255),
            Math.min(1, (c[2] + 95) / 255)
          );
        } else {
          p.liqMesh.visible = false;
          p.meniscusMesh.visible = false;
          if (p.causticMat) p.causticMat.opacity = 0;
        }

        // 底部 3D 沉淀/固体颗粒堆（受斯托克斯沉降进度 settleProgress 驱动：未完全沉降时略微蓬松悬浮）
        if (m.solidVolMl > 0.01 && m.solidColor) {
          const rBot = prof.radiusAt(0.03) * 0.94;
          const settle = obj.phys ? obj.phys.settleProgress : 1.0;
          const fluff = 1.0 + (1.0 - settle) * 0.85;
          const sedH = Math.min(prof.innerH * 0.45, Math.max(0.06, (m.solidVolMl / Math.max(1, obj.spec.capacity)) * prof.innerH * 2.8 + 0.04)) * fluff;
          p.solidMesh.visible = true;
          p.solidMesh.position.y = prof.baseY;
          p.solidMesh.scale.set(rBot, sedH, rBot);
          p.solidMat.color.setRGB(m.solidColor[0] / 255, m.solidColor[1] / 255, m.solidColor[2] / 255);
          const hasMetalSolid = m.solidList.some((s) => s.id === 'Cu' || s.id === 'Ag' || s.id === 'PbI2' || s.id === 'Fe' || s.id === 'Zn');
          p.solidMat.metalness = hasMetalSolid ? 0.55 : 0.06;
          p.solidMat.roughness = hasMetalSolid ? 0.35 : 0.78;
        } else {
          p.solidMesh.visible = false;
        }

        // 搅拌子旋转（转速由真实涡流角速度 vortexOmega 驱动）
        const omega = obj.phys ? obj.phys.vortexOmega : 0;
        if ((obj.stirEnergy > 0.12 || omega > 1.5) && m.hasLiquid) {
          p.stirBar.visible = true;
          p.stirBar.rotation.y += Math.max(0.18, omega * 0.04);
        } else {
          p.stirBar.visible = false;
        }

        // 剧烈放热液面火焰（如 Na / K 遇水）
        if (obj.activeFlameColor && obj.activeFlameTimer > 0) {
          p.rxnFlame.visible = true;
          const fy = m.hasLiquid ? (prof.baseY + Math.max(0.05, prof.innerH * fillFrac)) : (prof.baseY + 0.08);
          p.rxnFlame.position.set(Math.sin(nowSec * 15) * 0.12, fy + 0.12, Math.cos(nowSec * 12) * 0.12);
          p.rxnFlame.scale.set(1, 0.85 + Math.sin(nowSec * 30) * 0.25, 1);
          p.rxnFlameMat.color.set(obj.activeFlameColor);
        } else {
          p.rxnFlame.visible = false;
        }
      } else if (obj.kind === 'burette') {
        const m = this.engine.computeMetrics(obj);
        const fillFrac = Math.min(0.96, m.volumeMl / obj.spec.capacity);
        if (fillFrac > 0.005) {
          p.liqMesh.visible = true;
          if (p.isSepFunnel) {
            const sc = Math.max(0.25, Math.cbrt(fillFrac));
            p.liqMesh.scale.set(sc, sc, sc);
            p.liqMesh.position.y = 1.58 + sc * 0.36;
          } else {
            const h = p.burMaxH * fillFrac;
            p.liqMesh.scale.set(1, h, 1);
            p.liqMesh.position.y = p.burBaseY + h * 0.5;
          }
          const c = m.liquidColor;
          p.liqMat.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255);
          p.liqMat.opacity = Math.max(0.38, c[3]);
        } else {
          p.liqMesh.visible = false;
        }
        p.valveHandle.rotation.x = obj.valveOpen ? 0 : Math.PI * 0.5;
      } else if (obj.kind === 'heater') {
        // 本生灯 / 酒精灯火焰、焰色反应变色、动态点光源与自动三脚架显现
        p.tripod.visible = !!obj._hasVesselAbove;
        if (obj.powerOn) {
          p.flameGroup.visible = true;
          const flick = 1 + Math.sin(nowSec * 32) * 0.08 + Math.cos(nowSec * 23) * 0.06;
          const hScale = (0.55 + obj.heatLevel * 0.75) * flick;
          p.outerFlame.scale.set(0.85 + obj.heatLevel * 0.35, hScale, 0.85 + obj.heatLevel * 0.35);
          p.outerFlame.position.y = (p.isAlcoholFlame ? 0.21 : 0.24) * hScale;
          p.innerFlame.scale.set(0.8 + obj.heatLevel * 0.3, hScale * 0.88, 0.8 + obj.heatLevel * 0.3);
          p.innerFlame.position.y = (p.isAlcoholFlame ? 0.10 : 0.13) * hScale * 0.88;

          const custom = obj.activeFlameTimer > 0 && obj.activeFlameColor;
          if (custom) {
            const col = new THREE.Color(obj.activeFlameColor);
            p.outerFlameMat.color.copy(col).multiplyScalar(1.65);
          } else if (p.isAlcoholFlame) {
            p.outerFlameMat.color.setRGB(2.05, 1.12, 0.20);
          } else {
            p.outerFlameMat.color.setRGB(0.32, 0.72, 1.95);
          }
          const baseGlowHex = p.isAlcoholFlame ? 0xf59e0b : 0x60a5fa;
          if (p.haloMat) {
            p.haloMat.color.set(custom ? obj.activeFlameColor : baseGlowHex);
            p.haloMat.opacity = (0.36 + obj.heatLevel * 0.30) * flick;
            p.haloSprite.scale.set(0.72 + obj.heatLevel * 0.35, 0.92 + obj.heatLevel * 0.45, 1);
          }
          p.flameLight.color.set(custom ? obj.activeFlameColor : baseGlowHex);
          p.flameLight.intensity = (1.7 + obj.heatLevel * 2.1) * flick;
        } else {
          p.flameGroup.visible = false;
          p.flameLight.intensity = 0;
        }
      } else if (obj.kind === 'hotplate') {
        p.ledHeatMat.color.set(obj.powerOn ? 0xef4444 : 0x475569);
        p.ledStirMat.color.set(obj.stirOn ? 0x22c55e : 0x475569);
        if (obj.powerOn) {
          p.plateMat.emissive.set(0xd93800);
          p.plateMat.emissiveIntensity = 0.25 + obj.heatLevel * 0.95;
        } else {
          p.plateMat.emissive.set(0x000000);
          p.plateMat.emissiveIntensity = 0;
        }
      } else if (obj.kind === 'cooler') {
        // 冰块随水流轻微起伏
        p.cubes.forEach((cube, i) => {
          cube.position.y = 0.34 + Math.sin(nowSec * 1.8 + i) * 0.012;
        });
      } else if (obj.kind === 'balance') {
        // 读取真实二阶应变片动态称重值（落地会有逼真过冲与迅速阻尼稳定！）
        const rawG = obj.phys ? obj.phys.scaleDisplayG : (obj._lastMeasuredGross || 0);
        const disp = rawG - obj.tareOffset;
        const txt = `${disp.toFixed(2)} g`;
        if (obj._lastLcd !== txt) {
          obj._lastLcd = txt;
          p.lcd.update(txt, obj.tareOffset > 0 ? 'NET / TARE' : 'GROSS');
        }
      } else if (obj.kind === 'centrifuge') {
        if (obj.powerOn) {
          p.rotor.rotation.y += 0.55;
        }
        const txt = obj.powerOn ? '6000 RPM' : '0 RPM';
        if (obj._lastLcd !== txt) {
          obj._lastLcd = txt;
          p.lcd.update(txt, obj.powerOn ? 'SPINNING' : 'STANDBY');
        }
      } else if (obj.kind === 'electrolysis') {
        const volts = obj.powerOn ? (2 + obj.heatLevel * 22) : 0;
        const txt = `${volts.toFixed(1)} V`;
        if (obj._lastLcd !== txt) {
          obj._lastLcd = txt;
          p.lcd.update(txt, obj.powerOn ? 'DC ACTIVE' : 'DC OFF');
        }
        if (p.electrodePair) {
          const tgt = obj._electroTarget;
          if (obj.powerOn && tgt) {
            p.electrodePair.visible = true;
            p.electrodePair.position.set(tgt.wx - obj.wx, tgt.wy - obj.wy + 0.14, tgt.wz - obj.wz);
          } else {
            p.electrodePair.visible = false;
          }
        }
      } else if (obj.kind === 'probe_temp' || obj.kind === 'probe_ph' || obj.kind === 'probe_cond') {
        const tgt = this.engine.findProbeTarget3D(obj);
        let txt = obj.kind === 'probe_temp' ? '25.0 °C' : obj.kind === 'probe_cond' ? '0.0 mS' : 'pH --';
        if (tgt) {
          const tm = this.engine.computeMetrics(tgt);
          txt = obj.kind === 'probe_temp'
            ? `${tgt.temp.toFixed(1)} °C`
            : obj.kind === 'probe_cond'
            ? `${tm.conductivity.toFixed(1)} mS`
            : `pH ${tm.ph.toFixed(2)}`;
        }
        if (obj._lastLcd !== txt) {
          obj._lastLcd = txt;
          p.lcd.update(txt, tgt ? tgt.label.slice(0, 10) : 'READY');
        }
      } else if (obj.kind === 'phpaper') {
        if (obj._lastPaperColor && p.stripMat) {
          p.stripMat.color.set(obj._lastPaperColor);
        }
      } else if (obj.kind === 'waterbath') {
        const tgtT = 30 + obj.heatLevel * 68;
        const txt = obj.powerOn ? `${tgtT.toFixed(1)} °C` : '25.0 °C';
        if (obj._lastLcd !== txt + obj.powerOn) {
          obj._lastLcd = txt + obj.powerOn;
          p.lcd.update(txt, obj.powerOn ? 'BATH ON' : 'BATH OFF');
        }
      } else if (obj.kind === 'furnace') {
        const tgtT = Math.round(200 + obj.heatLevel * 780);
        const txt = obj.powerOn ? `${tgtT} °C` : '25 °C';
        if (obj._lastLcd !== txt + obj.powerOn) {
          obj._lastLcd = txt + obj.powerOn;
          p.lcd.update(txt, obj.powerOn ? 'HEATING' : 'FURNACE OFF');
        }
        if (obj.powerOn) {
          p.chamberMat.emissive.set(0xff3800);
          p.chamberMat.emissiveIntensity = 0.6 + obj.heatLevel * 1.6;
          p.furnaceLight.intensity = 1.4 + obj.heatLevel * 1.8;
        } else {
          p.chamberMat.emissive.set(0x000000);
          p.chamberMat.emissiveIntensity = 0;
          p.furnaceLight.intensity = 0;
        }
      } else if (obj.kind === 'ultrasonic') {
        const txt = obj.powerOn ? '40 kHz ON' : '40 kHz';
        if (obj._lastLcd !== txt) {
          obj._lastLcd = txt;
          p.lcd.update(txt, obj.powerOn ? 'CAVITATING' : 'READY');
        }
        if (obj.powerOn && p.bathWater) {
          p.bathWater.position.y = 0.445 + Math.sin(nowSec * 55) * 0.005;
        }
      } else if (obj.kind === 'vortex') {
        if (obj.powerOn && p.cup) {
          p.cup.position.x = Math.cos(nowSec * 52) * 0.028;
          p.cup.position.z = Math.sin(nowSec * 52) * 0.028;
        }
      } else if (obj.kind === 'rotovap') {
        if (obj.powerOn && p.spinFlask) {
          p.spinFlask.rotation.y += 0.14;
        }
      } else if (obj.kind === 'uvlamp') {
        if (obj.powerOn) {
          p.tubeMat.color.setRGB(1.4, 0.55, 2.4);
          p.uvLight.intensity = 3.2;
        } else {
          p.tubeMat.color.set(0x3b2a54);
          p.uvLight.intensity = 0;
        }
      } else if (obj.kind === 'spectro') {
        // 自动检测最近容器的有色吸光度与特征吸收波长 λ_max
        let near = null, minD = 2.0;
        for (const c of this.engine.objects) {
          if (c.kind !== 'vessel') continue;
          const d = Math.hypot(c.wx - obj.wx, c.wz - obj.wz);
          if (d < minD) { minD = d; near = c; }
        }
        let abs = 0, lambda = 540;
        if (near) {
          const m = this.engine.computeMetrics(near);
          if (m.hasLiquid) {
            const [r, g, b, a] = m.liquidColor;
            const sat = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
            abs = Math.min(2.999, sat * a * 2.15);
            lambda = r > b && r > g ? 495 : b > r ? 630 : g > r ? 525 : 540;
          }
        }
        const txt = `${abs.toFixed(3)} Abs`;
        if (obj._lastLcd !== txt + lambda) {
          obj._lastLcd = txt + lambda;
          p.lcd.update(txt, `λ = ${lambda} nm`);
        }
      } else if (obj.kind === 'probe_gas') {
        const tgt = this.engine.findProbeTarget3D(obj);
        let txt = 'AIR OK', sub = 'GAS SENSOR';
        if (tgt && tgt.recentGas) {
          const gc = ChemLab.CHEMICALS[tgt.recentGas.id];
          txt = `${gc ? gc.formula : tgt.recentGas.id} DET`;
          const flow = tgt.phys ? tgt.phys.gasFlowMlS : 0;
          sub = `${flow.toFixed(1)} mL/s`;
        }
        if (obj._lastLcd !== txt + sub) {
          obj._lastLcd = txt + sub;
          p.lcd.update(txt, sub);
        }
      } else if (obj.kind === 'gassyringe') {
        if (p.plunger) {
          const frac = Math.min(1, (obj._collectedMl || 0) / 100);
          p.plunger.position.x = -0.22 + frac * 0.48;
        }
      } else if (obj.kind === 'dropper') {
        const m = this.engine.computeMetrics(obj);
        p.liqMesh.visible = m.volumeMl > 0.05;
        if (p.liqMesh.visible) {
          const c = m.liquidColor;
          p.liqMat.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255);
        }
      } else if (obj.kind === 'splint') {
        p.ember.visible = obj.splintState === 'glow' || obj.splintState === 'flame';
        p.flame.visible = obj.splintState === 'flame';
        if (obj.splintState === 'glow') {
          const pulse = 0.65 + 0.35 * Math.sin(nowSec * 9);
          p.emberMat.color.setRGB(pulse, pulse * 0.38, 0.05);
        } else if (obj.splintState === 'flame') {
          p.flame.scale.set(1, 0.85 + Math.sin(nowSec * 25) * 0.22, 1);
        }
      } else if (obj.kind === 'flamewire') {
        p.bead.visible = !!obj.dippedChem;
        if (obj.dippedChem) {
          const c = ChemLab.CHEMICALS[obj.dippedChem];
          p.beadMat.color.set(c && c.flameColor ? c.flameColor[0] : '#ffffff');
        }
      }
    }

    /** 复用对象池渲染 3D 粒子（气泡、气体烟雾、火花、落滴）和 3D 倾倒液流，零每帧 GC */
    _syncParticlesAndStreams() {
      let bIdx = 0;
      let sIdx = 0;
      let kIdx = 0;
      let dIdx = 0;

      for (const p of this.engine.particles) {
        const ratio = Math.max(0, p.life / p.maxLife);
        if (p.type === 'bubble') {
          if (bIdx >= this._bubblePool.length) continue;
          const m = this._bubblePool[bIdx++];
          m.visible = true;
          m.position.set(p.wx, p.wy, p.wz);
          m.scale.setScalar(p.size3d || 0.022);
          m.material.color.setRGB(p.color[0] / 255, p.color[1] / 255, p.color[2] / 255);
          m.material.opacity = 0.65 * ratio;
        } else if (p.type === 'smoke') {
          if (sIdx >= this._smokePool.length) continue;
          const sp = this._smokePool[sIdx++];
          sp.visible = true;
          sp.position.set(p.wx, p.wy, p.wz);
          const sc = (p.size3d || 0.16) * (1 + (1 - ratio) * 2.2);
          sp.scale.set(sc, sc, 1);
          sp.material.color.setRGB(p.color[0] / 255, p.color[1] / 255, p.color[2] / 255);
          sp.material.opacity = 0.52 * ratio;
        } else if (p.type === 'spark') {
          if (kIdx >= this._sparkPool.length) continue;
          const m = this._sparkPool[kIdx++];
          m.visible = true;
          m.position.set(p.wx, p.wy, p.wz);
          m.scale.setScalar(0.028 * ratio + 0.01);
          m.material.color.set(p.hex || '#fbbf24');
          m.material.opacity = ratio;
        } else {
          if (dIdx >= this._dropPool.length) continue;
          const m = this._dropPool[dIdx++];
          m.visible = true;
          m.position.set(p.wx, p.wy, p.wz);
          m.scale.setScalar(p.size3d || 0.028);
          m.material.color.setRGB(p.color[0] / 255, p.color[1] / 255, p.color[2] / 255);
          m.material.roughness = p.type === 'powder' ? 0.8 : 0.1;
          m.material.opacity = 0.92 * ratio;
        }
      }

      for (let i = bIdx; i < this._bubblePool.length; i++) this._bubblePool[i].visible = false;
      for (let i = sIdx; i < this._smokePool.length; i++) this._smokePool[i].visible = false;
      for (let i = kIdx; i < this._sparkPool.length; i++) this._sparkPool[i].visible = false;
      for (let i = dIdx; i < this._dropPool.length; i++) this._dropPool[i].visible = false;

      // 3D 弯曲液体倾倒柱（池化复用 Material）
      let pIdx = 0;
      for (const a of this.engine.pourAnims) {
        if (pIdx >= this._pourPool.length) break;
        const mesh = this._pourPool[pIdx++];
        const alpha = Math.max(0, 1 - a.time / a.duration);
        const p0 = new THREE.Vector3(a.fromWx, a.fromWy, a.fromWz);
        const p2 = new THREE.Vector3(a.toWx, a.toWy, a.toWz);
        const p1 = new THREE.Vector3((p0.x + p2.x) * 0.5, Math.max(p0.y, p2.y) + 0.25, (p0.z + p2.z) * 0.5);
        const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
        if (mesh.geometry) mesh.geometry.dispose();
        mesh.geometry = new THREE.TubeGeometry(curve, 14, 0.024, 8, false);
        const c = a.color;
        mesh.material.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255);
        mesh.material.opacity = Math.max(0.55, c[3]) * alpha;
        mesh.visible = true;
      }
      for (let i = pIdx; i < this._pourPool.length; i++) this._pourPool[i].visible = false;
    }

    /** 截图专用同步绘制（配合 preserveDrawingBuffer:false 在同一微任务内立即抓取） */
    renderForCapture() {
      if (this.contextLost || this.disposed) return;
      this.render(performance.now() / 1000);
    }

    /** 每帧渲染 */
    render(nowSec) {
      if (this.contextLost || this.disposed) return;
      // 平滑相机轨道插值
      const lerp = 0.14;
      this.camState.theta += (this.camGoal.theta - this.camState.theta) * lerp;
      this.camState.phi += (this.camGoal.phi - this.camState.phi) * lerp;
      this.camState.radius += (this.camGoal.radius - this.camState.radius) * lerp;
      this.camState.target.lerp(this.camGoal.target, lerp);
      this._updateCameraImmediate();

      this._syncModels(nowSec);
      this._syncParticlesAndStreams();

      if (this.useComposer && this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }

    /** 显式释放全部 WebGL 显存资源（Reflector / PMREM / EffectComposer / 纹理与几何体） */
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      this.canvas.removeEventListener('webglcontextlost', this._onContextLost, false);
      this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored, false);

      try {
        const ud = this.envGroup && this.envGroup.userData;
        if (ud && ud.mirror && typeof ud.mirror.getRenderTarget === 'function') {
          const rt = ud.mirror.getRenderTarget();
          if (rt && rt.dispose) rt.dispose();
        }
        if (this.scene.environment && this.scene.environment.dispose) {
          this.scene.environment.dispose();
        }
        if (this.smokeTex && this.smokeTex.dispose) {
          this.smokeTex.dispose();
        }
        if (this.composer && this.composer.renderTarget1) this.composer.renderTarget1.dispose();
        if (this.composer && this.composer.renderTarget2) this.composer.renderTarget2.dispose();
        if (this.bloomPass && this.bloomPass.dispose) this.bloomPass.dispose();

        this.scene.traverse((node) => {
          if (node.geometry && node.geometry.dispose) node.geometry.dispose();
          if (node.material) {
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            for (const mat of mats) {
              for (const k of ['map', 'roughnessMap', 'bumpMap', 'normalMap', 'emissiveMap', 'alphaMap']) {
                if (mat[k] && mat[k].dispose) mat[k].dispose();
              }
              if (mat.dispose) mat.dispose();
            }
          }
        });
        this.modelMap.clear();
        this.renderer.dispose();
      } catch (_) {}
    }
  }

  ChemLab.LabRenderer3D = LabRenderer3D;
})(window);
