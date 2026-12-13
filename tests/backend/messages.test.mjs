import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { databaseTest, fixture, rowsOf, value } from './fixture.mjs';

databaseTest('私信会话、未读和历史', async (t) => {
  const { db, a, a2, b, c, anon, ids, rollback, migrate } = await fixture(t, ['message_paging']);
  const inbox = (user, limit = 30, last) =>
    value(user, 'campus_inbox_page($1,$2,$3)', [limit, last?.created_at, last?.id]);
  const history = (user, peer, limit = 40, cursor) =>
    rowsOf(user, 'campus_message_page($1,$2,$3,$4)', [peer, limit, cursor?.created_at, cursor?.id]);
  const read = (user, peer, id) => value(user, 'campus_mark_read_through($1,$2)', [peer, id]);
  const older = randomUUID(),
    other = randomUUID();

  await t.test('261 条消息中一位联系人占最新 260 条，另一位仍有 1 条未读', async () => {
    assert.deepEqual(await inbox(a), { items: [], unread_total: 0, has_more: false });
    await db.query(
      `insert into campus_messages(id,sender_id,receiver_id,content,created_at)
      values ($1,$2,$3,'未读的消息','2025-10-01+00'),($4,$2,$5,'另外两人的会话','2025-11-30+00')`,
      [older, ids.c, ids.a, other, ids.b]
    );
    await db.query(
      `insert into campus_messages(sender_id,receiver_id,content,is_read,created_at)
      select case when i%2=0 then $1::uuid else $2::uuid end,
             case when i%2=0 then $2::uuid else $1::uuid end,
             '活跃会话 '||i,true,'2025-12-05 01:01:01.123456+00' from generate_series(1,260) i`,
      [ids.a, ids.b]
    );
    const result = await inbox(a);
    assert.equal(result.unread_total, 1);
    assert.equal(result.has_more, false);
    assert.deepEqual(
      result.items.map(({ peer_id, unread_count }) => [peer_id, unread_count]),
      [
        [ids.b, 0],
        [ids.c, 1],
      ]
    );
    assert.equal(result.items[1].last_message.id, older);
    const first = await inbox(a, 1);
    assert.equal(first.has_more, true);
    assert.equal(first.unread_total, 1);
    const next = await inbox(a, 1, first.items[0].last_message);
    assert.equal(next.has_more, false);
    assert.equal(next.items[0].peer_id, ids.c);
    assert.deepEqual(await inbox(a, 1, next.items[0].last_message), { items: [], unread_total: 1, has_more: false });
  });

  await t.test('双向消息同一微秒分页完整，其他会话不可读取或标记', async () => {
    const result = [];
    for (let i = 0; i < 6; i++) {
      const page = await history(a, ids.b, 57, result.at(-1));
      result.push(...page);
      if (page.length < 57) break;
    }
    assert.equal(result.length, 260);
    assert.equal(new Set(result.map((x) => x.id)).size, 260);
    assert.ok(result.every((item) => !item.content.includes('另外两人')));
    assert.equal((await inbox(a)).items[0].last_message.id, result[0].id);
    assert.equal((await history(a, ids.c))[0].id, older);
    await assert.rejects(read(a, ids.b, older), /消息不可用/);
    await assert.rejects(read(a, ids.c, other), /消息不可用/);
    assert.equal((await inbox(b)).unread_total, 1);
    await assert.rejects(inbox(anon), { code: '42501' });
    await assert.rejects(history(anon, ids.c), { code: '42501' });
    await assert.rejects(history(c, ids.c), /会话无效/);
    await assert.rejects(inbox(a, 101), /分页参数/);
    await assert.rejects(history(a, ids.b, 5, { id: older }), /分页参数/);
  });

  await t.test('读到旧消息时新来的仍未读，重复标记与两端同步不影响其他人', async () => {
    const incoming = randomUUID();
    await c.query("insert into campus_messages(id,sender_id,receiver_id,content) values ($1,$2,$3,'刚收到')", [
      incoming,
      ids.c,
      ids.a,
    ]);
    const marks = await Promise.all([read(a, ids.c, older), read(a2, ids.c, older)]);
    assert.equal(marks[0] + marks[1], 1);
    const box = await inbox(a);
    assert.equal(box.unread_total, 1);
    assert.equal(box.items[0].last_message.id, incoming);
    assert.equal(box.items[0].last_message.is_read, false);
    await value(a, 'campus_set_block($1,true)', [ids.c]);
    assert.equal((await inbox(a)).unread_total, 0);
    assert.deepEqual(await history(a, ids.c), []);
    await assert.rejects(read(a, ids.c, incoming), /会话无效/);
    await value(a, 'campus_set_block($1,false)', [ids.c]);
    assert.equal((await inbox(a)).unread_total, 1);
    assert.equal(await read(a, ids.c, incoming), 1);
    assert.equal((await inbox(b)).unread_total, 1);
  });

  await t.test('回滚后原私信表照常可用，重装不丢已读状态', async () => {
    await rollback();
    await assert.rejects(inbox(a), { code: '42883' });
    assert.equal(await value(a, '(select count(*)::int from campus_messages)'), 262);
    await migrate();
    assert.equal((await inbox(a)).unread_total, 0);
    assert.equal((await inbox(b)).unread_total, 1);
  });
});
