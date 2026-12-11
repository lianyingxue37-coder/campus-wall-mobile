-- 纸飞机校园墙（子华 × 三彩）v2.8 「蓝色大肥鱼」Token 额度计费体系迁移脚本
-- 规则：免费用户按自然周刷新 100,000 tok（10万/周）；升级订阅用户按自然日刷新 1,000,000 tok（100万/天）
-- 仅用于 campus-wall-tokyo (aqwzuowsamushbyqclnx)

-- 1. 按周期记录用户已消耗 Token 表（period_key：免费 'W:YYYY-MM-DD' 周一起始；订阅 'D:YYYY-MM-DD' 北京日期）
create table if not exists public.campus_ai_token_usage (
  uid uuid not null,
  period_key text not null,
  used_tokens bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (uid, period_key)
);
alter table public.campus_ai_token_usage enable row level security;
drop policy if exists "ai_token_usage_read_own" on public.campus_ai_token_usage;
create policy "ai_token_usage_read_own" on public.campus_ai_token_usage
  for select to authenticated using (uid = auth.uid());
grant select on public.campus_ai_token_usage to authenticated;

-- 2. 更新 ai_config 默认配置为 Token 额度体系
update public.campus_settings
set value = jsonb_build_object(
      'enabled', coalesce((value->>'enabled')::boolean, true),
      'freeWeeklyTokens', 100000,
      'subDailyTokens', 1000000,
      'orderLimitSeconds', coalesce((value->>'orderLimitSeconds')::integer, 600),
      'model', coalesce(value->>'model', 'deepseek-chat')
    ),
    updated_at = now()
where key = 'ai_config';

insert into public.campus_settings (key, value)
values (
  'ai_config',
  '{"enabled": true, "freeWeeklyTokens": 100000, "subDailyTokens": 1000000, "orderLimitSeconds": 600, "model": "deepseek-chat"}'::jsonb
)
on conflict (key) do nothing;

-- 3. 同步更新三档套餐描述为「每天 100 万 tok 大模型额度」
update public.campus_pay_plans
set description = 'DeepSeek 大模型驱动（非普通聊天机器人）· 7天享每天 100 万 tok 纯文字畅聊',
    updated_at = now()
where id = 'ai_7d';

update public.campus_pay_plans
set description = 'DeepSeek 大模型驱动（非普通聊天机器人）· 15天享每天 100 万 tok 纯文字畅聊',
    updated_at = now()
where id = 'ai_15d';

update public.campus_pay_plans
set description = 'DeepSeek 大模型驱动（非普通聊天机器人）· 30天享每天 100 万 tok 纯文字畅聊',
    updated_at = now()
where id = 'ai_30d';

-- 4. 升级 campus_ai_status()：返回精确 Token 额度与刷新周期（week / day）
create or replace function public.campus_ai_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now_cn timestamp := now() at time zone 'Asia/Shanghai';
  v_today date := v_now_cn::date;
  v_week_start date := date_trunc('week', v_now_cn)::date;
  v_cfg jsonb;
  v_exp timestamptz;
  v_is_sub boolean := false;
  v_is_off boolean := false;
  v_period text := 'week';
  v_period_key text;
  v_used bigint := 0;
  v_limit bigint := 100000;
