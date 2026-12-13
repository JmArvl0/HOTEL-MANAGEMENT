-- A verified guest can finish in the same browser. Staff and administrator-issued
-- recovery links keep the existing complete_account_recovery selfie requirement.
begin;

alter table public.account_recovery_tokens add column guest_reset_version integer;

create function public.complete_guest_password_reset(
  p_token_hash text, p_challenge_id uuid, p_password_hash text
) returns text language plpgsql security definer set search_path = public as $$
declare
  tok account_recovery_tokens%rowtype;
  account user_accounts%rowtype;
  attempt password_reset_logs%rowtype;
begin
  select * into tok from account_recovery_tokens
    where token_hash=p_token_hash and guest_reset_version is not null
      and created_by is null and used_at is null and expires_at>now() for update;
  if not found then raise exception 'GUEST_RESET_INVALID'; end if;

  select * into account from user_accounts
    where id=tok.user_id and role='guest' and active and account_status='active'
      and recovery_required is false and auth_version=tok.guest_reset_version for update;
  if not found then raise exception 'GUEST_RESET_INVALID'; end if;

  select l.* into attempt from password_reset_logs l
    join auth_otp_challenges c on c.id=l.challenge_id and c.user_id=l.user_id
    where l.token_id=tok.id and l.user_id=account.id and l.email=account.email
      and l.challenge_id=p_challenge_id and l.otp_verified and l.status='otp_verified'
      and c.purpose='password_reset' and c.invalidated_at is null
      and c.consumed_at < c.expires_at and c.consumed_at > now() - interval '10 minutes'
    for update of l;
  if not found then raise exception 'GUEST_RESET_INVALID'; end if;
  if length(coalesce(p_password_hash,''))<>60 then raise exception 'INVALID_PASSWORD_HASH'; end if;

  update account_recovery_tokens set used_at=now() where id=tok.id;
  update user_accounts set password_hash=p_password_hash, auth_version=auth_version+1,
    email_verified_at=coalesce(email_verified_at,now()), updated_at=now() where id=account.id;
  update auth_otp_challenges set invalidated_at=now()
    where user_id=account.id and purpose in ('login','password_reset')
      and consumed_at is null and invalidated_at is null;
  update password_reset_logs set status='completed',completed_at=now() where id=attempt.id;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
    values(account.id,'account_recovery_completed','user_account',account.id::text,
      jsonb_build_object('recoveryTokenId',tok.id,'method','guest_email_code'));
  return account.email;
end $$;

revoke all on function public.complete_guest_password_reset(text,uuid,text) from public, anon, authenticated;
grant execute on function public.complete_guest_password_reset(text,uuid,text) to service_role;
commit;
