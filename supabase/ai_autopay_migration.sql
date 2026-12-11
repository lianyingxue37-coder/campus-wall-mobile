-- 纸飞机校园墙（子华 × 三彩）v2.10 自动核销升级：无固定金额收款码 + 随机立减 1~15 分精准匹配 + 手机收款通知自动秒核销
-- 仅用于 campus-wall-tokyo (aqwzuowsamushbyqclnx)

-- 1. 允许 campus_pay_codes.amount = 0 表示「无固定金额通用收款码」（微信/支付宝各上传 1 张即自动启用动态立减核销）
alter table public.campus_pay_codes drop constraint if exists campus_pay_codes_amount_check;
alter table public.campus_pay_codes
  add constraint campus_pay_codes_amount_check check (amount >= 0 and amount <= 9999);

-- 2. 扩展订单表：记录原价、是否动态立减金额、是否自动核销
alter table public.campus_pay_orders
  add column if not exists base_amount numeric(8, 2),
  add column if not exists is_dynamic_amount boolean not null default false,
  add column if not exists auto_matched boolean not null default false;

update public.campus_pay_orders
set base_amount = amount
where base_amount is null;

-- 3. 私有自动核销配置表（保存回调签名密钥，前端绝不可直读，仅管理员 RPC 可读写）
create table if not exists public.campus_private_autopay (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  secret text not null,
  updated_at timestamptz not null default now()
);

insert into public.campus_private_autopay (id, enabled, secret)
values (
  1,
  true,
  md5(random()::text || clock_timestamp()::text || 'zhifeiji_autopay_a')
    || substr(md5(random()::text || txid_current()::text || 'zhifeiji_autopay_b'), 1, 16)
)
on conflict (id) do nothing;

alter table public.campus_private_autopay enable row level security;
revoke all on public.campus_private_autopay from public, anon, authenticated;

-- 4. 手机收款自动回调审计日志表（仅管理员可见，便于核查每一笔自动核销或忽略的日常收款）
create table if not exists public.campus_pay_callback_logs (
  id bigint generated always as identity primary key,
  channel text not null default 'auto',
  amount numeric(8, 2),
  raw_text text not null default '',
  outcome text not null default '',
  order_id bigint,
  order_code text,
  created_at timestamptz not null default now()
);
create index if not exists idx_campus_pay_cb_logs_created on public.campus_pay_callback_logs (created_at desc);

alter table public.campus_pay_callback_logs enable row level security;
drop policy if exists "pay_cb_logs_admin_read" on public.campus_pay_callback_logs;
create policy "pay_cb_logs_admin_read" on public.campus_pay_callback_logs
  for select to authenticated using (public.is_campus_admin());
drop policy if exists "pay_cb_logs_admin_del" on public.campus_pay_callback_logs;
create policy "pay_cb_logs_admin_del" on public.campus_pay_callback_logs
  for delete to authenticated using (public.is_campus_admin());
grant select, delete on public.campus_pay_callback_logs to authenticated;

-- 5. 升级扫码下单 RPC：
--    若该渠道已上传 amount = 0 的「无固定金额通用收款码」，自动启用随机立减 0.01~0.15 元并保证同渠道活跃订单金额 100% 唯一；
--    若尚未上传通用码，平滑兜底使用原固定金额收款码，绝不中断现有收款！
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
  v_is_dynamic boolean := false;
  v_cfg jsonb;
  v_limit_s integer := 600;
  v_ord public.campus_pay_orders;
  v_code text;
  v_pay_amount numeric(8, 2);
  v_cand numeric(8, 2);
  v_offset integer;
  v_found_amt boolean := false;
  i integer;
