-- 撤回签到和积分兑换的函数。积分、连签字段和流水保留（已经发出去的积分不能随回退消失）。
begin;
drop function if exists public.campus_checkin_status(), public.campus_checkin(), public.campus_points_redeem_ai(uuid),
  campus_growth.checkin_view(public.campus_profiles), campus_growth.beijing_today();
commit;
