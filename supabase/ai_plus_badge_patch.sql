-- 纸飞机校园墙 v2.9 升级：订阅自动装配 X 风格蓝标称号（ai_plus）+ 更新套餐服务描述
-- 仅用于 campus-wall-tokyo (aqwzuowsamushbyqclnx)

update public.campus_pay_plans
set description = 'DeepSeek 大模型（非普通机器人）· 7天享每天100万tok + 3个会话 + 专属蓝标称号',
    updated_at = now()
where id = 'ai_7d';

update public.campus_pay_plans
set description = 'DeepSeek 大模型（非普通机器人）· 15天享每天100万tok + 3个会话 + 专属蓝标称号',
    updated_at = now()
where id = 'ai_15d';

update public.campus_pay_plans
set description = 'DeepSeek 大模型（非普通机器人）· 30天享每天100万tok + 3个会话 + 专属蓝标称号',
    updated_at = now()
where id = 'ai_30d';

-- 升级确认到账 RPC：发放 ai_plus 权益时，若用户尚未装配官方等其他称号，自动为其装配专属蓝标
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
        reason = coalesce(nullif(btrim(p_reason), ''), '核对到账，已自动开通订阅并点亮专属蓝标称号')
    where id = p_order_id;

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

-- 升级后台手动赠送 AI 权益 RPC：同样自动装配蓝标称号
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
        equipped_title = case when equipped_title = 'ai_plus' then '' else equipped_title end,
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
        equipped_title = case
          when coalesce(equipped_title, '') = '' then 'ai_plus'
          else equipped_title
        end,
        updated_at = now()
    where id = p_uid
    returning ai_expires_at into v_exp;
    return jsonb_build_object('ok', true, 'ai_expires_at', v_exp);
  end if;
end;
$$;