begin
  if v_uid is null then raise exception '请先登录校园账号'; end if;
  if p_channel not in ('wechat', 'alipay') then raise exception '不支持的支付方式'; end if;

  select * into v_plan from public.campus_pay_plans where id = p_plan_id and active;
  if v_plan.id is null then raise exception '该套餐暂未上架'; end if;

  -- 优先读取无固定金额通用码 (amount = 0)
  select image into v_code_img
  from public.campus_pay_codes
  where channel = p_channel and amount = 0 and active
  limit 1;

  if v_code_img is not null then
    v_is_dynamic := true;
  else
    -- 兜底读取对应固定金额码
    select image into v_code_img
    from public.campus_pay_codes
    where channel = p_channel and amount = v_plan.price_cny and active
    limit 1;
    v_is_dynamic := false;
  end if;

  if v_code_img is null then
    raise exception '该渠道暂未配置收款码，请管理员在后台上传无固定金额通用码或对应金额收款码';
  end if;

  select value into v_cfg from public.campus_settings where key = 'ai_config';
  v_limit_s := greatest(120, least(1800, coalesce((v_cfg->>'orderLimitSeconds')::integer, 600)));

  -- 查是否已有同套餐未完成订单
  select * into v_ord from public.campus_pay_orders where uid = v_uid and plan_id = p_plan_id and status = 'open';

  if v_is_dynamic then
    -- 若已有同渠道且未过期的动态尾数订单，且金额仍在合理立减区间且无冲突，则沿用原金额
    if v_ord.id is not null
       and v_ord.channel = p_channel
       and v_ord.is_dynamic_amount
       and v_ord.expires_at > now()
       and v_ord.amount <= v_plan.price_cny
       and v_ord.amount >= greatest(0.01, v_plan.price_cny - 0.15)
       and not exists (
         select 1 from public.campus_pay_orders o2
         where o2.id <> v_ord.id
           and o2.status = 'open'
           and o2.channel = p_channel
           and o2.expires_at > now() - interval '5 minutes'
           and o2.amount = v_ord.amount
       ) then
      v_pay_amount := v_ord.amount;
      v_found_amt := true;
    else
      -- 从随机立减 1~15 分（以及兜底 0 分）中选出同渠道当前未被占用的唯一金额
      for v_offset in
        select offs from (
          select generate_series(1, 15) as offs, random() as r
          union all
          select 0 as offs, 2.0 as r
        ) t
        order by r asc
      loop
        v_cand := round((v_plan.price_cny - (v_offset::numeric / 100.0))::numeric, 2);
        if v_cand < 0.01 then continue; end if;
        if not exists (
          select 1 from public.campus_pay_orders o2
          where (v_ord.id is null or o2.id <> v_ord.id)
            and o2.status = 'open'
            and o2.channel = p_channel
            and o2.expires_at > now() - interval '5 minutes'
            and o2.amount = v_cand
        ) then
          v_pay_amount := v_cand;
          v_found_amt := true;
          exit;
        end if;
      end loop;
    end if;

    if not v_found_amt then
      raise exception '当前同时下单人数较多，请 10 秒后重试';
    end if;
  else
    v_pay_amount := v_plan.price_cny;
  end if;

  if v_ord.id is not null then
    update public.campus_pay_orders
    set channel = p_channel,
        amount = v_pay_amount,
        base_amount = v_plan.price_cny,
        is_dynamic_amount = v_is_dynamic,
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
    insert into public.campus_pay_orders (
      code, uid, plan_id, plan_name, days, amount, base_amount, is_dynamic_amount, channel, expires_at
    )
    values (
      v_code, v_uid, v_plan.id, v_plan.name, v_plan.days, v_pay_amount, v_plan.price_cny, v_is_dynamic, p_channel,
      now() + make_interval(secs => v_limit_s)
    )
    returning * into v_ord;
  end if;

  return jsonb_build_object(
    'id', v_ord.id,
    'code', v_ord.code,
    'plan_id', v_ord.plan_id,
    'plan_name', v_ord.plan_name,
    'days', v_ord.days,
    'amount', v_ord.amount,
    'base_amount', coalesce(v_ord.base_amount, v_plan.price_cny),
    'discount_cents', greatest(0, round((coalesce(v_ord.base_amount, v_plan.price_cny) - v_ord.amount) * 100)::integer),
    'is_dynamic_amount', v_ord.is_dynamic_amount,
    'channel', v_ord.channel,
    'status', v_ord.status,
    'claimed_at', v_ord.claimed_at,
    'expires_at', v_ord.expires_at,
    'limit_s', v_limit_s,
    'qr_image', v_code_img
  );
