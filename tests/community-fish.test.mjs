import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { onRequest } from '../functions/api/ai/community.js';

const env = {
  CAMPUS_FISH_TRIGGER_SECRET: randomUUID(),
  CAMPUS_FISH_RPC_SECRET: randomUUID(),
  SUPABASE_ANON_KEY: 'test-only-anon',
  SUPABASE_UPSTREAM_URL: 'https://db.example.test/',
  DEEPSEEK_API_KEY: 'test-only-model',
};
const tick = (conf = env, token = env.CAMPUS_FISH_TRIGGER_SECRET, method = 'POST') =>
  onRequest({
    env: conf,
    request: new Request('https://edge.example.test/api/ai/community', {
      method,
      headers: { authorization: 'Bearer ' + token },
      body: method === 'POST' ? JSON.stringify({ post: '调用者提供的文字', mode: 'proactive' }) : undefined,
    }),
  });
const job = (post = '古诗中的意象怎么找？', question = '@大肥鱼') => ({
  id: randomUUID(),
  lease: randomUUID(),
  post,
  question,
  mode: 'mention',
});
const completion = (o, reason = 'stop') =>
  Response.json({
    choices: [{ finish_reason: reason, message: { content: typeof o === 'string' ? o : JSON.stringify(o) } }],
  });
function harness(t, jobs, model, finish) {
  const seen = { model: [], finish: [], claims: 0 };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(init.redirect, 'error');
    assert.ok(init.signal instanceof AbortSignal);
    if (url === 'https://api.deepseek.com/chat/completions') {
      assert.equal(init.headers.authorization, 'Bearer ' + env.DEEPSEEK_API_KEY);
      assert.ok(!JSON.stringify(body).includes(env.CAMPUS_FISH_RPC_SECRET));
      seen.model.push(body);
      return model(body);
    }
    assert.equal(init.headers.authorization, 'Bearer ' + env.SUPABASE_ANON_KEY);
    assert.equal(body.p_secret, env.CAMPUS_FISH_RPC_SECRET);
    if (url === 'https://db.example.test/rest/v1/rpc/campus_fish_claim') {
      seen.claims++;
      assert.deepEqual(Object.keys(body), ['p_secret']);
      return Response.json(jobs);
    }
    assert.equal(url, 'https://db.example.test/rest/v1/rpc/campus_fish_finish');
    seen.finish.push(body);
    if (finish) return finish(body);
    const state = { reply: 'posted', retry: 'waiting', skip: 'skipped' }[body.p_outcome];
    return Response.json({ state });
  });
  return seen;
}

test('只接受独立触发密钥的 POST，未配置时不取件', async (t) => {
  const seen = harness(t, []);
  assert.equal((await tick(env, 'wrong')).status, 401);
  assert.equal((await tick(env, env.CAMPUS_FISH_RPC_SECRET)).status, 401);
  assert.equal((await tick(env, undefined, 'GET')).status, 405);
  for (const item of Object.keys(env)) assert.equal((await tick({ ...env, [item]: '' })).status, 503);
  assert.equal((await tick({ ...env, CAMPUS_FISH_RPC_SECRET: env.CAMPUS_FISH_TRIGGER_SECRET })).status, 503);
  assert.equal((await tick({ ...env, SUPABASE_UPSTREAM_URL: 'http://db.example.test' })).status, 503);
  assert.equal(seen.claims, 0);
});

test('只点名时读原帖，点回复时剥去姓名前缀，其他人的属性不会交给模型', async (t) => {
  const list = [
    job(),
    job('看了《春望》。', '回复 ＠蓝色大肥鱼 · AI：举个例子？'),
    { ...job('如何记忆单词？', null), mode: 'proactive' },
  ];
  list[0].author_name = '不能外发';
  const seen = harness(t, list, () => completion({ decision: 'reply', text: '先读题目，再读诗句。' }));
  const result = await tick();
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.equal(data.posted, 3);
  assert.ok(!JSON.stringify(data).includes(list[0].lease));
  assert.equal(seen.finish.length, 3);
  const prompts = seen.model.map((m) => JSON.parse(m.messages[1].content));
  assert.deepEqual(prompts[0], { mode: 'mention', post: '古诗中的意象怎么找？', question: null });
  assert.equal(prompts[1].question, '举个例子？');
  assert.equal(prompts[2].mode, 'proactive');
  assert.ok(seen.finish.every((r) => r.p_text === '先读题目，再读诗句。'));
});

test('紧接中文的点名可以识别，其他用户名仍被拦下', async (t) => {
  const seen = harness(
    t,
    [
      job('课本第三章', '＠大肥鱼请讲讲这道题'),
      job('如何解题？', '@大肥鱼干 帮忙'),
      job('如何解题？', '@大肥鱼怎么写？'),
    ],
    () => completion({ decision: 'skip' })
  );
  await tick();
  assert.deepEqual(
    seen.model.map((m) => JSON.parse(m.messages[1].content).question),
    ['请讲讲这道题', '怎么写？']
  );
});
for (const entries of [
  ['联系方式', '手机号 １３８１２３４５６７８', '加我好友', '链接 https://example.test'],
  ['关联人物和明显隐私', '@其他同学，请帮忙', '学号和身份证', '告诉我他的家庭地址'],
  ['拒绝参与', '不 用 A I', '别 让 蓝色大肥鱼回答', '不需要ＡＩ'],
  ['分隔符和零宽字符', '号码 138·1234·1234', '１３８。１\u200b２３４。５６７８', '微 信 见'],
  ['空白和格式异常', '　', '字'.repeat(801), '<b>消息</b>'],
])
  test(entries[0] + '不发给上游', async (t) => {
    const seen = harness(
      t,
      entries.slice(1).map((text) => job(text))
    );
    const data = await (await tick()).json();
    assert.equal(data.skipped, 3);
    assert.equal(seen.model.length, 0);
    assert.ok(seen.finish.every((row) => row.p_outcome === 'skip' && !('p_text' in row)));
  });

