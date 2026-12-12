-- 回退 payment_ai_integrity_migration.sql，让 v2.12.4 的边缘函数（旧 chat.js、旧 auto-callback.js）重新可用。
-- 顺序：先在后台关掉爱发电开关，运行本文件，再把 main 回退到 v2.12.4 并等边缘函数部署完成。
--
-- 会保留：到账记录表、AI 预留记录表、额度密钥配置表、订单的 issued_at 列（有默认值，旧下单函数不受影响），
-- 以及爱发电相关的函数、设置和订单渠道（旧版不会调用它们；已有的爱发电订单留在订单队列里由站长处理）。
-- 回退时还没结算的 AI 预留会一直计入已用额度，需要的话按 campus_ai_reservations 里 settled_at 为空的记录手工核对。
-- 手机通知记账函数 campus_pay_record_receipt 不会恢复：旧 auto-callback.js 只调用 campus_pay_auto_verify。
-- 重新升级时直接再跑一遍原迁移即可。

begin;

drop trigger if exists campus_mark_pay_issue on public.campus_pay_orders;

-- 去掉加锁的下单外壳，把原下单函数改回原名。
drop function if exists public.campus_pay_order_create(text, text);
alter function public.campus_pay_order_create_internal(text, text) rename to campus_pay_order_create;
grant execute on function public.campus_pay_order_create(text, text) to authenticated;

-- 旧回调直接调用自动核销，旧 chat.js 用用户身份记账。
grant execute on function public.campus_pay_auto_verify(text, text, numeric, text, text) to anon, authenticated;
grant execute on function public.campus_ai_record_tokens(integer) to authenticated;

commit;
