// 按上线顺序：v2.13 的处置、多图、楼中楼和四校热榜之后，再装 Codex 的五份。匿名遮罩只有一份，所有入口都不露身份。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { databaseTest, fixture, value } from './fixture.mjs';
import { readMigration } from './postgres.mjs';

databaseTest('上线顺序：v2.13 之后装动态分页，各入口共用一份匿名遮罩', async (t) => {
  const { db, a, b, c, ids } = await fixture(t, ['hot_posts', 'ai_reservation_attempt']);
  for (const m of ['v2_13_moderation_migration', 'v2_13_media_migration', 'v2_13_threads_migration', 'four_schools_hot_patch',
    'payment_order_lifecycle_migration', 'community_discovery_migration', 'message_paging_migration', 'activity_rules_migration']) {
    await db.query(readMigration(m));
  }
  const post = randomUUID();
  await a.query("insert into campus_posts(id,author_id,author_name,college,type,content,is_anonymous) values($1,$2,'真名甲','甲校','confess','匿名表白',true)", [post, ids.a]);
  const top = randomUUID();
  await b.query("insert into campus_comments(id,post_id,author_id,author_name,is_anonymous,content) values($1,$2,$3,'匿名同学',true,'匿名评论')", [top, post, ids.b]);
  const reply = randomUUID();
  await c.query("insert into campus_comments(id,post_id,author_id,author_name,content,reply_to,mention_uids) values($1,$2,$3,'丙',$4,$5,$6)",
    [reply, post, ids.c, '@乙 回你', top, [ids.b]]);

  const feed = (await c.query('select campus_feed() as p')).rows.map((r) => r.p).find((p) => p.id === post);
  assert.equal(feed.author_id, null);
  assert.equal(feed.author_name, '匿名同学');
  assert.equal(feed.college, '匿名');
  const anonCmt = feed.campus_comments.find((x) => x.id === top);
  assert.equal(anonCmt.author_id, null);
  const r = feed.campus_comments.find((x) => x.id === reply);
  assert.equal(r.parent_id, top, 'Codex 改写的 campus_feed 里楼中楼列还在');
  assert.deepEqual(r.mention_uids, [ids.b]);
  const scrubbed = JSON.stringify({ ...feed, campus_comments: feed.campus_comments.map(({ mention_uids, ...x }) => x) });
  assert.ok(!scrubbed.includes(ids.a) && !scrubbed.includes(ids.b), '匿名发帖人和匿名评论人都不露（@ 列表是丙自己写的，除外）');

  const page = (await c.query("select campus_feed_page(p_query => '真名甲') as p")).rows;
  assert.equal(page.length, 0, '按匿名帖作者真名搜不到');
  const one = (await c.query('select campus_post_by_id($1) as p', [post])).rows[0].p;
  assert.equal(one.author_id, null);

  const hot = (await c.query("select campus_hot_posts(null, null, 7) as p")).rows.map((x) => x.p).find((p) => p.id === post);
  if (hot) assert.equal(hot.author_id, null);

  const m = (await b.query('select campus_my_mentions() as m')).rows.map((x) => x.m);
  assert.deepEqual(m.map((x) => x.kind), ['reply']);
  assert.equal(m[0].post.author_id, null);

  // 字段 = 共享遮罩 + 两个本人字段；动态分页的函数体里不再有自己的一份遮罩
  const shared = (await db.query('select public.campus_post_public_json(p) as j from campus_posts p where id = $1', [post])).rows[0].j;
  assert.deepEqual(Object.keys(feed).filter((k) => !(k in shared)).sort(), ['bookmarked', 'last_like_at']);
  assert.deepEqual(Object.keys(shared).filter((k) => !(k in feed)), []);
  const body = await value(db, "pg_get_functiondef('public.campus_feed_page(int,timestamptz,uuid,text,text,uuid)'::regprocedure)");
  assert.ok(body.includes('campus_post_public_json'));
  assert.ok(!/'avatar_text', case when/.test(body), '遮罩不能再抄一份');
});
