-- 青柚校园墙（CampusWall）生产数据库建表脚本（含用户资料、帖子、评论、举报与图床）
create extension if not exists "pgcrypto";

-- 1. 真实用户资料表（与 Supabase Auth user.id 绑定）
create table if not exists public.campus_profiles (
  id uuid primary key,
  email text,
  nickname text not null default '校园同学',
  college text not null default '本校认证同学',
  avatar_bg text not null default '#007AFF',
  anon_alias text not null default '三教晚风 #409',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. 校园墙帖子主表
create table if not exists public.campus_posts (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('confess', 'secret', 'lost', 'market', 'carpool', 'poll', 'study')),
  author_id text not null,
  author_name text not null,
  college text not null default '本校同学',
  avatar_bg text not null default '#007AFF',
  avatar_text text not null default '校',
  is_anonymous boolean not null default false,
  content text not null check (char_length(content) between 1 and 800),
  tags text[] not null default '{}',
  media_urls text[] not null default '{}',
  meta jsonb not null default '{}'::jsonb,
  likes_count integer not null default 0,
  report_count integer not null default 0,
  status text not null default 'active' check (status in ('active', 'review', 'deleted')),
  created_at timestamptz not null default now()
);

create index if not exists idx_campus_posts_created on public.campus_posts (created_at desc) where status = 'active';
create index if not exists idx_campus_posts_type on public.campus_posts (type, created_at desc);

-- 3. 评论表
create table if not exists public.campus_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.campus_posts(id) on delete cascade,
  author_id text not null,
  author_name text not null,
  is_anonymous boolean not null default false,
  content text not null check (char_length(content) between 1 and 500),
  likes_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_campus_comments_post on public.campus_comments (post_id, created_at asc);

-- 4. 举报记录表（累计 >= 3 次自动折叠转审）
create table if not exists public.campus_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.campus_posts(id) on delete cascade,
  reporter_id text not null,
  reason text not null,
  created_at timestamptz not null default now()
);

create or replace function public.handle_campus_report()
returns trigger language plpgsql security definer as $$
begin
  update public.campus_posts
  set
    report_count = report_count + 1,
    status = case when report_count + 1 >= 3 then 'review' else status end
  where id = new.post_id;
  return new;
end;
$$;

drop trigger if exists trg_campus_report on public.campus_reports;
create trigger trg_campus_report
after insert on public.campus_reports
for each row execute function public.handle_campus_report();

-- 5. 表级权限与 RLS 行级安全策略
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.campus_profiles to anon, authenticated;
grant select, insert, update, delete on public.campus_posts to anon, authenticated;
grant select, insert, update, delete on public.campus_comments to anon, authenticated;
grant select, insert on public.campus_reports to anon, authenticated;

alter table public.campus_profiles enable row level security;
alter table public.campus_posts enable row level security;
alter table public.campus_comments enable row level security;
alter table public.campus_reports enable row level security;

drop policy if exists "profiles_read_all" on public.campus_profiles;
create policy "profiles_read_all" on public.campus_profiles for select using (true);
drop policy if exists "profiles_upsert_own" on public.campus_profiles;
create policy "profiles_upsert_own" on public.campus_profiles for insert with check (auth.uid() = id);
drop policy if exists "profiles_update_own" on public.campus_profiles;
create policy "profiles_update_own" on public.campus_profiles for update using (auth.uid() = id);

drop policy if exists "posts_read_active" on public.campus_posts;
create policy "posts_read_active" on public.campus_posts for select using (status = 'active');
drop policy if exists "posts_insert_auth" on public.campus_posts;
create policy "posts_insert_auth" on public.campus_posts for insert with check (auth.role() = 'authenticated');
drop policy if exists "posts_update_interaction" on public.campus_posts;
create policy "posts_update_interaction" on public.campus_posts for update using (status = 'active');
drop policy if exists "posts_delete_own" on public.campus_posts;
create policy "posts_delete_own" on public.campus_posts for delete using (auth.uid()::text = author_id);

drop policy if exists "comments_read_all" on public.campus_comments;
create policy "comments_read_all" on public.campus_comments for select using (true);
drop policy if exists "comments_insert_auth" on public.campus_comments;
create policy "comments_insert_auth" on public.campus_comments for insert with check (auth.role() = 'authenticated');

drop policy if exists "reports_insert_any" on public.campus_reports;
create policy "reports_insert_any" on public.campus_reports for insert with check (true);

-- 6. 校园实拍图片存储桶（最大 5MB，公开读取，登录用户上传）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('campus-media', 'campus-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "campus_media_public_read" on storage.objects;
create policy "campus_media_public_read" on storage.objects for select using (bucket_id = 'campus-media');
drop policy if exists "campus_media_auth_upload" on storage.objects;
create policy "campus_media_auth_upload" on storage.objects for insert with check (bucket_id = 'campus-media' and auth.role() = 'authenticated');

-- 7. 生产库保持纯净空态，不预置演示假帖子（演示数据仅用于官网 showcase 展示机）
