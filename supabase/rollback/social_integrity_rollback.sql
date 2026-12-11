-- 回退 social_integrity_migration.sql，把好友申请和私信的写入权限恢复到 v2.12.3。
-- 先运行本文件，再运行 community_integrity_rollback.sql；运行前先在后台关掉强制更新。
-- 拉黑相关的函数保留，旧版客户端不调用它们；回退后私信不再检查拉黑关系。

begin;

grant select, insert, update, delete on public.campus_friendships to authenticated;
grant select, insert, update, delete on public.campus_messages to authenticated;

drop policy if exists messages_insert_sender on public.campus_messages;
create policy messages_insert_sender on public.campus_messages
  for insert with check (auth.uid() = sender_id and sender_id <> receiver_id);
drop policy if exists messages_update_read_receiver on public.campus_messages;
create policy messages_update_read_receiver on public.campus_messages
  for update using (auth.uid() = receiver_id);

commit;
