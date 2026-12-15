-- 回退 v2_13_threads_migration.sql：去掉楼中楼整理、@ 校验和「回复了你」「@了你」接口。
-- 三列和已有的回复、@ 记录保留（前端没有这个接口时按旧样式显示，回复会退回「回复 @名字：」写在正文里）。
-- 收回写这两列的权限，旧版前端不写这两列，不受影响。
drop trigger if exists campus_comment_thread on public.campus_comments;
drop function if exists public.campus_comment_thread();
drop function if exists public.campus_my_mentions();
drop function if exists public.campus_post_visible_to(uuid, text, jsonb);
revoke insert (reply_to, mention_uids) on public.campus_comments from authenticated;
