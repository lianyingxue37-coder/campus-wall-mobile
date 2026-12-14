-- 纸飞机校园墙 · 扩展热榜筛选支持四校联校（子华 × 三彩 × 一初 × 四初）
-- 仅用于 campus-wall-tokyo (aqwzuowsamushbyqclnx)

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
      case p_school
        when 'zihua'  then array['子华']
        when 'sancai' then array['三彩']
        when 'yichu'  then array['第一初', '一初', '巩义一中']
        when 'sichu'  then array['第四初', '四初', '巩义四中']
      end as school_kws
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
        or (params.school_kws is not null and (
          (not p.is_anonymous and coalesce((select 'official' = any(prof.entitlements)
              from public.campus_profiles prof where prof.id::text = p.author_id), false))
          or exists (
            select 1 from unnest(params.school_kws) kw
            where strpos(concat_ws(' ', case when p.is_anonymous then '匿名' else p.college end,
                p.content, array_to_string(p.tags, ' ')), kw) > 0
          )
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
