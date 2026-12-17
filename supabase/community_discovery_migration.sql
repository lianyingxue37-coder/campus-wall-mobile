-- 依赖 hot_posts_migration.sql 里的 campus_post_public_json(p)：帖子遮罩只此一份，
-- campus_feed_page / campus_post_by_id / campus_feed 都调用它，再加 bookmarked、last_like_at 两个本人字段。
-- 旧客户端仍调用 campus_feed()，改写前后（去掉这两个新字段）逐条对比，不一致整个迁移撤销。
begin;

do $$
begin
  if to_regprocedure('public.campus_post_public_json(public.campus_posts)') is null then
    raise exception '缺少 campus_post_public_json，请先执行 hot_posts_migration.sql';
  end if;
end;
$$;

create temp table campus_feed_before_discovery on commit drop as
  select item from public.campus_feed() as item;

create table if not exists public.campus_bookmarks (
  uid uuid not null references public.campus_profiles(id) on delete cascade,
  post_id uuid not null references public.campus_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (uid, post_id)
);
alter table public.campus_bookmarks enable row level security;
revoke all on public.campus_bookmarks from public, anon, authenticated;
create index if not exists campus_bookmarks_post on public.campus_bookmarks(post_id);

-- 分两步添加，历史点赞的真实发生时间未知，绝不用迁移时间代替。
alter table public.campus_post_actions add column if not exists created_at timestamptz;
alter table public.campus_post_actions alter column created_at set default now();
create index if not exists campus_post_recent_like on public.campus_post_actions(post_id,created_at desc)
  where action = 'like' and created_at is not null;
create index if not exists campus_actions_by_user on public.campus_post_actions(uid,action,post_id);
create index if not exists campus_posts_feed_cursor on public.campus_posts(created_at desc,id desc)
  where status = 'active';
create index if not exists campus_posts_mine_cursor on public.campus_posts(author_id,created_at desc,id desc)
  where status = 'active';
-- 历史系统帖的 author_id 不一定是 UUID，匹配资料时沿用文本连接。
create index if not exists campus_profile_feed_id on public.campus_profiles((id::text));

