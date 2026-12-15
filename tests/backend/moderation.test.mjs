import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { databaseTest, fixture, value } from './fixture.mjs';
import { readMigration } from './postgres.mjs';

databaseTest('禁言、封号和匿名溯源 · 服务端拦截、只查自己、管理员留痕', async (t) => {
  const { db, a, b, c, ids, anon, admin } = await fixture(t, ['hot_posts']);
  const migrate = () => db.query(readMigration('v2_13_moderation_migration'));
  const rollback = () => db.query(readMigration('rollback/v2_13_moderation_rollback'));
  await migrate(); await migrate();
  const post = async (user, uid, anonymous = false, content = '一起去图书馆') => {
    const id = randomUUID();
    await user.query("insert into campus_posts(id,author_id,author_name,type,content,is_anonymous) values($1,$2,'同学','study',$3,$4)",
      [id, uid, content, anonymous]);
    return id;
  };
  const comment = async (user, uid, postId, anonymous = false) => {
    const id = randomUUID();
    await user.query("insert into campus_comments(id,post_id,author_id,author_name,content,is_anonymous) values($1,$2,$3,'甲','同去',$4)",
      [id, postId, uid, anonymous]);
    return id;
  };
  const message = (user, from, to) => user.query(
    "insert into campus_messages(id,sender_id,receiver_id,content,msg_type) values($1,$2,$3,'在吗','text')", [randomUUID(), from, to]);
  const mute = (uid, hours, reason = '', user = admin) => value(user, 'campus_admin_set_mute($1,$2,$3)', [uid, hours, reason]);
  const muteAuthor = (postId, commentId, hours, reason = '', user = admin) =>
    value(user, 'campus_admin_mute_author($1,$2,$3,$4)', [postId, commentId, hours, reason]);
  const reveal = (postId, commentId = null, user = admin) => value(user, 'campus_admin_reveal_author($1,$2)', [postId, commentId]);
  const mine = (user) => value(user, 'campus_my_mute()');
  const log = (user = admin) => value(user, 'campus_admin_moderation_log()');
  const caseOf = (name, fn) => t.test(name, async () => {
    await db.query("update campus_profiles set muted_until=null, mute_reason=''");
    await db.query('truncate campus_growth.moderation_log');
    await db.query('delete from campus_comments; delete from campus_posts; delete from campus_messages');
    await fn();
  });

  await caseOf('禁言 24 小时：发帖、评论、改帖、私信都被拦，提示写明到几点和原因；别人不受影响', async () => {
    const before = await post(a, ids.a);
    assert.deepEqual(await mine(a), { muted: false });
    const res = await mute(ids.a, 24, '多次发布广告');
    assert.equal(res.ok, true);
    const m = await mine(a);
    assert.equal(m.muted, true);
    assert.equal(m.reason, '多次发布广告');
    assert.equal(m.banned, false);
    await assert.rejects(post(a, ids.a), (e) => e.code === '42501' && /你被禁言到\d+月\d+日 \d+点，原因：多次发布广告/.test(e.message));
    await assert.rejects(comment(a, ids.a, before), { code: '42501' });
    await assert.rejects(message(a, ids.a, ids.b), { code: '42501' });
    await assert.rejects(a.query("update campus_posts set content='改成广告' where id=$1", [before]), { code: '42501' });
    // 只改别的字段（比如点赞计数由服务端函数改）不拦
    await db.query('update campus_posts set likes_count=likes_count+1 where id=$1', [before]);
    await post(b, ids.b);
    await message(b, ids.b, ids.a);
    assert.equal((await mute(ids.a, 0)).muted_until, null);
    await post(a, ids.a);
  });

  await caseOf('封号：提示账号已停用；管理员自己不受禁言拦截；不能禁言自己', async () => {
    await mute(ids.b, 87600, '冒充他人');
    assert.equal((await mine(b)).banned, true);
    await assert.rejects(post(b, ids.b), (e) => e.code === '42501' && e.message === '这个账号已被停用，不能发帖、评论和私信');
    await assert.rejects(mute(ids.admin, 24), /不能禁言自己/);
    await assert.rejects(mute(ids.a, 5), /24 小时、7 天、封号或解除/);
    assert.deepEqual(await mute(randomUUID(), 24), { ok: false, state: 'not_found' });
  });

  await caseOf('只能查自己：同学读不到别人的禁言字段，也调不到管理员函数和处理记录', async () => {
    await mute(ids.a, 168, '辱骂同学');
    assert.deepEqual(await mine(b), { muted: false });
    for (const client of [b, anon]) {
      await assert.rejects(client.query('select muted_until from campus_profiles'), { code: '42501' });
      await assert.rejects(client.query('select mute_reason from campus_profiles'), { code: '42501' });
      await assert.rejects(client.query('select * from campus_growth.moderation_log'), { code: '42501' });
      await assert.rejects(mute(ids.c, 24, '', client), { code: '42501' });
      await assert.rejects(reveal(randomUUID(), null, client), { code: '42501' });
      await assert.rejects(log(client), { code: '42501' });
    }
    await assert.rejects(a.query("update campus_profiles set muted_until=null where id=$1", [ids.a]), { code: '42501' });
    assert.equal((await mine(a)).muted, true);
  });

  await caseOf('匿名溯源：只在调用时返回作者，每次都记一行；按帖禁言匿名作者不用先看到是谁', async () => {
    const hidden = await post(c, ids.c, true, '匿名吐槽');
    const reply = await comment(b, ids.b, hidden, true);
    const who = await reveal(hidden);
    assert.equal(who.ok, true);
    assert.equal(who.uid, ids.c);
    assert.equal(who.nickname, 'profile-c');
    assert.equal((await reveal(hidden, reply)).uid, ids.b);
    assert.deepEqual(await reveal(randomUUID()), { ok: false, state: 'not_found' });
    const res = await muteAuthor(hidden, reply, 24, '刷屏');
    assert.equal(res.ok, true);
    assert.equal((await mine(b)).muted, true);
    assert.equal((await mine(c)).muted, false);
    const items = (await log()).items;
    assert.deepEqual(items.map((i) => i.action), ['mute', 'reveal', 'reveal', 'reveal']);
    assert.equal(items[1].target_uid, null, '查无此帖也留痕');
    assert.equal(items[2].comment_id, reply);
    assert.equal(items[2].target_uid, ids.b);
    assert.equal(items[3].target_uid, ids.c);
    assert.equal(items[0].admin_name, 'profile-admin');
  });

  await caseOf('邀请发卡沿用这里的禁言字段；回退后不再拦截，字段和处理记录保留，可以重新安装', async () => {
    await mute(ids.a, 24, '测试');
    assert.equal(await value(db, "(select (to_jsonb(p)->>'muted_until')::timestamptz > now() from campus_profiles p where id=$1)", [ids.a]), true);
    await rollback(); await rollback();
    await post(a, ids.a);
    await assert.rejects(mine(a), { code: '42883' });
    assert.equal(await value(db, '(select count(*)::int from campus_growth.moderation_log)'), 1);
    await migrate();
    await assert.rejects(post(a, ids.a), { code: '42501' });
  });
});
