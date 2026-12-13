begin;

-- Null means nobody has entered a code sent to this account's email. Existing accounts start
-- null: registration never checked the address. Guests with null must enter a code to sign in.
alter table public.user_accounts add column email_verified_at timestamptz;

-- Same body as 20261102010000, plus the verified mark for sign-in codes.
create or replace function public.auth_otp_verify(
  p_challenge_id uuid,
  p_code_verifier text,
  p_max_attempts integer)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  challenge public.auth_otp_challenges%rowtype;
begin
  if p_challenge_id is null or nullif(trim(p_code_verifier), '') is null
    or p_max_attempts is null or p_max_attempts not in (3, 5, 10)
  then raise exception 'INVALID_OTP_VERIFY'; end if;

  select * into challenge from auth_otp_challenges where id = p_challenge_id for update;
  if not found then return jsonb_build_object('error','OTP_CHALLENGE_INVALID'); end if;
  if challenge.consumed_at is not null then return jsonb_build_object('error','OTP_ALREADY_USED'); end if;
  if challenge.invalidated_at is not null then return jsonb_build_object('error','OTP_INVALIDATED'); end if;
  if challenge.expires_at <= now() then
    insert into audit_logs (user_id, action, entity_type, entity_id)
      values (challenge.user_id, 'otp_challenge_expired', 'otp_challenge', challenge.id::text);
    return jsonb_build_object('error','OTP_EXPIRED');
  end if;
  if challenge.attempt_count >= p_max_attempts then
    update auth_otp_challenges set invalidated_at = now() where id = challenge.id;
    insert into audit_logs (user_id, action, entity_type, entity_id, after_data)
      values (challenge.user_id, 'otp_verification_failed', 'otp_challenge', challenge.id::text,
              jsonb_build_object('reason', 'too_many_attempts'));
    return jsonb_build_object('error','OTP_TOO_MANY_ATTEMPTS');
  end if;

  if challenge.code_verifier <> trim(p_code_verifier) then
    update auth_otp_challenges
      set attempt_count = attempt_count + 1,
          invalidated_at = case when attempt_count + 1 >= p_max_attempts then now() else invalidated_at end
      where id = challenge.id;
    insert into audit_logs (user_id, action, entity_type, entity_id, after_data)
      values (challenge.user_id, 'otp_verification_failed', 'otp_challenge', challenge.id::text,
              jsonb_build_object('reason', 'incorrect',
                                 'attemptsLeft', greatest(p_max_attempts - (challenge.attempt_count + 1), 0)));
    return jsonb_build_object('error','OTP_INCORRECT');
  end if;

  update auth_otp_challenges set consumed_at = now() where id = challenge.id;
  insert into audit_logs (user_id, action, entity_type, entity_id)
    values (challenge.user_id, 'otp_verification_succeeded', 'otp_challenge', challenge.id::text);

  -- A sign-in code proves the mailbox. A reset code does not count here: the old password still
  -- works until the reset is completed.
  if challenge.purpose = 'login' then
    update user_accounts set email_verified_at = coalesce(email_verified_at, now()) where id = challenge.user_id;
  end if;

  return jsonb_build_object('userId', challenge.user_id);
end$$;

-- Same body as 20261213010000, plus protection for the real owner of an unverified account.
create or replace function public.booking_email_code_verify(
  p_challenge_id uuid,p_code_verifier text,p_max_attempts integer,
  p_first_name text,p_last_name text,p_phone text,p_password_hash text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare verdict jsonb; email_value text; account user_accounts%rowtype; created boolean:=false; password_removed boolean:=false;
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
  if account.email_verified_at is null and not created then
    -- Nobody had proved this email before, so whoever chose the password may not own it.
    -- Remove that password and every session; the owner can set a new one through Forgot password.
    password_removed:=true;
    if length(coalesce(p_password_hash,''))<>60 then raise exception 'INVALID_REGISTRATION'; end if;
    update user_accounts set password_hash=p_password_hash,auth_version=auth_version+1 where id=account.id;
    update auth_otp_challenges set invalidated_at=now()
      where user_id=account.id and purpose='login' and consumed_at is null and invalidated_at is null;
    insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
      values(account.id,'unverified_account_claimed','user_account',account.id::text,
        jsonb_build_object('challengeId',p_challenge_id,'passwordRemoved',true,'sessionsRevoked',true));
  end if;
  update user_accounts set last_seen_at=now(),email_verified_at=coalesce(email_verified_at,now())
    where id=account.id returning * into account;
  insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
    values(account.id,'booking_email_verified','user_account',account.id::text,
      jsonb_build_object('challengeId',p_challenge_id,'accountCreated',created));
  return jsonb_build_object('userId',account.id,'email',account.email,'name',account.name,
    'authVersion',account.auth_version,'created',created,'passwordRemoved',password_removed);
end $$;

commit;
