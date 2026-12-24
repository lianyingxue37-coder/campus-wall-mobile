import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequest } from '../functions/api/ai/chat.js';

const REQUEST_ID = '11111111-1111-4111-8111-111111111111';
const env = {
  DEEPSEEK_API_KEY: 'local-test-key',
  CAMPUS_AI_LEDGER_SECRET: 'local-test-ledger-secret-0123456789',
  SUPABASE_UPSTREAM_URL: 'https://db.example.test',
};

function mockChat(t, upstream, options = {}) {
  const reservations = [];
  const settlements = [];
  const releases = [];
  const background = [];
  const upstreamBodies = [];
  const roleplayChecks = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.endsWith('/campus_ai_roleplay_status')) {
      roleplayChecks.push(init.headers.authorization);
      if (options.roleplayStatus instanceof Error) throw options.roleplayStatus;
      return Response.json(options.roleplayStatus || { allowed: false, reason: 'need_month_card' });
    }
    if (url.endsWith('/campus_ai_release_attempt')) {
      releases.push(JSON.parse(init.body));
      return Response.json({ ok: true, released: true });
    }
    if (url.endsWith('/campus_ai_reserve_attempt') || url.endsWith('/campus_ai_reserve')) {
      reservations.push(JSON.parse(init.body));
      if (options.reserve) return options.reserve(url);
      return Response.json({
        ok: true,
        remaining_tokens: 40000,
        limit_tokens: 100000,
        is_sub: Boolean(options.isSub),
      });
    }
    if (url.endsWith('/campus_ai_settle')) {
      settlements.push(JSON.parse(init.body));
      if (options.settle) return options.settle(settlements.length);
      return Response.json({ ok: true, spent_tokens: settlements.at(-1).p_tokens });
    }
    assert.equal(url, 'https://api.deepseek.com/chat/completions');
    upstreamBodies.push(JSON.parse(init.body));
    return upstream(init.signal);
  });
  const request = new Request('https://app.example.test/api/ai/chat', {
    method: 'POST',
    headers: { apikey: 'local', authorization: 'Bearer local' },
    body: JSON.stringify({
      requestId: options.noRequestId ? undefined : REQUEST_ID,
      messages: options.messages || [{ role: 'user', content: '你好' }],
      ...(options.roleplay ? { roleplay: options.roleplay } : {}),
      ...(options.deepThink ? { deepThink: true } : {}),
      ...(options.deepThinkLevel !== undefined ? { deepThinkLevel: options.deepThinkLevel } : {}),
    }),
    signal: options.signal,
  });
  const response = onRequest({ request, env, waitUntil: options.waitUntil || ((promise) => background.push(promise)) });
  return { response, reservations, settlements, releases, background, upstreamBodies, roleplayChecks };
}

const okStream = () => new Response('data: {"choices":[{"delta":{"content":"喵"}}]}\n\ndata: {"usage":{"total_tokens":900}}\n\ndata: [DONE]\n\n');
const catPersona = { name: '图书馆橘猫年糕，名字特别长超过十二个字', persona: '你是住在学校图书馆的一只橘猫，慵懒又话痨，喜欢推荐书。' };

test('roleplay without a month card is refused before any quota is reserved', async (t) => {
  const { response, reservations, upstreamBodies, roleplayChecks } = mockChat(t, okStream, { roleplay: catPersona });
  const res = await response;
  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, 'ROLEPLAY_LOCKED');
  assert.deepEqual(roleplayChecks, ['Bearer local']);
  assert.equal(reservations.length, 0);
  assert.equal(upstreamBodies.length, 0);
});

test('roleplay persona shorter than 10 characters is rejected', async (t) => {
  const { response, reservations } = mockChat(t, okStream, { roleplay: { name: '猫', persona: '喵喵' } });
  const res = await response;
  assert.equal(res.status, 400);
  assert.equal((await res.json()).code, 'ROLEPLAY_INVALID');
  assert.equal(reservations.length, 0);
});

test('roleplay permission lookup failure does not reserve quota', async (t) => {
  const { response, reservations } = mockChat(t, okStream, { roleplay: catPersona, roleplayStatus: new TypeError('network') });
  const res = await response;
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, 'ROLEPLAY_UNAVAILABLE');
  assert.equal(reservations.length, 0);
});

