-- 青柚校园墙（CampusWall Mobile）最小生产后端建表 SQL
-- 直接粘贴至 Supabase Dashboard -> SQL Editor 执行即可

create extension if not exists "pgcrypto";

-- 1. 校园墙帖子主表（支持 7 种结构化形态）
create table if not exists public.campus_posts (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('confess', 'secret', 'lost', 'market', 'carpool', 'poll', 'study')),
  author_id text not null,
  author_name text not null,
  college text not null default '已认证校园用户',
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

-- 2. 评论表
create table if not exists public.campus_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.campus_posts(id) on delete cascade,
  author_id text not null,
  author_name text not null,
  is_anonymous boolean not null default false,
  content text not null check (char_length(content) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_campus_comments_post on public.campus_comments (post_id, created_at asc);

-- 3. 举报记录表（累计 >= 3 次自动折叠转人工审核）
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

-- 4. 行级安全策略（RLS：公开只读 active 帖子，允许发帖/评论/举报；生产启用强制登录时可将 anon 改为 authenticated）
alter table public.campus_posts enable row level security;
alter table public.campus_comments enable row level security;
alter table public.campus_reports enable row level security;

drop policy if exists "posts_read_active" on public.campus_posts;
create policy "posts_read_active" on public.campus_posts for select using (status = 'active');

drop policy if exists "posts_insert_any" on public.campus_posts;
create policy "posts_insert_any" on public.campus_posts for insert with check (true);

drop policy if exists "posts_update_interaction" on public.campus_posts;
create policy "posts_update_interaction" on public.campus_posts for update using (status = 'active');

drop policy if exists "comments_read_all" on public.campus_comments;
create policy "comments_read_all" on public.campus_comments for select using (true);

drop policy if exists "comments_insert_any" on public.campus_comments;
create policy "comments_insert_any" on public.campus_comments for insert with check (true);

drop policy if exists "reports_insert_any" on public.campus_reports;
create policy "reports_insert_any" on public.campus_reports for insert with check (true);

-- 5. 校园实拍图片存储桶（最大 5MB，公开读取）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('campus-media', 'campus-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "campus_media_public_read" on storage.objects;
create policy "campus_media_public_read" on storage.objects for select using (bucket_id = 'campus-media');

drop policy if exists "campus_media_upload" on storage.objects;
create policy "campus_media_upload" on storage.objects for insert with check (bucket_id = 'campus-media');
