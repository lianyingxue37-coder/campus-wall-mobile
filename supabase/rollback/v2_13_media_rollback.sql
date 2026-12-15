-- 撤回多图上限和私信发图。已经发出的图片消息和图片文件都保留：类型约束用 not valid 重新加，不检查旧行。
begin;
drop trigger if exists campus_limit_post_media on public.campus_posts;
drop trigger if exists campus_guard_chat_image on public.campus_messages;
drop policy if exists campus_chat_media_insert on storage.objects;
alter table public.campus_messages drop constraint if exists campus_messages_msg_type_check;
alter table public.campus_messages add constraint campus_messages_msg_type_check
  check (msg_type in ('text', 'poke', 'post_share', 'game_invite')) not valid;
-- 读取规则回到只认帖子图（与 community_integrity_migration.sql 相同）
create or replace function public.campus_can_read_media(p_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.campus_posts p
    where p.id::text = split_part(p_path, '/', 1)
      and ('private:' || p_path) = any(p.media_urls) and public.campus_can_read_post(p.id));
$$;
drop function if exists public.campus_limit_post_media(), public.campus_guard_chat_image(), public.campus_chat_image_path_ok(text, uuid);
commit;
