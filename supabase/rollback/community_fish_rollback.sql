-- 先停用外部调用。回退保留已发布 AI 标记、引用删除关系和热榜排除逻辑，不把历史 AI 变成真人。
begin;
drop trigger if exists campus_fish_comment on public.campus_comments;
drop trigger if exists campus_fish_post on public.campus_posts;
drop trigger if exists campus_fish_edit on public.campus_posts;
drop trigger if exists campus_label_comment on public.campus_comments;
create or replace trigger campus_guard_comment before insert on public.campus_comments
  for each row execute function public.campus_guard_comment();
drop function if exists public.campus_fish_claim(text);
drop function if exists public.campus_fish_status();
drop function if exists public.campus_fish_finish(text,uuid,uuid,text,text);
update campus_fish.config set enabled=false,worker_hash=null;
update campus_fish.jobs set state='skipped',lease=null where state in ('waiting','running');
drop trigger if exists campus_fish_switch on campus_fish.config;
drop function if exists campus_fish.cancel_disabled();
drop function if exists campus_fish.enqueue(), campus_fish.invalidate(), campus_fish.label_comment(),
  campus_fish.context_for(campus_fish.jobs), campus_fish.check_secret(text);
drop function if exists campus_fish.available(), campus_fish.open_post(public.campus_posts), campus_fish.mentioned(text);
drop function if exists campus_fish.proactive_candidate(public.campus_posts), campus_fish.opted_out(text);
commit;