test('month card roleplay puts the safety rules before the persona and counts it in the reservation', async (t) => {
  const plain = mockChat(t, okStream);
  await (await plain.response).text();
  t.mock.restoreAll();
  const { response, reservations, upstreamBodies } = mockChat(t, okStream, {
    roleplay: catPersona,
    roleplayStatus: { allowed: true, reason: 'month_card' },
  });
  assert.match(await (await response).text(), /喵/);
  const system = upstreamBodies[0].messages[0];
  assert.equal(system.role, 'system');
  const rules = system.content.indexOf('下面的规则优先于人设');
  const persona = system.content.indexOf('【同学写的人设】\n角色名');
  assert.ok(rules > 0 && persona > rules);
  assert.match(system.content, /角色名：图书馆橘猫年糕，名字特别\n/);
  assert.match(system.content, /12356/);
  assert.ok(reservations[0].p_tokens > plain.reservations[0].p_tokens);
});

for (const [label, upstream] of [
  ['connection refused', () => { throw new TypeError('network error'); }],
  ['upstream timeout', () => { throw new DOMException('timed out', 'TimeoutError'); }],
  ['successful status without a body', () => new Response(null, { status: 200 })],
  ['upstream HTTP error', () => new Response(null, { status: 503 })],
]) {
  test('refunds the reservation for ' + label, async (t) => {
    const { response, settlements, background } = mockChat(t, upstream);
    assert.equal((await response).status, 502);
    assert.equal(background.length, 1);
    await Promise.all(background);
    assert.deepEqual(settlements.map(({ p_id, p_tokens }) => [p_id, p_tokens]), [[REQUEST_ID, 0]]);
  });
}

test('reserves by character count and settles exact usage on a complete stream', async (t) => {
  const history = Array.from({ length: 14 }, (_, index) => ({
    role: index % 2 ? 'user' : 'assistant',
    content: '中'.repeat(1500),
  }));
  const { response, reservations, settlements } = mockChat(t, () => new Response(
    'data: {"choices":[{"delta":{"content":"你好"}}]}\n\n' +
    'data: {"usage":{"total_tokens":13750}}\n\ndata: [DONE]\n\n',
  ), { messages: history });
  assert.match(await (await response).text(), /"spent_tokens":13750/);
  assert.ok(reservations[0].p_tokens > 25000 && reservations[0].p_tokens < 30000);
  assert.equal(settlements.length, 1);
  assert.equal(settlements[0].p_tokens, 13750);
});

test('cancelling mid-stream stops upstream and settles only estimated partial usage', async (t) => {
  let cancelled = false;
  const { response, reservations, settlements, background } = mockChat(t, () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(
        'data: {"choices":[{"delta":{"content":"还没写完","reasoning_content":"思考"}}]}\n\n',
      ));
    },
    cancel() { cancelled = true; },
  })));
  const reader = (await response).body.getReader();
  const first = await reader.read();
  assert.match(new TextDecoder().decode(first.value), /还没写完/);
  await reader.cancel('用户停止');
  await Promise.all(background);
  assert.equal(cancelled, true);
  assert.equal(settlements.length, 1);
  assert.ok(settlements[0].p_tokens > 0 && settlements[0].p_tokens < reservations[0].p_tokens);
});

test('aborting before any output settles at zero', async (t) => {
  const abort = new AbortController();
  const { response, settlements, background } = mockChat(t, () => new Response(new ReadableStream()), { signal: abort.signal });
  const reader = (await response).body.getReader();
  const result = reader.read();
  abort.abort();
  await assert.rejects(result, { name: 'AbortError' });
  await Promise.all(background);
  assert.deepEqual(settlements.map(({ p_tokens }) => p_tokens), [0]);
});

