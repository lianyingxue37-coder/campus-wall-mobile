import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { databaseTest, fixture, value } from './fixture.mjs';

databaseTest('活动容量和可选投票截止时间', async (t) => {
  const { db, a, b, c, ids, rollback, migrate } = await fixture(t, ['activity_rules']);
  async function post(type, meta) {
    const id = randomUUID();
    await a.query(
      `insert into campus_posts(id,type,author_id,author_name,content,meta)
      values ($1,$2,$3,'同学','测试活动',$4)`,
      [id, type, ids.a, JSON.stringify(meta)]
    );
    return id;
  }
  const current = async (id) =>
    (await db.query('select meta,poll_ends_at from campus_posts where id=$1', [id])).rows[0];
  const join = (client, id, on = true) => value(client, "campus_post_action($1,'carpool',$2)", [id, on]);
  const vote = (client, id, opt = 'opt_1') => value(client, "campus_post_action($1,'vote',true,$2)", [id, opt]);
  const options = [{ label: '科普' }, { label: '文学' }];

  await t.test('旧版按 1/4 发布，忽略客户端覆盖的计数，新版校验活动类型和人数', async () => {
    const old = await post('carpool', { totalSeats: 999, takenSeats: 777, joined: true });
    assert.deepEqual((await current(old)).meta, {
      totalSeats: 4,
      takenSeats: 1,
      initialSeats: 1,
      carpoolKind: '拼车出行',
    });
    for (const invalid of [
      { capacity: 1 },
      { capacity: 101 },
      { capacity: 2.5 },
      { capacity: null },
      { initialSeats: 0 },
      { capacity: 3, initialSeats: 4 },
      { initialSeats: '2' },
      { carpoolKind: '无效类型' },
    ]) {
      await assert.rejects(post('carpool', invalid), /人数|活动类型/);
    }
  });
  await t.test('并发争抢最后一个名额只有一人成功，重复加入退出不多扣', async () => {
    const id = await post('carpool', { capacity: 6, initialSeats: 5, carpoolKind: '运动搭子' });
    const results = await Promise.allSettled([join(b, id), join(c, id)]);
    assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
    assert.match(results.find((x) => x.status === 'rejected').reason.message, /没有剩余座位/);
    const [won, lost] = results[0].status === 'fulfilled' ? [b, c] : [c, b];
    assert.equal((await current(id)).meta.carpoolKind, '运动搭子');
    assert.equal((await join(won, id)).meta.takenSeats, 6);
    await assert.rejects(join(a, id, false), /不能加入/);
    assert.equal((await join(won, id, false)).meta.takenSeats, 5);
    assert.equal((await join(won, id, false)).meta.takenSeats, 5);
    assert.equal((await join(lost, id)).meta.takenSeats, 6);
  });

  await t.test('未选截止的投票没有默认期限，带时区且在未来才接受', async () => {
    const id = await post('poll', { options, endsIn: '剩 3 天' });
    await db.query("update campus_posts set created_at=now()-interval '10 days' where id=$1", [id]);
    assert.equal((await current(id)).poll_ends_at, null);
    assert.equal((await vote(b, id)).meta.options[0].votes, 1);
    await assert.rejects(post('poll', { options, endsAt: '2032-01-01T01:00:00' }), /时区/);
    await assert.rejects(post('poll', { options, endsAt: '2020-01-01T01:00:00Z' }), /已过/);
    await assert.rejects(post('poll', { options, endsAt: 'infinity' }), /时区/);
  });

  await t.test('截止检查以实际入票时间为准，旧票重试不加票，失败不留下动作', async () => {
    const endsAt = new Date(Date.now() + 3600_000).toISOString();
    const id = await post('poll', { options, endsAt, endsIn: '剩 3 天' });
    const item = await current(id);
    assert.equal(item.poll_ends_at.toISOString(), endsAt);
    assert.equal(item.meta.endsIn, undefined);
    assert.equal((await vote(b, id)).meta.votedOptionId, 'opt_1');
    await c.query('begin');
    try {
      await db.query('update campus_posts set poll_ends_at=clock_timestamp() where id=$1', [id]);
      await assert.rejects(vote(c, id), /投票已截止/);
    } finally {
      await c.query('rollback');
    }
    assert.equal((await vote(b, id, 'opt_2')).meta.votedOptionId, 'opt_1');
    assert.deepEqual(
      (await current(id)).meta.options.map((o) => o.votes),
      [1, 0]
    );
    assert.equal(await value(db, '(select count(*)::int from campus_post_actions where post_id=$1)', [id]), 1);
    await rollback();
    await assert.rejects(vote(c, id), /投票已截止/);
    await migrate();
    await assert.rejects(vote(c, id), /投票已截止/);
  });
});
