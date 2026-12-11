/**
 * 纸飞机校园墙（子华 × 三彩）·「蓝色大肥鱼」DeepSeek 大模型纯文字对话边缘接口 (/api/ai/chat)
 * - 兼容 Cloudflare Pages 与腾讯云 EdgeOne Pages
 * - DeepSeek API Key 仅存在服务端环境变量（DEEPSEEK_API_KEY），绝不暴露前端
 * - 按真实 Token 额度计量：Free 每周 100,000 tok（周一 0 点刷新），升级订阅后每天 1,000,000 tok（每日 0 点刷新）
 * - 开启 stream_options.include_usage 精准采集 DeepSeek 实际账单 total_tokens，流式结束原子记账并回传剩余额度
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

export async function onRequest(context) {
  const { request, env } = context;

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

  // 1. 对话前校验当前用户的 Token 额度是否充足（免费 10万/周，订阅 100万/天）
  let quota;
  try {
    const qRes = await fetch(`${sbBase}/rest/v1/rpc/campus_ai_check`, {
      method: 'POST',
      headers: {
        apikey: apiKey,
        authorization: authHeader,
        'content-type': 'application/json',
      },
      body: '{}',
    });
    if (!qRes.ok) {
      return jsonResp(request, 401, { code: 'AUTH_INVALID', error: '登录状态已过期，请重新登录纸飞机账号' });
    }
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
    const isSub = Boolean(quota && quota.is_sub);
    const limTxt = formatTokWan(quota && quota.limit_tokens);
    return jsonResp(request, 429, {
      code: 'QUOTA_EXCEEDED',
      error: isSub
        ? `今天的 ${limTxt} tok 大模型额度已用完，明天零点自动刷新～`
        : `本周免费的 ${limTxt} tok 额度已用完啦，升级订阅即可解锁每天 100万 tok 畅聊！`,
      quota,
    });
  }

  // 2. 转发 DeepSeek 官方大模型 API（开启 stream_options.include_usage 获取精确账单 Token）
  const wantDeep = Boolean(body && body.deepThink && quota.is_sub);
  const model = wantDeep ? 'deepseek-reasoner' : 'deepseek-chat';
  const promptChars = SYSTEM_PROMPT.length + cleanMessages.reduce((acc, m) => acc + m.content.length, 0);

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
    });
  } catch {
    return jsonResp(request, 502, { error: '连接 DeepSeek 大模型网络波动，请稍后重试' });
  }

  if (!dsRes.ok) {
    const errText = await dsRes.text().catch(() => '');
    return jsonResp(request, 502, {
      error: '蓝色大肥鱼思考卡壳了，请稍后再试',
      detail: errText.slice(0, 160),
    });
  }

  // 3. 零延迟流式透传，同时采集 DeepSeek 返回的真实 total_tokens 并在流尾原子入账 + 回传最新剩余额度
  const decoder = new TextDecoder('utf-8');
  const encoder = new TextEncoder();
  let sseBuf = '';
  let exactTokens = 0;
  let outputChars = 0;

  const transform = new TransformStream({
    transform(chunk, controller) {
      controller.enqueue(chunk);
      sseBuf += decoder.decode(chunk, { stream: true });
      const lines = sseBuf.split('\n');
      sseBuf = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;
        try {
          const obj = JSON.parse(dataStr);
          const delta = obj && obj.choices && obj.choices[0] && obj.choices[0].delta;
          if (delta) {
            if (typeof delta.content === 'string') outputChars += delta.content.length;
            if (typeof delta.reasoning_content === 'string') outputChars += delta.reasoning_content.length;
          }
          if (obj && obj.usage && Number(obj.usage.total_tokens) > 0) {
            exactTokens = Number(obj.usage.total_tokens);
          }
        } catch {}
      }
    },
    async flush(controller) {
      const billedTokens = exactTokens > 0 ? exactTokens : Math.max(120, Math.round((promptChars + outputChars) * 1.15));
      try {
        const recRes = await fetch(`${sbBase}/rest/v1/rpc/campus_ai_record_tokens`, {
          method: 'POST',
          headers: {
            apikey: apiKey,
            authorization: authHeader,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ p_tokens: billedTokens }),
        });
        if (recRes.ok) {
          const rec = await recRes.json();
          controller.enqueue(encoder.encode(`\ndata: ${JSON.stringify({ zhifeiji_quota: rec })}\n\n`));
        }
      } catch {}
    },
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

  return new Response(dsRes.body.pipeThrough(transform), { status: 200, headers: outHeaders });
}
