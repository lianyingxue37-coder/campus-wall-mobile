-- 回到 v2.12.10 下单和申报行为。保留订单、流水和全部已发放的权益。
begin;
drop trigger if exists campus_check_order_recipient on public.campus_pay_orders;
drop function if exists public.campus_check_order_recipient();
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

drop function if exists public.campus_pay_order_state(bigint);
revoke execute on function public.campus_pay_order_create(text,text), public.campus_pay_order_claim(bigint,text) from public, anon;
grant execute on function public.campus_pay_order_create(text,text), public.campus_pay_order_claim(bigint,text) to authenticated;
commit;
