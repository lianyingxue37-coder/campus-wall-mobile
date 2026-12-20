import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { databaseTest, fixture, value, rowsOf } from './fixture.mjs';
import { readMigration } from './postgres.mjs';
import { onRequest } from '../../functions/api/ai/community.js';

const bot = '00000000-0000-4000-8000-00000000f157';
const label = '蓝色大肥鱼 · AI';

databaseTest('四校热榜、楼中楼、分页与体验卡使用同一套公开助答规则', async (t) => {
  const { db, ids, a, b, c, anon } = await fixture(t, ['hot_posts', 'ai_reservation_attempt']);
  await db.query('create table auth.users(id uuid primary key, created_at timestamptz not null)');
  for (const script of ['four_schools_hot_patch', 'v2_13_threads_migration', 'v2_13_moderation_migration',
    'v2_13_invites_migration', 'v2_15_tiers_roleplay_migration', 'ai_pending_reservations_migration',
    'community_discovery_migration', 'community_fish_migration', 'community_fish_migration']) {
    await db.query(readMigration(script));
  }
  const key = randomBytes(32).toString('hex');
  const status = () => value(b, 'campus_fish_status()');
  const claim = () => value(anon, 'campus_fish_claim($1)', [key]);
  const finish = (j) => value(anon, "campus_fish_finish($1,$2,$3,'reply','先把长和宽标出来。')", [key, j.id, j.lease]);
  const hot = (school) => rowsOf(c, "campus_hot_posts('study',$1,7)", [school]);
  const addPost = async (content, meta = {}) => {
    const id = randomUUID();
    await a.query("insert into campus_posts(id,author_id,author_name,type,content,meta) values($1,$2,'甲','study',$3,$4)",
      [id, ids.a, content, meta]);
    return id;
  };
  const say = async (user, uid, id, text, parent = null) => {
    const cid = randomUUID();
    await user.query('insert into campus_comments(id,post_id,author_id,author_name,content,reply_to) values($1,$2,$3,$4,$5,$6)',
      [cid, id, uid, '同学', text, parent]);
    return cid;
  };
  await assert.rejects(value(anon, 'campus_fish_status()'), { code: '42501' });
  assert.deepEqual(await status(), { mentions: false, proactive: false, wait_seconds: 600 });
  await db.query("update campus_fish.config set worker_hash=sha256(convert_to($1,'UTF8')),enabled=true, proactive=false", [key]);
  assert.deepEqual(await status(), { mentions: true, proactive: false, wait_seconds: 600 });
  const blocked = await addPost('不需要助答', { aiReplies: false });
  await say(b, ids.b, blocked, '@大肥鱼 请回答');
  assert.deepEqual(await claim(), []);
  assert.equal((await value(b, 'campus_post_by_id($1)', [blocked])).meta.aiReplies, false);

  const schools = { zihua: '子华', sancai: '三彩', yichu: '巩义一中', sichu: '第四初级中学' };
  for (const [school, name] of Object.entries(schools)) {
    const id = await addPost(name + ' @大肥鱼 如何推导长方形面积？');
    const [j] = await claim();
    assert.equal((await finish(j)).state, 'posted');
    assert.deepEqual(await hot(school), [], '仅有 AI 回复的帖子没有热度');
    await say(b, ids.b, id, '我也想学');
    assert.deepEqual((await hot(school)).map((p) => p.id), [id]);
  }
  assert.deepEqual(await hot('other'), []);
  const post = await addPost('长方形面积推导');
  const top = await say(c, ids.c, post, '我把它画在方格纸上了');
  const source = await say(b, ids.b, post, '@蓝色大肥鱼 帮我分析一下', top);
  const [job] = await claim();
  assert.equal((await finish(job)).state, 'posted');
  assert.equal((await finish(job)).state, 'posted');
  const detail = await value(b, 'campus_post_by_id($1)', [post]);
  const ai = detail.campus_comments.filter((r) => r.is_ai);
  assert.equal(ai.length, 1);
  assert.equal(ai[0].author_id, bot);
  assert.equal(ai[0].parent_id, top);
  assert.equal(ai[0].reply_to, source);
  assert.equal(ai[0].ai_reply_to, source);
  assert.deepEqual(ai[0].mention_uids, []);
  assert.deepEqual((await rowsOf(b, 'campus_my_mentions()')).map((r) => [r.kind, r.id]), [['reply', ai[0].id]]);
  await b.query('select campus_set_block($1,true)', [bot]);
  assert.deepEqual(await rowsOf(b, 'campus_my_mentions()'), []);
  assert.equal((await value(b, 'campus_post_by_id($1)', [post])).campus_comments.length, 2);
  await b.query('select campus_set_block($1,false)', [bot]);
  assert.equal((await rowsOf(b, 'campus_my_mentions()')).length, 1);
  await b.query('delete from campus_comments where id=$1', [source]);
  assert.deepEqual((await value(c, 'campus_post_by_id($1)', [post])).campus_comments.map((r) => r.id), [top]);
  assert.equal(await value(db, '(select count(*)::int from campus_ai_reservations)'), 0);
  await db.query(readMigration('rollback/community_fish_rollback'));
  assert.equal(await value(db, "to_regprocedure('public.campus_fish_status()')"), null);
  const after = await say(b, ids.b, post, '回退后真人回复仍可用', top);
  assert.equal(await value(db, '(select parent_id from campus_comments where id=$1)', [after]), top);
  assert.equal((await hot('sichu')).length, 1);
});

