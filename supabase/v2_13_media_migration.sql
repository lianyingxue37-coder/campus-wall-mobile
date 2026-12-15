-- 纸飞机 · 发帖多图（最多 6 张）和私信发图。
-- 私信图片存在私有桶 campus-private-media 的 chat/<发送者 uid>/<uuid>.jpg，只有这条消息的发送者和接收者能读（签名地址）。
-- msg_type = 'image' 时 content 只能是发送者自己刚上传的这种路径，不能是外链（防钓鱼和追踪像素）。
begin;

-- 1. 发帖最多 6 张图。图片地址只在发帖时写入（没有 update 授权），所以只拦插入
create or replace function public.campus_limit_post_media()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  if coalesce(cardinality(new.media_urls), 0) > 6 then raise exception '一条动态最多 6 张图'; end if;
  if exists (select 1 from unnest(new.media_urls) u where u is null or length(u) > 2048) then
    raise exception '图片地址无效';
  end if;
  if (select count(distinct u) from unnest(new.media_urls) u) <> coalesce(cardinality(new.media_urls), 0) then
    raise exception '同一张图不能放两次';
  end if;
  return new;
end;
$$;
drop trigger if exists campus_limit_post_media on public.campus_posts;
create trigger campus_limit_post_media before insert on public.campus_posts
  for each row execute function public.campus_limit_post_media();

-- 2. 私信可以发图
alter table public.campus_messages drop constraint if exists campus_messages_msg_type_check;
alter table public.campus_messages add constraint campus_messages_msg_type_check
  check (msg_type in ('text', 'poke', 'post_share', 'game_invite', 'image'));

create or replace function public.campus_chat_image_path_ok(p_path text, p_sender uuid)
returns boolean language sql immutable set search_path = '' as $$
  select p_path ~ ('^chat/' || p_sender::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$')
$$;

-- 发图消息：内容必须是发送者自己上传、而且已经存在的那张图
create or replace function public.campus_guard_chat_image()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.msg_type <> 'image' then return new; end if;
  if not public.campus_chat_image_path_ok(new.content, new.sender_id) or not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'campus-private-media' and o.name = new.content and o.owner_id = new.sender_id::text
  ) then
    raise exception '图片无效，请重新选择后再发' using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists campus_guard_chat_image on public.campus_messages;
create trigger campus_guard_chat_image before insert on public.campus_messages
  for each row execute function public.campus_guard_chat_image();

-- 上传：只能传到 chat/<自己的 uid>/ 下面
drop policy if exists campus_chat_media_insert on storage.objects;
create policy campus_chat_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'campus-private-media' and public.campus_chat_image_path_ok(name, auth.uid()));

-- 读取：帖子图照旧；私信图只给这条消息的两个人（上传者在消息发出前也能读自己的图，方便重发时预览）
create or replace function public.campus_can_read_media(p_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case when p_path like 'chat/%' then
    auth.uid() is not null and (
      public.campus_chat_image_path_ok(p_path, auth.uid())
      or exists (select 1 from public.campus_messages m
        where m.msg_type = 'image' and m.content = p_path
          and (m.sender_id = auth.uid() or m.receiver_id = auth.uid())))
  else exists (select 1 from public.campus_posts p
    where p.id::text = split_part(p_path, '/', 1)
      and ('private:' || p_path) = any(p.media_urls) and public.campus_can_read_post(p.id))
  end;
$$;

revoke execute on function public.campus_limit_post_media(), public.campus_guard_chat_image() from public, anon, authenticated;
revoke execute on function public.campus_chat_image_path_ok(text, uuid) from public;
grant execute on function public.campus_chat_image_path_ok(text, uuid) to anon, authenticated;
revoke execute on function public.campus_can_read_media(text) from public;
grant execute on function public.campus_can_read_media(text) to anon, authenticated;
commit;
