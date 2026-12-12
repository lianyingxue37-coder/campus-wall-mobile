-- v2.12.9 · 蓝色大肥鱼「角色扮演」：月卡（30 天及以上的套餐）专属
-- - 订单变成「已付款」时，按订单天数顺延角色扮演的有效期（和订阅到期时间一样叠加）。
--   不改现有的付款函数：管理员核单、爱发电自动到账都会把订单改成 paid，由触发器统一处理。
-- - 前端和 /api/ai/chat 都用 campus_ai_roleplay_status() 查自己能不能用；表本身不对用户开放读写。
-- - 订阅被管理员撤销（ai_expires_at 清空或已过期）时，角色扮演同时失效。官方账号始终可用。
-- 可重复执行。回滚见 v2_12_9_roleplay_rollback.sql。
begin;

create table if not exists public.campus_ai_roleplay (
  uid uuid primary key,
  until timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.campus_ai_roleplay enable row level security;
revoke all on public.campus_ai_roleplay from public, anon, authenticated;

create or replace function public.campus_ai_roleplay_on_paid()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' and coalesce(new.days, 0) >= 30 then
    insert into public.campus_ai_roleplay as r (uid, until)
    values (new.uid, now() + make_interval(days => new.days))
    on conflict (uid) do update
      set until = greatest(r.until, now()) + make_interval(days => new.days),
          updated_at = now();
  end if;
  return new;
end;
$$;
revoke execute on function public.campus_ai_roleplay_on_paid() from public, anon, authenticated;

drop trigger if exists campus_ai_roleplay_on_paid on public.campus_pay_orders;
create trigger campus_ai_roleplay_on_paid
  after update of status on public.campus_pay_orders
  for each row execute function public.campus_ai_roleplay_on_paid();

create or replace function public.campus_ai_roleplay_status()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_until timestamptz;
  v_sub_until timestamptz;
  v_official boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('allowed', false, 'until', null, 'reason', 'auth_required');
  end if;
  select ai_expires_at, ('official' = any(coalesce(entitlements, '{}'::text[])))
    into v_sub_until, v_official
    from public.campus_profiles where id = v_uid;
  select until into v_until from public.campus_ai_roleplay where uid = v_uid;
  if coalesce(v_official, false) then
    return jsonb_build_object('allowed', true, 'until', null, 'reason', 'official');
  end if;
  if v_until is not null and v_until > now() and v_sub_until is not null and v_sub_until > now() then
    return jsonb_build_object('allowed', true, 'until', least(v_until, v_sub_until), 'reason', 'month_card');
  end if;
  return jsonb_build_object('allowed', false, 'until', null,
    'reason', case when v_until is not null and v_until <= now() then 'expired' else 'need_month_card' end);
end;
$$;
revoke execute on function public.campus_ai_roleplay_status() from public, anon;
grant execute on function public.campus_ai_roleplay_status() to authenticated;

-- 上线前已经付过月卡、订阅还在有效期内的同学：从最近一次月卡付款时间起算
insert into public.campus_ai_roleplay (uid, until)
select o.uid, max(o.decided_at + make_interval(days => o.days))
from public.campus_pay_orders o
where o.status = 'paid' and coalesce(o.days, 0) >= 30 and o.decided_at is not null
group by o.uid
having max(o.decided_at + make_interval(days => o.days)) > now()
on conflict (uid) do nothing;

commit;

-- 执行后核对（只读）：
-- select tgname from pg_trigger where tgname = 'campus_ai_roleplay_on_paid';
-- select count(*) from public.campus_ai_roleplay;
