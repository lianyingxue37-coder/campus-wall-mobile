import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { databaseTest, fixture, value } from './fixture.mjs';

databaseTest('订单、到账和会员权益', async (t) => {
  const { db, a, a2, b, c, admin, anon, ids, migrate, rollback } = await fixture(t, ['payment_order_lifecycle']);
  const secret = randomBytes(24).toString('hex');
  await db.query("insert into campus_ai_ledger_config values (1,sha256(convert_to($1,'UTF8')))", [secret]);
  await db.query(`
    insert into campus_settings(key,value) values
      ('afdian_pay','{"enabled":true,"links":{"ai_7d":"https://afdian.com/a/test","ai_30d":"https://ifdian.net/a/test"}}');
    insert into campus_pay_codes(channel,amount,image)
      values ('wechat',0,'data:image/png;base64,dGVzdA=='), ('alipay',5,'data:image/png;base64,dGVzdA==');
    create schema net;
    create table net.calls(body jsonb);
    create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds int)
    returns void language sql as $$insert into net.calls values ($2)$$;
    update campus_private_notify set enabled = true, url = 'https://notify.example.invalid';
  `);
  const create = (user, channel, plan = 'ai_7d') => value(user, 'campus_pay_order_create($1,$2)', [plan, channel]);
  const state = (user, id) => value(user, 'campus_pay_order_state($1)', [id]);
  const claim = (user, id, note) => value(user, 'campus_pay_order_claim($1,$2)', [id, note]);
  const cancel = (user, id) => value(user, 'campus_pay_order_cancel($1)', [id]);
  const decide = (id, yes = true) => value(admin, 'campus_admin_pay_decide($1,$2)', [id, yes]);
  const expire = (id) =>
    db.query("update campus_pay_orders set expires_at=now()-interval '1 second' where id=$1", [id]);
  async function receipt(ord, event) {
    const orders = [{ out_trade_no: event, status: 2, total_amount: ord.amount, remark: '单号 ' + ord.code }];
    const response = await value(anon, 'campus_pay_afdian_receipts($1,$2)', [secret, JSON.stringify(orders)]);
    return response.results[0].status;
  }

  await t.test('同账号并发下单复用同一单，两个用户的动态金额分别分配', async () => {
    const [first, again, other] = await Promise.all([create(a, 'wechat'), create(a2, 'wechat'), create(b, 'wechat')]);
    for (const key of ['id', 'code', 'amount', 'expires_at', 'qr_image', 'payment_state'])
      assert.equal(first[key], again[key]);
    assert.notEqual(first.amount, other.amount);
    assert.equal(first.can_pay, true);
    assert.equal((await state(a, first.id)).channel, 'wechat');
    await assert.rejects(state(b, first.id), /不可查看/);
    await assert.rejects(state(anon, first.id), { code: '42501' });
    await assert.rejects(claim(b, first.id, 'x'), /订单不存在/);
    await assert.rejects(create(a, 'afdian'), /先取消旧订单/);
    await expire(first.id);
    const expired = await state(a, first.id);
    assert.equal(expired.payment_state, 'expired');
    assert.equal(expired.can_pay, false);
    assert.equal(expired.can_claim, true);
    assert.ok(!('qr_image' in expired));
    await assert.rejects(create(a, 'wechat'), /已超时/);
    await cancel(a, first.id);
    assert.equal((await state(a, first.id)).payment_state, 'cancelled');
    const replacement = await create(a, 'afdian');
    assert.notEqual(replacement.code, first.code);
    assert.notEqual(replacement.id, first.id);
    await cancel(a, replacement.id);
    await cancel(b, other.id);
  });

  await t.test('固定金额、渠道下架与改价不改写快照', async () => {
    const order = await create(c, 'alipay', 'ai_15d');
    assert.equal(order.amount, 5);
    assert.equal(order.is_dynamic_amount, false);
    assert.ok((await state(c, order.id)).qr_image);
    await db.query("update campus_pay_codes set active=false where channel='alipay'");
    assert.equal((await state(c, order.id)).payment_state, 'unavailable');
    await db.query("update campus_pay_codes set active=true where channel='alipay'");
    await db.query("update campus_pay_plans set price_cny=6 where id='ai_15d'");
    await assert.rejects(create(c, 'alipay', 'ai_15d'), /已变更/);
    assert.equal((await state(c, order.id)).amount, 5);
    await db.query("update campus_pay_plans set price_cny=5 where id='ai_15d'");
    await cancel(c, order.id);
  });

  await t.test('超时仍可核对，双击仅通知一次，核单中拒绝换渠道或取消', async () => {
    const order = await create(a, 'afdian');
    assert.equal((await state(a, order.id)).pay_url, order.pay_url);
    await expire(order.id);
    assert.ok(!('pay_url' in (await state(a, order.id))));
    const claims = await Promise.all([claim(a, order.id, '一'), claim(a2, order.id, '二')]);
    assert.equal(claims.filter((x) => x.already_claimed).length, 1);
    assert.equal(claims[0].claimed_at, claims[1].claimed_at);
    const notes = await db.query('select body from net.calls');
    assert.equal(notes.rowCount, 1);
    assert.match(notes.rows[0].body.text, /爱发电/);
    const pending = await state(a, order.id);
    assert.equal(pending.payment_state, 'claimed');
    assert.ok(!pending.can_cancel && !pending.can_claim && !pending.can_pay);
    await assert.rejects(cancel(a, order.id), /不可取消/);
    await assert.rejects(create(a, 'wechat'), /核对/);
    await assert.rejects(create(a, 'afdian'), /核对/);
    await assert.rejects(value(b, 'campus_admin_pay_decide($1,true)', [order.id]), /无管理员权限/);
    assert.equal(await receipt(order, 'LATE-0001'), 'paid');
    assert.equal(await receipt(order, 'LATE-0001'), 'duplicate_receipt');
    assert.equal((await state(a, order.id)).payment_state, 'paid');
    await assert.rejects(decide(order.id), /已处理/);
    assert.equal((await value(a, 'campus_ai_roleplay_status()')).allowed, false);
  });

  await t.test('推送、补查、人工并发确认月卡只续期一次，保留已有周卡', async () => {
    const before = await value(a, 'campus_ai_status()');
    const order = await create(a, 'afdian', 'ai_30d');
    const [p1, p2, manual] = await Promise.allSettled([
      receipt(order, 'MONTH-0002'),
      receipt(order, 'MONTH-0002'),
      decide(order.id),
    ]);
    assert.equal(p1.status, 'fulfilled');
    assert.equal(p2.status, 'fulfilled');
    assert.equal([p1.value, p2.value].filter((s) => s === 'duplicate_receipt').length, 1);
    assert.equal([p1.value, p2.value].filter((s) => s === 'paid').length + Number(manual.status === 'fulfilled'), 1);
    if (manual.status === 'rejected') assert.match(manual.reason.message, /已处理/);
    const after = await value(a, 'campus_ai_status()');
    assert.equal(Date.parse(after.expires_at) - Date.parse(before.expires_at), 30 * 86400000);
    const role = await value(a, 'campus_ai_roleplay_status()');
    assert.equal(role.allowed, true);
    assert.ok(Math.abs(Date.parse(role.until) - Date.now() - 30 * 86400000) < 60000);
    assert.equal(await value(db, '(select cardinality(entitlements) from campus_profiles where id=$1)', [ids.a]), 1);
    await db.query("update campus_profiles set ai_expires_at=now()-interval '1 second' where id=$1", [ids.a]);
    assert.equal((await value(a, 'campus_ai_roleplay_status()')).allowed, false);
    assert.equal((await value(a, 'campus_ai_status()')).period, 'week');
  });

  await t.test('不存在的收款权益接收者不能被标记已发放', async () => {
    const order = await create(c, 'wechat');
    await db.query('delete from campus_profiles where id=$1', [ids.c]);
    const closed = await state(c, order.id);
    assert.equal(closed.payment_state, 'unavailable');
    assert.equal(closed.can_pay, false);
    assert.ok(!('qr_image' in closed));
    await assert.rejects(create(c, 'afdian'), /个人资料/);
    await assert.rejects(decide(order.id), /账号资料不存在/);
    assert.equal((await state(c, order.id)).status, 'open');
    await decide(order.id, false);
    assert.equal((await state(c, order.id)).payment_state, 'rejected');
  });

  await t.test('回滚与重装保留已付款订单及到账流水', async () => {
    await rollback();
    assert.equal(await value(db, "to_regprocedure('public.campus_pay_order_state(bigint)')"), null);
    const old = await create(b, 'wechat');
    await migrate();
    assert.equal((await state(b, old.id)).code, old.code);
    assert.equal(await value(db, '(select count(*)::int from campus_pay_receipts)'), 2);
    assert.equal(await value(db, "(select count(*)::int from campus_pay_orders where status='paid')"), 2);
  });
});
