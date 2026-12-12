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
  const background = [];
  const upstreamBodies = [];
  const roleplayChecks = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.endsWith('/campus_ai_roleplay_status')) {
      roleplayChecks.push(init.headers.authorization);
      if (options.roleplayStatus instanceof Error) throw options.roleplayStatus;
      return Response.json(options.roleplayStatus || { allowed: false, reason: 'need_month_card' });
    }
    if (url.endsWith('/campus_ai_reserve')) {
      reservations.push(JSON.parse(init.body));
      return Response.json({ ok: true, remaining_tokens: 40000, limit_tokens: 100000 });
    }
    if (url.endsWith('/campus_ai_settle')) {
      settlements.push(JSON.parse(init.body));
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
      requestId: REQUEST_ID,
      messages: options.messages || [{ role: 'user', content: '你好' }],
      ...(options.roleplay ? { roleplay: options.roleplay } : {}),
    }),
    signal: options.signal,
  });
  const response = onRequest({ request, env, waitUntil: (promise) => background.push(promise) });
  return { response, reservations, settlements, background, upstreamBodies, roleplayChecks };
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
