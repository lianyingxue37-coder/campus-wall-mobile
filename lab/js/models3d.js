/**
 * ChemBench 3D · 全器材高精写实 CAD/PBR 建模与程序化物理贴图库
 * 全部 18 种可操作实验器材均采用多部件机械结构建模 + 法线/粗糙度/滚花/织网/木纹/软木/仪表盘贴图
 */
(function (global) {
  'use strict';

  const ChemLab = (global.ChemLab = global.ChemLab || {});
  const texCache = {};

  // ==================== 程序化 PBR 物理贴图库 ====================

  /** 1. 耐蚀黑色环氧树脂台面贴图（支持配合下方实时 Reflector 镜面反射） */
  function createBenchTextures() {
    if (texCache.bench) return texCache.bench;
    const size = 512;
    const cDiff = document.createElement('canvas');
    cDiff.width = size; cDiff.height = size;
    const ctx = cDiff.getContext('2d');
    ctx.fillStyle = '#15191f';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 14000; i++) {
      const v = 16 + Math.floor(Math.random() * 26);
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.38)`;
      ctx.fillRect(Math.random() * size, Math.random() * size, 1.4, 1.4);
    }
    ctx.strokeStyle = 'rgba(5,7,10,0.72)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, size, size);

    const map = new THREE.CanvasTexture(cDiff);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(4, 2.5);
    map.anisotropy = 8;
    map.encoding = THREE.sRGBEncoding;

    const cRough = document.createElement('canvas');
    cRough.width = 256; cRough.height = 256;
    const rctx = cRough.getContext('2d');
    rctx.fillStyle = '#5a5a5a';
    rctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 180; i++) {
      const gx = Math.random() * 256, gy = Math.random() * 256, gr = 10 + Math.random() * 34;
      const g = rctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
      const val = 58 + Math.floor(Math.random() * 72);
      g.addColorStop(0, `rgba(${val},${val},${val},0.32)`);
      g.addColorStop(1, 'rgba(90,90,90,0)');
      rctx.fillStyle = g;
      rctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }
    for (let i = 0; i < 5000; i++) {
      const v = 70 + Math.floor(Math.random() * 75);
      rctx.fillStyle = `rgb(${v},${v},${v})`;
      rctx.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
    }
    const roughMap = new THREE.CanvasTexture(cRough);
    roughMap.wrapS = roughMap.wrapT = THREE.RepeatWrapping;
    roughMap.repeat.set(4, 2.5);
    roughMap.anisotropy = 8;

    texCache.bench = { map, roughMap, bumpMap: roughMap };
    return texCache.bench;
  }

  /** 2. 深石板灰实验室釉面瓷砖墙 + 勾缝凹凸贴图 */
  function createLabTileTextures() {
    if (texCache.tile) return texCache.tile;
    const w = 512, h = 512;
    const cDiff = document.createElement('canvas');
    cDiff.width = w; cDiff.height = h;
    const ctx = cDiff.getContext('2d');
    const cBump = document.createElement('canvas');
    cBump.width = w; cBump.height = h;
    const bctx = cBump.getContext('2d');

    ctx.fillStyle = '#20262f';
    ctx.fillRect(0, 0, w, h);
    bctx.fillStyle = '#141414';
    bctx.fillRect(0, 0, w, h);

    const rows = 8, cols = 4, tw = w / cols, th = h / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (tw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * tw + offset, y = r * th;
        const shade = 58 + Math.floor((Math.sin(r * 17 + c * 9) * 0.5 + 0.5) * 14);
        ctx.fillStyle = `rgb(${shade},${shade + 5},${shade + 11})`;
        ctx.fillRect(x + 3, y + 3, tw - 6, th - 6);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(x + 3, y + 3, tw - 6, 3);
        bctx.fillStyle = '#e8e8e8';
        bctx.fillRect(x + 3, y + 3, tw - 6, th - 6);
      }
    }
    const map = new THREE.CanvasTexture(cDiff);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(4.5, 2.2);
    map.anisotropy = 8;
    map.encoding = THREE.sRGBEncoding;

    const bumpMap = new THREE.CanvasTexture(cBump);
    bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(4.5, 2.2);
    texCache.tile = { map, bumpMap };
    return texCache.tile;
  }

  /** 3. 拉丝不锈钢纹路 */
  function createBrushedMetalMap() {
    if (texCache.brushed) return texCache.brushed;
    const s = 256, c = document.createElement('canvas');
    c.width = s; c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#707070';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y++) {
      const v = 88 + Math.floor(Math.random() * 62);
      ctx.fillStyle = `rgba(${v},${v},${v},0.48)`;
      ctx.fillRect(0, y, s, 1);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    texCache.brushed = tex;
    return tex;
  }

  /** 4. 精密菱形滚花凹凸贴图（本生灯黄铜风门环、铁架台旋钮、热台旋钮） */
  function createKnurlBumpMap() {
    if (texCache.knurl) return texCache.knurl;
    const s = 128, c = document.createElement('canvas');
    c.width = s; c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#303030';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#efefef';
    ctx.lineWidth = 2.2;
    for (let i = -s; i < s * 2; i += 10) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + s, s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i + s, 0); ctx.lineTo(i, s); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    texCache.knurl = tex;
    return tex;
  }

  /** 5. 铸铁锤纹磨砂喷漆凹凸贴图（铁架台底座、本生灯重底座、三脚架） */
  function createCastIronBumpMap() {
    if (texCache.castIron) return texCache.castIron;
    const s = 128, c = document.createElement('canvas');
    c.width = s; c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 3200; i++) {
      const v = 70 + Math.floor(Math.random() * 115);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, 2.2, 2.2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    texCache.castIron = tex;
    return tex;
  }

  /** 6. 真实交叉金属编织石棉网贴图（含镂空网眼 + 白色石棉纤维芯 + 轻微烤焦环） */
  function createWireGauzeTextures() {
    if (texCache.gauze) return texCache.gauze;
    const s = 256;
    const cDiff = document.createElement('canvas');
    cDiff.width = s; cDiff.height = s;
    const ctx = cDiff.getContext('2d');
    ctx.clearRect(0, 0, s, s);

    // 金属铁丝十字编织网
    ctx.strokeStyle = '#8e98a4';
    ctx.lineWidth = 2.6;
    const step = 12;
    for (let i = 4; i < s; i += step) {
      ctx.beginPath(); ctx.moveTo(i, 4); ctx.lineTo(i, s - 4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(4, i); ctx.lineTo(s - 4, i); ctx.stroke();
    }
    // 四周金属包边
    ctx.strokeStyle = '#a8b2be';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, s - 8, s - 8);

    // 中央圆形白色陶土/石棉隔热芯 + 细微纤维感 + 中心受热淡焦痕
    const cx = s / 2, cy = s / 2, rad = s * 0.31;
    ctx.fillStyle = '#e8e2d5';
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 700; i++) {
      const ang = Math.random() * Math.PI * 2, r = Math.random() * rad;
      const v = 210 + Math.floor(Math.random() * 35);
      ctx.fillStyle = `rgba(${v},${v - 5},${v - 14},0.65)`;
      ctx.fillRect(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, 2, 2);
    }
    const scorch = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad * 0.78);
    scorch.addColorStop(0, 'rgba(130, 95, 65, 0.28)');
    scorch.addColorStop(0.55, 'rgba(155, 118, 82, 0.16)');
    scorch.addColorStop(1, 'rgba(155, 118, 82, 0)');
    ctx.fillStyle = scorch;
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();

    const map = new THREE.CanvasTexture(cDiff);
    map.encoding = THREE.sRGBEncoding;
    texCache.gauze = map;
    return map;
  }

  /** 7. 软木颗粒贴图（圆底烧瓶软木圈底座） */
  function createCorkTexture() {
    if (texCache.cork) return texCache.cork;
    const s = 128, c = document.createElement('canvas');
    c.width = s; c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#9e7246';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 1600; i++) {
      const d = Math.floor(Math.random() * 48) - 24;
      ctx.fillStyle = `rgb(${158 + d},${114 + d},${70 + Math.floor(d * 0.7)})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 3, 2 + Math.random() * 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    tex.encoding = THREE.sRGBEncoding;
    texCache.cork = tex;
    return tex;
  }

  /** 8. 胡桃木纹贴图（试管架、燃着木条） */
  function createWoodTexture(baseRgb) {
    const key = `wood_${baseRgb.join('_')}`;
    if (texCache[key]) return texCache[key];
    const s = 256, c = document.createElement('canvas');
    c.width = s; c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 2) {
      const wave = Math.sin(y * 0.08) * 14 + (Math.random() - 0.5) * 10;
      ctx.fillStyle = `rgba(${Math.max(0, baseRgb[0] - 25 + wave)},${Math.max(0, baseRgb[1] - 20 + wave)},${Math.max(0, baseRgb[2] - 15 + wave)},0.35)`;
      ctx.fillRect(0, y, s, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    texCache[key] = tex;
    return tex;
  }

  /** 9. 磁力加热台前控制面板丝印贴图 + 顶部微晶陶瓷十字标线贴图 */
  function createHotplateTextures() {
    if (texCache.hotplate) return texCache.hotplate;

    // 顶部微晶陶瓷面板
    const cTop = document.createElement('canvas');
    cTop.width = 256; cTop.height = 256;
    const tctx = cTop.getContext('2d');
    tctx.fillStyle = '#f2f4f7';
    tctx.fillRect(0, 0, 256, 256);
    tctx.strokeStyle = 'rgba(70, 82, 98, 0.28)';
    tctx.lineWidth = 2;
    tctx.beginPath(); tctx.arc(128, 128, 72, 0, Math.PI * 2); tctx.stroke();
    tctx.beginPath(); tctx.arc(128, 128, 42, 0, Math.PI * 2); tctx.stroke();
    tctx.beginPath(); tctx.moveTo(108, 128); tctx.lineTo(148, 128); tctx.moveTo(128, 108); tctx.lineTo(128, 148); tctx.stroke();
    tctx.fillStyle = '#b91c1c';
    tctx.font = 'bold 12px sans-serif';
    tctx.fillText('HOT', 196, 236);
    const topMap = new THREE.CanvasTexture(cTop);
    topMap.encoding = THREE.sRGBEncoding;

    // 前控制面板丝印刻度
    const cFront = document.createElement('canvas');
    cFront.width = 512; cFront.height = 128;
    const fctx = cFront.getContext('2d');
    fctx.fillStyle = '#1b222c';
    fctx.fillRect(0, 0, 512, 128);
    fctx.strokeStyle = '#334155';
    fctx.lineWidth = 3;
    fctx.strokeRect(4, 4, 504, 120);

    // 左右双旋钮环状刻度
    const drawDialArc = (cx, label) => {
      fctx.strokeStyle = '#94a3b8';
      fctx.lineWidth = 2;
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * 0.78 + (i / 10) * Math.PI * 1.44;
        fctx.beginPath();
        fctx.moveTo(cx + Math.cos(a) * 32, 64 + Math.sin(a) * 32);
        fctx.lineTo(cx + Math.cos(a) * 40, 64 + Math.sin(a) * 40);
        fctx.stroke();
      }
      fctx.fillStyle = '#cbd5e1';
      fctx.font = 'bold 13px Consolas, monospace';
      fctx.textAlign = 'center';
      fctx.fillText(label, cx, 114);
    };
    drawDialArc(92, 'HEAT °C');
    drawDialArc(420, 'STIR RPM');

    fctx.fillStyle = '#e2e8f0';
    fctx.font = 'bold 15px "Segoe UI", sans-serif';
    fctx.textAlign = 'center';
    fctx.fillText('CHEMBENCH HS-350', 256, 36);
    fctx.fillStyle = '#64748b';
    fctx.font = '11px Consolas, monospace';
    fctx.fillText('CERAMIC MAGNETIC STIRRER', 256, 56);

    const frontMap = new THREE.CanvasTexture(cFront);
    frontMap.encoding = THREE.sRGBEncoding;
    texCache.hotplate = { topMap, frontMap };
    return texCache.hotplate;
  }

  /** 10. 电子分析天平薄膜按键面板丝印贴图 */
  function createBalanceKeypadTexture() {
    if (texCache.balKeys) return texCache.balKeys;
    const c = document.createElement('canvas');
    c.width = 512; c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#202732';
    ctx.fillRect(0, 0, 512, 96);
    const keys = ['ON/OFF', 'TARE', 'CAL', 'UNIT', 'ZERO'];
    keys.forEach((k, i) => {
      const x = 18 + i * 96;
      ctx.fillStyle = k === 'TARE' ? '#1d4ed8' : '#334155';
      ctx.fillRect(x, 18, 82, 42);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, 18, 82, 42);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = 'bold 15px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(k, x + 41, 45);
    });
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('MAX 500g   d = 0.01g   ANALYTICAL', 18, 82);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    texCache.balKeys = tex;
    return tex;
  }

  /** 11. 接触 AO / 软光斑 / 烟雾 */
  function createRadialSoftTex(innerAlpha, midStop, midAlpha) {
    const key = `rad_${innerAlpha}_${midStop}_${midAlpha}`;
    if (texCache[key]) return texCache[key];
    const s = 128, c = document.createElement('canvas');
    c.width = s; c.height = s;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    g.addColorStop(0, `rgba(255,255,255,${innerAlpha})`);
    g.addColorStop(midStop, `rgba(255,255,255,${midAlpha})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    const tex = new THREE.CanvasTexture(c);
    texCache[key] = tex;
    return tex;
  }

  /** 12. 玻璃烧杯/量筒/滴定管丝印精细白釉刻度贴图 */
  function createGraduationTexture(capacity, style) {
    const key = `grad2_${capacity}_${style}`;
    if (texCache[key]) return texCache[key];

    const w = 512, h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(250, 253, 255, 0.94)';
    ctx.fillStyle = 'rgba(250, 253, 255, 0.95)';
    ctx.lineWidth = 2.6;
    ctx.font = 'bold 19px Consolas, monospace';
    ctx.textAlign = 'left';

    const cx = w * 0.5;
    const count = style === 'burette' ? 25 : style === 'cylinder' ? 10 : 8;
    const topPad = 62, botPad = 52, usable = h - topPad - botPad;

    // 竖直主刻度轴
    ctx.beginPath();
    ctx.moveTo(cx, topPad);
    ctx.lineTo(cx, h - botPad);
    ctx.stroke();

    for (let i = 1; i <= count; i++) {
      const frac = i / (count + 0.35);
      const y = style === 'burette'
        ? topPad + (i / (count + 1)) * usable
        : h - botPad - frac * usable;
      const major = style === 'burette' ? (i % 5 === 0) : (i % 2 === 0);
      const len = major ? 44 : 20;

      ctx.beginPath();
      ctx.moveTo(cx - len * 0.5, y);
      ctx.lineTo(cx + len * 0.5, y);
      ctx.stroke();

      if (major) {
        ctx.fillText(String(Math.round((capacity * i) / count)), cx + len * 0.5 + 8, y + 6);
      }
    }

    // 真实实验室烧杯丝印信息块
    ctx.font = 'bold 23px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${capacity} mL`, cx - 94, 122);
    ctx.font = 'bold 13px Consolas, monospace';
    ctx.fillStyle = 'rgba(235, 245, 255, 0.85)';
    ctx.fillText('BORO 3.3', cx - 94, 142);
    ctx.font = '11px Consolas, monospace';
    ctx.fillText('APPROX. VOL ±5%', cx - 94, 158);
    // 磨砂手写记录方框
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(cx - 128, 174, 68, 44);
    ctx.strokeStyle = 'rgba(248, 252, 255, 0.82)';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 128, 174, 68, 44);

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    tex.encoding = THREE.sRGBEncoding;
    texCache[key] = tex;
    return tex;
  }

  function createPowderTexture() {
    if (texCache.powder) return texCache.powder;
    const s = 128, c = document.createElement('canvas');
    c.width = s; c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#cfcfcf';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 3200; i++) {
      const v = 135 + Math.floor(Math.random() * 120);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, 1.8, 1.8);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    texCache.powder = tex;
    return tex;
  }

  /** 影视级 Schlick 菲涅尔硼硅玻璃着色器（正面极清通透 + 边缘微青玻璃厚度高光） */
  function createGlassMaterial(extra) {
    const mat = new THREE.MeshPhysicalMaterial(Object.assign({
      color: 0xe6f4ff,
      metalness: 0.06,
      roughness: 0.028,
      transparent: true,
      opacity: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      reflectivity: 1.0,
      envMapIntensity: 2.7,
      depthWrite: false,
      side: THREE.FrontSide
    }, extra || {}));

    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 nView = normalize(normal);
        vec3 vDir = normalize(vViewPosition);
        float ndotv = abs(dot(nView, vDir));
        float fresnel = pow(1.0 - ndotv, 2.55);
        vec3 rimTint = vec3(0.75, 0.91, 0.99) * (0.30 + 0.90 * fresnel);
        gl_FragColor.rgb += rimTint * fresnel * 0.65;
        gl_FragColor.a = clamp(0.055 + fresnel * 0.74, 0.055, 0.85);
        #include <dithering_fragment>
        `
      );
    };
    return mat;
  }

  /** 动态高 DPI LCD 显示屏贴图 */
  function createDynamicLCD(w, h, bg, fg) {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;

    const update = (text, subtext) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.fillStyle = fg;
      ctx.font = `bold ${Math.round(h * 0.48)}px Consolas, monospace`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w - 14, subtext ? h * 0.44 : h * 0.54);
      if (subtext) {
        ctx.fillStyle = 'rgba(200,238,218,0.78)';
        ctx.font = `${Math.round(h * 0.2)}px Consolas, monospace`;
        ctx.textAlign = 'left';
        ctx.fillText(subtext, 12, h * 0.82);
      }
      tex.needsUpdate = true;
    };
    update('0.00', '');
    return { tex, update };
  }

  function addContactAO(parent, radius) {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 2.6, radius * 2.6),
      new THREE.MeshBasicMaterial({
        map: createRadialSoftTex(0.78, 0.50, 0.34),
        color: 0x040608, transparent: true, depthWrite: false
      })
    );
    ao.rotation.x = -Math.PI * 0.5;
    ao.position.y = 0.004;
    parent.add(ao);
    return ao;
  }

  // ==================== 1. 高精玻璃/陶瓷器皿建模 ====================

  function getVesselProfile(shape) {
    if (shape === 'beaker') {
      const r = 0.36, h = 0.96;
      return {
        height: h, maxRadius: r, baseY: 0.045, innerH: h - 0.12,
        outerPts: [
          new THREE.Vector2(0.0, 0.0), new THREE.Vector2(r - 0.055, 0.0),
          new THREE.Vector2(r - 0.015, 0.025), new THREE.Vector2(r, 0.065),
          new THREE.Vector2(r, h - 0.05), new THREE.Vector2(r + 0.036, h - 0.012),
          new THREE.Vector2(r + 0.022, h + 0.006), new THREE.Vector2(r - 0.018, h),
          new THREE.Vector2(r - 0.025, h - 0.045), new THREE.Vector2(r - 0.025, 0.07),
          new THREE.Vector2(r - 0.06, 0.04), new THREE.Vector2(0.0, 0.04)
        ],
        radiusAt: () => r - 0.030,
        grad: { rTop: r + 0.004, rBot: r + 0.004, h: h * 0.78, y: h * 0.48 },
        hasSpout: true
      };
    }
    if (shape === 'erlenmeyer') {
      const rBot = 0.43, rNeck = 0.145, h = 1.06;
      return {
        height: h, maxRadius: rBot, baseY: 0.045, innerH: 0.72,
        outerPts: [
          new THREE.Vector2(0.0, 0.0), new THREE.Vector2(rBot - 0.07, 0.0),
          new THREE.Vector2(rBot - 0.01, 0.045), new THREE.Vector2(rBot, 0.10),
          new THREE.Vector2(rBot * 0.95, 0.19), new THREE.Vector2(rNeck, 0.74),
          new THREE.Vector2(rNeck, h - 0.04), new THREE.Vector2(rNeck + 0.036, h - 0.008),
          new THREE.Vector2(rNeck + 0.02, h + 0.008), new THREE.Vector2(rNeck - 0.016, h),
          new THREE.Vector2(rNeck - 0.022, 0.73), new THREE.Vector2(rBot - 0.036, 0.18),
          new THREE.Vector2(rBot - 0.042, 0.075), new THREE.Vector2(0.0, 0.04)
        ],
        radiusAt: (frac) => {
          const y = 0.045 + frac * 0.71;
          if (y < 0.17) return rBot - 0.038;
          const t = Math.min(1, (y - 0.17) / (0.74 - 0.17));
          return (rBot - 0.038) * (1 - t) + (rNeck - 0.022) * t;
        },
        grad: { rTop: 0.25, rBot: 0.40, h: 0.45, y: 0.39 }
      };
    }
    if (shape === 'roundflask' || shape === 'threeneck') {
      const rBulb = 0.40, rNeck = 0.132, h = 1.14, cy = 0.44;
      const pts = [];
      for (let i = 0; i <= 22; i++) {
        const a = -Math.PI * 0.5 + (i / 22) * (Math.PI * 0.85);
        const rx = Math.max(0, Math.cos(a) * rBulb);
        const ry = cy + Math.sin(a) * rBulb;
        if (rx >= rNeck || i < 14) pts.push(new THREE.Vector2(rx, ry));
      }
      pts.push(
        new THREE.Vector2(rNeck, 0.80), new THREE.Vector2(rNeck, h - 0.035),
        new THREE.Vector2(rNeck + 0.032, h), new THREE.Vector2(rNeck - 0.02, h),
        new THREE.Vector2(rNeck - 0.02, 0.79)
      );
      return {
        height: h, maxRadius: rBulb, baseY: 0.07, innerH: 0.72,
        outerPts: pts,
        radiusAt: (frac) => {
          const y = 0.07 + frac * 0.70;
          const dy = y - cy;
          const rad = Math.sqrt(Math.max(0.008, (rBulb - 0.028) * (rBulb - 0.028) - dy * dy));
          return Math.max(rNeck - 0.022, rad);
        },
        corkStand: true, groundJoint: true, isThreeNeck: shape === 'threeneck'
      };
    }
    if (shape === 'volumetric') {
      const rBot = 0.40, rNeck = 0.085, h = 1.44;
      return {
        height: h, maxRadius: rBot, baseY: 0.045, innerH: 0.74,
        outerPts: [
          new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.28, 0.0),
          new THREE.Vector2(rBot, 0.14), new THREE.Vector2(rBot * 0.96, 0.34),
          new THREE.Vector2(0.24, 0.58), new THREE.Vector2(rNeck, 0.74),
          new THREE.Vector2(rNeck, h - 0.03), new THREE.Vector2(rNeck + 0.03, h),
          new THREE.Vector2(rNeck - 0.015, h), new THREE.Vector2(rNeck - 0.018, 0.74),
          new THREE.Vector2(rBot - 0.035, 0.24), new THREE.Vector2(0.0, 0.04)
        ],
        radiusAt: (frac) => {
          const y = 0.045 + frac * 0.70;
          if (y < 0.25) return rBot - 0.04;
          const t = Math.min(1, (y - 0.25) / 0.49);
          return (rBot - 0.04) * (1 - t) + (rNeck - 0.018) * t;
        },
        volRing: true
      };
    }
    if (shape === 'gasjar') {
      const r = 0.31, h = 1.12;
      return {
        height: h, maxRadius: r + 0.05, baseY: 0.06, innerH: h - 0.14,
        outerPts: [
          new THREE.Vector2(0.0, 0.0), new THREE.Vector2(r, 0.0),
          new THREE.Vector2(r, h - 0.04), new THREE.Vector2(r + 0.065, h - 0.03),
          new THREE.Vector2(r + 0.065, h), new THREE.Vector2(r - 0.025, h),
          new THREE.Vector2(r - 0.028, 0.06), new THREE.Vector2(0.0, 0.06)
        ],
        radiusAt: () => r - 0.032,
        glassLid: true
      };
    }
    if (shape === 'reagentbottle') {
      const r = 0.32, rN = 0.125, h = 1.16;
      return {
        height: h, maxRadius: r, baseY: 0.05, innerH: 0.76,
        outerPts: [
          new THREE.Vector2(0.0, 0.0), new THREE.Vector2(r - 0.03, 0.0),
          new THREE.Vector2(r, 0.04), new THREE.Vector2(r, 0.74),
          new THREE.Vector2(rN, 0.90), new THREE.Vector2(rN, h - 0.03),
          new THREE.Vector2(rN + 0.028, h), new THREE.Vector2(rN - 0.018, h),
          new THREE.Vector2(rN - 0.02, 0.89), new THREE.Vector2(r - 0.028, 0.73),
          new THREE.Vector2(r - 0.028, 0.05), new THREE.Vector2(0.0, 0.05)
        ],
        radiusAt: () => r - 0.032,
        isAmberBottle: true
      };
    }
    if (shape === 'crystaldish') {
      const r = 0.48, h = 0.36;
      return {
        height: h, maxRadius: r, baseY: 0.04, innerH: 0.28,
        outerPts: [
          new THREE.Vector2(0.0, 0.0), new THREE.Vector2(r - 0.04, 0.0),
          new THREE.Vector2(r, 0.04), new THREE.Vector2(r, h - 0.02),
          new THREE.Vector2(r + 0.025, h), new THREE.Vector2(r - 0.02, h),
          new THREE.Vector2(r - 0.024, 0.045), new THREE.Vector2(0.0, 0.045)
        ],
        radiusAt: () => r - 0.030,
        hasSpout: true
      };
    }
    if (shape === 'crucible') {
      const rTop = 0.30, rBot = 0.17, h = 0.56;
      return {
        height: h, maxRadius: rTop, baseY: 0.05, innerH: 0.44,
        outerPts: [
          new THREE.Vector2(0.0, 0.0), new THREE.Vector2(rBot, 0.0),
          new THREE.Vector2(rTop, h - 0.02), new THREE.Vector2(rTop + 0.025, h),
          new THREE.Vector2(rTop - 0.028, h), new THREE.Vector2(rBot - 0.022, 0.055),
          new THREE.Vector2(0.0, 0.055)
        ],
        radiusAt: (frac) => (rBot - 0.025) + frac * (rTop - rBot),
        isCeramic: true
      };
    }
    if (shape === 'mortar') {
      const r = 0.44, h = 0.44;
      return {
        height: h, maxRadius: r, baseY: 0.07, innerH: 0.30,
        outerPts: [
          new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.24, 0.0),
          new THREE.Vector2(0.26, 0.06), new THREE.Vector2(0.41, 0.24),
          new THREE.Vector2(r, h), new THREE.Vector2(r - 0.055, h),
          new THREE.Vector2(0.32, 0.22), new THREE.Vector2(0.18, 0.08),
          new THREE.Vector2(0.0, 0.08)
        ],
        radiusAt: (frac) => 0.18 + frac * 0.18,
        isCeramic: true, hasPestle: true
      };
    }
    if (shape === 'testtube') {
      const r = 0.135, h = 1.06;
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const a = -Math.PI * 0.5 + (i / 12) * (Math.PI * 0.5);
        pts.push(new THREE.Vector2(Math.cos(a) * r, 0.05 + r + Math.sin(a) * r));
      }
      pts.push(new THREE.Vector2(r, h - 0.025), new THREE.Vector2(r + 0.026, h), new THREE.Vector2(r - 0.015, h), new THREE.Vector2(r - 0.018, 0.05 + r));
      return {
        height: h, maxRadius: r + 0.14, baseY: 0.08, innerH: h - 0.18,
        outerPts: pts, radiusAt: () => r - 0.020, tubeStand: true
      };
    }
    if (shape === 'cylinder') {
      const r = 0.175, h = 1.26;
      return {
        height: h, maxRadius: r + 0.11, baseY: 0.085, innerH: h - 0.16,
        outerPts: [
          new THREE.Vector2(0.0, 0.06), new THREE.Vector2(r, 0.06),
          new THREE.Vector2(r, h - 0.025), new THREE.Vector2(r + 0.024, h),
          new THREE.Vector2(r - 0.015, h), new THREE.Vector2(r - 0.018, 0.085),
          new THREE.Vector2(0.0, 0.085)
        ],
        radiusAt: () => r - 0.022,
        grad: { rTop: r + 0.004, rBot: r + 0.004, h: h * 0.80, y: h * 0.52 },
        hexBase: true, bumperCollar: true
      };
    }
    const r = 0.44, h = 0.34;
    return {
      height: h, maxRadius: r, baseY: 0.05, innerH: 0.24,
      outerPts: [
        new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.19, 0.0),
        new THREE.Vector2(0.21, 0.035), new THREE.Vector2(0.36, 0.14),
        new THREE.Vector2(r, h), new THREE.Vector2(r - 0.032, h),
        new THREE.Vector2(0.32, 0.14), new THREE.Vector2(0.18, 0.05),
        new THREE.Vector2(0.0, 0.05)
      ],
      radiusAt: (frac) => 0.17 + frac * (r - 0.21),
      isCeramic: true
    };
  }

  function buildVesselGroup(obj) {
    const group = new THREE.Group();
    const spec = obj.spec;
    const scale = spec.id === 'beaker_100' ? 0.80
      : spec.id === 'beaker_500' ? 1.18
      : spec.id === 'beaker_1000' ? 1.32
      : spec.id === 'erlenmeyer_50' ? 0.78
      : spec.id === 'erlenmeyer_500' ? 1.18
      : 1.0;
    const prof = (ChemLab.Models3DExtra && ChemLab.Models3DExtra.getExtraVesselProfile(spec.shape)) || getVesselProfile(spec.shape);

    const vesselRoot = new THREE.Group();
    vesselRoot.scale.setScalar(scale);
    group.add(vesselRoot);

    addContactAO(vesselRoot, prof.maxRadius);

    // 台面彩色液体焦散投影
    const causticMat = new THREE.MeshBasicMaterial({
      map: createRadialSoftTex(1.0, 0.35, 0.38),
      color: 0x38bdf8, transparent: true, opacity: 0.0,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const causticMesh = new THREE.Mesh(new THREE.PlaneGeometry(prof.maxRadius * 3.1, prof.maxRadius * 3.1), causticMat);
    causticMesh.rotation.x = -Math.PI * 0.5;
    causticMesh.position.y = 0.006;
    vesselRoot.add(causticMesh);

    // 软木底座圈（圆底烧瓶）
    if (prof.corkStand) {
      const corkTex = createCorkTexture();
      const corkMat = new THREE.MeshStandardMaterial({ map: corkTex, bumpMap: corkTex, bumpScale: 0.015, roughness: 0.92 });
      const cork = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.058, 16, 36), corkMat);
      cork.rotation.x = Math.PI * 0.5;
      cork.position.y = 0.058;
      cork.castShadow = true;
      cork.receiveShadow = true;
      vesselRoot.add(cork);
    }

    // 精密胡桃木 + 黄铜旋钮试管座
    if (prof.tubeStand) {
      const woodTex = createWoodTexture([102, 68, 42]);
      const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, bumpMap: woodTex, bumpScale: 0.006, roughness: 0.52 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.075, 32), woodMat);
      base.position.y = 0.038;
      base.castShadow = true;
      vesselRoot.add(base);

      const brass = new THREE.MeshStandardMaterial({ color: 0xd4a442, metalness: 0.92, roughness: 0.24, bumpMap: createKnurlBumpMap(), bumpScale: 0.006 });
      const chrome = new THREE.MeshStandardMaterial({ color: 0xc8d2de, metalness: 0.94, roughness: 0.18, bumpMap: createBrushedMetalMap(), bumpScale: 0.004 });
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.48, 14), chrome);
      post.position.set(-0.18, 0.27, 0);
      post.castShadow = true;
      vesselRoot.add(post);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.018, 12, 28), brass);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.y = 0.45;
      vesselRoot.add(collar);
      const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.06, 16), brass);
      thumb.rotation.z = Math.PI * 0.5;
      thumb.position.set(-0.22, 0.45, 0);
      vesselRoot.add(thumb);
    }

    // 量筒六角厚玻璃底座 + 蓝色防摔聚丙烯六角护环
    if (prof.hexBase) {
      const hexFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.31, 0.065, 6), createGlassMaterial({ opacity: 0.35 }));
      hexFoot.position.y = 0.032;
      vesselRoot.add(hexFoot);
    }
    if (prof.bumperCollar) {
      const bumper = new THREE.Mesh(
        new THREE.TorusGeometry(0.195, 0.024, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0x1e56a0, roughness: 0.42 })
      );
      bumper.rotation.x = Math.PI * 0.5;
      bumper.position.y = 1.08;
      vesselRoot.add(bumper);
    }

    // 容器本体（56段平滑旋转体）
    const glassGeo = new THREE.LatheGeometry(prof.outerPts, 56);
    const bodyMat = prof.isCeramic
      ? new THREE.MeshPhysicalMaterial({ color: 0xf0ece4, roughness: 0.14, clearcoat: 0.95, clearcoatRoughness: 0.07 })
      : prof.isAmberBottle
      ? new THREE.MeshPhysicalMaterial({ color: 0x7c3a0e, roughness: 0.07, clearcoat: 1.0, transparent: true, opacity: 0.78, depthWrite: false })
      : createGlassMaterial();
    const glassMesh = new THREE.Mesh(glassGeo, bodyMat);
    glassMesh.castShadow = prof.isCeramic || prof.isAmberBottle;
    glassMesh.receiveShadow = true;
    glassMesh.renderOrder = 4;
    vesselRoot.add(glassMesh);

    if (prof.isThreeNeck) {
      for (const sx of [-1, 1]) {
        const sideNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.082, 0.34, 24, 1, true), createGlassMaterial());
        sideNeck.position.set(sx * 0.28, 0.78, 0);
        sideNeck.rotation.z = sx * -0.42;
        vesselRoot.add(sideNeck);
        const frost = new THREE.Mesh(
          new THREE.CylinderGeometry(0.092, 0.088, 0.11, 24, 1, true),
          new THREE.MeshPhysicalMaterial({ color: 0xe6edf4, roughness: 0.72, transparent: true, opacity: 0.55, depthWrite: false })
        );
        frost.position.set(sx * 0.33, 0.89, 0);
        frost.rotation.z = sx * -0.42;
        vesselRoot.add(frost);
      }
    }
    if (prof.volRing) {
      const mark = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.006, 8, 28), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      mark.rotation.x = Math.PI * 0.5;
      mark.position.y = 1.08;
      vesselRoot.add(mark);
    }
    if (prof.isAmberBottle) {
      const lbl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.324, 0.324, 0.36, 28, 1, true, -0.85, 1.7),
        new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.84 })
      );
      lbl.position.y = 0.42;
      lbl.rotation.y = Math.PI;
      vesselRoot.add(lbl);
    }
    if (prof.glassLid) {
      const lid = new THREE.Mesh(
        new THREE.BoxGeometry(0.70, 0.025, 0.70),
        new THREE.MeshPhysicalMaterial({ color: 0xe6f0f8, roughness: 0.35, transparent: true, opacity: 0.45 })
      );
      lid.position.set(0.06, prof.height + 0.015, 0);
      vesselRoot.add(lid);
    }
    if (prof.hasPestle) {
      const pestleMat = new THREE.MeshPhysicalMaterial({ color: 0xf4f0e8, roughness: 0.16, clearcoat: 0.9 });
      const pestle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, 0.62, 18), pestleMat);
      pestle.position.set(0.14, 0.38, 0.04);
      pestle.rotation.z = -0.52;
      pestle.castShadow = true;
      vesselRoot.add(pestle);
      const pestleHead = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 16), pestleMat);
      pestleHead.position.set(-0.01, 0.14, 0.04);
      vesselRoot.add(pestleHead);
    }
    if (ChemLab.Models3DExtra && ChemLab.Models3DExtra.decorateExtraVessel) {
      ChemLab.Models3DExtra.decorateExtraVessel(vesselRoot, prof);
    }

    // 烧杯鹰嘴倒液口立体细节
    if (prof.hasSpout) {
      const spout = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 14, 1, true, 0, Math.PI), createGlassMaterial());
      spout.rotation.z = -Math.PI * 0.45;
      spout.rotation.y = Math.PI * 0.5;
      spout.position.set(prof.maxRadius + 0.018, prof.height - 0.015, 0);
      spout.renderOrder = 4;
      vesselRoot.add(spout);
    }

    // 圆底烧瓶 24/40 磨砂标准接口颈环
    if (prof.groundJoint) {
      const frosted = new THREE.Mesh(
        new THREE.CylinderGeometry(0.136, 0.132, 0.16, 32, 1, true),
        new THREE.MeshPhysicalMaterial({ color: 0xe6edf4, roughness: 0.72, transparent: true, opacity: 0.55, depthWrite: false })
      );
      frosted.position.y = prof.height - 0.10;
      frosted.renderOrder = 5;
      vesselRoot.add(frosted);
    }

    // 烧杯/锥形瓶底部厚玻璃光学折射环
    if (!prof.isCeramic && !prof.corkStand && !prof.tubeStand && !prof.hexBase) {
      const rimGlow = new THREE.Mesh(
        new THREE.TorusGeometry(prof.maxRadius * 0.91, 0.016, 12, 44),
        new THREE.MeshBasicMaterial({ color: 0xd8ecff, transparent: true, opacity: 0.34 })
      );
      rimGlow.rotation.x = Math.PI * 0.5;
      rimGlow.position.y = 0.025;
      vesselRoot.add(rimGlow);
    }

    // 白釉刻度贴图
    if (prof.grad) {
      const gradTex = createGraduationTexture(spec.capacity, spec.shape);
      const gradMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(prof.grad.rTop, prof.grad.rBot, prof.grad.h, 44, 1, true),
        new THREE.MeshBasicMaterial({ map: gradTex, transparent: true, depthWrite: false, opacity: 0.88 })
      );
      gradMesh.position.y = prof.grad.y;
      gradMesh.rotation.y = -Math.PI * 0.5;
      gradMesh.renderOrder = 5;
      vesselRoot.add(gradMesh);
    }

    // 内部 PBR 光泽液体
    const liqMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8, emissive: 0x000000, emissiveIntensity: 0.08,
      roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.68,
      clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.7, depthWrite: false
    });
    const liqMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 36, 1, false), liqMat);
    liqMesh.visible = false;
    liqMesh.renderOrder = 2;
    vesselRoot.add(liqMesh);

    // 3D 凹形弯月面边缘光环
    const meniscusMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.05, clearcoat: 1.0, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false
    });
    const meniscusMesh = new THREE.Mesh(new THREE.RingGeometry(0.84, 1.0, 40), meniscusMat);
    meniscusMesh.rotation.x = -Math.PI * 0.5;
    meniscusMesh.visible = false;
    meniscusMesh.renderOrder = 3;
    vesselRoot.add(meniscusMesh);

    // 底部 3D 沉淀层 + 28 颗真实 3D 散落晶粒/金属碎屑
    const solidGroup = new THREE.Group();
    const solidGeo = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const pos = solidGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      const bump = 1 + 0.18 * Math.sin(vx * 11 + vz * 13) * Math.cos(vy * 9);
      pos.setXYZ(i, vx * bump, vy * bump, vz * bump);
    }
    solidGeo.computeVertexNormals();
    const solidMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: createPowderTexture(), bumpMap: createPowderTexture(), bumpScale: 0.025, roughness: 0.62, metalness: 0.12
    });
    const solidMesh = new THREE.Mesh(solidGeo, solidMat);
    solidGroup.add(solidMesh);

    // 28 颗多面体微晶粒，极大增强近距离特写时的沉淀颗粒真实感
    const crystalGeo = new THREE.DodecahedronGeometry(0.11, 0);
    for (let i = 0; i < 28; i++) {
      const ang = i * 2.39996;
      const dist = Math.sqrt(i / 28) * 0.82;
      const cr = new THREE.Mesh(crystalGeo, solidMat);
      cr.position.set(Math.cos(ang) * dist, 0.25 + (i % 4) * 0.16, Math.sin(ang) * dist);
      cr.rotation.set(i * 0.7, i * 1.1, i * 0.5);
      cr.scale.set(0.7 + (i % 3) * 0.35, 0.6 + (i % 2) * 0.4, 0.7 + ((i + 1) % 3) * 0.3);
      solidGroup.add(cr);
    }
    solidGroup.visible = false;
    solidGroup.renderOrder = 1;
    vesselRoot.add(solidGroup);

    // PTFE 白色磁力搅拌子（带中央凸起支点环）
    const stirBar = new THREE.Group();
    const ptfeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.20 });
    const barCore = new THREE.Mesh(
      new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.024, 0.12, 6, 12) : new THREE.CylinderGeometry(0.024, 0.024, 0.16, 12),
      ptfeMat
    );
    barCore.rotation.z = Math.PI * 0.5;
    stirBar.add(barCore);
    const pivotRing = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.006, 8, 16), ptfeMat);
    pivotRing.rotation.y = Math.PI * 0.5;
    stirBar.add(pivotRing);
    stirBar.position.y = prof.baseY + 0.032;
    stirBar.visible = false;
    vesselRoot.add(stirBar);

    const rxnFlameMat = new THREE.MeshBasicMaterial({
      color: 0xffaa00, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false
    });
    const rxnFlame = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 16), rxnFlameMat);
    rxnFlame.visible = false;
    vesselRoot.add(rxnFlame);

    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(prof.maxRadius * scale, prof.maxRadius * scale, prof.height * scale, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.y = prof.height * scale * 0.5;
    hitMesh.userData.objId = obj.id;
    group.add(hitMesh);

    return {
      group, hitMesh, height3d: prof.height * scale, radius3d: prof.maxRadius * scale,
      parts: { vesselRoot, prof, scale, liqMesh, liqMat, meniscusMesh, meniscusMat, solidMesh: solidGroup, solidMat, stirBar, rxnFlame, rxnFlameMat, causticMesh, causticMat }
    };
  }

  // ==================== 2. 50 mL 精密滴定管 + 铸铁铁架台 + 蝴蝶夹 ====================

  function buildBuretteGroup(obj) {
    const group = new THREE.Group();
    const brushed = createBrushedMetalMap();
    const castBump = createCastIronBumpMap();
    const knurl = createKnurlBumpMap();

    const darkIron = new THREE.MeshStandardMaterial({ color: 0x222832, roughness: 0.52, metalness: 0.72, bumpMap: castBump, bumpScale: 0.008 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.14, metalness: 0.96, bumpMap: brushed, bumpScale: 0.003 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd4a442, roughness: 0.24, metalness: 0.92, bumpMap: knurl, bumpScale: 0.006 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.88 });

    addContactAO(group, 0.62);

    // 铸铁重型台阶底座 + 4只防滑胶垫
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.065, 0.76), darkIron);
    base.position.set(0, 0.042, -0.32);
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);
    const baseTop = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.025, 0.68), darkIron);
    baseTop.position.set(0, 0.082, -0.32);
    group.add(baseTop);

    // 立柱黄铜锁紧六角螺母
    const lockNut = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.055, 6), brass);
    lockNut.position.set(-0.34, 0.115, -0.26);
    group.add(lockNut);

    // 不锈钢立柱
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 2.86, 20), chrome);
    rod.position.set(-0.34, 1.52, -0.26);
    rod.castShadow = true;
    group.add(rod);

    // 压铸铝十字夹头 + 黑色酚醛梅花紧固旋钮
    const bosshead = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.12), darkIron);
    bosshead.position.set(-0.34, 2.02, -0.26);
    bosshead.castShadow = true;
    group.add(bosshead);
    const screwPin = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 10), chrome);
    screwPin.rotation.z = Math.PI * 0.5;
    screwPin.position.set(-0.44, 2.02, -0.26);
    group.add(screwPin);
    const screwKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 16), new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.4, bumpMap: knurl, bumpScale: 0.008 }));
    screwKnob.rotation.z = Math.PI * 0.5;
    screwKnob.position.set(-0.50, 2.02, -0.26);
    group.add(screwKnob);

    // 蝴蝶滴定管夹臂 + 双弧橡胶夹爪
    const clampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 14), chrome);
    clampArm.rotation.z = Math.PI * 0.5;
    clampArm.rotation.y = -0.62;
    clampArm.position.set(-0.17, 2.02, -0.13);
    group.add(clampArm);
    const clampRing = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.024, 12, 24), rubber);
    clampRing.rotation.x = Math.PI * 0.5;
    clampRing.position.set(0, 2.02, 0);
    group.add(clampRing);

    // 50 mL 精密玻璃滴定管身 + 顶部翻边唇
    const burBottomY = 1.18, burLen = 1.48;
    const tubeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, burLen, 36, 1, true), createGlassMaterial());
    tubeMesh.position.set(0, burBottomY + 0.20 + burLen * 0.5, 0);
    tubeMesh.renderOrder = 4;
    group.add(tubeMesh);

    const topLip = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.012, 10, 28), createGlassMaterial());
    topLip.rotation.x = Math.PI * 0.5;
    topLip.position.set(0, burBottomY + 0.20 + burLen, 0);
    group.add(topLip);

    const gradMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, burLen * 0.88, 36, 1, true),
      new THREE.MeshBasicMaterial({ map: createGraduationTexture(50, 'burette'), transparent: true, depthWrite: false })
    );
    gradMesh.position.copy(tubeMesh.position);
    gradMesh.rotation.y = -Math.PI * 0.5;
    gradMesh.renderOrder = 5;
    group.add(gradMesh);

    // 毛细尖嘴段
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.22, 18), createGlassMaterial());
    tip.rotation.x = Math.PI;
    tip.position.set(0, burBottomY + 0.09, 0);
    group.add(tip);

    // 精密四氟乙烯 PTFE 旋塞阀（白栓 + 红色氟胶 O 圈 + 蓝色蝶形旋柄）
    const valveGroup = new THREE.Group();
    valveGroup.position.set(0, burBottomY + 0.22, 0);
    const valveBody = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.036, 0.19, 18), new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.24 }));
    valveBody.rotation.z = Math.PI * 0.5;
    valveGroup.add(valveBody);
    const oRing = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.008, 8, 18), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }));
    oRing.rotation.y = Math.PI * 0.5;
    oRing.position.x = -0.078;
    valveGroup.add(oRing);
    const valveHandle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.18, 0.034), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.30 }));
    valveHandle.position.x = 0.11;
    valveGroup.add(valveHandle);
    group.add(valveGroup);

    const liqMat = new THREE.MeshPhysicalMaterial({ color: 0x99d6ff, roughness: 0.05, transparent: true, opacity: 0.65, depthWrite: false });
    const liqMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 1, 24), liqMat);
    liqMesh.visible = false;
    liqMesh.renderOrder = 2;
    group.add(liqMesh);

    const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 2.75, 10), new THREE.MeshBasicMaterial({ visible: false }));
    hitMesh.position.y = 1.38;
    hitMesh.userData.objId = obj.id;
    group.add(hitMesh);

    return {
      group, hitMesh, height3d: 2.80, radius3d: 0.46,
      parts: { liqMesh, liqMat, valveHandle, burBaseY: burBottomY + 0.24, burMaxH: burLen - 0.10 }
    };
  }

  /** 构建 250 mL 梨形分液漏斗 + 铁架台铁圈 + 四氟旋塞 */
  function buildSepFunnelGroup(obj) {
    const group = new THREE.Group();
    const brushed = createBrushedMetalMap();
    const castBump = createCastIronBumpMap();
    const darkIron = new THREE.MeshStandardMaterial({ color: 0x222832, roughness: 0.52, metalness: 0.72, bumpMap: castBump, bumpScale: 0.008 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.14, metalness: 0.96, bumpMap: brushed, bumpScale: 0.003 });

    addContactAO(group, 0.62);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.065, 0.76), darkIron);
    base.position.set(0, 0.032, -0.32);
    base.castShadow = true;
    group.add(base);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 2.75, 18), chrome);
    rod.position.set(-0.36, 1.40, -0.26);
    rod.castShadow = true;
    group.add(rod);
    const ringArm = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 12), chrome);
    ringArm.rotation.z = Math.PI * 0.5;
    ringArm.rotation.y = -0.62;
    ringArm.position.set(-0.18, 1.78, -0.13);
    group.add(ringArm);
    const ironRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.022, 10, 32), darkIron);
    ironRing.rotation.x = Math.PI * 0.5;
    ironRing.position.set(0, 1.78, 0);
    group.add(ironRing);

    const pts = [
      new THREE.Vector2(0.02, 1.18), new THREE.Vector2(0.045, 1.48),
      new THREE.Vector2(0.32, 1.98), new THREE.Vector2(0.35, 2.22),
      new THREE.Vector2(0.24, 2.42), new THREE.Vector2(0.10, 2.52),
      new THREE.Vector2(0.10, 2.66), new THREE.Vector2(0.13, 2.68)
    ];
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), createGlassMaterial());
    body.renderOrder = 4;
    group.add(body);
    const stopper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.14, 20), new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, roughness: 0.65, transparent: true, opacity: 0.78 }));
    stopper.position.y = 2.70;
    group.add(stopper);

    const valveBody = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.20, 16), new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.25 }));
    valveBody.rotation.z = Math.PI * 0.5;
    valveBody.position.set(0, 1.46, 0);
    group.add(valveBody);
    const valveHandle = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.18, 0.034), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.30 }));
    valveHandle.position.set(0.11, 1.46, 0);
    group.add(valveHandle);

    const liqMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.05, transparent: true, opacity: 0.72, depthWrite: false });
    const liqMesh = new THREE.Mesh(new THREE.ConeGeometry(0.29, 0.72, 28), liqMat);
    liqMesh.rotation.x = Math.PI;
    liqMesh.position.y = 1.92;
    liqMesh.visible = false;
    liqMesh.renderOrder = 2;
    group.add(liqMesh);

    const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 2.75, 10), new THREE.MeshBasicMaterial({ visible: false }));
    hitMesh.position.y = 1.38;
    hitMesh.userData.objId = obj.id;
    group.add(hitMesh);

    return {
      group, hitMesh, height3d: 2.75, radius3d: 0.48,
      parts: { liqMesh, liqMat, valveHandle, burBaseY: 1.56, burMaxH: 0.78, isSepFunnel: true }
    };
  }

  /** 构建玻璃酒精灯 + 棉灯芯 + 温暖金色火焰 */
  function buildAlcoholLampGroup(obj) {
    const group = new THREE.Group();
    addContactAO(group, 0.40);
    const pts = [
      new THREE.Vector2(0, 0), new THREE.Vector2(0.34, 0),
      new THREE.Vector2(0.38, 0.12), new THREE.Vector2(0.34, 0.38),
      new THREE.Vector2(0.16, 0.52), new THREE.Vector2(0.16, 0.62)
    ];
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 36), createGlassMaterial());
    body.renderOrder = 4;
    group.add(body);

    const ethanol = new THREE.Mesh(
      new THREE.CylinderGeometry(0.31, 0.33, 0.28, 28),
      new THREE.MeshPhysicalMaterial({ color: 0xdbeeff, roughness: 0.06, transparent: true, opacity: 0.38, depthWrite: false })
    );
    ethanol.position.y = 0.17;
    group.add(ethanol);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.10, 24), new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.22 }));
    collar.position.y = 0.63;
    group.add(collar);
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.52, 12), new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.95 }));
    wick.position.y = 0.48;
    group.add(wick);

    const iron = new THREE.MeshStandardMaterial({ color: 0x20252e, roughness: 0.52, metalness: 0.78 });
    const tripod = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.022, 10, 32), iron);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 1.02;
    tripod.add(ring);
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + 0.5;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.06, 8), iron);
      leg.position.set(Math.cos(ang) * 0.43, 0.51, Math.sin(ang) * 0.43);
      tripod.add(leg);
    }
    const gauzeMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.86),
      new THREE.MeshStandardMaterial({ map: createWireGauzeTextures(), transparent: true, alphaTest: 0.15, side: THREE.DoubleSide })
    );
    gauzeMesh.rotation.x = -Math.PI * 0.5;
    gauzeMesh.position.y = 1.05;
    tripod.add(gauzeMesh);
    tripod.visible = false;
    group.add(tripod);

    const flameGroup = new THREE.Group();
    flameGroup.position.y = 0.72;
    const outerFlameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 1.15, 0.22), transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false });
    const outerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.42, 20), outerFlameMat);
    outerFlame.position.y = 0.21;
    flameGroup.add(outerFlame);
    const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.20, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.0, 1.2), transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false }));
    innerFlame.position.y = 0.10;
    flameGroup.add(innerFlame);
    const haloMat = new THREE.SpriteMaterial({ map: createRadialSoftTex(1.0, 0.35, 0.38), color: 0xf59e0b, transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false });
    const haloSprite = new THREE.Sprite(haloMat);
    haloSprite.position.y = 0.22;
    haloSprite.scale.set(0.8, 0.95, 1);
    flameGroup.add(haloSprite);
    const flameLight = new THREE.PointLight(0xf59e0b, 0, 5.2, 1.8);
    flameLight.position.set(0, 0.34, 0);
    flameGroup.add(flameLight);
    flameGroup.visible = false;
    group.add(flameGroup);

    const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.40, 0.95, 12), new THREE.MeshBasicMaterial({ visible: false }));
    hitMesh.position.y = 0.48;
    hitMesh.userData.objId = obj.id;
    group.add(hitMesh);

    return {
      group, hitMesh, height3d: 1.06, radius3d: 0.42,
      parts: { flameGroup, outerFlame, outerFlameMat, innerFlame, haloMat, haloSprite, flameLight, tripod, isAlcoholFlame: true }
    };
  }

  /** 构建圆底烧瓶专用电热套 */
  function buildMantleGroup(obj) {
    const group = new THREE.Group();
    addContactAO(group, 0.62);
    const shellMat = new THREE.MeshStandardMaterial({ color: 0x3b6e78, roughness: 0.36, metalness: 0.35 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.52, 0.44, 32), shellMat);
    body.position.y = 0.22;
    body.castShadow = true;
    group.add(body);
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c6, emissive: 0x000000, emissiveIntensity: 0, roughness: 0.92, side: THREE.DoubleSide });
    const well = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), plateMat);
    well.position.y = 0.44;
    group.add(well);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.05, 18), new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.4 }));
    knob.rotation.x = Math.PI * 0.5;
    knob.position.set(0.18, 0.20, 0.54);
    group.add(knob);
    const ledHeatMat = new THREE.MeshBasicMaterial({ color: 0x475569 });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), ledHeatMat);
    led.position.set(-0.16, 0.20, 0.54);
    group.add(led);
    const ledStirMat = new THREE.MeshBasicMaterial({ color: 0x475569 });

    const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.48, 12), new THREE.MeshBasicMaterial({ visible: false }));
    hitMesh.position.y = 0.24;
    hitMesh.userData.objId = obj.id;
    group.add(hitMesh);

    return { group, hitMesh, height3d: 0.37, radius3d: 0.58, parts: { plateMat, ledHeatMat, ledStirMat } };
  }

  /** 构建台式高速离心机 */
  function buildCentrifugeGroup(obj) {
    const group = new THREE.Group();
    addContactAO(group, 0.72);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.46, 36), new THREE.MeshStandardMaterial({ color: 0xe6ecf2, roughness: 0.30, metalness: 0.22 }));
    body.position.y = 0.23;
    body.castShadow = true;
    group.add(body);
    const rotor = new THREE.Group();
    rotor.position.y = 0.45;
    const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.48, 0.08, 24), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.25 }));
    rotor.add(rotorHub);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.09, 12), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
      hole.position.set(Math.cos(a) * 0.28, 0.01, Math.sin(a) * 0.28);
      rotor.add(hole);
    }
    group.add(rotor);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.58, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.42),
      new THREE.MeshPhysicalMaterial({ color: 0xcbe4ff, roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.35 })
    );
    dome.position.y = 0.38;
    group.add(dome);
    const lcd = createDynamicLCD(200, 72, '#0d1522', '#38bdf8');
    lcd.update('0 RPM', 'STANDBY');
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.16), new THREE.MeshBasicMaterial({ map: lcd.tex }));
    face.position.set(0, 0.22, 0.65);
    face.rotation.x = -0.15;
    group.add(face);

    const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.68, 12), new THREE.MeshBasicMaterial({ visible: false }));
    hitMesh.position.y = 0.34;
    hitMesh.userData.objId = obj.id;
    group.add(hitMesh);

    return { group, hitMesh, height3d: 0.66, radius3d: 0.66, parts: { rotor, lcd } };
  }

  /** 构建直流电解电源 (0-24V) + 红黑接线柱 + 双石墨电极 */
  function buildDCPowerGroup(obj) {
    const group = new THREE.Group();
    addContactAO(group, 0.72);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.66, 0.84), new THREE.MeshStandardMaterial({ color: 0x262f3c, roughness: 0.42, metalness: 0.45 }));
    body.position.y = 0.33;
    body.castShadow = true;
    group.add(body);
    const facePlate = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.56, 0.04), new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.5 }));
    facePlate.position.set(0, 0.33, 0.42);
    group.add(facePlate);

    const lcd = createDynamicLCD(240, 86, '#0c1620', '#ef4444');
    lcd.update('0.0 V', 'DC OFF');
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.21), new THREE.MeshBasicMaterial({ map: lcd.tex }));
    screen.position.set(-0.18, 0.44, 0.445);
    group.add(screen);

    const postPos = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.10, 14), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }));
    postPos.rotation.x = Math.PI * 0.5;
    postPos.position.set(-0.28, 0.18, 0.46);
    group.add(postPos);
    const postNeg = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.10, 14), new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.4 }));
    postNeg.rotation.x = Math.PI * 0.5;
    postNeg.position.set(0.02, 0.18, 0.46);
    group.add(postNeg);
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.07, 20), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3, bumpMap: createKnurlBumpMap(), bumpScale: 0.008 }));
    dial.rotation.x = Math.PI * 0.5;
    dial.position.set(0.32, 0.32, 0.46);
    group.add(dial);

    // 联动双石墨碳棒电极（当附近有电解槽容器且通电时自动插入目标容器！）
    const electrodePair = new THREE.Group();
    const graphiteMat = new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.68, metalness: 0.32 });
    const e1 = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.78, 12), graphiteMat);
    e1.position.set(-0.12, 0.42, 0);
    const e2 = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.78, 12), graphiteMat);
    e2.position.set(0.12, 0.42, 0);
    const capPos = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.07, 12), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
    capPos.position.set(-0.12, 0.82, 0);
    const capNeg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.07, 12), new THREE.MeshStandardMaterial({ color: 0x18181b }));
    capNeg.position.set(0.12, 0.82, 0);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.045, 0.06), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45 }));
    bridge.position.set(0, 0.84, 0);
    electrodePair.add(e1, e2, capPos, capNeg, bridge);
    electrodePair.visible = false;
    group.add(electrodePair);

    const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.70, 0.90), new THREE.MeshBasicMaterial({ visible: false }));
    hitMesh.position.y = 0.35;
    hitMesh.userData.objId = obj.id;
    group.add(hitMesh);

    return { group, hitMesh, height3d: 0.68, radius3d: 0.64, parts: { lcd, electrodePair } };
  }

  // ==================== 3. 精密多部件本生灯 + 编织石棉网三脚架 ====================

  function buildBurnerGroup(obj) {
    const group = new THREE.Group();
    const brushed = createBrushedMetalMap();
    const knurl = createKnurlBumpMap();
    const castBump = createCastIronBumpMap();

    const iron = new THREE.MeshStandardMaterial({ color: 0x20252e, roughness: 0.52, metalness: 0.78, bumpMap: castBump, bumpScale: 0.008 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd8a844, roughness: 0.22, metalness: 0.94, bumpMap: knurl, bumpScale: 0.009 });
    const smoothBrass = new THREE.MeshStandardMaterial({ color: 0xd8a844, roughness: 0.20, metalness: 0.94 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xc6d0dc, roughness: 0.18, metalness: 0.95, bumpMap: brushed, bumpScale: 0.004 });
    const heatBlued = new THREE.MeshStandardMaterial({ color: 0x7b89a6, roughness: 0.24, metalness: 0.94 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.85 });

    addContactAO(group, 0.45);

    // 阶梯式铸铁八角加重底座
    const baseBottom = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.36, 0.055, 8), iron);
    baseBottom.position.y = 0.028;
    baseBottom.castShadow = true;
    baseBottom.receiveShadow = true;
    group.add(baseBottom);
    const baseTop = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.06, 24), iron);
    baseTop.position.y = 0.085;
    baseTop.castShadow = true;
    group.add(baseTop);

    // 黄铜多节宝塔燃气进气嘴 + 弯曲黑色氯丁橡胶燃气管
    const inlet = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.26, 14), smoothBrass);
    inlet.rotation.z = Math.PI * 0.5;
    inlet.position.set(0.19, 0.135, 0);
    group.add(inlet);
    for (let i = 0; i < 3; i++) {
      const barb = new THREE.Mesh(new THREE.TorusGeometry(0.030, 0.006, 8, 14), smoothBrass);
      barb.rotation.y = Math.PI * 0.5;
      barb.position.set(0.24 + i * 0.028, 0.135, 0);
      group.add(barb);
    }
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.31, 0.135, 0),
      new THREE.Vector3(0.48, 0.11, -0.08),
      new THREE.Vector3(0.56, 0.035, -0.35),
      new THREE.Vector3(0.45, 0.035, -0.72)
    ]);
    const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 18, 0.032, 10, false), rubber);
    hose.castShadow = true;
    group.add(hose);

    // 滚花黄铜风门调节环 + 暗色进风槽口
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.094, 0.13, 28), brass);
    collar.position.y = 0.18;
    group.add(collar);
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.065, 0.048), new THREE.MeshBasicMaterial({ color: 0x090b0e }));
    vent.position.y = 0.18;
    group.add(vent);

    // 拉丝不锈钢灯管 + 顶部受热回火蓝钢稳焰喷口
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.44, 28), steel);
    barrel.position.y = 0.44;
    barrel.castShadow = true;
    group.add(barrel);
    const nozzleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.070, 0.062, 0.09, 28), heatBlued);
    nozzleTip.position.y = 0.70;
    group.add(nozzleTip);
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.010, 10, 28), heatBlued);
    crown.rotation.x = Math.PI * 0.5;
    crown.position.y = 0.745;
    group.add(crown);

    // 锻铁三脚架 + 真实镂空编织石棉网
    const tripod = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.024, 12, 36), iron);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 1.02;
    tripod.add(ring);
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + 0.5;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.018, 1.08, 10), iron);
      leg.position.set(Math.cos(ang) * 0.43, 0.51, Math.sin(ang) * 0.43);
      leg.rotation.z = Math.cos(ang) * 0.09;
      leg.rotation.x = -Math.sin(ang) * 0.09;
      leg.castShadow = true;
      tripod.add(leg);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.04, 10), rubber);
      foot.position.set(Math.cos(ang) * 0.48, 0.02, Math.sin(ang) * 0.48);
      tripod.add(foot);
    }
    const gauzeTex = createWireGauzeTextures();
    const gauzeMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 0.88),
      new THREE.MeshStandardMaterial({ map: gauzeTex, transparent: true, alphaTest: 0.15, roughness: 0.65, metalness: 0.45, side: THREE.DoubleSide })
    );
    gauzeMesh.rotation.x = -Math.PI * 0.5;
    gauzeMesh.position.y = 1.05;
    gauzeMesh.receiveShadow = true;
    tripod.add(gauzeMesh);
    tripod.visible = false;
    group.add(tripod);

    // 高亮 HDR 火焰（触发 UnrealBloom 光学泛光）
    const flameGroup = new THREE.Group();
    flameGroup.position.y = 0.75;
    const outerFlameMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.35, 0.72, 1.85), transparent: true, opacity: 0.74, blending: THREE.AdditiveBlending, depthWrite: false
    });
    const outerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.096, 0.50, 22), outerFlameMat);
    outerFlame.position.y = 0.25;
    flameGroup.add(outerFlame);

    const innerFlameMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 1.85, 2.2), transparent: true, opacity: 0.94, blending: THREE.AdditiveBlending, depthWrite: false
    });
    const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.26, 18), innerFlameMat);
    innerFlame.position.y = 0.13;
    flameGroup.add(innerFlame);

    const haloMat = new THREE.SpriteMaterial({
      map: createRadialSoftTex(1.0, 0.35, 0.38), color: 0x60a5fa, transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false
    });
    const haloSprite = new THREE.Sprite(haloMat);
    haloSprite.position.y = 0.26;
    haloSprite.scale.set(0.85, 1.05, 1);
    flameGroup.add(haloSprite);

    const flameLight = new THREE.PointLight(0x60a5fa, 0, 5.8, 1.7);
    flameLight.position.set(0, 0.38, 0);
    flameGroup.add(flameLight);
    flameGroup.visible = false;
    group.add(flameGroup);

    const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1.06, 12), new THREE.MeshBasicMaterial({ visible: false }));
    hitMesh.position.y = 0.53;
    hitMesh.userData.objId = obj.id;
    group.add(hitMesh);

    return {
      group, hitMesh, height3d: 1.06, radius3d: 0.44,
      parts: { flameGroup, outerFlame, outerFlameMat, innerFlame, haloMat, haloSprite, flameLight, tripod }
    };
  }

  // ==================== 4. 工业级磁力搅拌加热台 ====================

  function buildHotplateGroup(obj) {
    const group = new THREE.Group();
    addContactAO(group, 0.74);
    const { topMap, frontMap } = createHotplateTextures();
    const knurl = createKnurlBumpMap();
    const chassisMat = new THREE.MeshStandardMaterial({ color: 0xdce2ea, roughness: 0.30, metalness: 0.28 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.88 });

    // 主压铸铝机身 + 四只橡胶减震脚
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 1.08), chassisMat);
    body.position.set(0, 0.17, -0.02);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    for (const sx of [-0.50, 0.50]) {
      for (const sz of [-0.46, 0.46]) {
        const ft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.04, 12), rubber);
        ft.position.set(sx, 0.02, sz);
        group.add(ft);
      }
    }

    // 顶部白色微晶陶瓷加热盘（带十字定位标线与热红自发光）
    const plateMat = new THREE.MeshPhysicalMaterial({
      map: topMap, color: 0xffffff, emissive: 0x000000, emissiveIntensity: 0,
      roughness: 0.12, clearcoat: 0.95
    });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.055, 0.94), plateMat);
    plate.position.set(0, 0.34, -0.04);
    plate.castShadow = true;
    plate.receiveShadow = true;
    group.add(plate);

    // 倾斜前控制面板（带高清刻度丝印）
    const consolePanel = new THREE.Mesh(
      new THREE.PlaneGeometry(1.12, 0.24),
      new THREE.MeshStandardMaterial({ map: frontMap, roughness: 0.40, metalness: 0.2 })
    );
    consolePanel.position.set(0, 0.15, 0.545);
    consolePanel.rotation.x = -0.22;
    group.add(consolePanel);

    // 两个带白色指示线槽的精密滚花旋钮
    const makeKnob = (xPos) => {
      const k = new THREE.Group();
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062, 0.068, 0.065, 24),
        new THREE.MeshStandardMaterial({ color: 0x1e4fa3, roughness: 0.32, metalness: 0.25, bumpMap: knurl, bumpScale: 0.008 })
      );
      cap.rotation.x = Math.PI * 0.5;
      k.add(cap);
      const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.042, 0.012), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      pointer.position.set(0, 0.02, 0.032);
      k.add(pointer);
      k.position.set(xPos, 0.145, 0.575);
      k.rotation.x = -0.22;
      return k;
    };
    group.add(makeKnob(-0.36));
    group.add(makeKnob(0.36));

    const ledHeatMat = new THREE.MeshBasicMaterial({ color: 0x475569 });
    const ledHeat = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 12), ledHeatMat);
    ledHeat.position.set(-0.14, 0.13, 0.56);
    group.add(ledHeat);

    const ledStirMat = new THREE.MeshBasicMaterial({ color: 0x475569 });
    const ledStir = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 12), ledStirMat);
    ledStir.position.set(0.14, 0.13, 0.56);
    group.add(ledStir);

    const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.42, 1.18), new THREE.MeshBasicMaterial({ visible: false }));
    hitMesh.position.y = 0.21;
    hitMesh.userData.objId = obj.id;
    group.add(hitMesh);

    return { group, hitMesh, height3d: 0.37, radius3d: 0.62, parts: { plateMat, ledHeatMat, ledStirMat } };
  }

  // ==================== 5. 梅特勒风精密电子分析天平 ====================

  function buildBalanceGroup(obj) {
    const group = new THREE.Group();
    addContactAO(group, 0.76);
    const brushed = createBrushedMetalMap();
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe8edf4, roughness: 0.28, metalness: 0.18 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xd0dae6, roughness: 0.16, metalness: 0.95, bumpMap: brushed, bumpScale: 0.003 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.88 });

    // 主机身 + 后部垫高称重传感器台
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.22, 1.24), whiteMat);
    body.position.set(0, 0.14, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.07, 0.82), new THREE.MeshStandardMaterial({ color: 0x262e3a, roughness: 0.45 }));
    rearDeck.position.set(0, 0.265, -0.15);
    group.add(rearDeck);

    // 4 只可调水平旋脚
    for (const sx of [-0.52, 0.52]) {
      for (const sz of [-0.50, 0.50]) {
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 14), rubber);
        foot.position.set(sx, 0.02, sz);
        group.add(foot);
      }
    }

    // 拉丝不锈钢圆形称盘 + 透明亚克力环形防风罩
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.44, 0.04, 40), steel);
    pan.position.set(0, 0.33, -0.14);
    pan.castShadow = true;
    pan.receiveShadow = true;
    group.add(pan);
    const windRing = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.50, 0.12, 40, 1, true), createGlassMaterial({ opacity: 0.28 }));
    windRing.position.set(0, 0.36, -0.14);
    group.add(windRing);

    // 迷你绿色水平气泡仪
    const bubbleRim = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 8, 18), steel);
    bubbleRim.rotation.x = Math.PI * 0.5;
    bubbleRim.position.set(0.46, 0.255, 0.34);
    group.add(bubbleRim);
    const bubbleGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.015, 16), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    bubbleGlass.position.set(0.46, 0.252, 0.34);
    group.add(bubbleGlass);

    // 倾斜高精背光 LCD 显示屏 + 5 键薄膜按键条
    const lcd = createDynamicLCD(280, 92, '#0c1c13', '#4ade80');
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.21), new THREE.MeshBasicMaterial({ map: lcd.tex }));
    screen.position.set(0, 0.21, 0.628);
    screen.rotation.x = -0.26;
    group.add(screen);

    const keypad = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.13),
      new THREE.MeshStandardMaterial({ map: createBalanceKeypadTexture(), roughness: 0.35 })
    );
    keypad.position.set(0, 0.085, 0.642);
    keypad.rotation.x = -0.26;
    group.add(keypad);

    const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.42, 1.30), new THREE.MeshBasicMaterial({ visible: false }));
    hitMesh.position.y = 0.21;
    hitMesh.userData.objId = obj.id;
    group.add(hitMesh);

    return { group, hitMesh, height3d: 0.35, radius3d: 0.66, parts: { lcd } };
  }

  // ==================== 6. 双壁不锈钢冰水浴槽 + 18 颗晶莹冰块 ====================

  function buildIceBathGroup(obj) {
    const group = new THREE.Group();
    addContactAO(group, 0.74);
    const brushed = createBrushedMetalMap();
    const steel = new THREE.MeshStandardMaterial({ color: 0xc0cad6, roughness: 0.22, metalness: 0.94, bumpMap: brushed, bumpScale: 0.005, side: THREE.DoubleSide });

    const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.58, 0.44, 40, 1, true), steel);
    wall.position.y = 0.22;
    wall.castShadow = true;
    group.add(wall);

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.04, 40), steel);
    floor.position.y = 0.02;
    group.add(floor);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.026, 12, 40), steel);
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = 0.44;
    group.add(rim);

    // 两侧不锈钢提手
    for (const sx of [-1, 1]) {
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.016, 8, 16, Math.PI), steel);
      handle.position.set(sx * 0.65, 0.30, 0);
      handle.rotation.z = sx * -Math.PI * 0.5;
      group.add(handle);
    }

    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(0.63, 0.56, 0.34, 36),
      new THREE.MeshPhysicalMaterial({ color: 0x8cd8ff, roughness: 0.05, clearcoat: 1.0, transparent: true, opacity: 0.46, depthWrite: false })
    );
    water.position.y = 0.20;
    group.add(water);

    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0xeefaff, roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.80, envMapIntensity: 2.2
    });
    const cubes = [];
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + (i % 3) * 0.22;
      const dist = 0.30 + (i % 3) * 0.10;
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.105, 0.125), iceMat);
      cube.position.set(Math.cos(ang) * dist, 0.34, Math.sin(ang) * dist);
      cube.rotation.set(Math.random() * 0.6, Math.random() * 3, Math.random() * 0.6);
      group.add(cube);
      cubes.push(cube);
    }

    const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.62, 0.48, 12), new THREE.MeshBasicMaterial({ visible: false }));
    hitMesh.position.y = 0.24;
    hitMesh.userData.objId = obj.id;
    group.add(hitMesh);

    return { group, hitMesh, height3d: 0.46, radius3d: 0.68, parts: { cubes } };
  }

  // ==================== 7. 精密手持探头与检验工具 ====================

  function buildToolGroup(obj) {
    const group = new THREE.Group();
    const shape = obj.spec.shape;
    const parts = {};
    let h3 = 1.18;
    addContactAO(group, 0.24);

    if (shape === 'thermometer' || shape === 'phmeter' || shape === 'condmeter') {
      const isTemp = shape === 'thermometer';
      const isCond = shape === 'condmeter';
      const brushed = createBrushedMetalMap();
      const stemMat = new THREE.MeshStandardMaterial({
        color: isTemp ? 0xd2dce6 : 0x262e3a, metalness: isTemp ? 0.94 : 0.45, roughness: 0.20, bumpMap: brushed, bumpScale: 0.003
      });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.94, 16), stemMat);
      stem.position.y = 0.50;
      stem.castShadow = true;
      group.add(stem);

      if (isTemp) {
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.016, 0.10, 14), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.98, roughness: 0.1 }));
        tip.position.y = 0.05;
        group.add(tip);
      } else if (isCond) {
        for (const sx of [-0.022, 0.022]) {
          const pt = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.12, 0.03), new THREE.MeshStandardMaterial({ color: 0x1e2228, metalness: 0.6, roughness: 0.5 }));
          pt.position.set(sx, 0.06, 0);
          group.add(pt);
        }
      } else {
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 14), createGlassMaterial({ color: 0x38bdf8, opacity: 0.72 }));
        bulb.position.y = 0.045;
        group.add(bulb);
        const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.040, 0.11, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35, side: THREE.DoubleSide }));
        guard.position.y = 0.065;
        group.add(guard);
      }

      const gripCol = isTemp ? 0x9a3412 : isCond ? 0x0f766e : 0x1e3a8a;
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.30, 0.16), new THREE.MeshStandardMaterial({ color: gripCol, roughness: 0.75 }));
      grip.position.y = 1.09;
      grip.castShadow = true;
      group.add(grip);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.25, 0.175), new THREE.MeshStandardMaterial({ color: 0x1a202a, roughness: 0.35 }));
      head.position.y = 1.09;
      group.add(head);

      const lcd = createDynamicLCD(220, 84, '#0c141f', isTemp ? '#fb923c' : isCond ? '#34d399' : '#38bdf8');
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.19), new THREE.MeshBasicMaterial({ map: lcd.tex }));
      face.position.set(0, 1.09, 0.090);
      group.add(face);
      parts.lcd = lcd;
      h3 = 1.26;
    } else if (shape === 'micropipette') {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.58, 18), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.32 }));
      body.position.y = 0.78;
      group.add(body);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.12, 16), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 }));
      cap.position.y = 1.12;
      group.add(cap);
      const hook = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, 0.04), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 }));
      hook.position.set(0.08, 0.98, 0);
      group.add(hook);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.48, 16), createGlassMaterial({ color: 0xdbeeff, opacity: 0.45 }));
      tip.rotation.x = Math.PI;
      tip.position.y = 0.26;
      group.add(tip);
      const liqMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 });
      const liqMesh = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.28, 12), liqMat);
      liqMesh.rotation.x = Math.PI;
      liqMesh.position.y = 0.18;
      liqMesh.visible = false;
      group.add(liqMesh);
      parts.liqMesh = liqMesh; parts.liqMat = liqMat;
      h3 = 1.20;
    } else if (shape === 'washbottle') {
      const bottle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.74, 28),
        new THREE.MeshPhysicalMaterial({ color: 0xedf4fa, roughness: 0.42, transparent: true, opacity: 0.78 })
      );
      bottle.position.y = 0.37;
      bottle.castShadow = true;
      group.add(bottle);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 20), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 }));
      cap.position.y = 0.80;
      group.add(cap);
      const spoutCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.84, 0), new THREE.Vector3(0.02, 1.06, 0), new THREE.Vector3(0.24, 1.12, 0), new THREE.Vector3(0.36, 0.98, 0)
      ]);
      const spout = new THREE.Mesh(new THREE.TubeGeometry(spoutCurve, 16, 0.016, 8, false), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 }));
      group.add(spout);
      h3 = 1.15;
    } else if (shape === 'phpaper') {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.11, 28), new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.38 }));
      wheel.rotation.x = Math.PI * 0.5;
      wheel.position.y = 0.26;
      wheel.castShadow = true;
      group.add(wheel);
      const stripMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.8 });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.012), stripMat);
      strip.position.set(0.28, 0.14, 0);
      strip.rotation.z = -0.32;
      group.add(strip);
      parts.stripMat = stripMat;
      h3 = 0.52;
    } else if (shape === 'dropper') {
      const rubberMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.72 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.088, 20, 16), rubberMat);
      bulb.scale.set(1, 1.48, 1);
      bulb.position.y = 0.94;
      group.add(bulb);
      const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.072, 0.055, 20), new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.75 }));
      flange.position.y = 0.80;
      group.add(flange);

      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.015, 0.80, 20), createGlassMaterial());
      tube.position.y = 0.40;
      group.add(tube);

      const liqMat = new THREE.MeshPhysicalMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.68, roughness: 0.08 });
      const liqMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.013, 0.42, 16), liqMat);
      liqMesh.position.y = 0.24;
      liqMesh.visible = false;
      group.add(liqMesh);
      parts.liqMesh = liqMesh;
      parts.liqMat = liqMat;
      h3 = 1.08;
    } else if (shape === 'rod') {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.18, 20), createGlassMaterial());
      rod.position.y = 0.60;
      rod.rotation.z = 0.14;
      group.add(rod);
    } else if (shape === 'splint') {
      const woodTex = createWoodTexture([196, 152, 102]);
      const wood = new THREE.Mesh(
        new THREE.BoxGeometry(0.038, 1.08, 0.026),
        new THREE.MeshStandardMaterial({ map: woodTex, bumpMap: woodTex, bumpScale: 0.006, roughness: 0.84 })
      );
      wood.position.y = 0.58;
      wood.rotation.z = 0.18;
      wood.castShadow = true;
      group.add(wood);

      const charTip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.10, 12), new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.95 }));
      charTip.position.set(0.092, 0.09, 0);
      charTip.rotation.z = 0.18;
      group.add(charTip);

      const emberMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.85, 0.15) });
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 12), emberMat);
      ember.position.set(0.10, 0.055, 0);
      group.add(ember);

      const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.1, 0.25), transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.26, 14), flameMat);
      flame.position.set(0.10, 0.18, 0);
      flame.visible = false;
      group.add(flame);
      parts.ember = ember;
      parts.emberMat = emberMat;
      parts.flame = flame;
    } else if (shape === 'flamewire') {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.68, 18), createGlassMaterial());
      handle.position.y = 0.82;
      group.add(handle);
      const ptMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf2, metalness: 0.98, roughness: 0.12 });
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.008, 0.42, 10), ptMat);
      wire.position.y = 0.28;
      group.add(wire);
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.009, 10, 20), ptMat);
      loop.position.y = 0.05;
      group.add(loop);
      const beadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.30, emissive: 0x000000 });
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.030, 12, 12), beadMat);
      bead.position.y = 0.05;
      bead.visible = false;
      group.add(bead);
      parts.bead = bead;
      parts.beadMat = beadMat;
    }

    const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, h3, 10), new THREE.MeshBasicMaterial({ visible: false }));
    hitMesh.position.y = h3 * 0.5;
    hitMesh.userData.objId = obj.id;
    group.add(hitMesh);

    return { group, hitMesh, height3d: h3, radius3d: 0.26, parts };
  }

  function createEquipmentModel(obj) {
    const s = obj.spec.shape;
    if (['beaker', 'erlenmeyer', 'roundflask', 'threeneck', 'volumetric', 'testtube', 'cylinder', 'gasjar', 'reagentbottle', 'crystaldish', 'dish', 'crucible', 'mortar', 'flatflask', 'distillflask', 'iodineflask', 'weighingbottle', 'buchner', 'watchglass', 'petridish', 'kipps', 'soxhlet'].includes(s)) {
      return buildVesselGroup(obj);
    }
    if (ChemLab.Models3DExtra) {
      const extra = ChemLab.Models3DExtra.createExtraModel(obj);
      if (extra) return extra;
    }
    if (s === 'burette') return buildBuretteGroup(obj);
    if (s === 'sepfunnel') return buildSepFunnelGroup(obj);
    if (s === 'burner') return buildBurnerGroup(obj);
    if (s === 'alcohollamp') return buildAlcoholLampGroup(obj);
    if (s === 'hotplate') return buildHotplateGroup(obj);
    if (s === 'mantle') return buildMantleGroup(obj);
    if (s === 'icebath') return buildIceBathGroup(obj);
    if (s === 'centrifuge') return buildCentrifugeGroup(obj);
    if (s === 'dcpower') return buildDCPowerGroup(obj);
    if (s === 'balance') return buildBalanceGroup(obj);
    return buildToolGroup(obj);
  }

  // ==================== 实验室环境 + 实时台面倒影镜面 ====================

  function buildLabEnvironment(scene) {
    const envGroup = new THREE.Group();
    const { map: benchMap, roughMap: benchRough, bumpMap: benchBump } = createBenchTextures();
    const brushed = createBrushedMetalMap();

    // 1. 实时台面平面倒影镜面（置于微透明粗糙环氧台面表层之下，支持按画质档位开关）
    let mirror = null;
    if (THREE.Reflector) {
      mirror = new THREE.Reflector(new THREE.PlaneGeometry(13.6, 5.8), {
        clipBias: 0.003,
        textureWidth: 512,
        textureHeight: 512,
        color: 0x55606e
      });
      mirror.rotation.x = -Math.PI * 0.5;
      mirror.position.set(0, -0.002, 0.1);
      envGroup.add(mirror);
    }

    // 环氧树脂耐蚀台面表层（82% 不透明度 + 粗糙度变化，让下方真实倒影柔和透出）
    const topMat = new THREE.MeshStandardMaterial({
      map: benchMap, roughnessMap: benchRough, bumpMap: benchBump, bumpScale: 0.006,
      roughness: 0.38, metalness: 0.18,
      transparent: !!mirror,
      opacity: mirror ? 0.84 : 1.0
    });
    const benchTop = new THREE.Mesh(new THREE.BoxGeometry(14.0, 0.22, 6.2), topMat);
    benchTop.position.set(0, -0.11, 0.1);
    benchTop.receiveShadow = true;
    envGroup.add(benchTop);

    envGroup.userData = { mirror, benchTop, topMat };

    const edgeStrip = new THREE.Mesh(
      new THREE.BoxGeometry(14.0, 0.045, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x38414e, roughness: 0.32, metalness: 0.50 })
    );
    edgeStrip.position.set(0, -0.02, 3.21);
    envGroup.add(edgeStrip);

    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(13.6, 2.2, 5.7),
      new THREE.MeshStandardMaterial({ color: 0x4b3b2c, roughness: 0.68 })
    );
    cabinet.position.set(0, -1.32, 0.0);
    envGroup.add(cabinet);

    // 2. 深石板釉面砖墙 + 挡水沿
    const { map: tileMap, bumpMap: tileBump } = createLabTileTextures();
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 9),
      new THREE.MeshStandardMaterial({ map: tileMap, bumpMap: tileBump, bumpScale: 0.02, roughness: 0.30, metalness: 0.08 })
    );
    backWall.position.set(0, 3.4, -2.95);
    backWall.receiveShadow = true;
    envGroup.add(backWall);

    const backsplash = new THREE.Mesh(
      new THREE.BoxGeometry(14.0, 0.28, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x15191f, roughness: 0.45, metalness: 0.15 })
    );
    backsplash.position.set(0, 0.14, -2.86);
    backsplash.receiveShadow = true;
    envGroup.add(backsplash);

    // 3. 后方不锈钢壁挂试剂架（略微降低高度使瓶盖完整入镜）
    const shelfMetal = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.22, metalness: 0.90, bumpMap: brushed, bumpScale: 0.004 });
    const shelfBoard = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.06, 0.56), shelfMetal);
    shelfBoard.position.set(0, 2.15, -2.62);
    shelfBoard.castShadow = true;
    shelfBoard.receiveShadow = true;
    envGroup.add(shelfBoard);

    for (const bx of [-3.4, 0, 3.4]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.35, 0.48), shelfMetal);
      bracket.position.set(bx, 1.96, -2.68);
      envGroup.add(bracket);
    }

    const amberGlass = new THREE.MeshPhysicalMaterial({ color: 0x6b320c, roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.86 });
    const cobaltGlass = new THREE.MeshPhysicalMaterial({ color: 0x163878, roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.84 });
    const labelMat = new THREE.MeshStandardMaterial({ color: 0xeae6dc, roughness: 0.82 });
    const capBlue = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.38 });
    const capRed = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.38 });

    const bottleXs = [-3.6, -3.05, -2.5, -1.85, -1.3, 1.35, 1.9, 2.5, 3.1, 3.65];
    bottleXs.forEach((bx, idx) => {
      const h = 0.52 + (idx % 3) * 0.10;
      const r = 0.145 + (idx % 2) * 0.022;
      const g = new THREE.Group();
      const bodyMat = idx % 3 === 1 ? cobaltGlass : amberGlass;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), bodyMat);
      body.position.y = h * 0.5;
      body.castShadow = true;
      g.add(body);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.55, 0.13, 18), bodyMat);
      neck.position.y = h + 0.055;
      g.add(neck);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.09, 18), idx % 3 === 0 ? capRed : capBlue);
      cap.position.y = h + 0.13;
      g.add(cap);
      const lbl = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.004, r + 0.004, h * 0.44, 18, 1, true, -0.9, 1.8), labelMat);
      lbl.position.y = h * 0.46;
      g.add(lbl);
      g.position.set(bx, 2.18, -2.60 + (idx % 2) * 0.06);
      envGroup.add(g);
    });

    // 4. 角落拉丝镀铬燃气阀门与黄铜手轮
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd0d8e2, roughness: 0.16, metalness: 0.94, bumpMap: brushed, bumpScale: 0.003 });
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.48, 18), chrome);
    turret.position.set(4.35, 0.24, -2.25);
    turret.castShadow = true;
    envGroup.add(turret);
    const valveWheel = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 10, 18), new THREE.MeshStandardMaterial({ color: 0xd4a442, roughness: 0.26, metalness: 0.88 }));
    valveWheel.rotation.x = Math.PI * 0.5;
    valveWheel.position.set(4.35, 0.50, -2.25);
    envGroup.add(valveWheel);

    scene.add(envGroup);
    return envGroup;
  }

  /** 高动态对比度摄影棚环境反射贴图 */
  function createLabEnvMap(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0a0d12);

    const brightStrip1 = new THREE.Mesh(
      new THREE.BoxGeometry(11, 0.15, 1.3),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.8, 3.7, 3.6) })
    );
    brightStrip1.position.set(0, 6.2, 1.8);
    envScene.add(brightStrip1);

    const brightStrip2 = new THREE.Mesh(
      new THREE.BoxGeometry(11, 0.15, 1.1),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 2.9, 3.5) })
    );
    brightStrip2.position.set(0, 6.2, -3.2);
    envScene.add(brightStrip2);

    const leftRimBox = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 5.5),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.3, 3.6, 4.1), side: THREE.DoubleSide })
    );
    leftRimBox.position.set(-6.5, 2.6, 1.6);
    leftRimBox.rotation.y = Math.PI * 0.42;
    envScene.add(leftRimBox);

    const rightRimBox = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 5.0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.9, 2.6, 2.2), side: THREE.DoubleSide })
    );
    rightRimBox.position.set(6.5, 2.4, 1.2);
    rightRimBox.rotation.y = -Math.PI * 0.42;
    envScene.add(rightRimBox);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshBasicMaterial({ color: 0x161a20, side: THREE.DoubleSide })
    );
    floor.rotation.x = -Math.PI * 0.5;
    floor.position.y = -3;
    envScene.add(floor);

    const rt = pmrem.fromScene(envScene, 0.03);
    pmrem.dispose();
    return rt.texture;
  }

  ChemLab.Models3D = {
    createEquipmentModel,
    buildLabEnvironment,
    createLabEnvMap,
    createSmokeTexture: () => createRadialSoftTex(0.88, 0.45, 0.42),
    createGlowTexture: () => createRadialSoftTex(1.0, 0.35, 0.38),
    _helpers: {
      createGlassMaterial,
      createDynamicLCD,
      addContactAO,
      createBrushedMetalMap,
      createKnurlBumpMap,
      createCastIronBumpMap,
      createWoodTexture,
      createRadialSoftTex
    }
  };
})(window);
