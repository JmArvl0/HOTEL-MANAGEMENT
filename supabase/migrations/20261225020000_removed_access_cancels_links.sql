-- Suspending or deactivating an account cancels its unused setup and reset links.
-- Before this, a link issued earlier in the hour could switch a removed account back on.
-- Changes no rows.
begin;

do $$
declare body text; changed text;
begin
  select pg_get_functiondef('public.admin_change_account_status(uuid,text,text,integer,uuid)'::regprocedure) into body;
  if position('account_recovery_tokens' in body) = 0 then
    changed := replace(body, ' insert into audit_logs(user_id,action,',
      ' if p_status<>''active'' then update account_recovery_tokens set used_at=now() where user_id=t.id and used_at is null;end if;
 insert into audit_logs(user_id,action,');
    if changed = body then raise exception 'ACCOUNT_STATUS_CHANGED'; end if;
    execute changed;
  end if;
end $$;

commit;