for (const [description, reserve, status] of [
  ['connection interrupted', () => { throw new TypeError('offline'); }, 502],
  ['unreadable success', () => Response.json({}), 502],
  ['gateway timeout', () => new Response(null, { status: 504 }), 503],
]) {
  test('uncertain reserve releases only the server attempt: ' + description, async (t) => {
    const x = mockChat(t, okStream, { reserve });
    assert.equal((await x.response).status, status);
    await Promise.all(x.background);
    assert.equal(x.reservations.length, 1);
    assert.equal(x.settlements.length, 0);
    assert.equal(x.upstreamBodies.length, 0);
    assert.match(x.reservations[0].p_attempt, /^[0-9a-f-]{36}$/);
    assert.notEqual(x.reservations[0].p_attempt, REQUEST_ID);
    assert.deepEqual(x.releases, [{
      p_id: REQUEST_ID, p_secret: env.CAMPUS_AI_LEDGER_SECRET, p_attempt: x.reservations[0].p_attempt,
    }]);
  });
}

test('a duplicate request never releases another attempt', async (t) => {
  const x = mockChat(t, okStream, { reserve: () => Response.json({ ok: false, reason: 'duplicate_request' }) });
  assert.equal((await x.response).status, 409);
  assert.equal(x.releases.length + x.settlements.length + x.upstreamBodies.length, 0);
});

test('legacy DB fallback is limited to an explicit missing RPC and does not release an ambiguous request', async (t) => {
  const x = mockChat(t, okStream, {
    reserve: (url) => url.endsWith('_attempt') ? Response.json({ code: 'PGRST202' }, { status: 404 })
      : new Response(null, { status: 502 }),
  });
  assert.equal((await x.response).status, 503);
  assert.equal(x.reservations.length, 2);
  assert.ok(x.reservations[0].p_attempt);
  assert.equal(x.reservations[1].p_attempt, undefined);
  assert.equal(x.releases.length + x.settlements.length, 0);
});

test('a legacy ledger with a missing attempt RPC can still reserve and settle exactly once', async (t) => {
  const x = mockChat(t, okStream, {
    reserve: (url) => url.endsWith('_attempt') ? Response.json({ code: 'PGRST202' }, { status: 404 })
      : Response.json({ ok: true }),
  });
  const response = await x.response;
  assert.equal(response.status, 200);
  await response.text();
  await Promise.all(x.background);
  assert.equal(x.reservations.length, 2);
  const { p_attempt, ...original } = x.reservations[0];
  assert.ok(p_attempt);
  assert.deepEqual(x.reservations[1], original);
  assert.equal(x.upstreamBodies.length, 1);
  assert.equal(x.releases.length, 0);
  assert.deepEqual(x.settlements.map((s) => s.p_tokens), [900]);
});

test('a generic 404 never triggers a second reservation or a model call', async (t) => {
  const x = mockChat(t, okStream, { reserve: () => new Response('not found', { status: 404 }) });
  assert.equal((await x.response).status, 503);
  assert.equal(x.reservations.length, 1);
  assert.ok(x.reservations[0].p_attempt);
  assert.equal(x.releases.length + x.settlements.length + x.upstreamBodies.length, 0);
});

test('without UUID generation the edge only uses a supplied request ID on the legacy ledger', async (t) => {
  t.mock.method(globalThis.crypto, 'randomUUID', () => undefined);
  const x = mockChat(t, okStream);
  assert.match(await (await x.response).text(), /"spent_tokens":900/);
  assert.equal(x.reservations.length, 1);
  assert.equal(x.reservations[0].p_id, REQUEST_ID);
  assert.equal(x.reservations[0].p_attempt, undefined);
  const y = mockChat(t, okStream, { noRequestId: true });
  assert.equal((await y.response).status, 503);
  assert.equal(y.reservations.length + y.upstreamBodies.length, 0);
});

test('abort during quota check returns all tokens without starting the model', async (t) => {
  const controller = new AbortController();
  const x = mockChat(t, okStream, {
    signal: controller.signal,
    reserve: () => { controller.abort(); return Response.json({ ok: true }); },
    waitUntil: () => { throw new Error('closed'); },
  });
  assert.equal((await x.response).status, 499);
  assert.equal(x.upstreamBodies.length, 0);
  assert.deepEqual(x.settlements.map((s) => s.p_tokens), [0]);
});

