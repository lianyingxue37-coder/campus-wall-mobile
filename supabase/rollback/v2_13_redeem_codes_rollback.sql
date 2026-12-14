-- 撤回兑换入口和管理员函数。码表、兑换记录和开通记录保留，已兑换的到期时间不回退，方便复装和对账。
begin;
drop function if exists public.campus_redeem_code(text),
  public.campus_admin_redeem_create(integer,integer,integer,text),
  public.campus_admin_redeem_list(timestamptz,text,integer),
  public.campus_admin_redeem_set_active(text,boolean);
drop function if exists campus_growth.redeem_code_new();
-- campus_grant_ai_days 留着：积分兑换也会调用它，回退兑换码不能顺带拆掉。
commit;
