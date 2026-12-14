-- 纸飞机 · 大肥鱼体验兑换码（CDK）。依赖 v2_13_invites_migration.sql（campus_growth 架构、开通记录表、试错记录表）。
-- 码由服务端随机生成，只能走管理员函数读写；同学只能调用兑换函数，看不到任何码表。
begin;

do $$
begin
  if to_regclass('campus_growth.ai_grants') is null or to_regclass('campus_growth.failed_codes') is null then
    raise exception '请先安装 v2_13_invites_migration.sql';
  end if;
end;
$$;

-- 码只存去掉分隔符后的 12 位，显示时再按 4 位一组加横线。
create table if not exists campus_growth.redeem_codes (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{12}$'),
  days integer not null check (days in (1, 3, 7)),
  max_uses integer not null check (max_uses between 1 and 500),
  used_count integer not null default 0 check (used_count between 0 and max_uses),
  note text not null default '' check (length(note) <= 60),
  active boolean not null default true,
  created_by uuid not null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists redeem_codes_recent on campus_growth.redeem_codes(created_at desc, code);

create table if not exists campus_growth.redeem_claims (
  code text not null references campus_growth.redeem_codes(code),
  uid uuid not null,
  grant_id uuid not null unique references campus_growth.ai_grants(id),
  claimed_at timestamptz not null default clock_timestamp(),
  primary key (code, uid)
);
revoke all on all tables in schema campus_growth from public, anon, authenticated;

-- 付费、兑换码、积分共用的开通逻辑：顺延到期时间，加上 ai_plus 权益，没戴称号时戴上默认称号，并记一条开通记录。
-- 同一来源和编号只开通一次，重试返回同一条记录。
create or replace function campus_growth.campus_grant_ai_days(p_uid uuid, p_days integer, p_source text, p_ref text)
returns uuid language plpgsql set search_path = '' as $$
declare
  g campus_growth.ai_grants;
  start_at timestamptz := clock_timestamp();
  until timestamptz;
begin
  if p_days is null or p_days not between 1 and 3660 then raise exception '开通天数无效'; end if;
  select * into g from campus_growth.ai_grants where source = p_source and ref = p_ref;
  if found then
    if g.uid <> p_uid or g.kind <> 'days' or g.days <> p_days then raise exception '开通记录不一致'; end if;
    return g.id;
  end if;
  update public.campus_profiles
    set ai_expires_at = greatest(coalesce(ai_expires_at, start_at), start_at) + make_interval(days => p_days),
        entitlements = case
          when 'ai_plus' = any(coalesce(entitlements, '{}'::text[])) then entitlements
          else array_append(coalesce(entitlements, '{}'::text[]), 'ai_plus')
        end,
        equipped_title = case when coalesce(equipped_title, '') = '' then 'ai_plus' else equipped_title end,
        updated_at = now()
    where id = p_uid
    returning ai_expires_at into until;
  if until is null then raise exception '找不到账号资料'; end if;
  insert into campus_growth.ai_grants(uid, source, ref, kind, days, activated_at, expires_at)
    values (p_uid, p_source, p_ref, 'days', p_days, start_at, until)
    returning * into g;
  return g.id;
end;
$$;

create or replace function campus_growth.redeem_code_new()
returns text language plpgsql volatile set search_path = '' as $$
declare
  bytes bytea;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
begin
  if to_regprocedure('extensions.gen_random_bytes(integer)') is not null then
    bytes := extensions.gen_random_bytes(12);
  else
    bytes := public.gen_random_bytes(12);
  end if;
  -- 256 是 32 的整数倍，取模不偏向任何字符
  for i in 0..11 loop
    result := result || substr(alphabet, 1 + get_byte(bytes, i) % 32, 1);
  end loop;
  return result;
end;
$$;

-- 同学兑换。返回 state：ok / invalid（不存在）/ disabled（已停用）/ exhausted（已领完）/ used（已用过）/ throttled（试错太多次）。
-- 只有「不存在」计入试错：1 小时内 10 次就暂停，和邀请码绑定共用一份计数。
create or replace function public.campus_redeem_code(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  clean text := upper(regexp_replace(left(coalesce(p_code, ''), 64), '[\s\-]', '', 'g'));
  instant timestamptz;
  item campus_growth.redeem_codes;
  grant_key uuid;
  until timestamptz;
begin
  if me is null then raise exception '请先登录' using errcode = '42501'; end if;
  if not exists (select 1 from public.campus_profiles where id = me) then
    return jsonb_build_object('ok', false, 'state', 'invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('campus-bind:' || me, 0));
  instant := clock_timestamp();
  if (select count(*) from campus_growth.failed_codes where uid = me
      and attempted_at > instant - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'state', 'throttled');
  end if;
  select * into item from campus_growth.redeem_codes where code = clean for update;
  if not found then
    insert into campus_growth.failed_codes(uid) values (me);
    return jsonb_build_object('ok', false, 'state', 'invalid');
  end if;
  if exists (select 1 from campus_growth.redeem_claims where code = clean and uid = me) then
    return jsonb_build_object('ok', false, 'state', 'used');
  end if;
  if not item.active then return jsonb_build_object('ok', false, 'state', 'disabled'); end if;
  if item.used_count >= item.max_uses then return jsonb_build_object('ok', false, 'state', 'exhausted'); end if;
  grant_key := campus_growth.campus_grant_ai_days(me, item.days, 'cdk', clean || ':' || me::text);
  insert into campus_growth.redeem_claims(code, uid, grant_id) values (clean, me, grant_key);
  update campus_growth.redeem_codes set used_count = used_count + 1 where code = clean;
  select expires_at into until from campus_growth.ai_grants where id = grant_key;
  return jsonb_build_object('ok', true, 'state', 'ok', 'days', item.days, 'expires_at', until);
end;
$$;

-- 管理员批量生成：数量 1–50，天数 1 / 3 / 7，每码可用 1–500 次，备注最多 60 字。
create or replace function public.campus_admin_redeem_create(
  p_count integer, p_days integer, p_max_uses integer, p_note text default ''
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  admin_id uuid := auth.uid();
  made text[] := '{}';
  fresh text;
begin
  if admin_id is null or public.is_campus_admin() is not true then
    raise exception '无管理员权限' using errcode = '42501';
  end if;
  if p_count is null or p_count not between 1 and 50 then raise exception '一次生成 1 到 50 个'; end if;
  if p_days is null or p_days not in (1, 3, 7) then raise exception '天数只能是 1、3 或 7 天'; end if;
  if p_max_uses is null or p_max_uses not between 1 and 500 then raise exception '每个码可用 1 到 500 次'; end if;
  for i in 1..p_count loop
    loop
      fresh := campus_growth.redeem_code_new();
      insert into campus_growth.redeem_codes(code, days, max_uses, note, created_by)
        values (fresh, p_days, p_max_uses, left(btrim(coalesce(p_note, '')), 60), admin_id)
        on conflict (code) do nothing;
      exit when found;
    end loop;
    made := array_append(made, fresh);
  end loop;
  return jsonb_build_object('ok', true, 'codes', to_jsonb(made), 'days', p_days, 'max_uses', p_max_uses);
end;
$$;

-- 按生成时间倒序翻页；只给管理员看用量和状态，不列出是谁兑换的。
create or replace function public.campus_admin_redeem_list(
  p_before timestamptz default null, p_before_code text default null, p_limit integer default 30
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  lim integer := greatest(1, least(100, coalesce(p_limit, 30)));
  result jsonb;
begin
  if auth.uid() is null or public.is_campus_admin() is not true then
    raise exception '无管理员权限' using errcode = '42501';
  end if;
  with page as (
    select code, days, max_uses, used_count, note, active, created_at from campus_growth.redeem_codes
    where p_before is null or (created_at, code) < (p_before, coalesce(p_before_code, ''))
    order by created_at desc, code desc limit lim + 1
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc, x.code desc)
      from (select * from page order by created_at desc, code desc limit lim) x), '[]'::jsonb),
    'has_more', (select count(*) > lim from page)) into result;
  return result;
end;
$$;

create or replace function public.campus_admin_redeem_set_active(p_code text, p_active boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_campus_admin() is not true then
    raise exception '无管理员权限' using errcode = '42501';
  end if;
  update campus_growth.redeem_codes set active = coalesce(p_active, false)
    where code = upper(regexp_replace(coalesce(p_code, ''), '[\s\-]', '', 'g'));
  if not found then return jsonb_build_object('ok', false, 'state', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'active', coalesce(p_active, false));
end;
$$;

revoke execute on all functions in schema campus_growth from public, anon, authenticated;
revoke execute on function public.campus_redeem_code(text),
  public.campus_admin_redeem_create(integer, integer, integer, text),
  public.campus_admin_redeem_list(timestamptz, text, integer),
  public.campus_admin_redeem_set_active(text, boolean) from public, anon, authenticated;
grant execute on function public.campus_redeem_code(text),
  public.campus_admin_redeem_create(integer, integer, integer, text),
  public.campus_admin_redeem_list(timestamptz, text, integer),
  public.campus_admin_redeem_set_active(text, boolean) to authenticated;
commit;

-- 只读验证：
-- select has_table_privilege('authenticated','campus_growth.redeem_codes','SELECT'); -- false
-- 普通账号执行 select public.campus_admin_redeem_create(1,3,1,''); 应报 42501「无管理员权限」。
-- select count(*) from campus_growth.redeem_codes where code !~ '^[A-HJ-NP-Z2-9]{12}$'; -- 0
