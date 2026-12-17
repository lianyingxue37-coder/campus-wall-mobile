-- 撤销 community_discovery_migration.sql：campus_feed() 恢复成 hot_posts_migration.sql 里调用共享遮罩的写法。
-- 收藏关系和点赞时间保留，前端没有直接访问新表的权限。
begin;

create or replace function public.campus_feed()
returns setof jsonb language sql stable security definer set search_path = ''
as $$
  select public.campus_post_public_json(p)
    from public.campus_posts p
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
