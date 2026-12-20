-- 回到 v2.13 的禁言规则：只在改正文时拦（话题和显示字段不拦）。可以重复执行。
begin;
create or replace function public.campus_block_muted()
returns trigger language plpgsql set search_path = '' as $$
declare
  m jsonb;
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  if tg_op = 'UPDATE' then
    if new.content is not distinct from old.content then return new; end if;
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
create trigger campus_block_muted_post before insert or update of content on public.campus_posts
  for each row execute function public.campus_block_muted();

commit;
