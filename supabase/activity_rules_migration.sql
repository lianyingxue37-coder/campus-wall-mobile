-- 依赖 community_integrity_migration.sql。不改历史活动，不从「剩 3 天」等文本推测截止时间。
begin;
alter table public.campus_posts add column if not exists poll_ends_at timestamptz;

-- 同一事件的 BEFORE 触发器按名称排序。campus_guard_post 先完成发布校验并重置互动计数。
-- capacity、initialSeats 是新输入。totalSeats、takenSeats 仍只作服务端输出。
create or replace function public.campus_post_activity()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_kind text;
  v_capacity int := 4;
  v_initial int := 1;
  v_end text;
begin
  if new.type = 'carpool' then
    v_kind := coalesce(nullif(btrim(new.meta->>'carpoolKind'),''),'拼车出行');
    if v_kind not in ('拼车出行','运动搭子') then raise exception '活动类型无效'; end if;
    if new.meta ? 'capacity' then
      if jsonb_typeof(new.meta->'capacity') <> 'number' or new.meta->>'capacity' !~ '^[0-9]{1,3}$' then
        raise exception '人数上限应为整数';
      end if;
      v_capacity := (new.meta->>'capacity')::int;
    end if;
    if new.meta ? 'initialSeats' then
      if jsonb_typeof(new.meta->'initialSeats') <> 'number' or new.meta->>'initialSeats' !~ '^[0-9]{1,3}$' then
        raise exception '初始人数应为整数';
      end if;
      v_initial := (new.meta->>'initialSeats')::int;
    end if;
    if v_capacity not between 2 and 100 then raise exception '活动人数上限应为 2 至 100 人'; end if;
    if v_initial not between 1 and v_capacity then raise exception '初始人数必须包含发起人且不能超过上限'; end if;
    new.meta := (new.meta - 'capacity') || jsonb_build_object(
      'carpoolKind',v_kind,'totalSeats',v_capacity,'initialSeats',v_initial,'takenSeats',v_initial);
  elsif new.type = 'poll' and new.meta->>'endsAt' is not null then
    -- 只有显式提交了带时区的绝对时间才启用限时投票。
    v_end := new.meta->>'endsAt';
    if v_end !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$' then
      raise exception '投票截止时间须包含时区';
    end if;
    new.poll_ends_at := v_end::timestamptz;
    if new.poll_ends_at <= clock_timestamp() then raise exception '投票截止时间已过'; end if;
    new.meta := (new.meta - 'endsIn') || jsonb_build_object('endsAt',new.poll_ends_at);
  end if;
  return new;
end;
$$;

drop trigger if exists campus_post_activity on public.campus_posts;
create trigger campus_post_activity before insert on public.campus_posts
  for each row when (new.type in ('carpool','poll')) execute function public.campus_post_activity();

-- campus_post_action 已持有原帖行锁。AFTER INSERT 只检查实际新增票，重复请求沿用原票。
-- 用当前时刻而不是事务起点，等锁期间到期的请求同样拒绝，异常回滚本次插入。
create or replace function public.campus_check_poll_deadline()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if exists (select 1 from public.campus_posts where id = new.post_id and poll_ends_at <= clock_timestamp()) then
    raise exception '投票已截止';
  end if;
  return null;
end;
$$;

drop trigger if exists campus_check_poll_deadline on public.campus_post_actions;
create trigger campus_check_poll_deadline after insert on public.campus_post_actions
  for each row when (new.action = 'vote') execute function public.campus_check_poll_deadline();

revoke execute on function public.campus_post_activity(), public.campus_check_poll_deadline()
  from public, anon, authenticated;
commit;
