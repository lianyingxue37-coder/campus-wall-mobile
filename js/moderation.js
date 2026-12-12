/**
 * 纸飞机校园墙内容安审模块（敏感词过滤 + 频率防刷 + 举报原因）
 * 本地演示模式与 Supabase 联机模式共用
 */
(function (global) {
  'use strict';

  const BLOCK_RULES = [
    {
      label: '涉嫌灰产/诈骗引流',
      pattern: /(刷单|兼职日结|裸贷|套现|赌博|菠菜|外围|办证|代考|替考|卖答案|枪手|色情网站|加微[信vV]\s*[a-zA-Z0-9_-]{5,})/i,
    },
    {
      label: '人身攻击或侮辱性词汇',
      pattern: /(滚蛋|傻逼|智障|废物|去死吧|全家死|草泥马|操你妈|妈的逼)/i,
    },
    {
      label: '疑似泄露他人敏感隐私（身份证号）',
      pattern: /\b[1-9]\d{5}(19|20)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/,
    },
  ];

  const REPORT_REASONS = [
    { id: 'spam', label: '广告引流 / 刷屏' },
    { id: 'abuse', label: '人身攻击 / 引战引骂' },
    { id: 'fraud', label: '虚假失物 / 闲置诈骗' },
    { id: 'privacy', label: '泄露他人隐私信息' },
  ];

  const rateTimestamps = {};
  let customWords = [];

  function setCustomWords(words) {
    if (!Array.isArray(words)) {
      customWords = [];
      return;
    }
    customWords = words
      .map((w) => String(w || '').trim())
      .filter((w) => w.length >= 1 && w.length <= 32);
  }

  const CONTENT_LIMIT = 800;
  function checkContent(text) {
    const clean = String(text || '').trim();
    if (!clean) {
      return { ok: false, reason: '内容不能为空' };
    }
    if (clean.length > CONTENT_LIMIT) {
      return { ok: false, reason: `单条内容请控制在 ${CONTENT_LIMIT} 字以内` };
    }
    for (const rule of BLOCK_RULES) {
      if (rule.pattern.test(clean)) {
        return { ok: false, reason: `未通过社区规范检查：${rule.label}` };
      }
    }
    const lower = clean.toLowerCase();
    for (const word of customWords) {
      if (lower.includes(word.toLowerCase())) {
        return { ok: false, reason: '未通过校园内容规范检查，请修改后再发布' };
      }
    }
    return { ok: true };
  }

  function checkRateLimit(actionKey, cooldownMs = 4000) {
    const now = Date.now();
    const last = rateTimestamps[actionKey] || 0;
    if (now - last < cooldownMs) {
      const waitSec = Math.ceil((cooldownMs - (now - last)) / 1000);
      return { ok: false, reason: `操作太快啦，请 ${waitSec} 秒后再试` };
    }
    rateTimestamps[actionKey] = now;
    return { ok: true };
  }

  /**
   * 手机相册/拍照图片客户端自动压缩（最大边 1200px，JPEG 0.82，兼顾高清与低流量）
   */
  function compressImageFile(file, maxEdge = 1200, quality = 0.82) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('请选择有效的图片文件'));
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        reject(new Error('原图超过 15MB，请选择更小的图片'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('无法解析该图片格式'));
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxEdge || h > maxEdge) {
            if (w >= h) {
              h = Math.round((h * maxEdge) / w);
              w = maxEdge;
            } else {
              w = Math.round((w * maxEdge) / h);
              h = maxEdge;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          canvas.toBlob(
            (blob) => {
              resolve({
                dataUrl,
                blob,
                width: w,
                height: h,
                sizeKB: blob ? Math.round(blob.size / 1024) : Math.round((dataUrl.length * 0.75) / 1024),
              });
            },
            'image/jpeg',
            quality
          );
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * 自定义头像居中正方形裁剪压缩（256×256，JPEG 0.86，约 15–30KB，清晰秒加载）
   */
  function compressAvatarFile(file, size = 256, quality = 0.86) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('请选择有效的图片文件作为头像'));
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        reject(new Error('原图超过 15MB，请选择更小的图片'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('读取头像失败'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('无法解析该图片格式'));
        img.onload = () => {
          const nw = img.naturalWidth || img.width;
          const nh = img.naturalHeight || img.height;
          const side = Math.min(nw, nh);
          const sx = Math.floor((nw - side) / 2);
          const sy = Math.floor((nh - side) / 2);
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          canvas.toBlob(
            (blob) => {
              resolve({
                dataUrl,
                blob,
                sizeKB: blob ? Math.round(blob.size / 1024) : Math.round((dataUrl.length * 0.75) / 1024),
              });
            },
            'image/jpeg',
            quality
          );
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  global.CampusModeration = {
    CONTENT_LIMIT,
    REPORT_REASONS,
    setCustomWords,
    checkContent,
    checkRateLimit,
    compressImageFile,
    compressAvatarFile,
  };
})(window);