begin
  select value into v_cfg from public.campus_settings where key = 'ai_config';
  if v_uid is null then
    v_limit := coalesce((v_cfg->>'freeWeeklyTokens')::bigint, 100000);
    return jsonb_build_object(
      'enabled', coalesce((v_cfg->>'enabled')::boolean, true),
      'logged_in', false,
      'is_sub', false,
      'is_official', false,
      'period', 'week',
      'used_tokens', 0,
      'limit_tokens', v_limit,
      'remaining_tokens', v_limit,
      'expires_at', null
    );
  end if;

  select ai_expires_at, ('official' = any(coalesce(entitlements, '{}'::text[])))
  into v_exp, v_is_off
  from public.campus_profiles where id = v_uid;

  v_is_sub := v_is_off or (v_exp is not null and v_exp > now());
  if v_is_sub then
    v_period := 'day';
    v_period_key := 'D:' || to_char(v_today, 'YYYY-MM-DD');
    v_limit := case
      when v_is_off then greatest(5000000, coalesce((v_cfg->>'subDailyTokens')::bigint, 1000000))
      else coalesce((v_cfg->>'subDailyTokens')::bigint, 1000000)
    end;
  else
    v_period := 'week';
    v_period_key := 'W:' || to_char(v_week_start, 'YYYY-MM-DD');
    v_limit := coalesce((v_cfg->>'freeWeeklyTokens')::bigint, 100000);
  end if;

  select coalesce(used_tokens, 0) into v_used
  from public.campus_ai_token_usage
  where uid = v_uid and period_key = v_period_key;
  v_used := coalesce(v_used, 0);

  return jsonb_build_object(
    'enabled', coalesce((v_cfg->>'enabled')::boolean, true),
    'logged_in', true,
    'is_sub', v_is_sub,
    'is_official', v_is_off,
    'period', v_period,
    'period_key', v_period_key,
    'used_tokens', v_used,
    'limit_tokens', v_limit,
    'remaining_tokens', greatest(0, v_limit - v_used),
    'expires_at', v_exp
  );
end;
$$;

-- 5. 对话前校验额度是否充足（不预扣，等流式结束后按 DeepSeek 实际返回 usage.total_tokens 精准记账）
create or replace function public.campus_ai_check()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_st jsonb;
  v_used bigint;
  v_limit bigint;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'auth_required');
  end if;
  v_st := public.campus_ai_status();
  if not coalesce((v_st->>'enabled')::boolean, true) then
    return jsonb_build_object('ok', false, 'reason', 'ai_disabled');
  end if;
  v_used := coalesce((v_st->>'used_tokens')::bigint, 0);
  v_limit := coalesce((v_st->>'limit_tokens')::bigint, 100000);
  if v_used >= v_limit then
    return jsonb_build_object(
      'ok', false,
      'reason', 'quota_exceeded',
      'period', v_st->>'period',
      'used_tokens', v_used,
      'limit_tokens', v_limit,
      'remaining_tokens', 0,
      'is_sub', coalesce((v_st->>'is_sub')::boolean, false)
    );
  end if;
  return jsonb_build_object(
    'ok', true,
    'period', v_st->>'period',
    'period_key', v_st->>'period_key',
    'used_tokens', v_used,
    'limit_tokens', v_limit,
    'remaining_tokens', greatest(0, v_limit - v_used),
    'is_sub', coalesce((v_st->>'is_sub')::boolean, false),
    'expires_at', v_st->'expires_at'
  );
end;
$$;

-- 6. 对话结束后按实际消耗 Token 精准累加扣减额度
create or replace function public.campus_ai_record_tokens(p_tokens integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_st jsonb;
  v_key text;
  v_limit bigint;
  v_add bigint;
  v_used bigint;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'auth_required');
  end if;
  v_st := public.campus_ai_status();
  v_key := v_st->>'period_key';
  v_limit := coalesce((v_st->>'limit_tokens')::bigint, 100000);
  v_add := greatest(1, least(coalesce(p_tokens, 200)::bigint, 200000));

  insert into public.campus_ai_token_usage (uid, period_key, used_tokens, updated_at)
  values (v_uid, v_key, v_add, now())
  on conflict (uid, period_key) do update
    set used_tokens = public.campus_ai_token_usage.used_tokens + v_add,
        updated_at = now()
  returning used_tokens into v_used;

  return jsonb_build_object(
    'ok', true,
    'period', v_st->>'period',
    'used_tokens', v_used,
    'limit_tokens', v_limit,
    'remaining_tokens', greatest(0, v_limit - v_used),
    'spent_tokens', v_add,
    'is_sub', coalesce((v_st->>'is_sub')::boolean, false)
  );
end;
$$;

grant execute on function public.campus_ai_status() to anon, authenticated;
grant execute on function public.campus_ai_check() to authenticated;
grant execute on function public.campus_ai_record_tokens(integer) to authenticated;
