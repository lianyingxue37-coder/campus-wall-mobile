-- 纸飞机 · 邀请同学。v2.12.14 + ai_reservation_attempt_migration.sql。
-- 依赖 Supabase Auth 和 pgcrypto。只对绑定过的新账号生效，不导入历史邀请。
begin;

create schema if not exists campus_growth;
revoke all on schema campus_growth from public, anon, authenticated;

do $$
begin
  if to_regprocedure('public.campus_ai_reserve_attempt(uuid,integer,text,uuid)') is null
     or to_regprocedure('public.campus_ai_release_attempt(uuid,uuid,text)') is null then
    raise exception '请先安装 AI 请求预留与撤销迁移';
  end if;
  if to_regclass('auth.users') is null then raise exception '需要可信的 Auth 注册时间'; end if;
  if to_regprocedure('extensions.gen_random_bytes(integer)') is null
    and to_regprocedure('public.gen_random_bytes(integer)') is null then raise exception '需要 pgcrypto'; end if;
end;
$$;

-- 邀请码不含用户信息。试错记录与发卡账本留给兑换码、积分等来源复用。
create table if not exists campus_growth.invite_codes (
  uid uuid primary key,
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{16}$'),
  enabled boolean not null default true,
  created_at timestamptz not null default clock_timestamp()
);
create table if not exists campus_growth.failed_codes (
  uid uuid not null,
  attempted_at timestamptz not null default clock_timestamp()
);
create index if not exists failed_codes_by_user on campus_growth.failed_codes(uid,attempted_at);
create index if not exists failed_codes_by_time on campus_growth.failed_codes(attempted_at);

-- 记账和激活分离。发卡不更新 campus_profiles 上的付费到期日、称号或 ai_plus。
create table if not exists campus_growth.ai_grants (
  id uuid primary key default gen_random_uuid(),
  uid uuid not null,
  source text not null check (source in ('invite','cdk','points','pay')),
  ref text not null check (length(ref) between 1 and 128),
  kind text not null check (kind in ('trial','days')),
  days integer not null check (days between 1 and 3660),
  tokens bigint check (tokens > 0),
  issued_at timestamptz not null default clock_timestamp(),
  activated_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid,
  unique (source, ref),
  check ((kind='trial') = (tokens is not null)),
  check ((activated_at is null) = (expires_at is null)),
  check (expires_at > activated_at),
  check ((revoked_at is null) = (revoked_by is null))
);
create index if not exists ai_grants_by_user on campus_growth.ai_grants(uid,issued_at desc);
create index if not exists ai_grants_active on campus_growth.ai_grants(uid,expires_at)
  where kind='trial' and activated_at is not null and revoked_at is null;

-- 不保存触发内容、标题、帖子或评论 ID，也不向邀请人下发被邀请人的 ID。
create table if not exists campus_growth.invites (
  id uuid not null default gen_random_uuid() unique,
  invitee uuid primary key,
  inviter uuid not null check (inviter<>invitee),
  bound_at timestamptz not null default clock_timestamp(),
  state text not null default 'waiting' check (state in ('waiting','issued','full','muted')),
  reward_month date,
  slot smallint check (slot between 1 and 3),
  grant_id uuid unique references campus_growth.ai_grants(id),
  unique (inviter,reward_month,slot),
  check ((state='waiting') = (reward_month is null)),
  check ((state='issued') = (grant_id is not null)),
  check ((state='issued') = (slot is not null))
);
create index if not exists invites_by_sender on campus_growth.invites(inviter,bound_at desc);
create index if not exists invites_waiting on campus_growth.invites(inviter,bound_at desc) where state='waiting';

-- 保留原预扣账本，只给体验卡请求额外记录免费周额度借用及结算。卡余额由 T:<卡号> 账期计算。
create table if not exists campus_growth.trial_holds (
  request_id uuid primary key references public.campus_ai_reservations(id) on delete cascade,
  week_key text not null,
  week_reserved integer not null check (week_reserved >= 0),
  week_spent integer check (week_spent >= 0)
);
revoke all on all tables in schema campus_growth from public,anon,authenticated;

create or replace function campus_growth.random_code()
returns text language plpgsql volatile set search_path='' as $$
declare
  bytes bytea;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
