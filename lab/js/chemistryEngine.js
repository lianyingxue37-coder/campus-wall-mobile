/**
 * ChemBench · 实时化学仿真引擎
 * 负责容器状态、化学计量动力学、酸碱 pH 平衡、电导率、颜色混合、热力学与粒子事件
 */
(function (global) {
  'use strict';

  const ChemLab = (global.ChemLab = global.ChemLab || {});

  const AMBIENT_TEMP = 25.0; // °C
  const R_GAS = 8.31446;     // 理想气体常数 J/(mol·K)
  const SIGMA_SB = 5.67e-8;  // 斯特藩-玻尔兹曼辐射常数 W/(m²·K⁴)
  // 真实标准摩尔溶解焓 ΔH_sol (kJ/mol)：负值放热，正值吸热（如氯化铵溶于水制冷！）
  const DISSOLUTION_ENTHALPY = {
    NaOH: -44.5,
    KOH: -57.6,
    LiOH: -23.6,
    H2SO4: -74.0,
    CaCl2: -81.3,
    NH4Cl: +14.8,
    NH4NO3: +25.7,
    KCl: +17.2,
    NaHCO3: +18.7,
    KNO3: +34.9,
    Urea: +15.3,
    C6H8O7: +22.0,
    Na2S2O3: +47.0
  };
  let nextObjId = 1;

  class LabEngine {
    constructor() {
      this.objects = [];
      this.selectedId = null;
      this.paused = false;
      this.speed = 1.0;
      this.simTime = 0;
      this.reactionLog = [];
      this.totalReactionEvents = 0;
      this.particles = [];
      this.pourAnims = [];
      this.soundEnabled = true;
      this.audioCtx = null;
      this.onReactionEvent = null;
      this.onToolFeedback = null;
      this.pourFraction = 0.5;
      this._sampleTimer = 0;
      this.physics = ChemLab.LabPhysicsEngine ? new ChemLab.LabPhysicsEngine(this) : null;
    }

    /** 创建并放置器材（原生 3D 世界坐标 wx, wy, wz） */
    createObject(equipId, wx, wy, wz) {
      const spec = ChemLab.EQUIPMENT_MAP[equipId];
      if (!spec) return null;
      const countSame = this.objects.filter((o) => o.equipId === equipId).length + 1;
      const obj = {
        id: nextObjId++,
        equipId: spec.id,
        label: `${spec.name} #${countSame}`,
        spec: spec,
        kind: spec.kind,
        wx: wx || 0,
        wy: wy || 0,
        wz: wz || 0,
        liftY: 0,
        height3d: 1.0,
        radius3d: 0.4,
        contents: {},        // { chemId: moles }
        gasProduced: {},     // 累计产生的气体 { chemId: moles }
        recentGas: null,     // 最近 4 秒内正在逸出的气体 { id, time }
        temp: AMBIENT_TEMP,  // °C
        stirEnergy: 0,       // 搅拌强度 0..1
        sloshPhase: 0,
        sloshAmp: 0,
        tiltAngle: 0,        // 倾倒倾角 (rad)
        history: [],         // 时序采样 [{ t, temp, ph, vol }]
        // 加热器/滴定管/天平/工具专属状态
        powerOn: false,
        heatLevel: 0.65,
        stirOn: false,
        valveOpen: false,
        tareOffset: 0,
        dippedChem: null,
        splintState: 'glow',
        lastRxnToast: {},
        activeFlameColor: null,
        activeFlameTimer: 0,
        lastActiveRxnTime: 0,
        _hasVesselAbove: false,
        _lastMeasuredGross: 0
      };
      this.objects.push(obj);
      if (this.isContainer(obj)) {
        this.recordSample(obj);
      }
      return obj;
    }

    isContainer(obj) {
      return obj && (obj.kind === 'vessel' || obj.kind === 'burette' || obj.kind === 'dropper');
    }

    getObject(id) {
      return this.objects.find((o) => o.id === id) || null;
    }

    removeObject(id) {
      const idx = this.objects.findIndex((o) => o.id === id);
      if (idx !== -1) {
        this.objects.splice(idx, 1);
        if (this.selectedId === id) {
          this.selectedId = this.objects.length ? this.objects[this.objects.length - 1].id : null;
        }
      }
    }

    clearBench() {
      this.objects = [];
      this.particles = [];
      this.pourAnims = [];
      this.selectedId = null;
    }

    /** 向容器添加试剂 */
    addReagent(obj, chemId, amount, unit, molarity) {
      if (!this.isContainer(obj)) return false;
      const chem = ChemLab.CHEMICALS[chemId];
      if (!chem || amount <= 0) return false;

      const conc = molarity || 1.0;
      let addedMoles = 0;
      let addedWaterMoles = 0;

      if (unit === 'mol') {
        addedMoles = amount;
        if (chem.state === 'aq') {
          const volL = addedMoles / Math.max(0.05, conc);
          addedWaterMoles = (volL * 1000) / 18.015;
        }
      } else if (unit === 'g') {
        addedMoles = amount / chem.M;
      } else {
        // unit === 'mL'
        if (chem.state === 'l') {
          addedMoles = (amount * chem.density) / chem.M;
        } else if (chem.state === 'aq') {
          // 指示剂按低浓度加入，普通溶液按选定浓度加入
          const effConc = chem.category === 'indicator' ? 0.02 : conc;
          addedMoles = (amount / 1000) * effConc;
          addedWaterMoles = (amount * 0.96) / 18.015;
        } else {
          // 固体当用户在 mL 模式下点击加入时，按适当克数换算（约每 25mL -> 2.5g）
          const effGrams = Math.max(0.2, amount * 0.12);
          addedMoles = effGrams / chem.M;
        }
      }

      // 容量上限保护（允许略超提示，避免无限溢出）
      const metrics = this.computeMetrics(obj);
      const maxCap = obj.spec.capacity;
      const estAddVol = addedWaterMoles * 0.018015 * 1000 + (addedMoles * chem.M) / Math.max(0.5, chem.density);
      if (metrics.volumeMl + estAddVol > maxCap * 1.08) {
        const avail = Math.max(0, maxCap - metrics.volumeMl);
        if (avail <= 0.2) {
          this.emitFeedback(`${obj.label} 已满 (${maxCap} mL)，请更换更大容器或倒出一部分`, 'warn');
          return false;
        }
        const scale = avail / estAddVol;
        addedMoles *= scale;
        addedWaterMoles *= scale;
      }

      this._addMoles(obj, chemId, addedMoles);
      if (addedWaterMoles > 0) {
        this._addMoles(obj, 'H2O', addedWaterMoles);
      }

      // 真实溶解热力学效应：固体溶质或浓酸遇水释放/吸收标准溶解焓 ΔH_sol
      const dhSol = DISSOLUTION_ENTHALPY[chemId];
      const hasWater = (obj.contents.H2O || 0) > 0.05;
      if (dhSol && hasWater && (chem.state === 's' || (chemId === 'H2SO4' && conc >= 6))) {
        const mNow = this.computeMetrics(obj);
        const qJ = -dhSol * 1000 * addedMoles;
        const dT = qJ / Math.max(55, mNow.heatCapJ);
        obj.temp = Math.max(-5, Math.min(180, obj.temp + dT));
        if (Math.abs(dT) >= 1.2) {
          this.emitFeedback(
            `${chem.name} (${chem.formula}) 溶解${dhSol < 0 ? '放热' : '吸热'} (ΔH_sol = ${dhSol > 0 ? '+' : ''}${dhSol} kJ/mol)，溶液温度变化 ${dT > 0 ? '+' : ''}${dT.toFixed(1)} °C`,
            dhSol < 0 ? 'exo' : 'info'
          );
        }
      }

      // 注入物理液面晃动与新沉淀扰动
      if (obj.phys) {
        obj.phys.sloshVx += (Math.random() - 0.5) * 1.4;
        obj.phys.sloshVz += (Math.random() - 0.5) * 1.4;
        if (!chem.soluble) obj.phys.settleProgress = 0.2;
      }

      obj.sloshAmp = Math.min(1, obj.sloshAmp + 0.55);
      // 生成 3D 落入液滴/固体粉末粒子
      const topY = obj.wy + (obj.height3d || 1.0) + 0.16;
      const isSolid = chem.state === 's';
      for (let i = 0; i < (isSolid ? 12 : 8); i++) {
        this.particles.push({
          type: isSolid ? 'powder' : 'drop',
          wx: obj.wx + (Math.random() - 0.5) * 0.26,
          wy: topY + Math.random() * 0.28,
          wz: obj.wz + (Math.random() - 0.5) * 0.26,
          vx: (Math.random() - 0.5) * 0.25,
          vy: -(0.9 + Math.random() * 0.7),
          vz: (Math.random() - 0.5) * 0.25,
          floorY: obj.wy + 0.12,
          color: isSolid ? (chem.solidColor || chem.color) : chem.color,
          size3d: isSolid ? 0.022 + Math.random() * 0.014 : 0.026,
          life: 0.5,
          maxLife: 0.5
        });
      }

      this.playSound(isSolid ? 'powder' : 'pour');
      this.recordSample(obj);
      return true;
    }

    _addMoles(obj, chemId, moles) {
      if (moles <= 1e-10) return;
      obj.contents[chemId] = (obj.contents[chemId] || 0) + moles;
    }

    /** 容器间倾倒 / 转移物质 */
    transfer(src, dst, fraction) {
      if (!this.isContainer(src) || !this.isContainer(dst) || src.id === dst.id) return false;
      const srcMetrics = this.computeMetrics(src);
      if (srcMetrics.totalMass <= 1e-6) return false;

      const dstMetrics = this.computeMetrics(dst);
      const availMl = Math.max(0, dst.spec.capacity - dstMetrics.volumeMl);
      if (availMl <= 0.1) {
        this.emitFeedback(`${dst.label} 已装满，无法继续倾倒`, 'warn');
        return false;
      }

      let f = Math.max(0.01, Math.min(1, fraction));
      const transferMl = srcMetrics.volumeMl * f;
      if (transferMl > availMl && srcMetrics.volumeMl > 0) {
        f = availMl / srcMetrics.volumeMl;
      }

      // 混合热平衡 T_new = (m1*T1 + m2*T2) / (m1 + m2)
      const movedMass = srcMetrics.totalMass * f;
      const dstMass = dstMetrics.totalMass;
      if (movedMass + dstMass > 1e-6) {
        dst.temp = (dst.temp * dstMass + src.temp * movedMass) / (movedMass + dstMass);
      }

      for (const chemId of Object.keys(src.contents)) {
        const amt = src.contents[chemId] * f;
        if (amt > 1e-9) {
          this._addMoles(dst, chemId, amt);
          src.contents[chemId] -= amt;
          if (src.contents[chemId] < 1e-8) delete src.contents[chemId];
        }
      }

      dst.sloshAmp = Math.min(1, dst.sloshAmp + 0.7);
      src.sloshAmp = Math.min(1, src.sloshAmp + 0.4);

      // 3D 倾倒液流曲线动画
      const liqColor = srcMetrics.liquidColor;
      this.pourAnims.push({
        fromWx: src.wx,
        fromWy: src.wy + (src.height3d || 1.0) * 0.85,
        fromWz: src.wz,
        toWx: dst.wx,
        toWy: dst.wy + (dst.height3d || 1.0) * 0.45,
        toWz: dst.wz,
        color: liqColor,
        time: 0,
        duration: 0.58
      });
      this.playSound('pour');
      this.recordSample(dst);
      this.recordSample(src);
      return true;
    }

    /** 滴定管逐滴滴加 (固定体积 mL) */
    dispenseVolume(src, dst, volMl) {
      if (!this.isContainer(src) || !this.isContainer(dst)) return false;
      const m = this.computeMetrics(src);
      if (m.volumeMl <= 0.05) return false;
      const frac = Math.min(1, volMl / m.volumeMl);
      const ok = this.transfer(src, dst, frac);
      if (ok) {
        this.particles.push({
          type: 'drop',
          wx: src.wx,
          wy: src.kind === 'burette' ? (src.wy + 1.16) : (src.wy + 0.35),
          wz: src.wz,
          vx: 0,
          vy: -2.2,
          vz: 0,
          floorY: dst.wy + 0.18,
          color: m.liquidColor,
          size3d: 0.032,
          life: 0.42,
          maxLife: 0.42
        });
      }
      return ok;
    }

    /** 过滤分离沉淀与澄清滤液 */
    filterVessel(src) {
      if (!this.isContainer(src)) return null;
      const solids = {};
      const liquids = {};
      let solidCount = 0;
      let liqCount = 0;

      for (const [id, mol] of Object.entries(src.contents)) {
        const chem = ChemLab.CHEMICALS[id];
        if (!chem || mol <= 1e-8) continue;
        if (!chem.soluble && chem.state === 's') {
          solids[id] = mol;
          solidCount++;
        } else {
          liquids[id] = mol;
          liqCount++;
        }
      }

      if (solidCount === 0 || liqCount === 0) {
        this.emitFeedback('该容器内没有可分离的“固态沉淀 + 液相”混合物', 'warn');
        return null;
      }

      src.contents = solids;
      const filtrate = this.createObject('beaker_250', Math.min(4.0, src.wx + 1.25), 0, src.wz);
      filtrate.label = `${src.label} 滤液`;
      filtrate.contents = liquids;
      filtrate.temp = src.temp;
      this.recordSample(src);
      this.recordSample(filtrate);
      this.emitFeedback(`过滤完成：固体沉淀留于 ${src.label}，澄清滤液已转入 ${filtrate.label}`, 'gas');
      this.playSound('pour');
      return filtrate;
    }

    /** 计算容器的全部物化性质：体积、质量、液位、颜色、沉淀、pH、电导率、离子强度 */
    computeMetrics(obj) {
      let liquidVolMl = 0;
      let solidVolMl = 0;
      let totalMass = 0;
      let waterMassG = 0;
      let heatCapJ = 45; // 玻璃容器本身热容 (J/K)

      // 颜色加权混合
      let rSum = 0, gSum = 0, bSum = 0, aWeight = 0;
      let hasLiquid = false;
      let solidR = 0, solidG = 0, solidB = 0, solidW = 0;
      let solidList = [];

      // 酸碱平衡统计 (mol)
      let strongH = 0;
      let strongOH = 0;
      let weakAcids = []; // { mol, pKa }
      let weakBases = []; // { mol, pKa }
      let ionicCondSum = 0;
      let ionicStrengthSum = 0;

      const entries = Object.entries(obj.contents);
      for (const [id, mol] of entries) {
        if (mol <= 1e-9) continue;
        const chem = ChemLab.CHEMICALS[id];
        if (!chem) continue;

        const massG = mol * chem.M;
        totalMass += massG;

        const isDissolved = chem.soluble || chem.state === 'l' || chem.state === 'aq';
        const hasWaterInVessel = (obj.contents.H2O || 0) > 0.005 || chem.state === 'l';

        if (chem.state === 'l') {
          const v = massG / chem.density;
          liquidVolMl += v;
          hasLiquid = true;
          if (id === 'H2O') {
            waterMassG += massG;
            heatCapJ += massG * 4.184;
          } else {
            heatCapJ += massG * 2.4;
          }
          // 无色纯溶剂不冲淡有色离子显色（遵循比尔-朗伯定律）
        } else if (!chem.soluble && chem.state === 's') {
          const v = massG / Math.max(0.5, chem.density);
          solidVolMl += v;
          heatCapJ += massG * 0.7;
          const sc = chem.solidColor || chem.color;
          solidR += sc[0] * v;
          solidG += sc[1] * v;
          solidB += sc[2] * v;
          solidW += v;
          solidList.push({ id, chem, mol, massG, volMl: v, color: sc });
        } else if (chem.state === 's' && !hasWaterInVessel) {
          // 干燥可溶性固体，无水时以固体形态存在
          const v = massG / Math.max(0.5, chem.density);
          solidVolMl += v;
          heatCapJ += massG * 0.85;
          const sc = chem.solidColor || chem.color;
          solidR += sc[0] * v;
          solidG += sc[1] * v;
          solidB += sc[2] * v;
          solidW += v;
          solidList.push({ id, chem, mol, massG, volMl: v, color: sc });
        } else {
          // 溶解于水中的溶质
          const v = massG / Math.max(1.0, chem.density) * 0.45;
          liquidVolMl += v;
          hasLiquid = true;
          heatCapJ += massG * 1.4;

          // 有色离子显色权重（Beer-Lambert 近似）
          if (chem.color[3] > 0.35 && !chem.indicator) {
            const colorW = mol * 180 * chem.color[3];
            rSum += chem.color[0] * colorW;
            gSum += chem.color[1] * colorW;
            bSum += chem.color[2] * colorW;
            aWeight += colorW;
          }

          // 酸碱计量
          if (chem.acidType === 'strong_acid') {
            strongH += mol * (chem.protons || 1);
          } else if (chem.acidType === 'strong_base') {
            strongOH += mol * (chem.protons || 1);
          } else if (chem.acidType === 'weak_acid') {
            weakAcids.push({ mol, pKa: chem.pKa || 4.76 });
          } else if (chem.acidType === 'weak_base') {
            weakBases.push({ mol, pKa: chem.pKa || 9.25 });
          }

          ionicCondSum += mol * (chem.ions || 0);
          ionicStrengthSum += mol * (chem.ions > 20 ? 3 : 1);
        }
      }

      const totalVolMl = liquidVolMl + solidVolMl;
      const volL = Math.max(0.001, liquidVolMl / 1000);

      // 精确计算 pH 值
      let ph = 7.0;
      if (hasLiquid && liquidVolMl > 0.05) {
        const netStrong = (strongH - strongOH) / volL; // mol/L
        if (netStrong > 1e-6) {
          ph = -Math.log10(netStrong);
        } else if (netStrong < -1e-6) {
          ph = 14 + Math.log10(-netStrong);
        } else {
          // 计算弱酸 / 弱碱主导平衡
          let hFromWeak = 0;
          let ohFromWeak = 0;
          for (const wa of weakAcids) {
            const c = wa.mol / volL;
            const Ka = Math.pow(10, -wa.pKa);
            hFromWeak += (-Ka + Math.sqrt(Ka * Ka + 4 * Ka * c)) / 2;
          }
          for (const wb of weakBases) {
            const c = wb.mol / volL;
            const Kb = Math.pow(10, -(14 - wb.pKa));
            ohFromWeak += (-Kb + Math.sqrt(Kb * Kb + 4 * Kb * c)) / 2;
          }
          const diff = hFromWeak - ohFromWeak;
          if (diff > 1e-7) {
            ph = -Math.log10(diff);
          } else if (diff < -1e-7) {
            ph = 14 + Math.log10(-diff);
          } else {
            ph = 7.0;
          }
        }
        ph = Math.max(0.0, Math.min(14.0, ph));
      }

      // 溶液基础颜色
      let liqColor = [206, 228, 246, 0.28];
      if (aWeight > 0.01) {
        const baseAlpha = Math.min(0.88, 0.28 + Math.min(0.6, aWeight / 12));
        liqColor = [
          Math.round(rSum / aWeight),
          Math.round(gSum / aWeight),
          Math.round(bSum / aWeight),
          baseAlpha
        ];
      }

      // 叠加酸碱指示剂颜色（如果容器内有指示剂且为液态）
      if (hasLiquid && liquidVolMl > 0.1) {
        for (const [id, mol] of entries) {
          if (mol <= 1e-9) continue;
          const chem = ChemLab.CHEMICALS[id];
          if (chem && typeof chem.indicator === 'function') {
            const indColor = chem.indicator(ph);
            if (indColor) {
              const blend = Math.min(0.85, indColor[3]);
              liqColor = [
                Math.round(liqColor[0] * (1 - blend) + indColor[0] * blend),
                Math.round(liqColor[1] * (1 - blend) + indColor[1] * blend),
                Math.round(liqColor[2] * (1 - blend) + indColor[2] * blend),
                Math.max(liqColor[3], indColor[3])
              ];
            }
          }
        }
      }

      // 沉淀层颜色
      const solidColor = solidW > 0
        ? [Math.round(solidR / solidW), Math.round(solidG / solidW), Math.round(solidB / solidW)]
        : null;

      // 电导率 (mS/cm) 与离子强度
      const conductivity = hasLiquid ? Math.min(999, (ionicCondSum / volL) * 4.2) : 0;
      const ionicStrength = hasLiquid ? Math.min(20, ionicStrengthSum / volL) : 0;

      // 真实依数性沸点升高 (Ebullioscopy: ΔTb = Kb * b * i) 与安托万方程蒸气压 (Antoine Equation)
      const isEthanolRich = (obj.contents.C2H5OH || 0) > (obj.contents.H2O || 0);
      const baseBp = isEthanolRich ? 78.37 : 100.0;
      const solventKg = Math.max(0.005, waterMassG / 1000);
      let effectiveMolality = 0;
      for (const [id, mol] of entries) {
        if (id === 'H2O' || id === 'C2H5OH' || mol <= 1e-8) continue;
        const c = ChemLab.CHEMICALS[id];
        if (c && c.soluble) {
          const vanTHoffI = c.ions > 30 ? 3 : c.ions > 10 ? 2 : 1;
          effectiveMolality += (mol / solventKg) * vanTHoffI;
        }
      }
      const deltaTb = hasLiquid && !isEthanolRich ? Math.min(18.0, 0.512 * effectiveMolality) : 0;
      const boilingPoint = baseBp + deltaTb;
      const isBoiling = hasLiquid && liquidVolMl > 0.5 && obj.temp >= boilingPoint - 0.35;

      // 安托万方程计算饱和蒸气压 P_vap (kPa)
      const T_clamped = Math.max(0, Math.min(200, obj.temp));
      const log10P_mmHg = isEthanolRich
        ? (8.20417 - 1642.89 / (230.300 + T_clamped))
        : (8.07131 - 1730.63 / (233.426 + T_clamped));
      const vaporPressureKPa = hasLiquid ? Math.pow(10, log10P_mmHg) * 0.133322 : 0;
      const bulkDensity = totalVolMl > 0.05 ? (totalMass / totalVolMl) : 0;

      return {
        volumeMl: totalVolMl,
        liquidVolMl,
        solidVolMl,
        totalMass,
        grossMass: totalMass + obj.spec.tareMass,
        waterMassG,
        heatCapJ,
        hasLiquid,
        ph,
        liquidColor: liqColor,
        solidColor,
        solidList,
        conductivity,
        ionicStrength,
        boilingPoint,
        deltaTb,
        vaporPressureKPa,
        bulkDensity,
        isBoiling
      };
    }

    /** 每帧主步进 (dt 秒) */
    step(rawDt) {
      const clampedRaw = Math.min(0.05, rawDt);
      const dt = clampedRaw * (this.paused ? 0 : this.speed);

      // 物理刚体碰撞、重力落地、耦合液体晃动始终实时运行（即使暂停化学反应，拖放器材依然具有真实物理手感！）
      if (this.physics) {
        this.physics.step(clampedRaw);
      }

      // 粒子与倾倒液流始终平滑动画更新
      this._updateParticles(clampedRaw);
      this._updatePourAnims(clampedRaw);

      if (dt <= 0) return;
      this.simTime += dt;

      // 重置每帧瞬时物理通量
      for (const obj of this.objects) {
        if (obj.phys) {
          obj.phys.heatFluxW = 0;
          obj.phys.gasFlowMlS = 0;
        }
      }

      // 1. 加热/制冷/搅拌/滴定管/天平等器材间耦合
      this._stepEquipmentInteractions(dt);

      // 2. 每个容器的热力学、汽化潜热与阿伦尼乌斯化学反应动力学
      for (const obj of this.objects) {
        if (!this.isContainer(obj)) continue;

        obj.sloshPhase += dt * (4.5 + obj.stirEnergy * 9);
        obj.sloshAmp *= Math.exp(-dt * 2.2);
        obj.stirEnergy *= Math.exp(-dt * 0.55);
        if (obj.activeFlameTimer > 0) {
          obj.activeFlameTimer -= dt;
          if (obj.activeFlameTimer <= 0) obj.activeFlameColor = null;
        }
        if (obj.recentGas && this.simTime - obj.recentGas.time > 4.0) {
          obj.recentGas = null;
        }

        const metrics = this.computeMetrics(obj);

        // 牛顿对流散热 + 斯特藩-玻尔兹曼辐射散热
        const T_K = obj.temp + 273.15;
        const T_ambK = AMBIENT_TEMP + 273.15;
        const areaM2 = 0.018;
        const qLossW = 12.0 * areaM2 * (obj.temp - AMBIENT_TEMP) * 8 + 0.85 * SIGMA_SB * areaM2 * (Math.pow(T_K, 4) - Math.pow(T_ambK, 4));
        const dTCool = -(qLossW * dt) / Math.max(45, metrics.heatCapJ);
        obj.temp += dTCool;
        if (obj.phys) obj.phys.heatFluxW -= qLossW;

        // 真实相变潜热：达到沸点后多余热量转化为汽化潜热 (ΔH_vap = 40.65 kJ/mol)，温度钳位在沸点并剧烈沸腾蒸发
        if (metrics.isBoiling) {
          const excessT = Math.max(0, obj.temp - metrics.boilingPoint);
          const excessJ = excessT * metrics.heatCapJ + Math.max(0, (obj.phys ? obj.phys.heatFluxW : 0)) * dt * 0.35;
          const evapMol = excessJ / 40650;
          obj.temp = Math.min(obj.temp, metrics.boilingPoint + 0.25);

          if (Math.random() < dt * (14 + Math.min(25, excessJ * 0.4))) {
            this._spawnBubble(obj, [232, 240, 248], true);
          }
          if (Math.random() < dt * 8) {
            this._spawnSmoke(obj, [238, 244, 250], 18.0);
          }
          if (obj.contents.H2O && evapMol > 1e-6) {
            obj.contents.H2O = Math.max(0, obj.contents.H2O - evapMol);
            if (obj.contents.H2O < 1e-6) delete obj.contents.H2O;
          }
        }

        // 执行全部匹配化学反应
        this._stepReactions(obj, metrics, dt);
      }

      // 3. 定时采集数据用于右侧实时曲线
      this._sampleTimer += dt;
      if (this._sampleTimer >= 0.4) {
        this._sampleTimer = 0;
        for (const obj of this.objects) {
          if (this.isContainer(obj)) {
            this.recordSample(obj);
          }
        }
      }
    }

    /** 设备间的 3D 空间物理交互（本生灯加热、加热台、冰水浴、电子天平称量、滴定管放液） */
    _stepEquipmentInteractions(dt) {
      const containers = this.objects.filter((o) => this.isContainer(o));

      for (const dev of this.objects) {
        // 本生灯：对流 + 热辐射传热，并实时记录热通量 (W)
        if (dev.kind === 'heater') {
          let hasAbove = false;
          const targetTemp = 180 + dev.heatLevel * 480;
          for (const c of containers) {
            if (c.kind !== 'vessel') continue;
            const distXZ = Math.hypot(c.wx - dev.wx, c.wz - dev.wz);
            if (distXZ < 0.65 && c.wy >= 0.6) {
              hasAbove = true;
              if (dev.powerOn) {
                const powerW = 680 * dev.heatLevel * Math.max(0.05, (targetTemp - c.temp) / targetTemp);
                const m = this.computeMetrics(c);
                const dT = (powerW * dt) / Math.max(40, m.heatCapJ);
                if (c.temp < targetTemp) {
                  c.temp = Math.min(targetTemp, c.temp + dT * 1.45);
                }
                if (c.phys) c.phys.heatFluxW += powerW;
              }
            }
          }
          dev._hasVesselAbove = hasAbove;
        }

        // 磁力搅拌加热台
        if (dev.kind === 'hotplate') {
          for (const c of containers) {
            if (c.kind !== 'vessel') continue;
            const distXZ = Math.hypot(c.wx - dev.wx, c.wz - dev.wz);
            if (distXZ < 0.72) {
              if (dev.powerOn) {
                const targetTemp = 60 + dev.heatLevel * 290;
                const powerW = 520 * dev.heatLevel * Math.max(0.05, (targetTemp - c.temp) / targetTemp);
                const m = this.computeMetrics(c);
                const dT = (powerW * dt) / Math.max(40, m.heatCapJ);
                if (c.temp < targetTemp) {
                  c.temp = Math.min(targetTemp, c.temp + dT * 1.35);
                }
                if (c.phys) c.phys.heatFluxW += powerW;
              }
              if (dev.stirOn) {
                c.stirEnergy = Math.max(c.stirEnergy, 0.85);
                c.sloshAmp = Math.max(c.sloshAmp, 0.25);
              }
            }
          }
        }

        // 冰水浴槽制冷（对流强冷 + 负热通量）
        if (dev.kind === 'cooler') {
          for (const c of containers) {
            if (c.kind !== 'vessel') continue;
            const distXZ = Math.hypot(c.wx - dev.wx, c.wz - dev.wz);
            if (distXZ < 0.72) {
              const dT = (0.0 - c.temp) * Math.min(1, dt * 0.9);
              c.temp += dT;
              if (c.phys) c.phys.heatFluxW += (dT * this.computeMetrics(c).heatCapJ) / Math.max(0.005, dt);
            }
          }
        }

        // 电子分析天平实时称重
        if (dev.kind === 'balance') {
          let gross = 0;
          for (const c of containers) {
            if (c.kind !== 'vessel') continue;
            const distXZ = Math.hypot(c.wx - dev.wx, c.wz - dev.wz);
            if (distXZ < 0.65) {
              gross += this.computeMetrics(c).grossMass;
            }
          }
          dev._lastMeasuredGross = gross;
        }

        // 滴定管 / 分液漏斗连续放液
        if (dev.kind === 'burette' && dev.valveOpen) {
          const under = this.findVesselBelow(dev);
          if (under) {
            const ok = this.dispenseVolume(dev, under, dt * 6.0);
            if (!ok) dev.valveOpen = false;
          }
        }

        // 台式高速离心机：放上或靠近含沉淀容器并开启，瞬间完成高速沉降
        if (dev.kind === 'centrifuge' && dev.powerOn) {
          for (const c of containers) {
            if (c.kind !== 'vessel') continue;
            if (Math.hypot(c.wx - dev.wx, c.wz - dev.wz) < 0.95 && c.phys) {
              c.phys.settleProgress = Math.min(1.0, c.phys.settleProgress + dt * 2.5);
              c.stirEnergy = 0;
            }
          }
        }

        // 直流电解电源：通电后自动查找最近容器，触发真实电解反应
        if (dev.kind === 'electrolysis') {
          let targetCell = null;
          let minD = 1.95;
          for (const c of containers) {
            if (c.kind !== 'vessel') continue;
            const d = Math.hypot(c.wx - dev.wx, c.wz - dev.wz);
            if (d < minD) { minD = d; targetCell = c; }
          }
          dev._electroTarget = targetCell;
          if (dev.powerOn && targetCell) {
            this._stepElectrolysis(dev, targetCell, dt);
          }
        }

        // 数显恒温水浴锅 (30-98°C 恒温控温)
        if (dev.kind === 'waterbath' && dev.powerOn) {
          const targetT = 30 + dev.heatLevel * 68;
          for (const c of containers) {
            if (c.kind !== 'vessel') continue;
            if (Math.hypot(c.wx - dev.wx, c.wz - dev.wz) < 0.85) {
              const dT = (targetT - c.temp) * Math.min(1, dt * 0.9);
              c.temp += dT;
              if (c.phys) c.phys.heatFluxW += (dT * this.computeMetrics(c).heatCapJ) / Math.max(0.005, dt);
            }
          }
        }

        // 高温马弗炉 (最高 980°C，可高温煅烧 CaCO3、HgO 等)
        if (dev.kind === 'furnace' && dev.powerOn) {
          const targetT = 200 + dev.heatLevel * 780;
          for (const c of containers) {
            if (c.kind !== 'vessel') continue;
            if (Math.hypot(c.wx - dev.wx, c.wz - dev.wz) < 1.05) {
              const powerW = 1400 * dev.heatLevel;
              const m = this.computeMetrics(c);
              c.temp = Math.min(targetT, c.temp + (powerW * dt) / Math.max(35, m.heatCapJ));
              if (c.phys) c.phys.heatFluxW += powerW;
            }
          }
        }

        // 液氮深冷杜瓦瓶 (-78°C 超低温急冷 + 溢出白雾)
        if (dev.kind === 'cryo') {
          if (Math.random() < dt * 5) {
            this._spawnSmoke(dev, [224, 242, 254], 38.0);
          }
          for (const c of containers) {
            if (c.kind !== 'vessel') continue;
            if (Math.hypot(c.wx - dev.wx, c.wz - dev.wz) < 1.10) {
              const dT = (-78.0 - c.temp) * Math.min(1, dt * 0.75);
              c.temp = Math.max(-78, c.temp + dT);
              if (c.phys) c.phys.heatFluxW += (dT * this.computeMetrics(c).heatCapJ) / Math.max(0.005, dt);
            }
          }
        }

        // 超声波分散仪 / 高频漩涡振荡器
        if ((dev.kind === 'ultrasonic' || dev.kind === 'vortex') && dev.powerOn) {
          for (const c of containers) {
            if (c.kind !== 'vessel') continue;
            if (Math.hypot(c.wx - dev.wx, c.wz - dev.wz) < 0.85) {
              c.stirEnergy = 1.0;
              c.sloshAmp = Math.max(c.sloshAmp, 0.75);
              if (c.phys) {
                c.phys.vortexOmega = 32.0;
                c.phys.settleProgress = Math.max(0.18, c.phys.settleProgress - dt * 1.2);
              }
            }
          }
        }

        // 旋转蒸发仪：加速蒸发邻近容器中的易挥发溶剂
        if (dev.kind === 'rotovap' && dev.powerOn) {
          for (const c of containers) {
            if (c.kind !== 'vessel') continue;
            if (Math.hypot(c.wx - dev.wx, c.wz - dev.wz) < 1.65) {
              for (const solv of ['CH3COCH3', 'DiethylEther', 'CH3OH', 'C2H5OH', 'H2O']) {
                if (c.contents[solv] && c.contents[solv] > 0.005) {
                  c.contents[solv] = Math.max(0, c.contents[solv] - dt * 0.08);
                  if (c.contents[solv] < 1e-5) delete c.contents[solv];
                }
              }
            }
          }
        }
      }
    }

    /** 真实电化学电解引擎（法拉第电解定律：按电压与电导率计算反应速率） */
    _stepElectrolysis(power, cell, dt) {
      const m = this.computeMetrics(cell);
      if (!m.hasLiquid || m.liquidVolMl < 2) return;
      const volts = 2 + power.heatLevel * 22; // 2~24V
      if (volts < 2.2) return;
      const currentScale = Math.min(2.5, (volts / 12) * Math.max(0.25, Math.min(2.0, m.conductivity / 35)));
      const xi = 0.012 * currentScale * dt;

      // 优先分支：1. 电解 CuSO4 (2CuSO4 + 2H2O -> 2Cu↓ + O2↑ + 2H2SO4)
      if ((cell.contents.CuSO4 || 0) > 1e-4 && (cell.contents.H2O || 0) > 1e-3) {
        const step = Math.min(xi, cell.contents.CuSO4 / 2);
        cell.contents.CuSO4 -= step * 2;
        cell.contents.H2O -= step * 2;
        this._addMoles(cell, 'Cu', step * 2);
        this._addMoles(cell, 'H2SO4', step * 2);
        cell.gasProduced.O2 = (cell.gasProduced.O2 || 0) + step;
        cell.recentGas = { id: 'O2', time: this.simTime };
        if (Math.random() < 0.7) this._spawnBubble(cell, [215, 242, 255], false);
        this._logElectroRxn(cell, 'elec_cuso4', '电解硫酸铜溶液', '2CuSO<sub>4</sub> + 2H<sub>2</sub>O —(通电)→ 2Cu↓ + O<sub>2</sub>↑ + 2H<sub>2</sub>SO<sub>4</sub>', '阴极析出紫红色金属铜，阳极冒出氧气气泡，溶液蓝色变浅并呈酸性');
      }
      // 2. 氯碱工业：电解氯化钠溶液 (2NaCl + 2H2O -> 2NaOH + H2↑ + Cl2↑)
      else if ((cell.contents.NaCl || 0) > 1e-4 && (cell.contents.H2O || 0) > 1e-3) {
        const step = Math.min(xi, cell.contents.NaCl / 2);
        cell.contents.NaCl -= step * 2;
        cell.contents.H2O -= step * 2;
        this._addMoles(cell, 'NaOH', step * 2);
        cell.gasProduced.H2 = (cell.gasProduced.H2 || 0) + step;
        cell.gasProduced.Cl2 = (cell.gasProduced.Cl2 || 0) + step;
        cell.recentGas = { id: 'H2', time: this.simTime };
        if (Math.random() < 0.75) this._spawnBubble(cell, [195, 224, 96], false);
        if (Math.random() < 0.35) this._spawnSmoke(cell, [182, 216, 68], 70.9);
        this._logElectroRxn(cell, 'elec_nacl', '氯碱工业 (电解食盐水)', '2NaCl + 2H<sub>2</sub>O —(通电)→ 2NaOH + H<sub>2</sub>↑ + Cl<sub>2</sub>↑', '阴极产氢气且溶液变强碱（酚酞变红），阳极放出黄绿色氯气！');
      }
      // 3. 电解水 (2H2O -> 2H2↑ + O2↑)
      else if ((cell.contents.H2O || 0) > 0.02) {
        const step = Math.min(xi, cell.contents.H2O / 2);
        cell.contents.H2O -= step * 2;
        cell.gasProduced.H2 = (cell.gasProduced.H2 || 0) + step * 2;
        cell.gasProduced.O2 = (cell.gasProduced.O2 || 0) + step;
        cell.recentGas = { id: 'H2', time: this.simTime };
        if (Math.random() < 0.8) this._spawnBubble(cell, [225, 242, 255], false);
        this._logElectroRxn(cell, 'elec_h2o', '直流电解水制氢氧', '2H<sub>2</sub>O —(通电)→ 2H<sub>2</sub>↑ + O<sub>2</sub>↑', '双石墨电极剧烈产生气泡，阴极氢气与阳极氧气体积比精确为 2:1！');
      }
      cell.lastActiveRxnTime = this.simTime;
      if (cell.phys) cell.phys.heatFluxW += volts * currentScale * 6;
    }

    _logElectroRxn(obj, id, name, eqHtml, phenomenon) {
      const lastT = obj.lastRxnToast[id] || -999;
      if (this.simTime - lastT > 24.0) {
        obj.lastRxnToast[id] = this.simTime;
        this.totalReactionEvents++;
        const entry = {
          time: this.simTime,
          vesselLabel: obj.label,
          vesselId: obj.id,
          rxn: { id, name, type: '电解', eqHtml, enthalpy: +285.8, effects: { gas: 'H2' }, phenomenon },
          xi: 0.01
        };
        this.reactionLog.unshift(entry);
        if (this.reactionLog.length > 60) this.reactionLog.pop();
        this.playSound('fizz');
        if (this.onReactionEvent) this.onReactionEvent(entry);
      }
    }

    /** 查找滴定管尖嘴正下方的容器 (3D XZ 距离) */
    findVesselBelow(burette) {
      let best = null;
      let bestDist = Infinity;
      for (const o of this.objects) {
        if (o.kind !== 'vessel' || o.id === burette.id) continue;
        const d = Math.hypot(o.wx - burette.wx, o.wz - burette.wz);
        if (d < 0.78 && d < bestDist) {
          bestDist = d;
          best = o;
        }
      }
      return best;
    }

    /** 查找温度计或 pH 探头插入的容器 */
    findProbeTarget3D(probe) {
      for (const c of this.objects) {
        if (c.kind !== 'vessel' || c.id === probe.id) continue;
        const d = Math.hypot(c.wx - probe.wx, c.wz - probe.wz);
        if (d < (c.radius3d || 0.42) + 0.16) return c;
      }
      return null;
    }

    /** 化学反应动力学步进 */
    _stepReactions(obj, metrics, dt) {
      const contents = obj.contents;

      for (const rxn of ChemLab.REACTIONS) {
        // 检查温度阈值
        if (rxn.minTemp && obj.temp < rxn.minTemp) continue;

        // 检查催化剂需求
        let catBoost = 1.0;
        if (rxn.catalyst && rxn.catalyst.length > 0) {
          const hasCat = rxn.catalyst.some((cid) => (contents[cid] || 0) > 1e-6);
          if (!hasCat) continue;
          catBoost = 2.0;
        }

        // 计算限量反应物最大可进行反应进度 xi_max (mol)
        let maxXi = Infinity;
        for (const [rId, coeff] of Object.entries(rxn.reactants)) {
          const avail = contents[rId] || 0;
          if (avail <= 1e-7) {
            maxXi = 0;
            break;
          }
          maxXi = Math.min(maxXi, avail / coeff);
        }
        if (maxXi <= 1e-7) continue;

        // 真实阿伦尼乌斯方程动力学: k(T) = k_298 * exp((Ea/R) * (1/298.15 - 1/T))
        // 低温冰水浴显著抑制非瞬时反应，加热则呈指数级加速
        const T_K = Math.max(250, obj.temp + 273.15);
        const Ea = rxn.rate >= 5.0 ? 8000 : (rxn.minTemp ? 48000 : 28000); // J/mol
        const arrhenius = Math.max(0.08, Math.min(8.0, Math.exp((Ea / R_GAS) * (1 / 298.15 - 1 / T_K))));
        const vortexBoost = obj.phys ? (obj.phys.vortexOmega * 0.08) : 0;
        const stirFactor = 1.0 + obj.stirEnergy * 1.4 + vortexBoost;
        const stepXi = Math.min(maxXi, rxn.rate * catBoost * arrhenius * stirFactor * dt * 0.08);
        if (stepXi <= 1e-9) continue;

        // 消耗反应物
        for (const [rId, coeff] of Object.entries(rxn.reactants)) {
          contents[rId] = Math.max(0, (contents[rId] || 0) - stepXi * coeff);
          if (contents[rId] < 1e-8) delete contents[rId];
        }

        // 生成产物（气体按理想气体状态方程 PV=nRT 计算实时流速 mL/s）
        for (const [pId, coeff] of Object.entries(rxn.products)) {
          const pChem = ChemLab.CHEMICALS[pId];
          const prodMol = stepXi * coeff;
          if (pChem && pChem.state === 'g') {
            obj.gasProduced[pId] = (obj.gasProduced[pId] || 0) + prodMol;
            obj.recentGas = { id: pId, time: this.simTime };
            if (obj.phys) {
              // V(mL) = n * R * T / P * 1e6 / 101325
              const volMl = (prodMol * R_GAS * T_K / 101325) * 1e6;
              obj.phys.gasFlowMlS += volMl / Math.max(0.005, dt);
            }
          } else {
            this._addMoles(obj, pId, prodMol);
            // 新生成的沉淀从悬浮态开始按斯托克斯定律沉降
            if (pChem && !pChem.soluble && obj.phys) {
              obj.phys.settleProgress = Math.max(0.25, obj.phys.settleProgress - 0.15);
            }
          }
        }

        // 反应焓变引起温度变化 + 瞬时反应放热功率统计 (W)
        const heatReleasedJ = -rxn.enthalpy * 1000 * stepXi;
        const dT = heatReleasedJ / Math.max(45, metrics.heatCapJ);
        obj.temp = Math.max(-10, Math.min(680, obj.temp + dT));
        obj.lastActiveRxnTime = this.simTime;
        if (obj.phys) {
          obj.phys.heatFluxW += heatReleasedJ / Math.max(0.005, dt);
        }

        // 视觉特效 + 剧烈放热/产气物理冲击反冲 (Shockwave & Gas Recoil)
        if (rxn.effects) {
          if (rxn.effects.gas) {
            const gChem = ChemLab.CHEMICALS[rxn.effects.gas];
            const gCol = (gChem && gChem.gasColor) || [225, 240, 255];
            const count = rxn.effects.violent ? 4 : 2;
            for (let i = 0; i < count; i++) {
              if (Math.random() < 0.72) this._spawnBubble(obj, gCol, false);
            }
          }
          if (rxn.effects.smoke) {
            const sChem = ChemLab.CHEMICALS[rxn.effects.smoke];
            const sCol = (sChem && sChem.gasColor) || [220, 225, 232];
            if (Math.random() < 0.5) this._spawnSmoke(obj, sCol, sChem ? sChem.M : 29.0);
          }
          if (rxn.effects.sparks) {
            obj.sloshAmp = Math.min(1, obj.sloshAmp + 0.35);
            if (Math.random() < 0.55) this._spawnSpark(obj, rxn.effects.flameColor || '#ffaa00');
          }
          if (rxn.effects.violent && this.physics && Math.random() < dt * 12) {
            // 钠/钾遇水等剧烈反应对烧杯施加真实微弱机械震颤与液面冲击！
            this.physics.applyImpulse(obj, (Math.random() - 0.5) * 0.12, 0.08, (Math.random() - 0.5) * 0.12, 1.3);
          }
          if (rxn.effects.flameColor) {
            obj.activeFlameColor = rxn.effects.flameColor;
            obj.activeFlameTimer = 0.45;
          }
        }

        // 记录反应日志与 Toast（同一容器同一持续反应 24 秒内去重，避免缓慢反应刷屏）
        const lastT = obj.lastRxnToast[rxn.id] || -999;
        if (this.simTime - lastT > 24.0) {
          obj.lastRxnToast[rxn.id] = this.simTime;
          this.totalReactionEvents++;
          const entry = {
            time: this.simTime,
            vesselLabel: obj.label,
            vesselId: obj.id,
            rxn: rxn,
            xi: stepXi
          };
          this.reactionLog.unshift(entry);
          if (this.reactionLog.length > 60) this.reactionLog.pop();

          if (rxn.effects && rxn.effects.violent) {
            this.playSound('pop');
          } else if (rxn.effects && rxn.effects.gas) {
            this.playSound('fizz');
          } else {
            this.playSound('react');
          }

          if (this.onReactionEvent) {
            this.onReactionEvent(entry);
          }
        }
      }
    }

    /** 工具拖拽接触交互（搅拌棒、带火星木条、焰色铂丝棒、胶头滴管） */
    handleToolDrop(tool, target) {
      if (!tool || !target) return;

      // 1. 玻璃棒搅拌
      if (tool.kind === 'rod' && this.isContainer(target)) {
        target.stirEnergy = 1.0;
        target.sloshAmp = 0.85;
        this.playSound('clink');
        this.emitFeedback(`正在用玻璃棒搅拌 ${target.label}，溶解与反应速率提高`, 'info');
        return;
      }

      // 2. 带火星 / 燃着木条检验气体
      if (tool.kind === 'splint' && this.isContainer(target)) {
        const recent = target.recentGas;
        if (!recent) {
          this.emitFeedback(`${target.label} 瓶口目前无明显气体逸出，木条无变化`, 'info');
          return;
        }
        if (recent.id === 'O2') {
          tool.splintState = 'flame';
          this._spawnSpark(target, '#fbbf24');
          this.playSound('pop');
          this.emitFeedback(`【氧气检验】带火星木条在 ${target.label} 口剧烈复燃，证实产生 O₂！`, 'gas');
        } else if (recent.id === 'H2') {
          tool.splintState = 'flame';
          for (let i = 0; i < 12; i++) this._spawnSpark(target, '#60a5fa');
          this.playSound('pop');
          this.emitFeedback(`【氢气检验】听到清脆爆鸣声并见淡蓝色火焰，证实产生 H₂！`, 'exo');
        } else if (recent.id === 'CO2') {
          tool.splintState = 'out';
          this.emitFeedback(`【二氧化碳检验】燃着的木条立即熄灭，证实产生不可燃气体 CO₂！`, 'info');
        } else {
          const gChem = ChemLab.CHEMICALS[recent.id];
          this.emitFeedback(`检测到逸出气体：${gChem ? gChem.name : recent.id}`, 'info');
        }
        return;
      }

      // 3. 焰色反应铂丝棒：接触容器蘸取金属离子；接触本生灯激发焰色
      if (tool.kind === 'flamewire') {
        if (this.isContainer(target)) {
          let found = null;
          for (const id of Object.keys(target.contents)) {
            const c = ChemLab.CHEMICALS[id];
            if (c && c.flameColor && target.contents[id] > 1e-7) {
              found = c;
              break;
            }
          }
          if (found) {
            tool.dippedChem = found.id;
            this.playSound('clink');
            this.emitFeedback(`铂丝已蘸取 ${found.name} (${found.formula})，请拖至燃烧的本生灯火焰中观察焰色`, 'info');
          } else {
            this.emitFeedback(`${target.label} 中未检测到含特征焰色的金属离子`, 'warn');
          }
          return;
        }
        if (target.kind === 'heater') {
          if (!target.powerOn) {
            this.emitFeedback('请先打开本生灯开关点燃火焰', 'warn');
            return;
          }
          if (!tool.dippedChem) {
            this.emitFeedback('铂丝尚未蘸取样品，请先将铂丝拖到含金属盐的容器上', 'warn');
            return;
          }
          const c = ChemLab.CHEMICALS[tool.dippedChem];
          if (c && c.flameColor) {
            target.activeFlameColor = c.flameColor[0];
            target.activeFlameTimer = 4.0;
            this.playSound('react');
            this.emitFeedback(`【焰色反应】${c.name} (${c.formula}) 呈现特征 ${c.flameColor[1]} 火焰！`, 'exo');
          }
          return;
        }
      }

      // 4. 胶头滴管 / 微量移液枪：空管则吸液，有液则滴加
      if (tool.kind === 'dropper' && this.isContainer(target)) {
        const myMetrics = this.computeMetrics(tool);
        const takeVol = tool.equipId === 'micropipette' ? 1.0 : 5.0;
        const dropVol = tool.equipId === 'micropipette' ? 0.5 : 1.5;
        if (myMetrics.volumeMl < 0.15) {
          const tMetrics = this.computeMetrics(target);
          if (tMetrics.volumeMl < 0.15) {
            this.emitFeedback(`${target.label} 内无液体可供吸取`, 'warn');
            return;
          }
          this.transfer(target, tool, Math.min(1, takeVol / tMetrics.volumeMl));
          this.emitFeedback(`${tool.label} 已从 ${target.label} 吸取约 ${takeVol} mL 溶液`, 'info');
        } else {
          this.dispenseVolume(tool, target, dropVol);
          this.emitFeedback(`${tool.label} 向 ${target.label} 精准滴加了 ${dropVol} mL 试剂`, 'info');
        }
        return;
      }

      // 5. 蒸馏水洗瓶：直接喷淋注入 20 mL 蒸馏水
      if (tool.kind === 'washbottle' && this.isContainer(target)) {
        this.addReagent(target, 'H2O', 20, 'mL', 1.0);
        this.emitFeedback(`洗瓶向 ${target.label} 喷淋注入了 20 mL 蒸馏水`, 'info');
        return;
      }

      // 6. 广泛 pH 试纸：蘸取显色并报告比色读数
      if (tool.kind === 'phpaper' && this.isContainer(target)) {
        const m = this.computeMetrics(target);
        if (!m.hasLiquid) {
          this.emitFeedback(`${target.label} 内无水溶液，干试纸不变色`, 'warn');
          return;
        }
        const ph = m.ph;
        const palette = [
          [1, '#dc2626', '深红 (极强酸)'], [3, '#ea580c', '橙红 (强酸)'], [5, '#f59e0b', '橙黄 (弱酸)'],
          [6.5, '#eab308', '黄绿 (微酸)'], [7.5, '#22c55e', '草绿 (中性)'], [9, '#06b6d4', '青蓝 (弱碱)'],
          [11, '#2563eb', '深蓝 (强碱)'], [14, '#7c3aed', '深紫 (极强碱)']
        ];
        const hit = palette.find(([lim]) => ph <= lim) || palette[palette.length - 1];
        tool._lastPaperColor = hit[1];
        this.playSound('clink');
        this.emitFeedback(`【广泛 pH 试纸比色】${target.label} 显 ${hit[2]}，实测 pH ≈ ${ph.toFixed(2)}`, 'info');
        return;
      }

      // 7. 玻璃三角漏斗 / 长颈漏斗：拖到含沉淀容器自动过滤分离
      if (tool.kind === 'funnel' && this.isContainer(target)) {
        this.filterVessel(target);
        return;
      }

      // 8. 100 mL 气体注射器：抽吸并测量产气容器累计气体体积
      if (tool.kind === 'gassyringe' && this.isContainer(target)) {
        let totalMl = 0;
        const names = [];
        for (const [gid, gmol] of Object.entries(target.gasProduced || {})) {
          if (gmol > 1e-6) {
            totalMl += gmol * 24500;
            const gc = ChemLab.CHEMICALS[gid];
            names.push(gc ? gc.formula : gid);
          }
        }
        tool._collectedMl = Math.min(100, totalMl);
        this.playSound('pour');
        if (totalMl > 0.1) {
          this.emitFeedback(`【气体注射器定量】从 ${target.label} 收集到 ${names.join('/')} 共 ${totalMl.toFixed(1)} mL`, 'gas');
        } else {
          this.emitFeedback(`${target.label} 暂无气体产生可供针筒收集`, 'warn');
        }
      }
    }

    /** 采集单点历史数据 */
    recordSample(obj) {
      const m = this.computeMetrics(obj);
      obj.history.push({
        t: Number(this.simTime.toFixed(1)),
        temp: Number(m.temp || obj.temp.toFixed(2)),
        ph: Number(m.ph.toFixed(2)),
        vol: Number(m.volumeMl.toFixed(1))
      });
      if (obj.history.length > 160) {
        obj.history.shift();
      }
    }

    _spawnBubble(obj, color, isBoil) {
      const m = this.computeMetrics(obj);
      const fillRatio = Math.min(0.92, m.volumeMl / Math.max(1, obj.spec.capacity));
      const h3 = (obj.height3d || 1.0) * 0.82 * Math.max(0.15, fillRatio);
      const rad = (obj.radius3d || 0.35) * 0.65;
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() * rad;
      this.particles.push({
        type: 'bubble',
        wx: obj.wx + Math.cos(ang) * dist,
        wy: obj.wy + 0.08 + Math.random() * Math.max(0.08, h3 * 0.35),
        wz: obj.wz + Math.sin(ang) * dist,
        vx: (Math.random() - 0.5) * 0.14,
        vy: 0.45 + Math.random() * (isBoil ? 0.65 : 0.45),
        vz: (Math.random() - 0.5) * 0.14,
        topLimit: obj.wy + 0.06 + h3,
        color: color,
        size3d: isBoil ? 0.022 + Math.random() * 0.018 : 0.016 + Math.random() * 0.016,
        life: 0.85,
        maxLife: 0.85
      });
    }

    _spawnSmoke(obj, color, molarMass) {
      // 阿基米德气体浮力与密度：轻气体 (H2O_g M=18) 急速上浮，重毒气 (NO2 M=46, Cl2 M=71) 在瓶口沉郁盘旋后缓缓飘散
      const M = molarMass || 29.0;
      const buoyancy = M < 29 ? (0.45 + (29 - M) * 0.025) : Math.max(0.08, 0.32 - (M - 29) * 0.005);
      this.particles.push({
        type: 'smoke',
        wx: obj.wx + (Math.random() - 0.5) * 0.22,
        wy: obj.wy + (obj.height3d || 1.0) + 0.04,
        wz: obj.wz + (Math.random() - 0.5) * 0.22,
        vx: (Math.random() - 0.5) * 0.24,
        vy: buoyancy + Math.random() * 0.18,
        vz: (Math.random() - 0.5) * 0.24,
        buoyancyAcc: (29 - M) * 0.006,
        color: color,
        size3d: 0.22 + Math.random() * 0.16,
        life: M > 40 ? 2.4 : 1.7,
        maxLife: M > 40 ? 2.4 : 1.7
      });
    }

    _spawnSpark(obj, hexColor) {
      for (let i = 0; i < 4; i++) {
        this.particles.push({
          type: 'spark',
          wx: obj.wx + (Math.random() - 0.5) * 0.22,
          wy: obj.wy + (obj.height3d || 1.0) * 0.68,
          wz: obj.wz + (Math.random() - 0.5) * 0.22,
          vx: (Math.random() - 0.5) * 1.6,
          vy: 0.9 + Math.random() * 1.4,
          vz: (Math.random() - 0.5) * 1.6,
          hex: hexColor,
          life: 0.58,
          maxLife: 0.58
        });
      }
    }

    _updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.wx += p.vx * dt;
        p.wy += p.vy * dt;
        p.wz += p.vz * dt;
        if (p.type === 'spark' || p.type === 'powder' || p.type === 'drop') {
          p.vy -= 3.2 * dt;
        }
        if (p.type === 'smoke') {
          p.vy += (p.buoyancyAcc || 0) * dt;
          p.vx += (Math.random() - 0.5) * 0.35 * dt;
          p.vz += (Math.random() - 0.5) * 0.35 * dt;
        }
        if (p.type === 'bubble' && p.wy > p.topLimit) {
          p.life = 0;
        }
        if ((p.type === 'drop' || p.type === 'powder') && p.floorY !== undefined && p.wy < p.floorY) {
          p.life = 0;
        }
      }
    }

    _updatePourAnims(dt) {
      for (let i = this.pourAnims.length - 1; i >= 0; i--) {
        const a = this.pourAnims[i];
        a.time += dt;
        if (a.time >= a.duration) {
          this.pourAnims.splice(i, 1);
        }
      }
    }

    emitFeedback(text, kind) {
      if (this.onToolFeedback) {
        this.onToolFeedback(text, kind || 'info');
      }
    }

    /** 程序化 Web Audio 实验室音效（倾倒/冒泡/爆鸣/轻敲玻璃） */
    playSound(type) {
      if (!this.soundEnabled) return;
      try {
        if (!this.audioCtx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.audioCtx = new AC();
        }
        const ctx = this.audioCtx;
        if (ctx.state === 'suspended') ctx.resume();
        const now = ctx.currentTime;

        if (type === 'clink') {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(1480, now);
          osc.frequency.exponentialRampToValueAtTime(920, now + 0.08);
          gain.gain.setValueAtTime(0.06, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.09);
        } else if (type === 'pop') {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(320, now);
          osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
          gain.gain.setValueAtTime(0.16, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.15);
        } else if (type === 'pour' || type === 'fizz' || type === 'powder') {
          const dur = type === 'pour' ? 0.18 : 0.14;
          const bufSize = Math.floor(ctx.sampleRate * dur);
          const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < bufSize; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.6));
          }
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = type === 'fizz' ? 3200 : type === 'powder' ? 2100 : 900;
          const gain = ctx.createGain();
          gain.gain.value = 0.055;
          src.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);
          src.start(now);
        } else if (type === 'react') {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.exponentialRampToValueAtTime(780, now + 0.12);
          gain.gain.setValueAtTime(0.045, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.13);
        }
      } catch (_) {
        // 忽略浏览器音频自动播放限制
      }
    }
  }

  ChemLab.LabEngine = LabEngine;
})(window);
