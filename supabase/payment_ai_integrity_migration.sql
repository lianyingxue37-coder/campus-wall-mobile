begin;

-- A single lock covers amount assignment, channel switches and receipt matching.
alter function public.campus_pay_order_create(text,text) rename to campus_pay_order_create_internal;
revoke execute on function public.campus_pay_order_create_internal(text,text) from public, anon, authenticated;

create or replace function public.campus_pay_order_create(p_plan_id text, p_channel text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception '请先登录校园账号'; end if;
  if not exists (select 1 from public.campus_profiles where id = auth.uid()) then
    raise exception '请先完成个人资料';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('campus-payment-orders', 0));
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

create or replace function public.campus_pay_record_receipt(
  p_secret text, p_channel text, p_amount numeric, p_raw_text text, p_code text,
  p_event_id text, p_occurred_at timestamptz, p_test boolean default false
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_cfg public.campus_private_autopay;
  v_order public.campus_pay_orders;
  v_result jsonb;
  v_count int;
  v_amount numeric(8,2);
  v_code text := nullif(btrim(coalesce(p_code,'')), '');
  v_event text := nullif(btrim(coalesce(p_event_id,'')), '');
begin
  select * into v_cfg from public.campus_private_autopay where id = 1;
  if v_cfg.id is null or p_secret is null or p_secret is distinct from v_cfg.secret then
    return jsonb_build_object('ok', false, 'error', 'invalid_secret');
  end if;
  if p_test then return jsonb_build_object('ok', true, 'status', 'connection_verified'); end if;
  if not v_cfg.enabled then return jsonb_build_object('ok', false, 'error', 'autopay_disabled'); end if;
  if p_amount is null or p_amount <= 0 or p_amount > 9999 or p_amount <> round(p_amount, 2) then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount');
  end if;
  v_amount := p_amount;
  if p_channel is null or p_channel not in ('wechat','alipay') or v_event is null or length(v_event) > 160
    or p_occurred_at is null or p_occurred_at > now() + interval '1 minute'
    or p_occurred_at < now() - interval '20 minutes' or v_code is null or v_code !~ '^[0-9]{6}$' then
    insert into public.campus_pay_callback_logs(channel,amount,outcome)
      values (left(coalesce(p_channel,'auto'),16),v_amount,'receipt_manual_review');
    return jsonb_build_object('ok', true, 'matched', false, 'status', 'receipt_manual_review');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('campus-payment-orders', 0));
  insert into public.campus_pay_receipts(channel,event_id,occurred_at) values(p_channel,v_event,p_occurred_at)
    on conflict do nothing;
  if not found then
    return jsonb_build_object('ok', true, 'matched', false, 'status', 'duplicate_receipt');
  end if;

  select count(*) into v_count from public.campus_pay_orders o
    where o.status = 'open' and o.channel = p_channel and o.amount = v_amount
      and p_occurred_at between o.issued_at and o.expires_at and o.expires_at > now() - interval '5 minutes'
      and o.code = v_code;
  if v_count = 1 then
    select * into v_order from public.campus_pay_orders o
      where o.status = 'open' and o.channel = p_channel and o.amount = v_amount
        and p_occurred_at between o.issued_at and o.expires_at and o.expires_at > now() - interval '5 minutes'
        and o.code = v_code
      for update;
  end if;
  if v_order.id is not null and exists (select 1 from public.campus_profiles where id = v_order.uid) then
    v_result := public.campus_pay_auto_verify(p_secret,p_channel,v_amount,left(p_raw_text,160),v_order.code);
  else
    insert into public.campus_pay_callback_logs(channel,amount,outcome)
      values (p_channel,v_amount,'receipt_manual_review');
    v_result := jsonb_build_object('ok', true, 'matched', false, 'status', 'receipt_manual_review');
  end if;
  update public.campus_pay_receipts set result = v_result where channel = p_channel and event_id = v_event;
  return v_result;
end;
$$;
revoke execute on function public.campus_pay_order_create(text,text) from public, anon;
grant execute on function public.campus_pay_order_create(text,text) to authenticated;
revoke execute on function public.campus_pay_record_receipt(text,text,numeric,text,text,text,timestamptz,boolean) from public;
grant execute on function public.campus_pay_record_receipt(text,text,numeric,text,text,text,timestamptz,boolean) to anon, authenticated;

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
