-- v2.17.0 增量迁移（幂等可重复执行，仅用于 campus-wall-tokyo）
-- 1. 邀新奖励由「每月 3 次」收紧为「每个账号终身最多 3 次（累计 150 万 tok 封顶，不再按月重置）」
-- 2. 评论区「@蓝色大肥鱼」公开助答（Grok 同款）纳入订阅 + 体验卡专属特权：
--    - 仅活跃订阅（Plus / Pro / Max / Ultra / CDK / 积分体验）、活跃体验卡与官方账号可触发
--    - 每次调用按 DeepSeek 真实 usage.total_tokens 从召唤者自己的额度池原子扣除，站长零额外自付
--    - 关闭无人回复主动跟评（proactive = false），仅保留点名必答（mentions = true）
--    - 复用现有 campus_ai_ledger_config 密钥校验，无需新增 Cloudflare 环境变量，支持前端即时唤醒

begin;

-- ============================================================
-- 一、邀新活动改为「每个账号终身最多 3 次」
-- ============================================================
do $$
begin
  if to_regclass('campus_growth.invites') is not null then
    -- 仅统计终身已发卡数（不再按 reward_month 刷新），累计满 3 张后永久标记 full
    create or replace function campus_growth.reward_first_action(p_newcomer uuid)
    returns void language plpgsql set search_path = '' as $fn$
    declare
      i campus_growth.invites;
      month_cn date;
      grant_key uuid;
      next_slot smallint;
      muted boolean;
      decision text;
    begin
      select * into i from campus_growth.invites
        where invitee = p_newcomer and state = 'waiting' for update;
      if not found then return; end if;
      perform pg_advisory_xact_lock(hashtextextended('campus-reward:' || i.inviter, 0));
      month_cn := date_trunc('month', clock_timestamp() at time zone 'Asia/Shanghai')::date;
      select coalesce((to_jsonb(p)->>'muted_until')::timestamptz > clock_timestamp(), false)
        into muted from public.campus_profiles p join auth.users u on u.id = p.id where p.id = i.inviter;
      if not found then return; end if;
      -- 终身累计已发卡次数（每账号最多 3 张）
      select (count(*) + 1)::smallint into next_slot
        from campus_growth.invites
        where inviter = i.inviter and state = 'issued';
      if muted then
        decision := 'muted';
      elsif next_slot > 3 then
        decision := 'full';
      else
        decision := 'issued';
        grant_key := campus_growth.campus_grant_ai_trial(i.inviter, 3, 500000, 'invite', i.id::text);
      end if;
      update campus_growth.invites
         set state = decision,
             reward_month = month_cn,
             slot = case when decision = 'issued' then next_slot end,
             grant_id = grant_key
       where invitee = p_newcomer;
    end;
    $fn$;

    create or replace function public.campus_invite_dashboard()
    returns jsonb language plpgsql security definer set search_path = '' as $fn$
    declare
      me uuid := auth.uid();
      cn date := date_trunc('month', clock_timestamp() at time zone 'Asia/Shanghai')::date;
      code_value text;
      summary jsonb;
      waiting jsonb;
    begin
      if me is null then raise exception '请先登录' using errcode = '42501'; end if;
      if not exists (select 1 from public.campus_profiles p join auth.users u on u.id = p.id where p.id = me) then
        return jsonb_build_object('ready', false);
      end if;
      code_value := campus_growth.invite_code_for(me);
      select jsonb_build_object(
        'earned', count(*) filter (where state = 'issued'),
        'pending', count(*) filter (where state = 'waiting'),
        'completed', count(*) filter (where state <> 'waiting'),
        'full', count(*) filter (where state = 'full'),
        'muted', count(*) filter (where state = 'muted')
      ) into summary from campus_growth.invites where inviter = me;
      select coalesce(
        jsonb_agg(jsonb_build_object('label', '同学**' || lpad((get_byte(uuid_send(x.id), 0) % 100)::text, 2, '0'))),
        '[]'::jsonb
      ) into waiting from (
        select id from campus_growth.invites
         where inviter = me and state = 'waiting'
         order by bound_at desc limit 12
      ) x;
      return summary || jsonb_build_object(
        'ready', true,
        'code', code_value,
        'lifetime_limit', 3,
        'monthly_limit', 3,
        'cap_scope', 'lifetime',
        'month', to_char(cn, 'YYYY-MM'),
        'waiting', waiting
      );
    end;
    $fn$;

    revoke execute on function campus_growth.reward_first_action(uuid) from public, anon, authenticated;
    revoke execute on function public.campus_invite_dashboard() from public, anon, authenticated;
    grant execute on function public.campus_invite_dashboard() to authenticated;
  end if;
