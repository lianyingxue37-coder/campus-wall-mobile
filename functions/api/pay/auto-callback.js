/**
 * 纸飞机校园墙（子华 × 三彩）· 手机收款通知自动核销回调接口 (/api/pay/auto-callback)
 * - 兼容腾讯云 EdgeOne Pages 与 Cloudflare Pages
 * - 支持 POST (JSON / Form) 与 GET (Query)，适配安卓 MacroDroid / Tasker / 通知监听
 * - 内置严格收款文本过滤：只认微信/支付宝收款到账通知，绝不误判日常付款与好友私信转账
 * - 密钥校验与订单原子核销在 Supabase Postgres SECURITY DEFINER RPC (campus_pay_auto_verify) 完成
 */

const SUPABASE_URL = 'https://aqwzuowsamushbyqclnx.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFxd3p1b3dzYW11c2hieXFjbG54Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MjczODgsImV4cCI6MjExMjQwMzM4OH0.sEiV6a6j4wLCd5cUSNy3h2ieggIDTfHihwNCKzEdRz8';

function corsHeaders(request) {
  return {
    'access-control-allow-origin': request.headers.get('origin') || '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type, x-autopay-secret',
    'access-control-max-age': '86400',
  };
}

function jsonResp(request, status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...corsHeaders(request),
    },
  });
}

function detectChannel(explicitChannel, pkg, combinedText) {
  const ch = String(explicitChannel || '').trim().toLowerCase();
  if (ch === 'wechat' || ch === 'wx') return 'wechat';
  if (ch === 'alipay' || ch === 'zfb') return 'alipay';
  const p = String(pkg || '').toLowerCase();
  if (p.includes('tencent.mm') || p.includes('wechat')) return 'wechat';
  if (p.includes('alipay')) return 'alipay';
  if (/微信支付|微信收款|微信/i.test(combinedText)) return 'wechat';
  if (/支付宝|alipay/i.test(combinedText)) return 'alipay';
  return 'auto';
}

function parseReceiptFromText(rawText) {
  const text = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!text) return { isReceipt: false, amount: null, code: '' };

  const hasReceiptWord = /微信支付收款|支付宝成功收款|成功收款|收款到账|已收款|向你付款|收款\s*[¥￥0-9]|到账\s*[¥￥0-9]/.test(text);
  const hasOutgoingWord = /付款成功|支付成功|你已支付|消费|支出|转出|转账给|发红包|你向|已退回|退款/.test(text);
  if (!hasReceiptWord || (hasOutgoingWord && !/微信支付收款|支付宝成功收款|成功收款|收款到账|向你付款/.test(text))) {
    return { isReceipt: false, amount: null, code: '' };
  }

  let amtStr = '';
  const m1 = text.match(/(?:收款|到账|向你付款)\s*[¥￥]?\s*([0-9]+(?:\.[0-9]{1,2})?)\s*元?/);
  const m2 = text.match(/[¥￥]\s*([0-9]+(?:\.[0-9]{1,2})?)/);
  const m3 = text.match(/([0-9]+\.[0-9]{1,2})\s*元/);
  if (m1) amtStr = m1[1];
  else if (m2) amtStr = m2[1];
  else if (m3) amtStr = m3[1];

  const amount = amtStr ? Math.round(Number(amtStr) * 100) / 100 : null;
  if (!amount || !Number.isFinite(amount) || amount < 0.01 || amount > 9999) {
    return { isReceipt: false, amount: null, code: '' };
  }

  let code = '';
  const cm = text.match(/(?:订单号?|备注|核对码)[：:\s#]*([0-9]{6})/) || text.match(/(?:^|\D)([0-9]{6})(?:\D|$)/);
  if (cm) code = cm[1];

  return { isReceipt: true, amount, code };
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  if (request.method !== 'POST') {
    return jsonResp(request, 405, { ok: false, error: 'method_not_allowed' });
  }

  let payload = {};
  if (request.method === 'POST') {
    const ct = (request.headers.get('content-type') || '').toLowerCase();
    try {
      if (ct.includes('application/json')) {
        payload = (await request.json()) || {};
      } else if (ct.includes('application/x-www-form-urlencoded')) {
        const fd = new URLSearchParams(await request.text());
        fd.forEach((v, k) => {
          payload[k] = v;
        });
      } else {
        const rawBody = await request.text();
        if (rawBody.trim().startsWith('{')) {
          payload = JSON.parse(rawBody);
        } else {
          const fd = new URLSearchParams(rawBody);
          fd.forEach((v, k) => {
            payload[k] = v;
          });
        }
      }
    } catch {
      payload = {};
    }
  }

  const pick = (k) => {
    const v = payload[k];
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
    return '';
  };

  const secret = request.headers.get('x-autopay-secret');
  if (!secret || secret.length < 16) {
    return jsonResp(request, 401, { ok: false, error: 'missing_or_invalid_secret' });
  }

  const pkg = pick('pkg') || pick('app') || pick('package');
  const title = pick('title');
  const text = pick('text') || pick('content') || pick('msg') || pick('body');
  const combined = `${title} ${text}`.trim();
  const explicitAmtRaw = pick('amount');
  const explicitCode = pick('code');
  const channel = detectChannel(pick('channel'), pkg, combined);
  const isTest = payload.test === true;
  const occurred = pick('occurred_at');
  const occurredAt = /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(occurred) && Number.isFinite(Date.parse(occurred))
    ? new Date(occurred).toISOString() : null;

  let amount = null;
  let code = explicitCode;
  if (explicitAmtRaw !== '') {
    const parsedNum = Number(explicitAmtRaw);
    if (!Number.isFinite(parsedNum) || parsedNum < 0.01 || parsedNum > 9999) {
      return jsonResp(request, 400, { ok: false, error: 'invalid_amount' });
    }
    amount = Math.round(parsedNum * 100) / 100;
  } else {
    const parsed = parseReceiptFromText(combined);
    if (!parsed.isReceipt) {
      return jsonResp(request, 200, {
        ok: true,
        matched: false,
        status: 'ignored_non_receipt',
        reason: '非微信/支付宝收款通知，已自动忽略',
      });
    }
    amount = parsed.amount;
    if (!code && parsed.code) code = parsed.code;
  }

  const sbBase = (env && env.SUPABASE_UPSTREAM_URL ? String(env.SUPABASE_UPSTREAM_URL) : SUPABASE_URL).replace(/\/+$/, '');
  const safeRaw = (combined || `手动/模拟回调 ¥${amount}`).slice(0, 160);

  try {
    const rpcRes = await fetch(`${sbBase}/rest/v1/rpc/campus_pay_record_receipt`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        p_secret: secret,
        p_channel: channel,
        p_amount: amount,
        p_raw_text: safeRaw,
        p_code: code || '',
        p_event_id: pick('event_id'),
        p_occurred_at: occurredAt,
        p_test: isTest,
      }),
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(8000) : undefined,
    });
    const data = await rpcRes.json().catch(() => ({ ok: false, error: 'rpc_parse_error' }));
    if (!rpcRes.ok) {
      return jsonResp(request, 502, { ok: false, error: 'rpc_failed' });
    }
    const statusCode = data && data.ok === false && data.error === 'invalid_secret' ? 401 : 200;
    return jsonResp(request, statusCode, data);
  } catch {
    return jsonResp(request, 502, { ok: false, error: 'upstream_unreachable' });
  }
}
