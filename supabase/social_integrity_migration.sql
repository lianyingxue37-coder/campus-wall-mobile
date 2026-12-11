begin;

create or replace function public.campus_set_block(p_user uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or p_user is null or p_user = auth.uid() or p_enabled is null then
    raise exception '无效的拉黑操作';
  end if;
  if p_enabled then
    insert into public.campus_blocks(blocker_id, blocked_id) values (auth.uid(), p_user) on conflict do nothing;
  else
    delete from public.campus_blocks where blocker_id = auth.uid() and blocked_id = p_user;
  end if;
end;
$$;

create or replace function public.campus_social_contact_allowed(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and p_user is not null and not exists (
    select 1 from public.campus_blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = p_user)
      or (b.blocker_id = p_user and b.blocked_id = auth.uid())
  );
$$;

revoke insert, update on public.campus_friendships from public, anon, authenticated;
create or replace function public.campus_request_friend(p_user uuid, p_remark text default '')
returns public.campus_friendships language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.campus_friendships;
begin
  if p_user is null or p_user = v_uid or not public.campus_social_contact_allowed(p_user) then
    raise exception '无法发起好友申请';
  end if;
  if not exists (select 1 from public.campus_profiles where id = p_user) then raise exception '用户不存在'; end if;
  -- Opposite requests serialize on the same pair, including an empty result.
  perform pg_advisory_xact_lock(hashtextextended(least(v_uid,p_user)::text || greatest(v_uid,p_user)::text, 0));
  select * into v_row from public.campus_friendships
    where (requester_id = v_uid and addressee_id = p_user) or (requester_id = p_user and addressee_id = v_uid)
    order by case status when 'accepted' then 0 when 'pending' then 1 else 2 end, created_at, id
    limit 1 for update;

  if not found then
    insert into public.campus_friendships(requester_id,addressee_id,remark)
      values(v_uid,p_user,left(btrim(coalesce(p_remark,'')),60)) returning * into v_row;
  elsif v_row.status = 'pending' and v_row.addressee_id = v_uid then
    update public.campus_friendships set status = 'accepted', updated_at = now()
      where id = v_row.id returning * into v_row;
  elsif v_row.status = 'rejected' then
    update public.campus_friendships set requester_id = v_uid, addressee_id = p_user, status = 'pending',
      remark = left(btrim(coalesce(p_remark,'')),60), updated_at = now()
      where id = v_row.id and not exists (
        select 1 from public.campus_friendships f where f.requester_id = v_uid and f.addressee_id = p_user and f.id <> v_row.id
      ) returning * into v_row;
    if not found then
      update public.campus_friendships set status = 'pending', remark = left(btrim(coalesce(p_remark,'')),60), updated_at = now()
        where requester_id = v_uid and addressee_id = p_user returning * into v_row;
    end if;
  end if;
  return v_row;
end;
$$;

create or replace function public.campus_respond_friend(p_id uuid, p_accept boolean)
returns public.campus_friendships language plpgsql security definer set search_path = ''
as $$
declare
  v_row public.campus_friendships;
  v_status text := case when p_accept then 'accepted' else 'rejected' end;
begin
  if p_accept is null then raise exception '请选择是否同意'; end if;
  select * into v_row from public.campus_friendships
    where id = p_id and addressee_id = auth.uid() for update;
  if not found or not public.campus_social_contact_allowed(v_row.requester_id) then
    raise exception '无法处理该好友申请';
  end if;
  if v_row.status = v_status then return v_row; end if;
  if v_row.status <> 'pending' then raise exception '好友申请已处理'; end if;
  update public.campus_friendships set status = v_status, updated_at = now()
    where id = p_id returning * into v_row;
  return v_row;
end;
$$;

revoke insert, update on public.campus_messages from public, anon, authenticated;
grant insert (id,sender_id,receiver_id,content,msg_type,context_badge,post_id) on public.campus_messages to authenticated;
grant update (is_read) on public.campus_messages to authenticated;
drop policy if exists messages_insert_sender on public.campus_messages;
create policy messages_insert_sender on public.campus_messages for insert to authenticated
  with check (auth.uid() = sender_id and sender_id <> receiver_id
    and public.campus_social_contact_allowed(receiver_id));
drop policy if exists messages_update_read_receiver on public.campus_messages;
create policy messages_update_read_receiver on public.campus_messages for update to authenticated
  using (auth.uid() = receiver_id) with check (auth.uid() = receiver_id and is_read);

revoke execute on function public.campus_set_block(uuid,boolean), public.campus_request_friend(uuid,text),
  public.campus_respond_friend(uuid,boolean), public.campus_social_contact_allowed(uuid) from public, anon;
grant execute on function public.campus_set_block(uuid,boolean), public.campus_request_friend(uuid,text),
  public.campus_respond_friend(uuid,boolean), public.campus_social_contact_allowed(uuid) to authenticated;

commit;
