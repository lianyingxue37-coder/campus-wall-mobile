-- 纸飞机校园墙（子华 × 三彩）v2.6 自定义头像与权益称号系统迁移脚本
-- 仅用于 campus-wall-tokyo (aqwzuowsamushbyqclnx)

-- 1. 扩展用户资料表：自定义头像 URL + 权益称号列表 + 当前装配称号
alter table public.campus_profiles
  add column if not exists avatar_url text not null default '';

alter table public.campus_profiles
  add column if not exists entitlements text[] not null default '{}'::text[];

alter table public.campus_profiles
  add column if not exists equipped_title text not null default '';

-- 2. 服务端防篡改触发器：普通用户绝不可自行解锁权益，仅可装配自己已拥有的称号；管理员可自由授予/收回
create or replace function public.guard_campus_profile_entitlements()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_admin boolean := false;
begin
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    is_admin := true;
  else
    is_admin := public.is_campus_admin();
  end if;

  if not is_admin then
    if tg_op = 'INSERT' then
      new.entitlements := '{}'::text[];
      new.equipped_title := '';
    elsif tg_op = 'UPDATE' then
      -- 保留服务端已有权益，禁止前端越权修改
      new.entitlements := coalesce(old.entitlements, '{}'::text[]);
      -- 仅允许装配自己已解锁的称号，或卸下为空字符串
      if coalesce(new.equipped_title, '') <> ''
         and not (new.equipped_title = any(coalesce(old.entitlements, '{}'::text[]))) then
        new.equipped_title := '';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_profile_entitlements on public.campus_profiles;
create trigger trg_guard_profile_entitlements
before insert or update on public.campus_profiles
for each row execute function public.guard_campus_profile_entitlements();

-- 3. 允许超级管理员在运营后台更新任意用户的权益与称号
drop policy if exists "profiles_admin_update" on public.campus_profiles;
create policy "profiles_admin_update" on public.campus_profiles
  for update using (public.is_campus_admin());

-- 4. 立即向开发者官方主账户发放「official（官方认证蓝标）」权益并自动装配
update public.campus_profiles
set
  entitlements = case
    when 'official' = any(coalesce(entitlements, '{}'::text[])) then entitlements
    else array_append(coalesce(entitlements, '{}'::text[]), 'official')
  end,
  equipped_title = 'official',
  updated_at = now()
where lower(coalesce(email, '')) in ('lianyingxue37@gmail.com', '18530993088')
   or id = 'fafc1566-10a5-4e1b-bc35-d087e77d1f44'::uuid;
