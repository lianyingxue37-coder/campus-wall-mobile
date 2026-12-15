-- v2.13 楼中楼回复和 @提及
--
-- 1. 评论加三列：
--    reply_to     回复的是哪条评论（可以是楼里的某条回复），前端只填这一列
--    parent_id    所在的楼（顶层评论），由触发器按 reply_to 算出来，只有一层：回复的回复也挂在同一个顶层评论下
--    mention_uids @ 了谁，最多 5 个；服务端去重、去掉自己、只收看得到这条帖子的人
--    删除评论不会连带删掉别人的回复：被删那条下面的回复变成顶层评论（on delete set null）
-- 2. campus_my_mentions()：「回复了你」「@了你」两类通知，最近 30 天、最多 30 条。
--    匿名评论里发送者一律是「匿名同学」，不带 uid；帖子按 campus_post_public_json 的同一套遮罩返回，
--    方便通知点开时帖子不在列表里也能直接打开。
-- 3. campus_feed() 的评论里自动带上这三列（campus_post_public_json 用的是 to_jsonb(c)），不用改。
--
-- 依赖：hot_posts_migration.sql（campus_post_public_json）、friends_migration.sql（can_view_campus_post、campus_friendships）、
--       community_integrity_migration.sql（评论只给作者本人读、按列授权写入）
-- 可以重复执行。回退：supabase/rollback/v2_13_threads_rollback.sql

alter table public.campus_comments add column if not exists reply_to uuid;
alter table public.campus_comments add column if not exists parent_id uuid;
alter table public.campus_comments add column if not exists mention_uids uuid[] not null default '{}';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'campus_comments_reply_to_fkey') then
    alter table public.campus_comments add constraint campus_comments_reply_to_fkey
      foreign key (reply_to) references public.campus_comments(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'campus_comments_parent_id_fkey') then
    alter table public.campus_comments add constraint campus_comments_parent_id_fkey
      foreign key (parent_id) references public.campus_comments(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'campus_comments_mentions_max') then
    alter table public.campus_comments add constraint campus_comments_mentions_max
      check (coalesce(array_length(mention_uids, 1), 0) <= 5);
  end if;
end $$;

create index if not exists idx_campus_comments_reply_to on public.campus_comments (reply_to) where reply_to is not null;
create index if not exists idx_campus_comments_mentions on public.campus_comments using gin (mention_uids);

-- 这个人看不看得到这条帖子（can_view_campus_post 只能判断当前登录的人）
create or replace function public.campus_post_visible_to(p_uid uuid, p_author text, p_meta jsonb)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(p_meta->>'visibility', 'public') <> 'friends'
    or p_uid::text = p_author
    or exists (
      select 1 from public.campus_friendships f
      where f.status = 'accepted'
        and ((f.requester_id = p_uid and f.addressee_id::text = p_author)
          or (f.addressee_id = p_uid and f.requester_id::text = p_author)));
$$;
revoke execute on function public.campus_post_visible_to(uuid, text, jsonb) from public, anon, authenticated;

-- 写评论时整理楼层和 @：要读别人的评论和帖子，所以用 security definer（只做校验和补列，不看当前角色）
create or replace function public.campus_comment_thread()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  target public.campus_comments;
  post public.campus_posts;
  wanted uuid[];
  kept uuid[] := '{}';
  u uuid;
begin
  new.parent_id := null;
  if new.reply_to is not null then
    select * into target from public.campus_comments where id = new.reply_to;
    if not found or target.post_id <> new.post_id then
      raise exception '要回复的评论不在了，请刷新后再回复' using errcode = '22023';
    end if;
    new.parent_id := coalesce(target.parent_id, target.id);
  end if;

  select array_agg(distinct x) into wanted from unnest(coalesce(new.mention_uids, '{}')) x
    where x::text <> new.author_id;
  if coalesce(array_length(wanted, 1), 0) > 5 then
    raise exception '一条评论最多 @ 5 个人' using errcode = '22023';
  end if;
  if wanted is not null then
    select * into post from public.campus_posts where id = new.post_id;
    foreach u in array wanted loop
      -- 要有这个人、看得到这条帖子，而且没有拉黑评论的人；不符合的悄悄去掉（不提示对方拉黑了你）
      if exists (select 1 from public.campus_profiles where id = u)
        and public.campus_post_visible_to(u, post.author_id, post.meta)
        and not exists (select 1 from public.campus_blocks b where b.blocker_id = u and b.blocked_id::text = new.author_id)
      then
        kept := kept || u;
      end if;
    end loop;
  end if;
  new.mention_uids := kept;
  return new;
end;
$$;
revoke execute on function public.campus_comment_thread() from public, anon, authenticated;

drop trigger if exists campus_comment_thread on public.campus_comments;
create trigger campus_comment_thread before insert on public.campus_comments
  for each row execute function public.campus_comment_thread();

-- 发评论时可以写 reply_to 和 mention_uids；parent_id 只由触发器写
grant insert (reply_to, mention_uids) on public.campus_comments to authenticated;

-- 「回复了你」「@了你」：最近 30 天、最多 30 条，帖子要还在、自己看得到；拉黑的人不算
create or replace function public.campus_my_mentions()
returns setof jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
      'id', c.id,
      'post_id', c.post_id,
      'kind', case when t.author_id = auth.uid()::text then 'reply' else 'mention' end,
      'author_id', case when c.is_anonymous then null else c.author_id end,
      'author_name', case when c.is_anonymous then '匿名同学' else c.author_name end,
      'is_anonymous', c.is_anonymous,
      'content', left(c.content, 140),
      'created_at', c.created_at,
      'post', public.campus_post_public_json(p))
    from public.campus_comments c
    join public.campus_posts p on p.id = c.post_id
    left join public.campus_comments t on t.id = c.reply_to
    where auth.uid() is not null
      and c.author_id <> auth.uid()::text
      and (t.author_id = auth.uid()::text or auth.uid() = any(c.mention_uids))
      and c.created_at > now() - interval '30 days'
      and p.status = 'active'
      and public.can_view_campus_post(p.author_id, p.meta)
      and not exists (select 1 from public.campus_blocks b
        where b.blocker_id = auth.uid() and (b.blocked_id::text = c.author_id or b.blocked_id::text = p.author_id))
    order by c.created_at desc
    limit 30;
$$;
revoke execute on function public.campus_my_mentions() from public, anon;
grant execute on function public.campus_my_mentions() to authenticated;