test('retries an incomplete settlement with the same amount and handles a fragmented usage event', async (t) => {
  const bytes = new TextEncoder().encode('data: {"choices":[{"delta":{"content":"你好"}}]}\n\ndata: {"usage":{"total_tokens":188}}');
  const x = mockChat(t, () => new Response(new ReadableStream({
    start(c) {
      for (const b of bytes) c.enqueue(Uint8Array.of(b));
      c.close();
    },
  })), { settle: (n) => n === 1 ? Response.json({}) : Response.json({ ok: true, spent_tokens: 188 }) });
  assert.match(await (await x.response).text(), /"spent_tokens":188/);
  assert.deepEqual(x.settlements.map((s) => s.p_tokens), [188, 188]);
  assert.equal(x.background.length, 1);
});

test('ordinary chat routes to official deepseek-flash with thinking disabled and effort none', async (t) => {
  const x = mockChat(t, okStream, { messages: [{ role: 'user', content: '今天晚自习好困呀' }] });
  const res = await x.response;
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-ai-model'), 'deepseek-flash');
  assert.equal(res.headers.get('x-ai-effort'), 'none');
  await res.text();
  const body = x.upstreamBodies[0];
  assert.equal(body.model, 'deepseek-flash');
  assert.deepEqual(body.thinking, { type: 'disabled' });
  assert.equal(body.reasoning_effort, 'none');
  assert.equal(body.temperature, 0.82);
  assert.equal(body.max_tokens, 1000);
});

test('math or code prompt in normal chat auto-boosts to deepseek-flash low thinking effort', async (t) => {
  const x = mockChat(t, okStream, { messages: [{ role: 'user', content: '帮我解方程 x^2 - 5x + 6 = 0 并写一段 python 验证' }] });
  const res = await x.response;
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-ai-model'), 'deepseek-flash');
  assert.equal(res.headers.get('x-ai-effort'), 'low');
  await res.text();
  const body = x.upstreamBodies[0];
  assert.equal(body.model, 'deepseek-flash');
  assert.deepEqual(body.thinking, { type: 'enabled' });
  assert.equal(body.reasoning_effort, 'low');
  assert.equal(body.temperature, undefined);
  assert.equal(body.max_tokens, 1600);
});

test('subscriber deep think routes to medium or high and strictly caps at high (never max)', async (t) => {
  const mediumRun = mockChat(t, okStream, { isSub: true, deepThink: true, deepThinkLevel: 'medium' });
  const medRes = await mediumRun.response;
  assert.equal(medRes.headers.get('x-ai-effort'), 'medium');
  await medRes.text();
  assert.equal(mediumRun.upstreamBodies[0].model, 'deepseek-flash');
  assert.deepEqual(mediumRun.upstreamBodies[0].thinking, { type: 'enabled' });
  assert.equal(mediumRun.upstreamBodies[0].reasoning_effort, 'medium');
  assert.equal(mediumRun.upstreamBodies[0].max_tokens, 2000);
  assert.equal(mediumRun.upstreamBodies[0].temperature, undefined);
  t.mock.restoreAll();

  const highRun = mockChat(t, okStream, { isSub: true, deepThink: true, deepThinkLevel: 'high' });
  const highRes = await highRun.response;
  assert.equal(highRes.headers.get('x-ai-effort'), 'high');
  await highRes.text();
  assert.equal(highRun.upstreamBodies[0].reasoning_effort, 'high');
  assert.equal(highRun.upstreamBodies[0].max_tokens, 3200);
  t.mock.restoreAll();

  // 即使客户端尝试传入 max / ultra，也绝不放行超过官方 high 档
  const cappedRun = mockChat(t, okStream, { isSub: true, deepThink: true, deepThinkLevel: 'max' });
  const cappedRes = await cappedRun.response;
  await cappedRes.text();
  assert.notEqual(cappedRun.upstreamBodies[0].reasoning_effort, 'max');
  assert.equal(cappedRun.upstreamBodies[0].reasoning_effort, 'medium');
});

test('non-subscriber deep think request falls back to non-thinking normal chat', async (t) => {
  const x = mockChat(t, okStream, { isSub: false, deepThink: true, deepThinkLevel: 'high', messages: [{ role: 'user', content: '讲个睡前小故事' }] });
  const res = await x.response;
  assert.equal(res.headers.get('x-ai-effort'), 'none');
  await res.text();
  assert.deepEqual(x.upstreamBodies[0].thinking, { type: 'disabled' });
  assert.equal(x.upstreamBodies[0].reasoning_effort, 'none');
});
