import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { databaseTest, fixture, value } from './fixture.mjs';
import { readMigration } from './postgres.mjs';

// 线上已经跑过旧版 v2_13_moderation（只拦改正文）。增量迁移要能把它换成新规则，回退能换回去。
databaseTest('v2.15.2 禁言增量：禁言的人改不了自己帖子的话题；可重复执行，回退后恢复旧规则', async (t) => {
  const { db, a, b, ids, admin } = await fixture(t, ['hot_posts']);
  await db.query(readMigration('v2_13_moderation_migration'));
  const oldRules = () => db.query(readMigration('rollback/v2_15_2_mute_guard_rollback'));
  const newRules = () => db.query(readMigration('v2_15_2_mute_guard_migration'));
  const post = async (user, uid) => {
    const id = randomUUID();
    await user.query("insert into campus_posts(id,author_id,author_name,type,content) values($1,$2,'同学','study','一起复习')", [id, uid]);
    return id;
  };
  const mute = (uid, hours) => value(admin, 'campus_admin_set_mute($1,$2,$3)', [uid, hours, '测试']);
  const setTags = (user, id, tags) => user.query('update campus_posts set tags=$1 where id=$2', [tags, id]);

  await oldRules(); // 模拟线上现状
  const mine = await post(a, ids.a);
  const other = await post(b, ids.b);
  await mute(ids.a, 24);
  await setTags(a, mine, ['广告']); // 旧规则：禁言了还能改话题，这就是要堵的口子

  await newRules();
  await newRules();
  await assert.rejects(setTags(a, mine, ['再改']), { code: '42501' });
  await assert.rejects(a.query("update campus_posts set content='改成广告' where id=$1", [mine]), { code: '42501' });
  await setTags(b, other, ['没被禁言的照常改']);
  await db.query('update campus_posts set likes_count=likes_count+1 where id=$1', [mine]); // 服务端改计数不拦
  await mute(ids.a, 0);
  await setTags(a, mine, ['解禁后能改']);

  await oldRules();
  await oldRules();
  await mute(ids.a, 24);
  await setTags(a, mine, ['回退后旧规则']);
  await assert.rejects(a.query("update campus_posts set content='改' where id=$1", [mine]), { code: '42501' });
});
