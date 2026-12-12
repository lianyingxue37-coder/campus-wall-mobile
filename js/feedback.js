/**
 * 纸飞机校园墙（子华 × 三彩）· 声学微音效与分级触感震动引擎（零外部音频依赖）
 * - 纯 Web Audio API 物理包络合成（0 KB 下载、0 延迟、100% 离线可用）
 * - 支持 3 种克制高级音色主题：液态水滴（droplet）/ 温润木琴（marimba）/ 极简轻敲（minimal）
 * - 支持 3 档震动强度（light / medium / strong）与 3 档音量（soft / normal / crisp）
 * - 自动遵循浏览器手势解锁策略，支持设置中心实时开关与试听/试震
 */
(function (global) {
  'use strict';

  const AudioCtx = global.AudioContext || global.webkitAudioContext;
  let ctx = null;

  const state = {
    hapticEnabled: true,
    hapticLevel: 'medium', // 'light' | 'medium' | 'strong'
    soundEnabled: true,
    soundTheme: 'droplet', // 'droplet' | 'marimba' | 'minimal'
    soundVolume: 'normal', // 'soft' | 'normal' | 'crisp'
  };

  const HAPTIC_SCALE = { light: 0.62, medium: 1.0, strong: 1.55 };
  const VOLUME_GAIN = { soft: 0.065, normal: 0.125, crisp: 0.2 };

  // 各场景基础震动模式（毫秒）
  const HAPTIC_PATTERNS = {
    tap: [7],
    switch: [9],
    back: [7],
    refresh: [12],
    like: [14, 28, 10],
    send: [10, 26, 16],
    notify: [16, 42, 20],
    warn: [20, 38, 20],
    lift: [12],
  };

  // 原生 App（安卓 APK、iOS IPA）用 @capacitor/haptics 的系统触感（iPhone 是 Taptic Engine），按苹果的三类用法对应：
  // 轻点 / 浮起用 impact，发送成功和提醒用 notification。插件由原生外壳注入到 Capacitor.Plugins，网页包里不用再引脚本；
  // 网页版和没有这个插件的旧安装包退回 navigator.vibrate（网页版 iPhone 不支持，没有震动）。
  const NATIVE_HAPTICS = {
    tap: ['impact', 'LIGHT'],
    switch: ['impact', 'LIGHT'],
    back: ['impact', 'LIGHT'],
    refresh: ['impact', 'MEDIUM'],
    lift: ['impact', 'MEDIUM'],
    like: ['impact', 'MEDIUM'],
    send: ['notification', 'SUCCESS'],
    notify: ['notification', 'SUCCESS'],
    warn: ['notification', 'WARNING'],
  };
  const IMPACT_STEPS = ['LIGHT', 'MEDIUM', 'HEAVY'];

  function nativeHaptics() {
    const cap = global.Capacitor;
    if (!cap || typeof cap.isNativePlatform !== 'function' || !cap.isNativePlatform()) return null;
    return (cap.Plugins && cap.Plugins.Haptics) || null;
  }

  function playNativeHaptic(plugin, type) {
    const [kind, value] = NATIVE_HAPTICS[type] || NATIVE_HAPTICS.tap;
    try {
      if (kind === 'notification') {
        Promise.resolve(plugin.notification({ type: value })).catch(() => {});
        return;
      }
      const shift = state.hapticLevel === 'strong' ? 1 : state.hapticLevel === 'light' ? -1 : 0;
      const idx = Math.min(2, Math.max(0, IMPACT_STEPS.indexOf(value) + shift));
      Promise.resolve(plugin.impact({ style: IMPACT_STEPS[idx] })).catch(() => {});
    } catch {}
  }

  function ensureContext() {
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  // 首次用户交互静默解锁音频上下文（兼容 iOS Safari / Android WebView）
  function unlockOnce() {
    ensureContext();
    global.removeEventListener('pointerdown', unlockOnce, true);
    global.removeEventListener('touchstart', unlockOnce, true);
  }
  if (typeof global.addEventListener === 'function') {
    global.addEventListener('pointerdown', unlockOnce, true);
    global.addEventListener('touchstart', unlockOnce, true);
  }

  function configure(partial) {
    if (!partial || typeof partial !== 'object') return;
    if (typeof partial.hapticEnabled === 'boolean') state.hapticEnabled = partial.hapticEnabled;
    if (partial.hapticLevel && HAPTIC_SCALE[partial.hapticLevel]) state.hapticLevel = partial.hapticLevel;
    if (typeof partial.soundEnabled === 'boolean') state.soundEnabled = partial.soundEnabled;
    if (partial.soundTheme && ['droplet', 'marimba', 'minimal'].includes(partial.soundTheme)) {
      state.soundTheme = partial.soundTheme;
    }
    if (partial.soundVolume && VOLUME_GAIN[partial.soundVolume]) state.soundVolume = partial.soundVolume;
  }

  function vibrate(type = 'tap', force = false) {
    if (!force && !state.hapticEnabled) return;
    const plugin = nativeHaptics();
    if (plugin) {
      playNativeHaptic(plugin, type);
      return;
    }
    if (!navigator || typeof navigator.vibrate !== 'function') return;
    const base = HAPTIC_PATTERNS[type] || HAPTIC_PATTERNS.tap;
    const scale = HAPTIC_SCALE[state.hapticLevel] || 1;
    const scaled = base.map((ms, idx) => (idx % 2 === 0 ? Math.max(4, Math.round(ms * scale)) : ms));
    try {
      navigator.vibrate(scaled);
    } catch {}
  }

  function scheduleTone(ac, { freqStart, freqEnd, duration, delay = 0, wave = 'sine', peak = 0.12 }) {
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    // 平滑声学包络（极速起音 + 自然指数衰减，彻底无爆音杂音）
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, peak), now + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playSound(type = 'tap', force = false) {
    if (!force && !state.soundEnabled) return;
    const ac = ensureContext();
    if (!ac) return;
    const vol = VOLUME_GAIN[state.soundVolume] || 0.12;
    const theme = state.soundTheme;
    const waveMain = theme === 'marimba' ? 'triangle' : 'sine';
    const pitchMul = theme === 'marimba' ? 0.86 : theme === 'minimal' ? 1.12 : 1.0;

    if (type === 'tap') {
      scheduleTone(ac, {
        freqStart: 640 * pitchMul,
        freqEnd: 480 * pitchMul,
        duration: theme === 'minimal' ? 0.026 : 0.036,
        wave: waveMain,
        peak: vol * 0.48,
      });
      return;
    }

    if (type === 'switch') {
      scheduleTone(ac, {
        freqStart: 520 * pitchMul,
        freqEnd: 740 * pitchMul,
        duration: 0.045,
        wave: waveMain,
        peak: vol * 0.62,
      });
      return;
    }

    if (type === 'back') {
      scheduleTone(ac, {
        freqStart: 420 * pitchMul,
        freqEnd: 270 * pitchMul,
        duration: 0.055,
        wave: 'sine',
        peak: vol * 0.52,
      });
      return;
    }

    if (type === 'refresh') {
      scheduleTone(ac, {
        freqStart: 580 * pitchMul,
        freqEnd: 880 * pitchMul,
        duration: 0.07,
        wave: waveMain,
        peak: vol * 0.72,
      });
      return;
    }

    if (type === 'like') {
      // 清脆液态水滴上扬双音
      scheduleTone(ac, {
        freqStart: 523.25 * pitchMul,
        freqEnd: 783.99 * pitchMul,
        duration: 0.085,
        wave: waveMain,
        peak: vol * 0.85,
      });
      scheduleTone(ac, {
        freqStart: 987.77 * pitchMul,
        freqEnd: 1174.66 * pitchMul,
        duration: 0.11,
        delay: 0.052,
        wave: 'sine',
        peak: vol * 0.65,
      });
      return;
    }

    if (type === 'send') {
      // 纸飞机轻盈起飞双音和弦
      scheduleTone(ac, {
        freqStart: 587.33 * pitchMul,
        freqEnd: 880 * pitchMul,
        duration: 0.08,
        wave: waveMain,
        peak: vol * 0.8,
      });
      scheduleTone(ac, {
        freqStart: 880 * pitchMul,
        freqEnd: 1318.5 * pitchMul,
        duration: 0.13,
        delay: 0.06,
        wave: 'sine',
        peak: vol * 0.75,
      });
      return;
    }

    if (type === 'notify') {
      // 温润清亮三和弦叮咚
      scheduleTone(ac, {
        freqStart: 783.99 * pitchMul,
        freqEnd: 783.99 * pitchMul,
        duration: 0.11,
        wave: waveMain,
        peak: vol * 0.82,
      });
      scheduleTone(ac, {
        freqStart: 1046.5 * pitchMul,
        freqEnd: 1046.5 * pitchMul,
        duration: 0.18,
        delay: 0.075,
        wave: 'sine',
        peak: vol * 0.86,
      });
      return;
    }

    if (type === 'warn') {
      scheduleTone(ac, {
        freqStart: 310,
        freqEnd: 260,
        duration: 0.08,
        wave: 'triangle',
        peak: vol * 0.72,
      });
      scheduleTone(ac, {
        freqStart: 250,
        freqEnd: 210,
        duration: 0.1,
        delay: 0.09,
        wave: 'triangle',
        peak: vol * 0.65,
      });
    }
  }

  function play(type = 'tap', opts = {}) {
    if (opts.haptic !== false) vibrate(type, Boolean(opts.forceHaptic));
    if (opts.sound !== false) playSound(type, Boolean(opts.forceSound));
  }

  global.CampusFeedback = {
    configure,
    play,
    vibrate,
    playSound,
    getState: () => ({ ...state }),
  };
})(window);
