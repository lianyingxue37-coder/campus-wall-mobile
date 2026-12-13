-- 依赖 payment_ai_integrity_migration.sql。只约束下单与申报，不修改到账匹配或订阅天数。
begin;

-- 原下单 RPC、回执和动态金额分配继续使用同一把事务锁。只有新订单才请求分配。
-- 未支付超时和支付结果相互独立，迟到的款项仍可按原订单核对。
create or replace function public.campus_pay_order_state(p_order_id bigint)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_ord public.campus_pay_orders;
  v_state text;
  v_now timestamptz := clock_timestamp();
  v_image text;
  v_link text;
  v_result jsonb;
begin
  select * into v_ord from public.campus_pay_orders where id = p_order_id and uid = auth.uid();
  if not found then raise exception '订单不存在或不可查看'; end if;

  if v_ord.status <> 'open' then
    v_state := v_ord.status;
  elsif v_ord.claimed_at is not null then
    v_state := 'claimed';
  elsif v_ord.expires_at <= v_now then
    v_state := 'expired';
  else
    v_state := 'unavailable';
    if exists (select 1 from public.campus_profiles where id = v_ord.uid) and exists (
      select 1 from public.campus_pay_plans
      where id = v_ord.plan_id and active and days = v_ord.days
        and price_cny = coalesce(v_ord.base_amount, v_ord.amount)
    ) then
      if v_ord.channel = 'afdian' then
        v_link := public.campus_pay_afdian_link(v_ord.plan_id);
      else
        select image into v_image from public.campus_pay_codes where active and channel = v_ord.channel
          and amount = case when v_ord.is_dynamic_amount then 0 else v_ord.amount end;
      end if;
      if v_link is not null or v_image is not null then v_state := 'payable'; end if;
    end if;
  end if;

  v_result := jsonb_build_object(
    'id', v_ord.id, 'code', v_ord.code, 'plan_id', v_ord.plan_id, 'plan_name', v_ord.plan_name,
    'days', v_ord.days, 'channel', v_ord.channel, 'amount', v_ord.amount,
    'base_amount', coalesce(v_ord.base_amount, v_ord.amount), 'is_dynamic_amount', v_ord.is_dynamic_amount,
    'discount_cents', greatest(0,round((coalesce(v_ord.base_amount,v_ord.amount) - v_ord.amount)*100)::int),
    'status', v_ord.status, 'claimed_at', v_ord.claimed_at, 'expires_at', v_ord.expires_at,
    'server_time', v_now, 'payment_state', v_state, 'can_pay', v_state = 'payable',
    'can_cancel', v_ord.status = 'open' and v_ord.claimed_at is null,
    'can_claim', v_ord.status = 'open' and v_ord.claimed_at is null
  );
  if v_state = 'payable' then
    return v_result || case when v_ord.channel = 'afdian' then jsonb_build_object('pay_url', v_link)
      else jsonb_build_object('qr_image', v_image, 'limit_s', ceil(extract(epoch from v_ord.expires_at - v_now))::int) end;
  end if;
  return v_result;
end;
$$;

create or replace function public.campus_pay_order_create(p_plan_id text, p_channel text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id bigint;
  v_state jsonb;
begin
  if v_uid is null then raise exception '请先登录校园账号'; end if;
  if not exists (select 1 from public.campus_profiles where id = v_uid) then
    raise exception '请先完成个人资料';
  end if;
  if p_channel is null or p_channel not in ('wechat','alipay','afdian') then
    raise exception '不支持的支付方式';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('campus-payment-orders', 0));
  select id into v_id from public.campus_pay_orders
    where uid = v_uid and plan_id = p_plan_id and status = 'open' for update;
  if found then
    -- 同渠道重试只读快照。即便换渠道、调价或过期，原备注码也不挪给新单。
    v_state := public.campus_pay_order_state(v_id);
    case v_state->>'payment_state'
      when 'claimed' then raise exception '该套餐已有订单在核对，请勿重复付款';
      when 'expired' then raise exception '该订单已超时。已付款请查询或提交核对，未付款请先取消旧订单再下单';
      when 'unavailable' then raise exception '套餐或收款方式已变更。已付款请提交核对，未付款请先取消旧订单';
      when 'payable' then
        if v_state->>'channel' <> p_channel then
          raise exception '该套餐已有待付款订单。已付款请提交核对，未付款请先取消旧订单再换渠道';
        end if;
        return v_state;
      else raise exception '订单状态已改变，请刷新订单';
    end case;
  end if;

  if p_channel = 'afdian' then
    v_state := public.campus_pay_afdian_order_internal(p_plan_id);
  else
    v_state := public.campus_pay_order_create_internal(p_plan_id, p_channel);
  end if;
  return v_state || jsonb_build_object('server_time', clock_timestamp(), 'payment_state', 'payable',
                                        'can_pay', true, 'can_cancel', true, 'can_claim', true);
end;
$$;

create or replace function public.campus_pay_order_claim(p_order_id bigint, p_note text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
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
  set claimed_at = clock_timestamp(),
      payer_note = left(btrim(coalesce(p_note, '')), 40)
  where id = p_order_id and uid = v_uid and status = 'open' and claimed_at is null
  returning * into v_ord;
  if not found then
    -- 双击或上次请求丢失响应时保留首次备注，不重复通知，也不能改动别人的订单。
    select * into v_ord from public.campus_pay_orders
    where id = p_order_id and uid = v_uid and status = 'open' and claimed_at is not null;
    if not found then raise exception '订单不存在或已处理'; end if;
    return jsonb_build_object('ok', true, 'id', v_ord.id, 'code', v_ord.code,
                              'claimed_at', v_ord.claimed_at, 'already_claimed', true);
  end if;

  -- 若管理员配置了手机推送 Webhook（且库启用了 pg_net），异步推送新订单提醒，出错不影响下单
  begin
    select * into v_notify from public.campus_private_notify where id = 1;
    if v_notify.enabled and v_notify.url ~ '^https://' then
      select nickname into v_nick from public.campus_profiles where id = v_uid;
      v_msg := format(E'纸飞机 · 蓝色大肥鱼新订单 ¥%s\n订单号：%s\n套餐：%s（%s天）\n渠道：%s\n用户：%s\n付款备注：%s',
        v_ord.amount, v_ord.code, v_ord.plan_name, v_ord.days,
        case v_ord.channel when 'wechat' then '微信' when 'afdian' then '爱发电' else '支付宝' end,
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

-- 手动核对与自动回执共用这一关，避免无可发放权益的用户被标记为已开通。
create or replace function public.campus_check_order_recipient()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    perform 1 from public.campus_profiles where id = new.uid for key share;
    if not found then raise exception '账号资料不存在，请核对后再确认到账'; end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.campus_check_order_recipient() from public, anon, authenticated;
drop trigger if exists campus_check_order_recipient on public.campus_pay_orders;
create trigger campus_check_order_recipient before update of status on public.campus_pay_orders
  for each row execute function public.campus_check_order_recipient();

revoke execute on function public.campus_pay_order_state(bigint), public.campus_pay_order_create(text,text),
  public.campus_pay_order_claim(bigint,text) from public, anon;
grant execute on function public.campus_pay_order_state(bigint), public.campus_pay_order_create(text,text),
  public.campus_pay_order_claim(bigint,text) to authenticated;
commit;