begin
  if to_regprocedure('extensions.gen_random_bytes(integer)') is not null then
    bytes := extensions.gen_random_bytes(16);
  else
    bytes := public.gen_random_bytes(16);
  end if;
  for i in 0..15 loop
    result := result || substr(alphabet,1+get_byte(bytes,i)%32,1);
  end loop;
  return result;
end;
$$;

create or replace function campus_growth.invite_code_for(p_uid uuid)
returns text language plpgsql set search_path='' as $$
declare
  item campus_growth.invite_codes;
begin
  for i in 1..5 loop
    select * into item from campus_growth.invite_codes where uid=p_uid;
    if found then return case when item.enabled then item.code end; end if;
    insert into campus_growth.invite_codes(uid,code) values(p_uid,campus_growth.random_code())
      on conflict do nothing returning * into item;
    if found then return item.code; end if;
  end loop;
  raise exception '生成链接失败，请稍后重试';
end;
$$;

create or replace function campus_growth.campus_grant_ai_trial(
  p_uid uuid, p_days integer, p_tokens integer, p_source text, p_ref text
) returns uuid language plpgsql set search_path='' as $$
declare
  g campus_growth.ai_grants;
begin
  insert into campus_growth.ai_grants(uid,source,ref,kind,days,tokens)
    values(p_uid,p_source,p_ref,'trial',p_days,p_tokens)
    on conflict (source,ref) do nothing returning * into g;
  if not found then
    select * into strict g from campus_growth.ai_grants where source=p_source and ref=p_ref;
    if g.uid<>p_uid or g.kind<>'trial' or g.days<>p_days or g.tokens<>p_tokens then
      raise exception '发放记录不一致';
    end if;
  end if;
  return g.id;
end;
$$;

-- 公开接口只给昵称，不返回学校、标识、头像、邀请进度或权益。
create or replace function public.campus_invite_preview(p_code text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('nickname',left(coalesce(nullif(btrim(p.nickname),''),'校园同学'),32))
  from campus_growth.invite_codes c
  join public.campus_profiles p on p.id=c.uid
  join auth.users u on u.id=c.uid
  where c.enabled and length(p_code)<=32 and c.code=upper(btrim(p_code))
$$;

-- 对同一新人只决策一次。先锁邀请行，再串行分配邀请人本月的 3 个名额。
create or replace function campus_growth.reward_first_action(p_newcomer uuid)
returns void language plpgsql set search_path='' as $$
declare
  i campus_growth.invites;
  month_cn date;
  grant_key uuid;
  next_slot smallint;
  muted boolean;
  decision text;
begin
  select * into i from campus_growth.invites
    where invitee=p_newcomer and state='waiting' for update;
  if not found then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('campus-reward:'||i.inviter,0));
  month_cn := date_trunc('month',clock_timestamp() at time zone 'Asia/Shanghai')::date;
  -- 兼容独立部署和后续禁言模块。未安装 muted_until 时旧版资料无该字段。
  select coalesce((to_jsonb(p)->>'muted_until')::timestamptz>clock_timestamp(),false)
    into muted from public.campus_profiles p join auth.users u on u.id=p.id where p.id=i.inviter;
  if not found then return; end if;
  select (count(*)+1)::smallint into next_slot from campus_growth.invites
    where inviter=i.inviter and reward_month=month_cn and state='issued';
  if muted then decision := 'muted';
  elsif next_slot>3 then decision := 'full';
  else
    decision := 'issued';
    grant_key:=campus_growth.campus_grant_ai_trial(i.inviter,3,500000,'invite',i.id::text);
  end if;
  update campus_growth.invites set state=decision,reward_month=month_cn,
    slot=case when decision='issued' then next_slot end,grant_id=grant_key where invitee=p_newcomer;
end;
$$;

create or replace function campus_growth.first_action()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  uid_now uuid := auth.uid();
begin
  if uid_now is null or new.author_id is distinct from uid_now::text then return null; end if;
  if tg_table_name='campus_posts' then
    if new.status<>'active' then return null; end if;
  elsif not exists(select 1 from public.campus_posts where id=new.post_id and status='active') then
    return null;
  end if;
  -- 与绑定共用事务锁。绑定 RPC 与首帖同时到达时，后提交的一方可看见另一方。
  perform pg_advisory_xact_lock(hashtextextended('campus-bind:'||uid_now,0));
  perform campus_growth.reward_first_action(uid_now);
  return null;
