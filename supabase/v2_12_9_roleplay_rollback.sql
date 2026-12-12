-- 撤回 v2_12_9_roleplay_migration.sql。会删掉角色扮演的有效期记录，订阅本身不受影响。
begin;
drop trigger if exists campus_ai_roleplay_on_paid on public.campus_pay_orders;
drop function if exists public.campus_ai_roleplay_on_paid();
drop function if exists public.campus_ai_roleplay_status();
drop table if exists public.campus_ai_roleplay;
commit;
