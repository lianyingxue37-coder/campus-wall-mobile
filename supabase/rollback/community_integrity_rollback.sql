-- 回退 community_integrity_migration.sql，把帖子、评论、举报和资料的读写权限恢复到 v2.12.3。
-- 先运行 social_integrity_rollback.sql，再运行本文件；运行前先在后台关掉强制更新。
--
-- 会保留：新建的数据表（campus_blocks、campus_post_actions、campus_comment_likes）、
-- 举报表的 counts_toward_review 列、新函数和私有图片桶。旧版客户端不使用它们，
-- 保留下来是为了之后重新升级时不丢失迁移期间写入的数据。重新升级时直接再跑一遍原迁移即可。
--
-- 回退后旧版客户端会恢复原来的行为，也会恢复原来的隐私问题：匿名帖作者 id 和用户邮箱重新对外可读。

begin;

-- 1. 去掉写入守卫：旧版客户端会直接修改点赞数和 meta。
drop trigger if exists campus_guard_post on public.campus_posts;
drop trigger if exists campus_guard_comment on public.campus_comments;

-- 2. 帖子
drop policy if exists posts_read_own on public.campus_posts;
drop policy if exists posts_update_own on public.campus_posts;
drop policy if exists posts_read_active on public.campus_posts;
create policy posts_read_active on public.campus_posts
  for select using (status = 'active' and public.can_view_campus_post(author_id, meta));
drop policy if exists posts_update_interaction on public.campus_posts;
create policy posts_update_interaction on public.campus_posts
  for update using (status = 'active');
drop policy if exists posts_insert_auth on public.campus_posts;
create policy posts_insert_auth on public.campus_posts
  for insert with check (auth.role() = 'authenticated');
grant select, insert, update, delete on public.campus_posts to anon, authenticated;

-- 3. 评论
drop policy if exists comments_read_own_or_admin on public.campus_comments;
drop policy if exists comments_read_all on public.campus_comments;
create policy comments_read_all on public.campus_comments for select using (true);
drop policy if exists comments_update_likes on public.campus_comments;
create policy comments_update_likes on public.campus_comments for update using (true);
drop policy if exists comments_insert_auth on public.campus_comments;
create policy comments_insert_auth on public.campus_comments
  for insert with check (auth.role() = 'authenticated');
grant select, insert, update, delete on public.campus_comments to anon, authenticated;

-- 4. 举报：旧版客户端可以重复举报，去掉每人一次的唯一索引。
drop index if exists public.campus_reports_one_per_user;
drop policy if exists reports_insert_any on public.campus_reports;
create policy reports_insert_any on public.campus_reports for insert with check (true);
grant select, insert on public.campus_reports to anon, authenticated;

-- 5. 资料：恢复整表读写授权和 v2.12.3 的权益守卫（avatar_entitlements_migration.sql 中的版本）。
grant select, insert, update, delete on public.campus_profiles to anon, authenticated;
create or replace function public.guard_campus_profile_entitlements()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_admin boolean := false;
begin
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    is_admin := true;
  else
    is_admin := public.is_campus_admin();
  end if;

  if not is_admin then
    if tg_op = 'INSERT' then
      new.entitlements := '{}'::text[];
      new.equipped_title := '';
    elsif tg_op = 'UPDATE' then
      -- 保留服务端已有权益，禁止前端越权修改
      new.entitlements := coalesce(old.entitlements, '{}'::text[]);
      -- 仅允许装配自己已解锁的称号，或卸下为空字符串
      if coalesce(new.equipped_title, '') <> ''
         and not (new.equipped_title = any(coalesce(old.entitlements, '{}'::text[]))) then
        new.equipped_title := '';
      end if;
    end if;
  end if;

  return new;
end;
$$;

commit;
