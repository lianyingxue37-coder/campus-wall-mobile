-- 先停止新请求并等待在途体验卡请求结算。撤回入口和触发器，保留私有账本供复装、退款复核。
begin;
do $$
begin
  if to_regprocedure('campus_growth.campus_ai_status()') is null then return; end if;
  lock table campus_growth.trial_holds in access exclusive mode;
  if exists(select 1 from campus_growth.trial_holds where week_spent is null) then
    raise exception '存在未结算的体验卡请求，不能直接回退';
  end if;
  drop function public.campus_ai_reserve(uuid,integer,text);
  drop function public.campus_ai_settle(uuid,integer,text);
  drop function public.campus_ai_status();
  alter function campus_growth.campus_ai_status() set schema public;
  alter function campus_growth.campus_ai_reserve(uuid,integer,text) set schema public;
  alter function campus_growth.campus_ai_settle(uuid,integer,text) set schema public;
  grant execute on function public.campus_ai_status(),public.campus_ai_settle(uuid,integer,text) to anon,authenticated;
  grant execute on function public.campus_ai_reserve(uuid,integer,text) to authenticated;
end;
$$;
drop trigger if exists campus_invite_first_post on public.campus_posts;
drop trigger if exists campus_invite_first_comment on public.campus_comments;
drop function if exists public.campus_invite_preview(text),public.campus_invite_bind(text),
  public.campus_invite_dashboard(),public.campus_trial_wallet(),public.campus_trial_activate(uuid),
  public.campus_admin_invites(text,uuid,integer),public.campus_admin_invite_cards(uuid),
  public.campus_admin_trial_revoke(uuid);
drop function if exists campus_growth.first_action(),campus_growth.reward_first_action(uuid),
  campus_growth.invite_code_for(uuid),campus_growth.random_code(),campus_growth.cards_for(uuid,boolean);
-- 私有发卡函数与账本保留，避免后续共用同一记录表的 CDK、积分服务受影响。
commit;
