-- A guest sees the new price before a booking changes.
--
-- 1. customer_preview_reservation_change works out the price and whether the hotel must review
--    the change. It writes nothing.
-- 2. customer_confirm_reservation_change sends the change with what the guest was shown. If the
--    total, or who decides, is no longer the same, everything is undone and the guest is asked again.
--
-- customer_request_reservation_change is unchanged, so the app before this one keeps working.
-- No row changes.
begin;

create function public.customer_preview_reservation_change(
  p_user_id uuid, p_reservation_id text, p_check_in date, p_check_out date, p_room_type text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r reservations%rowtype;
  policy jsonb;
  cin date;
  cout date;
  room_type_name text;
  plan jsonb;
begin
  if not exists (select 1 from user_accounts where id = p_user_id and active and role = 'guest') then
    raise exception 'CUSTOMER_ACCESS_REQUIRED';
  end if;
  select * into r from reservations where id = p_reservation_id and user_id = p_user_id;
  if not found then raise exception 'RESERVATION_NOT_FOUND'; end if;
  if exists (select 1 from reservation_change_requests where reservation_id = r.id and status in ('pending', 'approved')) then
    raise exception 'CHANGE_ALREADY_OPEN';
  end if;
  -- The same defaults and rules as customer_request_reservation_change.
  policy := coalesce(r.operational_policy_snapshot, current_operational_policy_snapshot());
  cin := coalesce(p_check_in, r.check_in);
  cout := coalesce(p_check_out, r.check_out);
  room_type_name := coalesce(nullif(trim(p_room_type), ''), r.room_type);
  plan := hotel_reservation_amendment(r, cin, cout, room_type_name, r.guests, null, null, p_user_id, 'Price preview', false, null);
  perform stay_rule_enforce_change(r, cin, cout, room_type_name);
  return jsonb_build_object(
    'calculatedTotal', plan->'calculatedTotal', 'paymentDifference', plan->'paymentDifference',
    'requiresReview', r.check_in - hotel_today(policy) <= coalesce((policy->>'selfServiceModificationDays')::integer, 3)
      or (plan->>'roomChoiceRequired')::boolean);
end $$;

create function public.customer_confirm_reservation_change(
  p_user_id uuid, p_reservation_id text, p_check_in date, p_check_out date, p_room_type text,
  p_guests integer, p_special_requests text, p_reason text, p_idempotency_key uuid,
  p_expected_total numeric, p_expected_review boolean
) returns jsonb language plpgsql security definer set search_path = public as $$
declare result jsonb;
begin
  result := customer_request_reservation_change(p_user_id, p_reservation_id, p_check_in, p_check_out, p_room_type,
    p_guests, p_special_requests, p_reason, p_idempotency_key);
  -- 'not_required' marks a change that was made at once.
  if (result->>'calculatedTotal')::numeric is distinct from p_expected_total
    or (result->>'executionStatus' is distinct from 'not_required') is distinct from p_expected_review then
    raise exception 'CHANGE_PREVIEW_MOVED';
  end if;
  return result;
end $$;

revoke all on function public.customer_preview_reservation_change(uuid, text, date, date, text) from public, anon, authenticated;
grant execute on function public.customer_preview_reservation_change(uuid, text, date, date, text) to service_role;
revoke all on function public.customer_confirm_reservation_change(uuid, text, date, date, text, integer, text, text, uuid, numeric, boolean) from public, anon, authenticated;
grant execute on function public.customer_confirm_reservation_change(uuid, text, date, date, text, integer, text, text, uuid, numeric, boolean) to service_role;

commit;
