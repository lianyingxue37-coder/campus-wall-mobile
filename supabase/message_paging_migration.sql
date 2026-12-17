-- 依赖 friends_migration、community_integrity_migration 和 social_integrity_migration。
-- 保持原表 RLS 和客户端权限不变，RPC 按调用者身份查询，屏蔽范围与客户端“我的黑名单”一致。
begin;

create index if not exists campus_messages_incoming_cursor
  on public.campus_messages(receiver_id,sender_id,created_at desc,id desc);
create index if not exists campus_messages_outgoing_cursor
  on public.campus_messages(sender_id,receiver_id,created_at desc,id desc);
create index if not exists campus_messages_unread_by_peer
  on public.campus_messages(receiver_id,sender_id) where not is_read;

create or replace function public.campus_inbox_page(
  p_limit int default 30, p_before_at timestamptz default null, p_before_id uuid default null
) returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  if p_limit is null or p_limit not between 1 and 100 or (p_before_at is null) <> (p_before_id is null) then
    raise exception '分页参数无效';
  end if;

  -- 每个方向只取每人的最新索引项。合并成一条会话后才应用游标，防止上一页的旧消息再出现。
  with directions as (
    (select distinct on (sender_id) sender_id as peer_id, created_at, id
      from public.campus_messages where receiver_id = v_uid
      order by sender_id,created_at desc,id desc)
    union all
    (select distinct on (receiver_id) receiver_id as peer_id, created_at, id
      from public.campus_messages where sender_id = v_uid
      order by receiver_id,created_at desc,id desc)
  ), latest as (
    select distinct on (peer_id) peer_id, created_at, id from directions
    order by peer_id,created_at desc,id desc
  ), unread as (
    select sender_id as peer_id, count(*) as n from public.campus_messages
    where receiver_id = v_uid and not is_read
    group by sender_id
  ), inbox as materialized (
    select l.*, coalesce(u.n,0) as n from latest l left join unread u using (peer_id)
    where not exists (select 1 from public.campus_blocks b where b.blocker_id = v_uid and b.blocked_id = l.peer_id)
  ), candidates as materialized (
    select * from inbox
    where p_before_at is null or (created_at,id) < (p_before_at,p_before_id)
    order by created_at desc,id desc limit p_limit + 1
  ), page as (
    select * from candidates order by created_at desc,id desc limit p_limit
  )
  select jsonb_build_object(
    'unread_total', (select coalesce(sum(n),0) from inbox),
    'has_more', (select count(*) > p_limit from candidates),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'peer_id', p.peer_id, 'unread_count', p.n, 'last_message', to_jsonb(m)
      ) order by p.created_at desc,p.id desc)
      from page p join public.campus_messages m on m.id = p.id
    ),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

create or replace function public.campus_message_page(
  p_peer uuid, p_limit int default 40, p_before_at timestamptz default null, p_before_id uuid default null
) returns setof public.campus_messages language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception '请先登录'; end if;
  if p_peer is null or p_peer = v_uid then raise exception '会话无效'; end if;
  if p_limit is null or p_limit not between 1 and 100 or (p_before_at is null) <> (p_before_id is null) then
    raise exception '分页参数无效';
  end if;
  if exists (select 1 from public.campus_blocks where blocker_id = v_uid and blocked_id = p_peer) then return; end if;
  return query
    select m.* from public.campus_messages m
    where ((m.sender_id = p_peer and m.receiver_id = v_uid) or (m.sender_id = v_uid and m.receiver_id = p_peer))
      and (p_before_at is null or (m.created_at,m.id) < (p_before_at,p_before_id))
    order by m.created_at desc,m.id desc limit p_limit;
end;
$$;

-- 使用已展示的消息 ID 作边界，避免用户打开会话期间新到的消息一并变成已读。
create or replace function public.campus_mark_read_through(p_peer uuid,p_message uuid)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_at timestamptz;
  v_count int;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  if p_peer is null or p_peer = v_uid or exists (
    select 1 from public.campus_blocks where blocker_id = v_uid and blocked_id = p_peer
  ) then raise exception '会话无效'; end if;
  select created_at into v_at from public.campus_messages
    where id = p_message and ((sender_id = p_peer and receiver_id = v_uid)
      or (sender_id = v_uid and receiver_id = p_peer));
  if not found then raise exception '消息不可用'; end if;
  update public.campus_messages set is_read = true
    where sender_id = p_peer and receiver_id = v_uid and not is_read and (created_at,id) <= (v_at,p_message);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.campus_inbox_page(int,timestamptz,uuid),
  public.campus_message_page(uuid,int,timestamptz,uuid), public.campus_mark_read_through(uuid,uuid) from public, anon;
grant execute on function public.campus_inbox_page(int,timestamptz,uuid),
  public.campus_message_page(uuid,int,timestamptz,uuid), public.campus_mark_read_through(uuid,uuid) to authenticated;
commit;
