-- 修复游客 (anon) 读取公开 campus_posts 时因 RLS 引用 campus_friendships 导致的 401 permission denied 问题
create or replace function public.can_view_campus_post(post_author_id text, post_meta jsonb)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    coalesce(post_meta->>'visibility', 'public') <> 'friends'
    or (auth.uid() is not null and auth.uid()::text = post_author_id)
    or (
      auth.uid() is not null and exists (
        select 1 from public.campus_friendships f
        where f.status = 'accepted'
          and (
            (f.requester_id = auth.uid() and f.addressee_id::text = post_author_id)
            or (f.addressee_id = auth.uid() and f.requester_id::text = post_author_id)
          )
      )
    );
$$;

grant execute on function public.can_view_campus_post(text, jsonb) to anon, authenticated;

drop policy if exists "posts_read_active" on public.campus_posts;
create policy "posts_read_active" on public.campus_posts
  for select using (status = 'active' and public.can_view_campus_post(author_id, meta));
