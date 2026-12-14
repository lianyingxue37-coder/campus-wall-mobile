import assert from 'node:assert/strict';
import { databaseTest, fixture, value } from './fixture.mjs';
import { readMigration } from './postgres.mjs';

databaseTest('大肥鱼兑换码 · 管理员生成、同学兑换、试错暂停和回退', async (t) => {
  const { db, a, a2, b, c, ids, anon, admin } = await fixture(t, ['hot_posts', 'ai_reservation_attempt']);
  await db.query('create table auth.users(id uuid primary key, created_at timestamptz not null)');
  await db.query(readMigration('v2_13_invites_migration'));
  const migrate = () => db.query(readMigration('v2_13_redeem_codes_migration'));
  const rollback = () => db.query(readMigration('rollback/v2_13_redeem_codes_rollback'));
  await migrate(); await migrate();
  const create = (n, days, uses, note = '', user = admin) => value(user, 'campus_admin_redeem_create($1,$2,$3,$4)', [n, days, uses, note]);
  const redeem = (user, code) => value(user, 'campus_redeem_code($1)', [code]);
  const list = (user = admin, before = null, beforeCode = null, limit = 30) =>
    value(user, 'campus_admin_redeem_list($1,$2,$3)', [before, beforeCode, limit]);
  const toggle = (code, on, user = admin) => value(user, 'campus_admin_redeem_set_active($1,$2)', [code, on]);
  const expiry = (uid) => value(db, '(select ai_expires_at from campus_profiles where id=$1)', [uid]);
  const caseOf = (name, fn) => t.test(name, async () => {
    await db.query('truncate campus_growth.redeem_claims, campus_growth.redeem_codes, campus_growth.failed_codes, campus_growth.ai_grants cascade');
    await db.query("update campus_profiles set ai_expires_at=null, entitlements='{}', equipped_title=''");
    await fn();
  });
  const dashed = (code) => code.match(/.{4}/g).join('-');

  await caseOf('只有管理员能生成、查看和停用；码随机、12 位、不含易混字符；同学碰不到码表', async () => {
    const made = await create(5, 3, 2, '  QQ 群活动  ');
    assert.equal(made.codes.length, 5);
    for (const code of made.codes) assert.match(code, /^[A-HJ-NP-Z2-9]{12}$/);
    assert.equal(new Set(made.codes).size, 5);
    const page = await list();
    assert.equal(page.items.length, 5);
    assert.deepEqual(Object.keys(page.items[0]).sort(), ['active', 'code', 'created_at', 'days', 'max_uses', 'note', 'used_count']);
    assert.equal(page.items[0].note, 'QQ 群活动');
    for (const client of [a, anon]) {
      for (const sql of ['select * from campus_growth.redeem_codes', 'select * from campus_growth.redeem_claims',
        'select campus_growth.redeem_code_new()', "select campus_growth.campus_grant_ai_days('" + ids.a + "',7,'cdk','x')"]) {
        await assert.rejects(client.query(sql), { code: '42501' });
      }
      await assert.rejects(create(1, 3, 1, '', client), { code: '42501' });
      await assert.rejects(list(client), { code: '42501' });
      await assert.rejects(toggle(made.codes[0], false, client), { code: '42501' });
    }
    await assert.rejects(redeem(anon, made.codes[0]), { code: '42501' });
    await assert.rejects(create(51, 3, 1), /1 到 50/);
    await assert.rejects(create(1, 5, 1), /1、3 或 7/);
    await assert.rejects(create(1, 3, 0), /1 到 500/);
  });

  await caseOf('兑换成功：顺延订阅、点亮蓝标、记一条开通记录；小写、空格和横线都能认', async () => {
    const [code] = (await create(1, 3, 1)).codes;
    const before = Date.now();
    const ok = await redeem(a, '  ' + dashed(code).toLowerCase() + ' ');
    assert.equal(ok.ok, true);
    assert.equal(ok.days, 3);
    const until = new Date(ok.expires_at).getTime();
    assert.ok(Math.abs(until - before - 3 * 86400e3) < 60e3);
    const row = (await db.query('select entitlements, equipped_title from campus_profiles where id=$1', [ids.a])).rows[0];
    assert.deepEqual(row, { entitlements: ['ai_plus'], equipped_title: 'ai_plus' });
    const grants = (await db.query("select source, kind, days from campus_growth.ai_grants where uid=$1", [ids.a])).rows;
    assert.deepEqual(grants, [{ source: 'cdk', kind: 'days', days: 3 }]);
    assert.equal((await list()).items[0].used_count, 1);
    // 已经订阅的同学从原到期时间往后顺延，原来戴的称号不换
    await db.query("update campus_profiles set ai_expires_at=now()+interval '10 days', entitlements='{ai_plus,early}', equipped_title='early' where id=$1", [ids.b]);
    const [seven] = (await create(1, 7, 1)).codes;
    const was = new Date(await expiry(ids.b)).getTime();
    await redeem(b, seven);
    assert.ok(Math.abs(new Date(await expiry(ids.b)).getTime() - was - 7 * 86400e3) < 1000);
    assert.equal(await value(db, '(select equipped_title from campus_profiles where id=$1)', [ids.b]), 'early');
  });

  await caseOf('失败原因分得清：不存在、已停用、已领完、已用过；停用后能重新启用', async () => {
    const [one, two] = (await create(2, 1, 1)).codes;
    assert.equal((await redeem(a, 'ABCDEFGHJKLM')).state, 'invalid');
    assert.equal((await redeem(a, '')).state, 'invalid');
    assert.equal((await redeem(a, one)).state, 'ok');
    assert.equal((await redeem(a, one)).state, 'used');
    assert.equal((await redeem(b, one)).state, 'exhausted');
    assert.deepEqual(await toggle(dashed(two), false), { ok: true, active: false });
    assert.equal((await redeem(b, two)).state, 'disabled');
    await toggle(two, true);
    assert.equal((await redeem(b, two)).state, 'ok');
    assert.deepEqual(await toggle('ZZZZZZZZZZZZ', false), { ok: false, state: 'not_found' });
    assert.equal(await value(db, '(select count(*)::int from campus_growth.ai_grants)'), 2);
  });

  await caseOf('同一账号两处同时兑换只成功一次；多人抢最后一次只有一人拿到', async () => {
    const [code] = (await create(1, 3, 1)).codes;
    const both = await Promise.all([redeem(a, code), redeem(a2, code)]);
    assert.deepEqual(both.map((r) => r.state).sort(), ['ok', 'used']);
    const [last] = (await create(1, 3, 2)).codes;
    await redeem(a, last);
    const race = await Promise.all([redeem(b, last), redeem(c, last)]);
    assert.deepEqual(race.map((r) => r.state).sort(), ['exhausted', 'ok']);
    assert.equal((await list()).items.find((i) => i.code === last).used_count, 2);
  });

  await caseOf('输错 10 次暂停 1 小时，连对的码也不收；别人不受影响；一小时后恢复', async () => {
    const [code] = (await create(1, 3, 5)).codes;
    for (let i = 0; i < 10; i++) assert.equal((await redeem(a, 'ZZZZZZZZZZZ' + i)).state, 'invalid');
    assert.equal((await redeem(a, code)).state, 'throttled');
    assert.equal((await redeem(b, code)).state, 'ok');
    await db.query("update campus_growth.failed_codes set attempted_at=attempted_at-interval '61 minutes'");
    assert.equal((await redeem(a, code)).state, 'ok');
    // 已停用、已用过不算试错
    await toggle(code, false);
    for (let i = 0; i < 12; i++) assert.equal((await redeem(c, code)).state, 'disabled');
    await toggle(code, true);
    assert.equal((await redeem(c, code)).state, 'ok');
  });

  await caseOf('翻页按生成时间倒序，同一时刻生成的也不重不漏', async () => {
    await create(25, 1, 1);
    const seen = [];
    let page = await list(admin, null, null, 10);
    seen.push(...page.items);
    while (page.has_more) {
      const last = page.items[page.items.length - 1];
      page = await list(admin, last.created_at, last.code, 10);
      seen.push(...page.items);
    }
    assert.equal(seen.length, 25);
    assert.equal(new Set(seen.map((i) => i.code)).size, 25);
  });

  await caseOf('回退后同学和管理员都调不到；已兑换的到期时间和记录保留；可以重新安装', async () => {
    const [code] = (await create(1, 3, 1)).codes;
    await redeem(a, code);
    const kept = await expiry(ids.a);
    await rollback(); await rollback();
    await assert.rejects(redeem(a, code), { code: '42883' });
    await assert.rejects(list(), { code: '42883' });
    assert.equal(String(await expiry(ids.a)), String(kept));
    assert.equal(await value(db, '(select count(*)::int from campus_growth.redeem_claims)'), 1);
    await migrate();
    assert.equal((await redeem(a, code)).state, 'used');
  });
});
