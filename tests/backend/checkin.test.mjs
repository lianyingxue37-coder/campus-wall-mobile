import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { databaseTest, fixture, value } from './fixture.mjs';
import { readMigration } from './postgres.mjs';

databaseTest('每日签到和积分兑换 · 北京时间算天、连签奖励、称号、不重复扣', async (t) => {
  const { db, a, b, ids, anon } = await fixture(t, ['hot_posts', 'ai_reservation_attempt']);
  await db.query('create table auth.users(id uuid primary key, created_at timestamptz not null)');
  await db.query(readMigration('v2_13_invites_migration'));
  await db.query(readMigration('v2_13_redeem_codes_migration'));
  const migrate = () => db.query(readMigration('v2_13_checkin_migration'));
  const rollback = () => db.query(readMigration('rollback/v2_13_checkin_rollback'));
  await migrate(); await migrate();
  const checkin = (user) => value(user, 'campus_checkin()');
  const status = (user) => value(user, 'campus_checkin_status()');
  const redeem = (user, req = randomUUID()) => value(user, 'campus_points_redeem_ai($1)', [req]);
  const today = () => value(db, 'campus_growth.beijing_today()::text');
  // 把上次签到挪到 n 天前，连签设成 streak，模拟之前的打卡
  const history = async (uid, daysAgo, streak, points = null) => {
    await db.query(`update campus_profiles set last_checkin_day = campus_growth.beijing_today() - $2::int, checkin_streak = $3,
       points = coalesce($4, points) where id = $1`, [uid, daysAgo, streak, points]);
    // 测试里同一天反复「签到」：先把今天那条记录挪走，真实情况下今天签过会直接返回
    await db.query('delete from campus_growth.checkins where uid=$1 and day=campus_growth.beijing_today()', [uid]);
    await db.query("delete from campus_growth.points_log where reason='checkin' and ref=$1 || ':' || campus_growth.beijing_today()::text", [uid]);
  };
  const caseOf = (name, fn) => t.test(name, async () => {
    await db.query('truncate campus_growth.checkins, campus_growth.points_log, campus_growth.ai_grants cascade');
    await db.query("update campus_profiles set points=0, checkin_streak=0, last_checkin_day=null, ai_expires_at=null, entitlements='{}', equipped_title=''");
    await fn();
  });

  await caseOf('第一次签到 +10；同一天再签不加；天按北京时间算', async () => {
    assert.equal(await today(), await value(db, "((now() at time zone 'Asia/Shanghai')::date)::text"));
    assert.deepEqual(await status(a), { points: 0, streak: 0, checked_today: false, next_reward: 10, ai_day_cost: 80,
      titles: { sunshine_7d: false, paperplane_star: false } });
    const first = await checkin(a);
    assert.equal(first.ok, true);
    assert.equal(first.already, false);
    assert.equal(first.reward, 10);
    assert.equal(first.points, 10);
    assert.equal(first.streak, 1);
    assert.deepEqual(first.unlocked, []);
    const again = await checkin(a);
    assert.equal(again.already, true);
    assert.equal(again.points, 10);
    assert.equal((await status(a)).checked_today, true);
    assert.equal((await status(b)).points, 0, '别人不受影响');
    assert.equal(await value(db, '(select count(*)::int from campus_growth.points_log)'), 1);
    assert.equal((await checkin(b)).points, 10, '同一天别人也能签');
    assert.equal(await value(db, '(select count(*)::int from campus_growth.points_log)'), 2);
  });

  await caseOf('连续第 7 天 +30 并解锁「晨光」，第 21 天解锁「纸飞机之星」；断签从 1 重新算', async () => {
    await history(ids.a, 1, 5, 50);
    assert.equal((await status(a)).next_reward, 10);
    await history(ids.a, 1, 6, 60);
    assert.equal((await status(a)).next_reward, 30, '明天是第 7 天，提前写 +30');
    const seventh = await checkin(a);
    assert.equal(seventh.reward, 30);
    assert.equal(seventh.streak, 7);
    assert.equal(seventh.points, 90);
    assert.deepEqual(seventh.unlocked, ['sunshine_7d']);
    assert.equal(seventh.titles.sunshine_7d, true);
    await history(ids.a, 1, 20);
    const star = await checkin(a);
    assert.equal(star.reward, 30, '第 21 天也是 7 的倍数');
    assert.deepEqual(star.unlocked, ['paperplane_star'], '晨光已经有了，不重复加');
    assert.deepEqual(await value(db, '(select entitlements from campus_profiles where id=$1)', [ids.a]), ['sunshine_7d', 'paperplane_star']);
    await history(ids.a, 2, 9);
    assert.equal((await status(a)).streak, 0, '前天签的，连签已经断了');
    const restart = await checkin(a);
    assert.equal(restart.streak, 1);
    assert.equal(restart.reward, 10);
  });

  await caseOf('连点两下只签一次', async () => {
    const results = await Promise.all([checkin(a), checkin(a), checkin(a)]);
    assert.equal(results.filter((r) => !r.already).length, 1);
    assert.equal((await status(a)).points, 10);
  });

  await caseOf('80 积分换 1 天大肥鱼：不够时说差多少；同一个请求重发不重复扣；记一条发放', async () => {
    await history(ids.a, 1, 3, 70);
    assert.deepEqual(await redeem(a), { ok: false, state: 'not_enough', points: 70, need: 10 });
    await db.query('update campus_profiles set points=170 where id=$1', [ids.a]);
    const req = randomUUID();
    const res = await redeem(a, req);
    assert.equal(res.ok, true);
    assert.equal(res.points, 90);
    const hours = (Date.parse(res.expires_at) - Date.now()) / 3600e3;
    assert.ok(hours > 23.9 && hours <= 24, '开通 1 天');
    const retry = await redeem(a, req);
    assert.equal(retry.again, true);
    assert.equal(retry.points, 90, '重发不再扣');
    await assert.rejects(redeem(b, req), /请求编号无效/);
    const second = await redeem(a);
    assert.equal(second.points, 10);
    assert.ok(Date.parse(second.expires_at) - Date.parse(res.expires_at) > 23.9 * 3600e3, '第二天接着往后延');
    assert.deepEqual(await redeem(a), { ok: false, state: 'not_enough', points: 10, need: 70 });
    const grants = await value(db, "(select jsonb_agg(source order by activated_at) from campus_growth.ai_grants where uid=$1)", [ids.a]);
    assert.deepEqual(grants, ['points', 'points']);
    assert.deepEqual(await value(db, "(select entitlements from campus_profiles where id=$1)", [ids.a]), ['ai_plus']);
    assert.equal(await value(db, "(select sum(delta)::int from campus_growth.points_log where uid=$1)", [ids.a]), -160);
  });

  await caseOf('别人看不到积分；不能直接改积分；未登录不能签到；回退后数据保留', async () => {
    await checkin(a);
    for (const client of [b, anon]) {
      await assert.rejects(client.query('select points from campus_profiles'), { code: '42501' });
      await assert.rejects(client.query('select * from campus_growth.points_log'), { code: '42501' });
    }
    await assert.rejects(checkin(anon), { code: '42501' });
    await assert.rejects(a.query('update campus_profiles set points=9999 where id=$1', [ids.a]), { code: '42501' });
    await assert.rejects(a.query("select campus_growth.checkin_view(p) from campus_profiles p"), { code: '42501' });
    await rollback(); await rollback();
    await assert.rejects(checkin(a), { code: '42883' });
    assert.equal(await value(db, '(select points from campus_profiles where id=$1)', [ids.a]), 10);
    await migrate();
    assert.equal((await status(a)).points, 10);
  });
});
