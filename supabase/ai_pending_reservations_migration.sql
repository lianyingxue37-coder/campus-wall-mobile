-- 体验卡激活要检查同账号、同周期的未结算请求。已结算的历史请求不进入索引。
-- 单独执行，不要用 BEGIN/COMMIT 包裹。若曾中断，请先检查索引有效性。
create index concurrently if not exists campus_ai_open_by_owner_period
  on public.campus_ai_reservations (uid, period_key)
  where settled_at is null;
