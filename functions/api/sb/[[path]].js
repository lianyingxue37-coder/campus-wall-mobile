/**
 * Cloudflare Pages Edge Function: 同源高速反代 /api/sb/* -> Supabase
 * 优势：
 * 1. 同源请求完全消除浏览器 CORS OPTIONS 预检（每次写操作直接省掉 1 次跨国往返！）
 * 2. 复用 Cloudflare 边缘到亚洲节点的持久骨干连接，大幅降低国内直连丢包与握手延迟
 */
const DEFAULT_UPSTREAM = 'https://wrybcmfmxugsjfmphmmd.supabase.co';

export async function onRequest(context) {
  const { request, env, params } = context;

  // 处理跨域预检（兼容 Capacitor App 或自定义域名接入）
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': request.headers.get('origin') || '*',
        'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
        'access-control-allow-headers':
          request.headers.get('access-control-request-headers') ||
          'apikey, authorization, content-type, prefer, accept, x-client-info, x-upsert, range',
        'access-control-max-age': '86400',
      },
    });
  }

  const upstreamBase = (env && env.SUPABASE_UPSTREAM_URL ? env.SUPABASE_UPSTREAM_URL : DEFAULT_UPSTREAM).replace(/\/+$/, '');

  const pathParts = params.path ? (Array.isArray(params.path) ? params.path : [params.path]) : [];
  const subPath = pathParts.join('/');
  const inUrl = new URL(request.url);
  const targetUrl = `${upstreamBase}/${subPath}${inUrl.search}`;

  const headers = new Headers();
  const forwardNames = [
    'apikey',
    'authorization',
    'content-type',
    'prefer',
    'accept',
    'x-client-info',
    'x-upsert',
    'range',
  ];
  for (const name of forwardNames) {
    const val = request.headers.get(name);
    if (val !== null) headers.set(name, val);
  }

  const init = {
    method: request.method,
    headers,
    redirect: 'follow',
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  const upstreamResp = await fetch(targetUrl, init);
  const outHeaders = new Headers(upstreamResp.headers);
  outHeaders.delete('content-encoding');
  outHeaders.delete('content-length');
  outHeaders.set('cache-control', 'no-store');
  const reqOrigin = request.headers.get('origin');
  if (reqOrigin) {
    outHeaders.set('access-control-allow-origin', reqOrigin);
  }

  return new Response(upstreamResp.body, {
    status: upstreamResp.status,
    statusText: upstreamResp.statusText,
    headers: outHeaders,
  });
}