create or replace function public.campus_set_bookmark(p_post uuid, p_enabled boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception '请先登录'; end if;
  if p_post is null or p_enabled is null then raise exception '收藏参数无效'; end if;
  if p_enabled then
    perform 1 from public.campus_posts p
      where p.id = p_post and p.status = 'active' and public.can_view_campus_post(p.author_id,p.meta)
        and not exists (select 1 from public.campus_blocks b
          where b.blocker_id = v_uid and b.blocked_id::text = p.author_id) for key share;
    if not found then raise exception '帖子不可见'; end if;
    insert into public.campus_bookmarks(uid,post_id) values (v_uid,p_post) on conflict do nothing;
  else
    -- 即使帖子已不可读也允许移除自己的收藏，不返回目标帖是否存在。
    delete from public.campus_bookmarks where uid = v_uid and post_id = p_post;
  end if;
  return jsonb_build_object('id',p_post,'bookmarked',p_enabled);
end;
$$;

-- 输入原样传回的 created_at 和 id，避免 JS 毫秒舍入。所有范围都按发帖时间倒序。
create or replace function public.campus_feed_page(
  p_limit int default 30, p_before_at timestamptz default null, p_before_id uuid default null,
  p_scope text default 'all', p_query text default '', p_post_id uuid default null
) returns setof jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[];
  v_query text := lower(btrim(coalesce(p_query,'')));
begin
  if p_scope is null or p_scope not in ('all','mine','saved','liked','reported','commented') then
    raise exception '动态范围无效';
  end if;
  if p_scope <> 'all' and v_uid is null then raise exception '请先登录'; end if;
  if p_limit is null or p_limit not between 1 and 60 or (p_before_at is null) <> (p_before_id is null) then
    raise exception '分页参数无效';
  end if;

  -- 先按本人关系取索引键。空数组表示没有足迹；只有全量与我的发布不使用关系过滤。
  case p_scope
    when 'saved' then v_ids := array(select bm.post_id from public.campus_bookmarks bm where bm.uid = v_uid);
    when 'liked' then v_ids := array(select a.post_id from public.campus_post_actions a
      where a.uid = v_uid and a.action = 'like');
    when 'reported' then v_ids := array(select r.post_id from public.campus_reports r where r.reporter_id = v_uid::text);
    when 'commented' then v_ids := array(select distinct c.post_id from public.campus_comments c
      where c.author_id = v_uid::text);
    else null;
  end case;

  -- 先筛选有权看的帖子再分页，遮罩和评论聚合只对这一页执行。
  return query
  with page as materialized (
    select p from public.campus_posts p
    where p.status = 'active'
      and (p_post_id is null or p.id = p_post_id)
      and (p_before_at is null or (p.created_at,p.id) < (p_before_at,p_before_id))
      and (p_scope <> 'mine' or p.author_id = v_uid::text)
      and (v_ids is null or p.id = any(v_ids))
      and public.can_view_campus_post(p.author_id,p.meta)
      and not exists (select 1 from public.campus_blocks b
        where b.blocker_id = v_uid and b.blocked_id::text = p.author_id)
      -- 搜索与展示相同的字段。不能利用私有的昵称、学校、附件路径命中匿名帖。
      and (v_query = '' or strpos(lower(concat_ws(' ',p.content,
        case when p.is_anonymous then '匿名同学' else p.author_name end,
        case when p.is_anonymous then '匿名' else p.college end,
        array_to_string(p.tags,' '), p.meta->>'itemName', p.meta->>'location',
        p.meta->>'from', p.meta->>'to', p.meta->>'target')), v_query) > 0)
    order by p.created_at desc,p.id desc limit p_limit
  )
  select public.campus_post_public_json(pg.p)
    || jsonb_build_object(
      'bookmarked', exists (
        select 1 from public.campus_bookmarks bm where bm.uid = v_uid and bm.post_id = (pg.p).id
      ),
      'last_like_at', case when (pg.p).author_id = v_uid::text then (
        select a.created_at from public.campus_post_actions a
        where a.post_id = (pg.p).id and a.action = 'like' and a.uid <> v_uid and a.created_at is not null
          and not exists (select 1 from public.campus_blocks b where b.blocker_id = v_uid and b.blocked_id = a.uid)
        order by a.created_at desc limit 1
      ) end
    )
    from page pg
    order by (pg.p).created_at desc, (pg.p).id desc;
end;
$$;

create or replace function public.campus_post_by_id(p_post uuid)
returns jsonb language sql stable strict security definer set search_path = ''
as $$
  select * from public.campus_feed_page(p_limit => 1, p_post_id => p_post)
$$;

create or replace function public.campus_feed()
returns setof jsonb language sql stable security definer set search_path = ''
as $$
  select * from public.campus_feed_page(p_limit => 60)
$$;

revoke execute on function public.campus_set_bookmark(uuid,boolean) from public,anon;
grant execute on function public.campus_set_bookmark(uuid,boolean) to authenticated;
revoke execute on function public.campus_feed_page(int,timestamptz,uuid,text,text,uuid),
  public.campus_post_by_id(uuid), public.campus_feed() from public;
grant execute on function public.campus_feed_page(int,timestamptz,uuid,text,text,uuid),
  public.campus_post_by_id(uuid), public.campus_feed() to anon, authenticated;

-- 核对：条数相同；两边都有的帖子逐条一致（去掉两个新字段）；
-- 只多出来的帖子必须和改写前最后一条同一时间（旧写法同一时间不排 id，第 60 条可能换一条）。
do $$
begin
  if (select count(*) from campus_feed_before_discovery) <> (select count(*) from public.campus_feed())
    or exists (
      select 1 from campus_feed_before_discovery b
        join public.campus_feed() as a(item) on a.item->>'id' = b.item->>'id'
      where (a.item - array['bookmarked','last_like_at']) is distinct from (b.item - array['bookmarked','last_like_at'])
    )
    or exists (
      select 1 from public.campus_feed() as a(item)
      where not exists (select 1 from campus_feed_before_discovery b where b.item->>'id' = a.item->>'id')
        and (a.item->>'created_at')::timestamptz >
          (select min((b.item->>'created_at')::timestamptz) from campus_feed_before_discovery b)
    )
  then
    raise exception 'campus_feed() 改写后的输出和改写前不一致，本次迁移已整体撤销';
  end if;
end;
$$;
commit;