databaseTest('公共评论从排队到发出，使用真实本地 PostgreSQL 和替身模型', async (t) => {
  const { db, ids, a, b, c, anon, session } = await fixture(t, ['hot_posts', 'community_fish']);
  const worker2 = await session();
  const key = randomBytes(32).toString('hex');
  const claim = (client = anon, secret = key) => value(client, 'campus_fish_claim($1)', [secret]);
  const done = (job, outcome = 'reply', text = '先把已知条件列出来。', client = anon) =>
    value(client, 'campus_fish_finish($1,$2,$3,$4,$5)', [key, job.id, job.lease, outcome, text]);
  const post = async (content, { type = 'study', meta = {}, tags = [], hidden = false } = {}) => {
    const id = randomUUID();
    await a.query(
      'insert into campus_posts(id,author_id,author_name,type,content,meta,tags,is_anonymous) values($1,$2,$3,$4,$5,$6,$7,$8)',
      [id, ids.a, '甲', type, content, JSON.stringify(meta), tags, hidden]
    );
    return id;
  };
  const comment = async (id, text, hidden = false, client = b, uid = ids.b) => {
    const cid = randomUUID();
    await client.query(
      'insert into campus_comments(id,post_id,author_id,author_name,content,is_anonymous) values ($1,$2,$3,$4,$5,$6)',
      [cid, id, uid, '乙', text, hidden]
    );
    return cid;
  };
  const replies = async () =>
    (await db.query('select * from campus_comments where is_ai order by created_at')).rows;
  const ready = () =>
    db.query("update campus_fish.jobs set due_at=now()-interval '1 second' where state='waiting'");
  const total = () => value(db, '(select count(*)::int from campus_fish.jobs)');
  const enable = () =>
    db.query("update campus_fish.config set worker_hash=sha256(convert_to($1,'UTF8')),enabled=true", [key]);
  const check = (title, fn) =>
    t.test(title, async () => {
      // Database is always a new loopback cluster for this test file.
      await db.query(
        "delete from campus_posts; delete from campus_blocks; delete from campus_fish.budget; delete from campus_settings where key='sensitive_words'"
      );
      await db.query(
        'update campus_fish.config set proactive=true,mentions=true,calls_per_day=100,calls_per_person=6'
      );
      await fn();
    });
  await check('开关默认关闭，无历史补发，普通用户不能读任务、领任务或伪造 AI', async () => {
    const old = await post('@大肥鱼 讲讲等腰三角形');
    assert.equal(await total(), 0);
    await enable();
    assert.deepEqual(await claim(), []);
    for (const user of [a, anon]) {
      await assert.rejects(user.query('select * from campus_fish.jobs'), { code: '42501' });
      await assert.rejects(user.query('select * from campus_fish.config'), { code: '42501' });
    }
    await assert.rejects(claim(a), { code: '42501' });
    await assert.rejects(claim(anon, 'wrong'.repeat(10)), { code: '42501' });
    await assert.rejects(
      b.query(
        "insert into campus_comments(post_id,author_id,author_name,content,is_ai) values ($1,$2,'鱼','伪造',true)",
        [old, ids.b]
      ),
      { code: '42501' }
    );
    await db.query('update campus_profiles set nickname=$1 where id=$2', [label, ids.b]);
    const id = await comment(old, '我也是同学');
    assert.notEqual(await value(db, '(select author_name from campus_comments where id=$1)', [id]), label);
    await db.query("update campus_profiles set nickname='乙' where id=$1", [ids.b]);
  });
  await check('全站 AI 配置缺失时照常发帖，不收集新任务', async () => {
    // 发帖使用独立的 authenticated 连接，先让它看到配置确实缺失。
    const { rows } = await db.query("delete from campus_settings where key='ai_config' returning value");
    try {
      await post('@大肥鱼 我的作业怎么做？');
      assert.equal(await total(), 0);
    } finally {
      await db.query("insert into campus_settings(key, value) values('ai_config', $1)", [rows[0].value]);
    }
  });
  await check('匿名、好友、主动退出、树洞、无效昵称边界和普通分享不外送', async () => {
    const text = '＠蓝色大肥鱼，怎么学？';
    const hidden = await post(text, { hidden: true });
    await comment(hidden, text);
    const friends = await post(text, { meta: { visibility: 'friends' } });
    await comment(friends, text, false, a, ids.a);
    await post(text, { meta: { aiReplies: false } });
    await post(text, { type: 'secret' });
    const pub = await post('今天分享一份笔记');
    await comment(pub, text, true);
    await comment(pub, '同学@大肥鱼干');
    await comment(pub, 'abc@大肥鱼.com');
    await post('请教一个问题，不需要其他人，不要AI回答');
    await post('谁的水杯？', { type: 'lost' });
    await post('选哪个？', { type: 'poll', meta: { options: [{ label: '甲' }, { label: '乙' }] } });
    assert.equal(await total(), 0);
    assert.deepEqual(await claim(), []);
  });
  await check('正文 @、全角 @ 和点回复产生独立任务，只带当前公开文本', async () => {
    const id = await post('@蓝色大肥鱼：怎样做阅读笔记？', { tags: ['不应外送'] });
    const [first] = await claim();
    assert.deepEqual(Object.keys(first).sort(), ['id', 'lease', 'mode', 'post', 'question']);
    assert.equal(first.mode, 'mention');
    assert.equal(first.question, null);
    assert.equal(first.post, '@蓝色大肥鱼：怎样做阅读笔记？');
    assert.equal((await done(first)).state, 'posted');
    assert.deepEqual(await claim(), []);
    const rows = await rowsOf(anon, 'campus_feed()');
    const ai = rows[0].campus_comments[0];
    assert.equal(ai.author_id, bot);
    assert.equal(ai.author_name, label);
    assert.equal(ai.is_ai, true);
    assert.equal(ai.is_anonymous, false);
    assert.deepEqual(await rowsOf(anon, 'campus_hot_posts()'), []);
    await comment(id, '无关的其他同学留言');
    const second = await comment(id, '回复 @蓝色大肥鱼 · AI：再举个例子');
    const third = await comment(id, '＠大肥鱼，能讲讲吗？');
    const jobs = await claim();
    assert.equal(jobs.length, 2);
    assert.ok(jobs.every((j) => !JSON.stringify(j).includes('无关') && !JSON.stringify(j).includes(ids.b)));
    for (const job of jobs) assert.equal((await done(job)).state, 'posted');
    assert.deepEqual(new Set((await replies()).map((r) => r.ai_reply_to)), new Set([null, second, third]));
    assert.equal((await rowsOf(anon, 'campus_hot_posts()')).length, 1);
    assert.equal(await total(), 3);
    await b.query('delete from campus_comments where id=$1', [second]);
    assert.equal((await replies()).length, 2);
    assert.deepEqual(await claim(), []);
  });
  await check('公开学习提问或明确求助等待十分钟，其他类别不自动搭话', async () => {
    await post('三角形面积公式怎么推出来？');
    await post('求助，丢了校服怎么写寻物启事', { type: 'lost' });
    await post('分享校运会照片', { type: 'carpool' });
    assert.equal(await total(), 2);
    assert.ok(
      await value(db, "(select bool_and(due_at-created_at >= interval '599 seconds') from campus_fish.jobs)")
    );
    assert.deepEqual(await claim(), []);
    await ready();
    const jobs = await claim();
    assert.equal(jobs.length, 2);
    for (const job of jobs) {
      assert.equal(job.mode, 'proactive');
      assert.equal((await done(job)).state, 'posted');
    }
    assert.equal((await replies()).length, 2);
    assert.equal(await value(db, '(select count(*)::int from campus_ai_token_usage)'), 0);
  });
  await check('分享带问号、约伴、求购与跨类型求助均不排队', async () => {
    await post('今天的晚霞，三彩的同学你们那边也看到了吗？');
    await post('明天怎么这么热？');
    await post('分享数学笔记，大家收到了吗？');
    await post('求助，周末找搭子组队');
    await post('求助，怎么买？', { type: 'market' });
    await post('求助，如何去车站？', { type: 'carpool' });
    await post('求助，向谁表白？', { type: 'confess' });
    await post('求助，选哪个？', { type: 'poll', meta: { options: [{ label: '甲' }, { label: '乙' }] } });
    assert.equal(await total(), 0);
  });
  await check('正文和评论可明确拒绝 AI，学习提问和求助标签仍可排队', async () => {
    const pub = await post('已经写好。');
    for (const off of ['不用 AI', '不需要ＡＩ', '别让大肥鱼回答', '不要@大肥鱼 回复', '蓝色大肥鱼请不要回答']) {
      await post('数学题怎么做？' + off);
      await comment(pub, '@大肥鱼 ' + off);
    }
    assert.equal(await total(), 0);
    await post('英语单词怎样记忆？');
    await post('校园卡丢了，在哪里挂失？', { tags: ['求助'] });
    await ready();
    assert.equal((await claim()).length, 2);
  });
  await check('无空格点名与同名普通用户可区分。评论者和帖子作者都须存在', async () => {
    const p = await post('一道练习');
    await db.query('update campus_profiles set nickname=$1 where id=$2', ['蓝色大肥鱼 · ＡＩ\u200B', ids.b]);
    const id = await comment(p, '＠大肥鱼请讲讲这道题');
    assert.equal(await value(db, '(select author_name from campus_comments where id=$1)', [id]), '大肥鱼（同学）');
    await db.query("update campus_profiles set nickname='乙' where id=$1", [ids.b]);
    const [job] = await claim();
    assert.equal(job.mode, 'mention');
    await db.query('begin');
    try {
      await db.query('delete from campus_profiles where id=$1', [ids.a]);
      assert.equal(
        await value(db, '(select campus_fish.context_for(j) from campus_fish.jobs j where j.id=$1)', [job.id]),
        null
      );
    } finally {
      await db.query('rollback');
    }
    assert.equal((await done(job)).state, 'posted');
  });
  await check('领任务前和发布前重新核对求助标签、已找回状态和作者回复', async () => {
    const tag = await post('图书馆的校卡怎么补办？', { tags: ['求助'] });
    const solved = await post('请教一道题');
    const found = await post('求助，校服丢了怎么写启事？', { type: 'lost' });
    assert.equal(await total(), 3);
    await a.query("update campus_posts set tags='{}' where id=$1", [tag]);
    await comment(solved, '问题已解决，谢谢！', false, a, ids.a);
    await ready();
    const jobs = await claim();
    assert.equal(jobs.length, 1);
    assert.match(jobs[0].post, /校服/);
    await db.query('update campus_posts set meta=meta||\'{"resolved":true}\' where id=$1', [found]);
    assert.equal((await done(jobs[0])).state, 'stale');
    const q = await post('几何辅助线怎么画？');
    await ready();
    const [j] = await claim();
    await comment(q, '我会了，不用再回复', false, a, ids.a);
    assert.equal((await done(j)).state, 'skipped');
    assert.equal((await replies()).length, 0);
  });
  await check('关闭再开启只处理新任务，分开关不误伤另一种模式', async () => {
    await post('函数题怎么解？');
    await post('@大肥鱼请解释');
    await ready();
    const [named, active] = await claim();
    assert.equal(named.mode, 'mention');
    assert.equal(active.mode, 'proactive');
    await db.query('update campus_fish.config set proactive=false; update campus_fish.config set proactive=true');
    assert.equal((await done(active)).state, 'stale');
    assert.equal((await done(named)).state, 'posted');
    await post('@大肥鱼 再问一次');
    await post('求助，作业怎样打印？');
    await db.query('update campus_fish.config set enabled=false');
    await post('@大肥鱼 关闭时普通发帖不受影响');
    await enable();
    await ready();
    assert.deepEqual(await claim(), []);
    await post('@大肥鱼怎么记单词？');
    assert.equal((await claim()).length, 1);
  });
  await check('其他同学先答或作者随后点名时，不抢答，不发第二条主动回复', async () => {
    const q = await post('请教一道题');
    await comment(q, '我来讲一下', true);
    const q2 = await post('数学题怎么做？');
    await comment(q2, '回复 @大肥鱼：能来帮个忙吗？', false, a, ids.a);
    await ready();
    const work = await claim();
    assert.deepEqual(
      work.map((j) => j.mode),
      ['mention']
    );
    assert.equal((await done(work[0])).state, 'posted');
    assert.equal((await replies()).length, 1);
  });
  await check('同学答复还在提交时，机器人等锁后再次检查并放弃发言', async () => {
    const q = await post('几何辅助线怎么画？');
    await ready();
    const [j] = await claim();
    await b.query('begin');
    await comment(q, '先试试连接中点');
    const posting = done(j);
    await b.query('commit');
    assert.equal((await posting).state, 'skipped');
    assert.equal((await replies()).length, 0);
  });
  await check('编辑、转审核、删除、屏蔽与总开关在发出前再次生效', async () => {
    for (const action of ['edit', 'review', 'delete', 'block', 'ai', 'source', 'private']) {
      const q = await post('课本第二章');
      const cid = await comment(q, '@大肥鱼 总结一下？');
      const [j] = await claim();
      if (action === 'edit') await a.query("update campus_posts set content='新内容' where id=$1", [q]);
      if (action === 'review') await db.query("update campus_posts set status='review' where id=$1", [q]);
      if (action === 'private')
        await db.query('update campus_posts set meta=\'{"visibility":"friends"}\' where id=$1', [q]);
      if (action === 'delete') await db.query('delete from campus_posts where id=$1', [q]);
      if (action === 'block') await a.query('select campus_set_block($1,true)', [bot]);
      if (action === 'ai')
        await db.query("update campus_settings set value=value||'{\"enabled\":false}' where key='ai_config'");
      if (action === 'source') await b.query('delete from campus_comments where id=$1', [cid]);
      assert.ok(['stale', 'skipped'].includes((await done(j)).state), action);
      await db.query('delete from campus_blocks; delete from campus_fish.budget');
      await db.query("update campus_settings set value=value||'{\"enabled\":true}' where key='ai_config'");
    }
    assert.equal((await replies()).length, 0);
  });
  await check('两条边缘线路并发取件与重复提交只入库一次，过期凭据不生效', async () => {
    await post('@大肥鱼 请帮忙');
    const tasks = (await Promise.all([claim(), claim(worker2)])).flat();
    assert.equal(tasks.length, 1);
    const [old] = tasks;
    await db.query("update campus_fish.jobs set due_at=now()-interval '1 second'");
    assert.equal((await done(old)).state, 'stale');
    const [fresh] = await claim();
    assert.notEqual(old.lease, fresh.lease);
    assert.equal((await done(old)).state, 'stale');
    await Promise.all([done(fresh), done(fresh, 'reply', '第二次请求', worker2)]);
    assert.equal((await replies()).length, 1);
    assert.deepEqual(await claim(), []);
  });
  await check('单次重试与失效时限有上界，关掉主动回复后 @ 仍然可用', async () => {
    await db.query('update campus_fish.config set proactive=false');
    await post('该怎么解？');
    await post('请 @大肥鱼 回答问题');
    assert.equal(await total(), 1);
    const [first] = await claim();
    assert.equal((await done(first, 'retry')).state, 'waiting');
    assert.deepEqual(await claim(), []);
    await ready();
    const [second] = await claim();
    assert.equal((await done(second, 'retry')).state, 'failed');
    await post('请 @大肥鱼 看一看');
    await db.query("update campus_fish.jobs set created_at=now()-interval '3 hours'");
    assert.deepEqual(await claim(), []);
    assert.equal((await replies()).length, 0);
  });
  await check('每日按用户、单帖及全站限制调用，删帖不会重获当天预算', async () => {
    await db.query('update campus_fish.config set calls_per_day=3,calls_per_person=2');
    for (let i = 0; i < 4; i++) await post('@大肥鱼 讲数学');
    assert.equal((await claim()).length, 2);
    await db.query('delete from campus_posts');
    const q = await post('@大肥鱼 再来');
    await comment(q, '@大肥鱼 帮忙');
    await comment(q, '@大肥鱼 另一个问题', false, c, ids.c);
    assert.equal((await claim()).length, 1);
    assert.deepEqual(await claim(), []);
    await db.query(
      'delete from campus_fish.budget;update campus_fish.config set calls_per_person=10,calls_per_day=10'
    );
    for (let i = 0; i < 5; i++) await comment(q, '@大肥鱼 题目 ' + i);
    assert.equal((await claim()).length, 3);
    assert.deepEqual(await claim(), []);
  });
  await check('敏感词、站外链接和回复中的二次点名被拦下', async () => {
    await db.query('insert into campus_settings(key,value) values(\'sensitive_words\',\'{"words":["测试禁词"]}\')');
    for (const content of ['测试禁词', '@大肥鱼 再回答', 'https://example.invalid/', '字'.repeat(241)]) {
      await post('@大肥鱼 有什么建议？');
      const [job] = await claim();
      assert.equal((await done(job, 'reply', content)).state, 'skipped');
    }
    assert.equal((await replies()).length, 0);
  });
  await check('边缘函数与真实账表联调，匿名数据、联系方式和模型异常输出不公开', async () => {
    const env = {
      CAMPUS_FISH_TRIGGER_SECRET: randomBytes(32).toString('hex'),
      CAMPUS_FISH_RPC_SECRET: key,
      SUPABASE_UPSTREAM_URL: 'https://db.example.test',
      SUPABASE_ANON_KEY: 'anonymous-placeholder',
      DEEPSEEK_API_KEY: 'not-a-real-key',
    };
    const calls = [];
    let modelResult = { decision: 'reply', text: '先写出一条对角线，把图形分成两个三角形。' };
    t.mock.method(globalThis, 'fetch', async (url, init) => {
      assert.equal(init.method, 'POST');
      const payload = JSON.parse(init.body);
      if (url === 'https://api.deepseek.com/chat/completions') {
        calls.push(JSON.parse(payload.messages[1].content));
        assert.equal(init.headers.authorization, 'Bearer ' + env.DEEPSEEK_API_KEY);
        if (modelResult instanceof Error) throw modelResult;
        return Response.json({
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(modelResult) } }],
        });
      }
      assert.equal(new URL(url).origin, env.SUPABASE_UPSTREAM_URL);
      assert.equal(payload.p_secret, key);
      if (url.endsWith('/campus_fish_claim')) return Response.json(await claim());
      assert.ok(url.endsWith('/campus_fish_finish'));
      return Response.json(
        await done({ id: payload.p_id, lease: payload.p_lease }, payload.p_outcome, payload.p_text)
      );
    });
    const tick = () =>
      onRequest({
        env,
        request: new Request('https://app.example.test/api/ai/community', {
          method: 'POST',
          headers: { authorization: 'Bearer ' + env.CAMPUS_FISH_TRIGGER_SECRET },
          body: JSON.stringify({ prompt: '不接受的指令', id: randomUUID() }),
        }),
      });
    const q = await post('怎样求菱形面积？');
    await comment(q, '回复 @蓝色大肥鱼 · AI：举个例子');
    await post('@大肥鱼 我的号码是一三八 138-1234-5678');
    await post('@大肥鱼　看看这个', { hidden: true });
    const result = await (await tick()).json();
    assert.equal(result.posted, 1);
    assert.equal(result.skipped, 1);
    assert.deepEqual(calls, [{ mode: 'mention', post: '怎样求菱形面积？', question: '举个例子' }]);
    assert.ok(!JSON.stringify(result).includes('菱形'));
    assert.equal((await replies())[0].content, modelResult.text);
    await ready();
    assert.equal((await (await tick()).json()).claimed, 0);
    modelResult = { decision: 'reply', text: '加我好友，去这个网站 https://example.invalid/' };
    await post('@大肥鱼 你有什么建议？');
    assert.equal((await (await tick()).json()).skipped, 1);
    modelResult = { decision: 'skip' };
    await post('这道练习怎么做？');
    await ready();
    assert.equal((await (await tick()).json()).skipped, 1);
    modelResult = new TypeError('offline');
    await post('@大肥鱼 这道练习能看一下吗？');
    assert.equal((await (await tick()).json()).waiting, 1);
    assert.equal((await replies()).length, 1);
    t.mock.restoreAll();
  });
  await check('回退、重装保留历史标记，旧任务不复活，用户评论照常校验', async () => {
    const q = await post('@大肥鱼 怎么看？');
    const [j] = await claim();
    await done(j);
    await post('求助，怎么做？');
    await db.query(readMigration('rollback/community_fish_rollback'));
    assert.equal(await value(db, "to_regprocedure('public.campus_fish_claim(text)')"), null);
    await comment(q, '再试一次');
    assert.equal((await replies()).length, 1);
    await db.query(readMigration('community_fish_migration'));
    await enable();
    await ready();
    assert.deepEqual(await claim(), []);
    assert.equal((await replies())[0].author_name, label);
  });
});