end;
$$;
create or replace trigger campus_invite_first_post after insert on public.campus_posts
  for each row execute function campus_growth.first_action();
create or replace trigger campus_invite_first_comment after insert on public.campus_comments
  for each row execute function campus_growth.first_action();

create or replace function public.campus_invite_bind(p_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid_now uuid:=auth.uid();
  joined timestamptz;
  referrer uuid;
  linked uuid;
  normalized text:=upper(btrim(left(coalesce(p_code,''),33)));
  instant timestamptz;
begin
  if uid_now is null then raise exception '请先登录' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('campus-bind:'||uid_now,0));
  instant := clock_timestamp();
  select inviter into linked from campus_growth.invites where invitee=uid_now;
  if found then
    if exists (select 1 from campus_growth.invite_codes where uid=linked and code=normalized) then
      return jsonb_build_object('ok',true,'state','bound');
    end if;
    return jsonb_build_object('ok',false,'state','already_bound');
  end if;
  select created_at into joined from auth.users where id=uid_now;
  if joined is null or joined>instant or joined<=instant-interval '24 hours' then
    return jsonb_build_object('ok',false,'state','expired');
  end if;
  delete from campus_growth.failed_codes where ctid in (
    select ctid from campus_growth.failed_codes where attempted_at<=instant-interval '1 hour'
      order by attempted_at limit 100 for update skip locked);
  if (select count(*) from campus_growth.failed_codes where uid=uid_now
      and attempted_at>instant-interval '1 hour')>=10 then
    return jsonb_build_object('ok',false,'state','throttled');
  end if;
  select c.uid into referrer from campus_growth.invite_codes c
    join auth.users u on u.id=c.uid
    join public.campus_profiles p on p.id=c.uid
    where c.code=normalized and c.enabled and c.uid<>uid_now and u.created_at<joined
    for share of c;
  if not found then
    insert into campus_growth.failed_codes(uid) values(uid_now);
    return jsonb_build_object('ok',false,'state','invalid');
  end if;
  insert into campus_growth.invites(invitee,inviter) values (uid_now,referrer);
  -- 注册后断网重试时，第一条合规内容可能已提交成功。仅判断存在性。
  if exists (select 1 from public.campus_posts where author_id=uid_now::text and status='active'
               and created_at>=joined)
    or exists (select 1 from public.campus_comments c join public.campus_posts p on p.id=c.post_id
                where c.author_id=uid_now::text and c.created_at>=joined and p.status='active') then
    perform campus_growth.reward_first_action(uid_now);
  end if;
  return jsonb_build_object('ok',true,'state','bound');
end;
$$;

-- 保留原来的付费、官方与免费计算，以及原预扣、结算的凭据校验。升级和回退均不复制账本。
do $$
begin
  if to_regprocedure('campus_growth.campus_ai_status()') is null then
    alter function public.campus_ai_status() set schema campus_growth;
    alter function public.campus_ai_reserve(uuid,integer,text) set schema campus_growth;
    alter function public.campus_ai_settle(uuid,integer,text) set schema campus_growth;
  end if;
end;
$$;

create or replace function public.campus_ai_status()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  st jsonb := campus_growth.campus_ai_status();
  card record;
begin
  if auth.uid() is null or (st->>'is_sub')::boolean then return st; end if;
  select g.id,g.tokens,g.expires_at,coalesce(t.used_tokens,0) as used into card
    from campus_growth.ai_grants g left join public.campus_ai_token_usage t
      on t.uid=g.uid and t.period_key='T:'||g.id::text
    where g.uid=auth.uid() and g.kind='trial' and g.revoked_at is null
      and g.expires_at>clock_timestamp() and g.tokens>coalesce(t.used_tokens,0)
    order by g.expires_at, g.id limit 1;
  if not found then return st; end if;
  return st || jsonb_build_object('period','trial','period_key','T:'||card.id,
    'used_tokens',card.used,'limit_tokens',card.tokens,'remaining_tokens',card.tokens-card.used,
    'trial_expires_at',card.expires_at,'weekly_remaining',(st->>'remaining_tokens')::bigint);
end;
$$;

