import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { databaseTest, fixture, value } from './fixture.mjs';
import { readMigration } from './postgres.mjs';

databaseTest('发帖多图和私信发图 · 6 张上限、图片只给两个人看、不能塞外链', async (t) => {
  const { db, a, b, c, ids, anon } = await fixture(t, ['hot_posts']);
  const migrate = () => db.query(readMigration('v2_13_media_migration'));
  const rollback = () => db.query(readMigration('rollback/v2_13_media_rollback'));
  await migrate(); await migrate();
  const post = (user, uid, media) => user.query(
    "insert into campus_posts(id,author_id,author_name,type,content,media_urls) values($1,$2,'同学','study','看图',$3)",
    [randomUUID(), uid, media]);
  const urls = (n) => Array.from({ length: n }, (_, i) => `https://img.example.invalid/${i}.jpg`);
  const upload = (user, name) => user.query("insert into storage.objects(bucket_id,name) values('campus-private-media',$1)", [name]);
  const chatPath = (uid) => `chat/${uid}/${randomUUID()}.jpg`;
  const send = (user, from, to, content, type = 'image') => user.query(
    'insert into campus_messages(id,sender_id,receiver_id,content,msg_type) values($1,$2,$3,$4,$5)', [randomUUID(), from, to, content, type]);
  const canRead = (user, path) => value(user, 'campus_can_read_media($1)', [path]);
  const caseOf = (name, fn) => t.test(name, async () => {
    await db.query('delete from campus_messages; delete from campus_comments; delete from campus_posts; delete from storage.objects');
    await fn();
  });

  await caseOf('一条动态最多 6 张图，同一张不能放两次', async () => {
    await post(a, ids.a, urls(6));
    await assert.rejects(post(a, ids.a, urls(7)), /一条动态最多 6 张图/);
    await assert.rejects(post(a, ids.a, ['https://img.example.invalid/x.jpg', 'https://img.example.invalid/x.jpg']), /同一张图不能放两次/);
    await assert.rejects(post(a, ids.a, ['https://img.example.invalid/' + 'x'.repeat(2050)]), /图片地址无效/);
    await post(a, ids.a, []);
  });

  await caseOf('私信发图：只能传到自己的目录；内容必须是自己已上传的图，外链和别人的图都不行', async () => {
    const mine = chatPath(ids.a);
    await upload(a, mine);
    await assert.rejects(upload(a, chatPath(ids.b)), { code: '42501' });
    await assert.rejects(upload(a, `chat/${ids.a}/not-a-uuid.png`), { code: '42501' });
    await assert.rejects(upload(anon, chatPath(ids.a)), { code: '42501' });
    await assert.rejects(send(a, ids.a, ids.b, 'https://evil.example.invalid/pixel.gif'), /图片无效，请重新选择后再发/);
    await assert.rejects(send(a, ids.a, ids.b, chatPath(ids.a)), /图片无效/, '还没上传的路径');
    const theirs = chatPath(ids.b);
    await upload(b, theirs);
    await assert.rejects(send(a, ids.a, ids.b, theirs), /图片无效/, '别人的图');
    await send(a, ids.a, ids.b, mine);
    await send(a, ids.a, ids.b, 'https://evil.example.invalid/x.gif', 'text');
  });

  await caseOf('私信图只有发送者和接收者能读；发出前只有上传者自己能读', async () => {
    const path = chatPath(ids.a);
    await upload(a, path);
    assert.equal(await canRead(a, path), true);
    assert.equal(await canRead(b, path), false, '还没发出去');
    await send(a, ids.a, ids.b, path);
    assert.equal(await canRead(b, path), true);
    assert.equal(await canRead(c, path), false);
    assert.equal(await canRead(anon, path), false);
    const objects = (user) => user.query("select name from storage.objects where bucket_id='campus-private-media'").then((r) => r.rows.map((x) => x.name));
    assert.deepEqual(await objects(b), [path]);
    assert.deepEqual(await objects(c), []);
  });

  await caseOf('帖子私密图的读取规则不变', async () => {
    const id = randomUUID();
    const file = `${id}/${randomUUID()}.jpg`;
    await upload(a, file);
    await a.query("insert into campus_posts(id,author_id,author_name,type,content,is_anonymous,media_urls) values($1,$2,'同学','secret','树洞',true,$3)",
      [id, ids.a, ['private:' + file]]);
    assert.equal(await canRead(b, file), true);
    assert.equal(await canRead(anon, file), true);
    assert.equal(await canRead(b, `${randomUUID()}/${randomUUID()}.jpg`), false);
  });

  await caseOf('回退后不能再发图片消息，已发的保留；帖子不再限张数；可以重新安装', async () => {
    const path = chatPath(ids.a);
    await upload(a, path);
    await send(a, ids.a, ids.b, path);
    await rollback(); await rollback();
    await assert.rejects(send(a, ids.a, ids.b, path), { code: '23514' });
    assert.equal(await value(db, "(select count(*)::int from campus_messages where msg_type='image')"), 1);
    await post(a, ids.a, urls(7));
    await migrate();
    assert.equal(await canRead(b, path), true);
  });
});
