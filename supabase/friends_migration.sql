-- 纸飞机校园墙（子华 × 三彩）v2.1 好友系统与真实云端 1V1 私信扩展迁移脚本
-- 仅用于 campus-wall-tokyo (aqwzuowsamushbyqclnx)

-- 1. 扩展用户资料表：个性签名与在线活跃时间
alter table public.campus_profiles
  add column if not exists bio text not null default '';

alter table public.campus_profiles
  add column if not exists last_seen_at timestamptz not null default now();

-- 2. 好友关系与申请表（支持申请、附言、同意、拒绝、解除）
create table if not exists public.campus_friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null,
  addressee_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  remark text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_not_self_friend check (requester_id <> addressee_id),
  constraint uq_friendship_pair unique (requester_id, addressee_id)
);

create index if not exists idx_campus_friendships_requester on public.campus_friendships (requester_id, status);
create index if not exists idx_campus_friendships_addressee on public.campus_friendships (addressee_id, status);

-- 3. 真实云端 1V1 好友/校内私信表（支持文字、戳一戳、转发帖子、约玩《断链》）
create table if not exists public.campus_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null,
  receiver_id uuid not null,
  content text not null check (char_length(content) between 1 and 600),
  msg_type text not null default 'text' check (msg_type in ('text', 'poke', 'post_share', 'game_invite')),
  context_badge text not null default '',
  post_id text not null default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_campus_messages_pair on public.campus_messages (sender_id, receiver_id, created_at desc);
create index if not exists idx_campus_messages_receiver on public.campus_messages (receiver_id, is_read, created_at desc);

-- 4. 显式表级 GRANT（PostgREST 必需）
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.campus_friendships to authenticated;
grant select, insert, update, delete on public.campus_messages to authenticated;

-- 5. RLS 行级安全策略
alter table public.campus_friendships enable row level security;
alter table public.campus_messages enable row level security;

drop policy if exists "friendships_read_own" on public.campus_friendships;
create policy "friendships_read_own" on public.campus_friendships
  for select using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists "friendships_insert_own" on public.campus_friendships;
create policy "friendships_insert_own" on public.campus_friendships
  for insert with check (auth.uid() = requester_id and requester_id <> addressee_id);

drop policy if exists "friendships_update_party" on public.campus_friendships;
create policy "friendships_update_party" on public.campus_friendships
  for update using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists "friendships_delete_party" on public.campus_friendships;
create policy "friendships_delete_party" on public.campus_friendships
  for delete using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists "messages_read_own" on public.campus_messages;
create policy "messages_read_own" on public.campus_messages
  for select using (auth.uid() = sender_id or auth.uid() = receiver_id);

drop policy if exists "messages_insert_sender" on public.campus_messages;
create policy "messages_insert_sender" on public.campus_messages
  for insert with check (auth.uid() = sender_id and sender_id <> receiver_id);

drop policy if exists "messages_update_read_receiver" on public.campus_messages;
create policy "messages_update_read_receiver" on public.campus_messages
  for update using (auth.uid() = receiver_id);

-- 6. 升级帖子读取策略：支持「仅好友可见（meta.visibility = 'friends'）」服务端级隐私保护
-- 使用 SECURITY DEFINER 包装好友可见性判断，避免游客（anon）读取公开帖子时触发 campus_friendships 401 权限拒绝
create or replace function public.can_view_campus_post(post_author_id text, post_meta jsonb)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    coalesce(post_meta->>'visibility', 'public') <> 'friends'
    or (auth.uid() is not null and auth.uid()::text = post_author_id)
    or (
      auth.uid() is not null and exists (
        select 1 from public.campus_friendships f
        where f.status = 'accepted'
          and (
            (f.requester_id = auth.uid() and f.addressee_id::text = post_author_id)
            or (f.addressee_id = auth.uid() and f.requester_id::text = post_author_id)
          )
      )
    );
$$;

grant execute on function public.can_view_campus_post(text, jsonb) to anon, authenticated;

drop policy if exists "posts_read_active" on public.campus_posts;
create policy "posts_read_active" on public.campus_posts
  for select using (status = 'active' and public.can_view_campus_post(author_id, meta));