end;
$$;

-- 6. 手机收款通知自动核销 RPC（由 EdgeOne/CF 边缘接口传入签名密钥与金额调用）
create or replace function public.campus_pay_auto_verify(
  p_secret text,
  p_channel text default 'auto',
  p_amount numeric default null,
  p_raw_text text default '',
  p_code text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cfg public.campus_private_autopay;
  v_ch text := lower(btrim(coalesce(p_channel, 'auto')));
  v_amt numeric(8, 2);
  v_raw text := left(btrim(coalesce(p_raw_text, '')), 180);
  v_code text := btrim(coalesce(p_code, ''));
  v_cnt integer := 0;
  v_ord public.campus_pay_orders;
  v_next_exp timestamptz;
begin
  select * into v_cfg from public.campus_private_autopay where id = 1;
  if v_cfg.id is null or length(coalesce(p_secret, '')) < 16 or p_secret <> v_cfg.secret then
    insert into public.campus_pay_callback_logs (channel, amount, raw_text, outcome)
    values (left(v_ch, 16), p_amount, v_raw, 'invalid_secret');
    return jsonb_build_object('ok', false, 'error', 'invalid_secret');
  end if;

  if not v_cfg.enabled then
    insert into public.campus_pay_callback_logs (channel, amount, raw_text, outcome)
    values (left(v_ch, 16), p_amount, v_raw, 'disabled');
    return jsonb_build_object('ok', false, 'error', 'autopay_disabled');
  end if;

  if v_ch not in ('wechat', 'alipay', 'auto') then
    v_ch := 'auto';
  end if;

  if p_amount is null or p_amount <= 0 or p_amount > 9999 then
    insert into public.campus_pay_callback_logs (channel, amount, raw_text, outcome)
    values (v_ch, p_amount, v_raw, 'invalid_amount');
    return jsonb_build_object('ok', false, 'error', 'invalid_amount');
  end if;

  v_amt := round(p_amount::numeric, 2);

  -- 优先按 6 位订单号 + 金额精确锁定（如果通知里带了备注码）
  if v_code ~ '^[0-9]{6}$' then
    select * into v_ord
    from public.campus_pay_orders
    where status = 'open'
      and code = v_code
      and amount = v_amt
      and expires_at > now() - interval '5 minutes'
      and (v_ch = 'auto' or channel = v_ch)
    for update;
  end if;

  -- 若未带备注码，按「渠道 + 精确唯一金额 + 有效期内待付订单」唯一匹配
  if v_ord.id is null then
    select count(*) into v_cnt
    from public.campus_pay_orders
    where status = 'open'
      and amount = v_amt
      and expires_at > now() - interval '5 minutes'
      and (v_ch = 'auto' or channel = v_ch);

    if v_cnt = 0 then
      insert into public.campus_pay_callback_logs (channel, amount, raw_text, outcome)
      values (v_ch, v_amt, v_raw, 'ignored_no_order');
      return jsonb_build_object('ok', true, 'matched', false, 'status', 'ignored_no_order');
    elsif v_cnt > 1 then
      insert into public.campus_pay_callback_logs (channel, amount, raw_text, outcome)
      values (v_ch, v_amt, v_raw, 'collision_manual_review');
      return jsonb_build_object('ok', true, 'matched', false, 'status', 'collision_manual_review');
    else
      select * into v_ord
      from public.campus_pay_orders
      where status = 'open'
        and amount = v_amt
        and expires_at > now() - interval '5 minutes'
        and (v_ch = 'auto' or channel = v_ch)
      limit 1
      for update;
    end if;
  end if;

  if v_ord.id is null or v_ord.status <> 'open' then
    insert into public.campus_pay_callback_logs (channel, amount, raw_text, outcome)
    values (v_ch, v_amt, v_raw, 'ignored_no_order');
    return jsonb_build_object('ok', true, 'matched', false, 'status', 'ignored_no_order');
  end if;

  -- 原子核销并自动发放订阅天数 + X风格专属蓝标称号（官方账号保留官方标不覆盖）
  update public.campus_pay_orders
  set status = 'paid',
      decided_at = now(),
      auto_matched = true,
      reason = '手机收款通知自动核对到账，已自动开通订阅并点亮专属蓝标称号'
  where id = v_ord.id;

  update public.campus_profiles
  set ai_expires_at = greatest(coalesce(ai_expires_at, now()), now()) + make_interval(days => v_ord.days),
      entitlements = case
        when 'ai_plus' = any(coalesce(entitlements, '{}'::text[])) then entitlements
        else array_append(coalesce(entitlements, '{}'::text[]), 'ai_plus')
      end,
      equipped_title = case
        when coalesce(equipped_title, '') = '' then 'ai_plus'
        else equipped_title
      end,
      updated_at = now()
  where id = v_ord.uid
  returning ai_expires_at into v_next_exp;

  insert into public.campus_pay_callback_logs (channel, amount, raw_text, outcome, order_id, order_code)
  values (v_ord.channel, v_amt, v_raw, 'paid', v_ord.id, v_ord.code);

  return jsonb_build_object(
    'ok', true,
    'matched', true,
    'status', 'paid',
    'order_id', v_ord.id,
    'order_code', v_ord.code,
    'plan_name', v_ord.plan_name,
    'amount', v_ord.amount,
    'days', v_ord.days,
    'ai_expires_at', v_next_exp
  );
end;
$$;

grant execute on function public.campus_pay_auto_verify(text, text, numeric, text, text) to anon, authenticated;

-- 7. 管理员读取/开关/重置自动核销配置 RPC
create or replace function public.campus_admin_get_autopay()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cfg public.campus_private_autopay;
begin
  if not public.is_campus_admin() then raise exception '无管理员权限'; end if;
  select * into v_cfg from public.campus_private_autopay where id = 1;
  return jsonb_build_object(
    'enabled', coalesce(v_cfg.enabled, true),
    'secret', coalesce(v_cfg.secret, ''),
    'updated_at', v_cfg.updated_at
  );
end;
$$;

create or replace function public.campus_admin_save_autopay(p_enabled boolean, p_rotate_secret boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cfg public.campus_private_autopay;
  v_next_secret text;
begin
  if not public.is_campus_admin() then raise exception '无管理员权限'; end if;
  if coalesce(p_rotate_secret, false) then
    v_next_secret := md5(random()::text || clock_timestamp()::text || 'zhifeiji_rot_a')
      || substr(md5(random()::text || txid_current()::text || 'zhifeiji_rot_b'), 1, 16);
    update public.campus_private_autopay
    set enabled = coalesce(p_enabled, true),
        secret = v_next_secret,
        updated_at = now()
    where id = 1
    returning * into v_cfg;
  else
    update public.campus_private_autopay
    set enabled = coalesce(p_enabled, true),
        updated_at = now()
    where id = 1
    returning * into v_cfg;
  end if;

  return jsonb_build_object(
    'enabled', coalesce(v_cfg.enabled, true),
    'secret', coalesce(v_cfg.secret, ''),
    'updated_at', v_cfg.updated_at
  );
end;
$$;

grant execute on function public.campus_admin_get_autopay() to authenticated;
grant execute on function public.campus_admin_save_autopay(boolean, boolean) to authenticated;
