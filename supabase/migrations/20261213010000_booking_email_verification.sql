begin;

-- Guests can book before they have an account. The emailed code reuses the login OTP table
-- and verifier; a booking challenge belongs to an email address because no account may exist yet.
alter table public.auth_otp_challenges alter column user_id drop not null;
alter table public.auth_otp_challenges add column contact_email text;
alter table public.auth_otp_challenges drop constraint if exists auth_otp_challenges_purpose_check;
alter table public.auth_otp_challenges
  add constraint auth_otp_challenges_purpose_check check (purpose in ('login','password_reset','booking')),
  add constraint auth_otp_challenges_owner_check check (
    (purpose='booking' and user_id is null and contact_email is not null and contact_email=lower(trim(contact_email)))
    or (purpose<>'booking' and user_id is not null and contact_email is null));
create index auth_otp_challenges_contact_email_idx
  on public.auth_otp_challenges (contact_email, created_at desc) where purpose='booking';

-- Same limits as before, plus a separate budget for booking codes.
create or replace function public.consume_auth_request_budget(p_operation text,p_subject text,p_network text)
returns boolean language plpgsql security definer set search_path=public as $$
declare window_start_at timestamptz; item record; attempts_after int; allowed boolean:=true;
begin
  if p_operation is null or p_operation not in ('login','register','password_reset','booking') or
     p_subject is null or p_subject !~ '^[a-f0-9]{64}$' or (p_network is not null and p_network !~ '^[a-f0-9]{64}$') then
    raise exception 'INVALID_AUTH_BUDGET';
  end if;
  window_start_at:=date_bin(case when p_operation='login' then interval '15 minutes' else interval '1 hour' end,
    clock_timestamp(),'2000-01-01T00:00:00Z');
  for item in select * from (values
    ('email',p_subject,case p_operation when 'login' then 10 when 'register' then 4 else 5 end),
    ('ip',p_network,case p_operation when 'login' then 60 when 'register' then 20 else 30 end)
  ) limits(dimension,subject,budget) where limits.subject is not null loop
    insert into auth_request_budgets(operation,dimension,subject,window_start,attempts)
      values(p_operation,item.dimension,item.subject,window_start_at,1)
      on conflict(operation,dimension,subject,window_start) do update
      set attempts=least(auth_request_budgets.attempts+1,item.budget+1)
      returning attempts into attempts_after;
    allowed:=allowed and attempts_after<=item.budget;
  end loop;
  return allowed;
end $$;

-- Issue or rotate a booking code. The answer never reveals whether the email has an account.
create function public.booking_email_code_issue(
  p_email text,p_challenge_id uuid,p_code_verifier text,p_ttl_seconds integer,p_cooldown_seconds integer)
returns jsonb language plpgsql security definer set search_path=public as $$
declare email_value text:=lower(trim(p_email)); prior auth_otp_challenges%rowtype; challenge auth_otp_challenges%rowtype;
begin
  if email_value is null or length(email_value)>200 or email_value !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or p_challenge_id is null or nullif(trim(p_code_verifier),'') is null
    or p_ttl_seconds is null or p_ttl_seconds not in (180,300,600)
    or p_cooldown_seconds is null or p_cooldown_seconds not in (30,60,120)
  then raise exception 'INVALID_OTP_ISSUE'; end if;

  perform pg_advisory_xact_lock(hashtext('booking-email:'||email_value));

  select * into prior from auth_otp_challenges
    where purpose='booking' and contact_email=email_value and consumed_at is null and invalidated_at is null
    order by created_at desc limit 1 for update;
  if found and prior.resend_available_at>now() then raise exception 'OTP_RESEND_COOLDOWN'; end if;
  if (select count(*) from auth_otp_challenges where purpose='booking' and contact_email=email_value
      and created_at>now()-interval '1 hour')>=10 then raise exception 'OTP_RATE_LIMITED'; end if;

  update auth_otp_challenges set invalidated_at=now()
    where purpose='booking' and contact_email=email_value and consumed_at is null and invalidated_at is null;
  insert into auth_otp_challenges(id,contact_email,purpose,code_verifier,expires_at,resend_available_at)
    values(p_challenge_id,email_value,'booking',trim(p_code_verifier),
      now()+make_interval(secs=>p_ttl_seconds),now()+make_interval(secs=>p_cooldown_seconds))
    returning * into challenge;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
    values(null,'otp_challenge_created','otp_challenge',challenge.id::text,
      jsonb_build_object('purpose','booking','expiresAt',challenge.expires_at));
  return jsonb_build_object('challengeId',challenge.id,'expiresAt',challenge.expires_at,
    'resendAvailableAt',challenge.resend_available_at);
end $$;

-- The only way a booking reaches an account without a password: a correct, unused code sent to
-- that account's email. The code check, the account lookup and the account creation share one
-- transaction. Failure verdicts are returned, not raised, so failed attempts stay recorded.
create function public.booking_email_code_verify(
  p_challenge_id uuid,p_code_verifier text,p_max_attempts integer,
  p_first_name text,p_last_name text,p_phone text,p_password_hash text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare verdict jsonb; email_value text; account user_accounts%rowtype; created boolean:=false;
begin
  verdict:=auth_otp_verify_for_purpose('booking',p_challenge_id,p_code_verifier,p_max_attempts);
  if verdict ? 'error' then return verdict; end if;
  select contact_email into strict email_value from auth_otp_challenges where id=p_challenge_id;

  select * into account from user_accounts where lower(email)=email_value
    order by (email=email_value) desc,created_at limit 1 for update;
  if not found then
    begin
      perform register_guest_account(p_first_name,p_last_name,email_value,p_phone,p_password_hash);
      created:=true;
    exception when raise_exception then
      -- A sign-up with the same email finished first: use that account.
      if sqlerrm<>'ACCOUNT_EXISTS' then raise; end if;
    end;
    select * into strict account from user_accounts where email=email_value for update;
  end if;

  if account.role<>'guest' then return jsonb_build_object('error','BOOKING_ACCOUNT_NOT_GUEST'); end if;
  if not account.active or account.recovery_required then
    return jsonb_build_object('error','BOOKING_ACCOUNT_UNAVAILABLE');
  end if;
  update user_accounts set last_seen_at=now() where id=account.id;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
    values(account.id,'booking_email_verified','user_account',account.id::text,
      jsonb_build_object('challengeId',p_challenge_id,'accountCreated',created));
  return jsonb_build_object('userId',account.id,'email',account.email,'name',account.name,
    'authVersion',account.auth_version,'created',created);
end $$;

revoke all on function public.booking_email_code_issue(text,uuid,text,integer,integer),
  public.booking_email_code_verify(uuid,text,integer,text,text,text,text) from public,anon,authenticated;
grant execute on function public.booking_email_code_issue(text,uuid,text,integer,integer),
  public.booking_email_code_verify(uuid,text,integer,text,text,text,text) to service_role;

commit;
