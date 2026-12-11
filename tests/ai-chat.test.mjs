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
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.endsWith('/campus_ai_reserve')) {
      reservations.push(JSON.parse(init.body));
      return Response.json({ ok: true, remaining_tokens: 40000, limit_tokens: 100000 });
    }
    if (url.endsWith('/campus_ai_settle')) {
      settlements.push(JSON.parse(init.body));
      return Response.json({ ok: true, spent_tokens: settlements.at(-1).p_tokens });
    }
    assert.equal(url, 'https://api.deepseek.com/chat/completions');
    return upstream(init.signal);
  });
  const request = new Request('https://app.example.test/api/ai/chat', {
    method: 'POST',
    headers: { apikey: 'local', authorization: 'Bearer local' },
    body: JSON.stringify({
      requestId: REQUEST_ID,
      messages: options.messages || [{ role: 'user', content: '你好' }],
    }),
    signal: options.signal,
  });
  const response = onRequest({ request, env, waitUntil: (promise) => background.push(promise) });
  return { response, reservations, settlements, background };
}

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
