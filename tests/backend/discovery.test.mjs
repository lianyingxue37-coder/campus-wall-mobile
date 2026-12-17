import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { databaseTest, fixture, rowsOf, value } from './fixture.mjs';

databaseTest('动态分页、搜索、个人足迹与收藏', async (t) => {
  const { db, a, a2, b, c, anon, ids, rollback, migrate } = await fixture(t, ['hot_posts', 'community_discovery']);
  const get = (client, id) => value(client, 'campus_post_by_id($1)', [id]);
  const search = (client, query, scope = 'all') =>
    rowsOf(client, 'campus_feed_page(p_query => $1,p_scope => $2)', [query, scope]);
  const save = (client, id, on = true) => value(client, 'campus_set_bookmark($1,$2)', [id, on]);
  const old = randomUUID(),
    hidden = randomUUID(),
    privatePost = randomUUID();
  await db.query(
    `
    insert into campus_posts(id,type,author_id,author_name,content,created_at,tags,meta)
      values ($1,'lost',$2,'校友乙','旧帖100%_题',now()-interval '10 days','{寻物}','{"location":"南区书房"}');
  `,
    [old, ids.b]
  );
  await db.query(
    `
    insert into campus_posts(type,author_id,author_name,content,created_at)
      select 'study',$1,'校友甲','同批学习帖 ' || i,'2026-01-01 14:01:02.123456+08'::timestamptz
      from generate_series(1,60) i;
    `,
    [ids.a]
  );
  await db.query("update campus_posts set created_at='2025-05-01 00:00:00+08' where id=$1", [old]);

  await t.test('第 61 条可直达，时间相同也不重不漏，搜索按文字而非通配符', async () => {
    const legacy = await rowsOf(anon, 'campus_feed()');
    assert.equal(legacy.length, 60);
    assert.ok(!legacy.some((p) => p.id === old));
    const found = [];
    let cursor = null;
    for (let i = 0; i < 6; i++) {
      const page = await rowsOf(anon, 'campus_feed_page(13,$1,$2)', [cursor?.created_at, cursor?.id]);
      if (!page.length) break;
      cursor = page.at(-1);
      found.push(...page.map((p) => p.id));
    }
    assert.equal(found.length, 61);
    assert.equal(new Set(found).size, 61);
    assert.equal(found.at(-1), old);
    assert.deepEqual(
      found.slice(0, 60),
      legacy.map((p) => p.id)
    );
    for (const query of ['%_', '南区书房', '旧帖', '寻物', '校友乙']) {
      assert.deepEqual(
        (await search(anon, query)).map((p) => p.id),
        [old]
      );
    }
    assert.equal((await get(anon, old)).id, old);
    assert.equal(await get(anon, null), null);
    assert.equal(await get(anon, randomUUID()), null);
    await assert.rejects(rowsOf(a, 'campus_feed_page(61)'), /分页参数/);
    await assert.rejects(rowsOf(a, 'campus_feed_page(10,now())'), /分页参数/);
    await assert.rejects(search(anon, '', 'saved'), /登录/);
    await assert.rejects(search(a, '', 'other-user'), /范围无效/);
  });

  await t.test('不通过匿名帖、匿名评论或搜索暴露作者资料及公开附件', async () => {
    await db.query(
      `
      insert into campus_posts(id,type,author_id,author_name,college,is_anonymous,content,meta,media_urls)
      values ($1,'secret',$2,'私密昵称乙','隐藏学院',true,'匿名留言','{"avatarUrl":"hiddenAvatar"}',
        array['private:photo','https://example.invalid/private-old.jpg']),
        ($3,'study',$2,'乙同学','学院',false,'好友笔记','{"visibility":"friends"}',
        array['private:secret','https://example.invalid/friends-old.jpg'])
    `,
      [hidden, ids.b, privatePost]
    );
    await c.query(
      `insert into campus_comments(post_id,author_id,author_name,is_anonymous,content)
      values ($1,$2,'留言者姓名',true,'现在留言')`,
      [hidden, ids.c]
    );
    const item = await get(a, hidden);
    assert.equal(item.author_id, null);
    assert.equal(item.author_name, '匿名同学');
    assert.deepEqual(item.media_urls, ['private:photo']);
    assert.equal(item.campus_comments[0].author_id, null);
    assert.ok(item.campus_comments[0].created_at);
    assert.doesNotMatch(JSON.stringify(item), /隐藏学院|私密昵称乙|hiddenAvatar|留言者姓名|private-old/);
    for (const q of ['隐藏学院', '私密昵称乙', 'hiddenAvatar', 'private-old', '好友笔记']) {
      assert.equal((await search(a, q)).length, 0);
    }
    assert.equal((await get(b, hidden)).author_id, ids.b);
    assert.equal((await search(b, '匿名留言', 'mine'))[0].id, hidden);
    assert.equal((await search(c, '', 'commented'))[0].id, hidden);
    assert.equal(await get(anon, privatePost), null);
    await assert.rejects(save(anon, old), { code: '42501' });
    await assert.rejects(save(a, privatePost), /不可见/);
    await assert.rejects(a.query('select * from campus_bookmarks'), { code: '42501' });
  });

  await t.test('双击收藏幂等、跨设备可见、换账号不串，解除好友立即失去阅读权限', async () => {
    await db.query("insert into campus_friendships(requester_id,addressee_id,status) values ($1,$2,'accepted')", [
      ids.a,
      ids.b,
    ]);
    await Promise.all([save(a, old), save(a2, old)]);
    await save(a, hidden);
    await save(a, privatePost);
    assert.equal((await search(a2, '', 'saved')).length, 3);
    assert.equal((await search(b, '', 'saved')).length, 0);
    assert.equal((await get(a2, old)).bookmarked, true);
    assert.equal((await get(c, old)).bookmarked, false);
    assert.deepEqual((await get(a, privatePost)).media_urls, ['private:secret']);
    await db.query('delete from campus_friendships where requester_id=$1', [ids.a]);
    assert.equal((await search(a, '', 'saved')).length, 2);
    assert.equal(await get(a, privatePost), null);
    assert.equal((await save(a, privatePost, false)).bookmarked, false);
    await value(a, 'campus_set_block($1,true)', [ids.b]);
    assert.equal((await search(a, '', 'saved')).length, 0);
    assert.equal(await get(a, old), null);
    await value(a, 'campus_set_block($1,false)', [ids.b]);
    assert.equal((await search(a, '', 'saved')).length, 2);
  });

  await t.test('互动时间只向作者提供，重试不刷新时间，旧点赞不编造日期', async () => {
    await value(a, "campus_post_action($1,'like',true)", [old]);
    const stamp = (await get(b, old)).last_like_at;
    assert.ok(stamp);
    await value(a, "campus_post_action($1,'like',true)", [old]);
    assert.equal((await get(b, old)).last_like_at, stamp);
    assert.equal((await get(a, old)).last_like_at, null);
    assert.equal((await get(anon, old)).last_like_at, null);
    assert.equal((await search(a, '', 'liked'))[0].id, old);
    await db.query('update campus_post_actions set created_at=null where post_id=$1', [old]);
    await value(b, "campus_post_action($1,'like',true)", [old]);
    assert.equal((await get(b, old)).last_like_at, null);
    await value(a, "campus_submit_report($1,'测试')", [old]);
    assert.equal((await search(a, '', 'reported'))[0].id, old);
    assert.equal((await search(b, '', 'reported')).length, 0);
  });

  await t.test('审核或删除后所有入口统一隐藏，回滚再安装不丢收藏', async () => {
    await db.query("update campus_posts set status='review' where id=$1", [old]);
    assert.equal(await get(a, old), null);
    for (const scope of ['saved', 'liked', 'reported', 'all']) {
      assert.equal((await search(a, '旧帖', scope)).length, 0);
    }
    await db.query("update campus_posts set status='deleted' where id=$1", [old]);
    assert.equal(await get(a, old), null);
    await db.query('delete from campus_posts where id=$1', [old]);
    assert.equal(await value(db, '(select count(*)::int from campus_bookmarks where post_id=$1)', [old]), 0);
    await rollback();
    assert.equal((await rowsOf(a, 'campus_feed()')).length, 60);
    await assert.rejects(get(a, hidden), { code: '42883' });
    await migrate();
    assert.deepEqual(
      (await search(a, '', 'saved')).map((p) => p.id),
      [hidden]
    );
  });
});
