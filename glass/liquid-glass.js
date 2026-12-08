/**
 * Liquid Glass 移动端零依赖光学与交互引擎
 * - WebGL2 凸透镜实时边缘折射 + RGB 微色散 + 菲涅尔高光（限定在手机视口容器内渲染）
 * - DPR 封顶 1.5，静止 1.2s 自动停帧（0% 静止 GPU），切后台停帧
 * - 液态透镜 Tabs（支持横向可滚动分段器 + 底部悬浮 Tab Bar）
 * - 指针/触摸镜面高光追踪
 * - 完整降级：不支持 WebGL2 / prefers-reduced-motion / lite 档位自动休眠 WebGL2
 */
(function (global) {
  'use strict';

  const VERT_SRC = `#version 300 es
  in vec2 a_pos;
  out vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }`;

  const FRAG_SRC = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  out vec4 outColor;

  uniform vec2 u_res;
  uniform float u_time;
  uniform float u_light;
  uniform vec2 u_ptr;
  uniform float u_scroll;
  uniform int u_lensCount;
  uniform vec4 u_lenses[6]; // x, y (container-relative px), w, h (px)

  float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  vec3 sampleBackdrop(vec2 uv) {
    vec2 p = uv - 0.5;
    p.x *= u_res.x / max(u_res.y, 1.0);
    float s = u_scroll * 0.00055;
    float t = u_time * 0.24;

    vec2 c1 = vec2(sin(t * 0.7) * 0.24 - 0.14, cos(t * 0.5) * 0.22 - 0.28 + mod(s, 0.45) - 0.2);
    vec2 c2 = vec2(cos(t * 0.6) * 0.26 + 0.18, sin(t * 0.65) * 0.25 + 0.24 - mod(s * 0.7, 0.4) + 0.15);
    vec2 c3 = (u_ptr - 0.5) * vec2(u_res.x / max(u_res.y, 1.0), 1.0) * 0.6;

    float g1 = exp(-dot(p - c1, p - c1) * 4.8);
    float g2 = exp(-dot(p - c2, p - c2) * 5.2);
    float g3 = exp(-dot(p - c3, p - c3) * 6.5);

    if (u_light > 0.5) {
      vec3 base = vec3(0.949, 0.949, 0.969);
      base += vec3(-0.045, 0.005, 0.032) * g1 * 0.75; // 清透冰蓝微光
      base += vec3(0.038, -0.015, 0.018) * g2 * 0.6;  // 柔粉暖光
      base += vec3(-0.020, 0.015, 0.035) * g3 * 0.5;
      return clamp(base, 0.0, 1.0);
    } else {
      vec3 base = vec3(0.008, 0.009, 0.016);
      base += vec3(0.05, 0.14, 0.34) * g1 * 0.62;
      base += vec3(0.18, 0.07, 0.24) * g2 * 0.46;
      base += vec3(0.06, 0.16, 0.30) * g3 * 0.38;
      return clamp(base, 0.0, 1.0);
    }
  }

  void main() {
    vec2 fragPx = vec2(v_uv.x * u_res.x, (1.0 - v_uv.y) * u_res.y);
    vec2 refractOffset = vec2(0.0);
    float rimGlow = 0.0;

    for (int i = 0; i < 6; i++) {
      if (i >= u_lensCount) break;
      vec4 L = u_lenses[i];
      vec2 center = L.xy + L.zw * 0.5;
      vec2 halfSize = L.zw * 0.5;
      float radius = min(min(halfSize.x, halfSize.y), 28.0);

      vec2 rel = fragPx - center;
      float d = sdRoundBox(rel, halfSize, radius);

      if (d < 2.5) {
        float edgeBand = smoothstep(-24.0, 0.0, d);
        vec2 normal = normalize(rel / max(halfSize, vec2(1.0)) + vec2(1e-4));
        refractOffset -= normal * edgeBand * 0.048;
        rimGlow += smoothstep(-5.0, 0.0, d) * (1.0 - smoothstep(0.0, 2.2, d));
      }
    }

    vec3 col;
    if (length(refractOffset) > 0.0001) {
      float r = sampleBackdrop(v_uv + refractOffset * 1.16).r;
      float g = sampleBackdrop(v_uv + refractOffset * 1.00).g;
      float b = sampleBackdrop(v_uv + refractOffset * 0.84).b;
      col = vec3(r, g, b);
    } else {
      col = sampleBackdrop(v_uv);
    }

    col += rimGlow * (u_light > 0.5 ? vec3(0.18, 0.20, 0.24) : vec3(0.14, 0.18, 0.30));
    outColor = vec4(col, 1.0);
  }`;

  const state = {
    tier: 'flagship',
    initialized: false,
    reducedMotion: false,
    host: null,
    canvas: null,
    gl: null,
    prog: null,
    uniforms: {},
    rafId: 0,
    lastActiveAt: 0,
    startTime: performance.now(),
    pointer: { x: 0.5, y: 0.32 },
    scrollY: 0,
    lensRects: [],
    lensDirty: true,
    tabGroups: new Set(),
  };

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function setupWebGL() {
    if (state.gl || state.reducedMotion || !state.host) return Boolean(state.gl);
    const canvas = document.createElement('canvas');
    canvas.className = 'lg-webgl-canvas';
    canvas.setAttribute('aria-hidden', 'true');

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (!gl) return false;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return false;

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;

    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    state.host.prepend(canvas);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      state.gl = null;
      setTier('lite');
    });
    state.canvas = canvas;
    state.gl = gl;
    state.prog = prog;
    state.uniforms = {
      res: gl.getUniformLocation(prog, 'u_res'),
      time: gl.getUniformLocation(prog, 'u_time'),
      light: gl.getUniformLocation(prog, 'u_light'),
      ptr: gl.getUniformLocation(prog, 'u_ptr'),
      scroll: gl.getUniformLocation(prog, 'u_scroll'),
      lensCount: gl.getUniformLocation(prog, 'u_lensCount'),
      lenses: gl.getUniformLocation(prog, 'u_lenses[0]'),
    };
    resizeCanvas();
    return true;
  }

  function resizeCanvas() {
    if (!state.canvas || !state.gl || !state.host) return;
    const rect = state.host.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));
    if (state.canvas.width !== w || state.canvas.height !== h) {
      state.canvas.width = w;
      state.canvas.height = h;
      state.gl.viewport(0, 0, w, h);
    }
    state.lensDirty = true;
  }

  function collectLensRects() {
    if (!state.host) return;
    const hRect = state.host.getBoundingClientRect();
    const nodes = state.host.querySelectorAll('[data-lg-lens]');
    const rects = [];
    for (let i = 0; i < nodes.length && rects.length < 24; i++) {
      const el = nodes[i];
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.08) continue;
      if (el.offsetParent === null && cs.position !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 12 || r.height < 12) continue;
      if (r.bottom < hRect.top || r.top > hRect.bottom) continue;
      rects.push(r.left - hRect.left, r.top - hRect.top, r.width, r.height);
    }
    state.lensRects = rects;
    state.lensDirty = false;
  }

  const scaledLensesBuf = new Float32Array(24);

  function renderFrame(now) {
    state.rafId = 0;
    if (state.tier !== 'flagship' || !state.gl || !state.host || document.hidden || state.reducedMotion) return;

    if (state.lensDirty) collectLensRects();

    const gl = state.gl;
    const hRect = state.host.getBoundingClientRect();
    const dpr = state.canvas.width / Math.max(hRect.width, 1);
    const isLight = !document.body.classList.contains('theme-dark');

    gl.useProgram(state.prog);
    gl.uniform2f(state.uniforms.res, state.canvas.width, state.canvas.height);
    gl.uniform1f(state.uniforms.time, (now - state.startTime) * 0.001);
    gl.uniform1f(state.uniforms.light, isLight ? 1.0 : 0.0);
    gl.uniform2f(state.uniforms.ptr, state.pointer.x, 1.0 - state.pointer.y);
    gl.uniform1f(state.uniforms.scroll, state.scrollY);

    const count = Math.floor(state.lensRects.length / 4);
    gl.uniform1i(state.uniforms.lensCount, count);
    if (count > 0) {
      scaledLensesBuf.fill(0);
      for (let i = 0; i < state.lensRects.length; i++) {
        scaledLensesBuf[i] = state.lensRects[i] * dpr;
      }
      gl.uniform4fv(state.uniforms.lenses, scaledLensesBuf);
    }

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (now - state.lastActiveAt < 1200) {
      state.rafId = requestAnimationFrame(renderFrame);
    }
  }

  function wakeRenderer(dirtyLenses = false) {
    if (dirtyLenses) state.lensDirty = true;
    if (state.tier !== 'flagship' || !state.gl || document.hidden || state.reducedMotion) return;
    state.lastActiveAt = performance.now();
    if (!state.rafId) {
      state.rafId = requestAnimationFrame(renderFrame);
    }
  }

  // ─── 液态透镜 Tabs 滑块定位（兼容横向滚动容器） ────────────
  function syncTabGroup(container) {
    if (!container) return;
    let indicator = container.querySelector(':scope > .lg-tab-indicator');
    if (!indicator) {
      indicator = document.createElement('span');
      indicator.className = 'lg-tab-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      container.prepend(indicator);
    }
    const active = container.querySelector('.lg-tab.active');
    if (!active) {
      indicator.style.width = '0px';
      return;
    }
    const offsetLeft = active.offsetLeft - 3;
    indicator.style.width = `${active.offsetWidth}px`;
    indicator.style.transform = `translate3d(${Math.max(0, offsetLeft)}px, 0, 0)`;
    wakeRenderer(true);
  }

  function bindTabs(root = document) {
    root.querySelectorAll('.lg-tabs').forEach((group) => {
      if (!state.tabGroups.has(group)) {
        state.tabGroups.add(group);
        group.addEventListener('click', () => requestAnimationFrame(() => syncTabGroup(group)));
        if (typeof ResizeObserver !== 'undefined') {
          new ResizeObserver(() => syncTabGroup(group)).observe(group);
        }
      }
      syncTabGroup(group);
    });
  }

  let ptrRaf = 0;
  function bindGlobalEvents() {
    window.addEventListener(
      'pointermove',
      (e) => {
        if (state.host) {
          const r = state.host.getBoundingClientRect();
          state.pointer.x = Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(r.width, 1)));
          state.pointer.y = Math.min(1, Math.max(0, (e.clientY - r.top) / Math.max(r.height, 1)));
        }
        wakeRenderer(false);

        if (ptrRaf) return;
        const target = e.target && e.target.closest ? e.target.closest('[data-lg-specular]') : null;
        if (!target) return;
        const cx = e.clientX;
        const cy = e.clientY;
        ptrRaf = requestAnimationFrame(() => {
          ptrRaf = 0;
          const r = target.getBoundingClientRect();
          target.style.setProperty('--lg-mx', `${Math.round(cx - r.left)}px`);
          target.style.setProperty('--lg-my', `${Math.round(cy - r.top)}px`);
        });
      },
      { passive: true }
    );

    window.addEventListener('resize', () => {
      resizeCanvas();
      state.tabGroups.forEach(syncTabGroup);
      wakeRenderer(true);
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) wakeRenderer(true);
    });
  }

  function notifyScroll(scrollTop) {
    state.scrollY = scrollTop || 0;
    wakeRenderer(true);
  }

  function setTier(nextTier) {
    const wantFlagship = nextTier === 'flagship' && !state.reducedMotion;
    if (wantFlagship) {
      const ok = setupWebGL();
      state.tier = ok ? 'flagship' : 'lite';
    } else {
      state.tier = 'lite';
    }
    document.body.classList.toggle('lg-tier-flagship', state.tier === 'flagship');
    document.body.classList.toggle('lg-tier-lite', state.tier === 'lite');
    if (state.tier === 'flagship') {
      resizeCanvas();
      wakeRenderer(true);
    } else if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
    return state.tier;
  }

  function init(options = {}) {
    state.host = options.host || document.body;
    const mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    state.reducedMotion = Boolean(mq && mq.matches);
    if (mq && mq.addEventListener) {
      mq.addEventListener('change', (e) => {
        state.reducedMotion = e.matches;
        setTier(state.reducedMotion ? 'lite' : state.tier);
      });
    }
    if (!state.initialized) {
      state.initialized = true;
      bindGlobalEvents();
    }
    if (typeof ResizeObserver !== 'undefined' && state.host) {
      new ResizeObserver(() => {
        resizeCanvas();
        state.tabGroups.forEach(syncTabGroup);
      }).observe(state.host);
    }
    bindTabs();
    return setTier(options.tier || 'flagship');
  }

  global.LiquidGlass = {
    init,
    setTier,
    getTier: () => state.tier,
    syncTabs: () => state.tabGroups.forEach(syncTabGroup),
    syncTabGroup,
    bindTabs,
    notifyScroll,
    wake: () => wakeRenderer(true),
  };
})(window);
