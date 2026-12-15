import assert from 'node:assert/strict';
import { databaseTest, fixture, value } from './fixture.mjs';
import { readMigration } from './postgres.mjs';

databaseTest('v2.15 四档订阅体系与全订阅解锁角色扮演 · 幂等、叠加与防篡改', async (t) => {
  const { db, a, ids } = await fixture(t, ['hot_posts', 'ai_reservation_attempt']);
  await db.query('create table auth.users(id uuid primary key, created_at timestamptz not null)');
  await db.query(readMigration('v2_13_invites_migration'));
  await db.query(readMigration('v2_12_9_roleplay_migration'));

  const sql = readMigration('v2_15_tiers_roleplay_migration');
  await db.query(sql);
  await db.query(sql);

  const plans = (
    await db.query(
      'select id, days, price_cny::float as price, tier, total_tokens::bigint as tokens, max_sessions from campus_pay_plans where active order by sort_order'
    )
  ).rows;
  assert.deepEqual(
    plans.map((p) => [p.id, p.days, p.price, p.tier, Number(p.tokens), p.max_sessions]),
    [
      ['ai_plus', 7, 1.9, 'plus', 10000000, 3],
      ['ai_pro', 30, 6.9, 'pro', 50000000, 5],
      ['ai_max', 30, 11.9, 'max', 100000000, 8],
      ['ai_ultra', 90, 49.9, 'ultra', 500000000, 12],
    ]
  );

  // 免费用户：10 万/周、1 会话、角色扮演锁定
  const freeSt = await value(a, 'campus_ai_status()');
  const freeRp = await value(a, 'campus_ai_roleplay_status()');
  assert.equal(freeSt.tier, 'free');
  assert.equal(Number(freeSt.limit_tokens), 100000);
  assert.equal(freeSt.max_sessions, 1);
  assert.equal(freeRp.allowed, false);

  // 普通用户尝试直接篡改自己的档位与额度池必须被列权限或触发器拦截
  await assert.rejects(
    () =>
      a.query(
        "update campus_profiles set ai_tier='ultra', ai_pool_limit=500000000, ai_max_sessions=12 where id=$1",
        [ids.a]
      ),
    /permission denied/
  );
  const afterTamper = (
    await db.query('select ai_tier, ai_pool_limit, ai_max_sessions from campus_profiles where id=$1', [ids.a])
  ).rows[0];
  assert.equal(afterTamper.ai_tier, '');
  assert.equal(Number(afterTamper.ai_pool_limit), 0);
  assert.equal(afterTamper.ai_max_sessions, 1);

  // 开通 Plus (7天 1000万 tok, 3 会话)：角色扮演立刻解锁
  await db.query(
    "insert into campus_pay_orders(uid, plan_id, plan_name, days, channel, amount, base_amount, code, status, expires_at) values($1,'ai_plus','Plus · 7天',7,'wechat',1.9,1.9,'100001','open',now()+interval '10 min')",
    [ids.a]
  );
  await db.query("update campus_profiles set ai_expires_at = now() + interval '7 days' where id = $1", [ids.a]);
  await db.query("update campus_pay_orders set status='paid' where code='100001'");

  const plusSt = await value(a, 'campus_ai_status()');
  const plusRp = await value(a, 'campus_ai_roleplay_status()');
  assert.equal(plusSt.is_sub, true);
  assert.equal(plusSt.tier, 'plus');
  assert.equal(plusSt.period, 'plan');
  assert.equal(Number(plusSt.limit_tokens), 10000000);
  assert.equal(plusSt.max_sessions, 3);
  assert.equal(plusRp.allowed, true);

  // 有效期内升级 Ultra (90天 5亿 tok, 12 会话)：额度池累加为 5.1 亿，档位升为 ultra，会话升为 12
  await db.query(
    "insert into campus_pay_orders(uid, plan_id, plan_name, days, channel, amount, base_amount, code, status, expires_at) values($1,'ai_ultra','Ultra · 90天',90,'wechat',49.9,49.9,'100002','open',now()+interval '10 min')",
    [ids.a]
  );
  await db.query("update campus_profiles set ai_expires_at = ai_expires_at + interval '90 days' where id = $1", [ids.a]);
  await db.query("update campus_pay_orders set status='paid' where code='100002'");

  const ultraSt = await value(a, 'campus_ai_status()');
  assert.equal(ultraSt.tier, 'ultra');
  assert.equal(Number(ultraSt.limit_tokens), 510000000);
  assert.equal(ultraSt.max_sessions, 12);
});
