-- 纸飞机 · 每日签到、连续打卡和积分兑换大肥鱼。
-- 依赖 v2_13_invites_migration.sql（发放记录表 ai_grants）和 v2_13_redeem_codes_migration.sql（campus_grant_ai_days）。
-- 积分和连签存在资料表里，但不授权给 anon / authenticated 读：别人看不到你的积分，本人通过 campus_checkin_status() 看。
-- 天按北京时间算。签到 +10，每连续第 7 天 +30；连签 7 天解锁「晨光」称号，21 天解锁「纸飞机之星」。80 积分换 1 天大肥鱼。
begin;

alter table public.campus_profiles add column if not exists points integer not null default 0;
alter table public.campus_profiles add column if not exists checkin_streak integer not null default 0;
alter table public.campus_profiles add column if not exists last_checkin_day date;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'campus_profiles_points_nonneg') then
    alter table public.campus_profiles add constraint campus_profiles_points_nonneg check (points >= 0 and checkin_streak >= 0);
  end if;
end;
$$;

create schema if not exists campus_growth;
revoke all on schema campus_growth from public, anon, authenticated;

create table if not exists campus_growth.checkins (
  uid uuid not null,
  day date not null,
  reward integer not null check (reward > 0),
  streak integer not null check (streak > 0),
  created_at timestamptz not null default clock_timestamp(),
  primary key (uid, day)
);
-- 积分流水：每次加减一行，balance 是变动后的余额。同一笔（reason + ref）只记一次，重试不会重复扣。
-- ref：签到是「账号:日期」，兑换是前端给的请求编号
create table if not exists campus_growth.points_log (
  id bigint generated always as identity primary key,
  uid uuid not null,
  delta integer not null check (delta <> 0),
  reason text not null check (reason in ('checkin', 'ai_day')),
  ref text not null,
  balance integer not null check (balance >= 0),
  created_at timestamptz not null default clock_timestamp(),
  unique (reason, ref)
);
create index if not exists points_log_uid on campus_growth.points_log(uid, id desc);
revoke all on all tables in schema campus_growth from public, anon, authenticated;

create or replace function campus_growth.beijing_today()
returns date language sql stable set search_path = '' as $$
  select (clock_timestamp() at time zone 'Asia/Shanghai')::date
$$;

-- 给前端看的签到状态。连签：今天或昨天签过才算还连着，断了显示 0
create or replace function campus_growth.checkin_view(p public.campus_profiles)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  today date := campus_growth.beijing_today();
  streak integer := case when p.last_checkin_day >= today - 1 then p.checkin_streak else 0 end;
  checked boolean := coalesce(p.last_checkin_day = today, false);
begin
  return jsonb_build_object(
    'points', p.points,
    'streak', streak,
    'checked_today', checked,
    -- 下一次签到（没签就是今天，签了就是明天）能拿多少
    'next_reward', case when (streak + 1) % 7 = 0 then 30 else 10 end,
    'ai_day_cost', 80,
    'titles', jsonb_build_object(
      'sunshine_7d', 'sunshine_7d' = any(coalesce(p.entitlements, '{}')),
      'paperplane_star', 'paperplane_star' = any(coalesce(p.entitlements, '{}'))));
end;
$$;

create or replace function public.campus_checkin_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p public.campus_profiles;
begin
  if auth.uid() is null then raise exception '请先登录' using errcode = '42501'; end if;
  select * into p from public.campus_profiles where id = auth.uid();
  if not found then return jsonb_build_object('points', 0, 'streak', 0, 'checked_today', false, 'next_reward', 10, 'ai_day_cost', 80); end if;
  return campus_growth.checkin_view(p);
end;
$$;

create or replace function public.campus_checkin()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date := campus_growth.beijing_today();
  p public.campus_profiles;
  streak integer;
  reward integer;
  unlocked text[] := '{}';
begin
  if uid is null then raise exception '请先登录' using errcode = '42501'; end if;
  -- 锁住这一行：连点两下只会签一次
  select * into p from public.campus_profiles where id = uid for update;
  if not found then raise exception '请先完善个人资料'; end if;
  if p.last_checkin_day = today then
    return campus_growth.checkin_view(p) || jsonb_build_object('ok', true, 'already', true);
  end if;
  streak := case when p.last_checkin_day = today - 1 then p.checkin_streak + 1 else 1 end;
  reward := case when streak % 7 = 0 then 30 else 10 end;
  if streak >= 7 and not ('sunshine_7d' = any(coalesce(p.entitlements, '{}'))) then unlocked := unlocked || 'sunshine_7d'::text; end if;
  if streak >= 21 and not ('paperplane_star' = any(coalesce(p.entitlements, '{}'))) then unlocked := unlocked || 'paperplane_star'::text; end if;
  insert into campus_growth.checkins(uid, day, reward, streak) values (uid, today, reward, streak);
  update public.campus_profiles
    set points = points + reward, checkin_streak = streak, last_checkin_day = today,
        entitlements = coalesce(entitlements, '{}') || unlocked, updated_at = now()
    where id = uid
    returning * into p;
  insert into campus_growth.points_log(uid, delta, reason, ref, balance) values (uid, reward, 'checkin', uid::text || ':' || today::text, p.points);
  return campus_growth.checkin_view(p) || jsonb_build_object('ok', true, 'already', false, 'reward', reward, 'unlocked', to_jsonb(unlocked));
end;
$$;

-- 80 积分换 1 天大肥鱼。p_request 由前端每次点按钮时生成：网络断了重发同一个编号，不会扣两次
create or replace function public.campus_points_redeem_ai(p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cost constant integer := 80;
  p public.campus_profiles;
  done campus_growth.points_log;
begin
  if uid is null then raise exception '请先登录' using errcode = '42501'; end if;
  if p_request is null then raise exception '缺少请求编号'; end if;
  select * into p from public.campus_profiles where id = uid for update;
  if not found then raise exception '请先完善个人资料'; end if;
  select * into done from campus_growth.points_log where reason = 'ai_day' and ref = p_request::text;
  if found then
    if done.uid <> uid then raise exception '请求编号无效'; end if;
    return jsonb_build_object('ok', true, 'again', true, 'points', p.points, 'expires_at', p.ai_expires_at);
  end if;
  if p.points < cost then
    return jsonb_build_object('ok', false, 'state', 'not_enough', 'points', p.points, 'need', cost - p.points);
  end if;
  update public.campus_profiles set points = points - cost where id = uid returning points into p.points;
  insert into campus_growth.points_log(uid, delta, reason, ref, balance) values (uid, -cost, 'ai_day', p_request::text, p.points);
  perform campus_growth.campus_grant_ai_days(uid, 1, 'points', 'points:' || p_request::text);
  select ai_expires_at into p.ai_expires_at from public.campus_profiles where id = uid;
  return jsonb_build_object('ok', true, 'again', false, 'points', p.points, 'expires_at', p.ai_expires_at);
end;
$$;

revoke execute on function campus_growth.beijing_today(), campus_growth.checkin_view(public.campus_profiles)
  from public, anon, authenticated;
revoke execute on function public.campus_checkin_status(), public.campus_checkin(), public.campus_points_redeem_ai(uuid)
  from public, anon, authenticated;
grant execute on function public.campus_checkin_status(), public.campus_checkin(), public.campus_points_redeem_ai(uuid)
  to authenticated;
commit;

-- 只读验证：
-- select has_column_privilege('authenticated','public.campus_profiles','points','SELECT'); -- false
-- select count(*) from campus_growth.points_log; -- 每次签到、兑换各一行
