/**
 * 纸飞机校园墙（子华 × 三彩）· 爱发电到账接口 (/api/pay/afdian)
 * - 兼容 Cloudflare Pages 与腾讯云 EdgeOne Pages
 * - POST（爱发电 Webhook）：推送没有签名，这里只取推送里的订单号，再用带签名的查订单接口取回订单，
 *   交给数据库函数 campus_pay_afdian_receipts 按订单号和金额开通
 * - POST ?action=sync（已登录用户）：查爱发电最近 50 笔订单补记，用于推送没到的情况
 * - POST ?action=check（已登录用户）：检查爱发电签名和数据库密钥是否配置正确，不处理订单
 * 环境变量：AFDIAN_USER_ID、AFDIAN_TOKEN（爱发电开发者后台），CAMPUS_AI_LEDGER_SECRET（与 AI 记账共用的边缘密钥）
 */

const SUPABASE_URL = 'https://aqwzuowsamushbyqclnx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFxd3p1b3dzYW11c2hieXFjbG54Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MjczODgsImV4cCI6MjExMjQwMzM4OH0.sEiV6a6j4wLCd5cUSNy3h2ieggIDTfHihwNCKzEdRz8';
const AFDIAN_API = 'https://afdian.com/api/open/';
const TRADE_NO = /^[0-9A-Za-z_-]{6,64}$/;
let lastPullAt = 0;
let pulling = false;

function timeoutSignal(ms) {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  timer?.unref?.();
  return controller.signal;
}

// 爱发电的签名用 MD5，Web Crypto 不提供，这里按 RFC 1321 实现（输入按 UTF-8 编码）。
const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0);
const MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
function md5Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const blocks = ((bytes.length + 8) >>> 6) + 1;
  const words = new Uint32Array(blocks * 16);
  for (let i = 0; i < bytes.length; i++) words[i >>> 2] |= bytes[i] << ((i % 4) * 8);
  words[bytes.length >>> 2] |= 0x80 << ((bytes.length % 4) * 8);
  words[blocks * 16 - 2] = (bytes.length * 8) >>> 0;
  words[blocks * 16 - 1] = Math.floor((bytes.length * 8) / 0x100000000);
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  for (let base = 0; base < words.length; base += 16) {
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i++) {
      const round = i >>> 4;
      let f;
      let g;
      if (round === 0) { f = (b & c) | (~b & d); g = i; }
      else if (round === 1) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (round === 2) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const shift = MD5_S[round * 4 + (i % 4)];
      const sum = (a + f + MD5_K[i] + words[base + g]) >>> 0;
      a = d;
      d = c;
      c = b;
      b = (b + ((sum << shift) | (sum >>> (32 - shift)))) >>> 0;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0]
    .map((v) => [0, 8, 16, 24].map((s) => ((v >>> s) & 0xff).toString(16).padStart(2, '0')).join(''))
    .join('');
}

function corsHeaders(request) {
  return {
    'access-control-allow-origin': request.headers.get('origin') || '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization, apikey',
    'access-control-max-age': '86400',
  };
}

function jsonResp(request, status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...corsHeaders(request) },
  });
}

// 爱发电只看返回体里的 ec：200 表示收到，其他值表示失败（以后可能重推）。
function afdianReply(request, ec, em = '') {
  return jsonResp(request, 200, { ec, em });
}

function supabaseBase(env) {
  return (env.SUPABASE_UPSTREAM_URL ? String(env.SUPABASE_UPSTREAM_URL) : SUPABASE_URL).replace(/\/+$/, '');
}

function isConfigured(env) {
  return Boolean(env.AFDIAN_USER_ID && env.AFDIAN_TOKEN && String(env.CAMPUS_AI_LEDGER_SECRET || '').length >= 32);
}

async function callAfdian(env, path, params) {
  const userId = String(env.AFDIAN_USER_ID);
  const paramsText = JSON.stringify(params);
  const ts = Math.floor(Date.now() / 1000);
  const sign = md5Hex(`${env.AFDIAN_TOKEN}params${paramsText}ts${ts}user_id${userId}`);
  const res = await fetch(AFDIAN_API + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ user_id: userId, params: paramsText, ts, sign }),
    signal: timeoutSignal(8000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.ec !== 200) throw new Error(`afdian ${path} failed: ${data ? data.ec : res.status}`);
  if (path === 'query-order' && !Array.isArray(data.data?.list)) throw new Error('invalid afdian order list');
  return data.data || {};
}

