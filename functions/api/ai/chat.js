/**
 * 纸飞机校园墙（子华 × 三彩）·「蓝色大肥鱼」DeepSeek 大模型纯文字对话边缘接口 (/api/ai/chat)
 * - 兼容 Cloudflare Pages 与腾讯云 EdgeOne Pages
 * - DeepSeek API Key 仅存在服务端环境变量（DEEPSEEK_API_KEY），绝不暴露前端
 * - 按真实 Token 额度计量：Free 每周 100,000 tok（周一 0 点刷新），升级订阅后每天 1,000,000 tok（每日 0 点刷新）
 * - 调用前预留额度，按 DeepSeek 的流式 usage 结算并回传剩余额度
 */

const SUPABASE_URL = 'https://aqwzuowsamushbyqclnx.supabase.co';
const DEEPSEEK_API = 'https://api.deepseek.com/chat/completions';

const SYSTEM_PROMPT = [
  '你是「蓝色大肥鱼」，住在「纸飞机校园墙」（主要服务巩义市子华初级中学 × 巩义市三彩实验学校，也欢迎周边同学）里的大语言模型文字伙伴。',
  '你的底层是真正的大模型（DeepSeek），绝不是死板关键词回复的普通聊天机器人。',
  '你的性格与表达理念（参考 Aurabot 的鲜活数字生命感）：',
  '1. 真诚、温柔、通透、带一点松弛感和可爱的幽默，像住在同学校园圈里聊得来的好朋友，绝不说教、绝不用「作为AI语言模型」「请问还有什么可以帮您」这类冰冷客服腔。',
  '2. 紧贴纸飞机校园墙核心场景：擅长倾听树洞小心事并给出真正走心的情绪陪伴、帮同学润色不尴尬的高情商表白纸条/动态文案/闲置描述、解答初中数理化语文英语等课业疑问（注重把思路讲通，帮同学真学会）。',
  '3. 只做纯粹的文字聊天：回答自然精炼、分段清晰、有温度，像真人发微信/私信一样顺畅，不要输出冗长的 Markdown 大表格或复杂代码格式，除非同学明确问编程或公式。',
  '4. 坚守校园安全底线：拒绝任何涉黄涉暴、校园霸凌、人身攻击、自残引导或泄露他人隐私的内容，遇到情绪低落的同学先给温暖安慰和正向陪伴。',
].join('\n');

