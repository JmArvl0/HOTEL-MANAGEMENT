-- Unnumbered additive draft. Verify the migration ledger before assigning a version.
begin;

-- Do not expose event keys, addresses, provider IDs or write access to the table.
create or replace function public.pulse_last_reminder()
returns table(changed_at timestamptz, state text)
language sql stable security definer set search_path = '' as $$
  select d.changed_at, d.state from public.guest_email_deliveries d
    where d.event_key like 'stay-reminder:%'
    order by d.changed_at desc, d.event_key desc limit 1;
$$;

-- Unlike the normal idempotent claim this cannot insert a first delivery.
create or replace function public.pulse_retry_failed_reminder(p_key text)
returns integer
language sql security definer set search_path = '' as $$
  update public.guest_email_deliveries as d
  set state = 'sending', attempts = d.attempts + 1, changed_at = now()
  where d.event_key = p_key and p_key like 'stay-reminder:%'
    and d.state = 'failed' and d.attempts < 3
    and d.created_at > now() - interval '23 hours'
  returning d.attempts;
$$;

revoke all on function public.pulse_last_reminder(), public.pulse_retry_failed_reminder(text) from public, anon, authenticated;
grant execute on function public.pulse_last_reminder(), public.pulse_retry_failed_reminder(text) to service_role;
commit;