-- 保留原单账期路径。预估量超过卡的尾额时，卡先预留，差额才从当前免费周预留。
-- 若原预扣因其他原因失败，绝不绕过它。两次预留在同一账号事务锁、同一事务内完成。
create or replace function public.campus_ai_reserve(p_id uuid,p_tokens integer,p_secret text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  result jsonb;
  week jsonb;
  split integer:=0;
  tail integer;
  uid_now uuid:=auth.uid();
begin
  result:=campus_growth.campus_ai_reserve(p_id,p_tokens,p_secret);
  if (result->>'period') is distinct from 'trial' then return result; end if;
  if not (result->>'ok')::boolean and result->>'reason' is distinct from 'quota_insufficient' then
    return result;
  end if;
  week:=campus_growth.campus_ai_status();
  if week->>'period'<>'week' then raise exception '订阅状态已变化，请重试'; end if;
  if not (result->>'ok')::boolean then
    tail:=(result->>'remaining_tokens')::integer;
    split:=p_tokens-tail;
    if tail<=0 or split<=0 or split>(week->>'remaining_tokens')::bigint then return result; end if;
    result:=campus_growth.campus_ai_reserve(p_id,tail,p_secret);
    if not (result->>'ok')::boolean then return result; end if;
    if result->>'period'<>'trial' then raise exception '体验卡状态已变化，请重试'; end if;
    insert into public.campus_ai_token_usage(uid,period_key,used_tokens,updated_at)
      values(uid_now,week->>'period_key',split,now()) on conflict(uid,period_key)
      do update set used_tokens=public.campus_ai_token_usage.used_tokens+excluded.used_tokens, updated_at=now();
  end if;
  insert into campus_growth.trial_holds(request_id,week_key,week_reserved)
    values(p_id,week->>'period_key',split);
  return result || jsonb_build_object('weekly_reserved',split);
end;
$$;

-- 沿原卡和原周回写。切账号、跨周、卡失效、升级会员或边缘重复回调都不把退款记到新周期。
create or replace function public.campus_ai_settle(p_id uuid,p_tokens integer,p_secret text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  entry public.campus_ai_reservations;
  hold campus_growth.trial_holds;
  used bigint;
  card_spent integer;
  week_extra integer;
  result jsonb;
begin
  select * into hold from campus_growth.trial_holds where request_id=p_id;
  if not found then return campus_growth.campus_ai_settle(p_id,p_tokens,p_secret); end if;
  if length(coalesce(p_secret,''))<32 or not exists (
    select 1 from public.campus_ai_ledger_config where id=1 and secret_hash=sha256(convert_to(p_secret,'UTF8'))
  ) then raise exception '额度服务未配置' using errcode='42501'; end if;
  if p_tokens is null or p_tokens not between 0 and 200000 then raise exception '用量无效'; end if;
  select * into strict entry from public.campus_ai_reservations where id=p_id;
  perform pg_advisory_xact_lock(hashtextextended('campus-ai:'||entry.uid,0));
  select * into strict hold from campus_growth.trial_holds where request_id=p_id for update;
  if hold.week_spent is null then
    select used_tokens into strict used from public.campus_ai_token_usage
      where uid=entry.uid and period_key=entry.period_key for update;
    -- 估算偏小时，优先使用卡上未被其他在途请求占用的额度。
    card_spent:=least(p_tokens,greatest(0,entry.token_limit-used+entry.reserved_tokens));
    week_extra:=p_tokens-card_spent;
    result:=campus_growth.campus_ai_settle(p_id,card_spent,p_secret);
    if week_extra<>hold.week_reserved then
      insert into public.campus_ai_token_usage(uid,period_key,used_tokens,updated_at)
        values(entry.uid,hold.week_key,week_extra,now())
        on conflict(uid,period_key) do update set
          used_tokens=greatest(0,public.campus_ai_token_usage.used_tokens-hold.week_reserved+week_extra),
          updated_at=now();
    end if;
    update campus_growth.trial_holds set week_spent=week_extra where request_id=p_id;
  else
    result:=campus_growth.campus_ai_settle(p_id,0,p_secret);
    week_extra:=hold.week_spent;
  end if;
  return result || jsonb_build_object('spent_tokens',(result->>'spent_tokens')::integer+week_extra,
    'trial_spent_tokens',(result->>'spent_tokens')::integer,'weekly_spent_tokens',week_extra);
end;
$$;

create or replace function public.campus_invite_dashboard()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid:=auth.uid();
  cn date:=date_trunc('month',clock_timestamp() at time zone 'Asia/Shanghai')::date;
  code_value text;
  summary jsonb;
  waiting jsonb;
begin
  if me is null then raise exception '请先登录' using errcode='42501'; end if;
  if not exists (select 1 from public.campus_profiles p join auth.users u on u.id=p.id where p.id=me) then
    return jsonb_build_object('ready',false);
  end if;
  code_value:=campus_growth.invite_code_for(me);
  select jsonb_build_object('earned',count(*) filter(where reward_month=cn and state='issued'),
    'pending',count(*) filter(where state='waiting'),
    'completed',count(*) filter(where state<>'waiting'),
    'full',count(*) filter(where reward_month=cn and state='full'),
    'muted',count(*) filter(where reward_month=cn and state='muted'))
    into summary from campus_growth.invites where inviter=me;
  select coalesce(jsonb_agg(jsonb_build_object('label','同学**'||lpad((get_byte(uuid_send(x.id),0)%100)::text,2,'0'))),
         '[]'::jsonb)
    into waiting from (select id from campus_growth.invites where inviter=me
      and state='waiting' order by bound_at desc limit 12) x;
  return summary || jsonb_build_object('ready',true,'code',code_value,'monthly_limit',3,
    'month',to_char(cn,'YYYY-MM'),'waiting',waiting);
end;
$$;

-- 只返回持卡人需要的字段；不带邀请码、来源账号或发帖时间。
create or replace function campus_growth.cards_for(p_uid uuid,p_admin boolean)
returns jsonb language sql stable set search_path='' as $$
  with cards as (
    select g.id,g.issued_at,g.days,g.tokens,g.expires_at,
      greatest(0,g.tokens-coalesce(t.used_tokens,0)) as left_tokens,
      case
        when g.revoked_at is not null then 'revoked'
        when g.activated_at is null then 'ready'
        when g.expires_at<=statement_timestamp() then 'expired'
        when coalesce(t.used_tokens,0)>=g.tokens then 'empty'
        else 'active'
      end as state
    from campus_growth.ai_grants g
    left join public.campus_ai_token_usage t on t.uid=g.uid and t.period_key='T:'||g.id::text
    where g.uid=p_uid and g.kind='trial' and g.source='invite'
  ), shown as (
    select * from cards order by case state when 'active' then 0 when 'ready' then 1 else 2 end,
      issued_at desc, id limit 120
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'days',days,'tokens',tokens,
    'remaining_tokens',case when state in ('expired','revoked') then 0 else left_tokens end,
    'state',state,'expires_at',expires_at) ||
    case when p_admin then jsonb_build_object('issued_at',issued_at) else '{}'::jsonb end),'[]'::jsonb)
  from shown
