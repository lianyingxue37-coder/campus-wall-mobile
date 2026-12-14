import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { databaseTest, fixture, value } from './fixture.mjs';

databaseTest('AI 预留、用户隔离和幂等结算', async (t) => {
  const { db, a, a2, b, c, anon, ids, rollback, migrate } = await fixture(t, ['ai_reservation_attempt']);
  const secret = randomBytes(24).toString('hex');
  await db.query("insert into campus_ai_ledger_config values (1,sha256(convert_to($1,'UTF8')))", [secret]);
  const begin = (client, id, attempt, amount = 60000) =>
    value(client, 'campus_ai_reserve_attempt($1,$2,$3,$4)', [id, amount, secret, attempt]);
  const release = (client, id, attempt) =>
    value(client, 'campus_ai_release_attempt($1,$2,$3)', [id, attempt, secret]);
  const settle = (id, tokens) => value(anon, 'campus_ai_settle($1,$2,$3)', [id, tokens, secret]);
  const used = async (client) => (await value(client, 'campus_ai_status()')).used_tokens;

  await t.test('并发各预留 6 万，免费周额度只准一笔成功，不能跨账号或跨尝试退款', async () => {
    const requests = [
      [randomUUID(), randomUUID()],
      [randomUUID(), randomUUID()],
    ];
    const results = await Promise.all([begin(a, ...requests[0]), begin(a2, ...requests[1])]);
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.equal(results.find((r) => !r.ok).reason, 'quota_insufficient');
    const [id, attempt] = requests[results.findIndex((r) => r.ok)];
    assert.equal((await begin(a, id, randomUUID(), 10)).reason, 'duplicate_request');
    assert.equal((await release(a, id, randomUUID())).released, false);
    assert.equal((await release(b, id, attempt)).released, false);
    await assert.rejects(release(anon, id, attempt), { code: '42501' });
    assert.equal(await used(a), 60000);
    const out = await Promise.all([release(a, id, attempt), release(a2, id, attempt)]);
    assert.equal(out.filter((r) => r.released).length, 1);
    assert.equal(await used(a), 0);
    assert.equal((await settle(id, 5000)).spent_tokens, 0);
  });

  await t.test('取消先到时迟到的预留整笔回滚，不影响同一请求的新尝试', async () => {
    const id = randomUUID(), attempt = randomUUID();
    await assert.rejects(a.query('select * from campus_ai_cancelled_attempts'), { code: '42501' });
    await assert.rejects(anon.query('select * from campus_ai_cancelled_attempts'), { code: '42501' });
    await Promise.all([release(a, id, attempt), release(a2, id, attempt)]);
    assert.equal(await value(db, '(select count(*)::int from campus_ai_cancelled_attempts)'), 1);
    await assert.rejects(begin(a, id, attempt, 800), /已撤销/);
    assert.equal(await used(a), 0);
    assert.equal(await value(db, '(select count(*)::int from campus_ai_reservations where id=$1)', [id]), 0);
    const other = randomUUID();
    await release(b, id, other);
    assert.ok((await begin(a, id, other, 800)).ok);
    assert.equal((await release(a, id, attempt)).released, false);
    assert.equal(await used(a), 800);
    assert.equal((await release(a, id, other)).released, true);
    await db.query("update campus_ai_cancelled_attempts set created_at=now()-interval '2 days'");
    await release(a, randomUUID(), randomUUID());
    assert.equal(await value(db, '(select count(*)::int from campus_ai_cancelled_attempts)'), 1);
  });

  await t.test('预留响应丢失时等待同一事务提交，释放后不影响其他预留', async () => {
    const id = randomUUID(),
      attempt = randomUUID();
    const other = randomUUID();
    await begin(a, other, randomUUID(), 90);
    await a.query('begin');
    await begin(a, id, attempt, 5000);
    const recovery = release(a2, id, attempt);
    await a.query('commit');
    assert.equal((await recovery).released, true);
    assert.equal(await used(a), 90);
    await settle(other, 41);
    assert.equal(await used(a), 41);
  });

  await t.test('升级会员后旧账仍退回原周期，已结算的回复不能被撤销', async () => {
    const id = randomUUID(),
      attempt = randomUUID();
    const reserve = await begin(c, id, attempt, 12000);
    await db.query("update campus_profiles set ai_expires_at=now()+interval '7 days' where id=$1", [ids.c]);
    assert.equal((await value(c, 'campus_ai_status()')).period, 'day');
    assert.equal((await settle(id, 400)).period, 'week');
    assert.equal((await settle(id, 0)).spent_tokens, 400);
    assert.equal((await release(c, id, attempt)).released, false);
    assert.equal(await used(c), 0);
    assert.equal(
      await value(db, '(select used_tokens::int from campus_ai_token_usage where uid=$1 and period_key=$2)', [
        ids.c,
        reserve.period_key,
      ]),
      400
    );
  });

  await t.test('原接口可继续使用，回滚不妨碍在途对话结算', async () => {
    const id = randomUUID(),
      second = randomUUID();
    await begin(b, id, randomUUID(), 1500);
    await rollback();
    assert.equal((await settle(id, 50)).spent_tokens, 50);
    assert.ok((await value(b, 'campus_ai_reserve($1,200,$2)', [second, secret])).ok);
    await migrate();
    assert.equal((await release(b, second, randomUUID())).released, false);
    await settle(second, 3);
    assert.equal(await used(b), 53);
  });
});
