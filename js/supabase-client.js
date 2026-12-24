/**
 * 纸飞机校园墙（子华 × 三彩）· 内置云端服务客户端（Supabase Auth / Postgres REST / Storage）
 * - 零外部 SDK 依赖，直接内置连接，不向前端用户暴露配置表单
 * - 支持真实个人账号注册/登录/登出/资料持久化、实时帖子/评论/点赞/投票/拼车/举报与真图上传
 */
(function (global) {
  'use strict';

  const SESSION_KEY = 'campus_wall_auth_session_v2';
  const PROFILE_CACHE_KEY = 'campus_wall_profile_cache_v2';

  const EDGEONE_PROXY = 'https://campus-wall-mobile.edgeone.dev/api/sb';
  const CF_PROXY_FALLBACK = 'https://campus-wall-mobile.pages.dev/api/sb';
  const PRIVATE_MEDIA_TTL_SECONDS = 3600;
  const PRIVATE_MEDIA_RENEW_MS = 120000;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let activeRouteIdx = 0;
  let privateMediaScope;

  function buildRoutes(cfg) {
    const directUrl = (cfg.supabaseUrl || '').trim().replace(/\/+$/, '');
    const host = (global.location && global.location.hostname) || '';
    const isEdgeOne = Boolean(cfg.edgeProxy !== false && /\.edgeone\.(dev|app|site|cool)$/i.test(host));
    const isCfPages = Boolean(cfg.edgeProxy !== false && /\.pages\.dev$/i.test(host));
    const originProxy = `${global.location ? global.location.origin : ''}/api/sb`;

    let list;
    if (isEdgeOne) {
      // 仅在海外/梯子打开 EdgeOne 域名时同源优先，仍自动兜底东京直连与 CF
      list = [originProxy, directUrl, CF_PROXY_FALLBACK];
    } else if (isCfPages) {
      // 实测国内无梯子网络下东京直连仅 1.4s、Cloudflare 同源反代 200 OK（EdgeOne 国际免费域会对大陆 IP 返回 401）
      list = [directUrl, originProxy];
    } else {
      // Android APK / 手机浏览器 / GitHub Pages / 桌面管理后台：东京直连优先 + Cloudflare 反代兜底，彻底消除大陆 401
      list = [directUrl, CF_PROXY_FALLBACK];
    }
    return Array.from(new Set(list.filter(Boolean)));
  }

  function getConfig() {
    const cfg = global.CAMPUS_BACKEND_CONFIG || {};
    const directUrl = (cfg.supabaseUrl || '').trim().replace(/\/+$/, '');
    const anonKey = (cfg.supabaseAnonKey || '').trim();
    const routes = buildRoutes(cfg);
    const idx = Math.min(activeRouteIdx, Math.max(0, routes.length - 1));
    const url = routes[idx] || directUrl;
    return {
      url,
      routes,
      primaryUrl: routes[0] || directUrl,
      fallbackUrl: routes[1] || '',
      directUrl,
      anonKey,
      useEdgeProxy: url !== directUrl,
      enabled: Boolean(directUrl && anonKey),
    };
  }

  function resetRoutes() {
    activeRouteIdx = 0;
  }

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('online', resetRoutes);
  }

  function getSession() {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      return s && s.access_token ? s : null;
    } catch {
      return null;
    }
  }

  function setSession(session) {
    if (session?.user?.id !== getSession()?.user?.id) privateMediaScope = null;
    if (!session || !session.access_token) {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(PROFILE_CACHE_KEY);
      return;
    }
    // 记下本机收到登录信息的时间，按有效时长算过期，不受手机时钟快慢影响
    const stamped = session.expires_in && !session.obtained_at ? { ...session, obtained_at: Date.now() } : session;
    localStorage.setItem(SESSION_KEY, JSON.stringify(stamped));
  }
  function tokenMsLeft(sess) {
    if (!sess || !sess.access_token) return Infinity;
    if (sess.obtained_at && sess.expires_in) return sess.obtained_at + sess.expires_in * 1000 - Date.now();
    if (sess.expires_at) return sess.expires_at * 1000 - Date.now();
    return Infinity;
  }
  // 登录信息快过期时提前换新：剩 5 分钟内在后台换，已经过期（剩不到 30 秒）才让这次请求等一等。
  // 以前要等服务器回 401 才续期，过期后的第一次点赞要多走两趟网络。
  async function keepTokenFresh(endpoint) {
    if (endpoint.startsWith('/auth/v1/')) return;
    const left = tokenMsLeft(getSession());
    if (left > 5 * 60 * 1000) return;
    const pending = refreshSession();
    if (left < 30 * 1000) await pending;
  }

  function getCachedProfile() {
    try {
      return JSON.parse(localStorage.getItem(PROFILE_CACHE_KEY) || 'null');
    } catch {
      return null;
    }
  }

  function setCachedProfile(profile) {
    if (!profile) {
      localStorage.removeItem(PROFILE_CACHE_KEY);
      return;
    }
    localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
  }

  function authHeaders(extra = {}) {
    const cfg = getConfig();
    const sess = getSession();
    return Object.assign(
      {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${(sess && sess.access_token) || cfg.anonKey}`,
      },
      extra
    );
  }

  const PHONE_DOMAIN = '@phone.qingyou.app';

  function normalizeAccount(rawInput, channel) {
    const val = String(rawInput || '').trim();
    const isPhone = channel === 'phone' || /^1[3-9]\d{9}$/.test(val);
    if (isPhone) {
      const digits = val.replace(/\D/g, '');
      if (!/^1[3-9]\d{9}$/.test(digits)) {
        throw new Error('请输入正确的 11 位中国大陆手机号');
      }
      return {
        channel: 'phone',
        authEmail: `u${digits}${PHONE_DOMAIN}`,
        displayAccount: digits,
        maskedAccount: `${digits.slice(0, 3)}****${digits.slice(-4)}`,
      };
    }
    const lower = val.toLowerCase();
    if (!lower || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower)) {
      throw new Error('请输入有效的邮箱地址');
    }
    return {
      channel: 'email',
      authEmail: lower,
      displayAccount: lower,
      maskedAccount: lower,
    };
  }

  function formatDisplayAccount(raw) {
    const s = String(raw || '').trim();
    const m = s.match(/^u(1[3-9]\d{9})@phone\.qingyou\.app$/i);
    if (m) return `${m[1].slice(0, 3)}****${m[1].slice(-4)}`;
    if (/^1[3-9]\d{9}$/.test(s)) return `${s.slice(0, 3)}****${s.slice(-4)}`;
    return s;
  }

  function friendlyAuthError(msg) {
    const m = String(msg || '');
    if (/invalid login credentials/i.test(m)) return '账号或密码不正确，请检查后重试';
    if (/user already registered/i.test(m)) return '该手机号/邮箱已注册，请直接切换登录';
    if (/password should be at least/i.test(m)) return '密码长度至少需要 6 位';
    if (/rate limit/i.test(m)) return '操作过于频繁，请稍后再试';
    return m || '验证失败，请稍后重试';
  }

  async function fetchWithTimeout(fullUrl, init, ms = 6000) {
    if (typeof AbortController === 'undefined') return fetch(fullUrl, init);
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), ms);
    try {
      return await fetch(fullUrl, { ...init, signal: ctrl.signal });
    } finally {
      clearTimeout(tid);
    }
  }

  let refreshInFlight = null;

  // 只有登录服务明确说 refresh_token 作废了（改了密码、在别处退出、过期）才算登录失效。
  // 断网、超时、5xx、加速线路自己返回的 401 拦截页都不算，免得一次网络问题就把人踢下线。
  async function isDeadRefreshToken(res) {
    if (res.status !== 400 && res.status !== 401 && res.status !== 403) return false;
    let body = null;
    try {
      body = await res.json();
    } catch {
      return false;
    }
    if (!body || typeof body !== 'object') return false;
    const code = String(body.error_code || '');
    const text = String(body.msg || body.error_description || body.message || '');
    return (
      body.error === 'invalid_grant' ||
      /^(refresh_token_not_found|refresh_token_already_used|session_not_found|session_expired|user_not_found|user_banned)$/.test(code) ||
      /invalid refresh token/i.test(text)
    );
  }

  async function refreshSession() {
    if (refreshInFlight) return refreshInFlight;
    const sess = getSession();
    if (!sess || !sess.refresh_token) return null;
    const cfg = getConfig();
    if (!cfg.enabled) return null;

    refreshInFlight = (async () => {
      try {
        const res = await fetchWithTimeout(
          `${cfg.url}/auth/v1/token?grant_type=refresh_token`,
          {
            method: 'POST',
            headers: {
              apikey: cfg.anonKey,
              Authorization: `Bearer ${cfg.anonKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ refresh_token: sess.refresh_token }),
          },
          8000
        );
        if (!res.ok) {
          if (await isDeadRefreshToken(res)) {
            // 别的标签页可能刚用同一个 refresh_token 续期成功，本地已经是新的登录信息了
            const latest = getSession();
            if (latest && latest.refresh_token && latest.refresh_token !== sess.refresh_token) return latest;
            setSession(null);
            if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
              global.dispatchEvent(new global.CustomEvent('campus-auth-expired'));
            }
          }
          return null;
        }
        const data = await res.json();
        if (data && data.access_token) {
          setSession(data);
          return data;
        }
        return null;
      } catch {
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();

    return refreshInFlight;
  }

  // 仅有进度回调的图片写入走 XHR。沿用原有线路、鉴权和超时，POST 不自动重放。
  function sendImageWithProgress(url, init, timeout, progress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(init.method, url);
      xhr.timeout = timeout;
      for (const [key, value] of Object.entries(init.headers)) xhr.setRequestHeader(key, value);
      if (xhr.upload) xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) progress(event.loaded, event.total);
      };
      xhr.onload = () => resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        headers: new Headers({ 'content-type': xhr.getResponseHeader('content-type') || '' }),
      });
      xhr.onerror = () => reject(new Error('图片上传中断，请检查网络'));
      xhr.ontimeout = () => reject(new Error('图片上传超时'));
      xhr.onabort = () => reject(new Error('已停止上传图片'));
      xhr.send(init.body);
    });
  }

  async function fetchAcrossRoutes(endpoint, init, retrySafe = !init.method || ['GET', 'HEAD'].includes(init.method), uploadProgress) {
    const cfg = getConfig();
    const routes = cfg.routes.length ? cfg.routes : [cfg.directUrl];
    let lastErr = null;
    const attempts = retrySafe ? routes.length : 1;
    for (let step = 0; step < attempts; step++) {
      const idx = (activeRouteIdx + step) % routes.length;
      const base = routes[idx];
      const timeoutMs = step < attempts - 1 ? 4200 : 12000;
      try {
        const res = uploadProgress && typeof XMLHttpRequest !== 'undefined'
          ? await sendImageWithProgress(`${base}${endpoint}`, init, timeoutMs, uploadProgress)
          : await fetchWithTimeout(`${base}${endpoint}`, init, timeoutMs);
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        const isProxyGeoBlock = base !== cfg.directUrl && (res.status === 401 || res.status === 403) && ct.includes('text/html');
        // 502/503/504 边缘故障或边缘节点地区限制 HTML 401 时，自动切下一通道，绝不卡死用户
        if ((res.status === 502 || res.status === 503 || res.status === 504 || isProxyGeoBlock) && step < attempts - 1) {
          lastErr = new Error(`HTTP ${res.status}`);
          continue;
        }
        activeRouteIdx = idx;
        return res;
      } catch (netErr) {
        lastErr = netErr;
      }
    }
    throw lastErr || new Error('网络连接失败，请稍后重试');
  }

  async function requestJson(endpoint, options = {}, _retriedAuth = false) {
    const cfg = getConfig();
    if (!cfg.enabled) throw new Error('云端服务未配置');
    const { retrySafe, expectedUid, ...requestOptions } = options;
    if (!_retriedAuth) await keepTokenFresh(endpoint);
    // 续期会让出执行权。绑定、用卡等操作不能借到另一个标签页刚登录的账号。
    if (expectedUid !== undefined && (!expectedUid || getSession()?.user?.id !== expectedUid)) {
      throw new Error('登录账号已变更，请刷新后再试');
    }
    const init = {
      ...requestOptions,
      headers: authHeaders(options.headers || {}),
    };
    const res = await fetchAcrossRoutes(endpoint, init, retrySafe);
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    // 自动无感续期：若 401 且本地有 refresh_token，自动刷新 JWT 并重放原请求一次
    if (res.status === 401 && !_retriedAuth && !endpoint.startsWith('/auth/v1/token')) {
      const refreshed = await refreshSession();
      if (refreshed && refreshed.access_token) {
        return requestJson(endpoint, options, true);
      }
    }
    if (!res.ok) {
      const msg = (data && (data.msg || data.message || data.error_description || data.error)) || `HTTP ${res.status}`;
      const error = new Error(friendlyAuthError(msg));
      error.status = res.status;
      // PostgREST 的错误码，比如 PGRST202 = 数据库里没有这个函数（迁移还没执行）
      error.code = (data && typeof data === 'object' && data.code) || '';
      throw error;
    }
    return data;
  }

  // 公开邀请页只用匿名凭据。即使浏览器已登录，也不续期或转发那个账号的会话。
  async function previewInvitation(code) {
    const { enabled, anonKey } = getConfig();
    if (!enabled) throw new Error('云端服务未配置');
    const res = await fetchAcrossRoutes('/rest/v1/rpc/campus_invite_preview', {
      method: 'POST',
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_code: code }),
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
    }, true);
    if (!res.ok) throw new Error('暂时无法读取邀请');
    return res.json();
  }

  function rpc(name, payload = {}, retrySafe = true, expectedUid) {
    return requestJson(`/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      retrySafe,
      expectedUid,
    });
  }

  function mutationId() {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }

  async function createOnce(table, payload) {
    const rows = await requestJson(`/rest/v1/${table}?on_conflict=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify(payload),
      retrySafe: true,
    });
    if (rows && rows[0]) return rows[0];
    const existing = await requestJson(`/rest/v1/${table}?id=eq.${encodeURIComponent(payload.id)}&limit=1`);
    if (!existing || !existing[0]) throw new Error('无法确认云端写入');
    return existing[0];
  }

  async function changePassword(newPassword) {
    const pw = String(newPassword || '').trim();
    if (pw.length < 6) throw new Error('新密码长度至少需要 6 位');
    const sess = getSession();
    if (!sess || !sess.access_token) throw new Error('请先登录校园账号');
    return requestJson('/auth/v1/user', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pw }),
    });
  }

  async function fetchProfile(userId) {
    if (!userId) return null;
    const rows = await rpc('campus_my_profile');
    const p = Array.isArray(rows) ? rows[0] : null;
    if (p) setCachedProfile(p);
    return p;
  }

  async function upsertProfile(profile) {
    const cached = getCachedProfile();
    if (cached && profile.id === cached.id) profile = { ...cached, ...profile };
    const payload = {
      nickname: (profile.nickname || '校园同学').trim().slice(0, 24),
      college: (profile.college || '子华×三彩同学').trim().slice(0, 32),
      avatar_bg: profile.avatar_bg || '#007AFF',
      avatar_url: String(profile.avatar_url || '').trim(),
      anon_alias: profile.anon_alias || '纸飞机折痕 #409',
      bio: String(profile.bio || '').trim().slice(0, 80),
      equipped_title: String(profile.equipped_title || '').trim(),
    };
    const rows = await rpc('campus_save_profile', { p_profile: payload });
    const saved = Array.isArray(rows) ? rows[0] : payload;
    setCachedProfile(saved);
    return saved;
  }

  async function touchPresence() {
    const sess = getSession();
    if (!sess || !sess.user || !sess.user.id) return;
    try {
      await requestJson(`/rest/v1/campus_profiles?id=eq.${encodeURIComponent(sess.user.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ last_seen_at: new Date().toISOString() }),
      });
    } catch {}
  }

  async function fetchProfiles(limit = 80) {
    const rows = await requestJson(
      `/rest/v1/campus_profiles?select=id,nickname,college,avatar_bg,avatar_url,entitlements,equipped_title,ai_expires_at,bio,last_seen_at,created_at&order=last_seen_at.desc.nullslast&limit=${limit}`
    );
    return Array.isArray(rows) ? rows : [];
  }

  // 私信里出现、但不在最近活跃 80 人里的同学：按编号补拉资料，免得名字显示成「校园同学」
  async function fetchProfilesByIds(ids = []) {
    const list = Array.from(new Set(ids.map(String))).filter((id) => UUID_RE.test(id)).slice(0, 50);
    if (!list.length) return [];
    const rows = await requestJson(
      `/rest/v1/campus_profiles?select=id,nickname,college,avatar_bg,avatar_url,entitlements,equipped_title,ai_expires_at,bio,last_seen_at,created_at&id=in.(${list.join(',')})`
    );
    return Array.isArray(rows) ? rows : [];
  }

  async function searchProfiles(query = '', limit = 30) {
    const q = String(query || '').trim().replace(/[,()*]/g, '');
    if (!q) return fetchProfiles(limit);
    const enc = encodeURIComponent(`*${q}*`);
    const rows = await requestJson(
      `/rest/v1/campus_profiles?select=id,nickname,college,avatar_bg,avatar_url,entitlements,equipped_title,ai_expires_at,bio,last_seen_at&or=(nickname.ilike.${enc},college.ilike.${enc},bio.ilike.${enc})&order=last_seen_at.desc.nullslast&limit=${limit}`
    );
    return Array.isArray(rows) ? rows : [];
  }

  async function fetchFriendships() {
    const sess = getSession();
    if (!sess || !sess.user) return [];
    const uid = encodeURIComponent(sess.user.id);
    const rows = await requestJson(
      `/rest/v1/campus_friendships?or=(requester_id.eq.${uid},addressee_id.eq.${uid})&order=updated_at.desc&limit=200`
    );
    return Array.isArray(rows) ? rows : [];
  }

  async function sendFriendRequest(targetUserId, remark = '') {
    return rpc('campus_request_friend', { p_user: targetUserId, p_remark: remark });
  }

  async function respondFriendRequest(friendshipId, accept = true) {
    return rpc('campus_respond_friend', { p_id: friendshipId, p_accept: accept });
  }

  async function fetchBlocks() {
    if (!getSession()?.user) return [];
    return requestJson('/rest/v1/campus_blocks?select=blocked_id');
  }

  function setBlock(userId, enabled, expectedUid = getSession()?.user?.id) {
    return rpc('campus_set_block', { p_user: userId, p_enabled: enabled }, true, expectedUid);
  }

  async function fetchFishStatus() {
    const flags = await rpc('campus_fish_status');
    return {
      mentions: flags?.mentions === true,
      proactive: flags?.proactive === true,
      waitSeconds: Math.max(60, Math.min(3600, Number(flags?.wait_seconds) || 600)),
      subscriberOnly: flags?.subscriber_only === true,
      hasEntitlement: flags?.has_entitlement !== false,
      canUse: flags?.can_use !== false,
      remainingTokens: Number(flags?.remaining_tokens || 0),
    };
  }

  // 订阅 / 体验卡用户在评论区 @蓝色大肥鱼 后即时唤醒边缘助答（复用登录态与账本密钥，不传任何不受信任文本）
  async function wakeCommunityFish(retriedAuth = false) {
    const cfg = getConfig();
    const sess = getSession();
    if (!sess || !sess.access_token || !cfg.anonKey) return null;
    const endpoints = buildAiEndpoints().map((u) => u.replace(/\/api\/ai\/chat$/, '/api/ai/community'));
    let res = null;
    for (let i = 0; i < endpoints.length; i++) {
      try {
        const r = await fetch(endpoints[i], {
          method: 'POST',
          headers: {
            apikey: cfg.anonKey,
            Authorization: `Bearer ${sess.access_token}`,
            'Content-Type': 'application/json',
            'x-campus-wakeup': '1',
          },
          body: '{}',
        });
        const rct = (r.headers.get('content-type') || '').toLowerCase();
        const isGeoBlock = (r.status === 401 || r.status === 403) && rct.includes('text/html');
        if ((r.status === 502 || r.status === 503 || r.status === 504 || isGeoBlock) && i < endpoints.length - 1) {
          res = r;
          continue;
        }
        res = r;
        break;
      } catch {}
    }
    if (!res) return null;
    if (res.status === 401 && !retriedAuth) {
      const refreshed = await refreshSession();
      if (refreshed && refreshed.access_token) return wakeCommunityFish(true);
    }
    try {
      return await res.json();
    } catch {
      return null;
    }
  }

  async function fetchMilestoneNotice() {
    try {
      const rows = await requestJson('/rest/v1/campus_settings?key=eq.milestone_notice&select=value&limit=1', { auth: false });
      return rows && rows[0] && rows[0].value ? rows[0].value : null;
    } catch {
      return null;
    }
  }

  async function removeFriendship(friendshipId) {
    await requestJson(`/rest/v1/campus_friendships?id=eq.${encodeURIComponent(friendshipId)}`, {
      method: 'DELETE',
    });
  }

  async function fetchMessages(limit = 260) {
    const sess = getSession();
    if (!sess || !sess.user) return [];
    const uid = encodeURIComponent(sess.user.id);
    const rows = await requestJson(
      `/rest/v1/campus_messages?or=(sender_id.eq.${uid},receiver_id.eq.${uid})&order=created_at.desc,id.desc&limit=${limit}`
    );
    return Array.isArray(rows) ? rows.reverse() : [];
  }

  // 只取编号和已读状态（每条约 50 字节，整条约 350 字节），用来判断私信有没有变化；顺序和 fetchMessages 一样从旧到新
  async function fetchMessageMarks(limit = 260) {
    const sess = getSession();
    if (!sess || !sess.user) return [];
    const uid = encodeURIComponent(sess.user.id);
    const rows = await requestJson(
      `/rest/v1/campus_messages?select=id,is_read&or=(sender_id.eq.${uid},receiver_id.eq.${uid})&order=created_at.desc,id.desc&limit=${limit}`
    );
    return Array.isArray(rows) ? rows.reverse() : [];
  }

  async function sendMessage({ id = mutationId(), receiverId, content, msgType = 'text', contextBadge = '', postId = '' }) {
    const sess = getSession();
    if (!sess || !sess.user) throw new Error('请先登录校园账号');
    const text = String(content || '').trim().slice(0, 600);
    if (!text) throw new Error('消息不能为空');
    return createOnce('campus_messages', {
        id,
        sender_id: sess.user.id,
        receiver_id: receiverId,
        content: text,
        msg_type: msgType,
        context_badge: String(contextBadge || '').slice(0, 80),
        post_id: String(postId || '').slice(0, 64),
    });
  }

  async function markMessagesRead(senderId) {
    const sess = getSession();
    if (!sess || !sess.user || !senderId) return;
    try {
      await requestJson(
        `/rest/v1/campus_messages?sender_id=eq.${encodeURIComponent(senderId)}&receiver_id=eq.${encodeURIComponent(sess.user.id)}&is_read=eq.false`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_read: true }),
        }
      );
    } catch {}
  }

  async function signUp({ email, account, channel, password, nickname, college, anonAlias }) {
    const norm = normalizeAccount(account || email, channel);
    const defaultNick = norm.channel === 'phone' ? `同学${norm.displayAccount.slice(-4)}` : norm.displayAccount.split('@')[0];
    const data = await requestJson('/auth/v1/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: norm.authEmail,
        password,
        data: { nickname: nickname || defaultNick, college: college || '本校同学', contact: norm.displayAccount, channel: norm.channel },
      }),
    });
    if (data && data.access_token) {
      setSession(data);
      const userId = data.user && data.user.id;
      if (userId) {
        const colors = ['#007AFF', '#34C759', '#5856D6', '#FF9500', '#FF2D55', '#AF52DE'];
        const avatarBg = colors[Math.floor(Math.random() * colors.length)];
        const profilePayload = {
          id: userId,
          email: norm.displayAccount,
          nickname: nickname || defaultNick,
          college: college || '本校同学',
          avatar_bg: avatarBg,
          anon_alias: anonAlias || '三教晚风 #409',
        };
        // 先本地落盘秒开，后台静默写入资料表（注册从 2 次串行往返降为 1 次）
        setCachedProfile(profilePayload);
        upsertProfile(profilePayload).catch(() => {});
      }
    }
    return data;
  }

  async function signIn(accountOrEmail, password, channel) {
    const norm = normalizeAccount(accountOrEmail, channel);
    const data = await requestJson('/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: norm.authEmail, password }),
    });
    if (data && data.access_token) {
      setSession(data);
      const userId = data.user && data.user.id;
      if (userId) {
        const meta = (data.user && data.user.user_metadata) || {};
        const fallbackNick = norm.channel === 'phone' ? `同学${norm.displayAccount.slice(-4)}` : norm.displayAccount.split('@')[0];
        setCachedProfile({
          id: userId,
          email: norm.displayAccount,
          nickname: meta.nickname || fallbackNick,
          college: meta.college || '本校同学',
          avatar_bg: '#007AFF',
          anon_alias: global.CampusData ? global.CampusData.pickAnonAlias() : '三教晚风 #409',
        });
        // 后台静默同步最新完整资料，登录零额外阻塞
        fetchProfile(userId).catch(() => {});
      }
    }
    return data;
  }

  function signOut() {
    setSession(null);
  }

  async function fetchPosts() {
    const rows = await rpc('campus_feed');
    if (!Array.isArray(rows)) return [];
    const mediaRows = await resolvePostMedia(rows);
    return mediaRows.map(mapFeedRow);
  }

  // 数据库还没执行对应迁移：PostgREST 回 404 + PGRST202（个别代理只给 404 不带错误码）。
  // 只有这种情况才回退旧做法，别的错误照常报给用户。
  function isMissingRpc(error) {
    return Boolean(error) && error.status === 404 && (!error.code || error.code === 'PGRST202');
  }

  // 动态分页、搜索、个人足迹（supabase/community_discovery_migration.sql 的 campus_feed_page）。
  // before 是上一页最后一帖的 { at: 原始 created_at 字符串, id }；返回条数少于 limit 就到底了。
  // scope：all、mine、saved、liked、reported、commented（除 all 以外要登录）。
  async function fetchFeedPage({ scope = 'all', query = '', limit = 30, before = null } = {}) {
    const payload = { p_limit: limit, p_scope: scope };
    if (query) payload.p_query = query;
    if (before && before.at && before.id) {
      payload.p_before_at = before.at;
      payload.p_before_id = before.id;
    }
    const rows = await rpc('campus_feed_page', payload, true, scope === 'all' ? undefined : getSession()?.user?.id);
    if (!Array.isArray(rows)) return [];
    const mediaRows = await resolvePostMedia(rows);
    return mediaRows.map(mapFeedRow);
  }

  // 单帖直达：已删除、审核中、没权限看或不存在都返回 null
  async function fetchPostById(postId) {
    const row = await rpc('campus_post_by_id', { p_post: postId });
    if (!row || typeof row !== 'object' || Array.isArray(row) || !row.id) return null;
    const [mediaRow] = await resolvePostMedia([row]);
    return mapFeedRow(mediaRow);
  }

  // 收藏存在账号里。传希望达到的状态，原样重试安全；返回 { id, bookmarked }
  function setBookmark(postId, enabled) {
    return rpc('campus_set_bookmark', { p_post: postId, p_enabled: Boolean(enabled) }, true, getSession()?.user?.id);
  }

  // 本周热榜：服务端按热度排好、带同样的匿名遮罩（supabase/hot_posts_migration.sql），顺序原样保留
  async function fetchHotPosts({ category = null, school = null, days = 7 } = {}) {
    const rows = await rpc('campus_hot_posts', { p_category: category, p_school: school, p_days: days });
    if (!Array.isArray(rows)) return [];
    const mediaRows = await resolvePostMedia(rows);
    return mediaRows.map(mapFeedRow);
  }

  function mapFeedRow(r) {
    return {
      id: r.id,
      type: r.type || 'study',
      authorId: r.author_id || 'cloud_user',
      author: r.author_name || '校园同学',
      college: r.college || '本校同学',
      avatarBg: r.avatar_bg || '#007AFF',
      avatarText: r.avatar_text || '校',
      isAnonymous: Boolean(r.is_anonymous),
      createdAt: new Date(r.created_at).getTime() || Date.now(),
      content: r.content || '',
      tags: Array.isArray(r.tags) ? r.tags : [],
      media: Array.isArray(r.media_urls) ? r.media_urls : [],
      meta: r.meta || {},
      likes: Number(r.likes_count || 0),
      liked: Boolean(r.liked),
      // 执行动态分页迁移后服务端会带上本人的 bookmarked；没带（旧库）就由调用方沿用本机记录
      bookmarked: Boolean(r.bookmarked),
      bookmarkKnown: typeof r.bookmarked === 'boolean',
      // 翻页游标要用服务端原始时间字符串（带微秒），换成毫秒会漏帖或重复
      createdAtRaw: typeof r.created_at === 'string' ? r.created_at : '',
      comments: Array.isArray(r.campus_comments)
        ? r.campus_comments
            .slice()
            .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
            .map((c) => ({
              id: c.id,
              authorId: c.author_id || '',
              author: c.author_name || '同学',
              createdAt: Date.parse(c.created_at) || 0,
              isAnonymous: Boolean(c.is_anonymous),
              time: global.CampusData ? global.CampusData.formatRelativeTime(new Date(c.created_at).getTime()) : '刚刚',
              text: c.content || '',
              likes: Number(c.likes_count || 0),
              liked: Boolean(c.liked),
              isAi: c.is_ai === true,
              aiReplyTo: c.is_ai === true ? c.ai_reply_to || '' : '',
              parentId: c.parent_id || '',
              replyTo: c.reply_to || '',
              mentionUids: Array.isArray(c.mention_uids) ? c.mention_uids : [],
            }))
        : [],
    };
  }

  async function resolvePostMedia(rows) {
    const paths = [...new Set(rows.flatMap((r) => r.media_urls || [])
      .filter((url) => typeof url === 'string' && url.startsWith('private:'))
      .map((url) => url.slice(8)))];
    if (!paths.length) return rows;
    const base = `${getConfig().directUrl}/storage/v1`;
    const uid = getSession()?.user?.id;
    if (privateMediaScope?.uid !== uid || privateMediaScope?.base !== base) {
      privateMediaScope = { uid, base, entries: new Map(), pending: new Map() };
    }
    const scope = privateMediaScope;
    const now = Date.now();
    for (const [path, entry] of scope.entries) {
      if (entry.expiresAt <= now) scope.entries.delete(path);
    }
    const needsSigning = paths.filter((path) =>
      !scope.pending.has(path) && (scope.entries.get(path)?.expiresAt || 0) - now <= PRIVATE_MEDIA_RENEW_MS);
    if (needsSigning.length) {
      const batch = requestJson('/storage/v1/object/sign/campus-private-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: needsSigning, expiresIn: PRIVATE_MEDIA_TTL_SECONDS }),
        retrySafe: true,
      }).then((signed) => {
        if (scope !== privateMediaScope || !Array.isArray(signed)) return;
        for (const row of signed) {
          if (typeof row.signedURL === 'string' && row.signedURL.startsWith('/object/sign/campus-private-media/')) {
            scope.entries.set(row.path, { url: base + row.signedURL, expiresAt: now + PRIVATE_MEDIA_TTL_SECONDS * 1000 });
          } else if (/not found|permission|unauthorized|forbidden|denied/i.test(row.error || '')) {
            scope.entries.delete(row.path);
          }
        }
      }).catch((error) => {
        if (error.status === 401 || error.status === 403) {
          needsSigning.forEach((path) => scope.entries.delete(path));
        }
      }).finally(() => {
        needsSigning.forEach((path) => scope.pending.delete(path));
      });
      needsSigning.forEach((path) => scope.pending.set(path, batch));
    }
    await Promise.all(new Set(paths.map((path) => scope.pending.get(path))));
    const validScope = scope === privateMediaScope && uid === getSession()?.user?.id;
    const resolvedAt = Date.now();
    return rows.map((row) => ({
      ...row,
      media_urls: (row.media_urls || []).filter((url) => typeof url === 'string')
        .map((url) => {
          if (!url.startsWith('private:')) return url;
          const entry = validScope && scope.entries.get(url.slice(8));
          return entry && entry.expiresAt > resolvedAt ? entry.url : null;
        }).filter(Boolean),
    }));
  }

  async function uploadPrivatePostImage(blob, postId, fileId, onProgress) {
    const path = `${postId}/${fileId}.jpg`;
    const response = await fetchAcrossRoutes(`/storage/v1/object/campus-private-media/${path}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }),
      body: blob,
    }, false, onProgress);
    if (!response.ok && response.status !== 409) throw new Error('私有图片上传失败');
    return `private:${path}`;
  }

  // 私信图片：传到私有桶 chat/<我的 uid>/<消息编号>.jpg。409 说明上次已经传上了（重试）
  async function uploadChatImage(blob, fileId, onProgress) {
    const uid = getSession()?.user?.id;
    if (!uid) throw new Error('请先登录校园账号');
    const path = `chat/${uid}/${fileId}.jpg`;
    const response = await fetchAcrossRoutes(`/storage/v1/object/campus-private-media/${path}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }),
      body: blob,
    }, false, onProgress);
    if (!response.ok && response.status !== 409) throw new Error('图片上传失败');
    return path;
  }

  // 给一批私有路径签名（和帖子私密图共用缓存），返回 路径 → 地址；没权限或不存在的不在里面
  async function signPrivatePaths(paths) {
    const rows = await resolvePostMedia(paths.map((path) => ({ media_urls: [`private:${path}`] })));
    return new Map(paths.map((path, i) => [path, rows[i]?.media_urls?.[0]]).filter(([, url]) => url));
  }

  async function uploadImage(blob, prefix = 'post', onProgress) {
    const cfg = getConfig();
    if (!cfg.enabled || !blob) return null;
    const filename = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
    const res = await fetchAcrossRoutes(`/storage/v1/object/campus-media/${filename}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }),
      body: blob,
    }, false, onProgress);
    if (!res.ok) throw new Error('云端图片上传失败');
    return `${cfg.directUrl}/storage/v1/object/public/campus-media/${filename}`;
  }

  async function uploadAvatar(blob) {
    return uploadImage(blob, 'avatar');
  }

  async function createPost(post, id = mutationId()) {
    const sess = getSession();
    if (!sess || !sess.user) throw new Error('请先登录校园账号');
    const payload = {
      id,
      type: post.type,
      author_id: sess.user.id,
      author_name: post.author,
      college: post.college,
      avatar_bg: post.avatarBg,
      avatar_text: post.avatarText,
      is_anonymous: Boolean(post.isAnonymous),
      content: post.content,
      tags: post.tags || [],
      media_urls: post.media || [],
      meta: post.meta || {},
      status: 'active',
    };
    return createOnce('campus_posts', payload);
  }

  async function deletePost(postId) {
    await requestJson(`/rest/v1/campus_posts?id=eq.${encodeURIComponent(postId)}`, {
      method: 'DELETE',
    });
  }

  async function addComment(postId, comment, id = mutationId()) {
    const sess = getSession();
    if (!sess || !sess.user) throw new Error('请先登录校园账号');
    return createOnce('campus_comments', {
        id,
        post_id: postId,
        author_id: sess.user.id,
        author_name: comment.author,
        is_anonymous: Boolean(comment.isAnonymous),
        content: comment.text,
        // 楼中楼和 @（v2_13_threads_migration.sql）：只在用到时才带，旧数据库不认识这两列
        ...(comment.replyTo ? { reply_to: comment.replyTo } : {}),
        ...(comment.mentionUids?.length ? { mention_uids: comment.mentionUids } : {}),
    });
  }

  // 「回复了你」「@了你」。数据库还没装这套时返回 null；帖子按 feed 的同一套遮罩返回，通知点开时不在列表里也能打开
  async function fetchMentions() {
    let rows;
    try {
      rows = await rpc('campus_my_mentions');
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
    if (!Array.isArray(rows)) return [];
    const posts = (await resolvePostMedia(rows.map((r) => r.post).filter(Boolean))).map(mapFeedRow);
    return rows.map((r) => ({
      id: r.id,
      postId: r.post_id,
      kind: r.kind === 'reply' ? 'reply' : 'mention',
      authorId: r.author_id || '',
      author: r.author_name || '同学',
      isAnonymous: Boolean(r.is_anonymous),
      text: r.content || '',
      createdAt: new Date(r.created_at).getTime() || Date.now(),
      post: posts.find((p) => p.id === r.post_id) || null,
    }));
  }

  async function deleteComment(commentId) {
    await requestJson(`/rest/v1/campus_comments?id=eq.${encodeURIComponent(commentId)}`, {
      method: 'DELETE',
    });
  }

  function updateCommentLikes(commentId, enabled) {
    return rpc('campus_set_comment_like', { p_comment: commentId, p_enabled: enabled });
  }

  function setPostAction(postId, action, enabled, choice = '') {
    return rpc('campus_post_action', {
      p_post: postId, p_action: action, p_enabled: enabled, p_choice: choice,
    });
  }

  async function updatePostInteraction(postId, patch) {
    const rows = await requestJson(`/rest/v1/campus_posts?id=eq.${encodeURIComponent(postId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    });
    if (!Array.isArray(rows) || !rows.length) throw new Error('帖子已不存在或不可编辑');
  }

  async function fetchAnnouncement() {
    try {
      const rows = await requestJson('/rest/v1/campus_settings?key=eq.announcement&limit=1');
      const v = Array.isArray(rows) && rows[0] ? rows[0].value : null;
      return v && v.enabled && v.text ? v : null;
    } catch {
      return null;
    }
  }

  async function fetchAppRelease() {
    try {
      const rows = await requestJson('/rest/v1/campus_settings?key=eq.app_release&limit=1');
      const v = Array.isArray(rows) && rows[0] ? rows[0].value : null;
      return v && v.latestVersion ? v : null;
    } catch {
      return null;
    }
  }

  async function fetchSensitiveWords() {
    try {
      const rows = await requestJson('/rest/v1/campus_settings?key=eq.sensitive_words&limit=1');
      const v = Array.isArray(rows) && rows[0] ? rows[0].value : null;
      return v && Array.isArray(v.words) ? v.words : [];
    } catch {
      return [];
    }
  }

  // 仅后台管理端用于节点延迟自检，绝不暴露给普通学生前端
  async function probeRoutes() {
    const cfg = getConfig();
    const targets = [
      { id: 'edgeone', label: '腾讯 EdgeOne 边缘加速', base: EDGEONE_PROXY },
      { id: 'direct', label: 'Supabase 东京主库直连', base: cfg.directUrl },
      { id: 'cf', label: 'Cloudflare Pages 备用通道', base: CF_PROXY_FALLBACK },
    ].filter((t) => t.base);
    return Promise.all(
      targets.map(async (t) => {
        const start = performance.now();
        try {
          const res = await fetchWithTimeout(
            `${t.base}/rest/v1/campus_settings?select=key&limit=1`,
            { headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}` } },
            6000
          );
          const ms = Math.round(performance.now() - start);
          return { ...t, ok: res.ok, status: res.status, ms };
        } catch (err) {
          return { ...t, ok: false, status: 0, ms: Math.round(performance.now() - start), error: err.message };
        }
      })
    );
  }

  async function submitReport(postId, reason) {
    return rpc('campus_submit_report', { p_post: postId, p_reason: reason });
  }

  async function fetchAiStatus() {
    try {
      const res = await requestJson('/rest/v1/rpc/campus_ai_status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      return res || null;
    } catch {
      return null;
    }
  }

  async function fetchPayPlans() {
    const rows = await requestJson('/rest/v1/campus_pay_plans?active=eq.true&order=sort_order.asc');
    return Array.isArray(rows) ? rows : [];
  }

  async function fetchPayCodes() {
    const rows = await requestJson('/rest/v1/campus_pay_codes?active=eq.true&select=id,channel,amount');
    return Array.isArray(rows) ? rows : [];
  }

  async function fetchMyPayOrders() {
    const sess = getSession();
    if (!sess || !sess.user) return [];
    const rows = await requestJson(
      `/rest/v1/campus_pay_orders?uid=eq.${encodeURIComponent(sess.user.id)}&order=created_at.desc&limit=20`
    );
    return Array.isArray(rows) ? rows : [];
  }

  async function createPayOrder(planId, channel) {
    return requestJson('/rest/v1/rpc/campus_pay_order_create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_plan_id: planId, p_channel: channel }),
    });
  }

  async function claimPayOrder(orderId, payerNote = '') {
    return requestJson('/rest/v1/rpc/campus_pay_order_claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_order_id: Number(orderId), p_note: String(payerNote || '').trim() }),
    });
  }

  async function cancelPayOrder(orderId) {
    return requestJson('/rest/v1/rpc/campus_pay_order_cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_order_id: Number(orderId) }),
    });
  }

  function buildEdgeEndpoints(path) {
    const host = (global.location && global.location.hostname) || '';
    const origin = (global.location && global.location.origin) || '';
    const cf = `https://campus-wall-mobile.pages.dev${path}`;
    const eo = `https://campus-wall-mobile.edgeone.dev${path}`;
    // 国内无梯子环境优先走 Cloudflare Pages（EdgeOne 国际免费域会对大陆 IP 返回 401），EdgeOne 作为海外/梯子兜底
    if (/\.pages\.dev$/i.test(host)) return [`${origin}${path}`, eo];
    if (/\.edgeone\.(dev|app|site|cool)$/i.test(host)) return [`${origin}${path}`, cf];
    return [cf, eo];
  }

  function buildAiEndpoints() {
    return buildEdgeEndpoints('/api/ai/chat');
  }

  async function fetchAfdianConfig() {
    const rows = await requestJson('/rest/v1/campus_settings?key=eq.afdian_pay&limit=1');
    const value = Array.isArray(rows) && rows[0] ? rows[0].value : null;
    return value && typeof value === 'object' ? value : null;
  }

  // 调用 /api/pay/afdian：sync 补查最近的爱发电到账，check 检查后台配置。两条边缘线路互为兜底。
  async function callAfdianEdge(action, retriedAuth = false) {
    const cfg = getConfig();
    const sess = getSession();
    if (!sess || !sess.access_token) throw new Error('请先登录纸飞机校园账号');
    let lastErr = null;
    for (const url of buildEdgeEndpoints(`/api/pay/afdian?action=${action}`)) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { apikey: cfg.anonKey, Authorization: `Bearer ${sess.access_token}`, 'Content-Type': 'application/json' },
          body: '{}',
        });
        const isJson = (res.headers.get('content-type') || '').toLowerCase().includes('application/json');
        // 边缘地区限制返回的是 HTML 页面，502/504 是线路故障，这些都换另一条线路
        if (!isJson || res.status === 502 || res.status === 504) {
          lastErr = new Error('到账服务暂时连不上，请稍后再试');
          continue;
        }
        if (res.status === 401 && !retriedAuth) {
          const refreshed = await refreshSession();
          if (refreshed && refreshed.access_token) return callAfdianEdge(action, true);
        }
        const data = await res.json().catch(() => ({}));
        return { ...data, httpStatus: res.status };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('到账服务暂时连不上，请稍后再试');
  }

  // 角色扮演权限（月卡专属）：{ allowed, until, reason }。查询失败返回 null，由界面按「不确定」处理。
  async function fetchAiRoleplayStatus() {
    try {
      const res = await requestJson('/rest/v1/rpc/campus_ai_roleplay_status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      return res && typeof res === 'object' ? res : null;
    } catch {
      return null;
    }
  }

  async function streamAiChat({ messages, deepThink = false, deepThinkLevel = 'medium', roleplay = null, onDelta, onMeta, signal, requestId = mutationId(), retriedAuth = false }) {
    const cfg = getConfig();
    const sess = getSession();
    if (!sess || !sess.access_token) throw new Error('请先登录纸飞机校园账号');

    const endpoints = buildAiEndpoints();
    let res = null;
    let lastNetErr = null;
    const reqInit = {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${sess.access_token}`,
        'Content-Type': 'application/json',
      },
      signal,
    };

    let lineRequestId = requestId;
    for (let i = 0; i < endpoints.length; i++) {
      if (i > 0) lineRequestId = mutationId();
      try {
        const r = await fetch(endpoints[i], {
          ...reqInit,
          body: JSON.stringify({
            messages,
            deepThink: Boolean(deepThink),
            ...(deepThink ? { deepThinkLevel: deepThinkLevel === 'high' ? 'high' : 'medium' } : {}),
            requestId: lineRequestId,
            ...(roleplay ? { roleplay } : {}),
          }),
        });
        const rct = (r.headers.get('content-type') || '').toLowerCase();
        const isEdgeGeoBlock = (r.status === 401 || r.status === 403) && rct.includes('text/html');
        // 503 NO_API_KEY / 502 / 504 / 边缘地区限制 HTML 401 时自动切另一条边缘线路
        if ((r.status === 502 || r.status === 503 || r.status === 504 || isEdgeGeoBlock) && i < endpoints.length - 1) {
          res = r;
          continue;
        }
        res = r;
        break;
      } catch (e) {
        if (e && e.name === 'AbortError') throw e;
        lastNetErr = e;
      }
    }

    if (!res) throw lastNetErr || new Error('连接蓝色大肥鱼失败，请稍后重试');

    if (res.status === 401 && !retriedAuth) {
      const refreshed = await refreshSession();
      if (refreshed && refreshed.access_token) {
        return streamAiChat({ messages, deepThink, roleplay, onDelta, onMeta, signal, requestId: lineRequestId, retriedAuth: true });
      }
    }

    if (!res.ok) {
      let errData = null;
      try {
        errData = await res.json();
      } catch {}
      const err = new Error((errData && errData.error) || `对话请求失败 (HTTP ${res.status})`);
      err.code = (errData && errData.code) || '';
      err.quota = errData && errData.quota;
      throw err;
    }

    if (onMeta) {
      onMeta({
        remainingTokens: res.headers.get('x-ai-remaining-tokens'),
        limitTokens: res.headers.get('x-ai-limit-tokens'),
        period: res.headers.get('x-ai-period') || 'week',
        isSub: res.headers.get('x-ai-sub') === '1',
      });
    }

    const reader = res.body && res.body.getReader ? res.body.getReader() : null;
    if (!reader) {
      const txt = await res.text();
      if (onDelta && txt) onDelta(txt, txt);
      return txt;
    }

    const decoder = new TextDecoder('utf-8');
    let buf = '';
    let fullText = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const obj = JSON.parse(payload);
          if (obj && obj.zhifeiji_quota && onMeta) {
            onMeta({ quota: obj.zhifeiji_quota });
            continue;
          }
          const delta = obj && obj.choices && obj.choices[0] && obj.choices[0].delta;
          const piece = delta && typeof delta.content === 'string' ? delta.content : '';
          if (piece) {
            fullText += piece;
            if (onDelta) onDelta(piece, fullText);
          }
        } catch {}
      }
    }
    return fullText;
  }

  global.CampusCloud = {
    getConfig,
    resetRoutes,
    requestJson,
    probeRoutes,
    getSession,
    getCachedProfile,
    formatDisplayAccount,
    fetchProfile,
    upsertProfile,
    touchPresence,
    fetchProfiles,
    fetchProfilesByIds,
    searchProfiles,
    fetchFriendships,
    fetchBlocks,
    setBlock,
    sendFriendRequest,
    respondFriendRequest,
    removeFriendship,
    fetchMessages,
    fetchMessageMarks,
    sendMessage,
    markMessagesRead,
    signUp,
    signIn,
    signOut,
    refreshSession,
    changePassword,
    fetchPosts,
    fetchFeedPage,
    fetchPostById,
    setBookmark,
    isMissingRpc,
    fetchHotPosts,
    fetchAnnouncement,
    fetchAppRelease,
    fetchSensitiveWords,
    fetchAiStatus,
    fetchPayPlans,
    fetchPayCodes,
    fetchMyPayOrders,
    createPayOrder,
    claimPayOrder,
    cancelPayOrder,
    fetchAfdianConfig,
    syncAfdianPayments: () => callAfdianEdge('sync'),
    checkAfdianSetup: () => callAfdianEdge('check'),
    streamAiChat,
    fetchAiRoleplayStatus,
    uploadImage,
    uploadAvatar,
    createPost,
    deletePost,
    addComment,
    deleteComment,
    updateCommentLikes,
    setPostAction,
    uploadPrivatePostImage,
    uploadChatImage,
    signPrivatePaths,
    resolvePostMedia,
    fetchMentions,
    fetchFishStatus,
    wakeCommunityFish,
    fetchMilestoneNotice,
    rpc,
    previewInvitation,
    mutationId,
    updatePostInteraction,
    submitReport,
  };
})(window);
