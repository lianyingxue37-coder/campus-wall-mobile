-- v2.15.0 · 蓝色大肥鱼四档订阅体系（Plus / Pro / Max / Ultra）+ 全订阅解锁角色扮演
-- 仅用于 campus-wall-tokyo (aqwzuowsamushbyqclnx)，幂等可重复执行
-- 套餐：
--   Plus  (7天)  1000万 tok  ¥1.9   · 3 会话
--   Pro   (30天) 5000万 tok  ¥6.9   · 5 会话
--   Max   (30天) 1亿 tok     ¥11.9  · 8 会话
--   Ultra (90天) 5亿 tok     ¥49.9  · 12 会话
-- 保持免费每周 10 万 tok、邀请体验卡 3 天 50 万 tok、签到与 CDK 兑换完全兼容。
-- 回滚脚本：supabase/rollback/v2_15_tiers_roleplay_rollback.sql

begin;

-- 1. 扩展套餐表字段并上线四档新套餐（旧套餐设为 active=false，保留历史订单引用）
alter table public.campus_pay_plans
  add column if not exists tier text not null default 'plus',
  add column if not exists total_tokens bigint not null default 10000000,
  add column if not exists max_sessions integer not null default 3;

update public.campus_pay_plans
set active = false, updated_at = now()
where id in ('ai_7d', 'ai_15d', 'ai_30d');

insert into public.campus_pay_plans (id, name, days, price_cny, badge, description, sort_order, active, tier, total_tokens, max_sessions, updated_at) values
  ('ai_plus',  'Plus · 7天',   7,  1.90,  '尝鲜入门', '7天享 1000万 tok 总额度 · 3个独立会话 · 解锁深度思考（中/高档）+ 角色扮演 + 专属蓝标', 1, true, 'plus',  10000000,  3,  now()),
  ('ai_pro',   'Pro · 30天',   30, 6.90,  '人气之选', '30天享 5000万 tok 总额度 · 5个独立会话 · 解锁深度思考（中/高档）+ 角色扮演 + 专属蓝标', 2, true, 'pro',   50000000,  5,  now()),
  ('ai_max',   'Max · 30天',   30, 11.90, '重度畅聊', '30天享 1亿 tok 总额度 · 8个独立会话 · 解锁深度思考（中/高档）+ 角色扮演 + 专属蓝标',   3, true, 'max',   100000000, 8,  now()),
  ('ai_ultra', 'Ultra · 90天', 90, 49.90, '季卡旗舰', '90天享 5亿 tok 总额度 · 12个独立会话 · 解锁深度思考（中/高档）+ 角色扮演 + 专属蓝标',  4, true, 'ultra', 500000000, 12, now())
on conflict (id) do update set
  name = excluded.name,
  days = excluded.days,
  price_cny = excluded.price_cny,
  badge = excluded.badge,
  description = excluded.description,
  sort_order = excluded.sort_order,
  active = excluded.active,
  tier = excluded.tier,
  total_tokens = excluded.total_tokens,
  max_sessions = excluded.max_sessions,
  updated_at = now();

-- 2. 扩展用户资料表：记录档位、总周期额度池、周期编号与并发会话上限
alter table public.campus_profiles
  add column if not exists ai_tier text not null default '',
  add column if not exists ai_pool_limit bigint not null default 0,
  add column if not exists ai_pool_cycle integer not null default 0,
  add column if not exists ai_pool_expires_at timestamptz,
  add column if not exists ai_max_sessions integer not null default 1;

-- 独立防篡改触发器：普通用户无法自行修改档位、额度池或会话上限
create or replace function public.campus_guard_ai_tier_cols()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_priv boolean := false;
begin
  if pg_trigger_depth() > 1
     or current_user in ('postgres', 'supabase_admin', 'service_role')
     or coalesce(current_setting('role', true), '') not in ('authenticated', 'anon') then
    v_priv := true;
  elsif to_regprocedure('public.is_campus_admin()') is not null then
    v_priv := public.is_campus_admin();
  end if;

  if not v_priv then
    if tg_op = 'INSERT' then
      new.ai_tier := '';
      new.ai_pool_limit := 0;
      new.ai_pool_cycle := 0;
      new.ai_pool_expires_at := null;
      new.ai_max_sessions := 1;
    elsif tg_op = 'UPDATE' then
      new.ai_tier := coalesce(old.ai_tier, '');
      new.ai_pool_limit := coalesce(old.ai_pool_limit, 0);
      new.ai_pool_cycle := coalesce(old.ai_pool_cycle, 0);
      new.ai_pool_expires_at := old.ai_pool_expires_at;
      new.ai_max_sessions := coalesce(old.ai_max_sessions, 1);
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.campus_guard_ai_tier_cols() from public, anon, authenticated;

drop trigger if exists campus_guard_ai_tier_cols on public.campus_profiles;
create trigger campus_guard_ai_tier_cols
  before insert or update on public.campus_profiles
  for each row execute function public.campus_guard_ai_tier_cols();

