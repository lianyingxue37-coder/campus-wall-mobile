// Exercise the edge handlers against the migrated PostgreSQL ledger. No live HTTP, no real accounts.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { onRequest as chat } from '../../functions/api/ai/chat.js';
import { onRequest as pay } from '../../functions/api/pay/afdian.js';
import { databaseTest, fixture, value } from './fixture.mjs';

const migrations = [
  'hot_posts',
  'payment_order_lifecycle',
  'ai_reservation_attempt',
  'community_discovery',
  'message_paging',
  'activity_rules',
];

databaseTest('五份迁移合并，边缘函数与本地 PostgreSQL 联调', async (t) => {
  const { db, ids, a, b, anon, rollback, migrate } = await fixture(t, migrations);
  const env = {
    SUPABASE_UPSTREAM_URL: 'https://db.example.invalid',
    DEEPSEEK_API_KEY: 'mock-key',
    AFDIAN_USER_ID: 'mock-creator',
    AFDIAN_TOKEN: 'mock-token',
    CAMPUS_AI_LEDGER_SECRET: randomBytes(24).toString('hex'),
  };
  await db.query("insert into campus_ai_ledger_config values (1,sha256(convert_to($1,'UTF8')))", [
    env.CAMPUS_AI_LEDGER_SECRET,
  ]);
  await db.query(`insert into campus_settings(key,value) values
    ('afdian_pay','{"enabled":true,"links":{"ai_30d":"https://ifdian.net/a/test"}}')`);
  const userAuth = 'Bearer mock-only-user-credential-0000000000';
  const pending = [];
  const context = (path, body) => ({
    request: new Request('https://app.example.invalid' + path, {
      method: 'POST',
      headers: { authorization: userAuth, apikey: 'test-only', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    env,
    waitUntil: (p) => pending.push(p),
  });

  const order = await value(a, "campus_pay_order_create('ai_30d','afdian')");
  const trade = { out_trade_no: 'test-not-a-real-trade', status: 2, total_amount: order.amount, remark: order.code };
  const sql = {
    campus_ai_reserve_attempt: ['p_id', 'p_tokens', 'p_secret', 'p_attempt'],
    campus_ai_release_attempt: ['p_id', 'p_attempt', 'p_secret'],
    campus_ai_settle: ['p_id', 'p_tokens', 'p_secret'],
    campus_ai_roleplay_status: [],
    campus_pay_afdian_receipts: ['p_secret', 'p_orders'],
  };
  let lostResponse = '';
  let modelCalls = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'https://afdian.com/api/open/query-order') {
      return Response.json({ ec: 200, data: { list: [trade] } });
    }
    if (url === 'https://api.deepseek.com/chat/completions') {
      modelCalls++;
      return new Response(
        'data: {"choices":[{"delta":{"content":"本地答复"}}]}\n\ndata: {"usage":{"total_tokens":189}}\n\ndata: [DONE]\n\n'
      );
    }
    assert.equal(new URL(url).origin, env.SUPABASE_UPSTREAM_URL);
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: ids.a });
    const name = new URL(url).pathname.split('/').at(-1);
    assert.ok(Object.hasOwn(sql, name));
    const body = JSON.parse(init.body);
    const args = sql[name].map((k) => (k === 'p_orders' ? JSON.stringify(body[k]) : body[k]));
    const role = init.headers.authorization === userAuth ? a : anon;
    const expr = name + '(' + args.map((_, i) => '$' + (i + 1)).join(',') + ')';
    const result = await value(role, expr, args);
    if (name === lostResponse) {
      lostResponse = '';
      throw new TypeError('response lost after COMMIT');
    }
    return Response.json(result);
  });
  const send = (requestId) =>
    chat(
      context('/api/ai/chat', {
        requestId,
        messages: [{ role: 'user', content: '你好' }],
        roleplay: { name: '小猫', persona: '你是图书馆里热爱读书的小猫。' },
      })
    );
  const status = () => value(a, 'campus_ai_status()');

  await t.test('月卡从拒绝到开通，回调与查单重试只发放一次', async () => {
    assert.equal((await send(randomUUID())).status, 403);
    const hook = () => pay(context('/api/pay/afdian', { data: { order: { out_trade_no: trade.out_trade_no } } }));
    assert.equal((await (await hook()).json()).ec, 200);
    const paid = await status();
    assert.equal(paid.is_sub, true);
    assert.equal((await value(b, 'campus_ai_status()')).is_sub, false);
    assert.equal((await (await pay(context('/api/pay/afdian?action=sync', {}))).json()).ok, true);
    assert.equal((await (await hook()).json()).ec, 200);
    assert.equal((await status()).expires_at, paid.expires_at);
    assert.equal(await value(db, '(select count(*)::int from campus_pay_receipts)'), 1);
    assert.equal((await value(a, 'campus_pay_order_state($1)', [order.id])).can_pay, false);
  });
  await t.test('预留提交后断网释放，结算提交后断网重试只扣一次', async () => {
    lostResponse = 'campus_ai_reserve_attempt';
    assert.equal((await send(randomUUID())).status, 502);
    await Promise.all(pending);
    assert.equal(modelCalls, 0);
    assert.equal((await status()).used_tokens, 0);
    lostResponse = 'campus_ai_settle';
    const id = randomUUID();
    const result = await send(id);
    assert.match(await result.text(), /"spent_tokens":189/);
    await Promise.all(pending);
    assert.equal((await send(id)).status, 409);
    assert.equal((await status()).used_tokens, 189);
    assert.equal(modelCalls, 1);
  });
  await t.test('旧版发布、收藏、活动和投票共用同一动态投影', async () => {
    const post = randomUUID();
    await a.query(
      `insert into campus_posts(id,type,author_id,author_name,content,meta)
      values($1,'carpool',$2,'甲','一起运动','{"capacity":2,"carpoolKind":"运动搭子"}')`,
      [post, ids.a]
    );
    await value(b, "campus_post_action($1,'carpool',true)", [post]);
    await value(b, 'campus_set_bookmark($1,true)', [post]);
    const direct = await value(b, 'campus_post_by_id($1)', [post]);
    const legacy = await value(b, '(select * from campus_feed() limit 1)');
    assert.deepEqual(direct, legacy);
    assert.equal(legacy.meta.takenSeats, 2);
    assert.equal(legacy.bookmarked, true);
    assert.equal(legacy.meta.joined, true);
    const poll = randomUUID();
    await a.query(
      `insert into campus_posts(id,type,author_id,author_name,content,meta)
      values ($1,'poll',$2,'甲','选一个', $3)`,
      [
        poll,
        ids.a,
        JSON.stringify({
          options: [{ label: '甲' }, { label: '乙' }],
          endsAt: new Date(Date.now() + 300000).toISOString(),
        }),
      ]
    );
    const row = await value(b, 'campus_post_by_id($1)', [poll]);
    assert.equal(Date.parse(row.poll_ends_at), Date.parse(row.meta.endsAt));
  });
  await t.test('逆序回滚、重新安装，订单、额度与收藏都保留', async () => {
    await rollback();
    assert.equal((await status()).used_tokens, 189);
    assert.equal(await value(db, "(select count(*)::int from campus_pay_orders where status='paid')"), 1);
    assert.equal(await value(anon, '(select count(*)::int from campus_feed())'), 2);
    await migrate();
    assert.equal(await value(b, "(select count(*)::int from campus_feed_page(p_scope=>'saved'))"), 1);
    assert.equal((await value(a, 'campus_ai_roleplay_status()')).allowed, true);
  });
});