end;
$$;

-- ============================================================
-- 二、评论区 @蓝色大肥鱼 纳入订阅 + 体验卡特权并扣减个人额度
-- ============================================================

-- 2.1 修复全站开关检测：同时兼容 ai_chat 与 ai_config（未明确关闭即为开启）
create or replace function campus_fish.available()
returns boolean language sql stable set search_path = '' as $$
  select not exists (
    select 1 from public.campus_settings
     where key in ('ai_chat', 'ai_config')
       and value->'enabled' = 'false'::jsonb
  )
$$;

-- 2.2 统一查询召唤者的订阅 / 体验卡资格与当前可用余额（仅付费订阅、CDK/积分体验、激活中体验卡、官方账号可用）
create or replace function campus_fish.actor_entitlement(p_uid uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_today date := (clock_timestamp() at time zone 'Asia/Shanghai')::date;
  v_cfg jsonb;
  v_exp timestamptz;
  v_is_off boolean := false;
  v_pool_limit bigint := 0;
  v_pool_cycle integer := 0;
  v_pool_exp timestamptz;
  v_kind text := '';
  v_period_key text := '';
  v_limit bigint := 0;
  v_used bigint := 0;
  v_card_id uuid;
  v_card_tokens bigint;
begin
  if p_uid is null then
    return jsonb_build_object('allowed', false, 'reason', 'auth_required', 'remaining_tokens', 0);
  end if;

  select ai_expires_at,
         ('official' = any(coalesce(entitlements, '{}'::text[]))),
         coalesce(ai_pool_limit, 0),
         coalesce(ai_pool_cycle, 0),
         ai_pool_expires_at
    into v_exp, v_is_off, v_pool_limit, v_pool_cycle, v_pool_exp
    from public.campus_profiles
   where id = p_uid;

  if not found then
    return jsonb_build_object('allowed', false, 'reason', 'no_profile', 'remaining_tokens', 0);
  end if;

  select value into v_cfg from public.campus_settings where key = 'ai_chat';

  if coalesce(v_is_off, false) then
    v_kind := 'official';
    v_period_key := 'D:' || to_char(v_today, 'YYYY-MM-DD');
    v_limit := 500000000;
  elsif v_exp is not null and v_exp > clock_timestamp() then
    if v_pool_limit > 0 and v_pool_cycle > 0 and (v_pool_exp is null or v_pool_exp > clock_timestamp()) then
      v_kind := 'plan';
      v_period_key := 'P:' || v_pool_cycle::text;
      v_limit := v_pool_limit;
    else
      v_kind := 'day';
      v_period_key := 'D:' || to_char(v_today, 'YYYY-MM-DD');
      v_limit := coalesce((v_cfg->>'subDailyTokens')::bigint, 1000000);
    end if;
  elsif to_regclass('campus_growth.ai_grants') is not null then
    select g.id, g.tokens
      into v_card_id, v_card_tokens
      from campus_growth.ai_grants g
      left join public.campus_ai_token_usage t
        on t.uid = g.uid and t.period_key = 'T:' || g.id::text
     where g.uid = p_uid
       and g.kind = 'trial'
       and g.revoked_at is null
       and g.activated_at is not null
       and g.expires_at > clock_timestamp()
       and g.tokens > coalesce(t.used_tokens, 0)
     order by g.expires_at, g.id
     limit 1;
    if found then
      v_kind := 'trial';
      v_period_key := 'T:' || v_card_id::text;
      v_limit := v_card_tokens;
    end if;
  end if;

  if v_kind = '' then
    return jsonb_build_object('allowed', false, 'reason', 'need_subscription', 'remaining_tokens', 0);
  end if;

  select coalesce(used_tokens, 0) into v_used
    from public.campus_ai_token_usage
   where uid = p_uid and period_key = v_period_key;

  return jsonb_build_object(
    'allowed', true,
    'kind', v_kind,
    'period_key', v_period_key,
    'limit_tokens', v_limit,
    'used_tokens', v_used,
    'remaining_tokens', greatest(0, v_limit - v_used)
  );
end;
$$;

-- 2.3 原子扣减召唤者个人套餐 / 体验卡的真实消耗 Token（与私聊账本同表、同锁）
create or replace function campus_fish.deduct_actor_tokens(p_uid uuid, p_tokens integer)
returns void language plpgsql set search_path = '' as $$
declare
  v_spend integer := least(20000, greatest(0, coalesce(p_tokens, 0)));
  v_ent jsonb;
  v_period_key text;
begin
  if p_uid is null or v_spend <= 0 then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('campus-ai:' || p_uid::text, 0));
  v_ent := campus_fish.actor_entitlement(p_uid);
  v_period_key := nullif(btrim(coalesce(v_ent->>'period_key', '')), '');
  if v_period_key is null then return; end if;
  insert into public.campus_ai_token_usage(uid, period_key, used_tokens, updated_at)
    values (p_uid, v_period_key, v_spend, now())
    on conflict (uid, period_key) do update
      set used_tokens = public.campus_ai_token_usage.used_tokens + excluded.used_tokens,
          updated_at = now();
