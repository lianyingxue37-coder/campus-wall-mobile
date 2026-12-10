-- 补充评论本人删除与点赞更新的 RLS 策略（仅作用于 campus-wall-tokyo）
drop policy if exists "comments_delete_own" on public.campus_comments;
create policy "comments_delete_own" on public.campus_comments
  for delete using (auth.uid()::text = author_id);

drop policy if exists "comments_update_likes" on public.campus_comments;
create policy "comments_update_likes" on public.campus_comments
  for update using (true);
