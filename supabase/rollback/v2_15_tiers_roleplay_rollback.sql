-- 回滚 v2.15.0 四档订阅体系与全订阅角色扮演（保留用户已有数据与订单记录）
begin;

drop trigger if exists campus_ai_tier_on_paid on public.campus_pay_orders;
drop trigger if exists campus_guard_ai_tier_cols on public.campus_profiles;

update public.campus_pay_plans set active = false where id in ('ai_plus', 'ai_pro', 'ai_max', 'ai_ultra');
update public.campus_pay_plans set active = true where id in ('ai_7d', 'ai_15d', 'ai_30d');

commit;