end;
$$;

-- 2.4 允许复用现有 campus_ai_ledger_config 边缘密钥（同时仍兼容独立 worker_hash）
create or replace function campus_fish.check_secret(secret text)
returns void language plpgsql stable set search_path = '' as $$
declare
  v_hash bytea;
begin
  if length(coalesce(secret, '')) < 32 then
    raise exception '无权处理校园 AI 任务' using errcode = '42501';
  end if;
  v_hash := sha256(convert_to(secret, 'UTF8'));
  if exists (select 1 from campus_fish.config where id = 1 and worker_hash = v_hash)
     or (to_regclass('public.campus_ai_ledger_config') is not null
         and exists (select 1 from public.campus_ai_ledger_config where id = 1 and secret_hash = v_hash)) then
    return;
  end if;
  raise exception '无权处理校园 AI 任务' using errcode = '42501';
end;
$$;

-- 2.5 客户端状态接口：同时返回「全站是否开放点名」与「当前账号是否拥有订阅/体验卡资格」
create or replace function public.campus_fish_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  cfg campus_fish.config;
  avail boolean := campus_fish.available();
  ent jsonb := campus_fish.actor_entitlement(auth.uid());
  has_ent boolean := coalesce((ent->>'allowed')::boolean, false);
  rem bigint := coalesce((ent->>'remaining_tokens')::bigint, 0);
begin
  select * into cfg from campus_fish.config where id = 1;
  return jsonb_build_object(
    'mentions', coalesce(cfg.enabled and cfg.mentions and avail, false),
    'proactive', coalesce(cfg.enabled and cfg.proactive and avail, false),
    'wait_seconds', coalesce(cfg.wait_seconds, 600),
    'subscriber_only', true,
    'has_entitlement', has_ent,
    'can_use', has_ent and rem >= 800,
    'remaining_tokens', rem
  );
end;
$$;

-- 2.6 入队拦截：未订阅/无有效体验卡/余额不足者不能触发点名入队（普通评论正常发表不受影响）
create or replace function campus_fish.enqueue()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cfg campus_fish.config;
  post public.campus_posts;
  src uuid;
  kind text;
  ent jsonb;
begin
  if auth.uid() is null or new.author_id is distinct from auth.uid()::text or new.is_anonymous is not false then
    return null;
  end if;
  select * into cfg from campus_fish.config where id = 1 and enabled for share;
  if not found or not campus_fish.available() then return null; end if;
  if tg_table_name = 'campus_comments' then
    if new.is_ai or not campus_fish.mentioned(new.content) or campus_fish.opted_out(new.content) then
      return null;
    end if;
    src := new.id;
    select * into post from public.campus_posts where id = new.post_id;
    if not found then return null; end if;
  else
    post := new;
  end if;
  if campus_fish.open_post(post) is not true then return null; end if;
  if campus_fish.mentioned(new.content) then
    if not cfg.mentions then return null; end if;
    ent := campus_fish.actor_entitlement(auth.uid());
    if not coalesce((ent->>'allowed')::boolean, false) or coalesce((ent->>'remaining_tokens')::bigint, 0) < 800 then
      return null;
    end if;
    kind := 'mention';
  elsif cfg.proactive and campus_fish.proactive_candidate(post) then
    kind := 'proactive';
  else
    return null;
  end if;
  insert into campus_fish.jobs(post_id, source_id, mode, due_at)
    values (post.id, src, kind, clock_timestamp() + make_interval(secs => case when kind = 'mention' then 0 else cfg.wait_seconds end))
    on conflict do nothing;
  return null;
