/**
 * ChemBench · 实验台 2D 物理渲染器
 * 精密硼硅玻璃轮廓、液面弯月面与晃动、沉淀沉降层、刻度线、本生灯火焰、电子天平 LCD 等
 */
(function (global) {
  'use strict';

  const ChemLab = (global.ChemLab = global.ChemLab || {});

  class LabRenderer {
    constructor(canvas, engine) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.engine = engine;
      this.dpr = window.devicePixelRatio || 1;
      this.width = 800;
      this.height = 600;
      this.hoverId = null;
      this.dragTargetId = null; // 拖拽倾倒/交互时的目标高亮容器
      this.dragId = null;
      this.resize();
    }

    resize() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      this.width = Math.max(300, rect.width);
      this.height = Math.max(260, rect.height);
      this.dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    /** 命中检测（按绘制逆序，最上层优先） */
    hitTest(x, y, excludeId) {
      for (let i = this.engine.objects.length - 1; i >= 0; i--) {
        const o = this.engine.objects[i];
        if (o.id === excludeId) continue;
        const pad = 8;
        if (
          x >= o.x - o.w * 0.5 - pad &&
          x <= o.x + o.w * 0.5 + pad &&
          y >= o.y - o.h * 0.5 - pad &&
          y <= o.y + o.h * 0.5 + pad
        ) {
          return o;
        }
      }
      return null;
    }

    /** 每帧渲染 */
    render(nowSec) {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.width, this.height);

      // 绘制实验台耐蚀台面地平线与阴影带
      this._drawBenchSurface(ctx);

      // 分层排序：底座设备（天平/加热台/冰浴/本生灯）先画，容器其次，工具探头在最上层
      const layerOrder = (o) => {
        if (o.kind === 'balance' || o.kind === 'hotplate' || o.kind === 'cooler' || o.kind === 'heater') return 1;
        if (o.kind === 'vessel' || o.kind === 'burette') return 2;
        return 3;
      };
      const sorted = [...this.engine.objects].sort((a, b) => layerOrder(a) - layerOrder(b));

      // 倾倒连接液流
      this._drawPourAnims(ctx);

      for (const obj of sorted) {
        this._drawObject(ctx, obj, nowSec);
      }

      // 全局粒子（气泡、烟雾、火花、液滴、粉末）
      this._drawParticles(ctx);

      // 正在拖拽容器靠近另一容器时的倾倒引导线
      if (this.dragId && this.dragTargetId) {
        const src = this.engine.getObject(this.dragId);
        const dst = this.engine.getObject(this.dragTargetId);
        if (src && dst) {
          this._drawInteractionHint(ctx, src, dst);
        }
      }
    }

    _drawBenchSurface(ctx) {
      const benchY = this.height - 96;
      // 台面顶部边缘高光
      ctx.fillStyle = '#1b2026';
      ctx.fillRect(0, benchY, this.width, this.height - benchY);
      ctx.strokeStyle = '#38414d';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, benchY + 0.5);
      ctx.lineTo(this.width, benchY + 0.5);
      ctx.stroke();

      // 台面前缘立体厚度条
      ctx.fillStyle = '#14181d';
      ctx.fillRect(0, this.height - 14, this.width, 14);
      ctx.strokeStyle = '#2d343e';
      ctx.beginPath();
      ctx.moveTo(0, this.height - 14.5);
      ctx.lineTo(this.width, this.height - 14.5);
      ctx.stroke();
    }

    _drawObject(ctx, obj, nowSec) {
      ctx.save();
      ctx.translate(obj.x, obj.y);

      const isSelected = obj.id === this.engine.selectedId;
      const isHover = obj.id === this.hoverId;
      const isTarget = obj.id === this.dragTargetId;

      // 底部接触阴影
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, obj.h * 0.5 + 3, obj.w * 0.44, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // 倾倒旋转角
      if (obj.tiltAngle) {
        ctx.rotate(obj.tiltAngle);
      }

      // 选中或目标高亮框（精密仪器虚线/细实线，无霓虹光晕）
      if (isTarget) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(-obj.w * 0.5 - 7, -obj.h * 0.5 - 7, obj.w + 14, obj.h + 14);
        ctx.setLineDash([]);
      } else if (isSelected) {
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = 1.25;
        ctx.strokeRect(-obj.w * 0.5 - 6, -obj.h * 0.5 - 6, obj.w + 12, obj.h + 12);
      } else if (isHover) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-obj.w * 0.5 - 5, -obj.h * 0.5 - 5, obj.w + 10, obj.h + 10);
      }

      // 按器材形态绘制
      switch (obj.spec.shape) {
        case 'beaker':
        case 'erlenmeyer':
        case 'testtube':
        case 'roundflask':
        case 'cylinder':
        case 'dish':
          this._drawGlassVessel(ctx, obj, nowSec);
          break;
        case 'burette':
          this._drawBurette(ctx, obj, nowSec);
          break;
        case 'dropper':
          this._drawDropper(ctx, obj);
          break;
        case 'burner':
          this._drawBurner(ctx, obj, nowSec);
          break;
        case 'hotplate':
          this._drawHotplate(ctx, obj, nowSec);
          break;
        case 'icebath':
          this._drawIceBath(ctx, obj);
          break;
        case 'balance':
          this._drawBalance(ctx, obj);
          break;
        case 'thermometer':
          this._drawThermometer(ctx, obj);
          break;
        case 'phmeter':
          this._drawPHMeter(ctx, obj);
          break;
        case 'rod':
          this._drawGlassRod(ctx, obj);
          break;
        case 'splint':
          this._drawSplint(ctx, obj, nowSec);
          break;
        case 'flamewire':
          this._drawFlameWire(ctx, obj);
          break;
      }

      ctx.restore();

      // 容器下方标签与实时小读数条
      this._drawObjectCaption(ctx, obj);
    }

    /** 构建各类玻璃容器内壁剪切路径 */
    _buildVesselPath(ctx, shape, w, h) {
      const hw = w * 0.5;
      const hh = h * 0.5;
      ctx.beginPath();
      if (shape === 'beaker') {
        ctx.moveTo(-hw + 3, -hh + 6);
        ctx.lineTo(-hw + 5, hh - 8);
        ctx.quadraticCurveTo(-hw + 5, hh, -hw + 14, hh);
        ctx.lineTo(hw - 14, hh);
        ctx.quadraticCurveTo(hw - 5, hh, hw - 5, hh - 8);
        ctx.lineTo(hw - 3, -hh + 6);
        ctx.closePath();
      } else if (shape === 'erlenmeyer') {
        const neckW = w * 0.19;
        ctx.moveTo(-neckW, -hh + 6);
        ctx.lineTo(-neckW, -hh + h * 0.28);
        ctx.lineTo(-hw + 4, hh - 10);
        ctx.quadraticCurveTo(-hw + 2, hh, -hw + 14, hh);
        ctx.lineTo(hw - 14, hh);
        ctx.quadraticCurveTo(hw - 2, hh, hw - 4, hh - 10);
        ctx.lineTo(neckW, -hh + h * 0.28);
        ctx.lineTo(neckW, -hh + 6);
        ctx.closePath();
      } else if (shape === 'testtube') {
        const r = hw - 3;
        ctx.moveTo(-r, -hh + 6);
        ctx.lineTo(-r, hh - r);
        ctx.arc(0, hh - r, r, Math.PI, 0, true);
        ctx.lineTo(r, -hh + 6);
        ctx.closePath();
      } else if (shape === 'roundflask') {
        const neckW = w * 0.16;
        const bulbR = hw - 4;
        const cy = hh - bulbR;
        const neckJoinY = cy - Math.sqrt(Math.max(10, bulbR * bulbR - neckW * neckW));
        ctx.moveTo(-neckW, -hh + 6);
        ctx.lineTo(-neckW, neckJoinY);
        const startAng = Math.atan2(neckJoinY - cy, -neckW);
        const endAng = Math.atan2(neckJoinY - cy, neckW);
        ctx.arc(0, cy, bulbR, startAng, endAng, true);
        ctx.lineTo(neckW, -hh + 6);
        ctx.closePath();
      } else if (shape === 'cylinder') {
        const cw = hw - 9;
        ctx.moveTo(-cw, -hh + 6);
        ctx.lineTo(-cw, hh - 6);
        ctx.lineTo(cw, hh - 6);
        ctx.lineTo(cw, -hh + 6);
        ctx.closePath();
      } else if (shape === 'dish') {
        ctx.moveTo(-hw + 4, -hh + 6);
        ctx.quadraticCurveTo(-hw + 10, hh, 0, hh);
        ctx.quadraticCurveTo(hw - 10, hh, hw - 4, -hh + 6);
        ctx.closePath();
      }
    }

    /** 绘制标准玻璃容器 + 液体 + 沉淀 + 刻度 + 反光 */
    _drawGlassVessel(ctx, obj, nowSec) {
      const { w, h, spec } = obj;
      const hw = w * 0.5;
      const hh = h * 0.5;
      const m = this.engine.computeMetrics(obj);
      const fillFrac = Math.min(0.92, m.volumeMl / Math.max(1, spec.capacity));

      // 1. 玻璃微透明底色
      ctx.save();
      this._buildVesselPath(ctx, spec.shape, w, h);
      ctx.fillStyle = spec.shape === 'dish' ? 'rgba(226, 232, 240, 0.22)' : 'rgba(215, 232, 245, 0.08)';
      ctx.fill();
      ctx.clip();

      // 2. 内部液体填充
      const usableH = h - 14;
      const liquidHeight = usableH * fillFrac;
      const surfaceY = hh - liquidHeight;

      if (m.hasLiquid && m.liquidVolMl > 0.05) {
        const c = m.liquidColor;
        const amp = 1.6 + obj.sloshAmp * 5.2;
        const phase = obj.sloshPhase;

        ctx.fillStyle = `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${c[3]})`;
        ctx.beginPath();
        ctx.moveTo(-hw - 4, hh + 4);
        ctx.lineTo(-hw - 4, surfaceY);
        const steps = 16;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const px = -hw - 4 + t * (w + 8);
          const wave = Math.sin(t * Math.PI * 2 + phase) * amp * Math.sin(t * Math.PI);
          ctx.lineTo(px, surfaceY + wave);
        }
        ctx.lineTo(hw + 4, hh + 4);
        ctx.closePath();
        ctx.fill();

        // 液面弯月面高光线
        ctx.strokeStyle = `rgba(${Math.min(255, c[0] + 65)}, ${Math.min(255, c[1] + 65)}, ${Math.min(255, c[2] + 65)}, ${Math.min(0.9, c[3] + 0.3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-hw, surfaceY);
        ctx.quadraticCurveTo(0, surfaceY + 3.2, hw, surfaceY);
        ctx.stroke();

        // 若正在搅拌，画出底部旋转磁力搅拌子/漩涡纹
        if (obj.stirEnergy > 0.15) {
          const barW = Math.max(4, Math.abs(Math.cos(nowSec * 16)) * 16);
          ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
          ctx.fillRect(-barW * 0.5, hh - 7, barW, 4);
        }
      }

      // 3. 固态颗粒 / 沉淀沉降层
      if (m.solidVolMl > 0.01 && m.solidColor) {
        const sc = m.solidColor;
        const sedH = Math.min(usableH * 0.48, Math.max(7, (m.solidVolMl / Math.max(1, spec.capacity)) * usableH * 2.6 + 6));
        ctx.fillStyle = `rgb(${sc[0]}, ${sc[1]}, ${sc[2]})`;
        ctx.beginPath();
        ctx.moveTo(-hw, hh + 2);
        ctx.lineTo(-hw, hh - sedH * 0.65);
        ctx.quadraticCurveTo(-hw * 0.35, hh - sedH * 1.15, 0, hh - sedH);
        ctx.quadraticCurveTo(hw * 0.35, hh - sedH * 0.85, hw, hh - sedH * 0.65);
        ctx.lineTo(hw, hh + 2);
        ctx.closePath();
        ctx.fill();

        // 颗粒细节斑点
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        for (let i = 0; i < 12; i++) {
          const sx = ((i * 37) % 100 / 100 - 0.5) * (w * 0.68);
          const sy = hh - 3 - ((i * 19) % 100 / 100) * (sedH * 0.7);
          ctx.fillRect(sx, sy, 2, 2);
        }
      }

      // 剧烈反应金属钠/钾浮于液面燃烧火焰
      if (obj.activeFlameColor && obj.activeFlameTimer > 0) {
        const fy = m.hasLiquid ? surfaceY : hh - 8;
        ctx.fillStyle = obj.activeFlameColor;
        ctx.beginPath();
        ctx.ellipse(Math.sin(nowSec * 22) * 8, fy - 5, 7, 10 + Math.sin(nowSec * 30) * 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. 玻璃左侧竖直高光带
      ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
      ctx.fillRect(-hw + 8, -hh + 10, 5, h - 22);
      ctx.restore();

      // 5. 玻璃外壁描边
      this._buildVesselPath(ctx, spec.shape, w, h);
      ctx.strokeStyle = spec.shape === 'dish' ? '#cbd5e1' : 'rgba(218, 232, 245, 0.78)';
      ctx.lineWidth = spec.shape === 'dish' ? 2.2 : 1.7;
      ctx.stroke();

      // 瓶口翻边唇缘
      ctx.strokeStyle = 'rgba(235, 244, 252, 0.9)';
      ctx.lineWidth = 2;
      if (spec.shape === 'beaker') {
        ctx.beginPath();
        ctx.moveTo(-hw - 2, -hh + 6);
        ctx.lineTo(hw + 1, -hh + 6);
        ctx.stroke();
      } else if (spec.shape === 'erlenmeyer' || spec.shape === 'roundflask') {
        const nw = spec.shape === 'erlenmeyer' ? w * 0.21 : w * 0.18;
        ctx.beginPath();
        ctx.moveTo(-nw - 3, -hh + 6);
        ctx.lineTo(nw + 3, -hh + 6);
        ctx.stroke();
      } else if (spec.shape === 'cylinder') {
        // 量筒底座
        ctx.fillStyle = 'rgba(200, 218, 234, 0.55)';
        ctx.fillRect(-hw + 1, hh - 6, w - 2, 6);
      }

      // 6. 精确容量刻度线
      if (spec.shape === 'beaker' || spec.shape === 'cylinder' || spec.shape === 'erlenmeyer') {
        ctx.strokeStyle = 'rgba(226, 236, 248, 0.45)';
        ctx.fillStyle = 'rgba(226, 236, 248, 0.58)';
        ctx.font = '9px Consolas, monospace';
        ctx.textAlign = 'right';
        ctx.lineWidth = 1;
        const marks = spec.shape === 'cylinder' ? 5 : 4;
        for (let i = 1; i <= marks; i++) {
          const frac = i / (marks + 0.5);
          const my = hh - 6 - frac * (h - 24);
          const xRight = spec.shape === 'cylinder' ? hw - 11 : hw - 10;
          ctx.beginPath();
          ctx.moveTo(xRight - (i % 2 === 0 ? 11 : 7), my);
          ctx.lineTo(xRight, my);
          ctx.stroke();
          if (i % 2 === 0 && spec.shape !== 'erlenmeyer') {
            const val = Math.round((spec.capacity * i) / (marks + 0.5));
            ctx.fillText(String(val), xRight - 13, my + 3);
          }
        }
      }

      // 7. 温度偏高时底部微弱红热提示
      if (obj.temp > 75) {
        const heatAlpha = Math.min(0.45, (obj.temp - 75) / 280);
        ctx.strokeStyle = `rgba(249, 115, 22, ${heatAlpha})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-hw * 0.55, hh + 1);
        ctx.lineTo(hw * 0.55, hh + 1);
        ctx.stroke();
      }
    }

    /** 绘制 50 mL 酸碱滴定管 */
    _drawBurette(ctx, obj) {
      const { w, h, spec } = obj;
      const hh = h * 0.5;
      const tw = 9;
      const m = this.engine.computeMetrics(obj);
      const fillFrac = Math.min(0.95, m.volumeMl / spec.capacity);

      // 管身玻璃
      ctx.fillStyle = 'rgba(215, 232, 245, 0.1)';
      ctx.fillRect(-tw, -hh + 6, tw * 2, h - 38);

      // 管内滴定液
      if (fillFrac > 0.01) {
        const liqH = (h - 42) * fillFrac;
        const c = m.liquidColor;
        ctx.fillStyle = `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.max(0.42, c[3])})`;
        ctx.fillRect(-tw + 1.5, hh - 33 - liqH, tw * 2 - 3, liqH);
      }

      // 玻璃管轮廓与尖嘴
      ctx.strokeStyle = 'rgba(220, 235, 248, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-tw - 2, -hh + 6);
      ctx.lineTo(tw + 2, -hh + 6);
      ctx.moveTo(-tw, -hh + 6);
      ctx.lineTo(-tw, hh - 32);
      ctx.lineTo(-2.5, hh - 18);
      ctx.lineTo(-1.5, hh);
      ctx.lineTo(1.5, hh);
      ctx.lineTo(2.5, hh - 18);
      ctx.lineTo(tw, hh - 32);
      ctx.lineTo(tw, -hh + 6);
      ctx.stroke();

      // 精细滴定刻度 (0 - 50 mL)
      ctx.strokeStyle = 'rgba(226, 238, 248, 0.55)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 10; i++) {
        const ty = -hh + 14 + (i / 10) * (h - 54);
        ctx.beginPath();
        ctx.moveTo(tw - (i % 2 === 0 ? 7 : 4), ty);
        ctx.lineTo(tw, ty);
        ctx.stroke();
      }

      // 旋塞阀门
      ctx.fillStyle = obj.valveOpen ? '#22c55e' : '#94a3b8';
      ctx.fillRect(-14, hh - 26, 28, 6);
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(0, hh - 23, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    /** 绘制胶头滴管 */
    _drawDropper(ctx, obj) {
      const hh = obj.h * 0.5;
      const m = this.engine.computeMetrics(obj);
      const hasLiq = m.volumeMl > 0.1;

      // 橡胶乳头
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.roundRect(-8, -hh + 2, 16, 28, 7);
      ctx.fill();
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(-10, -hh + 26, 20, 5);

      // 吸液腔
      if (hasLiq) {
        const c = m.liquidColor;
        ctx.fillStyle = `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.max(0.55, c[3])})`;
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.lineTo(4, 0);
        ctx.lineTo(1.5, hh - 2);
        ctx.lineTo(-1.5, hh - 2);
        ctx.closePath();
        ctx.fill();
      }

      // 玻璃细管
      ctx.strokeStyle = 'rgba(224, 236, 248, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-5, -hh + 31);
      ctx.lineTo(-5, hh - 24);
      ctx.lineTo(-1.6, hh);
      ctx.lineTo(1.6, hh);
      ctx.lineTo(5, hh - 24);
      ctx.lineTo(5, -hh + 31);
      ctx.stroke();
    }

    /** 绘制本生灯与火焰（支持焰色反应变色） */
    _drawBurner(ctx, obj, nowSec) {
      const hh = obj.h * 0.5;
      // 金属底座
      ctx.fillStyle = '#525b68';
      ctx.beginPath();
      ctx.moveTo(-34, hh);
      ctx.lineTo(-22, hh - 14);
      ctx.lineTo(22, hh - 14);
      ctx.lineTo(34, hh);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#7c8798';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // 进气管
      ctx.fillStyle = '#64748b';
      ctx.fillRect(8, hh - 22, 26, 6);

      // 竖直灯管
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-7, -14, 14, hh - 2);
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(-7, -14, 14, hh - 2);

      // 风门调节环
      ctx.fillStyle = '#334155';
      ctx.fillRect(-9, hh - 28, 18, 8);

      // 火焰渲染
      if (obj.powerOn) {
        const flicker = Math.sin(nowSec * 28) * 2.5 + Math.cos(nowSec * 19) * 1.5;
        const fh = 24 + obj.heatLevel * 32 + flicker;
        const fw = 9 + obj.heatLevel * 6;
        const customCol = obj.activeFlameTimer > 0 && obj.activeFlameColor;

        // 外焰
        ctx.save();
        ctx.fillStyle = customCol ? obj.activeFlameColor : 'rgba(59, 130, 246, 0.72)';
        ctx.beginPath();
        ctx.moveTo(-fw * 0.75, -14);
        ctx.quadraticCurveTo(-fw, -14 - fh * 0.45, 0, -14 - fh);
        ctx.quadraticCurveTo(fw, -14 - fh * 0.45, fw * 0.75, -14);
        ctx.closePath();
        ctx.fill();

        // 内焰芯
        ctx.fillStyle = customCol ? 'rgba(255, 255, 255, 0.82)' : 'rgba(186, 230, 253, 0.92)';
        ctx.beginPath();
        ctx.moveTo(-fw * 0.38, -14);
        ctx.quadraticCurveTo(-fw * 0.45, -14 - fh * 0.3, 0, -14 - fh * 0.56);
        ctx.quadraticCurveTo(fw * 0.45, -14 - fh * 0.3, fw * 0.38, -14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    /** 绘制磁力搅拌加热台 */
    _drawHotplate(ctx, obj) {
      const hw = obj.w * 0.5;
      const hh = obj.h * 0.5;
      // 顶部陶瓷加热面板
      ctx.fillStyle = obj.powerOn ? '#9a3412' : '#cbd5e1';
      ctx.fillRect(-hw + 10, -hh, obj.w - 20, 8);
      if (obj.powerOn) {
        ctx.fillStyle = `rgba(249, 115, 22, ${0.35 + obj.heatLevel * 0.5})`;
        ctx.fillRect(-hw + 12, -hh + 1, obj.w - 24, 6);
      }

      // 机身外壳
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-hw, -hh + 8, obj.w, obj.h - 8, 4);
      ctx.fill();
      ctx.stroke();

      // 前面板控制区
      ctx.fillStyle = '#334155';
      ctx.fillRect(-hw + 8, -hh + 15, obj.w - 16, obj.h - 22);

      // 指示灯
      ctx.fillStyle = obj.powerOn ? '#ef4444' : '#64748b';
      ctx.beginPath();
      ctx.arc(-hw + 22, 4, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = obj.stirOn ? '#22c55e' : '#64748b';
      ctx.beginPath();
      ctx.arc(hw - 22, 4, 4, 0, Math.PI * 2);
      ctx.fill();

      // 面板文字
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '10px Consolas, monospace';
      ctx.textAlign = 'center';
      const tStr = obj.powerOn ? `${Math.round(60 + obj.heatLevel * 290)}°C` : 'OFF';
      ctx.fillText(tStr, 0, 7);
    }

    /** 绘制冰水浴槽 */
    _drawIceBath(ctx, obj) {
      const hw = obj.w * 0.5;
      const hh = obj.h * 0.5;
      // 冰水填充
      ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
      ctx.fillRect(-hw + 4, -hh + 8, obj.w - 8, obj.h - 12);

      // 漂浮冰块
      ctx.fillStyle = 'rgba(240, 249, 255, 0.85)';
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
      ctx.lineWidth = 1;
      const cubes = [[-40, -10, 18, 12], [-12, -13, 20, 13], [18, -9, 17, 12], [-26, 4, 16, 11], [6, 3, 18, 11]];
      for (const [cx, cy, cw, ch] of cubes) {
        ctx.fillRect(cx, cy, cw, ch);
        ctx.strokeRect(cx, cy, cw, ch);
      }

      // 槽体不锈钢壁
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(-hw + 2, -hh + 2, obj.w - 4, obj.h - 4);
    }

    /** 绘制电子分析天平并实时称量放置在托盘上的容器 */
    _drawBalance(ctx, obj) {
      const hw = obj.w * 0.5;
      const hh = obj.h * 0.5;

      // 计算放置在托盘上的总质量
      let measuredG = 0;
      for (const c of this.engine.objects) {
        if (c.id === obj.id || !this.engine.isContainer(c)) continue;
        const dx = Math.abs(c.x - obj.x);
        const dy = (obj.y - hh) - (c.y + c.h * 0.5);
        if (dx < 58 && dy > -26 && dy < 32) {
          measuredG += this.engine.computeMetrics(c).grossMass;
        }
      }
      const displayVal = measuredG - obj.tareOffset;
      obj._lastMeasuredGross = measuredG;

      // 不锈钢称盘
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-hw + 12, -hh, obj.w - 24, 6);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(-10, -hh + 6, 20, 6);

      // 机身
      ctx.fillStyle = '#f1f5f9';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-hw, -hh + 12, obj.w, obj.h - 12, 4);
      ctx.fill();
      ctx.stroke();

      // LCD 数码管显示屏
      ctx.fillStyle = '#14261c';
      ctx.fillRect(-hw + 14, -hh + 19, obj.w - 28, 24);
      ctx.strokeStyle = '#334155';
      ctx.strokeRect(-hw + 14, -hh + 19, obj.w - 28, 24);

      ctx.fillStyle = '#4ade80';
      ctx.font = 'bold 13px Consolas, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${displayVal.toFixed(2)} g`, hw - 20, -hh + 36);
    }

    /** 查找探头插入的容器 */
    _findProbeTarget(probe) {
      for (const c of this.engine.objects) {
        if (c.id === probe.id || !this.engine.isContainer(c)) continue;
        const dx = Math.abs(c.x - probe.x);
        const dy = Math.abs(c.y - (probe.y + 12));
        if (dx < c.w * 0.55 && dy < c.h * 0.72) return c;
      }
      return null;
    }

    /** 绘制数字温度计 */
    _drawThermometer(ctx, obj) {
      const hh = obj.h * 0.5;
      const target = this._findProbeTarget(obj);
      const tVal = target ? target.temp : 25.0;

      // 玻璃细杆
      ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
      ctx.fillRect(-3.5, -hh + 24, 7, obj.h - 34);
      // 红色液柱
      const frac = Math.max(0.05, Math.min(1, (tVal + 10) / 160));
      const colH = (obj.h - 46) * frac;
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-1.5, hh - 10 - colH, 3, colH);
      ctx.beginPath();
      ctx.arc(0, hh - 7, 6, 0, Math.PI * 2);
      ctx.fill();

      // 顶部数字表头
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-26, -hh, 52, 22);
      ctx.strokeRect(-26, -hh, 52, 22);

      ctx.fillStyle = '#fb923c';
      ctx.font = 'bold 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${tVal.toFixed(1)}°C`, 0, -hh + 15);
    }

    /** 绘制 pH 计探头 */
    _drawPHMeter(ctx, obj) {
      const hh = obj.h * 0.5;
      const target = this._findProbeTarget(obj);
      const phVal = target ? this.engine.computeMetrics(target).ph : null;

      // 电极杆
      ctx.fillStyle = '#334155';
      ctx.fillRect(-3, -hh + 26, 6, obj.h - 34);
      ctx.fillStyle = '#60a5fa';
      ctx.beginPath();
      ctx.arc(0, hh - 5, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // 读数表头
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-28, -hh, 56, 24);
      ctx.strokeRect(-28, -hh, 56, 24);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(phVal !== null ? `pH ${phVal.toFixed(2)}` : 'pH --', 0, -hh + 16);
    }

    /** 绘制玻璃搅拌棒 */
    _drawGlassRod(ctx, obj) {
      const hh = obj.h * 0.5;
      ctx.strokeStyle = 'rgba(226, 240, 252, 0.85)';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(6, -hh + 6);
      ctx.lineTo(-6, hh - 6);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(5, -hh + 8);
      ctx.lineTo(-5, hh - 8);
      ctx.stroke();
    }

    /** 绘制带火星 / 燃着木条 */
    _drawSplint(ctx, obj, nowSec) {
      const hh = obj.h * 0.5;
      ctx.strokeStyle = '#c89b6e';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(8, -hh + 8);
      ctx.lineTo(-6, hh - 10);
      ctx.stroke();

      // 碳化头
      ctx.fillStyle = '#27272a';
      ctx.beginPath();
      ctx.arc(-6, hh - 9, 3.5, 0, Math.PI * 2);
      ctx.fill();

      if (obj.splintState === 'glow') {
        const pulse = 0.65 + 0.35 * Math.sin(nowSec * 8);
        ctx.fillStyle = `rgba(249, 115, 22, ${pulse})`;
        ctx.beginPath();
        ctx.arc(-6, hh - 9, 4.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (obj.splintState === 'flame') {
        const f = Math.sin(nowSec * 24) * 2;
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(-11, hh - 9);
        ctx.quadraticCurveTo(-6, hh - 26 - f, -1, hh - 9);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(-9, hh - 9);
        ctx.quadraticCurveTo(-6, hh - 19 - f * 0.5, -3, hh - 9);
        ctx.fill();
      }
    }

    /** 绘制焰色反应铂丝棒 */
    _drawFlameWire(ctx, obj) {
      const hh = obj.h * 0.5;
      // 玻璃手柄
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -hh + 4);
      ctx.lineTo(0, 10);
      ctx.stroke();
      // 细铂丝与小环
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.lineTo(0, hh - 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, hh - 7, 4.5, 0, Math.PI * 2);
      ctx.stroke();

      if (obj.dippedChem) {
        const c = ChemLab.CHEMICALS[obj.dippedChem];
        ctx.fillStyle = (c && c.flameColor) ? c.flameColor[0] : '#e2e8f0';
        ctx.beginPath();
        ctx.arc(0, hh - 7, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    /** 绘制容器底部简明标签与核心读数（滴定管标签绘制在管顶，避免遮挡下方锥形瓶） */
    _drawObjectCaption(ctx, obj) {
      const isBurette = obj.kind === 'burette';
      const yBase = isBurette ? (obj.y - obj.h * 0.5 - 20) : (obj.y + obj.h * 0.5 + 15);
      ctx.font = '11px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = obj.id === this.engine.selectedId ? '#93c5fd' : '#cbd5e1';
      ctx.fillText(obj.label, obj.x, yBase);

      if (this.engine.isContainer(obj)) {
        const m = this.engine.computeMetrics(obj);
        if (m.volumeMl > 0.05) {
          ctx.font = '10px Consolas, monospace';
          ctx.fillStyle = '#94a3b8';
          const info = `${m.volumeMl.toFixed(0)}mL · ${obj.temp.toFixed(1)}°C · pH ${m.ph.toFixed(1)}`;
          ctx.fillText(info, obj.x, isBurette ? (yBase + 12) : (yBase + 12));
        }
      }
    }

    /** 绘制倾倒液流曲线 */
    _drawPourAnims(ctx) {
      for (const a of this.engine.pourAnims) {
        const alpha = Math.max(0, 1 - a.time / a.duration);
        const c = a.color;
        ctx.save();
        ctx.strokeStyle = `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.max(0.55, c[3]) * alpha})`;
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.fromX, a.fromY);
        const midX = (a.fromX + a.toX) * 0.5;
        const midY = Math.min(a.fromY, a.toY) - 18;
        ctx.quadraticCurveTo(midX, midY, a.toX, a.toY);
        ctx.stroke();
        ctx.restore();
      }
    }

    /** 绘制拖拽松开后的动作提示虚线 */
    _drawInteractionHint(ctx, src, dst) {
      let label = '';
      if (this.engine.isContainer(src) && this.engine.isContainer(dst)) {
        label = `松开倾倒 ${Math.round(this.engine.pourFraction * 100)}%`;
      } else if (src.kind === 'rod') {
        label = '松开搅拌';
      } else if (src.kind === 'splint') {
        label = '松开检验气体';
      } else if (src.kind === 'flamewire') {
        label = dst.kind === 'heater' ? '松开进行焰色反应' : '松开蘸取金属离子';
      } else if (src.kind === 'dropper') {
        label = this.engine.computeMetrics(src).volumeMl < 0.2 ? '松开吸取溶液' : '松开滴加试剂';
      }
      if (!label) return;

      ctx.save();
      ctx.font = '11px "Segoe UI", "Microsoft YaHei", sans-serif';
      const tw = ctx.measureText(label).width + 14;
      const bx = dst.x - tw * 0.5;
      const by = dst.y - dst.h * 0.5 - 28;
      ctx.fillStyle = '#111827';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1;
      ctx.fillRect(bx, by, tw, 20);
      ctx.strokeRect(bx, by, tw, 20);
      ctx.fillStyle = '#fef08a';
      ctx.textAlign = 'center';
      ctx.fillText(label, dst.x, by + 14);
      ctx.restore();
    }

    /** 绘制粒子 */
    _drawParticles(ctx) {
      for (const p of this.engine.particles) {
        const ratio = Math.max(0, p.life / p.maxLife);
        if (p.type === 'bubble') {
          ctx.strokeStyle = `rgba(${p.color[0]}, ${p.color[1]}, ${p.color[2]}, ${0.8 * ratio})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.type === 'smoke') {
          ctx.fillStyle = `rgba(${p.color[0]}, ${p.color[1]}, ${p.color[2]}, ${0.42 * ratio})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.type === 'spark') {
          ctx.fillStyle = p.hex || '#fbbf24';
          ctx.globalAlpha = ratio;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        } else if (p.type === 'drop' || p.type === 'powder') {
          ctx.fillStyle = `rgba(${p.color[0]}, ${p.color[1]}, ${p.color[2]}, ${0.9 * ratio})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  ChemLab.LabRenderer = LabRenderer;
})(window);
