-- 纸飞机 · 禁言 / 封号和匿名帖实名溯源（只给管理员，且每次都留痕）。
-- 禁言字段加在资料表上，但不授权给 anon / authenticated 读写：别人查不到谁被禁言，本人只能通过 campus_my_mute() 看自己的。
begin;

alter table public.campus_profiles add column if not exists muted_until timestamptz;
alter table public.campus_profiles add column if not exists mute_reason text not null default '';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'campus_profiles_mute_reason_len') then
    alter table public.campus_profiles add constraint campus_profiles_mute_reason_len check (length(mute_reason) <= 80);
  end if;
end;
$$;

create schema if not exists campus_growth;
revoke all on schema campus_growth from public, anon, authenticated;

-- 管理员的处理记录：谁、什么时候、对哪条帖子 / 评论 / 哪个账号做了什么。只有管理员能读。
create table if not exists campus_growth.moderation_log (
  id bigint generated always as identity primary key,
  admin_id uuid not null,
  action text not null check (action in ('reveal', 'mute', 'unmute')),
  target_uid uuid,
  post_id uuid,
  comment_id uuid,
  hours integer,
  reason text not null default '' check (length(reason) <= 80),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists moderation_log_recent on campus_growth.moderation_log(id desc);
revoke all on all tables in schema campus_growth from public, anon, authenticated;

-- 只查自己：没有参数，传不进别人的 uid。
create or replace function public.campus_my_mute()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when p.muted_until > clock_timestamp() then jsonb_build_object(
      'muted', true, 'until', p.muted_until, 'reason', p.mute_reason,
      'banned', p.muted_until > clock_timestamp() + interval '5 years')
    else jsonb_build_object('muted', false) end
  from public.campus_profiles p where p.id = auth.uid()
$$;

-- 发帖、改帖、评论、私信入库前拦住被禁言的人。不能写成 security definer：那样 current_user 永远是函数所有者，判断恒为特权。
create or replace function public.campus_block_muted()
returns trigger language plpgsql set search_path = '' as $$
declare
  m jsonb;
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  if tg_op = 'UPDATE' then
    if new.content is not distinct from old.content
       and new.tags is not distinct from old.tags
       and (coalesce(new.meta, '{}'::jsonb) - array['options','hugs','takenSeats','sold','resolved'])
           is not distinct from (coalesce(old.meta, '{}'::jsonb) - array['options','hugs','takenSeats','sold','resolved']) then
      return new;
    end if;
  end if;
  m := public.campus_my_mute();
  if coalesce((m->>'muted')::boolean, false) and public.is_campus_admin() is not true then
    if (m->>'banned')::boolean then
      raise exception '这个账号已被停用，不能发帖、评论和私信' using errcode = '42501';
    end if;
    raise exception '你被禁言到%，原因：%',
      to_char((m->>'until')::timestamptz at time zone 'Asia/Shanghai', 'FMMM"月"FMDD"日" FMHH24"点"'),
      coalesce(nullif(m->>'reason', ''), '违反校园内容规范') using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists campus_block_muted_post on public.campus_posts;
create trigger campus_block_muted_post before insert or update of content, tags, meta on public.campus_posts
  for each row execute function public.campus_block_muted();
drop trigger if exists campus_block_muted_comment on public.campus_comments;
create trigger campus_block_muted_comment before insert or update of content on public.campus_comments
  for each row execute function public.campus_block_muted();
drop trigger if exists campus_block_muted_message on public.campus_messages;
create trigger campus_block_muted_message before insert on public.campus_messages
  for each row execute function public.campus_block_muted();

-- 管理员禁言：24 小时、7 天、封号（87600 小时 = 10 年），0 = 解除。原因最多 80 字。
create or replace function public.campus_admin_set_mute(p_uid uuid, p_hours integer, p_reason text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  admin_id uuid := auth.uid();
  until timestamptz;
  why text := left(btrim(coalesce(p_reason, '')), 80);
begin
  if admin_id is null or public.is_campus_admin() is not true then
    raise exception '无管理员权限' using errcode = '42501';
  end if;
  if p_hours is null or p_hours not in (0, 24, 168, 87600) then
    raise exception '禁言时长只能是 24 小时、7 天、封号或解除';
  end if;
  if p_uid = admin_id then raise exception '不能禁言自己'; end if;
  update public.campus_profiles
    set muted_until = case when p_hours = 0 then null else clock_timestamp() + make_interval(hours => p_hours) end,
        mute_reason = case when p_hours = 0 then '' else why end
    where id = p_uid
    returning muted_until into until;
  if not found then return jsonb_build_object('ok', false, 'state', 'not_found'); end if;
  insert into campus_growth.moderation_log(admin_id, action, target_uid, hours, reason)
    values (admin_id, case when p_hours = 0 then 'unmute' else 'mute' end, p_uid, p_hours, case when p_hours = 0 then '' else why end);
  return jsonb_build_object('ok', true, 'muted_until', until);
end;
$$;

-- 按帖子（或帖子下的某条评论）禁言作者：匿名的也能禁，后台不用先看到是谁。
create or replace function public.campus_admin_mute_author(p_post uuid, p_comment uuid, p_hours integer, p_reason text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  author text;
begin
  if auth.uid() is null or public.is_campus_admin() is not true then
    raise exception '无管理员权限' using errcode = '42501';
  end if;
  if p_comment is null then
    select author_id into author from public.campus_posts where id = p_post;
  else
    select author_id into author from public.campus_comments where id = p_comment and post_id = p_post;
  end if;
  if author is null or author !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'state', 'not_found');
  end if;
  return public.campus_admin_set_mute(author::uuid, p_hours, p_reason);
end;
$$;

-- 匿名帖 / 匿名评论实名溯源：先查管理员，再写一条记录，最后才返回作者。后台只在点按钮时调用，不批量拉。
create or replace function public.campus_admin_reveal_author(p_post uuid, p_comment uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  admin_id uuid := auth.uid();
  author text;
  who public.campus_profiles;
begin
  if admin_id is null or public.is_campus_admin() is not true then
    raise exception '无管理员权限' using errcode = '42501';
  end if;
  if p_comment is null then
    select author_id into author from public.campus_posts where id = p_post;
  else
    select author_id into author from public.campus_comments where id = p_comment and post_id = p_post;
  end if;
  if author is not null then select * into who from public.campus_profiles where id::text = author; end if;
  -- 查不到的帖子也记一行：留痕记的是「查过」，不只是「查到了」
  insert into campus_growth.moderation_log(admin_id, action, target_uid, post_id, comment_id)
    values (admin_id, 'reveal', who.id, p_post, p_comment);
  if author is null then return jsonb_build_object('ok', false, 'state', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'uid', author, 'nickname', coalesce(who.nickname, '已注销的账号'),
    'college', coalesce(who.college, ''), 'muted_until', case when who.muted_until > clock_timestamp() then who.muted_until end,
    'mute_reason', case when who.muted_until > clock_timestamp() then who.mute_reason else '' end);
end;
$$;

-- 处理记录，倒序翻页。
create or replace function public.campus_admin_moderation_log(p_before bigint default null, p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  lim integer := greatest(1, least(100, coalesce(p_limit, 30)));
  result jsonb;
begin
  if auth.uid() is null or public.is_campus_admin() is not true then
    raise exception '无管理员权限' using errcode = '42501';
  end if;
  with page as (
    select l.id, l.action, l.target_uid, l.post_id, l.comment_id, l.hours, l.reason, l.created_at,
      coalesce(a.nickname, '') as admin_name, coalesce(t.nickname, '') as target_name
    from campus_growth.moderation_log l
    left join public.campus_profiles a on a.id = l.admin_id
    left join public.campus_profiles t on t.id = l.target_uid
    where p_before is null or l.id < p_before
    order by l.id desc limit lim + 1
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (select * from page order by id desc limit lim) x), '[]'::jsonb),
    'has_more', (select count(*) > lim from page)) into result;
  return result;
end;
$$;

revoke execute on function public.campus_my_mute(), public.campus_block_muted(),
  public.campus_admin_set_mute(uuid, integer, text), public.campus_admin_mute_author(uuid, uuid, integer, text),
  public.campus_admin_reveal_author(uuid, uuid), public.campus_admin_moderation_log(bigint, integer)
  from public, anon, authenticated;
-- 触发器以发帖人的身份运行，需要能调用这两个（都只看自己）
grant execute on function public.campus_my_mute(), public.campus_block_muted() to authenticated;
grant execute on function public.campus_admin_set_mute(uuid, integer, text), public.campus_admin_mute_author(uuid, uuid, integer, text),
  public.campus_admin_reveal_author(uuid, uuid), public.campus_admin_moderation_log(bigint, integer) to authenticated;
commit;

-- 只读验证：
-- select has_column_privilege('authenticated','public.campus_profiles','muted_until','SELECT'); -- false
-- 普通账号执行 select public.campus_admin_reveal_author('<帖子 id>'); 应报 42501「无管理员权限」。
-- select count(*) from campus_growth.moderation_log; -- 每次溯源、禁言、解禁各一行
