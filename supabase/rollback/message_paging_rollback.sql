-- 回退新接口，不改变已读状态和聊天记录。
begin;
drop function if exists public.campus_mark_read_through(uuid,uuid);
drop function if exists public.campus_message_page(uuid,int,timestamptz,uuid);
drop function if exists public.campus_inbox_page(int,timestamptz,uuid);
drop index if exists public.campus_messages_unread_by_peer;
drop index if exists public.campus_messages_outgoing_cursor;
drop index if exists public.campus_messages_incoming_cursor;
commit;
