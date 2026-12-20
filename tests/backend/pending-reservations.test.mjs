import assert from 'node:assert/strict';
import { databaseTest, fixture, value } from './fixture.mjs';
import { readMigration } from './postgres.mjs';

databaseTest('激活体验卡检查未结算请求时跳过历史账单，迁移与回退可重跑', async (t) => {
  const { db, ids } = await fixture(t, ['hot_posts', 'ai_reservation_attempt']);
  await db.query(
    `
    insert into campus_ai_reservations
      (id, uid, period_key, period, token_limit, is_sub, reserved_tokens, settled_tokens, settled_at)
    select gen_random_uuid(), $1, 'T:test', 'trial', 500000, false, 1, 1, now()
    from generate_series(1,25000)`,
    [ids.a]
  );
  await db.query(
    `
    insert into campus_ai_reservations (id,uid,period_key,period,token_limit,is_sub,reserved_tokens)
    values (gen_random_uuid(),$1,'T:test','trial',500000,false,1)`,
    [ids.a]
  );
  await db.query('analyze campus_ai_reservations');
  const probe = async () => {
    const plan = await db.query(
      `
      explain (analyze, buffers, format json) select 1 from campus_ai_reservations
      where uid=$1 and period_key='T:test' and settled_at is null`,
      [ids.a]
    );
    const root = plan.rows[0]['QUERY PLAN'][0].Plan;
    assert.equal(root['Actual Rows'], 1);
    return root;
  };
  const before = await probe();
  const install = readMigration('ai_pending_reservations_migration');
  for (let i = 0; i < 2; i++) await db.query(install);
  const after = await probe();
  assert.match(JSON.stringify(after), /campus_ai_open_by_owner_period/);
  const blocks = (p) => p['Shared Hit Blocks'] + p['Shared Read Blocks'];
  t.diagnostic('查询访问的数据页数 ' + blocks(before) + ' → ' + blocks(after));
  assert.ok(blocks(after) < blocks(before));
  const rollback = readMigration('rollback/ai_pending_reservations_rollback');
  for (let i = 0; i < 2; i++) await db.query(rollback);
  assert.equal(await value(db, "to_regclass('public.campus_ai_open_by_owner_period')"), null);
  assert.equal(await value(db, '(select count(*)::int from campus_ai_reservations)'), 25001);
  await probe();
});
