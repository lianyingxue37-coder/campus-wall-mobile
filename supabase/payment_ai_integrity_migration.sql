begin;

-- A single lock covers amount assignment, channel switches and receipt matching.
-- 只在第一次执行时改名，重复执行本文件不会把外壳函数再改一次名。
do $$
begin
  if to_regprocedure('public.campus_pay_order_create_internal(text,text)') is null then
    alter function public.campus_pay_order_create(text,text) rename to campus_pay_order_create_internal;
  end if;
end;
$$;
revoke execute on function public.campus_pay_order_create_internal(text,text) from public, anon, authenticated;

-- 爱发电作为第三种付款渠道：付款在爱发电完成（微信或支付宝），到账按订单号和金额自动开通。
alter table public.campus_pay_orders drop constraint if exists campus_pay_orders_channel_check;
alter table public.campus_pay_orders add constraint campus_pay_orders_channel_check
  check (channel in ('wechat', 'alipay', 'afdian'));

-- 后台在 campus_settings 的 afdian_pay 里保存 {"enabled": true, "links": {"套餐id": "爱发电付款链接"}}。
create or replace function public.campus_pay_afdian_link(p_plan_id text)
returns text language sql stable security definer set search_path = ''
as $$
  select s.value->'links'->>p_plan_id
  from public.campus_settings s
  where s.key = 'afdian_pay'
    and s.value->>'enabled' = 'true'
    and coalesce(s.value->'links'->>p_plan_id, '') ~ '^https://(www\.)?(afdian\.(com|net)|ifdian\.net)/'
$$;

