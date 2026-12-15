-- 旧版预留和结算接口未被替换，保留账本、尝试编号和在途结算。
begin;
drop function if exists public.campus_ai_release_attempt(uuid,uuid,text);
drop function if exists public.campus_ai_reserve_attempt(uuid,integer,text,uuid);
commit;