// 只把开通需要的字段交给数据库，不保存收件地址等其他信息。
function pickOrder(order) {
  return {
    out_trade_no: String(order?.out_trade_no || ''),
    status: Number(order?.status),
    total_amount: String(order?.total_amount ?? ''),
    remark: String(order?.remark || '').slice(0, 200),
    custom_order_id: String(order?.custom_order_id || '').slice(0, 64),
  };
}

async function recordOrders(env, orders) {
  const res = await fetch(`${supabaseBase(env)}/rest/v1/rpc/campus_pay_afdian_receipts`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ p_secret: env.CAMPUS_AI_LEDGER_SECRET, p_orders: orders }),
    signal: timeoutSignal(8000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.ok !== true) throw new Error('ledger failed');
  return Array.isArray(data.results) ? data.results : [];
}

async function isSignedIn(request, env) {
  const auth = request.headers.get('authorization') || '';
  if (!/^Bearer\s+\S{20,}$/i.test(auth)) return false;
  try {
    const res = await fetch(`${supabaseBase(env)}/auth/v1/user`, {
      headers: { apikey: SUPABASE_ANON_KEY, authorization: auth },
      signal: timeoutSignal(6000),
    });
    if (!res.ok) return false;
    const user = await res.json().catch(() => null);
    return Boolean(user && user.id);
  } catch {
    return false;
  }
}

export async function onRequest(context) {
  const { request } = context;
  const env = context.env || {};
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });
  if (request.method !== 'POST') return jsonResp(request, 405, { ok: false, error: 'method_not_allowed' });

  const action = new URL(request.url).searchParams.get('action') || '';
  if (action === 'sync' || action === 'check') {
    if (!(await isSignedIn(request, env))) return jsonResp(request, 401, { ok: false, error: '请先登录' });
    if (!isConfigured(env)) return jsonResp(request, 503, { ok: false, error: 'not_configured' });
    if (action === 'check') {
      const result = { ok: false, afdian: false, ledger: false };
      try { await callAfdian(env, 'ping', { a: 1 }); result.afdian = true; } catch {}
      try { await recordOrders(env, []); result.ledger = true; } catch {}
      result.ok = result.afdian && result.ledger;
      return jsonResp(request, 200, result);
    }
    // 同一实例的并发补查只执行一次。失败不能占用成功冷却窗口，避免重试时误报已查过。
    if (pulling || Date.now() - lastPullAt < 5000) return jsonResp(request, 200, { ok: true, skipped: 'cooldown' });
    pulling = true;
    try {
      const data = await callAfdian(env, 'query-order', { page: 1 });
      const orders = data.list
        .map(pickOrder)
        .filter((o) => o.status === 2 && TRADE_NO.test(o.out_trade_no));
      if (orders.length) await recordOrders(env, orders);
      lastPullAt = Date.now();
      return jsonResp(request, 200, { ok: true });
    } catch {
      return jsonResp(request, 502, { ok: false, error: 'upstream_failed' });
    } finally {
      pulling = false;
    }
  }

  // 爱发电 Webhook：推送内容不可信，只用订单号回查。查不到的订单（包括爱发电后台的测试推送）回 ec 200 并忽略。
  const body = await request.json().catch(() => null);
  const tradeNo = String(body?.data?.order?.out_trade_no || '').trim();
  if (!TRADE_NO.test(tradeNo)) return afdianReply(request, 200, 'ignored');
  if (!isConfigured(env)) return afdianReply(request, 500, 'not configured');
  try {
    const data = await callAfdian(env, 'query-order', { out_trade_no: tradeNo });
    const order = data.list.map(pickOrder).find((o) => o.out_trade_no === tradeNo);
    if (!order || order.status !== 2) return afdianReply(request, 200, 'ignored');
    await recordOrders(env, [order]);
    return afdianReply(request, 200, '');
  } catch {
    return afdianReply(request, 500, 'retry later');
  }
}
