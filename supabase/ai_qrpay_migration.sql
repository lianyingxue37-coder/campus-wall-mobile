-- 纸飞机校园墙（子华 × 三彩）v2.7 「蓝色大肥鱼」DeepSeek 大模型订阅与个人扫码支付系统迁移脚本
-- 仅用于 campus-wall-tokyo (aqwzuowsamushbyqclnx)

-- 1. 扩展用户资料：蓝色大肥鱼大模型订阅到期时间
alter table public.campus_profiles
  add column if not exists ai_expires_at timestamptz;

-- 2. AI 每日调用额度计数表（按北京时间自然日重置，服务端防刷）
create table if not exists public.campus_ai_usage (
  uid uuid not null,
  day date not null,
  used_count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (uid, day)
);
alter table public.campus_ai_usage enable row level security;
drop policy if exists "ai_usage_read_own" on public.campus_ai_usage;
create policy "ai_usage_read_own" on public.campus_ai_usage
  for select to authenticated using (uid = auth.uid());
grant select on public.campus_ai_usage to authenticated;

-- 3. 大模型订阅套餐表（周卡 2 元 / 15 天卡 5 元 / 月卡 9 元，后台可随时调价）
create table if not exists public.campus_pay_plans (
  id text primary key,
  name text not null,
  days integer not null check (days between 1 and 365),
  price_cny numeric(8, 2) not null check (price_cny > 0 and price_cny <= 9999),
  badge text not null default '',
  description text not null default '',
  sort_order integer not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.campus_pay_plans (id, name, days, price_cny, badge, description, sort_order, active) values
  ('ai_7d',  '周卡 · 7天',   7,  2.00, '尝鲜推荐', 'DeepSeek 大模型驱动（非普通聊天机器人）· 7天高频纯文字畅聊', 1, true),
  ('ai_15d', '半月卡 · 15天', 15, 5.00, '人气之选', 'DeepSeek 大模型驱动（非普通聊天机器人）· 15天高频纯文字畅聊', 2, true),
  ('ai_30d', '月卡 · 30天',  30, 9.00, '超值划算', 'DeepSeek 大模型驱动（非普通聊天机器人）· 30天高频纯文字畅聊', 3, true)
on conflict (id) do update set
  name = excluded.name,
  days = excluded.days,
  price_cny = excluded.price_cny,
  badge = excluded.badge,
  description = excluded.description,
  sort_order = excluded.sort_order;

alter table public.campus_pay_plans enable row level security;
drop policy if exists "pay_plans_read_all" on public.campus_pay_plans;
create policy "pay_plans_read_all" on public.campus_pay_plans for select using (true);
drop policy if exists "pay_plans_admin_all" on public.campus_pay_plans;
create policy "pay_plans_admin_all" on public.campus_pay_plans
  for all using (public.is_campus_admin()) with check (public.is_campus_admin());
grant select, insert, update, delete on public.campus_pay_plans to anon, authenticated;

-- 4. 微信 / 支付宝固定金额个人收款码表（管理员后台上传）
create table if not exists public.campus_pay_codes (
  id bigint generated always as identity primary key,
  channel text not null check (channel in ('wechat', 'alipay')),
  amount numeric(8, 2) not null check (amount > 0 and amount <= 9999),
  image text not null check (char_length(image) between 20 and 500000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (channel, amount)
);
alter table public.campus_pay_codes enable row level security;
drop policy if exists "pay_codes_read_active" on public.campus_pay_codes;
create policy "pay_codes_read_active" on public.campus_pay_codes
  for select using (active or public.is_campus_admin());
drop policy if exists "pay_codes_admin_all" on public.campus_pay_codes;
create policy "pay_codes_admin_all" on public.campus_pay_codes
  for all using (public.is_campus_admin()) with check (public.is_campus_admin());
grant select, insert, update, delete on public.campus_pay_codes to anon, authenticated;

-- 5. 扫码订阅订单表（沿用《断链》成熟逻辑：6 位随机订单号 + 限时倒计时 + 核单发货）
create table if not exists public.campus_pay_orders (
  id bigint generated always as identity primary key,
  code text not null unique check (code ~ '^[0-9]{6}$'),
  uid uuid not null,
  plan_id text not null references public.campus_pay_plans(id),
  plan_name text not null default '',
  days integer not null default 7,
  amount numeric(8, 2) not null check (amount > 0),
  channel text not null check (channel in ('wechat', 'alipay')),
  status text not null default 'open' check (status in ('open', 'paid', 'rejected', 'cancelled')),
  payer_note text not null default '',
  claimed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  decided_at timestamptz,
  decided_by uuid,
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_campus_pay_orders_uid on public.campus_pay_orders (uid, created_at desc);
create index if not exists idx_campus_pay_orders_status on public.campus_pay_orders (status, claimed_at desc nulls last, created_at desc);
create unique index if not exists uq_campus_pay_orders_open on public.campus_pay_orders (uid, plan_id) where status = 'open';

alter table public.campus_pay_orders enable row level security;
drop policy if exists "pay_orders_read_own_or_admin" on public.campus_pay_orders;
create policy "pay_orders_read_own_or_admin" on public.campus_pay_orders
  for select to authenticated using (uid = auth.uid() or public.is_campus_admin());
grant select on public.campus_pay_orders to authenticated;

-- 6. 私有订单推送配置表（保存企业微信/钉钉/飞书/Server酱/PushPlus/Bark Webhook，前端绝不可直读）
create table if not exists public.campus_private_notify (
  id smallint primary key default 1 check (id = 1),
  url text not null default '',
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.campus_private_notify (id, url, enabled) values (1, '', false) on conflict (id) do nothing;
alter table public.campus_private_notify enable row level security;
revoke all on public.campus_private_notify from public, anon, authenticated;

-- 7. 默认 AI 系统配置写入 campus_settings
insert into public.campus_settings (key, value)
values (
  'ai_config',
  '{"enabled": true, "freeDailyLimit": 3, "subDailyLimit": 60, "orderLimitSeconds": 600, "model": "deepseek-chat"}'::jsonb
)
on conflict (key) do nothing;

-- 8. 辅助函数：查询 AI 状态与原子扣减额度
create or replace function public.campus_ai_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Shanghai')::date;
  v_cfg jsonb;
  v_exp timestamptz;
  v_is_sub boolean := false;
  v_is_off boolean := false;
  v_used integer := 0;
  v_limit integer := 3;
begin
  select value into v_cfg from public.campus_settings where key = 'ai_config';
  if v_uid is null then
    return jsonb_build_object(
      'enabled', coalesce((v_cfg->>'enabled')::boolean, true),
      'logged_in', false,
      'is_sub', false,
      'used', 0,
      'limit', coalesce((v_cfg->>'freeDailyLimit')::integer, 3),
      'remaining', coalesce((v_cfg->>'freeDailyLimit')::integer, 3),
      'expires_at', null
    );
  end if;

  select ai_expires_at, ('official' = any(coalesce(entitlements, '{}'::text[])))
  into v_exp, v_is_off
  from public.campus_profiles where id = v_uid;

  v_is_sub := v_is_off or (v_exp is not null and v_exp > now());
  v_limit := case
    when v_is_off then 200
    when v_is_sub then coalesce((v_cfg->>'subDailyLimit')::integer, 60)
    else coalesce((v_cfg->>'freeDailyLimit')::integer, 3)
  end;

  select coalesce(used_count, 0) into v_used from public.campus_ai_usage where uid = v_uid and day = v_today;
  v_used := coalesce(v_used, 0);

  return jsonb_build_object(
    'enabled', coalesce((v_cfg->>'enabled')::boolean, true),
    'logged_in', true,
    'is_sub', v_is_sub,
    'is_official', v_is_off,
    'used', v_used,
    'limit', v_limit,
    'remaining', greatest(0, v_limit - v_used),
    'expires_at', v_exp
  );
end;
$$;

create or replace function public.campus_ai_consume()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Shanghai')::date;
  v_st jsonb;
  v_used integer;
  v_limit integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'auth_required');
  end if;
  v_st := public.campus_ai_status();
  if not coalesce((v_st->>'enabled')::boolean, true) then
    return jsonb_build_object('ok', false, 'reason', 'ai_disabled');
  end if;
  v_used := coalesce((v_st->>'used')::integer, 0);
  v_limit := coalesce((v_st->>'limit')::integer, 3);
  if v_used >= v_limit then
    return jsonb_build_object(
      'ok', false,
      'reason', 'quota_exceeded',
      'used', v_used,
      'limit', v_limit,
      'is_sub', coalesce((v_st->>'is_sub')::boolean, false)
    );
  end if;

  insert into public.campus_ai_usage (uid, day, used_count, updated_at)
  values (v_uid, v_today, 1, now())
  on conflict (uid, day) do update
    set used_count = public.campus_ai_usage.used_count + 1,
        updated_at = now()
  returning used_count into v_used;

  return jsonb_build_object(
    'ok', true,
    'used', v_used,
    'limit', v_limit,
    'remaining', greatest(0, v_limit - v_used),
    'is_sub', coalesce((v_st->>'is_sub')::boolean, false),
    'expires_at', v_st->'expires_at'
  );
end;
$$;

-- 9. 扫码下单 / 我已付款 / 取消 / 管理员确认到账 RPC
create or replace function public.campus_pay_order_create(p_plan_id text, p_channel text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_plan public.campus_pay_plans;
  v_code_img text;
  v_cfg jsonb;
  v_limit_s integer := 600;
  v_ord public.campus_pay_orders;
  v_code text;
  i integer;
begin
  if v_uid is null then raise exception '请先登录校园账号'; end if;
  if p_channel not in ('wechat', 'alipay') then raise exception '不支持的支付方式'; end if;

  select * into v_plan from public.campus_pay_plans where id = p_plan_id and active;
  if v_plan.id is null then raise exception '该套餐暂未上架'; end if;

  select image into v_code_img from public.campus_pay_codes
  where channel = p_channel and amount = v_plan.price_cny and active
  limit 1;
  if v_code_img is null then raise exception '该金额暂未配置收款码，请联系开发者或在后台上传'; end if;

  select value into v_cfg from public.campus_settings where key = 'ai_config';
  v_limit_s := greatest(120, least(1800, coalesce((v_cfg->>'orderLimitSeconds')::integer, 600)));

  select * into v_ord from public.campus_pay_orders where uid = v_uid and plan_id = p_plan_id and status = 'open';
  if v_ord.id is not null then
    update public.campus_pay_orders
    set channel = p_channel,
        amount = v_plan.price_cny,
        plan_name = v_plan.name,
        days = v_plan.days,
        expires_at = now() + make_interval(secs => v_limit_s)
    where id = v_ord.id
    returning * into v_ord;
  else
    if (select count(*) from public.campus_pay_orders where uid = v_uid and status = 'open') >= 5 then
      raise exception '未完成订单过多，请先取消旧订单再下单';
    end if;
    for i in 1..24 loop
      v_code := lpad((floor(random() * 1000000))::integer::text, 6, '0');
      exit when not exists (select 1 from public.campus_pay_orders where code = v_code);
    end loop;
    insert into public.campus_pay_orders (code, uid, plan_id, plan_name, days, amount, channel, expires_at)
    values (v_code, v_uid, v_plan.id, v_plan.name, v_plan.days, v_plan.price_cny, p_channel, now() + make_interval(secs => v_limit_s))
    returning * into v_ord;
  end if;

  return jsonb_build_object(
    'id', v_ord.id,
    'code', v_ord.code,
    'plan_id', v_ord.plan_id,
    'plan_name', v_ord.plan_name,
    'days', v_ord.days,
    'amount', v_ord.amount,
    'channel', v_ord.channel,
    'status', v_ord.status,
    'claimed_at', v_ord.claimed_at,
    'expires_at', v_ord.expires_at,
    'limit_s', v_limit_s,
    'qr_image', v_code_img
  );
end;
$$;

create or replace function public.campus_pay_order_claim(p_order_id bigint, p_note text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ord public.campus_pay_orders;
  v_notify public.campus_private_notify;
  v_nick text;
  v_msg text;
  v_body jsonb;
  v_url text;
begin
  if v_uid is null then raise exception '请先登录校园账号'; end if;
  update public.campus_pay_orders
  set claimed_at = now(),
      payer_note = left(btrim(coalesce(p_note, '')), 40)
  where id = p_order_id and uid = v_uid and status = 'open'
  returning * into v_ord;
  if v_ord.id is null then raise exception '订单不存在或已处理'; end if;

  -- 若管理员配置了手机推送 Webhook（且库启用了 pg_net），异步推送新订单提醒，出错不影响下单
  begin
    select * into v_notify from public.campus_private_notify where id = 1;
    if v_notify.enabled and v_notify.url ~ '^https://' then
      select nickname into v_nick from public.campus_profiles where id = v_uid;
      v_msg := format(E'纸飞机 · 蓝色大肥鱼新订单 ¥%s\n订单号：%s\n套餐：%s（%s天）\n渠道：%s\n用户：%s\n付款备注：%s',
        v_ord.amount, v_ord.code, v_ord.plan_name, v_ord.days,
        case v_ord.channel when 'wechat' then '微信' else '支付宝' end,
        coalesce(v_nick, '同学'), coalesce(nullif(v_ord.payer_note, ''), '未填'));
      v_url := v_notify.url;
      if v_url ~* 'qyapi\.weixin\.qq\.com|oapi\.dingtalk\.com' then
        v_body := jsonb_build_object('msgtype', 'text', 'text', jsonb_build_object('content', v_msg));
      elsif v_url ~* 'open\.(feishu\.cn|larksuite\.com)' then
        v_body := jsonb_build_object('msg_type', 'text', 'content', jsonb_build_object('text', v_msg));
      elsif v_url ~* 'sctapi\.ftqq\.com|push\.ft07\.com' then
        v_body := jsonb_build_object('title', format('纸飞机新订单 ¥%s', v_ord.amount), 'desp', v_msg);
      elsif v_url ~* 'api\.day\.app' then
        v_body := jsonb_build_object('title', format('纸飞机新订单 ¥%s', v_ord.amount), 'body', v_msg, 'group', '纸飞机');
      else
        v_body := jsonb_build_object('title', format('纸飞机新订单 ¥%s', v_ord.amount), 'text', v_msg, 'order_code', v_ord.code);
      end if;
      perform net.http_post(url := v_url, body := v_body, headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 6000);
    end if;
  exception when others then
    null;
  end;

  return jsonb_build_object('ok', true, 'id', v_ord.id, 'code', v_ord.code, 'claimed_at', v_ord.claimed_at);
end;
$$;

create or replace function public.campus_pay_order_cancel(p_order_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception '请先登录校园账号'; end if;
  update public.campus_pay_orders
  set status = 'cancelled', decided_at = now()
  where id = p_order_id and uid = auth.uid() and status = 'open' and claimed_at is null;
  if not found then raise exception '该订单不可取消（已提交核单或已结束）'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.campus_admin_pay_decide(p_order_id bigint, p_ok boolean, p_reason text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ord public.campus_pay_orders;
  v_next_exp timestamptz;
begin
  if not public.is_campus_admin() then raise exception '无管理员权限'; end if;
  select * into v_ord from public.campus_pay_orders where id = p_order_id for update;
  if v_ord.id is null then raise exception '订单不存在'; end if;
  if v_ord.status <> 'open' then raise exception '订单已处理'; end if;

  if p_ok then
    update public.campus_pay_orders
    set status = 'paid', decided_at = now(), decided_by = auth.uid(),
        reason = coalesce(nullif(btrim(p_reason), ''), '核对到账，已自动发货')
    where id = p_order_id;

    -- 顺延用户大模型订阅到期时间 + 解锁 ai_plus 权益
    update public.campus_profiles
    set ai_expires_at = greatest(coalesce(ai_expires_at, now()), now()) + make_interval(days => v_ord.days),
        entitlements = case
          when 'ai_plus' = any(coalesce(entitlements, '{}'::text[])) then entitlements
          else array_append(coalesce(entitlements, '{}'::text[]), 'ai_plus')
        end,
        updated_at = now()
    where id = v_ord.uid
    returning ai_expires_at into v_next_exp;

    return jsonb_build_object('ok', true, 'status', 'paid', 'ai_expires_at', v_next_exp);
  else
    update public.campus_pay_orders
    set status = 'rejected', decided_at = now(), decided_by = auth.uid(),
        reason = coalesce(nullif(btrim(p_reason), ''), '未查到对应收款，请核对后重新提交')
    where id = p_order_id;
    return jsonb_build_object('ok', true, 'status', 'rejected');
  end if;
end;
$$;

create or replace function public.campus_admin_grant_ai(p_uid uuid, p_days integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exp timestamptz;
begin
  if not public.is_campus_admin() then raise exception '无管理员权限'; end if;
  if p_days is null or p_days < 0 or p_days > 3650 then raise exception '天数不合法'; end if;
  if p_days = 0 then
    update public.campus_profiles
    set ai_expires_at = null,
        entitlements = array_remove(coalesce(entitlements, '{}'::text[]), 'ai_plus'),
        updated_at = now()
    where id = p_uid;
    return jsonb_build_object('ok', true, 'ai_expires_at', null);
  else
    update public.campus_profiles
    set ai_expires_at = greatest(coalesce(ai_expires_at, now()), now()) + make_interval(days => p_days),
        entitlements = case
          when 'ai_plus' = any(coalesce(entitlements, '{}'::text[])) then entitlements
          else array_append(coalesce(entitlements, '{}'::text[]), 'ai_plus')
        end,
        updated_at = now()
    where id = p_uid
    returning ai_expires_at into v_exp;
    return jsonb_build_object('ok', true, 'ai_expires_at', v_exp);
  end if;
end;
$$;

create or replace function public.campus_admin_get_notify()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.campus_private_notify;
  v_masked text := '';
begin
  if not public.is_campus_admin() then raise exception '无管理员权限'; end if;
  select * into v_row from public.campus_private_notify where id = 1;
  if v_row.url is not null and char_length(v_row.url) > 12 then
    v_masked := substring(v_row.url from '^https://[^/?#]+') || '/…' || right(v_row.url, 4);
  end if;
  return jsonb_build_object('enabled', coalesce(v_row.enabled, false), 'has_url', coalesce(char_length(v_row.url) > 0, false), 'masked', v_masked);
end;
$$;

create or replace function public.campus_admin_save_notify(p_url text, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := btrim(coalesce(p_url, ''));
begin
  if not public.is_campus_admin() then raise exception '无管理员权限'; end if;
  if v_clean <> '' and not (v_clean ~ '^https://') then
    raise exception '推送地址必须以 https:// 开头';
  end if;
  update public.campus_private_notify
  set url = case when v_clean = '' then url else v_clean end,
      enabled = coalesce(p_enabled, false),
      updated_at = now()
  where id = 1;
  return public.campus_admin_get_notify();
end;
$$;

-- 10. 显式函数执行权限
grant execute on function public.campus_ai_status() to anon, authenticated;
grant execute on function public.campus_ai_consume() to authenticated;
grant execute on function public.campus_pay_order_create(text, text) to authenticated;
grant execute on function public.campus_pay_order_claim(bigint, text) to authenticated;
grant execute on function public.campus_pay_order_cancel(bigint) to authenticated;
grant execute on function public.campus_admin_pay_decide(bigint, boolean, text) to authenticated;
grant execute on function public.campus_admin_grant_ai(uuid, integer) to authenticated;
grant execute on function public.campus_admin_get_notify() to authenticated;
grant execute on function public.campus_admin_save_notify(text, boolean) to authenticated;
