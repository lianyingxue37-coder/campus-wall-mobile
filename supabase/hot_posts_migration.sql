-- 纸飞机校园墙 · 双校热榜和话题合集
--
-- 1. campus_post_public_json(p)：把 campus_feed() 里给别人看的帖子遮罩抽成一个内部函数。
--    匿名帖抹掉作者 ID、昵称、学校、头像；好友可见帖和匿名帖只留私密图。
--    campus_feed() 和新的 campus_hot_posts() 都调用它，以后改遮罩只改这一处。
--    它不是 security definer，也不授权给 anon / authenticated，只给上面两个函数内部调用。
-- 2. campus_feed() 改为调用这个函数，输出不变：
--    脚本先存一份改写前的结果，改写后逐条对比，不一致就报错，整个迁移撤销。
-- 3. campus_hot_posts(p_category, p_school, p_days)：最近 p_days 天（默认 7，最多 30）里最热的 20 条。
--    热度 = 点赞数 + 2 × 评论人数 + 抱抱数。
--    - 评论人数按人算，不算作者自己，刷评论没用。
--    - 抱抱只算树洞帖：只有树洞帖发布时会被强制清零，其他类型的 meta.hugs 可以在发帖时自己填。
--    - 热度为 0 的不上榜。
--    p_school 传 'zihua' / 'sancai' 时，按首页「子华中学 / 三彩实验」同样的规则筛：
--    官方帖两校都有；其他帖子看学校（匿名帖算「匿名」）、正文、标签里有没有校名。
--    匿名帖的真实学校不参与筛选，不会因为出现在某个学校的榜上而暴露。
--
-- 回滚：supabase/rollback/hot_posts_rollback.sql
-- 依赖：community_integrity_migration.sql（campus_feed 的现行写法）、friends_migration.sql（can_view_campus_post）

begin;

-- 改写前的 campus_feed() 输出，用来核对改写没有改变结果
create temp table campus_feed_before on commit drop as
  select item from public.campus_feed() as item;

create or replace function public.campus_post_public_json(p public.campus_posts)
returns jsonb language sql stable set search_path = ''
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
          'isOfficial', not p.is_anonymous and coalesce((select 'official' = any(prof.entitlements)
            from public.campus_profiles prof where prof.id::text = p.author_id), false),
          'pinned', coalesce(p.meta->'moderatorPinned' = 'true',false) or
            (not p.is_anonymous and coalesce((select 'official' = any(prof.entitlements)
              from public.campus_profiles prof where prof.id::text = p.author_id), false) and p.meta->'pinned' = 'true'),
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
    );
$$;
-- Supabase 默认会把新函数的执行权限给 anon / authenticated，这里收回
revoke execute on function public.campus_post_public_json(public.campus_posts) from public, anon, authenticated;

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

do $$
begin
  if (select count(*) from campus_feed_before) <> (select count(*) from public.campus_feed())
    or exists (
      select item from campus_feed_before
      except all
      select item from public.campus_feed() as item
    )
  then
    raise exception 'campus_feed() 改写后的输出和改写前不一致，本次迁移已整体撤销';
  end if;
end;
$$;

create or replace function public.campus_hot_posts(
  p_category text default null,
  p_school text default null,
  p_days integer default 7
)
returns setof jsonb language sql stable security definer set search_path = ''
as $$
  with params as (
    select
      now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 30)) as since,
      case p_school when 'zihua' then '子华' when 'sancai' then '三彩' end as school_kw
  ),
  ranked as (
    select p,
      p.likes_count
        + 2 * (select count(distinct c.author_id) from public.campus_comments c
               where c.post_id = p.id and c.author_id <> p.author_id)
        + case when p.type = 'secret' and jsonb_typeof(p.meta->'hugs') = 'number'
               then greatest(0, (p.meta->>'hugs')::numeric)::integer else 0 end
        as heat
    from public.campus_posts p cross join params
    where p.status = 'active'
      and p.created_at >= params.since
      and (p_category is null or p.type = p_category)
      and public.can_view_campus_post(p.author_id, p.meta)
      and not exists (select 1 from public.campus_blocks b
        where b.blocker_id = auth.uid() and b.blocked_id::text = p.author_id)
      and (
        coalesce(p_school, 'all') = 'all'
        or (params.school_kw is not null and (
          (not p.is_anonymous and coalesce((select 'official' = any(prof.entitlements)
              from public.campus_profiles prof where prof.id::text = p.author_id), false))
          or strpos(concat_ws(' ', case when p.is_anonymous then '匿名' else p.college end,
              p.content, array_to_string(p.tags, ' ')), params.school_kw) > 0
        ))
      )
  )
  select public.campus_post_public_json(r.p)
    from ranked r
    where r.heat > 0
    order by r.heat desc, (r.p).created_at desc
    limit 20;
$$;
revoke execute on function public.campus_hot_posts(text, text, integer) from public;
grant execute on function public.campus_hot_posts(text, text, integer) to anon, authenticated;

commit;

-- ─── 执行后核对（在 SQL 编辑器里逐条单独执行）──────────────────────────
-- 1. 热榜能调用，最多 20 条：
--    select count(*) from public.campus_hot_posts();
--    select count(*) from public.campus_hot_posts('secret', 'zihua', 7);
-- 2. 热榜里的匿名帖没有作者信息（应全部是 null / 匿名同学 / 匿名）：
--    select x->>'author_id', x->>'author_name', x->>'college'
--      from public.campus_hot_posts() x where (x->>'is_anonymous')::boolean;
-- 3. 遮罩函数不能被前台直接调用（两行都应为 false）：
--    select has_function_privilege(r, 'public.campus_post_public_json(public.campus_posts)', 'execute')
--      from unnest(array['anon','authenticated']) r;
-- 4. 热榜能被前台调用（两行都应为 true）：
--    select has_function_privilege(r, 'public.campus_hot_posts(text,text,integer)', 'execute')
--      from unnest(array['anon','authenticated']) r;
