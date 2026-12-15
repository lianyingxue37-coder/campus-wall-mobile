import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { databaseTest, fixture, value } from './fixture.mjs';
import { readMigration } from './postgres.mjs';

databaseTest('邀请与体验卡 · 本地 Auth 夹具、原站规则和真实 PostgreSQL 事务', async (t) => {
  const { db, a, a2, b, c, ids, anon, session, admin } = await fixture(t, ['hot_posts', 'ai_reservation_attempt']);
  // Only the Auth relation is simulated. Registration time is authoritative and separate from profile time.
  await db.query('create table auth.users(id uuid primary key, created_at timestamptz not null)');
  const migrate = () => db.query(readMigration('v2_13_invites_migration'));
  const rollback = () => db.query(readMigration('rollback/v2_13_invites_rollback'));
  await migrate(); await migrate();
  const secret = randomBytes(32).toString('hex');
  await db.query("insert into campus_ai_ledger_config values(1,sha256(convert_to($1,'UTF8')))",[secret]);
  const b2=await session(ids.b);
  const profile = (user=a) => value(user,'campus_invite_dashboard()');
  const wallet = (user=a) => value(user,'campus_trial_wallet()');
  const status = (user=a) => value(user,'campus_ai_status()');
  const activate = (id,user=a) => value(user,'campus_trial_activate($1)',[id]);
  const revoke = (id,user=admin) => value(user,'campus_admin_trial_revoke($1)',[id]);
  const bind = (user,code) => value(user,'campus_invite_bind($1)',[code]);
  const preview = (code) => value(anon,'campus_invite_preview($1)',[code]);
  const setup = async (client,uid,anonPost=false,copy='公开练习题') => {
    const id=randomUUID();
    await client.query("insert into campus_posts(id,author_id,author_name,type,content,is_anonymous) values($1,$2,'同学','study',$3,$4)",[id,uid,copy,anonPost]);
    return id;
  };
  const comment = (user,uid,id,hidden=false) => user.query(
    "insert into campus_comments(post_id,author_id,author_name,content,is_anonymous) values ($1,$2,'甲','先连中点试试', $3)",
    [id,uid,hidden]);
  const getCard = async (user=b,uid=ids.b)=>{
    assert.ok((await bind(user,(await profile()).code)).ok);
    await setup(user,uid);
    return (await wallet()).cards.find(g=>g.state==='ready').id;
  };
  const seed = async (age='1 minute')=>{
    const id=randomUUID();
    await db.query("insert into campus_profiles(id,nickname) values ($1,'小明的秘密')",[id]);
    await db.query("insert into auth.users values($1,clock_timestamp()-$2::interval)",[id,age]);
    return {id,user:await session(id)};
  };
  const claim = (id,attempt,tokens,client=a) => value(client,'campus_ai_reserve_attempt($1,$2,$3,$4)',[id,tokens,secret,attempt]);
  const release = (id,attempt) => value(a,'campus_ai_release_attempt($1,$2,$3)',[id,attempt,secret]);
  const pay = (id,spent) => value(anon,'campus_ai_settle($1,$2,$3)',[id,spent,secret]);
  const exact = (key) => value(db,"coalesce((select used_tokens::integer from campus_ai_token_usage where uid=$1 and period_key=$2),0)",[ids.a,key]);
  const fill = (key,quantity) => db.query('insert into campus_ai_token_usage(uid,period_key,used_tokens) values($1,$2,$3) on conflict(uid,period_key) do update set used_tokens=excluded.used_tokens',[ids.a,key,quantity]);
  const grantCount=()=>value(db,'(select count(*)::int from campus_growth.ai_grants)');
  const caseOf = async(name,fn)=>t.test(name, async()=>{
    await db.query('truncate campus_growth.failed_codes,campus_growth.invites,campus_growth.invite_codes,campus_growth.ai_grants,campus_growth.trial_holds,campus_ai_token_usage,campus_ai_reservations,campus_ai_cancelled_attempts,auth.users');
    await db.query("delete from campus_posts;update campus_profiles set ai_expires_at=null,entitlements='{}',equipped_title='';update campus_settings set value=value||'{\"enabled\":true}' where key='ai_config'");
    for(const [k,uid] of Object.entries(ids)){
      await db.query("insert into auth.users values ($1,clock_timestamp()-$2::interval)",[uid,({a:'2 months',b:'5 minutes',c:'3 hours',admin:'1 year'})[k]]);
    }
    await fn();
  });
  await caseOf('并发生成得到同一随机码，公开查询只给昵称，私有表和管理员接口不向同学开放',async()=>{
    const [left,right]=await Promise.all([profile(a),profile(a2)]);
    assert.match(left.code,/^[A-HJ-NP-Z2-9]{16}$/);
    assert.equal(left.code,right.code);
    assert.notEqual(left.code,(await profile(b)).code);
    assert.deepEqual(await preview(left.code.toLowerCase()),{nickname:'profile-a'});
    assert.equal(await preview('ABC'),null);
    for(const client of [anon,a]){
      for(const sql of ['select * from campus_growth.invites','select * from campus_growth.ai_grants',
        'select * from campus_growth.invite_codes','select * from campus_growth.trial_holds',
        'select campus_growth.campus_grant_ai_trial($$'+ids.a+'$$,3,500000,$$invite$$,$$test$$)',
        'select campus_admin_invites()','select campus_admin_invite_cards($$'+ids.a+'$$)']){
        await assert.rejects(client.query(sql),{code:'42501'});
      }
      await assert.rejects(revoke(randomUUID(),client),{code:'42501'});
    }
    await assert.rejects(profile(anon),{code:'42501'});
    await assert.rejects(wallet(anon),{code:'42501'});
    await assert.rejects(bind(anon,left.code),{code:'42501'});
    assert.equal(await grantCount(),0);
  });
  await caseOf('不能自邀、倒挂、换绑、使用失效链接或伪造注册时间，重试同一码为幂等',async()=>{
    const code=(await profile()).code, codeB=(await profile(b)).code, codeC=(await profile(c)).code;
    assert.equal((await bind(b,codeB)).state,'invalid');
    assert.equal((await bind(c,codeB)).state,'invalid');
    assert.equal((await bind(a,codeB)).state,'expired');
    await db.query('update campus_growth.invite_codes set enabled=false where uid=$1',[ids.a]);
    assert.equal(await preview(code),null);
    assert.equal((await bind(b,code)).state,'invalid');
    assert.equal((await profile()).code,null);
    await db.query('update campus_growth.invite_codes set enabled=true');
    assert.ok((await bind(b,code)).ok);
    assert.ok((await bind(b,code)).ok);
    assert.equal((await bind(b,codeC)).state,'already_bound');
    const info=await profile();
    assert.equal(info.pending,1);
    assert.match(info.waiting[0].label,/^同学\*\*\d\d$/);
    assert.ok(!JSON.stringify(info).includes(ids.b));
    assert.equal(info.earned,0);
    assert.equal(await grantCount(),0);
    const {user}=await seed('24 hours');
    assert.equal((await bind(user,code)).state,'expired');
  });
  await caseOf('连续试错十次暂停绑定，一小时后恢复，其他人不受影响',async()=>{
    const code=(await profile()).code;
    for(let j=0;j<10;j++)assert.equal((await bind(b,'无效-'+j)).state,'invalid');
    assert.equal((await bind(b,code)).state,'throttled');
    assert.ok((await bind(c,code)).ok);
    await db.query("update campus_growth.failed_codes set attempted_at=now()-interval '61 minutes'");
    assert.ok((await bind(b,code)).ok);
  });
  await caseOf('两条邀请码并发绑定只能成功一次',async()=>{
    const results=await Promise.all([bind(b,(await profile()).code),bind(b2,(await profile(c)).code)]);
    assert.equal(results.filter(x=>x.ok).length,1);
    assert.equal(results.find(x=>!x.ok).state,'already_bound');
    await setup(b,ids.b);
    assert.equal((await profile()).earned+(await profile(c)).earned,1);
  });
  await caseOf('匿名首帖和首评并发只发一次，删帖再发不补卡，新人拿不到卡和隐私',async()=>{
    const target=await setup(a,ids.a);
    const code=(await profile()).code;
    await bind(b,code);
    const [post]=await Promise.all([setup(b,ids.b,true,'不允许传给邀请人的文字'),comment(b2,ids.b,target,true)]);
    assert.equal(await grantCount(),1);
    await db.query('delete from campus_posts where id=$1',[post]);
    await comment(b,ids.b,target);
    const detail=await profile();
    assert.equal(detail.earned,1);assert.equal(detail.pending,0);
    assert.equal(detail.completed,1);
    const w=await wallet();
    for(const marker of [post,target,ids.b,'不允许传','先连中点','profile-b']) {
      assert.ok(!JSON.stringify([w,detail]).includes(marker));
    }
    assert.equal(w.cards.length,1);
    assert.equal(w.cards[0].days,3);
    assert.equal(w.cards[0].state,'ready');
    assert.equal(w.cards[0].tokens,500000);
    assert.equal((await wallet(b)).cards.length,0);
    assert.equal((await status()).period,'week');
  });
  await caseOf('匿名评论可以单独完成邀请，未通过的内容和非本人写入不发卡',async()=>{
    const target=await setup(a,ids.a);
    await bind(b,(await profile()).code);
    await assert.rejects(setup(b,ids.b,false,'  '));
    await db.query("insert into campus_posts(author_id,author_name,type,content,status) values($1,'同学','study','待审核','review')",[ids.b]);
    assert.equal(await grantCount(),0);
    await comment(b,ids.b,target,true);
    assert.equal(await grantCount(),1);
  });
  await caseOf('绑定回调慢于首发或与首发撞在一起都能补记一次',async()=>{
    const code=(await profile()).code;
    await setup(c,ids.c);
    await bind(c,code);
    await b.query('begin');
    await setup(b,ids.b,true);
    const result=bind(b2,code);
    await b.query('commit');
    assert.ok((await result).ok);assert.equal(await grantCount(),2);
  });
  await caseOf('四位新人同时达标只发三张，作废不腾名额，跨月不补发上月满额的卡',async()=>{
    const code=(await profile()).code;
    const group=await Promise.all([seed(),seed(),seed(),seed()]);
    await Promise.all(group.map(n=>bind(n.user,code)));
    await Promise.all(group.map(n=>setup(n.user,n.id)));
    assert.equal(await grantCount(),3);
    let st=await profile();assert.equal(st.earned,3);assert.equal(st.full,1);
    const page=await value(admin,'campus_admin_invites($1)',[ids.a]);
    assert.deepEqual(page.items[0],{id:ids.a,nickname:'profile-a',total:4,issued:3,full_count:1,muted:0,waiting:0});
    const extra=await value(admin,"campus_admin_invites('',null,2)");assert.ok(extra.has_more);
    const next=await value(admin,"campus_admin_invites('',$1,2)",[extra.items[1].id]);
    assert.ok(next.items.every(n=>!extra.items.some(p=>p.id===n.id)));
    const {cards}=await value(admin,'campus_admin_invite_cards($1)',[ids.a]);
    assert.equal(cards.length,3);
    assert.ok((await revoke(cards[0].id)).ok);
    assert.equal((await profile()).earned,3);
    const missed=await value(db,"(select invitee from campus_growth.invites where state='full')");
    await db.query("update campus_growth.invites set reward_month=(reward_month-interval '1 month')::date");
    await setup(group.find(x=>x.id===missed).user,missed);
    st=await profile();assert.equal(st.earned,0);
    await getCard();assert.equal((await profile()).earned,1);
    assert.equal(await grantCount(),4);
  });
  await caseOf('禁言中的邀请人没有奖励，解除禁言后同一个新人不能触发补发',async()=>{
    await db.query('alter table campus_profiles add column if not exists muted_until timestamptz');
    await db.query("update campus_profiles set muted_until=now()+interval '1 day' where id=$1",[ids.a]);
    await bind(b,(await profile()).code);
    await setup(b,ids.b);
    await db.query("update campus_profiles set muted_until=null");
    await setup(b,ids.b);
    assert.equal(await grantCount(),0);
    assert.equal((await profile()).muted,1);
  });

  await caseOf('会员和官方账号优先，不消耗卡。并发激活只有一张计时，不能激活他人的卡',async()=>{
    const one=await getCard(), two=await getCard(c,ids.c);
    assert.equal((await activate(one,b)).state,'unavailable');
    await db.query("update campus_profiles set ai_expires_at=now()+interval '1 day' where id=$1",[ids.a]);
    assert.equal((await activate(one)).state,'subscriber');
    await db.query("update campus_profiles set ai_expires_at=null,entitlements='{official}' where id=$1",[ids.a]);
    assert.equal((await activate(one)).state,'subscriber');
    await db.query("update campus_profiles set entitlements='{}' where id=$1",[ids.a]);
    const activations=await Promise.all([activate(one),activate(two,a2)]);
    assert.equal(activations.filter(x=>x.ok).length,1);
    const active=(await wallet()).cards.find(x=>x.state==='active');
    assert.equal((await activate(active.id)).state,'already_used');
    const st=await status();assert.equal(st.period,'trial');assert.equal(st.is_sub,false);
    assert.equal(st.remaining_tokens,500000);
    assert.ok(Math.abs(Date.parse(st.trial_expires_at)-Date.now()-72*3600000)<6500);
    assert.equal(await value(db,"(select ai_expires_at is null and not('ai_plus'=any(entitlements)) and equipped_title='' from campus_profiles where id=$1)",[ids.a]),true);
    await db.query("update campus_profiles set ai_expires_at=now()+interval '2 hours' where id=$1",[ids.a]);
    assert.equal((await status()).period,'day');
    const rid=randomUUID();await claim(rid,randomUUID(),400);await pay(rid,210);
    assert.equal(await exact(st.period_key),0);
    await db.query("update campus_profiles set ai_expires_at=null where id=$1",[ids.a]);
    assert.equal((await status()).period,'trial');
  });
  await caseOf('卡余额跨日不重置，恰好用完自动回到原免费周额度，到期不会续卡',async()=>{
    const free=await status();await fill(free.period_key,739);
    const g=await getCard();await activate(g);
    const st=await status();
    await fill(st.period_key,499000);
    const id=randomUUID();const x=await claim(id,randomUUID(),1000);assert.equal(x.period,'trial');
    assert.equal((await pay(id,1000)).remaining_tokens,0);
    assert.equal((await wallet()).cards[0].state,'empty');
    assert.equal((await status()).period,'week');assert.equal((await status()).used_tokens,739);
    const another=await getCard(c,ids.c);assert.ok((await activate(another)).ok);
    await db.query("update campus_growth.ai_grants set activated_at=now()-interval '73 hours', expires_at=now()-interval '1 hour' where id=$1",[another]);
    assert.equal((await status()).period,'week');assert.equal((await status()).remaining_tokens,100000-739);
    assert.equal((await activate(another)).state,'already_used');
  });
  await caseOf('卡尾额 100 + 免费周预扣 400，实际只用 64，原周全部退回且幂等',async()=>{
    const week=(await status()).period_key;
    await fill(week,217);
    await activate(await getCard());
    const card=(await status()).period_key;
    await fill(card,499900);
    const id=randomUUID(), attempt=randomUUID();
    assert.equal((await claim(id,attempt,500)).weekly_reserved,400);
    assert.equal(await exact(week),617);assert.equal(await exact(card),500000);
    const result=await Promise.all([pay(id,64),pay(id,64)]);
    assert.ok(result.every(x=>x.spent_tokens===64&&x.weekly_spent_tokens===0));
    assert.equal((await release(id,attempt)).released,false);
    assert.equal(await exact(week),217);assert.equal(await exact(card),499964);
    assert.equal((await status()).remaining_tokens,36);
  });
  await caseOf('预扣超出卡余额时精确拆分。用量比估算高也不能超扣卡或从会员日额度补扣',async()=>{
    const week=(await status()).period_key;
    await activate(await getCard());
    const card=(await status()).period_key;
    const id=randomUUID();
    await fill(card,499880);
    assert.equal((await claim(id,randomUUID(),80)).period,'trial');
    await db.query("update campus_profiles set ai_expires_at=now()+interval '7 days' where id=$1",[ids.a]);
    const result=await pay(id,260);
    assert.equal(result.trial_spent_tokens,120);assert.equal(result.weekly_spent_tokens,140);
    assert.equal(result.spent_tokens,260);
    assert.equal((await pay(id,0)).spent_tokens,260);
    assert.equal(await exact(card),500000);assert.equal(await exact(week),140);
    assert.equal((await status()).period,'day');assert.equal((await status()).used_tokens,0);
  });
  await caseOf('合计不足不预扣。错误密钥、撤销先到和其他尝试不动余额，正确撤销退两份',async()=>{
    const week=(await status()).period_key;
    await activate(await getCard());
    const card=(await status()).period_key;
    await fill(card,499970);await fill(week,99960);
    const id=randomUUID(),old=randomUUID(),attempt=randomUUID();
    assert.equal((await claim(id,attempt,71)).reason,'quota_insufficient');
    await release(id,old);await assert.rejects(claim(id,old,66),/已撤销/);
    assert.equal(await exact(week),99960);assert.equal(await exact(card),499970);
    assert.equal((await claim(id,attempt,66)).weekly_reserved,36);
    await assert.rejects(value(anon,'campus_ai_settle($1,0,$2)',[id,randomBytes(32).toString('hex')]),{code:'42501'});
    assert.equal((await release(id,old)).released,false);
    assert.equal((await release(id,attempt)).released,true);
    assert.equal(await exact(week),99960);assert.equal(await exact(card),499970);
    assert.equal((await pay(id,60)).spent_tokens,0);
  });
  await caseOf('跨周后结算退回原周，作废后新请求走免费，不因旧结算恢复卡的使用权',async()=>{
    const week=(await status()).period_key, oldWeek='W:2001-01-01';
    const g=await getCard();await activate(g);
    const card=(await status()).period_key;
    await fill(card,499950);
    const id=randomUUID();assert.ok((await claim(id,randomUUID(),500)).ok);
    await db.query('update campus_growth.trial_holds set week_key=$1 where request_id=$2',[oldWeek,id]);
    await db.query('update campus_ai_token_usage set period_key=$1 where uid=$2 and period_key=$3',[oldWeek,ids.a,week]);
    assert.ok((await revoke(g)).ok);assert.ok((await revoke(g)).ok);
    assert.equal((await status()).period,'week');
    await pay(id,66);assert.equal(await exact(oldWeek),16);assert.equal(await exact(week),0);
    assert.equal((await wallet()).cards[0].state,'revoked');
    assert.equal((await activate(g)).state,'unavailable');
    assert.equal((await status()).remaining_tokens,100000);
  });
  await caseOf('待结算的卡锁住下一张。连续两条线路预扣不会超出卡加免费额度',async()=>{
    const first=await getCard(),second=await getCard(c,ids.c);
    const week=(await status()).period_key;
    await activate(first);const card=(await status()).period_key;
    await fill(card,499950);await fill(week,99955);
    const keys=[randomUUID(),randomUUID()];
    const results=await Promise.all([claim(keys[0],randomUUID(),65),claim(keys[1],randomUUID(),65,a2)]);
    assert.equal(results.filter(x=>x.ok).length,1);
    assert.equal((await activate(second)).state,'active');
    assert.equal(await exact(card),500000);assert.equal(await exact(week),99970);
    await pay(keys[results.findIndex(r=>r.ok)],54);
    assert.equal(await exact(week),99959);
    assert.ok((await activate(second)).ok);
  });
  await caseOf('回退前拦住未结算请求，回退两次、重新安装两次，卡与分享码保持原样',async()=>{
    const code=(await profile()).code;
    await activate(await getCard());
    const id=randomUUID();
    assert.ok((await claim(id,randomUUID(),600)).ok);
    await assert.rejects(rollback(),/未结算/);await db.query('rollback');
    await pay(id,123);
    await rollback();await rollback();
    assert.equal(await value(db,"to_regprocedure('public.campus_invite_bind(text)')"),null);
    assert.equal((await status()).period,'week');
    const other=randomUUID();assert.ok((await claim(other,randomUUID(),60)).ok);await pay(other,4);
    await migrate();await migrate();
    assert.equal((await status()).remaining_tokens,499877);
    assert.equal((await profile()).code,code);
    assert.equal(await grantCount(),1);
  });
});