$$;

create or replace function public.campus_trial_wallet()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid:=auth.uid();
  st jsonb;
begin
  if me is null then raise exception '请先登录' using errcode='42501'; end if;
  st:=public.campus_ai_status();
  return jsonb_build_object('cards',campus_growth.cards_for(me,false),'is_sub',(st->>'is_sub')::boolean,
    'enabled',(st->>'enabled')::boolean,'period',st->>'period');
end;
$$;

create or replace function public.campus_trial_activate(p_card uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid:=auth.uid();
  card campus_growth.ai_grants;
  st jsonb;
  moment timestamptz;
begin
  if me is null then raise exception '请先登录' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('campus-ai:'||me,0));
  select * into card from campus_growth.ai_grants where id=p_card and uid=me and kind='trial' for update;
  if not found or card.revoked_at is not null then return jsonb_build_object('ok',false,'state','unavailable'); end if;
  if card.activated_at is not null then
    return jsonb_build_object('ok',false,'state','already_used');
  end if;
  perform 1 from public.campus_profiles where id=me for share;
  if not found then return jsonb_build_object('ok',false,'state','unavailable'); end if;
  st:=public.campus_ai_status();
  if not (st->>'enabled')::boolean then return jsonb_build_object('ok',false,'state','disabled'); end if;
  if (st->>'is_sub')::boolean then return jsonb_build_object('ok',false,'state','subscriber'); end if;
  if st->>'period'='trial' or exists (
    select 1 from campus_growth.ai_grants g join public.campus_ai_reservations r
      on r.uid=g.uid and r.period_key='T:'||g.id::text
      where g.uid=me and g.revoked_at is null and g.expires_at>clock_timestamp() and r.settled_at is null
  ) then return jsonb_build_object('ok',false,'state','active'); end if;
  moment:=clock_timestamp();
  update campus_growth.ai_grants set activated_at=moment,expires_at=moment+make_interval(hours=>24*days)
    where id=p_card returning * into card;
  return jsonb_build_object('ok',true,'state','active','expires_at',card.expires_at);
