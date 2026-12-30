/**
 * ChemBench 3D · 扩展 36 种精密实验器材高精度 3D 模型库
 * 覆盖：蒸馏烧瓶、碘量瓶、称量瓶、抽滤瓶+布氏漏斗、U形电解管、表面皿、培养皿、
 * 直形/球形/蛇形冷凝管、启普发生器、索氏提取器、层析柱、旋转蒸发仪、真空干燥器、
 * 气体注射器、移液管、过滤漏斗、干燥管、水浴锅、1000°C 马弗炉、超声波清洗机、
 * 漩涡振荡器、液氮杜瓦瓶、365nm 紫外分析灯、紫外可见分光光度计、熔点仪、双目显微镜、
 * 气体传感器、6孔实木试管架、药匙与坩埚钳
 */
(function (global) {
  'use strict';

  const ChemLab = (global.ChemLab = global.ChemLab || {});

  function H() {
    return ChemLab.Models3D._helpers;
  }

  /** 扩展特种容器的 Lathe 旋转轮廓定义 */
  function getExtraVesselProfile(shape) {
    if (shape === 'flatflask') {
      const rBulb = 0.40, rNeck = 0.132, h = 1.12, cy = 0.38;
      const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.24, 0)];
      for (let i = 3; i <= 20; i++) {
        const a = -Math.PI * 0.42 + (i / 20) * (Math.PI * 0.78);
        const rx = Math.max(rNeck, Math.cos(a) * rBulb);
        const ry = Math.max(0.02, cy + Math.sin(a) * rBulb);
        pts.push(new THREE.Vector2(rx, ry));
      }
      pts.push(new THREE.Vector2(rNeck, h - 0.03), new THREE.Vector2(rNeck + 0.03, h), new THREE.Vector2(rNeck - 0.018, h), new THREE.Vector2(rNeck - 0.02, 0.72));
      return {
        height: h, maxRadius: rBulb, baseY: 0.045, innerH: 0.68, outerPts: pts,
        radiusAt: (f) => {
          const y = 0.05 + f * 0.66;
          const dy = y - cy;
          return Math.max(rNeck - 0.02, Math.sqrt(Math.max(0.01, (rBulb - 0.03) ** 2 - dy * dy)));
        }
      };
    }
    if (shape === 'distillflask') {
      const rBulb = 0.38, rNeck = 0.125, h = 1.24, cy = 0.44;
      const pts = [];
      for (let i = 0; i <= 20; i++) {
        const a = -Math.PI * 0.5 + (i / 20) * (Math.PI * 0.84);
        const rx = Math.max(0, Math.cos(a) * rBulb);
        const ry = cy + Math.sin(a) * rBulb;
        if (rx >= rNeck || i < 12) pts.push(new THREE.Vector2(rx, ry));
      }
      pts.push(new THREE.Vector2(rNeck, h - 0.03), new THREE.Vector2(rNeck + 0.028, h), new THREE.Vector2(rNeck - 0.018, h), new THREE.Vector2(rNeck - 0.02, 0.78));
      return {
        height: h, maxRadius: rBulb, baseY: 0.07, innerH: 0.70, outerPts: pts,
        radiusAt: (f) => {
          const y = 0.07 + f * 0.68;
          const dy = y - cy;
          return Math.max(rNeck - 0.02, Math.sqrt(Math.max(0.01, (rBulb - 0.03) ** 2 - dy * dy)));
        },
        corkStand: true, distillArm: true
      };
    }
    if (shape === 'iodineflask') {
      const rBot = 0.38, rNeck = 0.135, h = 1.12;
      return {
        height: h, maxRadius: rBot, baseY: 0.045, innerH: 0.68,
        outerPts: [
          new THREE.Vector2(0, 0), new THREE.Vector2(rBot - 0.05, 0), new THREE.Vector2(rBot, 0.09),
          new THREE.Vector2(rNeck, 0.74), new THREE.Vector2(rNeck, 0.94), new THREE.Vector2(rNeck + 0.09, h),
          new THREE.Vector2(rNeck + 0.06, h), new THREE.Vector2(rNeck - 0.018, 0.93), new THREE.Vector2(rBot - 0.035, 0.12), new THREE.Vector2(0, 0.04)
        ],
        radiusAt: (f) => (rBot - 0.04) * (1 - f * 0.65) + (rNeck - 0.02) * (f * 0.65),
        iodineStopper: true
      };
    }
    if (shape === 'weighingbottle') {
      const r = 0.25, h = 0.68;
      return {
        height: h, maxRadius: r, baseY: 0.04, innerH: 0.50,
        outerPts: [
          new THREE.Vector2(0, 0), new THREE.Vector2(r - 0.02, 0), new THREE.Vector2(r, 0.03),
          new THREE.Vector2(r, h - 0.02), new THREE.Vector2(r - 0.02, h), new THREE.Vector2(r - 0.024, 0.04), new THREE.Vector2(0, 0.04)
        ],
        radiusAt: () => r - 0.026,
        weighCap: true
      };
    }
    if (shape === 'buchner') {
      const rBot = 0.42, rNeck = 0.15, h = 1.04;
      return {
        height: h, maxRadius: rBot, baseY: 0.05, innerH: 0.68,
        outerPts: [
          new THREE.Vector2(0, 0), new THREE.Vector2(rBot - 0.05, 0), new THREE.Vector2(rBot, 0.09),
          new THREE.Vector2(rNeck, 0.72), new THREE.Vector2(rNeck, h), new THREE.Vector2(rNeck - 0.022, h),
          new THREE.Vector2(rBot - 0.04, 0.12), new THREE.Vector2(0, 0.045)
        ],
        radiusAt: (f) => (rBot - 0.045) * (1 - f * 0.64) + (rNeck - 0.024) * (f * 0.64),
        buchnerTop: true
      };
    }
    if (shape === 'watchglass') {
      const r = 0.46, h = 0.15;
      return {
        height: h, maxRadius: r, baseY: 0.02, innerH: 0.10,
        outerPts: [
          new THREE.Vector2(0, 0), new THREE.Vector2(0.22, 0.025), new THREE.Vector2(r, h),
          new THREE.Vector2(r - 0.02, h + 0.01), new THREE.Vector2(0.20, 0.042), new THREE.Vector2(0, 0.02)
        ],
        radiusAt: (f) => 0.22 + f * 0.20
      };
    }
    if (shape === 'petridish') {
      const r = 0.46, h = 0.18;
      return {
        height: h, maxRadius: r, baseY: 0.025, innerH: 0.13,
        outerPts: [
          new THREE.Vector2(0, 0), new THREE.Vector2(r, 0), new THREE.Vector2(r, h),
          new THREE.Vector2(r - 0.02, h), new THREE.Vector2(r - 0.02, 0.025), new THREE.Vector2(0, 0.025)
        ],
        radiusAt: () => r - 0.025
      };
    }
    if (shape === 'kipps') {
      const h = 1.66;
      const pts = [
        new THREE.Vector2(0, 0), new THREE.Vector2(0.36, 0), new THREE.Vector2(0.40, 0.12),
        new THREE.Vector2(0.34, 0.36), new THREE.Vector2(0.18, 0.52),
        new THREE.Vector2(0.36, 0.72), new THREE.Vector2(0.38, 0.90), new THREE.Vector2(0.18, 1.12),
        new THREE.Vector2(0.30, 1.32), new THREE.Vector2(0.32, 1.48), new THREE.Vector2(0.12, h)
      ];
      return {
        height: h, maxRadius: 0.42, baseY: 0.06, innerH: 1.0, outerPts: pts,
        radiusAt: () => 0.30, kippsValve: true
      };
    }
    if (shape === 'soxhlet') {
      const r = 0.22, h = 1.48;
      return {
        height: h, maxRadius: 0.36, baseY: 0.05, innerH: 0.85,
        outerPts: [
          new THREE.Vector2(0, 0), new THREE.Vector2(0.30, 0), new THREE.Vector2(0.32, 0.22),
          new THREE.Vector2(0.14, 0.42), new THREE.Vector2(r, 0.56), new THREE.Vector2(r, 1.24),
          new THREE.Vector2(0.14, 1.34), new THREE.Vector2(0.14, h)
        ],
        radiusAt: () => 0.18, soxhletTubes: true
      };
    }
    return null;
  }

  /** 为扩展容器添加专属机械与玻璃细节部件 */
  function decorateExtraVessel(root, prof) {
    const { createGlassMaterial } = H();
    if (prof.distillArm) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.62, 14, 1, true), createGlassMaterial());
      arm.position.set(0.34, 0.88, 0);
      arm.rotation.z = -1.18;
      root.add(arm);
    }
    if (prof.iodineStopper) {
      const st = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.075, 0.22, 20),
        new THREE.MeshPhysicalMaterial({ color: 0xe6edf4, roughness: 0.65, transparent: true, opacity: 0.72 })
      );
      st.position.y = 1.06;
      root.add(st);
    }
    if (prof.weighCap) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.10, 28), createGlassMaterial({ opacity: 0.42 }));
      cap.position.y = 0.70;
      root.add(cap);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 14), createGlassMaterial({ opacity: 0.55 }));
      knob.position.y = 0.79;
      root.add(knob);
    }
    if (prof.buchnerTop) {
      // 抽气侧支管 + 黑色橡胶垫圈 + 白色多孔瓷布氏漏斗
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.26, 12), createGlassMaterial());
      nozzle.rotation.z = Math.PI * 0.5;
      nozzle.position.set(0.26, 0.84, 0);
      root.add(nozzle);
      const grommet = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.12, 20), new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.85 }));
      grommet.position.y = 1.04;
      root.add(grommet);
      const porc = new THREE.MeshPhysicalMaterial({ color: 0xf4f1ea, roughness: 0.15, clearcoat: 0.92 });
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.24, 28), porc);
      cone.rotation.x = Math.PI;
      cone.position.y = 1.18;
      root.add(cone);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.26, 28, 1, true), porc);
      cup.position.y = 1.42;
      root.add(cup);
    }
    if (prof.kippsValve) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.36, 12), createGlassMaterial());
      tube.rotation.z = Math.PI * 0.5;
      tube.position.set(0.46, 0.84, 0);
      root.add(tube);
      const key = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.03), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 }));
      key.position.set(0.48, 0.84, 0.04);
      root.add(key);
    }
    if (prof.soxhletTubes) {
      const vaporPath = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.14, 0.42, 0), new THREE.Vector3(0.36, 0.52, 0),
        new THREE.Vector3(0.36, 1.24, 0), new THREE.Vector3(0.20, 1.32, 0)
      ]);
      root.add(new THREE.Mesh(new THREE.TubeGeometry(vaporPath, 20, 0.032, 10, false), createGlassMaterial()));
      const siphon = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.20, 0.58, 0), new THREE.Vector3(-0.34, 0.62, 0),
        new THREE.Vector3(-0.34, 1.16, 0), new THREE.Vector3(-0.28, 1.16, 0),
        new THREE.Vector3(-0.28, 0.40, 0), new THREE.Vector3(-0.12, 0.36, 0)
      ]);
      root.add(new THREE.Mesh(new THREE.TubeGeometry(siphon, 24, 0.016, 8, false), createGlassMaterial()));
    }
  }

  /** 构建其余多部件非单筒 3D 精密仪器模型 */
  function createExtraModel(obj) {
    const s = obj.spec.shape;
    const {
      createGlassMaterial, createDynamicLCD, addContactAO,
      createBrushedMetalMap, createKnurlBumpMap, createCastIronBumpMap,
      createWoodTexture, createRadialSoftTex
    } = H();

    // 1. U 形电解管 (带胡桃木双柱底座 + 内部双臂液柱)
    if (s === 'utube') {
      const group = new THREE.Group();
      addContactAO(group, 0.44);
      const woodTex = createWoodTexture([104, 70, 44]);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.07, 0.46), new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.55 }));
      base.position.y = 0.035;
      base.castShadow = true;
      group.add(base);

      const uCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.26, 1.12, 0), new THREE.Vector3(-0.26, 0.36, 0),
        new THREE.Vector3(-0.16, 0.16, 0), new THREE.Vector3(0.16, 0.16, 0),
        new THREE.Vector3(0.26, 0.36, 0), new THREE.Vector3(0.26, 1.12, 0)
      ]);
      const glass = new THREE.Mesh(new THREE.TubeGeometry(uCurve, 36, 0.092, 20, false), createGlassMaterial());
      glass.renderOrder = 4;
      group.add(glass);

      const liqMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.05, transparent: true, opacity: 0.72, depthWrite: false });
      const liqMesh = new THREE.Mesh(new THREE.TubeGeometry(uCurve, 32, 0.074, 16, false), liqMat);
      liqMesh.visible = false;
      liqMesh.renderOrder = 2;
      group.add(liqMesh);

      const meniscusMat = new THREE.MeshBasicMaterial({ visible: false });
      const meniscusMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), meniscusMat);
      const solidMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
      const solidMesh = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), solidMat);
      solidMesh.visible = false;
      const stirBar = new THREE.Group(); stirBar.visible = false;
      const rxnFlameMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });
      const rxnFlame = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.15, 8), rxnFlameMat); rxnFlame.visible = false;
      const causticMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0 });
      const causticMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), causticMat);

      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.18, 0.42), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.59;
      hitMesh.userData.objId = obj.id;
      group.add(hitMesh);

      return {
        group, hitMesh, height3d: 1.16, radius3d: 0.44,
        parts: {
          prof: { baseY: 0.08, innerH: 0.9, radiusAt: () => 0.07 },
          liqMesh, liqMat, meniscusMesh, meniscusMat, solidMesh, solidMat, stirBar, rxnFlame, rxnFlameMat, causticMesh, causticMat, isUTube: true
        }
      };
    }

    // 2. 直形 / 球形 / 蛇形冷凝管 (均含铁架台 + 双夹 + 上下冷水嘴 + 内部玻璃结构)
    if (s === 'liebig' || s === 'allihn' || s === 'graham') {
      const group = new THREE.Group();
      addContactAO(group, 0.56);
      const darkIron = new THREE.MeshStandardMaterial({ color: 0x222832, roughness: 0.52, metalness: 0.72, bumpMap: createCastIronBumpMap(), bumpScale: 0.008 });
      const chrome = new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.15, metalness: 0.95, bumpMap: createBrushedMetalMap(), bumpScale: 0.003 });

      const base = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 0.66), darkIron);
      base.position.set(0, 0.03, -0.26);
      base.castShadow = true;
      group.add(base);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.35, 16), chrome);
      rod.position.set(-0.32, 1.20, -0.24);
      rod.castShadow = true;
      group.add(rod);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 12), chrome);
      arm.rotation.z = Math.PI * 0.5;
      arm.position.set(-0.12, 1.38, -0.10);
      group.add(arm);

      const condGroup = new THREE.Group();
      condGroup.position.set(0.08, 1.35, 0.04);
      if (s === 'liebig') condGroup.rotation.z = -0.58;

      // 外夹套玻璃管
      const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 1.28, 32, 1, true), createGlassMaterial());
      jacket.renderOrder = 4;
      condGroup.add(jacket);
      // 内部蓝色冷却水套微弱折射层
      const waterLayer = new THREE.Mesh(
        new THREE.CylinderGeometry(0.105, 0.105, 1.22, 24),
        new THREE.MeshPhysicalMaterial({ color: 0x93c5fd, roughness: 0.08, transparent: true, opacity: 0.22, depthWrite: false })
      );
      condGroup.add(waterLayer);

      // 内部芯管：直管 / 多球泡 / 螺旋蛇形盘管
      if (s === 'liebig') {
        condGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.76, 20), createGlassMaterial({ opacity: 0.36 })));
      } else if (s === 'allihn') {
        condGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.72, 16), createGlassMaterial({ opacity: 0.35 })));
        for (let i = -2; i <= 2; i++) {
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 14), createGlassMaterial({ opacity: 0.40 }));
          bulb.position.y = i * 0.24;
          condGroup.add(bulb);
        }
      } else {
        // 精密螺旋蛇形盘管
        const hPts = [];
        for (let i = 0; i <= 64; i++) {
          const t = i / 64;
          const a = t * Math.PI * 14;
          hPts.push(new THREE.Vector3(Math.cos(a) * 0.062, -0.60 + t * 1.20, Math.sin(a) * 0.062));
        }
        condGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hPts), 80, 0.016, 8, false), createGlassMaterial({ opacity: 0.45 })));
      }

      // 上下冷水进出水玻璃接嘴 + 透明硅胶管接口
      for (const sy of [-0.52, 0.52]) {
        const port = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.20, 10), createGlassMaterial({ opacity: 0.45 }));
        port.rotation.z = Math.PI * 0.5;
        port.position.set(sy > 0 ? 0.16 : -0.16, sy, 0);
        condGroup.add(port);
      }
      group.add(condGroup);

      const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 2.25, 10), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 1.12;
      hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 2.30, radius3d: 0.50, parts: {} };
    }

    // 3. 硅胶层析柱 (带白色硅胶柱层 + 铁架台 + 四氟活塞)
    if (s === 'chromcol') {
      const group = new THREE.Group();
      addContactAO(group, 0.56);
      const darkIron = new THREE.MeshStandardMaterial({ color: 0x222832, roughness: 0.52, metalness: 0.72 });
      const chrome = new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.15, metalness: 0.95 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.06, 0.68), darkIron);
      base.position.set(0, 0.03, -0.28);
      group.add(base);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.72, 16), chrome);
      rod.position.set(-0.34, 1.38, -0.26);
      group.add(rod);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 12), chrome);
      arm.rotation.z = Math.PI * 0.5; arm.rotation.y = -0.62;
      arm.position.set(-0.17, 1.98, -0.13);
      group.add(arm);

      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 1.48, 32, 1, true), createGlassMaterial());
      tube.position.y = 2.02;
      tube.renderOrder = 4;
      group.add(tube);
      // 柱内白色硅胶固定相填料
      const silica = new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.102, 0.78, 24), new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.92 }));
      silica.position.y = 1.74;
      group.add(silica);
      const valveHandle = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.18, 0.034), new THREE.MeshStandardMaterial({ color: 0x1d4ed8 }));
      valveHandle.position.set(0.12, 1.24, 0);
      group.add(valveHandle);
      const liqMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65, depthWrite: false });
      const liqMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 1, 24), liqMat);
      liqMesh.visible = false;
      group.add(liqMesh);

      const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 2.72, 10), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 1.36;
      hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 2.75, radius3d: 0.46, parts: { liqMesh, liqMat, valveHandle, burBaseY: 2.14, burMaxH: 0.56 } };
    }

    // 4. 旋转蒸发仪 (带旋转马达、斜置旋转圆底瓶、水浴锅、蛇形冷凝器与收集瓶)
    if (s === 'rotovap') {
      const group = new THREE.Group();
      addContactAO(group, 0.88);
      const metal = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.32, metalness: 0.25 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x262e3a, roughness: 0.45, metalness: 0.5 });
      const blue = new THREE.MeshStandardMaterial({ color: 0x1e4fa3, roughness: 0.35 });

      const base = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.12, 0.92), metal);
      base.position.y = 0.06;
      base.castShadow = true;
      group.add(base);
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.56, 0.26), metal);
      tower.position.set(0, 0.84, -0.22);
      tower.castShadow = true;
      group.add(tower);
      const motor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.30, 0.34), blue);
      motor.position.set(0, 1.18, 0.02);
      motor.rotation.z = 0.52;
      group.add(motor);

      // 左侧不锈钢水浴锅 + 斜置旋转蒸发圆底烧瓶
      const bath = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.34, 28), dark);
      bath.position.set(-0.48, 0.28, 0.08);
      group.add(bath);

      const spinFlask = new THREE.Group();
      spinFlask.position.set(-0.42, 0.72, 0.08);
      spinFlask.rotation.z = -0.68;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 18), createGlassMaterial());
      spinFlask.add(bulb);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.54, 16), createGlassMaterial());
      neck.position.y = 0.38;
      spinFlask.add(neck);
      const innerLiq = new THREE.Mesh(new THREE.SphereGeometry(0.23, 20, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 }));
      spinFlask.add(innerLiq);
      group.add(spinFlask);

      // 右侧立式蛇形冷凝柱 + 下方接收瓶
      const cond = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.05, 24, 1, true), createGlassMaterial());
      cond.position.set(0.46, 1.46, 0.04);
      group.add(cond);
      const recv = new THREE.Mesh(new THREE.SphereGeometry(0.22, 22, 16), createGlassMaterial());
      recv.position.set(0.46, 0.62, 0.04);
      group.add(recv);

      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(1.60, 2.05, 1.0), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 1.02;
      hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 2.05, radius3d: 0.85, parts: { spinFlask } };
    }

    // 5. 真空玻璃干燥器 (厚壁玻璃罩 + 底部蓝色变色硅胶 + 带孔白瓷隔板)
    if (s === 'desiccator') {
      const group = new THREE.Group();
      addContactAO(group, 0.64);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.42, 0.56, 36, 1, true), createGlassMaterial({ opacity: 0.30 }));
      base.position.y = 0.28;
      group.add(base);
      const silica = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.40, 0.14, 32), new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.82 }));
      silica.position.y = 0.08;
      group.add(silica);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.50, 0.035, 32), new THREE.MeshPhysicalMaterial({ color: 0xf4f1ea, roughness: 0.2, clearcoat: 0.8 }));
      plate.position.y = 0.34;
      group.add(plate);
      const flange = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.04, 12, 36), new THREE.MeshPhysicalMaterial({ color: 0xe6edf4, roughness: 0.65, transparent: true, opacity: 0.65 }));
      flange.rotation.x = Math.PI * 0.5;
      flange.position.y = 0.58;
      group.add(flange);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.56, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.44), createGlassMaterial({ opacity: 0.26 }));
      dome.position.y = 0.54;
      group.add(dome);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 16), createGlassMaterial({ opacity: 0.45 }));
      knob.position.y = 1.14;
      group.add(knob);

      const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.54, 1.22, 12), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.61;
      hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 1.20, radius3d: 0.62, parts: { cubes: [] } };
    }

    // 6. 100 mL 气体注射器 (玻璃刻度针筒 + 可滑动金属活塞推杆)
    if (s === 'gassyringe') {
      const group = new THREE.Group();
      addContactAO(group, 0.46);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.96, 28, 1, true), createGlassMaterial());
      barrel.rotation.z = Math.PI * 0.5;
      barrel.position.set(0, 0.24, 0);
      group.add(barrel);
      const plunger = new THREE.Group();
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.12, 24), new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.6 }));
      head.rotation.z = Math.PI * 0.5;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.72, 14), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22 }));
      stem.rotation.z = Math.PI * 0.5;
      stem.position.x = 0.38;
      const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 20), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 }));
      thumb.rotation.z = Math.PI * 0.5;
      thumb.position.x = 0.74;
      plunger.add(head, stem, thumb);
      plunger.position.set(-0.22, 0.24, 0);
      group.add(plunger);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.24, 12), createGlassMaterial());
      tip.rotation.z = Math.PI * 0.5;
      tip.position.set(-0.58, 0.24, 0);
      group.add(tip);

      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.42, 0.34), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.24;
      hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 0.45, radius3d: 0.58, parts: { plunger } };
    }

    // 7. 25 mL 大肚移液管 (带红色洗耳球)
    if (s === 'volpipette') {
      const group = new THREE.Group();
      addContactAO(group, 0.20);
      const pts = [
        new THREE.Vector2(0.012, 0), new THREE.Vector2(0.025, 0.42), new THREE.Vector2(0.075, 0.56),
        new THREE.Vector2(0.075, 0.80), new THREE.Vector2(0.025, 0.94), new THREE.Vector2(0.025, 1.24)
      ];
      group.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 24), createGlassMaterial()));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 18, 14), new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.72 }));
      bulb.scale.set(1, 1.35, 1);
      bulb.position.y = 1.34;
      group.add(bulb);
      const liqMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 });
      const liqMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.015, 0.56, 16), liqMat);
      liqMesh.position.y = 0.50;
      liqMesh.visible = false;
      group.add(liqMesh);

      const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.46, 10), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.73;
      hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 1.46, radius3d: 0.22, parts: { liqMesh, liqMat } };
    }

    // 8. 玻璃三角过滤漏斗（含折叠白滤纸） & 长颈漏斗
    if (s === 'funnel' || s === 'thistle') {
      const group = new THREE.Group();
      addContactAO(group, 0.28);
      const isThistle = s === 'thistle';
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, isThistle ? 0.92 : 0.56, 16), createGlassMaterial());
      stem.position.y = isThistle ? 0.46 : 0.28;
      group.add(stem);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(isThistle ? 0.18 : 0.30, isThistle ? 0.26 : 0.38, 28, 1, true), createGlassMaterial());
      cone.rotation.x = Math.PI;
      cone.position.y = isThistle ? 1.05 : 0.74;
      group.add(cone);
      if (!isThistle) {
        const paper = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.36, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xf8f9fb, roughness: 0.92, side: THREE.DoubleSide }));
        paper.rotation.x = Math.PI;
        paper.position.y = 0.76;
        group.add(paper);
      }
      const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.18, isThistle ? 1.24 : 0.98, 10), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = isThistle ? 0.62 : 0.49;
      hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: isThistle ? 1.24 : 0.98, radius3d: 0.30, parts: {} };
    }

    // 9. 球形气体干燥管
    if (s === 'dryingtube') {
      const group = new THREE.Group();
      addContactAO(group, 0.36);
      const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.78, 20), createGlassMaterial());
      t1.rotation.z = Math.PI * 0.5; t1.position.y = 0.18;
      group.add(t1);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 16), createGlassMaterial());
      bulb.position.set(-0.14, 0.18, 0);
      group.add(bulb);
      const granules = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.46, 16), new THREE.MeshStandardMaterial({ color: 0xf0f2f5, roughness: 0.9 }));
      granules.rotation.z = Math.PI * 0.5; granules.position.set(0.08, 0.18, 0);
      group.add(granules);
      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.36, 0.34), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.18; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 0.36, radius3d: 0.46, parts: {} };
    }

    // 10. 数显恒温水浴锅
    if (s === 'waterbath') {
      const group = new THREE.Group();
      addContactAO(group, 0.76);
      const steel = new THREE.MeshStandardMaterial({ color: 0xc2ccd8, roughness: 0.24, metalness: 0.88, bumpMap: createBrushedMetalMap(), bumpScale: 0.004 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.46, 1.12), new THREE.MeshStandardMaterial({ color: 0xe6ecf2, roughness: 0.32, metalness: 0.2 }));
      body.position.y = 0.23; body.castShadow = true;
      group.add(body);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.04, 1.04), steel);
      deck.position.y = 0.47;
      group.add(deck);
      const water = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 32), new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.06, transparent: true, opacity: 0.55 }));
      water.position.y = 0.48;
      group.add(water);
      const lcd = createDynamicLCD(200, 72, '#0c1620', '#fb923c');
      lcd.update('60.0 °C', 'BATH OFF');
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.17), new THREE.MeshBasicMaterial({ map: lcd.tex }));
      screen.position.set(-0.24, 0.22, 0.565);
      group.add(screen);
      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.54, 1.18), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.27; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 0.50, radius3d: 0.68, parts: { lcd } };
    }

    // 11. 1000°C 高温马弗炉 (带发光炽红电阻炉膛与热辐射光源)
    if (s === 'furnace') {
      const group = new THREE.Group();
      addContactAO(group, 0.82);
      const shell = new THREE.MeshStandardMaterial({ color: 0xd8dee8, roughness: 0.36, metalness: 0.25 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x262e3a, roughness: 0.5, metalness: 0.5 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.06, 1.16), shell);
      body.position.y = 0.53; body.castShadow = true;
      group.add(body);
      const topVent = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 0.16, 18), dark);
      topVent.position.set(0, 1.14, -0.18);
      group.add(topVent);
      // 炉膛观察口（通电升温时发出炽热橙红辉光！）
      const chamberMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, emissive: 0x000000, emissiveIntensity: 0, roughness: 0.9 });
      const chamber = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.54, 0.08), chamberMat);
      chamber.position.set(0, 0.66, 0.55);
      group.add(chamber);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.64, 0.04), dark);
      frame.position.set(0, 0.66, 0.56);
      group.add(frame);
      const furnaceLight = new THREE.PointLight(0xff4500, 0, 4.5, 1.8);
      furnaceLight.position.set(0, 0.66, 0.72);
      group.add(furnaceLight);

      const lcd = createDynamicLCD(220, 74, '#140c0c', '#ef4444');
      lcd.update('25 °C', 'FURNACE OFF');
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.18), new THREE.MeshBasicMaterial({ map: lcd.tex }));
      screen.position.set(-0.22, 0.18, 0.585);
      group.add(screen);

      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.20, 1.22), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.60; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 1.08, radius3d: 0.72, parts: { chamberMat, furnaceLight, lcd } };
    }

    // 12. 超声波清洗/分散仪
    if (s === 'ultrasonic') {
      const group = new THREE.Group();
      addContactAO(group, 0.74);
      const steel = new THREE.MeshStandardMaterial({ color: 0xc8d2de, roughness: 0.22, metalness: 0.90, bumpMap: createBrushedMetalMap(), bumpScale: 0.004 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.44, 0.96), steel);
      body.position.y = 0.22; body.castShadow = true;
      group.add(body);
      const bathWater = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.04, 0.78), new THREE.MeshPhysicalMaterial({ color: 0x7dd3fc, roughness: 0.08, transparent: true, opacity: 0.62 }));
      bathWater.position.y = 0.445;
      group.add(bathWater);
      const lcd = createDynamicLCD(200, 68, '#0c1824', '#38bdf8');
      lcd.update('40 kHz', 'READY');
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.17), new THREE.MeshBasicMaterial({ map: lcd.tex }));
      screen.position.set(0, 0.20, 0.485);
      group.add(screen);

      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.50, 1.0), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.25; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 0.46, radius3d: 0.65, parts: { lcd, bathWater } };
    }

    // 13. 高频漩涡振荡器
    if (s === 'vortex') {
      const group = new THREE.Group();
      addContactAO(group, 0.54);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.50, 0.34, 28), new THREE.MeshStandardMaterial({ color: 0x1e4fa3, roughness: 0.34, metalness: 0.22 }));
      body.position.y = 0.17; body.castShadow = true;
      group.add(body);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.12, 24), new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.85 }));
      cup.position.y = 0.38;
      group.add(cup);
      const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.50, 0.48, 12), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.24; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 0.44, radius3d: 0.50, parts: { cup } };
    }

    // 14. 液氮深冷杜瓦瓶 (-78°C)
    if (s === 'dewar') {
      const group = new THREE.Group();
      addContactAO(group, 0.56);
      const chrome = new THREE.MeshStandardMaterial({ color: 0xd0dae6, roughness: 0.16, metalness: 0.95, bumpMap: createBrushedMetalMap(), bumpScale: 0.004 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.96, 36), chrome);
      body.position.y = 0.48; body.castShadow = true;
      group.add(body);
      const blueBand = new THREE.Mesh(new THREE.CylinderGeometry(0.465, 0.465, 0.16, 36), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 }));
      blueBand.position.y = 0.68;
      group.add(blueBand);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.03, 12, 36), new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.7 }));
      rim.rotation.x = Math.PI * 0.5; rim.position.y = 0.96;
      group.add(rim);
      const mist = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 28), new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.68 }));
      mist.position.y = 0.94;
      group.add(mist);

      const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.02, 12), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.51; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 0.98, radius3d: 0.48, parts: {} };
    }

    // 15. 365 nm 紫外荧光分析灯
    if (s === 'uvlamp') {
      const group = new THREE.Group();
      addContactAO(group, 0.52);
      const dark = new THREE.MeshStandardMaterial({ color: 0x1e242d, roughness: 0.45, metalness: 0.5 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.09, 0.62), dark);
      base.position.y = 0.045; base.castShadow = true;
      group.add(base);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 1.38, 16), dark);
      stem.position.set(-0.24, 0.74, -0.14);
      group.add(stem);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.28), dark);
      hood.position.set(0.14, 1.40, 0);
      hood.castShadow = true;
      group.add(hood);
      const tubeMat = new THREE.MeshBasicMaterial({ color: 0x3b2a54 });
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.78, 14), tubeMat);
      tube.rotation.z = Math.PI * 0.5;
      tube.position.set(0.14, 1.32, 0);
      group.add(tube);
      const uvLight = new THREE.SpotLight(0x8b5cf6, 0, 6.0, Math.PI * 0.42, 0.6, 1.5);
      uvLight.position.set(0.14, 1.30, 0);
      uvLight.target.position.set(0.25, 0, 0.15);
      group.add(uvLight, uvLight.target);

      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(1.10, 1.50, 0.70), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.75; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 1.48, radius3d: 0.56, parts: { tubeMat, uvLight } };
    }

    // 16. 紫外-可见分光光度计 (实时测量邻近有色溶液吸光度 Abs & λ_max!)
    if (s === 'spectro') {
      const group = new THREE.Group();
      addContactAO(group, 0.84);
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 1.06), new THREE.MeshStandardMaterial({ color: 0xe6ecf3, roughness: 0.30, metalness: 0.18 }));
      body.position.y = 0.28; body.castShadow = true;
      group.add(body);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.58), new THREE.MeshStandardMaterial({ color: 0x262f3c, roughness: 0.4 }));
      lid.position.set(0.42, 0.58, -0.05);
      group.add(lid);
      const lcd = createDynamicLCD(280, 100, '#0a1624', '#38bdf8');
      lcd.update('0.000 Abs', 'λ = 540 nm');
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.27), new THREE.MeshBasicMaterial({ map: lcd.tex }));
      screen.position.set(-0.24, 0.34, 0.535);
      screen.rotation.x = -0.14;
      group.add(screen);

      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.64, 1.12), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.32; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 0.62, radius3d: 0.78, parts: { lcd } };
    }

    // 17. 数字熔点测定仪
    if (s === 'meltingpoint') {
      const group = new THREE.Group();
      addContactAO(group, 0.62);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.44, 0.86), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.34 }));
      body.position.y = 0.22; body.castShadow = true;
      group.add(body);
      const lensTube = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.065, 0.48, 20), new THREE.MeshStandardMaterial({ color: 0x1e2530, metalness: 0.6, roughness: 0.3 }));
      lensTube.position.set(0, 0.62, 0.08);
      lensTube.rotation.x = 0.42;
      group.add(lensTube);
      const lcd = createDynamicLCD(200, 68, '#0c1620', '#fbbf24');
      lcd.update('25.0 °C', 'MELT POINT');
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.16), new THREE.MeshBasicMaterial({ map: lcd.tex }));
      scr.position.set(0, 0.22, 0.435);
      group.add(scr);
      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.90, 0.90), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.45; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 0.88, radius3d: 0.56, parts: { lcd } };
    }

    // 18. 双目光学显微镜
    if (s === 'microscope') {
      const group = new THREE.Group();
      addContactAO(group, 0.56);
      const white = new THREE.MeshStandardMaterial({ color: 0xedf1f6, roughness: 0.28, metalness: 0.22 });
      const black = new THREE.MeshStandardMaterial({ color: 0x1a1f28, roughness: 0.42, metalness: 0.55 });
      const chrome = new THREE.MeshStandardMaterial({ color: 0xd0dae6, roughness: 0.18, metalness: 0.92 });

      const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.94), white);
      base.position.y = 0.06; base.castShadow = true;
      group.add(base);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.96, 0.22), white);
      arm.position.set(0, 0.56, -0.32); arm.rotation.x = 0.14; arm.castShadow = true;
      group.add(arm);
      const stage = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 0.56), black);
      stage.position.set(0, 0.48, 0.06);
      group.add(stage);
      const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.07, 20), black);
      turret.position.set(0, 0.78, 0.06);
      group.add(turret);
      for (const a of [0, 2.1, 4.2]) {
        const objLens = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.18, 12), chrome);
        objLens.position.set(Math.cos(a) * 0.06, 0.68, 0.06 + Math.sin(a) * 0.06);
        group.add(objLens);
      }
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.42), white);
      head.position.set(0, 1.02, -0.05);
      group.add(head);
      for (const sx of [-0.08, 0.08]) {
        const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.34, 14), black);
        eye.position.set(sx, 1.24, 0.16);
        eye.rotation.x = 0.68;
        group.add(eye);
      }
      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.45, 0.98), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.72; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 1.42, radius3d: 0.52, parts: {} };
    }

    // 19. 数字气体浓度传感器
    if (s === 'gassensor') {
      const group = new THREE.Group();
      addContactAO(group, 0.24);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.88, 14), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.3 }));
      stem.position.y = 0.48;
      group.add(stem);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.28, 0.16), new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.6 }));
      head.position.y = 1.06;
      group.add(head);
      const lcd = createDynamicLCD(220, 84, '#091812', '#4ade80');
      lcd.update('AIR OK', 'GAS SENSOR');
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.19), new THREE.MeshBasicMaterial({ map: lcd.tex }));
      face.position.set(0, 1.06, 0.084);
      group.add(face);
      const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.24, 10), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.62; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 1.24, radius3d: 0.28, parts: { lcd } };
    }

    // 20. 6 孔双层实木试管架
    if (s === 'tuberack') {
      const group = new THREE.Group();
      addContactAO(group, 0.76);
      const woodTex = createWoodTexture([118, 82, 48]);
      const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, bumpMap: woodTex, bumpScale: 0.008, roughness: 0.54 });
      const bot = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.06, 0.44), woodMat);
      bot.position.y = 0.03; bot.castShadow = true;
      group.add(bot);
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.05, 0.44), woodMat);
      top.position.y = 0.56; top.castShadow = true;
      group.add(top);
      for (const sx of [-0.68, 0.68]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.54, 0.36), woodMat);
        post.position.set(sx, 0.30, 0);
        group.add(post);
      }
      for (let i = 0; i < 6; i++) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.10, 16), new THREE.MeshBasicMaterial({ color: 0x2e1f12, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI * 0.5;
        ring.position.set(-0.50 + i * 0.20, 0.588, 0);
        group.add(ring);
      }
      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.64, 0.50), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.32; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 0.62, radius3d: 0.76, parts: {} };
    }

    // 21. 不锈钢双头药匙 & 坩埚钳
    if (s === 'spatula' || s === 'tongs') {
      const group = new THREE.Group();
      addContactAO(group, 0.20);
      const steel = new THREE.MeshStandardMaterial({ color: 0xd0dae6, metalness: 0.95, roughness: 0.18, bumpMap: createBrushedMetalMap(), bumpScale: 0.004 });
      if (s === 'spatula') {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.02, 12), steel);
        rod.position.y = 0.56; rod.rotation.z = 0.14;
        group.add(rod);
        const scoop = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10, 0, Math.PI), steel);
        scoop.scale.set(0.8, 1.7, 0.5);
        scoop.position.set(0.07, 0.06, 0);
        group.add(scoop);
      } else {
        for (const sg of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.012, 1.05, 10), steel);
          arm.position.set(sg * 0.05, 0.55, 0);
          arm.rotation.z = sg * 0.12;
          group.add(arm);
        }
        const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.04, 12), steel);
        pivot.rotation.x = Math.PI * 0.5;
        pivot.position.set(0, 0.56, 0);
        group.add(pivot);
      }
      const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 1.12, 10), new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.position.y = 0.56; hitMesh.userData.objId = obj.id;
      group.add(hitMesh);
      return { group, hitMesh, height3d: 1.12, radius3d: 0.24, parts: {} };
    }

    return null;
  }

  ChemLab.Models3DExtra = {
    getExtraVesselProfile,
    decorateExtraVessel,
    createExtraModel
  };
})(window);