test('模型拒答、截断、格式异常均不生成评论', async (t) => {
  const answers = [
    completion({ decision: 'skip' }),
    completion({ decision: 'reply', text: '没说完' }, 'length'),
    completion('不完整的 JSON'),
  ];
  const seen = harness(t, [job(), job(), job()], () => answers.shift());
  assert.equal((await (await tick()).json()).skipped, 3);
  assert.equal(seen.model.length, 3);
});
test('模型输出联系方式、二次点名、超长文本不会写入', async (t) => {
  const texts = ['@大肥鱼 继续', '号码 １\u200b３８ ８８８８ ８８８８', '字'.repeat(241)];
  const seen = harness(t, [job(), job(), job()], () => completion({ decision: 'reply', text: texts.shift() }));
  assert.equal((await (await tick()).json()).skipped, 3);
  assert.ok(seen.finish.every((row) => row.p_outcome === 'skip' && !('p_text' in row)));
});
test('单个上游失败只重试该任务，其他任务单独提交，不回传内容', async (t) => {
  const seen = harness(t, [job(), job('第二条问题')], (body) => {
    if (body.messages[1].content.includes('第二条问题')) throw Error('private model error');
    return completion({ decision: 'reply', text: '第一条回复' });
  });
  const res = await tick();
  const body = await res.json();
  assert.equal(res.status, 502);
  assert.equal(body.waiting, 1);
  assert.equal(body.posted, 1);
  assert.equal(seen.finish.length, 2);
  assert.doesNotMatch(JSON.stringify(body), /private|问题|回复/);
});
test('入库结果未知不会重新调用模型或重复提交', async (t) => {
  const seen = harness(
    t,
    [job()],
    () => completion({ decision: 'reply', text: '先画图。' }),
    () => {
      throw Error('unknown');
    }
  );
  const res = await tick();
  assert.equal(res.status, 502);
  assert.equal(seen.claims, 1);
  assert.equal(seen.model.length, 1);
  assert.equal(seen.finish.length, 1);
});
test('拒绝异常批次，空队列没有模型流量', async (t) => {
  const duplicate = job();
  for (const jobs of [
    null,
    {},
    [null],
    [{ ...job(), lease: '' }],
    [duplicate, duplicate],
    [job(), job(), job(), job()],
    [],
  ]) {
    const seen = harness(t, jobs);
    assert.equal((await tick()).status, Array.isArray(jobs) && jobs.length === 0 ? 200 : 502);
    assert.equal(seen.model.length + seen.finish.length, 0);
    t.mock.restoreAll();
  }
});

test('订阅用户即时唤醒复用账本密钥、校验资格并回传真实消耗 token', async (t) => {
  const ledgerEnv = {
    CAMPUS_AI_LEDGER_SECRET: randomUUID(),
    DEEPSEEK_API_KEY: 'test-only-model',
    SUPABASE_UPSTREAM_URL: 'https://db.example.test',
  };
  const finished = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'https://db.example.test/rest/v1/rpc/campus_fish_status') {
      assert.equal(init.headers.authorization, 'Bearer user-jwt');
      assert.equal(init.headers.apikey, 'pub-anon-key');
      return Response.json({ mentions: true, proactive: false, subscriber_only: true, can_use: true });
    }
    if (url === 'https://db.example.test/rest/v1/rpc/campus_fish_claim') {
      assert.equal(JSON.parse(init.body).p_secret, ledgerEnv.CAMPUS_AI_LEDGER_SECRET);
      return Response.json([job('二次函数顶点怎么求？', '@蓝色大肥鱼 讲讲配方法')]);
    }
    if (url === 'https://api.deepseek.com/chat/completions') {
      return Response.json({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ decision: 'reply', text: '先把二次项系数提出来，再配成完全平方式就能看出顶点。' }) } }],
        usage: { total_tokens: 412 },
      });
    }
    assert.equal(url, 'https://db.example.test/rest/v1/rpc/campus_fish_finish');
    finished.push(JSON.parse(init.body));
    return Response.json({ state: 'posted' });
  });

  const res = await onRequest({
    env: ledgerEnv,
    request: new Request('https://edge.example.test/api/ai/community', {
      method: 'POST',
      headers: {
        authorization: 'Bearer user-jwt',
        apikey: 'pub-anon-key',
        'x-campus-wakeup': '1',
      },
      body: '{}',
    }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.posted, 1);
  assert.equal(finished.length, 1);
  assert.equal(finished[0].p_tokens, 412);
});

test('未订阅用户的即时唤醒被 403 拦截，不会领取或消耗模型', async (t) => {
  const ledgerEnv = {
    CAMPUS_AI_LEDGER_SECRET: randomUUID(),
    DEEPSEEK_API_KEY: 'test-only-model',
    SUPABASE_UPSTREAM_URL: 'https://db.example.test',
  };
  let claims = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('/campus_fish_status')) {
      return Response.json({ mentions: true, subscriber_only: true, can_use: false });
    }
    claims++;
    return Response.json([]);
  });
  const res = await onRequest({
    env: ledgerEnv,
    request: new Request('https://edge.example.test/api/ai/community', {
      method: 'POST',
      headers: {
        authorization: 'Bearer free-user-jwt',
        apikey: 'pub-anon-key',
        'x-campus-wakeup': '1',
      },
      body: '{}',
    }),
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, 'SUBSCRIPTION_REQUIRED');
  assert.equal(claims, 0);
});
