-- 纸飞机校园墙。依赖 community_integrity、social_integrity 和 hot_posts。
-- 在四校热榜、楼中楼、分页迁移之后执行。未装楼中楼的环境仍保留 ai_reply_to。
-- 仅对启用后的新帖与新评论生效。无回填，无 HTTP 触发器，所有网络请求留在边缘处理。
begin;
create schema if not exists campus_fish;
revoke all on schema campus_fish from public, anon, authenticated;

create table if not exists campus_fish.config (
  id int primary key check (id = 1),
  enabled boolean not null default false,
  mentions boolean not null default true,
  proactive boolean not null default true,
  wait_seconds integer not null default 600 check (wait_seconds between 60 and 3600),
  calls_per_day integer not null default 100 check (calls_per_day between 1 and 2000),
  calls_per_person integer not null default 6 check (calls_per_person between 1 and 100),
  worker_hash bytea check (octet_length(worker_hash) = 32),
  check (not enabled or worker_hash is not null)
);
insert into campus_fish.config (id) values (1) on conflict do nothing;

-- 任务仅引用源记录，取件时再读公开文字。源评论删除时连同跟随它的 AI 回复一起撤回。
create table if not exists campus_fish.jobs (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.campus_posts(id) on delete cascade,
  source_id uuid references public.campus_comments(id) on delete cascade,
  mode text not null check (mode in ('mention','proactive')),
  created_at timestamptz not null default clock_timestamp(),
  due_at timestamptz not null,
  state text not null default 'waiting' check (state in ('waiting','running','posted','skipped','failed')),
  attempts smallint not null default 0 check (attempts between 0 and 2),
  lease uuid,
  check ((state = 'running') = (lease is not null)),
  check (source_id is null or mode = 'mention')
);
create unique index if not exists fish_post_once on campus_fish.jobs(post_id) where source_id is null;
create unique index if not exists fish_comment_once on campus_fish.jobs(source_id) where source_id is not null;
create index if not exists fish_due on campus_fish.jobs(due_at) where state in ('waiting','running');
create index if not exists fish_thread on campus_fish.jobs(post_id);
create index if not exists fish_cleanup on campus_fish.jobs(created_at);
-- 预算按实际领走的模型调用机会计，不随用户删帖恢复。与个人订阅、Token 账本完全分开。
create table if not exists campus_fish.budget (
  day date not null,
  scope text not null,
  used integer not null default 1,
  primary key(day,scope)
);
revoke all on all tables in schema campus_fish from public, anon, authenticated;

-- 停用一种模式时同步作废它的在途任务。再次启用只接受新任务。
create or replace function campus_fish.cancel_disabled()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update campus_fish.jobs set state='skipped',lease=null
    where state in ('waiting','running') and (not new.enabled
      or (mode='mention' and not new.mentions)
      or (mode='proactive' and not new.proactive));
  return null;
end;
$$;
create or replace trigger campus_fish_switch after update on campus_fish.config
  for each row when ((old.enabled and not new.enabled) or (old.mentions and not new.mentions)
    or (old.proactive and not new.proactive)) execute function campus_fish.cancel_disabled();

alter table public.campus_comments add column if not exists is_ai boolean not null default false;
alter table public.campus_comments add column if not exists ai_reply_to uuid
  references public.campus_comments(id) on delete cascade;
create index if not exists campus_comment_reply_source on public.campus_comments(ai_reply_to)
  where ai_reply_to is not null;
revoke insert (is_ai,ai_reply_to), update (is_ai,ai_reply_to) on public.campus_comments from public, anon, authenticated;
-- 固定机器身份，不创建可登录账号。原用户校验只对普通评论执行。
do $$
begin
  if exists (select 1 from (values ('anon'), ('authenticated')) r(name)
      cross join (values ('is_ai'), ('ai_reply_to')) c(name)
      where has_column_privilege(r.name::name,'public.campus_comments',c.name,'INSERT,UPDATE')) then
    raise exception '评论权限尚未收紧，请先检查 community_integrity 迁移';
  end if;
  if exists (select 1 from public.campus_profiles where id = '00000000-0000-4000-8000-00000000f157')
    or exists (select 1 from public.campus_comments where author_id = '00000000-0000-4000-8000-00000000f157' and not is_ai)
    then raise exception 'AI 专用身份冲突，请先复核'; end if;
