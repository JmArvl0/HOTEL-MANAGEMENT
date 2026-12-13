-- Recovery links no longer need an identity selfie (Owner decision, 2026-12-13).
-- Existing selfies, reset logs and audit rows are kept. Deploy the matching
-- application right after this: older code calls the functions dropped here.
begin;

create function public.complete_account_recovery(
  p_token_hash text, p_password_hash text, p_ip_address text, p_user_agent text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  tok account_recovery_tokens%rowtype;
  account user_accounts%rowtype;
begin
  -- Guest reset grants are only valid in complete_guest_password_reset.
  select * into tok from account_recovery_tokens
    where token_hash=p_token_hash and used_at is null and expires_at>now()
      and guest_reset_version is null for update;
  if not found then raise exception 'RECOVERY_TOKEN_INVALID'; end if;
  select * into account from user_accounts where id=tok.user_id for update;
  if not found or (not account.active and (tok.created_by is null
    or not account.recovery_required or account.account_status='suspended')) then
    raise exception 'RECOVERY_ACCOUNT_INACTIVE';
  end if;
  if length(coalesce(p_password_hash,''))<50 then raise exception 'INVALID_PASSWORD_HASH'; end if;

  update account_recovery_tokens set used_at=now() where id=tok.id;
  update user_accounts set password_hash=p_password_hash, recovery_required=false,
    account_status='active', active=true, auth_version=auth_version+1, updated_at=now()
    where id=account.id;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
    values(account.id,'account_recovery_completed','user_account',account.id::text,
      jsonb_build_object('recoveryTokenId',tok.id,'method','recovery_link',
        'ipAddress',p_ip_address,'userAgent',left(p_user_agent,300)));
  update password_reset_logs set status='completed',completed_at=now()
    where token_id=tok.id and status<>'completed';
  -- Administrator-issued links have no reset request behind them.
  if not found then
    insert into password_reset_logs(user_id,token_id,email,ip_address,user_agent,status,completed_at)
      values(account.id,tok.id,account.email,p_ip_address,left(p_user_agent,300),'completed',now());
  end if;
  return account.id;
end $$;

drop function public.complete_account_recovery(text,text,text);
drop function public.stage_recovery_selfie(text,text,text,text);

revoke all on function public.complete_account_recovery(text,text,text,text) from public, anon, authenticated;
grant execute on function public.complete_account_recovery(text,text,text,text) to service_role;
commit;
