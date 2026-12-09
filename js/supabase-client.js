/**
 * 青柚校园墙 · 内置云端服务客户端（Supabase Auth / Postgres REST / Storage）
 * - 零外部 SDK 依赖，直接内置连接，不向前端用户暴露配置表单
 * - 支持真实个人账号注册/登录/登出/资料持久化、实时帖子/评论/点赞/投票/拼车/举报与真图上传
 */
(function (global) {
  'use strict';

  const SESSION_KEY = 'campus_wall_auth_session_v2';
  const PROFILE_CACHE_KEY = 'campus_wall_profile_cache_v2';

  function getConfig() {
    const cfg = global.CAMPUS_BACKEND_CONFIG || {};
    const url = (cfg.supabaseUrl || '').trim().replace(/\/+$/, '');
    const anonKey = (cfg.supabaseAnonKey || '').trim();
    return { url, anonKey, enabled: Boolean(url && anonKey) };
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
    if (!session || !session.access_token) {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(PROFILE_CACHE_KEY);
      return;
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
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

  async function requestJson(endpoint, options = {}) {
    const cfg = getConfig();
    if (!cfg.enabled) throw new Error('云端服务未配置');
    const res = await fetch(`${cfg.url}${endpoint}`, {
      ...options,
      headers: authHeaders(options.headers || {}),
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!res.ok) {
      const msg = (data && (data.msg || data.message || data.error_description || data.error)) || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data;
  }

  async function fetchProfile(userId) {
    if (!userId) return null;
    const rows = await requestJson(`/rest/v1/campus_profiles?id=eq.${encodeURIComponent(userId)}&limit=1`);
    const p = Array.isArray(rows) ? rows[0] : null;
    if (p) setCachedProfile(p);
    return p;
  }

  async function upsertProfile(profile) {
    const payload = {
      id: profile.id,
      email: profile.email || '',
      nickname: (profile.nickname || '校园同学').trim().slice(0, 24),
      college: (profile.college || '本校认证同学').trim().slice(0, 32),
      avatar_bg: profile.avatar_bg || '#007AFF',
      anon_alias: profile.anon_alias || '三教晚风 #409',
      updated_at: new Date().toISOString(),
    };
    const rows = await requestJson('/rest/v1/campus_profiles?on_conflict=id', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify(payload),
    });
    const saved = Array.isArray(rows) ? rows[0] : payload;
    setCachedProfile(saved);
    return saved;
  }

  async function signUp({ email, password, nickname, college, anonAlias }) {
    const cleanEmail = email.trim().toLowerCase();
    const data = await requestJson('/auth/v1/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: cleanEmail,
        password,
        data: { nickname, college },
      }),
    });
    if (data && data.access_token) {
      setSession(data);
      const userId = data.user && data.user.id;
      if (userId) {
        const colors = ['#007AFF', '#34C759', '#5856D6', '#FF9500', '#FF2D55', '#AF52DE'];
        const avatarBg = colors[Math.floor(Math.random() * colors.length)];
        await upsertProfile({
          id: userId,
          email: cleanEmail,
          nickname: nickname || cleanEmail.split('@')[0],
          college: college || '本校同学',
          avatar_bg: avatarBg,
          anon_alias: anonAlias || '三教晚风 #409',
        });
      }
    }
    return data;
  }

  async function signIn(email, password) {
    const cleanEmail = email.trim().toLowerCase();
    const data = await requestJson('/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail, password }),
    });
    if (data && data.access_token) {
      setSession(data);
      const userId = data.user && data.user.id;
      if (userId) {
        let p = await fetchProfile(userId).catch(() => null);
        if (!p) {
          const meta = (data.user && data.user.user_metadata) || {};
          p = await upsertProfile({
            id: userId,
            email: cleanEmail,
            nickname: meta.nickname || cleanEmail.split('@')[0],
            college: meta.college || '本校同学',
            avatar_bg: '#007AFF',
            anon_alias: global.CampusData ? global.CampusData.pickAnonAlias() : '三教晚风 #409',
          }).catch(() => null);
        }
      }
    }
    return data;
  }

  function signOut() {
    setSession(null);
  }

  async function fetchPosts() {
    const rows = await requestJson(
      '/rest/v1/campus_posts?status=eq.active&order=created_at.desc&limit=60&select=*,campus_comments(*)'
    );
    if (!Array.isArray(rows)) return [];
    return rows.map((r) => ({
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
      liked: false,
      bookmarked: false,
      comments: Array.isArray(r.campus_comments)
        ? r.campus_comments
            .slice()
            .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
            .map((c) => ({
              id: c.id,
              author: c.author_name || '同学',
              isAnonymous: Boolean(c.is_anonymous),
              time: global.CampusData ? global.CampusData.formatRelativeTime(new Date(c.created_at).getTime()) : '刚刚',
              text: c.content || '',
              likes: Number(c.likes_count || 0),
              liked: false,
            }))
        : [],
    }));
  }

  async function uploadImage(blob) {
    const cfg = getConfig();
    if (!cfg.enabled || !blob) return null;
    const filename = `post_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
    const res = await fetch(`${cfg.url}/storage/v1/object/campus-media/${filename}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }),
      body: blob,
    });
    if (!res.ok) throw new Error('云端图片上传失败');
    return `${cfg.url}/storage/v1/object/public/campus-media/${filename}`;
  }

  async function createPost(post) {
    const sess = getSession();
    if (!sess || !sess.user) throw new Error('请先登录校园账号');
    const payload = {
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
      likes_count: 1,
      status: 'active',
    };
    const rows = await requestJson('/rest/v1/campus_posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    return Array.isArray(rows) ? rows[0] : rows;
  }

  async function deletePost(postId) {
    await requestJson(`/rest/v1/campus_posts?id=eq.${encodeURIComponent(postId)}`, {
      method: 'DELETE',
    });
  }

  async function addComment(postId, comment) {
    const sess = getSession();
    if (!sess || !sess.user) throw new Error('请先登录校园账号');
    await requestJson('/rest/v1/campus_comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        post_id: postId,
        author_id: sess.user.id,
        author_name: comment.author,
        is_anonymous: Boolean(comment.isAnonymous),
        content: comment.text,
      }),
    });
  }

  async function updatePostInteraction(postId, patch) {
    await requestJson(`/rest/v1/campus_posts?id=eq.${encodeURIComponent(postId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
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

  async function submitReport(postId, reason) {
    const sess = getSession();
    await requestJson('/rest/v1/campus_reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        post_id: postId,
        reporter_id: (sess && sess.user && sess.user.id) || 'guest',
        reason,
      }),
    });
  }

  global.CampusCloud = {
    getConfig,
    getSession,
    getCachedProfile,
    fetchProfile,
    upsertProfile,
    signUp,
    signIn,
    signOut,
    fetchPosts,
    fetchAnnouncement,
    uploadImage,
    createPost,
    deletePost,
    addComment,
    updatePostInteraction,
    submitReport,
  };
})(window);