end;
$$;
create or replace trigger campus_guard_comment before insert on public.campus_comments
  for each row when (not new.is_ai) execute function public.campus_guard_comment();

create or replace function campus_fish.label_comment()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.is_ai then
    if current_user in ('anon','authenticated') or new.author_id is distinct from '00000000-0000-4000-8000-00000000f157'
      or new.is_anonymous is not false then raise exception '无效的 AI 身份'; end if;
    new.author_name := '蓝色大肥鱼 · AI';
  else
    if new.author_id = '00000000-0000-4000-8000-00000000f157' or new.ai_reply_to is not null
      then raise exception '无效的评论身份'; end if;
    if regexp_replace(normalize(new.author_name, NFKC),
       U&'[[:space:]·•\200B-\200F\2060\FEFF]', '', 'g') ~* '^(蓝色)?大肥鱼(AI)?$' then
      new.author_name := '大肥鱼（同学）';
    end if;
  end if;
  return new;
end;
$$;
-- 按名称在 campus_guard_comment 规范化昵称之后执行。
create or replace trigger campus_label_comment before insert on public.campus_comments
  for each row execute function campus_fish.label_comment();

create or replace function campus_fish.mentioned(body text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(body,'') ~* '(^|[^a-z0-9_@＠])[@＠](蓝色)?大肥鱼([[:space:]]*·[[:space:]]*AI)?($|[[:space:]，。？！：；、,?!:;…（）]|请|帮|怎么|怎样|如何|为什么|能否|能不能|可以|这道题)'
$$;

create or replace function campus_fish.opted_out(body text)
returns boolean language sql immutable set search_path = '' as $$
  select regexp_replace(normalize(coalesce(body,''), NFKC),
    U&'[[:space:]@·\200B-\200F\2060\FEFF]', '', 'g')
    ~* '(不要|不让|不用|不需要|无需|拒绝|别让|禁止|别用)(让)?(AI|(蓝色)?大肥鱼)|(AI|(蓝色)?大肥鱼)(请)?(别|不要|不用)(回答|回|参与)'
$$;
create or replace function campus_fish.open_post(p public.campus_posts)
returns boolean language sql immutable set search_path = '' as $$
  select p.status = 'active' and not p.is_anonymous and p.type <> 'secret'
    and coalesce(p.meta->>'visibility','public') = 'public'
    and coalesce(p.meta->>'aiReplies','true') = 'true'
    and not campus_fish.opted_out(p.content)
$$;

-- 互助区也有分享和闲聊。单独一个问号不算学业问题。
create or replace function campus_fish.proactive_candidate(p public.campus_posts)
returns boolean language sql immutable set search_path = '' as $$
  select p.type in ('study','lost')
    and coalesce(p.meta->>'resolved','false') = 'false'
    and p.content !~ '[@＠]|已解决|已找回|已找到|不用回答|不必回复|找搭子|组队|拼车|求购|出闲置|表白|帮我投票'
    and (
      p.content ~ '求助|求教|请教大家|谁能帮我'
      or '求助'=any(coalesce(p.tags,'{}'))
      or (p.type='study' and (
        p.content ~ '怎么解|求解|请教.{0,10}题|不会做这道|如何解题|怎样解题'
        or (p.content ~ '学习|学科|课本|作业|练习|试卷|考试|复习|预习|笔记|背诵|公式|定理|题目|道题|数学|几何|三角形|辅助线|面积|函数|方程|英语|单词|语法|作文|阅读|语文|古诗|文言文|物理|化学|政治|历史|地理|生物|解法|证明|推导|计算|错题'
          and p.content ~ '怎么|怎样|如何|为什么|为何|求问|请问|不会|不明白|不懂|能讲|哪里错|有什么方法|是什么|求证|求讲解|谁能教'))
      )
    )
$$;
create or replace function campus_fish.available()
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.campus_settings
    where key='ai_config' and value->'enabled'='true'::jsonb)
$$;

-- 客户端只需知道能否推荐点名、是否可能主动回应及最短等待时间。
-- 不公开配置表、凭据或预算。最终资格仍由排队、领取、提交三处核实。
create or replace function public.campus_fish_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mentions', enabled and mentions and campus_fish.available(),
    'proactive', enabled and proactive and campus_fish.available(),
    'wait_seconds', wait_seconds)
  from campus_fish.config where id=1
