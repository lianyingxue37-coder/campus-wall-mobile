-- 仅回退发布时的新输入。已发布的限时投票必须继续遵守截止时间，避免回滚导致已关投票重开。
begin;
drop trigger if exists campus_post_activity on public.campus_posts;
drop function if exists public.campus_post_activity();
do $$
begin
  if not exists (select 1 from public.campus_posts where poll_ends_at is not null) then
    drop trigger if exists campus_check_poll_deadline on public.campus_post_actions;
    drop function if exists public.campus_check_poll_deadline();
  end if;
end;
$$;
commit;
