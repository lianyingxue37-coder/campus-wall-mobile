import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { onRequest } from '../functions/api/pay/afdian.js';

const env = {
  AFDIAN_USER_ID: 'creator-user-id',
  AFDIAN_TOKEN: 'local-test-token',
  CAMPUS_AI_LEDGER_SECRET: 'local-test-ledger-secret-0123456789',
  SUPABASE_UPSTREAM_URL: 'https://db.example.test',
};
const md5 = (text) => createHash('md5').update(text, 'utf8').digest('hex');
const paidOrder = {
  out_trade_no: '202612111200001234567890',
  status: 2,
  total_amount: '2.00',
  remark: '订单号 123456',
  address_person: '不应转发',
  address_phone: '不应转发',
};

function mockUpstream(t, { orders = [paidOrder], ping = true, ledgerOk = true, signedIn = true } = {}) {
  const calls = { afdian: [], ledger: [], auth: 0 };
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    if (url.startsWith('https://afdian.com/api/open/')) {
      const body = JSON.parse(init.body);
      calls.afdian.push({ path: url.slice('https://afdian.com/api/open/'.length), body, params: JSON.parse(body.params) });
      if (url.endsWith('/ping')) return Response.json(ping ? { ec: 200, em: 'pong' } : { ec: 400005, em: 'sign validation failed' });
      const params = JSON.parse(body.params);
      const list = params.out_trade_no ? orders.filter((o) => o.out_trade_no === params.out_trade_no) : orders;
      return Response.json({ ec: 200, em: '', data: { list, total_count: list.length, total_page: 1 } });
    }
    if (url === 'https://db.example.test/rest/v1/rpc/campus_pay_afdian_receipts') {
      calls.ledger.push(JSON.parse(init.body));
      return ledgerOk ? Response.json({ ok: true, results: [] }) : new Response('{"message":"denied"}', { status: 403 });
    }
    if (url === 'https://db.example.test/auth/v1/user') {
      calls.auth++;
      return signedIn ? Response.json({ id: 'user-1' }) : new Response('{}', { status: 401 });
    }
    throw new Error('unexpected fetch ' + url);
  });
  return calls;
}

const post = (path, body, headers = {}) =>
  new Request('https://campus.example.test' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const webhook = (order) => post('/api/pay/afdian', { ec: 200, em: 'ok', data: { type: 'order', order } });
const signedInHeaders = { authorization: 'Bearer local-user-access-token-0123456789' };

test('the signature format matches the example in the 爱发电 docs', () => {
  assert.equal(md5('123params{"a":333}ts1624339905user_idabc'), 'a4acc28b81598b7e5d84ebdc3e91710c');
});

for (const token of ['local-test-token', '测试密钥'.repeat(9), 'x'.repeat(23), 'y'.repeat(150)]) {
  test(`signs 爱发电 requests with MD5 (token of ${token.length} chars)`, async (t) => {
    const calls = mockUpstream(t);
    await onRequest({ request: webhook({ out_trade_no: paidOrder.out_trade_no }), env: { ...env, AFDIAN_TOKEN: token } });
    const { body } = calls.afdian[0];
    assert.equal(body.user_id, env.AFDIAN_USER_ID);
    assert.ok(Math.abs(body.ts - Date.now() / 1000) < 5);
    assert.equal(body.sign, md5(`${token}params${body.params}ts${body.ts}user_id${env.AFDIAN_USER_ID}`));
  });
}

test('a webhook only forwards the order as returned by the signed lookup', async (t) => {
  const calls = mockUpstream(t);
  const forged = { ...paidOrder, total_amount: '9999.00', remark: '999999' };
  const res = await onRequest({ request: webhook(forged), env });
  assert.deepEqual(await res.json(), { ec: 200, em: '' });
  assert.deepEqual(calls.afdian.map((c) => [c.path, c.params]), [['query-order', { out_trade_no: paidOrder.out_trade_no }]]);
  assert.equal(calls.ledger.length, 1);
  assert.equal(calls.ledger[0].p_secret, env.CAMPUS_AI_LEDGER_SECRET);
  assert.deepEqual(calls.ledger[0].p_orders, [{
    out_trade_no: paidOrder.out_trade_no, status: 2, total_amount: '2.00', remark: '订单号 123456', custom_order_id: '',
  }]);
});

test('a webhook for an order 爱发电 does not know (such as the dashboard test push) is acknowledged and ignored', async (t) => {
  const calls = mockUpstream(t, { orders: [] });
  const res = await onRequest({ request: webhook({ out_trade_no: '202106232138371083454010626' }), env });
  assert.deepEqual(await res.json(), { ec: 200, em: 'ignored' });
  assert.equal(calls.ledger.length, 0);
});

test('a webhook for an unpaid order is ignored', async (t) => {
  const calls = mockUpstream(t, { orders: [{ ...paidOrder, status: 1 }] });
  assert.equal((await (await onRequest({ request: webhook(paidOrder), env })).json()).em, 'ignored');
  assert.equal(calls.ledger.length, 0);
});

test('a malformed webhook is acknowledged without calling anything', async (t) => {
  const calls = mockUpstream(t);
  for (const body of ['not json', { data: { order: { out_trade_no: '../../x' } } }, {}]) {
    const res = await onRequest({ request: post('/api/pay/afdian', body), env });
    assert.deepEqual(await res.json(), { ec: 200, em: 'ignored' });
  }
  assert.equal(calls.afdian.length + calls.ledger.length, 0);
});

test('a webhook reports failure so 爱发电 can retry when not configured or the database fails', async (t) => {
  mockUpstream(t);
  const noToken = await onRequest({ request: webhook(paidOrder), env: { ...env, AFDIAN_TOKEN: '' } });
  assert.equal((await noToken.json()).ec, 500);
  t.mock.restoreAll();
  mockUpstream(t, { ledgerOk: false });
  const dbDown = await onRequest({ request: webhook(paidOrder), env });
  assert.equal((await dbDown.json()).ec, 500);
});

test('sync and check need a signed-in user', async (t) => {
  const calls = mockUpstream(t, { signedIn: false });
  for (const action of ['sync', 'check']) {
    assert.equal((await onRequest({ request: post('/api/pay/afdian?action=' + action, {}, signedInHeaders), env })).status, 401);
    assert.equal((await onRequest({ request: post('/api/pay/afdian?action=' + action, {}), env })).status, 401);
  }
  assert.equal(calls.afdian.length + calls.ledger.length, 0);
});

test('a missing list is an upstream error, not an empty success or a webhook acknowledgement', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'user-1' });
    if (url.endsWith('/query-order')) return Response.json({ ec: 200, data: {} });
    throw new Error('unexpected fetch');
  });
  const res = await onRequest({ request: post('/api/pay/afdian?action=sync', {}, signedInHeaders), env });
  assert.equal(res.status, 502);
  assert.equal((await (await onRequest({ request: webhook(paidOrder), env })).json()).ec, 500);
});