end;
$$;

-- 2.7 领取与提交前二次校验订阅/体验卡资格与余额
create or replace function campus_fish.context_for(j campus_fish.jobs)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  p public.campus_posts;
  c public.campus_comments;
  bot constant uuid := '00000000-0000-4000-8000-00000000f157';
  actor text;
  ent jsonb;
begin
  if j.created_at < statement_timestamp() - interval '2 hours'
     or not campus_fish.available()
     or not exists (select 1 from campus_fish.config where enabled and
       case when j.mode = 'mention' then mentions else proactive end) then
    return null;
  end if;
  select * into p from public.campus_posts where id = j.post_id;
  if not found or campus_fish.open_post(p) is not true then return null; end if;
  if j.mode = 'proactive' and campus_fish.proactive_candidate(p) is not true then return null; end if;
  if j.source_id is not null then
    select * into c from public.campus_comments
      where id = j.source_id and post_id = j.post_id and not is_ai and not is_anonymous;
    if not found or not campus_fish.mentioned(c.content) or campus_fish.opted_out(c.content) then return null; end if;
  end if;
  actor := coalesce(c.author_id, p.author_id);
  if actor = bot::text or p.author_id = bot::text
     or not exists (select 1 from public.campus_profiles where id::text = actor)
     or (actor <> p.author_id and not exists (select 1 from public.campus_profiles where id::text = p.author_id))
     or exists (select 1 from public.campus_blocks b
       where (b.blocker_id::text in (actor, p.author_id) and b.blocked_id = bot)
          or (b.blocker_id::text = actor and b.blocked_id::text = p.author_id)
          or (b.blocker_id::text = p.author_id and b.blocked_id::text = actor)) then
    return null;
  end if;
  if j.mode = 'mention' then
    ent := campus_fish.actor_entitlement(actor::uuid);
    if not coalesce((ent->>'allowed')::boolean, false) or coalesce((ent->>'remaining_tokens')::bigint, 0) < 800 then
      return null;
    end if;
  end if;
  if j.mode = 'proactive' and exists (
    select 1 from public.campus_comments r where r.post_id = p.id and
      (r.author_id is distinct from p.author_id or campus_fish.mentioned(r.content)
       or campus_fish.opted_out(r.content)
       or r.content ~ '已解决|已找回|已经会了|已弄懂|我会了|不用(再)?回答|不用(再)?回复|不必回复')
  ) then
    return null;
  end if;
  return jsonb_build_object('post', p.content, 'question', c.content, 'actor', actor);
end;
$$;