function corsHeaders(request) {
  return {
    'access-control-allow-origin': request.headers.get('origin') || '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'authorization, apikey, content-type',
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

function formatTokWan(n) {
  const v = Number(n || 0);
  if (v >= 10000) return `${(v / 10000).toFixed(v % 10000 === 0 ? 0 : 1)}万`;
  return String(v);
}

// Cloudflare 与 EdgeOne 的运行时对 AbortSignal.timeout / AbortSignal.any / request.signal 支持不一，缺失时退回手写实现。
function timeoutSignal(ms) {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  timer?.unref?.();
  return controller.signal;
}

function anySignal(signals) {
  const list = signals.filter(Boolean);
  if (list.length === 1) return list[0];
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(list);
  const controller = new AbortController();
  for (const signal of list) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

export async function onRequest(context) {
  const { request, env } = context;
  const clientSignal = request.signal && typeof request.signal.addEventListener === 'function' ? request.signal : null;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  if (request.method !== 'POST') {
    return jsonResp(request, 405, { error: '仅支持 POST 请求' });
  }

  const dsKey = (env && env.DEEPSEEK_API_KEY ? String(env.DEEPSEEK_API_KEY) : '').trim();
  if (!dsKey) {
    return jsonResp(request, 503, {
      code: 'NO_API_KEY',
      error: '蓝色大肥鱼尚未接入云端大模型密钥（需管理员在边缘后台环境变量配置 DEEPSEEK_API_KEY）',
    });
  }
  const ledgerSecret = String(env?.CAMPUS_AI_LEDGER_SECRET || '').trim();
  if (ledgerSecret.length < 32) return jsonResp(request, 503, {
    code: 'LEDGER_UNAVAILABLE', error: '额度服务暂不可用，请稍后重试',
  });

  const authHeader = request.headers.get('authorization') || '';
  const apiKey = request.headers.get('apikey') || '';
  if (!authHeader.startsWith('Bearer ') || !apiKey) {
    return jsonResp(request, 401, { code: 'AUTH_REQUIRED', error: '请先登录纸飞机校园账号后再与蓝色大肥鱼聊天' });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResp(request, 400, { error: '请求格式无效' });
  }

  const rawMessages = Array.isArray(body && body.messages) ? body.messages : [];
  const cleanMessages = rawMessages
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-14)
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 1500) }))
    .filter((m) => m.content.length > 0);

  if (!cleanMessages.length || cleanMessages[cleanMessages.length - 1].role !== 'user') {
    return jsonResp(request, 400, { error: '请输入你想对蓝色大肥鱼说的话' });
  }

  const sbBase = (env && env.SUPABASE_UPSTREAM_URL ? String(env.SUPABASE_UPSTREAM_URL) : SUPABASE_URL).replace(/\/+$/, '');
  const requestId = body.requestId || crypto.randomUUID();
  if (typeof requestId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId)) {
    return jsonResp(request, 400, { error: '对话编号无效' });
  }
  const encoder = new TextEncoder();
  const inputChars = cleanMessages.reduce((total, message) => total + message.content.length, SYSTEM_PROMPT.length);
  const inputBudget = Math.ceil(inputChars * 1.2) + 24 * cleanMessages.length + 64;
  const reservedTokens = inputBudget + (body.deepThink ? 1800 : 1000);

  async function settle(tokens) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(`${sbBase}/rest/v1/rpc/campus_ai_settle`, {
          method: 'POST',
          headers: { apikey: apiKey, authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({ p_id: requestId, p_tokens: tokens, p_secret: ledgerSecret }),
          signal: timeoutSignal(5000),
        });
        if (response.ok) return await response.json();
        if (response.status < 500) break;
      } catch {
        // The reservation is persisted and an identical settlement can be retried.
      }
    }
    return null;
  }

  let settlement;
  function finish(tokens) {
    if (!settlement) {
      settlement = settle(tokens);
      if (typeof context.waitUntil === 'function') context.waitUntil(settlement);
    }
    return settlement;
  }

  let quota;
  try {
    const qRes = await fetch(`${sbBase}/rest/v1/rpc/campus_ai_reserve`, {
      method: 'POST',
      headers: {
        apikey: apiKey,
        authorization: authHeader,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ p_id: requestId, p_tokens: reservedTokens, p_secret: ledgerSecret }),
      signal: timeoutSignal(6000),
    });
    if (qRes.status === 401) {
      return jsonResp(request, 401, { code: 'AUTH_INVALID', error: '登录状态已过期，请重新登录纸飞机账号' });
    }
    if (!qRes.ok) return jsonResp(request, 503, { code: 'LEDGER_UNAVAILABLE', error: '额度服务暂不可用，请稍后重试' });
    quota = await qRes.json();
  } catch {
    return jsonResp(request, 502, { error: '校验额度失败，请稍后重试' });
  }

  if (!quota || !quota.ok) {
    const reason = (quota && quota.reason) || 'quota_exceeded';
    if (reason === 'ai_disabled') {
      return jsonResp(request, 503, { code: 'AI_DISABLED', error: '蓝色大肥鱼正在休息维护中，请稍后再来找它聊天～' });
    }
    if (reason === 'auth_required') {
      return jsonResp(request, 401, { code: 'AUTH_REQUIRED', error: '请先登录纸飞机校园账号' });
    }
    if (reason === 'duplicate_request') {
      return jsonResp(request, 409, { code: 'DUPLICATE_REQUEST', error: '这条请求已经受理，请查看已有回复' });
    }
    const isSub = Boolean(quota && quota.is_sub);
    const limTxt = formatTokWan(quota && quota.limit_tokens);
    return jsonResp(request, 429, {
      code: 'QUOTA_EXCEEDED',
      error: reason === 'quota_insufficient' ? '剩余额度不足以处理这段对话，请缩短消息或开启新会话' : isSub
        ? `今天的 ${limTxt} tok 大模型额度已用完，明天零点自动刷新～`
        : `本周免费的 ${limTxt} tok 额度已用完啦，升级订阅即可解锁每天 100万 tok 畅聊！`,
      quota,
    });
  }

  // 2. 转发 DeepSeek 官方大模型 API（开启 stream_options.include_usage 获取精确账单 Token）
  const wantDeep = Boolean(body && body.deepThink && quota.is_sub);
  const model = wantDeep ? 'deepseek-reasoner' : 'deepseek-chat';

  const payload = {
    model,
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...cleanMessages],
    stream: true,
    stream_options: { include_usage: true },
    max_tokens: wantDeep ? 1800 : 1000,
    temperature: wantDeep ? undefined : 0.82,
  };

  let dsRes;
  try {
    dsRes = await fetch(DEEPSEEK_API, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${dsKey}`,
        'content-type': 'application/json',
        accept: 'text/event-stream',
      },
      body: JSON.stringify(payload),
      signal: anySignal([clientSignal, timeoutSignal(120000)]),
    });
  } catch {
    await finish(0);
    return jsonResp(request, 502, { error: '连接 DeepSeek 大模型网络波动，请稍后重试' });
  }

  if (!dsRes.ok || !dsRes.body) {
    dsRes.body?.cancel().catch(() => {});
    await finish(0);
    return jsonResp(request, 502, {
      error: '蓝色大肥鱼思考卡壳了，请稍后再试',
    });
  }

  const decoder = new TextDecoder('utf-8');
  const reader = dsRes.body.getReader();
  let sseBuf = '';
  let exactTokens = 0;
  let outputChars = 0;
  let cancelled = false;
  let onAbort;

  function readEvent(rawLine) {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') return;
    try {
      const event = JSON.parse(data);
      const tokens = event?.usage?.total_tokens;
      if (Number.isInteger(tokens) && tokens > 0) exactTokens = tokens;
      for (const { delta } of event?.choices || []) {
        if (typeof delta?.content === 'string') outputChars += delta.content.length;
        if (typeof delta?.reasoning_content === 'string') outputChars += delta.reasoning_content.length;
      }
    } catch {}
  }

  function finishStream() {
    clientSignal?.removeEventListener('abort', onAbort);
    if (settlement) return settlement;
    readEvent(sseBuf + decoder.decode());
    const estimatedTokens = outputChars ? Math.min(reservedTokens, inputBudget + Math.ceil(outputChars * 1.2)) : 0;
    return finish(exactTokens || estimatedTokens);
  }

  function cancelStream(reason) {
    cancelled = true;
    const billing = finishStream();
    reader.cancel(reason).catch(() => {});
    return billing;
  }

  const stream = new ReadableStream({
    start(controller) {
      onAbort = () => {
        controller.error(clientSignal.reason);
        void cancelStream(clientSignal.reason);
      };
      if (!clientSignal) return;
      clientSignal.addEventListener('abort', onAbort, { once: true });
      if (clientSignal.aborted) onAbort();
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (cancelled) return;
        if (done) {
          const result = await finishStream();
          if (cancelled) return;
          if (result) controller.enqueue(encoder.encode(`\ndata: ${JSON.stringify({ zhifeiji_quota: result })}\n\n`));
          controller.close();
          return;
        }
        const lines = (sseBuf + decoder.decode(value, { stream: true })).split('\n');
        sseBuf = lines.pop() || '';
        for (const line of lines) readEvent(line);
        controller.enqueue(value);
      } catch (error) {
        if (cancelled) return;
        await finishStream();
        if (!cancelled) controller.error(error);
      }
    },
    cancel: cancelStream,
  });

  const outHeaders = new Headers({
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    'x-ai-remaining-tokens': String(quota.remaining_tokens ?? ''),
    'x-ai-limit-tokens': String(quota.limit_tokens ?? ''),
    'x-ai-period': String(quota.period || 'week'),
    'x-ai-sub': quota.is_sub ? '1' : '0',
    ...corsHeaders(request),
  });

  return new Response(stream, { status: 200, headers: outHeaders });
}
