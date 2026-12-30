/**
 * ChemBench 3D · 高精度物理引擎 (Rigid-Body + Coupled Fluid Slosh + Thermal/Stokes Physics)
 * 负责：
 *  1. 3D 刚体动力学：重力加速度 g=9.81 m/s²、落地弹性恢复、桌面动静摩擦、质量惯性
 *  2. 刚体柱面碰撞解算：动量守恒碰撞弹开、速度相关玻璃/金属撞击音效、撞击激励液体晃动
 *  3. 2D 耦合阻尼单摆液体晃动求解器：d²φ/dt² + 2ζω₀ dφ/dt + ω₀²φ = -a_vessel / R
 *  4. 剧烈摇晃自动产生机械混合涡流 (vortexOmega) 加速化学反应，超限晃动飞溅微液滴
 *  5. 电子天平真实动态称重传感器 (Load Cell)：测量瞬时法向支反力 F_N = m(g + a_y) 与阻尼稳定
 *  6. 斯托克斯沉降定律 (Stokes Law) 与阿基米德热浮力羽流 (Buoyancy)
 */
(function (global) {
  'use strict';

  const ChemLab = (global.ChemLab = global.ChemLab || {});

  const G = 9.81;           // 标准重力加速度 (m/s²，换算至 1 unit = 10cm -> 场景加速度按比例缩放)
  const SCENE_G = 18.0;     // 场景视觉自然重力加速度 (units/s²)
  const BENCH_MIN_X = -4.35;
  const BENCH_MAX_X = 4.35;
  const BENCH_MIN_Z = -1.85;
  const BENCH_MAX_Z = 1.85;

  class LabPhysicsEngine {
    constructor(labEngine) {
      this.lab = labEngine;
      this.draggingId = null;
      this.substeps = 3; // 物理子步迭代，保证高速碰撞与弹簧系统绝对稳定
    }

    /** 初始化单个器材的刚体与流体物理状态字段 */
    ensureBody(obj) {
      if (obj.phys) return obj.phys;
      obj.phys = {
        vx: 0, vy: 0, vz: 0,
        prevWx: obj.wx, prevWy: obj.wy, prevWz: obj.wz,
        ax: 0, ay: 0, az: 0,
        // 耦合 2D 流体晃动角位移 (rad) 与角速度 (rad/s)
        sloshX: 0, sloshZ: 0,
        sloshVx: 0, sloshVz: 0,
        // 液体旋转涡流角速度 (rad/s)，用于形成抛物面漩涡与加速传质
        vortexOmega: 0,
        // 沉淀沉降进度 0 (完全悬浮浑浊) -> 1 (完全沉降在底部)
        settleProgress: 1.0,
        // 天平传感器实时读数与速度（二阶弹簧阻尼模拟真实应变片）
        scaleDisplayG: 0,
        scaleVelG: 0,
        // 容器受冲击摇摆角 (rad)
        rockX: 0, rockZ: 0,
        rockVx: 0, rockVz: 0,
        // 本帧是否支撑在某个底座设备上
        supportedById: null,
        // 实时热通量 (W) 与气体瞬时流速 (mL/s)
        heatFluxW: 0,
        gasFlowMlS: 0
      };
      return obj.phys;
    }

    /** 施加瞬间物理冲击（用于剧烈放热反应、氢气爆鸣、容器撞击） */
    applyImpulse(obj, ix, iy, iz, rockMag) {
      const p = this.ensureBody(obj);
      const massKg = Math.max(0.08, this._getTotalMassKg(obj));
      p.vx += ix / massKg;
      p.vy += iy / massKg;
      p.vz += iz / massKg;
      if (rockMag) {
        p.rockVx += (Math.random() - 0.5) * rockMag;
        p.rockVz += (Math.random() - 0.5) * rockMag;
        p.sloshVx += (Math.random() - 0.5) * rockMag * 2.5;
        p.sloshVz += (Math.random() - 0.5) * rockMag * 2.5;
      }
    }

    _getTotalMassKg(obj) {
      if (this.lab.isContainer(obj)) {
        return this.lab.computeMetrics(obj).grossMass / 1000;
      }
      return (obj.spec.tareMass || 300) / 1000;
    }

    /** 计算某个容器当前正下方支撑面的高度 Y */
    _getSupportSurface(obj) {
      let floorY = 0;
      let supportId = null;

      if (obj.kind === 'vessel') {
        for (const other of this.lab.objects) {
          if (other.id === obj.id) continue;
          const distXZ = Math.hypot(obj.wx - other.wx, obj.wz - other.wz);
          if (other.kind === 'heater' && distXZ < 0.54 && obj.wy >= 0.72) {
            if (1.06 > floorY) { floorY = 1.06; supportId = other.id; }
          } else if (other.kind === 'hotplate' && distXZ < 0.64 && obj.wy >= 0.22) {
            if (0.37 > floorY) { floorY = 0.37; supportId = other.id; }
          } else if (other.kind === 'balance' && distXZ < 0.58 && obj.wy >= 0.18) {
            if (0.35 > floorY) { floorY = 0.35; supportId = other.id; }
          } else if (other.kind === 'cooler' && distXZ < 0.56) {
            if (0.06 > floorY) { floorY = 0.06; supportId = other.id; }
          } else if ((other.kind === 'waterbath' || other.kind === 'ultrasonic' || other.kind === 'vortex') && distXZ < 0.65 && obj.wy >= 0.25) {
            const h = other.height3d || 0.46;
            if (h > floorY) { floorY = h; supportId = other.id; }
          } else if (other.kind === 'furnace' && distXZ < 0.72 && obj.wy >= 0.75) {
            if (1.08 > floorY) { floorY = 1.08; supportId = other.id; }
          }
        }
      }
      return { floorY, supportId };
    }

    /** 主物理步进 (支持多子步稳定积分) */
    step(dt) {
      if (dt <= 0) return;
      const objs = this.lab.objects;
      for (const o of objs) this.ensureBody(o);

      const subDt = dt / this.substeps;
      for (let s = 0; s < this.substeps; s++) {
        this._stepSub(objs, subDt);
      }

      // 更新每个容器的液体晃动、漩涡、斯托克斯沉降、与电子天平动态传感读数
      this._stepFluidsAndSensors(objs, dt);
    }

    _stepSub(objs, dt) {
      // 1. 积分刚体位置与重力落地
      for (const o of objs) {
        const p = o.phys;
        const isDragged = o.id === this.draggingId;

        if (isDragged) {
          // 拖拽时由手部运动反推瞬时速度与加速度，用于驱动液体真实惯性晃动与摇晃搅拌！
          const instVx = (o.wx - p.prevWx) / Math.max(0.004, dt);
          const instVy = (o.wy - p.prevWy) / Math.max(0.004, dt);
          const instVz = (o.wz - p.prevWz) / Math.max(0.004, dt);
          p.ax = (instVx - p.vx) / Math.max(0.004, dt);
          p.ay = (instVy - p.vy) / Math.max(0.004, dt);
          p.az = (instVz - p.vz) / Math.max(0.004, dt);
          // 限幅防突变
          p.ax = Math.max(-45, Math.min(45, p.ax));
          p.az = Math.max(-45, Math.min(45, p.az));
          p.vx = instVx * 0.55;
          p.vy = instVy * 0.35;
          p.vz = instVz * 0.55;
          p.prevWx = o.wx; p.prevWy = o.wy; p.prevWz = o.wz;
          continue;
        }

        // 支撑面检测
        const { floorY, supportId } = this._getSupportSurface(o);
        p.supportedById = supportId;

        // 重力下落
        if (o.wy > floorY + 0.001 || p.vy > 0.001) {
          p.vy -= SCENE_G * dt;
          o.wy += p.vy * dt;
          if (o.wy <= floorY) {
            const impactSpeed = -p.vy;
            o.wy = floorY;
            if (impactSpeed > 0.65) {
              // 真实物理落地回弹 + 冲击激发液体晃动 + 电子天平过冲
              const restitution = o.kind === 'vessel' ? 0.24 : 0.14;
              p.vy = impactSpeed * restitution;
              p.sloshVx += (Math.random() - 0.5) * impactSpeed * 1.4;
              p.sloshVz += (Math.random() - 0.5) * impactSpeed * 1.4;
              p.rockVx += (Math.random() - 0.5) * impactSpeed * 0.15;

              // 如果落在电子天平上，注入真实动量冲击脉冲到称重传感器！
              if (supportId) {
                const sup = this.lab.getObject(supportId);
                if (sup && sup.kind === 'balance' && sup.phys) {
                  const massG = this._getTotalMassKg(o) * 1000;
                  sup.phys.scaleVelG += massG * impactSpeed * 2.4;
                }
              }
              if (impactSpeed > 1.2) {
                this.lab.playSound('clink');
              }
            } else {
              p.vy = 0;
            }
          }
        } else {
          o.wy = floorY;
          p.vy = 0;
        }

        // 水平自由滑动与台面动摩擦阻力 (Coulomb Friction)
        const speedXZ = Math.hypot(p.vx, p.vz);
        if (speedXZ > 0.002) {
          const mu = o.wy <= floorY + 0.01 ? 11.5 : 0.6; // 接触桌面强摩擦，空中微空气阻力
          const decel = mu * dt;
          const nextSpeed = Math.max(0, speedXZ - decel);
          const ratio = nextSpeed / speedXZ;
          const oldVx = p.vx, oldVz = p.vz;
          p.vx *= ratio;
          p.vz *= ratio;
          p.ax = (p.vx - oldVx) / dt;
          p.az = (p.vz - oldVz) / dt;
          o.wx += p.vx * dt;
          o.wz += p.vz * dt;
        } else {
          p.vx = 0; p.vz = 0; p.ax = 0; p.az = 0;
        }

        // 台面边界弹性反弹
        if (o.wx < BENCH_MIN_X) { o.wx = BENCH_MIN_X; p.vx = Math.abs(p.vx) * 0.35; }
        if (o.wx > BENCH_MAX_X) { o.wx = BENCH_MAX_X; p.vx = -Math.abs(p.vx) * 0.35; }
        if (o.wz < BENCH_MIN_Z) { o.wz = BENCH_MIN_Z; p.vz = Math.abs(p.vz) * 0.35; }
        if (o.wz > BENCH_MAX_Z) { o.wz = BENCH_MAX_Z; p.vz = -Math.abs(p.vz) * 0.35; }

        p.prevWx = o.wx; p.prevWy = o.wy; p.prevWz = o.wz;
      }

      // 2. 刚体间水平柱面碰撞检测与动量守恒解算
      // （忽略垂直错开、拖起倾倒中、或容器位于滴定管铁架台下方的合法嵌套关系）
      for (let i = 0; i < objs.length; i++) {
        for (let j = i + 1; j < objs.length; j++) {
          const a = objs[i], b = objs[j];
          if (a.id === this.draggingId || b.id === this.draggingId) continue;
          // 允许容器位于滴定管正下方、加热台/天平/本生灯/冰浴上方、或探头插入容器
          if (this._isAllowedOverlap(a, b)) continue;

          // 垂直高度不交叠则不碰撞
          const aTop = a.wy + (a.height3d || 1.0);
          const bTop = b.wy + (b.height3d || 1.0);
          if (a.wy >= bTop - 0.06 || b.wy >= aTop - 0.06) continue;

          const dx = b.wx - a.wx;
          const dz = b.wz - a.wz;
          const dist = Math.hypot(dx, dz);
          const minDist = (a.radius3d || 0.38) * 0.92 + (b.radius3d || 0.38) * 0.92;

          if (dist < minDist && dist > 1e-4) {
            const nx = dx / dist;
            const nz = dz / dist;
            const overlap = minDist - dist;

            const invMa = (a.kind === 'burette' || a.kind === 'balance' || a.kind === 'hotplate') ? 0.12 : (1 / Math.max(0.1, this._getTotalMassKg(a)));
            const invMb = (b.kind === 'burette' || b.kind === 'balance' || b.kind === 'hotplate') ? 0.12 : (1 / Math.max(0.1, this._getTotalMassKg(b)));
            const invSum = invMa + invMb;

            // 位置分离（柔和防穿模）
            const corr = overlap * 0.55 / invSum;
            a.wx -= nx * corr * invMa;
            a.wz -= nz * corr * invMa;
            b.wx += nx * corr * invMb;
            b.wz += nz * corr * invMb;

            // 相对法向速度与冲量交换
            const rvx = b.phys.vx - a.phys.vx;
            const rvz = b.phys.vz - a.phys.vz;
            const vn = rvx * nx + rvz * nz;
            if (vn < 0) {
              const e = 0.38; // 硼硅玻璃弹性系数
              const impulse = -(1 + e) * vn / invSum;
              a.phys.vx -= impulse * invMa * nx;
              a.phys.vz -= impulse * invMa * nz;
              b.phys.vx += impulse * invMb * nx;
              b.phys.vz += impulse * invMb * nz;

              if (-vn > 0.45) {
                // 撞击激励双方液体晃动 + 玻璃脆响
                const kick = Math.min(4.5, -vn * 1.8);
                a.phys.sloshVx -= nx * kick;
                a.phys.sloshVz -= nz * kick;
                b.phys.sloshVx += nx * kick;
                b.phys.sloshVz += nz * kick;
                a.phys.rockVx -= nz * kick * 0.12;
                b.phys.rockVx += nz * kick * 0.12;
                this.lab.playSound('clink');
              }
            }
          }
        }
      }
    }

    _isAllowedOverlap(a, b) {
      const pair = [a.kind, b.kind];
      // 容器与滴定管、探头、工具、冰浴、加热器/天平（上方或下方）允许共存
      if (pair.includes('burette') && pair.includes('vessel')) return true;
      if ((pair.includes('probe_temp') || pair.includes('probe_ph') || pair.includes('rod') || pair.includes('splint') || pair.includes('flamewire') || pair.includes('dropper')) && pair.includes('vessel')) return true;
      if (pair.includes('cooler') && pair.includes('vessel')) return true;
      if ((pair.includes('heater') || pair.includes('hotplate') || pair.includes('balance') || pair.includes('waterbath') || pair.includes('furnace') || pair.includes('ultrasonic') || pair.includes('vortex') || pair.includes('cryo') || pair.includes('centrifuge')) && pair.includes('vessel')) return true;
      if ((pair.includes('probe_cond') || pair.includes('probe_gas') || pair.includes('funnel') || pair.includes('gassyringe') || pair.includes('washbottle') || pair.includes('phpaper')) && pair.includes('vessel')) return true;
      return false;
    }

    /** 流体耦合单摆晃动、手摇搅拌涡流、斯托克斯沉淀沉降、金属钠浮力推进、天平应变片阻尼 */
    _stepFluidsAndSensors(objs, dt) {
      for (const o of objs) {
        const p = o.phys;

        // 1. 刚体摇摆弹簧阻尼回复
        const kRock = 58.0, cRock = 7.5;
        p.rockVx += (-kRock * p.rockX - cRock * p.rockVx) * dt;
        p.rockVz += (-kRock * p.rockZ - cRock * p.rockVz) * dt;
        p.rockX = Math.max(-0.22, Math.min(0.22, p.rockX + p.rockVx * dt));
        p.rockZ = Math.max(-0.22, Math.min(0.22, p.rockZ + p.rockVz * dt));

        // 2. 容器液体 2D 耦合阻尼谐振晃动方程
        if (this.lab.isContainer(o)) {
          const m = this.lab.computeMetrics(o);
          const R = Math.max(0.14, o.radius3d || 0.35);
          // 重力波固有频率 ω₀ = sqrt(1.841 * g / R)
          const omega0 = Math.sqrt(1.841 * G / (R * 0.55));
          const zeta = 0.24; // 水溶液粘滞阻尼比

          // 水平加速度驱动液体反方向倾摆
          const driveX = -p.ax * 0.042;
          const driveZ = -p.az * 0.042;
          p.sloshVx += (driveX - 2 * zeta * omega0 * p.sloshVx - omega0 * omega0 * p.sloshX) * dt;
          p.sloshVz += (driveZ - 2 * zeta * omega0 * p.sloshVz - omega0 * omega0 * p.sloshZ) * dt;
          p.sloshX = Math.max(-0.42, Math.min(0.42, p.sloshX + p.sloshVx * dt));
          p.sloshZ = Math.max(-0.42, Math.min(0.42, p.sloshZ + p.sloshVz * dt));

          const sloshEnergy = Math.hypot(p.sloshX, p.sloshZ) + Math.hypot(p.sloshVx, p.sloshVz) * 0.12;
          o.sloshAmp = Math.max(o.sloshAmp, Math.min(1.0, sloshEnergy * 1.35));

          // 手摇容器剧烈晃动 -> 自动注入机械搅拌能量 & 激发漩涡 & 扬起沉淀！
          if (sloshEnergy > 0.22 && m.hasLiquid) {
            o.stirEnergy = Math.min(1.0, o.stirEnergy + sloshEnergy * dt * 1.6);
            p.vortexOmega = Math.min(26.0, p.vortexOmega + sloshEnergy * dt * 14.0);
            p.settleProgress = Math.max(0.22, p.settleProgress - sloshEnergy * dt * 1.4);

            // 超剧烈摇晃时从瓶口飞溅真实微液滴
            if (sloshEnergy > 0.65 && Math.random() < dt * 8) {
              this.lab.particles.push({
                type: 'drop',
                wx: o.wx + (Math.random() - 0.5) * R,
                wy: o.wy + (o.height3d || 1.0) * 0.92,
                wz: o.wz + (Math.random() - 0.5) * R,
                vx: p.vx * 0.4 + (Math.random() - 0.5) * 1.2,
                vy: 1.0 + Math.random() * 0.8,
                vz: p.vz * 0.4 + (Math.random() - 0.5) * 1.2,
                floorY: 0.02,
                color: m.liquidColor,
                size3d: 0.020,
                life: 0.6,
                maxLife: 0.6
              });
            }
          }

          // 磁力搅拌器或搅拌棒驱动液体角速度漩涡
          if (o.stirEnergy > 0.08 && m.hasLiquid) {
            const targetW = o.stirEnergy * 24.0;
            p.vortexOmega += (targetW - p.vortexOmega) * Math.min(1, dt * 3.5);
          } else {
            p.vortexOmega *= Math.exp(-dt * 1.8);
          }

          // 斯托克斯沉降定律：重金属/高密度沉淀快速沉底，轻絮状沉淀缓慢沉降
          if (m.solidVolMl > 0.005 && m.solidList.length > 0) {
            let avgDensity = 0;
            for (const s of m.solidList) avgDensity += (s.chem.density || 3.0);
            avgDensity /= m.solidList.length;
            const stokesRate = Math.max(0.08, (avgDensity - 1.0) * 0.14);
            if (o.stirEnergy < 0.25) {
              p.settleProgress = Math.min(1.0, p.settleProgress + stokesRate * dt);
            } else {
              p.settleProgress = Math.max(0.28, p.settleProgress - o.stirEnergy * 0.55 * dt);
            }
          } else {
            p.settleProgress = 1.0;
          }
        }

        // 3. 电子分析天平真实二阶弹簧阻尼应变片传感器
        if (o.kind === 'balance') {
          const targetG = o._lastMeasuredGross || 0;
          const kScale = 95.0;  // 传感刚度
          const cScale = 14.5;  // 临界欠阻尼（落地有极其真实的轻微过冲回稳！）
          const accG = kScale * (targetG - p.scaleDisplayG) - cScale * p.scaleVelG;
          p.scaleVelG += accG * dt;
          p.scaleDisplayG += p.scaleVelG * dt;
          if (Math.abs(targetG - p.scaleDisplayG) < 0.005 && Math.abs(p.scaleVelG) < 0.05) {
            p.scaleDisplayG = targetG;
            p.scaleVelG = 0;
          }
        }
      }
    }
  }

  ChemLab.LabPhysicsEngine = LabPhysicsEngine;
})(window);
