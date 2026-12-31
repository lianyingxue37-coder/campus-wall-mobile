/**
 * ChemBench 3D · 启动入口、主仿真循环与移动端生命周期管理
 */
(function (global) {
  'use strict';

  const ChemLab = (global.ChemLab = global.ChemLab || {});

  window.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('labCanvas');
    const engine = new ChemLab.LabEngine();
    const renderer = new ChemLab.LabRenderer3D(canvas, engine);
    const ui = new ChemLab.LabUI(engine, renderer);
    const campusWall = ChemLab.CampusWallManager ? new ChemLab.CampusWallManager(engine, renderer, ui) : null;

    // 初始 3D 实验室台面：预置蓝色硫酸铜烧杯、氢氧化钠烧杯、紫色高锰酸钾锥形瓶与点亮的本生灯，居中完整入镜
    const b1 = engine.createObject('beaker_250', -1.55, 0, 0.25);
    engine.addReagent(b1, 'CuSO4', 110, 'mL', 1.0);

    const b2 = engine.createObject('beaker_250', -0.45, 0, 0.25);
    engine.addReagent(b2, 'NaOH', 95, 'mL', 2.0);

    const b3 = engine.createObject('erlenmeyer_250', 0.65, 0, -0.15);
    engine.addReagent(b3, 'KMnO4', 85, 'mL', 0.2);

    const burner = engine.createObject('bunsen_burner', 1.65, 0, 0.25);
    burner.powerOn = true;
    burner.heatLevel = 0.65;

    engine.particles = [];
    engine.selectedId = b1.id;
    ui.refreshInspector(true);
    ui.rebuildFloatingControls();

    const onResize = () => {
      renderer.resize();
      ui.update3DOverlays();
    };
    window.addEventListener('resize', onResize);

    // 主 3D 渲染与化学仿真循环（支持前后台自动休眠/唤醒，防止移动端发烫耗电）
    let rafId = 0;
    let disposed = false;
    let hiddenPaused = false;
    let hostPaused = false;
    let lastTime = performance.now();
    let uiTimer = 0;
    let tableTimer = 0;
    let challengeTimer = 0;

    function stopLoop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function startLoop() {
      if (disposed || hiddenPaused || hostPaused || rafId) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(loop);
    }

    function loop(now) {
      rafId = 0;
      if (disposed || hiddenPaused || hostPaused) return;

      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      engine.step(dt);
      renderer.render(now / 1000);
      ui.update3DOverlays();

      uiTimer += dt;
      tableTimer += dt;
      challengeTimer += dt;
      if (uiTimer >= 0.14) {
        uiTimer = 0;
        const needTable = tableTimer >= 0.48;
        if (needTable) tableTimer = 0;
        ui.refreshInspector(needTable);
      }
      if (challengeTimer >= 1.2 && campusWall) {
        challengeTimer = 0;
        campusWall.checkChallenges();
      }

      rafId = requestAnimationFrame(loop);
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        hiddenPaused = true;
        stopLoop();
      } else {
        hiddenPaused = false;
        startLoop();
      }
    };
    const onPageHide = () => {
      hiddenPaused = true;
      stopLoop();
    };
    const onPageShow = () => {
      hiddenPaused = false;
      startLoop();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);

    function dispose() {
      if (disposed) return;
      disposed = true;
      stopLoop();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      if (campusWall && typeof campusWall.dispose === 'function') campusWall.dispose();
      renderer.dispose();
    }

    function pauseView(paused) {
      hostPaused = paused;
      if (paused) stopLoop();
      else startLoop();
    }
    ChemLab.instance = { engine, renderer, ui, campusWall, dispose, pauseView };

    startLoop();
  });
})(window);