$$;
revoke execute on function public.campus_fish_status() from public, anon, authenticated;
grant execute on function public.campus_fish_status() to authenticated;

create or replace function campus_fish.enqueue()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cfg campus_fish.config;
  post public.campus_posts;
  src uuid;
  kind text;
begin
  if auth.uid() is null or new.author_id is distinct from auth.uid()::text or new.is_anonymous is not false
    then return null; end if;
  select * into cfg from campus_fish.config where id=1 and enabled for share;
  if not found or not campus_fish.available() then return null; end if;
  if tg_table_name='campus_comments' then
    if new.is_ai or not campus_fish.mentioned(new.content) or campus_fish.opted_out(new.content)
      then return null; end if;
    src := new.id;
    select * into post from public.campus_posts where id = new.post_id;
    if not found then return null; end if;
  else
    post := new;
  end if;
  if campus_fish.open_post(post) is not true then return null; end if;
  if campus_fish.mentioned(new.content) then
    if not cfg.mentions then return null; end if;
    kind := 'mention';
  elsif cfg.proactive and campus_fish.proactive_candidate(post) then kind := 'proactive';
  else return null;
  end if;
  insert into campus_fish.jobs(post_id,source_id,mode,due_at)
    values(post.id,src,kind,clock_timestamp() + make_interval(secs => case when kind='mention' then 0 else cfg.wait_seconds end))
    on conflict do nothing;
  return null;
end;
$$;
create or replace trigger campus_fish_post after insert on public.campus_posts
  for each row when (not new.is_anonymous) execute function campus_fish.enqueue();
create or replace trigger campus_fish_comment after insert on public.campus_comments
  for each row when (not new.is_ai and not new.is_anonymous) execute function campus_fish.enqueue();

-- 编辑、重新审核和范围变化使旧请求失效。点赞、投票等普通计数变更不会取消任务。
create or replace function campus_fish.invalidate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update campus_fish.jobs set state='skipped',lease=null
    where post_id=new.id and state in ('waiting','running');
  if campus_fish.open_post(new) is not true or new.content is distinct from old.content then
    delete from public.campus_comments where post_id=new.id and is_ai;
  end if;
  return null;
end;
$$;
create or replace trigger campus_fish_edit after update on public.campus_posts
  for each row when (old.content is distinct from new.content or old.status is distinct from new.status
    or old.is_anonymous is distinct from new.is_anonymous or old.type is distinct from new.type
    or old.author_id is distinct from new.author_id or (old.meta->'visibility') is distinct from (new.meta->'visibility')
    or (old.meta->'resolved') is distinct from (new.meta->'resolved')
    or (old.meta->'aiReplies') is distinct from (new.meta->'aiReplies'))
  execute function campus_fish.invalidate();

-- 在领任务、发布前两次检查。只带上原帖和触发 @ 的那一条评论，不带昵称、账号、其他评论或附件。
create or replace function campus_fish.context_for(j campus_fish.jobs)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  p public.campus_posts;
  c public.campus_comments;
  bot constant uuid := '00000000-0000-4000-8000-00000000f157';
  actor text;
begin
  if j.created_at < statement_timestamp() - interval '2 hours'
    or not campus_fish.available()
    or not exists (select 1 from campus_fish.config where enabled and
      case when j.mode='mention' then mentions else proactive end) then return null; end if;
  select * into p from public.campus_posts where id=j.post_id;
  if not found or campus_fish.open_post(p) is not true then return null; end if;
  if j.mode='proactive' and campus_fish.proactive_candidate(p) is not true then return null; end if;
  if j.source_id is not null then
    select * into c from public.campus_comments
      where id=j.source_id and post_id=j.post_id and not is_ai and not is_anonymous;
    if not found or not campus_fish.mentioned(c.content) or campus_fish.opted_out(c.content) then return null; end if;
  end if;
  actor := coalesce(c.author_id,p.author_id);
  if actor=bot::text or p.author_id=bot::text
    or not exists (select 1 from public.campus_profiles where id::text=actor)
    or (actor<>p.author_id and not exists (select 1 from public.campus_profiles where id::text=p.author_id))
    or exists (select 1 from public.campus_blocks b
      where (b.blocker_id::text in (actor,p.author_id) and b.blocked_id=bot)
         or (b.blocker_id::text = actor and b.blocked_id::text=p.author_id)
         or (b.blocker_id::text = p.author_id and b.blocked_id::text=actor)) then return null; end if;
  if j.mode='proactive' and exists (
    select 1 from public.campus_comments r where r.post_id=p.id and
      (r.author_id is distinct from p.author_id or campus_fish.mentioned(r.content)
       or campus_fish.opted_out(r.content)
       or r.content ~ '已解决|已找回|已经会了|已弄懂|我会了|不用(再)?回答|不用(再)?回复|不必回复')
  ) then return null; end if;
  return jsonb_build_object('post',p.content,'question',c.content,'actor',actor);
