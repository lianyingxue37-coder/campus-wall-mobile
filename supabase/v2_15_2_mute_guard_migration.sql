-- v2.15.2 增量：被禁言的人也不能改自己帖子的话题和显示字段（原来只拦正文）。
-- 线上已经执行过 v2_13_moderation 的库执行这一份；新库直接执行 v2_13_moderation（已含同样的规则）。
-- 投票、抱抱、拼车人数、已出、已解决这些计数和状态不拦（它们走服务端函数）。可以重复执行。
-- 回退：supabase/rollback/v2_15_2_mute_guard_rollback.sql
begin;
do $$
begin
  if to_regprocedure('public.campus_my_mute()') is null then
    raise exception '请先执行 v2_13_moderation_migration';
  end if;
end;
$$;

-- 不能写成 security definer：那样 current_user 永远是函数所有者，判断恒为特权。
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

commit;
