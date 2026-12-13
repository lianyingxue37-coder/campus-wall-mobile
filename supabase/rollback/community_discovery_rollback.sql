-- 恢复旧动态函数。收藏关系和点赞时间保留，前端没有直接访问新表的权限。
begin;

create or replace function public.campus_feed()
returns setof jsonb language sql stable security definer set search_path = ''
as $$
  select (to_jsonb(p) - array['author_id','author_name','college','avatar_bg','avatar_text','meta','media_urls'])
    || jsonb_build_object(
      'author_id', case when not p.is_anonymous or p.author_id = auth.uid()::text then p.author_id end,
      'author_name', case when p.is_anonymous then '匿名同学' else p.author_name end,
      'college', case when p.is_anonymous then '匿名' else p.college end,
      'avatar_bg', case when p.is_anonymous then '#AF52DE' else p.avatar_bg end,
      'avatar_text', case when p.is_anonymous then '匿' else p.avatar_text end,
      'media_urls', case when p.is_anonymous or p.meta->>'visibility' = 'friends' then
        to_jsonb(array(select url from unnest(p.media_urls) url where url like 'private:%'))
        else to_jsonb(p.media_urls) end,
      'meta', (p.meta - array['isOfficial','avatarUrl','equippedTitle','votedOptionId','joined','hugged','pinned','moderatorPinned'])
        || jsonb_build_object(
          'isOfficial', not p.is_anonymous and coalesce('official' = any(prof.entitlements), false),
          'pinned', coalesce(p.meta->'moderatorPinned' = 'true',false) or
            (not p.is_anonymous and coalesce('official' = any(prof.entitlements), false) and p.meta->'pinned' = 'true'),
          'votedOptionId', (select choice from public.campus_post_actions
            where post_id = p.id and uid = auth.uid() and action = 'vote'),
          'joined', coalesce(p.author_id = auth.uid()::text, false) or exists (
            select 1 from public.campus_post_actions where post_id = p.id and uid = auth.uid() and action = 'carpool'),
          'hugged', exists (select 1 from public.campus_post_actions where post_id = p.id and uid = auth.uid() and action = 'hug')
        ),
      'liked', exists (select 1 from public.campus_post_actions where post_id = p.id and uid = auth.uid() and action = 'like'),
      'campus_comments', coalesce((
        select jsonb_agg((to_jsonb(c) - array['author_id','author_name']) || jsonb_build_object(
          'author_id', case when not c.is_anonymous or c.author_id = auth.uid()::text then c.author_id end,
          'author_name', case when c.is_anonymous then '匿名同学' else c.author_name end,
          'liked', exists (select 1 from public.campus_comment_likes where comment_id = c.id and uid = auth.uid())
        ) order by c.created_at)
        from public.campus_comments c where c.post_id = p.id
          and not exists (select 1 from public.campus_blocks b
            where b.blocker_id = auth.uid() and b.blocked_id::text = c.author_id)
      ), '[]'::jsonb)
    )
    from public.campus_posts p
    left join public.campus_profiles prof on prof.id::text = p.author_id and not p.is_anonymous
    where p.status = 'active' and public.can_view_campus_post(p.author_id, p.meta)
      and not exists (select 1 from public.campus_blocks b
        where b.blocker_id = auth.uid() and b.blocked_id::text = p.author_id)
    order by p.created_at desc limit 60;
$$;

drop function if exists public.campus_post_by_id(uuid);
drop function if exists public.campus_feed_page(int,timestamptz,uuid,text,text,uuid);
drop function if exists public.campus_set_bookmark(uuid,boolean);
drop index if exists public.campus_posts_feed_cursor;
drop index if exists public.campus_posts_mine_cursor;
drop index if exists public.campus_profile_feed_id;
drop index if exists public.campus_actions_by_user;
drop index if exists public.campus_post_recent_like;
commit;
