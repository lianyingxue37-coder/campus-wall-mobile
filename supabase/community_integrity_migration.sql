begin;

create table if not exists public.campus_blocks (
  blocker_id uuid not null,
  blocked_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.campus_blocks enable row level security;
revoke all on public.campus_blocks from public, anon, authenticated;
grant select on public.campus_blocks to authenticated;
drop policy if exists campus_blocks_read_own on public.campus_blocks;
create policy campus_blocks_read_own on public.campus_blocks for select to authenticated
  using (blocker_id = auth.uid());

-- Keep the base tables available to their owners and moderation tools. The
-- community feed below is the only cross-user read path for posts and comments.
drop policy if exists posts_read_active on public.campus_posts;
drop policy if exists posts_read_own on public.campus_posts;
create policy posts_read_own on public.campus_posts for select to authenticated
  using (author_id = auth.uid()::text);
drop policy if exists posts_update_interaction on public.campus_posts;
drop policy if exists posts_update_own on public.campus_posts;
create policy posts_update_own on public.campus_posts for update to authenticated
  using (author_id = auth.uid()::text and status = 'active')
  with check (author_id = auth.uid()::text and status = 'active');

drop policy if exists comments_read_all on public.campus_comments;
drop policy if exists comments_update_likes on public.campus_comments;

create or replace function public.campus_can_read_post(p_post uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.campus_posts p where p.id = p_post
      and (public.is_campus_admin() or
        (p.status = 'active' and public.can_view_campus_post(p.author_id, p.meta)
          and not exists (select 1 from public.campus_blocks b
            where b.blocker_id = auth.uid() and b.blocked_id::text = p.author_id)))
  );
$$;

drop policy if exists comments_read_own_or_admin on public.campus_comments;
create policy comments_read_own_or_admin on public.campus_comments for select to authenticated
  using (public.is_campus_admin() or
    (author_id = auth.uid()::text and public.campus_can_read_post(post_id)));

drop policy if exists posts_insert_auth on public.campus_posts;
create policy posts_insert_auth on public.campus_posts for insert to authenticated
  with check (author_id = auth.uid()::text);

drop policy if exists comments_insert_auth on public.campus_comments;
create policy comments_insert_auth on public.campus_comments for insert to authenticated
  with check (author_id = auth.uid()::text and public.campus_can_read_post(post_id));

-- PostgreSQL runs this trigger with the actual database role of the writer.
-- Privileged routines can maintain counters. Browser roles cannot set them.
create or replace function public.campus_owns_media(p_post uuid, p_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select split_part(p_path, '/', 1) = p_post::text and exists (
    select 1 from storage.objects
    where bucket_id = 'campus-private-media' and name = p_path and owner_id = auth.uid()::text
  );
$$;

create or replace function public.campus_validate_submission(p_content text, p_post boolean, p_id uuid, p_check_rate boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_uid text := auth.uid()::text;
  v_words jsonb;
  v_count int;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  if public.is_campus_admin() then return; end if;
  if nullif(btrim(p_content), '') is null then raise exception '内容不能为空'; end if;
  select value->'words' into v_words from public.campus_settings where key = 'sensitive_words';
  if exists (
    select 1 from jsonb_array_elements_text(case when jsonb_typeof(v_words) = 'array' then v_words else '[]' end) word
    where char_length(btrim(word)) between 1 and 32 and strpos(lower(p_content), lower(btrim(word))) > 0
  ) then raise exception '未通过校园内容规范检查'; end if;
  if not p_check_rate then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('campus-content:' || v_uid || ':' || p_post, 0));
  if p_post then
    if exists (select 1 from public.campus_posts where id = p_id and author_id = v_uid) then return; end if;
    select count(*) into v_count from public.campus_posts
      where author_id = v_uid and created_at > now() - interval '1 minute';
  else
    if exists (select 1 from public.campus_comments where id = p_id and author_id = v_uid) then return; end if;
    select count(*) into v_count from public.campus_comments
      where author_id = v_uid and created_at > now() - interval '1 minute';
  end if;
  if v_count >= (case when p_post then 10 else 20 end) then raise exception '发布过于频繁，请稍后再试'; end if;
end;
$$;

create or replace function public.campus_guard_post()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_profile public.campus_profiles;
  v_official boolean := false;
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  if new.media_urls is null then new.media_urls := '{}'; end if;

  if tg_op = 'INSERT' then
    perform public.campus_validate_submission(new.content, true, new.id, true);
    new.likes_count := 0;
    new.report_count := 0;
    new.created_at := now();
    if jsonb_typeof(new.meta) is distinct from 'object' then new.meta := '{}'; end if;
    select id, nickname, college, avatar_bg, entitlements
      into v_profile.id, v_profile.nickname, v_profile.college, v_profile.avatar_bg, v_profile.entitlements
      from public.campus_profiles where id = auth.uid();
    v_official := coalesce('official' = any(v_profile.entitlements), false);
    new.meta := new.meta - array['isOfficial','avatarUrl','equippedTitle','votedOptionId','joined','hugged','moderatorPinned'];
    if public.is_campus_admin() and new.meta->'pinned' = 'true' then
      new.meta := new.meta || '{"moderatorPinned":true}';
    end if;
    if not public.is_campus_admin() then
      new.status := 'active';
      if not coalesce(v_official, false) then new.meta := new.meta - 'pinned'; end if;
      new.author_name := coalesce(v_profile.nickname, '校园同学');
      new.college := coalesce(v_profile.college, '校园同学');
      new.avatar_bg := coalesce(v_profile.avatar_bg, '#007AFF');
      new.avatar_text := left(new.author_name, 1);
    end if;
    if not new.is_anonymous and (coalesce(v_official, false) or public.is_campus_admin()) then
      new.meta := new.meta || '{"isOfficial":true}';
    end if;
    if new.type = 'poll' then
      if jsonb_typeof(new.meta->'options') is distinct from 'array' then
        raise exception '投票选项无效';
      end if;
      if jsonb_array_length(new.meta->'options') not between 2 and 3 then
        raise exception '投票需要 2 至 3 个选项';
      end if;
      new.meta := jsonb_set(new.meta, '{options}', (
        select jsonb_agg(jsonb_build_object(
          'id', 'opt_' || i, 'label', left(btrim(coalesce(o->>'label', '')), 120), 'votes', 0
        ) order by i)
        from jsonb_array_elements(new.meta->'options') with ordinality as opts(o,i)
      ));
    end if;
    if new.type = 'carpool' then
      new.meta := new.meta || '{"totalSeats":4,"takenSeats":1}';
    elsif new.type = 'secret' then
      new.meta := new.meta || '{"hugs":0}';
    elsif new.type = 'market' then
      new.meta := new.meta || '{"sold":false}';
    elsif new.type = 'lost' then
      new.meta := new.meta || '{"resolved":false}';
    end if;
    if exists (
      select 1 from unnest(new.media_urls) item where
        case when item like 'private:%' then not public.campus_owns_media(new.id, substr(item, 9))
          else new.is_anonymous or coalesce(new.meta->>'visibility' = 'friends', false) end
    ) then raise exception '图片权限无效'; end if;
  elsif not public.is_campus_admin() then
    if new.meta is distinct from old.meta
      or new.report_count is distinct from old.report_count
      or new.status is distinct from old.status then
      raise exception '不能直接修改帖子互动数据';
    end if;
    if new.content is distinct from old.content then
      perform public.campus_validate_submission(new.content, true, new.id, false);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists campus_guard_post on public.campus_posts;
create trigger campus_guard_post before insert or update on public.campus_posts
  for each row execute function public.campus_guard_post();

create or replace function public.campus_guard_comment()
returns trigger language plpgsql set search_path = ''
as $$
begin
  perform public.campus_validate_submission(new.content, false, new.id, true);
  if not public.is_campus_admin() then
    new.author_name := coalesce(
      (select nickname from public.campus_profiles where id = auth.uid()), '校园同学');
  end if;
  return new;
end;
$$;
drop trigger if exists campus_guard_comment on public.campus_comments;
create trigger campus_guard_comment before insert on public.campus_comments
  for each row execute function public.campus_guard_comment();

create index if not exists campus_posts_author_recent on public.campus_posts(author_id, created_at desc);
create index if not exists campus_comments_author_recent on public.campus_comments(author_id, created_at desc);
create index if not exists campus_reports_reporter_recent on public.campus_reports(reporter_id, created_at desc);

revoke insert, update, delete on public.campus_posts, public.campus_comments from public, anon, authenticated;
grant insert (id,type,author_id,author_name,college,avatar_bg,avatar_text,is_anonymous,content,tags,media_urls,meta,status,likes_count)
  on public.campus_posts to authenticated;
grant update (content,tags,meta,status,report_count) on public.campus_posts to authenticated;
grant insert (id,post_id,author_id,author_name,is_anonymous,content) on public.campus_comments to authenticated;
grant delete on public.campus_posts, public.campus_comments to authenticated;

-- Deduplicate existing reports for enforcement without deleting audit rows.
alter table public.campus_reports add column if not exists counts_toward_review boolean not null default true;
with duplicates as (
  select id, row_number() over (partition by post_id, reporter_id order by created_at, id) as position
  from public.campus_reports
)
update public.campus_reports r set counts_toward_review = false
  from duplicates d where d.id = r.id and d.position > 1;

create unique index if not exists campus_reports_one_per_user on public.campus_reports(post_id, reporter_id)
  where counts_toward_review;
drop policy if exists reports_insert_any on public.campus_reports;
revoke insert on public.campus_reports from public, anon, authenticated;
create or replace function public.campus_submit_report(p_post uuid, p_reason text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not public.campus_can_read_post(p_post) then
    raise exception '无法举报该帖子';
  end if;
  if nullif(btrim(p_reason), '') is null then raise exception '请选择举报理由'; end if;
  perform pg_advisory_xact_lock(hashtextextended('campus-report:' || auth.uid(), 0));
  if exists (select 1 from public.campus_reports where post_id = p_post
    and reporter_id = auth.uid()::text and counts_toward_review) then return false; end if;
  if (select count(*) from public.campus_reports
      where reporter_id = auth.uid()::text and created_at > now() - interval '1 hour') >= 20 then
    raise exception '举报操作过于频繁，请稍后再试';
  end if;
  insert into public.campus_reports(post_id, reporter_id, reason)
    values (p_post, auth.uid()::text, left(btrim(p_reason), 300))
    on conflict (post_id, reporter_id) where counts_toward_review do nothing;
  return found;
end;
$$;

-- Keep contact information out of directory reads and restrict browser writes
-- to editable fields. Payment and moderation functions continue to own grants.
revoke select, insert, update, delete on public.campus_profiles from public, anon, authenticated;
grant select (id,nickname,college,avatar_bg,avatar_url,entitlements,equipped_title,
  ai_expires_at,bio,last_seen_at,created_at,updated_at) on public.campus_profiles to anon, authenticated;
grant update (last_seen_at) on public.campus_profiles to authenticated;

alter function public.guard_campus_profile_entitlements() security invoker;
create or replace function public.guard_campus_profile_entitlements()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user not in ('anon','authenticated') then return new; end if;
  if tg_op = 'INSERT' then
    new.entitlements := '{}';
    new.ai_expires_at := null;
    new.equipped_title := '';
  elsif new.equipped_title <> '' and not (new.equipped_title = any(old.entitlements)) then
    raise exception '该称号尚未解锁';
  end if;
  return new;
end;
$$;

create or replace function public.campus_my_profile()
returns setof public.campus_profiles language sql stable security definer set search_path = ''
as $$
  select * from public.campus_profiles where id = auth.uid();
$$;

create or replace function public.campus_save_profile(p_profile jsonb)
returns setof public.campus_profiles language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := coalesce(p_profile->>'equipped_title', '');
begin
  if v_uid is null then raise exception '请先登录'; end if;
  return query insert into public.campus_profiles as profile
    (id,email,nickname,college,avatar_bg,avatar_url,anon_alias,bio,last_seen_at,updated_at)
    values (v_uid, coalesce(auth.jwt()->>'email', ''), left(coalesce(nullif(btrim(p_profile->>'nickname'), ''), '校园同学'), 24),
      left(coalesce(p_profile->>'college', '子华×三彩同学'), 32),
      left(coalesce(p_profile->>'avatar_bg', '#007AFF'), 32), left(coalesce(p_profile->>'avatar_url', ''), 2048),
      left(coalesce(p_profile->>'anon_alias', '匿名同学'), 32), left(coalesce(p_profile->>'bio', ''), 80), now(), now())
    on conflict (id) do update set nickname = excluded.nickname, college = excluded.college, avatar_bg = excluded.avatar_bg,
      avatar_url = excluded.avatar_url, anon_alias = excluded.anon_alias, bio = excluded.bio, updated_at = now(),
      equipped_title = case when v_title = '' or v_title = any(profile.entitlements) then v_title else profile.equipped_title end
    returning profile.*;
end;
$$;

create or replace function public.campus_admin_profiles()
returns setof public.campus_profiles language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_campus_admin() then raise exception '无管理员权限' using errcode = '42501'; end if;
  return query select p.* from public.campus_profiles p order by p.created_at desc limit 300;
end;
$$;

create or replace function public.campus_admin_set_official(p_user uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_campus_admin() then raise exception '无管理员权限' using errcode = '42501'; end if;
  update public.campus_profiles
  set entitlements = case when p_enabled then array_append(array_remove(entitlements, 'official'), 'official')
                        else array_remove(entitlements, 'official') end,
      equipped_title = case when p_enabled then 'official' when equipped_title = 'official' then '' else equipped_title end,
      updated_at = now()
  where id = p_user;
  if not found then raise exception '用户不存在'; end if;
end;
$$;

create table if not exists public.campus_post_actions (
  post_id uuid not null references public.campus_posts(id) on delete cascade,
  uid uuid not null,
  action text not null check (action in ('like','vote','carpool','hug')),
  choice text not null default '',
  primary key (post_id, uid, action)
);
create table if not exists public.campus_comment_likes (
  comment_id uuid not null references public.campus_comments(id) on delete cascade,
  uid uuid not null,
  primary key (comment_id, uid)
);
alter table public.campus_post_actions enable row level security;
alter table public.campus_comment_likes enable row level security;
revoke all on public.campus_post_actions, public.campus_comment_likes from public, anon, authenticated;

create or replace function public.campus_admin_pin_post(p_post uuid, p_pinned boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_campus_admin() then raise exception '无管理员权限' using errcode = '42501'; end if;
  if p_pinned is null then raise exception '置顶状态无效'; end if;
  update public.campus_posts set meta = meta || jsonb_build_object('pinned',p_pinned,'moderatorPinned',p_pinned)
    where id = p_post;
  if not found then raise exception '帖子不存在'; end if;
end;
$$;

create or replace function public.campus_post_action(p_post uuid, p_action text, p_enabled boolean, p_choice text default '')
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_post public.campus_posts;
  v_changed boolean;
  v_state_key text;
begin
  if v_uid is null or p_enabled is null then raise exception '请先登录'; end if;
  select * into v_post from public.campus_posts where id = p_post for update;
  if not found or v_post.status <> 'active' or not public.campus_can_read_post(p_post) then
    raise exception '帖子不可见';
  end if;
  if p_action in ('toggle-sold','toggle-resolved') then
    if v_post.author_id <> v_uid::text
      or (p_action = 'toggle-sold' and v_post.type <> 'market')
      or (p_action = 'toggle-resolved' and v_post.type <> 'lost') then
      raise exception '仅发布者可更新该状态';
    end if;
    v_state_key := case when p_action = 'toggle-sold' then 'sold' else 'resolved' end;
    update public.campus_posts set meta = jsonb_set(meta, array[v_state_key], to_jsonb(p_enabled))
      where id = p_post;
    return jsonb_build_object('meta', jsonb_build_object(v_state_key, p_enabled));
  end if;

  case p_action
    when 'like' then null;
    when 'hug' then
      if v_post.type <> 'secret' then raise exception '该帖子不支持抱抱'; end if;
    when 'carpool' then
      if v_post.type <> 'carpool' or v_post.author_id = v_uid::text then raise exception '不能加入该拼车'; end if;
      if p_enabled and (v_post.meta->>'takenSeats')::int >= (v_post.meta->>'totalSeats')::int
        and not exists (select 1 from public.campus_post_actions where post_id = p_post and uid = v_uid and action = p_action) then
        raise exception '没有剩余座位';
      end if;
    when 'vote' then
      if v_post.type <> 'poll' or not p_enabled
        or not exists (select 1 from jsonb_array_elements(v_post.meta->'options') o where o->>'id' = p_choice)
      then raise exception '投票选项无效'; end if;
    else raise exception '不支持该操作';
  end case;

  if p_enabled then
    insert into public.campus_post_actions(post_id, uid, action, choice) values (p_post, v_uid, p_action, p_choice)
      on conflict do nothing;
  else
    delete from public.campus_post_actions where post_id = p_post and uid = v_uid and action = p_action;
  end if;
  v_changed := found;
  if v_changed then
    case p_action
      when 'like' then
        update public.campus_posts set likes_count = greatest(0, likes_count + case when p_enabled then 1 else -1 end)
          where id = p_post returning * into v_post;
      when 'hug' then
        update public.campus_posts set meta = jsonb_set(meta, '{hugs}',
          to_jsonb(greatest(0, coalesce((meta->>'hugs')::int, 0) + case when p_enabled then 1 else -1 end)))
          where id = p_post returning * into v_post;
      when 'carpool' then
        update public.campus_posts set meta = jsonb_set(meta, '{takenSeats}',
          to_jsonb(greatest(1, (meta->>'takenSeats')::int + case when p_enabled then 1 else -1 end)))
          where id = p_post returning * into v_post;
      when 'vote' then
        update public.campus_posts set meta = jsonb_set(meta, '{options}', (
          select jsonb_agg(case when o->>'id' = p_choice then o || jsonb_build_object('votes', coalesce((o->>'votes')::int,0) + 1)
            else o end order by i) from jsonb_array_elements(meta->'options') with ordinality as opts(o,i)
        )) where id = p_post returning * into v_post;
    end case;
  end if;
  case p_action
    when 'like' then
      return jsonb_build_object('likes', v_post.likes_count, 'liked', p_enabled);
    when 'hug' then
      return jsonb_build_object('meta', jsonb_build_object('hugs', v_post.meta->'hugs', 'hugged', p_enabled));
    when 'carpool' then
      return jsonb_build_object('meta', jsonb_build_object('takenSeats', v_post.meta->'takenSeats', 'joined', p_enabled));
    when 'vote' then
      return jsonb_build_object('meta', jsonb_build_object('options', v_post.meta->'options', 'votedOptionId', (
        select choice from public.campus_post_actions where post_id = p_post and uid = v_uid and action = 'vote'
      )));
  end case;
end;
$$;

create or replace function public.campus_set_comment_like(p_comment uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_post uuid;
begin
  if v_uid is null or p_enabled is null then raise exception '请先登录'; end if;
  select post_id into v_post from public.campus_comments where id = p_comment for update;
  if not found or not public.campus_can_read_post(v_post) then raise exception '评论不可见'; end if;
  if p_enabled then
    insert into public.campus_comment_likes values (p_comment, v_uid) on conflict do nothing;
  else
    delete from public.campus_comment_likes where comment_id = p_comment and uid = v_uid;
  end if;
  if found then
    update public.campus_comments set likes_count = greatest(0, likes_count + case when p_enabled then 1 else -1 end)
      where id = p_comment;
  end if;
end;
$$;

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

-- Storage RLS binds each image to a visible post and to its uploader.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('campus-private-media','campus-private-media',false,5242880,array['image/jpeg','image/png','image/webp'])
  on conflict (id) do nothing;
create or replace function public.campus_can_read_media(p_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.campus_posts p
    where p.id::text = split_part(p_path, '/', 1)
      and ('private:' || p_path) = any(p.media_urls) and public.campus_can_read_post(p.id));
$$;
drop policy if exists campus_private_media_insert on storage.objects;
create policy campus_private_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'campus-private-media'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$');
drop policy if exists campus_private_media_read on storage.objects;
create policy campus_private_media_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'campus-private-media' and public.campus_can_read_media(name));

revoke execute on function public.campus_can_read_post(uuid), public.campus_can_read_media(text), public.campus_feed() from public;
grant execute on function public.campus_can_read_post(uuid), public.campus_can_read_media(text), public.campus_feed() to anon, authenticated;
revoke execute on function public.campus_submit_report(uuid,text), public.campus_admin_profiles(),
  public.campus_admin_set_official(uuid,boolean), public.campus_post_action(uuid,text,boolean,text),
  public.campus_set_comment_like(uuid,boolean), public.campus_owns_media(uuid,text),
  public.campus_my_profile(), public.campus_save_profile(jsonb), public.campus_admin_pin_post(uuid,boolean),
  public.campus_validate_submission(text,boolean,uuid,boolean) from public, anon;
grant execute on function public.campus_submit_report(uuid,text), public.campus_admin_profiles(),
  public.campus_admin_set_official(uuid,boolean), public.campus_post_action(uuid,text,boolean,text),
  public.campus_set_comment_like(uuid,boolean), public.campus_owns_media(uuid,text),
  public.campus_my_profile(), public.campus_save_profile(jsonb), public.campus_admin_pin_post(uuid,boolean),
  public.campus_validate_submission(text,boolean,uuid,boolean) to authenticated;

commit;
