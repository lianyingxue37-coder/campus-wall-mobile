-- 青柚校园墙 · 管理后台与冷启动运营扩展 SQL（安全 RLS 管理员鉴权 + 实时公告配置）

-- 1. 管理员白名单表（仅白名单邮箱登录后拥有全站审核/删帖/冷启动运营/公告权限）
create table if not exists public.campus_admins (
  email text primary key,
  role text not null default 'super_admin',
  created_at timestamptz not null default now()
);

-- 预置开发者主邮箱为超级管理员（首次在后台用该邮箱注册并设置密码即可立即接管）
insert into public.campus_admins (email, role)
values ('lianyingxue37@gmail.com', 'super_admin')
on conflict (email) do nothing;

-- 2. 校园全局运营配置表（如顶部实时公告、校园名称等）
create table if not exists public.campus_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.campus_settings (key, value)
values ('announcement', '{"enabled": false, "tag": "官方公告", "text": ""}'::jsonb)
on conflict (key) do nothing;

-- 3. 管理员判断辅助函数（基于 Supabase Auth JWT 中的真实登录邮箱）
create or replace function public.is_campus_admin()
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.campus_admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- 4. 授予表级权限 + 配置严格 RLS 策略
grant select on public.campus_admins to authenticated;
grant select, insert, update on public.campus_settings to anon, authenticated;

alter table public.campus_admins enable row level security;
alter table public.campus_settings enable row level security;

drop policy if exists "admins_read_self" on public.campus_admins;
create policy "admins_read_self" on public.campus_admins
  for select using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists "settings_read_all" on public.campus_settings;
create policy "settings_read_all" on public.campus_settings
  for select using (true);

drop policy if exists "settings_admin_write" on public.campus_settings;
create policy "settings_admin_write" on public.campus_settings
  for all using (public.is_campus_admin()) with check (public.is_campus_admin());

-- 管理员对帖子/评论/举报/用户拥有完整管理权限
drop policy if exists "posts_admin_all" on public.campus_posts;
create policy "posts_admin_all" on public.campus_posts
  for all using (public.is_campus_admin()) with check (public.is_campus_admin());

drop policy if exists "comments_admin_delete" on public.campus_comments;
create policy "comments_admin_delete" on public.campus_comments
  for delete using (public.is_campus_admin());

drop policy if exists "reports_admin_all" on public.campus_reports;
create policy "reports_admin_all" on public.campus_reports
  for all using (public.is_campus_admin()) with check (public.is_campus_admin());