test('a failed database write allows immediate retry, successful sync then cools down', async (t) => {
  const failed = mockUpstream(t, { ledgerOk: false });
  const first = await onRequest({ request: post('/api/pay/afdian?action=sync', {}, signedInHeaders), env });
  assert.equal(first.status, 502);
  assert.equal(failed.ledger.length, 1);
  t.mock.restoreAll();
  const calls = mockUpstream(t, { orders: [paidOrder, { ...paidOrder, out_trade_no: 'unpaid-000001', status: 1 }] });
  const sync = () => onRequest({ request: post('/api/pay/afdian?action=sync', {}, signedInHeaders), env });
  const results = await Promise.all([sync(), sync()].map(async (response) => (await response).json()));
  assert.equal(results.filter((r) => r.ok && !r.skipped).length, 1);
  assert.equal(results.filter((r) => r.ok && r.skipped === 'cooldown').length, 1);
  assert.equal(calls.ledger.length, 1);
  assert.deepEqual(calls.afdian.map((c) => c.params), [{ page: 1 }]);
  assert.deepEqual(calls.ledger[0].p_orders.map((o) => o.out_trade_no), [paidOrder.out_trade_no]);
  const again = await onRequest({ request: post('/api/pay/afdian?action=sync', {}, signedInHeaders), env });
  assert.deepEqual(await again.json(), { ok: true, skipped: 'cooldown' });
  assert.equal(calls.afdian.length, 1);
});

test('check reports the 爱发电 signature and the database secret separately', async (t) => {
  mockUpstream(t);
  const good = await onRequest({ request: post('/api/pay/afdian?action=check', {}, signedInHeaders), env });
  assert.deepEqual(await good.json(), { ok: true, afdian: true, ledger: true });
  t.mock.restoreAll();
  const calls = mockUpstream(t, { ping: false, ledgerOk: false });
  const bad = await onRequest({ request: post('/api/pay/afdian?action=check', {}, signedInHeaders), env });
  assert.deepEqual(await bad.json(), { ok: false, afdian: false, ledger: false });
  assert.deepEqual(calls.ledger.map((c) => c.p_orders), [[]]);
  const missing = await onRequest({ request: post('/api/pay/afdian?action=check', {}, signedInHeaders), env: { ...env, AFDIAN_USER_ID: '' } });
  assert.equal(missing.status, 503);
});

test('only POST and CORS preflight are accepted', async (t) => {
  mockUpstream(t);
  const get = await onRequest({ request: new Request('https://campus.example.test/api/pay/afdian'), env });
  assert.equal(get.status, 405);
  const options = await onRequest({ request: new Request('https://campus.example.test/api/pay/afdian', { method: 'OPTIONS', headers: { origin: 'https://app.example.test' } }), env });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('access-control-allow-origin'), 'https://app.example.test');
});