create or replace function public.campus_pay_afdian_order_internal(p_plan_id text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_plan public.campus_pay_plans;
  v_link text;
  v_ord public.campus_pay_orders;
  v_code text;
  -- 爱发电要跳出应用付款，可能还要先登录爱发电，订单给 2 小时；过期后到账的付款仍会开通。
  v_expires timestamptz := now() + interval '2 hours';
  i integer;
begin
  select * into v_plan from public.campus_pay_plans where id = p_plan_id and active;
  if v_plan.id is null then raise exception '该套餐暂未上架'; end if;
  v_link := public.campus_pay_afdian_link(p_plan_id);
  if v_link is null then raise exception '这个套餐还没开通爱发电付款，请联系站长'; end if;

  select * into v_ord from public.campus_pay_orders where uid = v_uid and plan_id = p_plan_id and status = 'open';
  if v_ord.id is not null then
    update public.campus_pay_orders
    set channel = 'afdian', amount = v_plan.price_cny, base_amount = v_plan.price_cny, is_dynamic_amount = false,
        plan_name = v_plan.name, days = v_plan.days, expires_at = v_expires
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
    insert into public.campus_pay_orders (code, uid, plan_id, plan_name, days, amount, base_amount, is_dynamic_amount, channel, expires_at)
    values (v_code, v_uid, v_plan.id, v_plan.name, v_plan.days, v_plan.price_cny, v_plan.price_cny, false, 'afdian', v_expires)
    returning * into v_ord;
  end if;

  return jsonb_build_object(
    'id', v_ord.id, 'code', v_ord.code, 'plan_id', v_ord.plan_id, 'plan_name', v_ord.plan_name, 'days', v_ord.days,
    'amount', v_ord.amount, 'base_amount', v_ord.base_amount, 'discount_cents', 0, 'is_dynamic_amount', false,
    'channel', v_ord.channel, 'status', v_ord.status, 'claimed_at', v_ord.claimed_at, 'expires_at', v_ord.expires_at,
    'pay_url', v_link
  );
end;
$$;
revoke execute on function public.campus_pay_afdian_link(text) from public, anon, authenticated;
revoke execute on function public.campus_pay_afdian_order_internal(text) from public, anon, authenticated;

create or replace function public.campus_pay_order_create(p_plan_id text, p_channel text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception '请先登录校园账号'; end if;
  if not exists (select 1 from public.campus_profiles where id = auth.uid()) then
    raise exception '请先完成个人资料';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('campus-payment-orders', 0));
  if p_channel = 'afdian' then
    return public.campus_pay_afdian_order_internal(p_plan_id);
  end if;
  return public.campus_pay_order_create_internal(p_plan_id, p_channel);
end;
$$;

alter table public.campus_pay_orders add column if not exists issued_at timestamptz;
update public.campus_pay_orders set issued_at = now() where issued_at is null;
alter table public.campus_pay_orders alter column issued_at set default now();
alter table public.campus_pay_orders alter column issued_at set not null;

create or replace function public.campus_mark_pay_issue()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.channel is distinct from old.channel or new.amount is distinct from old.amount
    or (old.expires_at <= now() and new.expires_at > now()) then
    new.issued_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists campus_mark_pay_issue on public.campus_pay_orders;
create trigger campus_mark_pay_issue before update of channel, amount, expires_at on public.campus_pay_orders
  for each row execute function public.campus_mark_pay_issue();

create table if not exists public.campus_pay_receipts (
  channel text not null,
  event_id text not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  result jsonb,
  primary key(channel,event_id)
);
alter table public.campus_pay_receipts enable row level security;
revoke all on public.campus_pay_receipts from public, anon, authenticated;
revoke execute on function public.campus_pay_auto_verify(text,text,numeric,text,text) from public, anon, authenticated;

-- 爱发电到账已取代手机收款通知自动核销，旧的通知记账函数不再保留。
drop function if exists public.campus_pay_record_receipt(text,text,numeric,text,text,text,timestamptz,boolean);

-- 由 /api/pay/afdian 边缘函数调用。边缘函数先用带签名的爱发电查订单接口取回订单，再把订单原样交过来；
-- 本函数只认 campus_ai_ledger_config 里摘要对得上的边缘密钥。
-- 每笔爱发电订单号只处理一次；订单号（自定义订单号或留言里的 6 位数字）和金额都对上唯一一个待付款的爱发电订单才自动开通，
-- 其余到账记入 campus_pay_callback_logs 等站长人工核对。
create or replace function public.campus_pay_afdian_receipts(p_secret text, p_orders jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_item jsonb;
  v_no text;
  v_amount numeric(8,2);
  v_amount_text text;
  v_remark text;
  v_codes text[];
  v_count integer;
  v_order public.campus_pay_orders;
  v_result jsonb;
  v_results jsonb := '[]'::jsonb;
begin
  if length(coalesce(p_secret,'')) < 32 or not exists (
    select 1 from public.campus_ai_ledger_config where id = 1 and secret_hash = sha256(convert_to(p_secret,'UTF8'))
  ) then raise exception '到账服务未配置' using errcode = '42501'; end if;
  if p_orders is null or jsonb_typeof(p_orders) <> 'array' or jsonb_array_length(p_orders) > 100 then
    raise exception '到账数据无效';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('campus-payment-orders', 0));
  for v_item in select value from jsonb_array_elements(p_orders) loop
    v_no := btrim(coalesce(v_item->>'out_trade_no', ''));
    if v_no !~ '^[0-9A-Za-z_-]{6,64}$' then
      v_results := v_results || jsonb_build_array(jsonb_build_object('out_trade_no', left(v_no, 64), 'status', 'invalid'));
      continue;
    end if;
    if coalesce(v_item->>'status', '') <> '2' then
      v_results := v_results || jsonb_build_array(jsonb_build_object('out_trade_no', v_no, 'status', 'ignored_unpaid'));
      continue;
    end if;

    insert into public.campus_pay_receipts(channel, event_id, occurred_at) values ('afdian', v_no, now())
      on conflict do nothing;
    if not found then
      v_results := v_results || jsonb_build_array(jsonb_build_object('out_trade_no', v_no, 'status', 'duplicate_receipt'));
      continue;
    end if;

    v_amount_text := btrim(coalesce(v_item->>'total_amount', ''));
    v_amount := case when v_amount_text ~ '^[0-9]{1,4}(\.[0-9]{1,2})?$' then v_amount_text::numeric else null end;
    -- 全角数字转半角，方便同学用中文输入法填的订单号也能认出来。
    v_remark := translate(left(btrim(coalesce(v_item->>'remark', '')), 200), '０１２３４５６７８９', '0123456789');
    select coalesce(array_agg(distinct c), '{}') into v_codes from (
      select v_item->>'custom_order_id' as c where coalesce(v_item->>'custom_order_id', '') ~ '^[0-9]{6}$'
      union all
      select m[1] from regexp_matches(v_remark, '(?<![0-9])([0-9]{6})(?![0-9])', 'g') as m
    ) t;

    v_order := null;
    v_count := 0;
    if v_amount is not null and v_amount > 0 and cardinality(v_codes) > 0 then
      select count(*) into v_count from public.campus_pay_orders o
        where o.status = 'open' and o.channel = 'afdian' and o.code = any(v_codes) and o.amount = v_amount;
      if v_count = 1 then
        select * into v_order from public.campus_pay_orders o
          where o.status = 'open' and o.channel = 'afdian' and o.code = any(v_codes) and o.amount = v_amount
          for update;
      end if;
    end if;

    if v_order.id is not null and exists (select 1 from public.campus_profiles where id = v_order.uid) then
      update public.campus_pay_orders
      set status = 'paid', decided_at = now(), auto_matched = true, reason = '爱发电到账，已自动开通订阅'
      where id = v_order.id;
      update public.campus_profiles
      set ai_expires_at = greatest(coalesce(ai_expires_at, now()), now()) + make_interval(days => v_order.days),
          entitlements = case
            when 'ai_plus' = any(coalesce(entitlements, '{}'::text[])) then entitlements
            else array_append(coalesce(entitlements, '{}'::text[]), 'ai_plus')
          end,
          equipped_title = case when coalesce(equipped_title, '') = '' then 'ai_plus' else equipped_title end,
          updated_at = now()
      where id = v_order.uid;
      insert into public.campus_pay_callback_logs(channel, amount, raw_text, outcome, order_id, order_code)
        values ('afdian', v_amount, '爱发电订单 ' || v_no, 'paid', v_order.id, v_order.code);
      v_result := jsonb_build_object('out_trade_no', v_no, 'status', 'paid', 'order_code', v_order.code);
    else
      insert into public.campus_pay_callback_logs(channel, amount, raw_text, outcome)
        values ('afdian', v_amount,
          left('爱发电订单 ' || v_no || case when v_remark <> '' then ' · 留言：' || v_remark else ' · 没有留言' end, 180),
          'receipt_manual_review');
      v_result := jsonb_build_object('out_trade_no', v_no, 'status', 'receipt_manual_review');
    end if;
    update public.campus_pay_receipts set result = v_result where channel = 'afdian' and event_id = v_no;
    v_results := v_results || jsonb_build_array(v_result);
  end loop;
  return jsonb_build_object('ok', true, 'results', v_results);
end;
$$;
revoke execute on function public.campus_pay_order_create(text,text) from public, anon;
grant execute on function public.campus_pay_order_create(text,text) to authenticated;
revoke execute on function public.campus_pay_afdian_receipts(text,jsonb) from public;
grant execute on function public.campus_pay_afdian_receipts(text,jsonb) to anon, authenticated;

-- Store only a SHA-256 hash of the high-entropy edge secret.
create table if not exists public.campus_ai_ledger_config (
  id integer primary key check (id = 1),
  secret_hash bytea not null
);
create table if not exists public.campus_ai_reservations (
  id uuid primary key,
  uid uuid not null,
  period_key text not null,
  period text not null,
  token_limit bigint not null,
  is_sub boolean not null,
  reserved_tokens integer not null check (reserved_tokens > 0),
  settled_tokens integer,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
alter table public.campus_ai_ledger_config enable row level security;
alter table public.campus_ai_reservations enable row level security;
revoke all on public.campus_ai_ledger_config, public.campus_ai_reservations from public, anon, authenticated;
revoke execute on function public.campus_ai_record_tokens(integer) from public, anon, authenticated;

create or replace function public.campus_ai_reserve(p_id uuid, p_tokens integer, p_secret text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_st jsonb;
  v_used bigint;
  v_limit bigint;
  v_period text;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'reason', 'auth_required'); end if;
  if length(coalesce(p_secret,'')) < 32 or not exists (
    select 1 from public.campus_ai_ledger_config where id = 1 and secret_hash = sha256(convert_to(p_secret,'UTF8'))
  ) then raise exception '额度服务未配置' using errcode = '42501'; end if;
  if p_id is null or p_tokens is null or p_tokens not between 1 and 150000 then
    raise exception '对话预算无效';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('campus-ai:' || v_uid,0));
  v_st := public.campus_ai_check();
  if not (v_st->>'ok')::boolean then return v_st; end if;
  v_period := v_st->>'period_key';
  v_limit := (v_st->>'limit_tokens')::bigint;
  if (v_st->>'remaining_tokens')::bigint < p_tokens then
    return v_st || jsonb_build_object('ok',false,'reason','quota_insufficient');
  end if;
  insert into public.campus_ai_reservations(id,uid,period_key,period,token_limit,is_sub,reserved_tokens)
    values (p_id,v_uid,v_period,v_st->>'period',v_limit,(v_st->>'is_sub')::boolean,p_tokens)
    on conflict (id) do nothing;
  if not found then return v_st || jsonb_build_object('ok', false, 'reason', 'duplicate_request'); end if;

  insert into public.campus_ai_token_usage(uid,period_key,used_tokens,updated_at)
    values(v_uid,v_period,p_tokens,now())
    on conflict(uid,period_key) do update set
      used_tokens = public.campus_ai_token_usage.used_tokens + excluded.used_tokens, updated_at = now()
    returning used_tokens into v_used;
  return v_st || jsonb_build_object('used_tokens',v_used,'remaining_tokens',greatest(0,v_limit-v_used));
end;
$$;

create or replace function public.campus_ai_settle(p_id uuid, p_tokens integer, p_secret text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_row public.campus_ai_reservations;
  v_used bigint;
begin
  if length(coalesce(p_secret,'')) < 32 or not exists (
    select 1 from public.campus_ai_ledger_config where id = 1 and secret_hash = sha256(convert_to(p_secret,'UTF8'))
  ) then raise exception '额度服务未配置' using errcode = '42501'; end if;
  if p_tokens is null or p_tokens not between 0 and 200000 then raise exception '用量无效'; end if;
  select * into v_row from public.campus_ai_reservations where id = p_id for update;
  if not found then raise exception '找不到对话记账记录'; end if;
  if v_row.settled_at is null then
    update public.campus_ai_token_usage set
      used_tokens = greatest(0, used_tokens - v_row.reserved_tokens + p_tokens), updated_at = now()
      where uid = v_row.uid and period_key = v_row.period_key
      returning used_tokens into v_used;
    if not found then raise exception '找不到额度记录'; end if;
    update public.campus_ai_reservations set settled_tokens = p_tokens, settled_at = now() where id = p_id;
    v_row.settled_tokens := p_tokens;
  else
    select used_tokens into v_used from public.campus_ai_token_usage where uid = v_row.uid and period_key = v_row.period_key;
  end if;
  return jsonb_build_object('ok',true,'period',v_row.period,'limit_tokens',v_row.token_limit,
    'used_tokens',v_used,'remaining_tokens',greatest(0,v_row.token_limit-v_used),
    'spent_tokens',v_row.settled_tokens,'is_sub',v_row.is_sub);
end;
$$;

revoke execute on function public.campus_ai_reserve(uuid,integer,text), public.campus_ai_settle(uuid,integer,text) from public, anon;
grant execute on function public.campus_ai_reserve(uuid,integer,text) to authenticated;
grant execute on function public.campus_ai_settle(uuid,integer,text) to anon, authenticated;

commit;
