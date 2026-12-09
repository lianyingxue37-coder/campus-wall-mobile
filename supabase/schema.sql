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

-- 7. 初始欢迎与精选校园墙种子数据（仅当表为空时插入）
do $$
begin
  if not exists (select 1 from public.campus_posts limit 1) then
    insert into public.campus_posts (type, author_id, author_name, college, avatar_bg, avatar_text, is_anonymous, content, tags, meta, likes_count)
    values
      ('poll', 'seed_official', '校园生活委员会', '官方服务号', '#007AFF', '委', false,
       '【期末民意征集】二食堂三楼下个月准备焕新 2 个特色档口，大家最希望引入哪一类？欢迎投票并在评论区补充！',
       array['二食堂', '校园投票', '干饭指南'],
       '{"endsIn":"进行中","options":[{"id":"opt1","label":"现炒自选轻食 & 低卡健康餐","votes":18},{"id":"opt2","label":"地道潮汕牛肉粿条 / 砂锅粥","votes":24},{"id":"opt3","label":"深夜延营业（22:30）烤串与面档","votes":31},{"id":"opt4","label":"平价现磨精品咖啡与贝果吧","votes":12}]}'::jsonb,
       26),
      ('confess', 'seed_anon_1', '匿名小柚子 #207', '已校内认证 · 匿名', '#FF2D55', '匿', true,
       '捞一下今天傍晚在西操场跑道内圈穿灰白卫衣、背黑色帆布包的男生！谢谢你帮我捡起校园卡，如果你刷到这条，可以请你喝南门手打柠檬茶吗？',
       array['西操场', '捞人', '心动瞬间'],
       '{"target":"西操场 · 灰白卫衣男生","mood":"心跳加速"}'::jsonb,
       38),
      ('lost', 'seed_user_1', '周屿白', '电子信息学院 · 大二', '#FF9500', '周', false,
       '在二食堂二楼靠窗餐桌捡到一只 AirPods Pro 2 充电盒（盒内贴有小橘猫贴纸），已交到二食堂一楼服务台保管，失主可联系核对领取。',
       array['失物招领', 'AirPods', '二食堂'],
       '{"lostKind":"found","location":"二食堂二楼靠窗区","area":"食堂","itemName":"AirPods Pro 2 耳机","resolved":false}'::jsonb,
       19),
      ('market', 'seed_user_2', '沈清禾', '设计学院 · 大四', '#34C759', '沈', false,
       '毕业清仓出 iPad Air 5（M1 / 256G / 星光色）带二代 Apple Pencil 与保护壳，电池健康 96%，支持校内当面验机！',
       array['毕业清仓', '数码闲置', '校内自提'],
       '{"price":3299,"originalPrice":5499,"condition":"95 新","category":"数码","campus":"东区宿舍楼下自提","sold":false}'::jsonb,
       15),
      ('carpool', 'seed_user_3', '顾明朗', '机械工程 · 研一', '#5856D6', '顾', false,
       '本周五 17:30 从学校南门出发去虹桥高铁站，已约好商务车，人均 AA 约 ¥26，目前已有 2 人，再拼 2 位同学！',
       array['周末拼车', '虹桥高铁站', 'AA出行'],
       '{"carpoolKind":"拼车出行","from":"学校南门","to":"虹桥高铁站","departTime":"周五 17:30","cost":"约 ¥26/人","totalSeats":4,"takenSeats":2}'::jsonb,
       11),
      ('secret', 'seed_anon_2', '逸夫四楼窗 #904', '匿名树洞', '#AF52DE', '洞', true,
       '在逸夫馆四楼靠窗坐到闭馆，窗外晚风很轻。想对同样在备考或赶 DDL 的同学说一句：慢一点没关系，一起加油吧。',
       array['深夜树洞', '互道晚安'],
       '{"mood":"自我治愈","hugs":24}'::jsonb,
       42);
  end if;
end $$;