end;
$$;

create or replace function campus_fish.check_secret(secret text)
returns void language plpgsql stable set search_path = '' as $$
begin
  if length(coalesce(secret,'')) < 32 or not exists (select 1 from campus_fish.config
    where id=1 and worker_hash=sha256(convert_to(secret,'UTF8'))) then
    raise exception '无权处理校园 AI 任务' using errcode='42501';
  end if;
end;
$$;

-- 在很短的数据库事务内串行分配预算，事务外请求模型。过期的租约最多重试一次。
create or replace function public.campus_fish_claim(p_secret text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cfg campus_fish.config;
  j campus_fish.jobs;
  ctx jsonb;
  keys text[];
  today date := (clock_timestamp() at time zone 'Asia/Shanghai')::date;
  batch jsonb := '[]';
begin
  perform campus_fish.check_secret(p_secret);
  if not pg_try_advisory_xact_lock(hashtextextended('campus-fish:budget',0)) then return batch; end if;
  select * into cfg from campus_fish.config where id=1;
  delete from campus_fish.budget where day < today - 1;
  delete from campus_fish.jobs where id in (select id from campus_fish.jobs
    where created_at < now() - interval '1 day' order by created_at limit 200 for update skip locked);
  for j in select * from campus_fish.jobs
      where state in ('waiting','running') and due_at <= clock_timestamp()
      order by (mode='mention') desc, due_at,id limit 30 for update skip locked
  loop
    ctx := campus_fish.context_for(j);
    keys := array['all','user:'||(ctx->>'actor'),'post:'||j.post_id::text];
    if j.attempts >= 2 or ctx is null or exists (
      select 1 from campus_fish.budget b where b.day=today and b.scope=any(keys)
      and b.used >= case b.scope when 'all' then cfg.calls_per_day
        when keys[2] then cfg.calls_per_person else 3 end
    ) then
      update campus_fish.jobs set state=case when j.attempts>=2 then 'failed' else 'skipped' end,
        lease=null where id=j.id;
      continue;
    end if;
    insert into campus_fish.budget(day,scope) select today,k from unnest(keys) k
      on conflict(day,scope) do update set used=campus_fish.budget.used+1;
    update campus_fish.jobs set state='running', attempts=attempts+1,lease=gen_random_uuid(),
      due_at=clock_timestamp()+interval '90 seconds' where id=j.id returning * into j;
    batch := batch || jsonb_build_array((ctx-'actor') || jsonb_build_object(
      'id',j.id,'lease',j.lease,'mode',j.mode));
    exit when jsonb_array_length(batch)>=3;
  end loop;
  return batch;
end;
$$;

create or replace function public.campus_fish_finish(
  p_secret text, p_id uuid, p_lease uuid, p_outcome text, p_text text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j campus_fish.jobs;
  msg text := btrim(p_text);
  words jsonb;
  result text;
begin
  perform campus_fish.check_secret(p_secret);
  if p_outcome is null or p_outcome not in ('reply','skip','retry') then raise exception '未知的回复状态'; end if;
  select * into j from campus_fish.jobs where id=p_id;
  if not found then return jsonb_build_object('state','stale'); end if;
  -- 按原帖、源评论、任务的顺序拿锁。正常评论外键同样会锁原帖，等锁后重新看有没有人答过。
  perform 1 from public.campus_posts where id=j.post_id for update;
  if j.source_id is not null then
    perform 1 from public.campus_comments where id=j.source_id for key share;
  end if;
  select * into j from campus_fish.jobs where id=p_id for update;
  if not found then return jsonb_build_object('state','stale'); end if;
  if j.state='posted' then return jsonb_build_object('state','posted'); end if;
  if j.state<>'running' or j.lease is distinct from p_lease or j.due_at<=clock_timestamp()
    then return jsonb_build_object('state','stale'); end if;
  if p_outcome='skip' or campus_fish.context_for(j) is null then
    result := 'skipped';
  elsif p_outcome='retry' then
    result := case when j.attempts<2 then 'waiting' else 'failed' end;
  else
    select value->'words' into words from public.campus_settings where key='sensitive_words';
    if msg is null or length(msg) not between 2 and 240 or msg !~ '[^[:space:]]'
      or msg ~* '[@＠]|https?://|www[.]|[0-9]{7,}|微信号|加微信|加群|私聊我|[<>]'
      or exists (select 1 from jsonb_array_elements_text(
        case when jsonb_typeof(words)='array' then words else '[]' end) w
        where length(btrim(w)) between 1 and 32 and strpos(lower(msg),lower(btrim(w)))>0)
      then result := 'skipped';
    else
      -- 让原有楼中楼触发器计算 parent_id，campus_my_mentions 才会通知点名者。
      -- ai_reply_to 单独保留，保证来源被删除时对应的自动回复也被撤下。
      if j.source_id is not null and to_regprocedure('public.campus_comment_thread()') is not null then
        insert into public.campus_comments(post_id,author_id,author_name,is_anonymous,is_ai,ai_reply_to,reply_to,content)
          values (j.post_id,'00000000-0000-4000-8000-00000000f157','蓝色大肥鱼 · AI',false,true,j.source_id,j.source_id,msg);
      else
        insert into public.campus_comments(post_id,author_id,author_name,is_anonymous,is_ai,ai_reply_to,content)
          values (j.post_id,'00000000-0000-4000-8000-00000000f157','蓝色大肥鱼 · AI',false,true,j.source_id,msg);
      end if;
      result := 'posted';
    end if;
  end if;
  update campus_fish.jobs set state=result,lease=null,due_at=clock_timestamp()+interval '60 seconds' where id=j.id;
  return jsonb_build_object('state',result);
end;
$$;
revoke execute on all functions in schema campus_fish from public, anon, authenticated;
revoke execute on function public.campus_fish_claim(text),
  public.campus_fish_finish(text,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.campus_fish_claim(text),
  public.campus_fish_finish(text,uuid,uuid,text,text) to anon;

-- 与 four_schools_hot_patch 同源。只在统计评论者人数时排除 AI，投影沿用现有权限和匿名处理。
create or replace function public.campus_hot_posts(
  p_category text default null,
  p_school text default null,
  p_days integer default 7
)
returns setof jsonb language sql stable security definer set search_path = ''
as $$
  with params as (
    select
      now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 30)) as since,
      case p_school
        when 'zihua'  then array['子华']
        when 'sancai' then array['三彩']
        when 'yichu'  then array['第一初', '一初', '巩义一中']
        when 'sichu'  then array['第四初', '四初', '巩义四中']
      end as school_kws
  ),
  ranked as (
    select p,
      p.likes_count
        + 2 * (select count(distinct c.author_id) from public.campus_comments c
               where c.post_id = p.id and not c.is_ai and c.author_id <> p.author_id)
        + case when p.type = 'secret' and jsonb_typeof(p.meta->'hugs') = 'number'
               then greatest(0, (p.meta->>'hugs')::numeric)::integer else 0 end
        as heat
    from public.campus_posts p cross join params
    where p.status = 'active'
      and p.created_at >= params.since
      and (p_category is null or p.type = p_category)
      and public.can_view_campus_post(p.author_id, p.meta)
      and not exists (select 1 from public.campus_blocks b
        where b.blocker_id = auth.uid() and b.blocked_id::text = p.author_id)
      and (
        coalesce(p_school, 'all') = 'all'
        or (params.school_kws is not null and (
          (not p.is_anonymous and coalesce((select 'official' = any(prof.entitlements)
              from public.campus_profiles prof where prof.id::text = p.author_id), false))
          or exists (
            select 1 from unnest(params.school_kws) kw
            where strpos(concat_ws(' ', case when p.is_anonymous then '匿名' else p.college end,
                p.content, array_to_string(p.tags, ' ')), kw) > 0
          )
        ))
      )
  )
  select public.campus_post_public_json(r.p)
    from ranked r
    where r.heat > 0
    order by r.heat desc, (r.p).created_at desc
    limit 20;
$$;
revoke execute on function public.campus_hot_posts(text, text, integer) from public;
grant execute on function public.campus_hot_posts(text, text, integer) to anon, authenticated;

commit;