-- 3. 订单支付到账触发器：自动累计对应档位的 Token 额度池、升级最高档位与会话数
create or replace function public.campus_ai_tier_rank(p_tier text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case lower(coalesce(p_tier, ''))
    when 'plus' then 1
    when 'pro' then 2
    when 'max' then 3
    when 'ultra' then 4
    when 'official' then 9
    else 0
  end;
$$;
revoke execute on function public.campus_ai_tier_rank(text) from public, anon, authenticated;

create or replace function public.campus_ai_tier_on_paid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.campus_pay_plans;
  v_tier text;
  v_tokens bigint;
  v_sessions integer;
  v_prof public.campus_profiles;
  v_now timestamptz := now();
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    select * into v_plan from public.campus_pay_plans where id = new.plan_id;
    if found and coalesce(v_plan.total_tokens, 0) > 0 then
      v_tier := coalesce(nullif(btrim(v_plan.tier), ''), 'plus');
      v_tokens := v_plan.total_tokens;
      v_sessions := greatest(3, coalesce(v_plan.max_sessions, 3));
    else
      -- 兜底兼容历史旧套餐订单
      v_tier := case when coalesce(new.days, 0) >= 90 then 'ultra'
                     when coalesce(new.days, 0) >= 30 then 'pro'
                     else 'plus' end;
      v_tokens := greatest(1, coalesce(new.days, 7))::bigint * 1000000;
      v_sessions := case v_tier when 'ultra' then 12 when 'pro' then 5 else 3 end;
    end if;

    select * into v_prof from public.campus_profiles where id = new.uid for update;
    if found then
      if v_prof.ai_pool_expires_at is null or v_prof.ai_pool_expires_at <= v_now or coalesce(v_prof.ai_pool_cycle, 0) <= 0 then
        -- 新周期：开启全新周期号，独立起算本周期额度池
        update public.campus_profiles
        set ai_tier = v_tier,
            ai_pool_cycle = coalesce(v_prof.ai_pool_cycle, 0) + 1,
            ai_pool_limit = v_tokens,
            ai_pool_expires_at = v_now + make_interval(days => greatest(1, coalesce(new.days, 7))),
            ai_max_sessions = v_sessions,
            updated_at = v_now
        where id = new.uid;
      else
        -- 续费或升级：叠加上限，档位和会话数取更高者，避免未用完的 Token 丢失
        update public.campus_profiles
        set ai_tier = case when public.campus_ai_tier_rank(v_tier) >= public.campus_ai_tier_rank(v_prof.ai_tier)
                           then v_tier else v_prof.ai_tier end,
            ai_pool_limit = coalesce(v_prof.ai_pool_limit, 0) + v_tokens,
            ai_pool_expires_at = v_prof.ai_pool_expires_at + make_interval(days => greatest(1, coalesce(new.days, 7))),
            ai_max_sessions = greatest(coalesce(v_prof.ai_max_sessions, 3), v_sessions),
            updated_at = v_now
        where id = new.uid;
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.campus_ai_tier_on_paid() from public, anon, authenticated;

drop trigger if exists campus_ai_tier_on_paid on public.campus_pay_orders;
create trigger campus_ai_tier_on_paid
  after update of status on public.campus_pay_orders
  for each row execute function public.campus_ai_tier_on_paid();

-- 4. 升级底层额度状态函数（同时兼容有/无 campus_growth 架构，完整保留邀请体验卡叠加）
do $$
declare
  v_target_schema text := case when to_regprocedure('campus_growth.campus_ai_status()') is not null
                               then 'campus_growth' else 'public' end;
begin
  execute format($fn$
    create or replace function %I.campus_ai_status()
    returns jsonb
    language plpgsql
    security definer
    set search_path = ''
    as $body$
    declare
      v_uid uuid := auth.uid();
      v_today date := (now() at time zone 'Asia/Shanghai')::date;
      v_week_start date := date_trunc('week', (now() at time zone 'Asia/Shanghai'))::date;
      v_cfg jsonb;
      v_enabled boolean := true;
      v_exp timestamptz;
      v_is_off boolean := false;
      v_is_sub boolean := false;
      v_tier text := 'free';
      v_tier_name text := '免费版';
      v_max_sessions integer := 1;
      v_pool_limit bigint := 0;
      v_pool_cycle integer := 0;
      v_pool_exp timestamptz;
      v_period text := 'week';
      v_period_key text;
      v_used bigint := 0;
      v_limit bigint := 100000;
    begin
      select value into v_cfg from public.campus_settings where key = 'ai_chat';
      if v_cfg is not null then
        v_enabled := coalesce((v_cfg->>'enabled')::boolean, true);
        v_limit := coalesce((v_cfg->>'freeWeeklyTokens')::bigint, 100000);
      end if;

      if v_uid is null then
        return jsonb_build_object(
          'enabled', v_enabled,
          'logged_in', false,
          'is_sub', false,
          'is_official', false,
          'tier', 'free',
          'tier_name', '免费版',
          'max_sessions', 1,
          'roleplay_allowed', false,
          'period', 'week',
          'used_tokens', 0,
          'limit_tokens', v_limit,
          'remaining_tokens', v_limit
        );
      end if;

      select ai_expires_at,
             ('official' = any(coalesce(entitlements, '{}'::text[]))),
             coalesce(ai_tier, ''),
             coalesce(ai_pool_limit, 0),
             coalesce(ai_pool_cycle, 0),
             ai_pool_expires_at,
             coalesce(ai_max_sessions, 1)
      into v_exp, v_is_off, v_tier, v_pool_limit, v_pool_cycle, v_pool_exp, v_max_sessions
      from public.campus_profiles where id = v_uid;

      v_is_sub := coalesce(v_is_off, false) or (v_exp is not null and v_exp > now());

      if coalesce(v_is_off, false) then
        v_tier := 'official';
        v_tier_name := '官方特权';
        v_max_sessions := 12;
        v_period := 'day';
        v_period_key := 'D:' || to_char(v_today, 'YYYY-MM-DD');
        v_limit := 500000000;
      elsif v_is_sub and v_pool_limit > 0 and v_pool_cycle > 0 and (v_pool_exp is null or v_pool_exp > now()) then
        v_tier := coalesce(nullif(v_tier, ''), 'plus');
        v_tier_name := case lower(v_tier)
          when 'ultra' then 'Ultra'
          when 'max' then 'Max'
          when 'pro' then 'Pro'
          else 'Plus'
        end;
        v_max_sessions := greatest(3, coalesce(v_max_sessions, 3));
        v_period := 'plan';
        v_period_key := 'P:' || v_pool_cycle::text;
        v_limit := v_pool_limit;
      elsif v_is_sub then
        -- 兼容 CDK 兑换码、80 积分换 1 天及历史未迁移订阅
        v_tier := 'plus';
        v_tier_name := '体验订阅';
        v_max_sessions := greatest(3, coalesce(v_max_sessions, 3));
        v_period := 'day';
        v_period_key := 'D:' || to_char(v_today, 'YYYY-MM-DD');
        v_limit := coalesce((v_cfg->>'subDailyTokens')::bigint, 1000000);
      else
        v_tier := 'free';
        v_tier_name := '免费版';
        v_max_sessions := 1;
        v_period := 'week';
        v_period_key := 'W:' || to_char(v_week_start, 'YYYY-MM-DD');
        v_limit := coalesce((v_cfg->>'freeWeeklyTokens')::bigint, 100000);
      end if;

      select coalesce(used_tokens, 0) into v_used
      from public.campus_ai_token_usage
      where uid = v_uid and period_key = v_period_key;

      return jsonb_build_object(
        'enabled', v_enabled,
        'logged_in', true,
        'is_sub', v_is_sub,
        'is_official', coalesce(v_is_off, false),
        'expires_at', v_exp,
        'tier', v_tier,
        'tier_name', v_tier_name,
        'max_sessions', v_max_sessions,
        'roleplay_allowed', v_is_sub,
        'period', v_period,
        'period_key', v_period_key,
        'used_tokens', v_used,
        'limit_tokens', v_limit,
        'remaining_tokens', greatest(0, v_limit - v_used)
      );
    end;
    $body$;
  $fn$, v_target_schema);
end;
$$;

-- 5. 角色扮演权限：所有在有效订阅期内的档位（Plus / Pro / Max / Ultra / CDK / 积分体验 / 官方）全部解锁
create or replace function public.campus_ai_roleplay_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sub_until timestamptz;
  v_official boolean := false;
  v_tier text := '';
begin
  if v_uid is null then
    return jsonb_build_object('allowed', false, 'until', null, 'reason', 'auth_required');
  end if;
  select ai_expires_at, ('official' = any(coalesce(entitlements, '{}'::text[]))), coalesce(ai_tier, '')
    into v_sub_until, v_official, v_tier
    from public.campus_profiles where id = v_uid;
  if coalesce(v_official, false) then
    return jsonb_build_object('allowed', true, 'until', null, 'reason', 'official');
  end if;
  if v_sub_until is not null and v_sub_until > now() then
    return jsonb_build_object('allowed', true, 'until', v_sub_until, 'reason', coalesce(nullif(v_tier, ''), 'subscribed'));
  end if;
  return jsonb_build_object(
    'allowed', false,
    'until', null,
    'reason', case when v_sub_until is not null and v_sub_until <= now() then 'expired' else 'need_subscription' end
  );
end;
$$;
revoke execute on function public.campus_ai_roleplay_status() from public, anon;
grant execute on function public.campus_ai_roleplay_status() to authenticated;

commit;
