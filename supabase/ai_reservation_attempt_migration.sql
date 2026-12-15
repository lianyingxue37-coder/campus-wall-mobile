-- 依赖 payment_ai_integrity_migration.sql。兼容仍在使用三参数 campus_ai_reserve 的边缘节点。
begin;

-- 请求编号可由客户端重试使用。每次进入边缘函数的尝试编号只在服务端生成和使用。
alter table public.campus_ai_reservations add column if not exists attempt_id uuid;

-- 取消可能比排队的预留更早抵达。只记未找到预留的取消，不存消息、密钥或用量。
create table if not exists public.campus_ai_cancelled_attempts (
  uid uuid not null,
  request_id uuid not null,
  attempt_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (uid, request_id, attempt_id)
);
alter table public.campus_ai_cancelled_attempts enable row level security;
revoke all on public.campus_ai_cancelled_attempts from public, anon, authenticated;
create index if not exists campus_ai_cancelled_attempts_time on public.campus_ai_cancelled_attempts(created_at);

create or replace function public.campus_ai_reserve_attempt(
  p_id uuid, p_tokens integer, p_secret text, p_attempt uuid
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_attempt is null then raise exception '缺少预留凭据'; end if;
  v_result := public.campus_ai_reserve(p_id, p_tokens, p_secret);
  if v_result->>'ok' = 'true' then
    -- 原函数已校验密钥并取得账号事务锁。若取消先到，整笔预留随异常一起回滚。
    if exists (select 1 from public.campus_ai_cancelled_attempts
      where uid = auth.uid() and request_id = p_id and attempt_id = p_attempt) then
      raise exception '本次预留已撤销';
    end if;
    update public.campus_ai_reservations set attempt_id = p_attempt
    where id = p_id and uid = auth.uid() and attempt_id is null and settled_at is null;
    if not found then raise exception '额度预留未完成'; end if;
  end if;
  return v_result;
end;
$$;

-- 仅用于“预留返回结果未知，尚未调用模型”。不得按客户端提供的请求编号单独退款。
create or replace function public.campus_ai_release_attempt(p_id uuid, p_attempt uuid, p_secret text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or length(coalesce(p_secret,'')) < 32 or not exists (
    select 1 from public.campus_ai_ledger_config where id = 1 and secret_hash = sha256(convert_to(p_secret,'UTF8'))
  ) then raise exception '额度服务未配置' using errcode = '42501'; end if;

  if p_id is null or p_attempt is null then raise exception '缺少预留凭据'; end if;
  -- 与预留共用账号锁，等待已开始的预留提交。旧请求、其他尝试、已结算记录均不动。
  perform pg_advisory_xact_lock(hashtextextended('campus-ai:' || v_uid,0));
  perform 1 from public.campus_ai_reservations
    where id = p_id and uid = v_uid and attempt_id = p_attempt and settled_at is null for update;
  if not found then
    if not exists (select 1 from public.campus_ai_reservations where id = p_id) then
      insert into public.campus_ai_cancelled_attempts(uid,request_id,attempt_id)
        values(v_uid,p_id,p_attempt) on conflict do nothing;
      -- 仅在乱序路径分批清理旧标记，避免给正常对话增加清理写入。
      delete from public.campus_ai_cancelled_attempts where ctid in (
        select ctid from public.campus_ai_cancelled_attempts
        where created_at < statement_timestamp() - interval '1 day'
        order by created_at limit 100 for update skip locked
      );
    end if;
    return jsonb_build_object('ok',true,'released',false);
  end if;
  perform public.campus_ai_settle(p_id,0,p_secret);
  return jsonb_build_object('ok',true,'released',true);
end;
$$;

revoke execute on function public.campus_ai_reserve_attempt(uuid,integer,text,uuid),
  public.campus_ai_release_attempt(uuid,uuid,text) from public, anon;
grant execute on function public.campus_ai_reserve_attempt(uuid,integer,text,uuid),
  public.campus_ai_release_attempt(uuid,uuid,text) to authenticated;
commit;
