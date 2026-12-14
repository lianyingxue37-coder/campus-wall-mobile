-- 撤回禁言拦截、溯源和管理员函数。禁言字段和处理记录保留（留痕不能随回退消失）。
begin;
drop trigger if exists campus_block_muted_post on public.campus_posts;
drop trigger if exists campus_block_muted_comment on public.campus_comments;
drop trigger if exists campus_block_muted_message on public.campus_messages;
drop function if exists public.campus_block_muted(), public.campus_my_mute(),
  public.campus_admin_set_mute(uuid,integer,text), public.campus_admin_mute_author(uuid,uuid,integer,text),
  public.campus_admin_reveal_author(uuid,uuid), public.campus_admin_moderation_log(bigint,integer);
commit;
