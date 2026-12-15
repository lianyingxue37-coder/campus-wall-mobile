import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { databaseTest, fixture, value } from './fixture.mjs';
import { readMigration } from './postgres.mjs';

databaseTest('楼中楼和 @提及 · 只有一层、@ 只收看得到帖子的人、通知里匿名不露身份', async (t) => {
  const { db, a, b, c, ids, anon } = await fixture(t, ['hot_posts']);
  const migrate = () => db.query(readMigration('v2_13_threads_migration'));
  const rollback = () => db.query(readMigration('rollback/v2_13_threads_rollback'));
  await migrate(); await migrate();
  const newPost = async (user, uid, meta = {}, anonymous = false) => {
    const id = randomUUID();
    await user.query(
      "insert into campus_posts(id,author_id,author_name,type,content,meta,is_anonymous) values($1,$2,'发帖人','study','帖子正文',$3,$4)",
      [id, uid, meta, anonymous]);
    return id;
  };
  const comment = async (user, uid, post, { replyTo = null, mentions = [], anonymous = false, text = '评论' } = {}) => {
    const id = randomUUID();
    await user.query(
      'insert into campus_comments(id,post_id,author_id,author_name,is_anonymous,content,reply_to,mention_uids) values($1,$2,$3,$4,$5,$6,$7,$8)',
      [id, post, uid, anonymous ? '匿名同学' : '同学' + uid.slice(0, 4), anonymous, text, replyTo, mentions]);
    return id;
  };
  const row = async (id) => (await db.query('select parent_id, reply_to, mention_uids from campus_comments where id=$1', [id])).rows[0];
  const mentions = async (user) => (await user.query('select campus_my_mentions() as m')).rows.map((r) => r.m);
  const caseOf = (name, fn) => t.test(name, async () => {
    await db.query('delete from campus_comments; delete from campus_posts; delete from campus_friendships; delete from campus_blocks');
    await fn();
  });

  await caseOf('回复只有一层：回复的回复挂在同一个顶层评论下；别的帖子的评论不能回复', async () => {
    const post = await newPost(a, ids.a);
    const top = await comment(b, ids.b, post);
    const r1 = await comment(c, ids.c, post, { replyTo: top });
    const r2 = await comment(a, ids.a, post, { replyTo: r1 });
    assert.deepEqual(await row(top), { parent_id: null, reply_to: null, mention_uids: [] });
    assert.equal((await row(r1)).parent_id, top);
    assert.equal((await row(r2)).parent_id, top, '回复的回复也挂在顶层评论下');
    assert.equal((await row(r2)).reply_to, r1, '但记得回复的是哪一条');
    const other = await newPost(a, ids.a);
    await assert.rejects(comment(b, ids.b, other, { replyTo: top }), /要回复的评论不在了/);
    await assert.rejects(b.query(
      "insert into campus_comments(id,post_id,author_id,author_name,content,parent_id) values($1,$2,$3,'b','x',$4)",
      [randomUUID(), post, ids.b, top]), { code: '42501' }, '不能自己写 parent_id');
    // 删掉顶层评论，别人的回复留着，变成顶层
    await b.query('delete from campus_comments where id=$1', [top]);
    assert.equal((await row(r1)).parent_id, null);
    assert.equal(Number(await value(db, '(select count(*) from campus_comments)')), 2);
  });

  await caseOf('@：去重、去掉自己、最多 5 个；好友圈的帖子只能 @ 看得到的人；拉黑了你的人悄悄去掉', async () => {
    const post = await newPost(a, ids.a);
    const id = await comment(b, ids.b, post, { mentions: [ids.a, ids.a, ids.b, ids.c] });
    assert.deepEqual((await row(id)).mention_uids.sort(), [ids.a, ids.c].sort());
    const six = [ids.a, ids.c, randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await assert.rejects(comment(b, ids.b, post, { mentions: six }), /一条评论最多 @ 5 个人/);
    const ghost = await comment(b, ids.b, post, { mentions: [randomUUID()] });
    assert.deepEqual((await row(ghost)).mention_uids, [], '不存在的人去掉');

    const friendsOnly = await newPost(a, ids.a, { visibility: 'friends' });
    await db.query("insert into campus_friendships(requester_id,addressee_id,status) values($1,$2,'accepted')", [ids.a, ids.b]);
    const f = await comment(b, ids.b, friendsOnly, { mentions: [ids.a, ids.c] });
    assert.deepEqual((await row(f)).mention_uids, [ids.a], 'c 不是发帖人的好友，看不到这条，不能 @');

    await db.query('insert into campus_blocks(blocker_id,blocked_id) values($1,$2)', [ids.c, ids.b]);
    const blocked = await comment(b, ids.b, post, { mentions: [ids.c] });
    assert.deepEqual((await row(blocked)).mention_uids, []);
  });

  await caseOf('通知：回复了你、@了你；匿名评论不带 uid 和昵称；自己的、过期的、拉黑的、看不到的都不算', async () => {
    const post = await newPost(a, ids.a, {}, true);
    const mine = await comment(c, ids.c, post, { text: '我先说' });
    const reply = await comment(b, ids.b, post, { replyTo: mine, anonymous: true, text: '匿名回你' });
    await comment(b, ids.b, post, { mentions: [ids.c], text: '@同学 来看' });
    await comment(c, ids.c, post, { replyTo: reply, text: '自己回别人不算' });
    const got = await mentions(c);
    assert.deepEqual(got.map((m) => m.kind), ['mention', 'reply']);
    const anonReply = got[1];
    assert.equal(anonReply.author_id, null);
    assert.equal(anonReply.author_name, '匿名同学');
    assert.equal(anonReply.content, '匿名回你');
    assert.equal(anonReply.post.author_id, null, '匿名帖的作者照样遮住');
    assert.equal(anonReply.post.author_name, '匿名同学');
    assert.ok(!JSON.stringify(got).includes(ids.a), '发帖人身份不出现在任何地方');
    const inPost = anonReply.post.campus_comments.find((x) => x.id === reply);
    assert.equal(inPost.author_id, null, '帖子里的这条匿名回复同样遮住');
    assert.equal(inPost.author_name, '匿名同学');
    assert.ok(!JSON.stringify({ ...anonReply, post: null }).includes(ids.b), '匿名回复人的身份不出现');
    assert.equal(got[0].author_id, ids.b, '实名 @ 带上发送者');

    await db.query("update campus_comments set created_at = now() - interval '31 days' where content = '@同学 来看'");
    assert.deepEqual((await mentions(c)).map((m) => m.kind), ['reply'], '超过 30 天不算');
    await db.query('insert into campus_blocks(blocker_id,blocked_id) values($1,$2)', [ids.c, ids.b]);
    assert.deepEqual(await mentions(c), [], '拉黑了对方就不提醒');
    await db.query('delete from campus_blocks');
    await db.query("update campus_posts set status = 'review' where id=$1", [post]);
    assert.deepEqual(await mentions(c), [], '帖子转审核了不提醒');
    await assert.rejects(anon.query('select campus_my_mentions()'), { code: '42501' });
  });

  await caseOf('feed 里的评论带上楼层信息；回退后接口没了、数据保留；可以重新安装', async () => {
    const post = await newPost(a, ids.a);
    const top = await comment(b, ids.b, post);
    await comment(c, ids.c, post, { replyTo: top, mentions: [ids.b] });
    const feed = (await c.query('select campus_feed() as p')).rows.map((r) => r.p).find((p) => p.id === post);
    const replyRow = feed.campus_comments.find((x) => x.reply_to === top);
    assert.equal(replyRow.parent_id, top);
    assert.deepEqual(replyRow.mention_uids, [ids.b]);
    await rollback(); await rollback();
    await assert.rejects(c.query('select campus_my_mentions()'), /does not exist/);
    assert.equal(Number(await value(db, '(select count(*) from campus_comments where parent_id is not null)')), 1);
    await assert.rejects(comment(b, ids.b, post, { replyTo: top }), { code: '42501' }, '回退后不能再写这两列');
    await b.query("insert into campus_comments(id,post_id,author_id,author_name,content) values($1,$2,$3,'b','旧版前端照常评论')",
      [randomUUID(), post, ids.b]);
    await migrate();
    await comment(b, ids.b, post, { replyTo: top });
  });
});