end;
$$;

-- 管理员按昵称检索、游标翻页。没有邀请的同学计数为 0，不暴露匿名内容或被邀请人关系。
create or replace function public.campus_admin_invites(
  p_query text default '', p_after uuid default null, p_limit integer default 20
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  lim integer:=greatest(1,least(50,coalesce(p_limit,20)));
  result jsonb;
begin
  if auth.uid() is null or public.is_campus_admin() is not true then
    raise exception '无管理员权限' using errcode='42501';
  end if;
  with people as (
    select id,nickname from public.campus_profiles
    where (p_after is null or id>p_after)
      and (coalesce(btrim(p_query),'')='' or strpos(lower(nickname),lower(left(btrim(p_query),64)))>0
           or id::text=btrim(p_query))
    order by id limit lim+1
  ), listed as (
    select p.id,p.nickname,s.* from (select * from people order by id limit lim) p
    cross join lateral (select count(*) as total,count(*) filter(where state='issued') as issued,
      count(*) filter(where state='full') as full_count,count(*) filter(where state='muted') as muted,
      count(*) filter(where state='waiting') as waiting
      from campus_growth.invites where inviter=p.id) s
  )
  select jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(l) order by id),'[]'::jsonb),
    'has_more',(select count(*)>lim from people)) into result from listed l;
  return result;
end;
$$;

create or replace function public.campus_admin_invite_cards(p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or public.is_campus_admin() is not true then
    raise exception '无管理员权限' using errcode='42501';
  end if;
  return jsonb_build_object('cards',campus_growth.cards_for(p_uid,true));
end;
$$;

create or replace function public.campus_admin_trial_revoke(p_card uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid;
begin
  if auth.uid() is null or public.is_campus_admin() is not true then
    raise exception '无管理员权限' using errcode='42501';
  end if;
  select uid into owner_id from campus_growth.ai_grants where id=p_card and source='invite' and kind='trial';
  if not found then return jsonb_build_object('ok',false,'state','not_found'); end if;
  perform pg_advisory_xact_lock(hashtextextended('campus-ai:'||owner_id,0));
  update campus_growth.ai_grants set revoked_at=clock_timestamp(),revoked_by=auth.uid()
    where id=p_card and revoked_at is null;
  return jsonb_build_object('ok',true,'state','revoked');
end;
$$;

revoke execute on all functions in schema campus_growth from public,anon,authenticated;
revoke execute on function public.campus_invite_preview(text),public.campus_invite_bind(text),
  public.campus_invite_dashboard(),public.campus_trial_wallet(),public.campus_trial_activate(uuid),
  public.campus_admin_invites(text,uuid,integer),public.campus_admin_invite_cards(uuid),
  public.campus_admin_trial_revoke(uuid),public.campus_ai_status(),
  public.campus_ai_reserve(uuid,integer,text),public.campus_ai_settle(uuid,integer,text)
  from public,anon,authenticated;
grant execute on function public.campus_invite_preview(text),public.campus_ai_status(),
  public.campus_ai_settle(uuid,integer,text) to anon,authenticated;
grant execute on function public.campus_invite_bind(text),public.campus_invite_dashboard(),
  public.campus_trial_wallet(),public.campus_trial_activate(uuid),
  public.campus_admin_invites(text,uuid,integer),public.campus_admin_invite_cards(uuid),
  public.campus_admin_trial_revoke(uuid),public.campus_ai_reserve(uuid,integer,text) to authenticated;
commit;

-- 只读验证（管理员在隔离测试库执行）：
-- select state,count(*) from campus_growth.invites group by state;
-- select count(*) from campus_growth.invites where inviter=invitee; -- 0
-- select has_schema_privilege('authenticated','campus_growth','USAGE'); -- false
-- 普通账户执行 select public.campus_admin_invites(); 应报 42501「无管理员权限」。
-- 带卡用户执行 select public.campus_ai_status(); period 应为 trial，is_sub 应为 false。