-- 2.8 完成任务时原子扣除召唤者个人套餐/体验卡的真实消耗 Token
drop function if exists public.campus_fish_finish(text, uuid, uuid, text, text);
create or replace function public.campus_fish_finish(
  p_secret text,
  p_id uuid,
  p_lease uuid,
  p_outcome text,
  p_text text default null,
  p_tokens integer default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j campus_fish.jobs;
  ctx jsonb;
  msg text := btrim(p_text);
  words jsonb;
  result text;
begin
  perform campus_fish.check_secret(p_secret);
  if p_outcome is null or p_outcome not in ('reply', 'skip', 'retry') then
    raise exception '未知的回复状态';
  end if;
  select * into j from campus_fish.jobs where id = p_id;
  if not found then return jsonb_build_object('state', 'stale'); end if;
  perform 1 from public.campus_posts where id = j.post_id for update;
  if j.source_id is not null then
    perform 1 from public.campus_comments where id = j.source_id for key share;
  end if;
  select * into j from campus_fish.jobs where id = p_id for update;
  if not found then return jsonb_build_object('state', 'stale'); end if;
  if j.state = 'posted' then return jsonb_build_object('state', 'posted'); end if;
  if j.state <> 'running' or j.lease is distinct from p_lease or j.due_at <= clock_timestamp() then
    return jsonb_build_object('state', 'stale');
  end if;

  ctx := campus_fish.context_for(j);
  -- 只要实际调用了模型（reply 或 skip），均按真实用量扣除召唤者自己的额度
  if p_outcome in ('reply', 'skip') and coalesce(p_tokens, 0) > 0 and ctx is not null and (ctx->>'actor') is not null then
    perform campus_fish.deduct_actor_tokens((ctx->>'actor')::uuid, p_tokens);
  end if;

  if p_outcome = 'skip' or ctx is null then
    result := 'skipped';
  elsif p_outcome = 'retry' then
    result := case when j.attempts < 2 then 'waiting' else 'failed' end;
  else
    select value->'words' into words from public.campus_settings where key = 'sensitive_words';
    if msg is null or length(msg) not between 2 and 240 or msg !~ '[^[:space:]]'
       or msg ~* '[@＠]|https?://|www[.]|[0-9]{7,}|微信号|加微信|加群|私聊我|[<>]'
       or exists (select 1 from jsonb_array_elements_text(
         case when jsonb_typeof(words) = 'array' then words else '[]' end) w
         where length(btrim(w)) between 1 and 32 and strpos(lower(msg), lower(btrim(w))) > 0) then
      result := 'skipped';
    else
      if j.source_id is not null and to_regprocedure('public.campus_comment_thread()') is not null then
        insert into public.campus_comments(post_id, author_id, author_name, is_anonymous, is_ai, ai_reply_to, reply_to, content)
          values (j.post_id, '00000000-0000-4000-8000-00000000f157', '蓝色大肥鱼 · AI', false, true, j.source_id, j.source_id, msg);
      else
        insert into public.campus_comments(post_id, author_id, author_name, is_anonymous, is_ai, ai_reply_to, content)
          values (j.post_id, '00000000-0000-4000-8000-00000000f157', '蓝色大肥鱼 · AI', false, true, j.source_id, msg);
      end if;
      result := 'posted';
    end if;
  end if;

  update campus_fish.jobs
     set state = result,
         lease = null,
         due_at = clock_timestamp() + interval '60 seconds'
   where id = j.id;
  return jsonb_build_object('state', result);
end;
$$;

-- 2.9 权限收敛
revoke execute on all functions in schema campus_fish from public, anon, authenticated;
revoke execute on function public.campus_fish_status() from public, anon, authenticated;
grant execute on function public.campus_fish_status() to authenticated;
revoke execute on function public.campus_fish_finish(text, uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.campus_fish_finish(text, uuid, uuid, text, text, integer) to anon;

-- 2.10 开启「订阅/体验卡专属 @大肥鱼 点名助答」，保持主动跟评关闭（不白花站长额度）
do $$
declare
  v_ledger_hash bytea;
begin
  if to_regclass('public.campus_ai_ledger_config') is not null then
    select secret_hash into v_ledger_hash from public.campus_ai_ledger_config where id = 1;
  end if;
  update campus_fish.config
     set worker_hash = coalesce(worker_hash, v_ledger_hash),
         enabled = (coalesce(worker_hash, v_ledger_hash) is not null),
         mentions = true,
         proactive = false
   where id = 1;
end;
$$;

-- 2.11 同步更新四档订阅套餐描述，纳入「评论区 @大肥鱼 公开助答」特权
update public.campus_pay_plans
   set description = case id
     when 'ai_plus'  then '7天享 1000万 tok 总额度 · 3个独立会话 · 解锁深度思考（中/高档）+ 角色扮演 + 评论区 @大肥鱼助答 + 专属蓝标'
     when 'ai_pro'   then '30天享 5000万 tok 总额度 · 5个独立会话 · 解锁深度思考（中/高档）+ 角色扮演 + 评论区 @大肥鱼助答 + 专属蓝标'
     when 'ai_max'   then '30天享 1亿 tok 总额度 · 8个独立会话 · 解锁深度思考（中/高档）+ 角色扮演 + 评论区 @大肥鱼助答 + 专属蓝标'
     when 'ai_ultra' then '90天享 5亿 tok 总额度 · 12个独立会话 · 解锁深度思考（中/高档）+ 角色扮演 + 评论区 @大肥鱼助答 + 专属蓝标'
     else description
   end,
   updated_at = now()
 where id in ('ai_plus', 'ai_pro', 'ai_max', 'ai_ultra');

commit;
