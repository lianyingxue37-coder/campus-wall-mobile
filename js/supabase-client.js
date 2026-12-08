/**
 * 青柚校园墙 · 零依赖 Supabase 最小后端适配层（Auth / Postgres REST / Storage）
 * - 零第三方 CDN 依赖，兼容 GitHub Pages PWA 与 Capacitor Android/iOS 原生容器
 * - 支持校园邮箱注册登录、帖子拉取/发布、评论、点赞、互动 Meta 更新、举报与真图上传
 */
(function (global) {
  'use strict';

  const CLOUD_PREF_KEY = 'campus_wall_supabase_cfg_v1';
  const SESSION_KEY = 'campus_wall_supabase_session_v1';

  function getConfig() {
    const defaults = global.CAMPUS_CLOUD_CONFIG || {};
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(CLOUD_PREF_KEY) || '{}') || {};
    } catch {
      saved = {};
    }
    const url = (saved.supabaseUrl || defaults.supabaseUrl || '').trim().replace(/\/+$/, '');
    const anonKey = (saved.supabaseAnonKey || defaults.supabaseAnonKey || '').trim();
    const requireEduEmail =
      typeof saved.requireEduEmail === 'boolean' ? saved.requireEduEmail : Boolean(defaults.requireEduEmail);
    return { url, anonKey, requireEduEmail, enabled: Boolean(url && anonKey) };
  }

  function saveConfig(next) {
    const payload = {
      supabaseUrl: (next.supabaseUrl || '').trim().replace(/\/+$/, ''),
      supabaseAnonKey: (next.supabaseAnonKey || '').trim(),
      requireEduEmail: Boolean(next.requireEduEmail),
    };
    localStorage.setItem(CLOUD_PREF_KEY, JSON.stringify(payload));
    return getConfig();
  }

  function getSession() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    } catch {
      return null;
    }
  }

  function setSession(session) {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
      return;
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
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
    if (!cfg.enabled) throw new Error('未配置 Supabase 云端地址');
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

  async function testConnection() {
    await requestJson('/rest/v1/campus_posts?select=id&limit=1');
    return true;
  }

  async function signUp(email, password) {
    const cfg = getConfig();
    if (cfg.requireEduEmail && !/\.edu(\.[a-z]{2})?$/i.test(email.trim())) {
      throw new Error('当前校园已开启验证，请使用 .edu / .edu.cn 校园邮箱');
    }
    const data = await requestJson('/auth/v1/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    if (data && data.access_token) setSession(data);
    return data;
  }

  async function signIn(email, password) {
    const data = await requestJson('/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    if (data && data.access_token) setSession(data);
    return data;
  }

  function signOut() {
    setSession(null);
  }

  async function fetchPosts() {
    const rows = await requestJson(
      '/rest/v1/campus_posts?status=eq.active&order=created_at.desc&limit=50&select=*,campus_comments(*)'
    );
    if (!Array.isArray(rows)) return [];
    return rows.map((r) => ({
      id: r.id,
      type: r.type || 'study',
      authorId: r.author_id || 'cloud_user',
      author: r.author_name || '校园同学',
      college: r.college || '已认证校园用户',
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
        ? r.campus_comments.map((c) => ({
            id: c.id,
            author: c.author_name || '同学',
            isAnonymous: Boolean(c.is_anonymous),
            time: global.CampusData ? global.CampusData.formatRelativeTime(new Date(c.created_at).getTime()) : '刚刚',
            text: c.content || '',
            likes: 0,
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
    const payload = {
      type: post.type,
      author_id: (sess && sess.user && sess.user.id) || post.authorId || 'anon',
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

  async function addComment(postId, comment) {
    const sess = getSession();
    await requestJson('/rest/v1/campus_comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        post_id: postId,
        author_id: (sess && sess.user && sess.user.id) || 'anon',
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

  async function submitReport(postId, reason) {
    const sess = getSession();
    await requestJson('/rest/v1/campus_reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        post_id: postId,
        reporter_id: (sess && sess.user && sess.user.id) || 'anon',
        reason,
      }),
    });
  }

  global.CampusCloud = {
    getConfig,
    saveConfig,
    getSession,
    signUp,
    signIn,
    signOut,
    testConnection,
    fetchPosts,
    uploadImage,
    createPost,
    addComment,
    updatePostInteraction,
    submitReport,
  };
})(window);
