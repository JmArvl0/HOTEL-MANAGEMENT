-- After-midnight check-in (local; not applied to any database yet).
--
-- A guest arriving after midnight on the last night of the stay (local date
-- equal to check_out) was refused with OUTSIDE_CHECKIN_WINDOW. Check-in now
-- stays open while the hotel's open operating day is before check_out (the
-- night audit for the last night has not closed); when operating-day tracking
-- is inactive, until check_out's check-out time. Every other rule is kept:
-- full bodies are the 20261102010000 versions (front_desk_check_in also takes
-- the operating-day lock first, matching the posting-lock convention) and, for
-- express_qr_self_check_in, the 20261122010000 token lookup patch.
begin;

create function public.hotel_check_in_window_open(
  p_check_out date, p_local_now timestamp, p_operating_date date, p_policy jsonb
) returns boolean language sql stable set search_path=public as $$
  select p_local_now::date < p_check_out
    or (p_operating_date is not null and p_operating_date < p_check_out)
    or (p_operating_date is null
      and p_local_now < p_check_out + coalesce((p_policy->>'checkOutTime')::time,'12:00'::time));
$$;
revoke all on function public.hotel_check_in_window_open(date,timestamp,date,jsonb) from public,anon,authenticated;
grant execute on function public.hotel_check_in_window_open(date,timestamp,date,jsonb) to service_role;

create or replace function public.front_desk_check_in(p_reservation_id text,p_room_id text,p_staff_user_id uuid)returns void language plpgsql security definer set search_path=public as $$
declare actor text;r reservations%rowtype;room rooms%rowtype;i invoices%rowtype;policy jsonb;tz text;local_now timestamp;assignment reservation_room_assignments%rowtype;early_approved boolean;type_mismatch boolean;appr manager_approval_requests%rowtype;t room_types%rowtype;new_total numeric;diff numeric;early_blocked boolean;eta_time time;eta_ok boolean;open_day date;begin
perform public.hotel_lock_operating_day();
select role into actor from user_accounts where id=p_staff_user_id and active;if actor is null or actor not in('owner','admin','front_desk')then raise exception'CHECKIN_FORBIDDEN';end if;perform expire_booking_holds();
select * into r from reservations where id=p_reservation_id for update;if not found or r.status<>'confirmed'then raise exception'RESERVATION_NOT_CHECKIN_READY';end if;if r.guest_id is null or nullif(trim(r.guest_name),'')is null then raise exception'GUEST_DETAILS_REQUIRED';end if;
if lower(coalesce(r.source,''))='website'and coalesce(r.deposit_required,0)>0 and(coalesce(r.deposit,0)<r.deposit_required or r.payment_status not in('partial','paid','credit'))then raise exception'RESERVATION_DEPOSIT_REQUIRED';end if;
policy:=coalesce(r.operational_policy_snapshot,current_operational_policy_snapshot());tz:=coalesce(policy->>'hotelTimezone','Asia/Manila');local_now:=now()at time zone tz;early_approved:=coalesce(r.early_check_in_approved_until>now(),false);eta_time:=case when coalesce(trim(r.expected_arrival),'')~'^([01][0-9]|2[0-3]):[0-5][0-9]$' then trim(r.expected_arrival)::time else null end;eta_ok:=eta_time is not null and local_now::date=r.check_in and local_now::time>=eta_time;early_blocked:=local_now<(r.check_in+coalesce((policy->>'checkInTime')::time,'15:00'::time))and not coalesce((policy->>'earlyCheckInAllowed')::boolean,false)and not early_approved;
-- After-midnight arrivals: the stay's last night remains open while the
-- hotel's operating day (night audit not yet closed) is before checkout; with
-- operating-day tracking inactive, until checkout day's check-out time.
select operating_date into open_day from hotel_operational_policies where key='default';
if local_now::date<r.check_in or not hotel_check_in_window_open(r.check_out,local_now,open_day,policy) then raise exception'OUTSIDE_CHECKIN_WINDOW';end if;if early_blocked and not eta_ok then raise exception'EARLY_CHECKIN_NOT_ALLOWED';end if;
if coalesce((policy->>'validIdRequired')::boolean,true)and r.identity_status<>'verified'then raise exception'IDENTITY_VERIFICATION_REQUIRED';end if;select * into i from invoices where reservation_id=r.id for update;if not found then raise exception'FOLIO_NOT_FOUND';end if;if coalesce(i.balance,0)>0 then raise exception'REMAINING_BALANCE_REQUIRED';end if;
select * into room from rooms where id=p_room_id or number=p_room_id limit 1 for update;if not found then raise exception'ROOM_TYPE_MISMATCH';end if;if not coalesce(room.administratively_active,true)then raise exception'ROOM_INACTIVE';end if;type_mismatch:=(room.type<>r.room_type);if room.status<>'available'or room.housekeeping<>'clean'then raise exception'ROOM_NOT_READY';end if;if maintenance_room_is_blocked(room.id)then raise exception'ROOM_UNDER_MAINTENANCE';end if;
if exists(select 1 from reservation_room_assignments where room_id=room.id and reservation_id<>r.id and status='active'and check_in<r.check_out and check_out>r.check_in)then raise exception'ROOM_ALREADY_ASSIGNED';end if;
if type_mismatch then
 select * into appr from manager_approval_requests where reservation_id=r.id and request_type='room_type_exception' and status='approved' and execution_status='awaiting_execution' and requested_action->>'roomType'=room.type order by requested_at desc limit 1;
 if appr.id is null then raise exception'ROOM_TYPE_MISMATCH';end if;
 if appr.requested_action->'financials'is null then raise exception'APPROVAL_STALE';end if;
 select * into t from room_types where name=room.type and active;if not found then raise exception'ROOM_TYPE_EXCEPTION_TYPE_UNAVAILABLE';end if;
 -- The request-time snapshot governs (historically reproducible even if base rates later
 -- change); only the night count is re-derived so a date change cannot silently
 -- invalidate the approved numbers.
 if coalesce((appr.requested_action->'financials'->>'nights')::int,0)<>(r.check_out-r.check_in)then raise exception'APPROVAL_STALE';end if;
 diff:=round(coalesce((appr.requested_action->'financials'->>'difference')::numeric,0),2);
 if coalesce(appr.requested_action->'financials'->>'responsibility','')='guest'and diff>0 then
  if appr.guest_accepted_at is null then raise exception'ROOM_TYPE_EXCEPTION_ACCEPTANCE_REQUIRED';end if;
  new_total:=round(coalesce((appr.requested_action->'financials'->>'targetTotal')::numeric,0),2);
 else
  new_total:=r.total;
 end if;
end if;
select * into assignment from reservation_room_assignments where reservation_id=r.id and status='active'for update;if found and assignment.room_id<>room.id then update reservation_room_assignments set status='reassigned',released_at=now(),reason='Changed during check-in'where id=assignment.id;assignment.id:=null;end if;
if assignment.id is null then insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,assigned_by,reason)values(r.id,room.id,r.check_in,r.check_out,p_staff_user_id,'Check-in assignment');end if;
update reservations set room_id=room.id,room_number=room.number,room_type=room.type,status='checked_in',checked_in_at=coalesce(checked_in_at,now()),total=case when appr.id is null then r.total else new_total end where id=r.id;update rooms set status='occupied'where id=room.id;
if appr.id is not null then
 update manager_approval_requests set execution_status='executed',executed_by=p_staff_user_id,executed_at=now(),version=version+1,updated_at=now()where id=appr.id;
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data)values(p_staff_user_id,'execute_room_type_exception','manager_approval',appr.id::text,jsonb_build_object('reservationId',r.id,'previousRoomType',r.room_type,'roomType',room.type,'room',room.number,'newTotal',new_total,'reasonCode',appr.requested_action->'financials'->>'reasonCode','responsibility',appr.requested_action->'financials'->>'responsibility','hotelAbsorbedAmount',case when coalesce(appr.requested_action->'financials'->>'responsibility','')='hotel'then round(coalesce((appr.requested_action->'financials'->>'targetTotal')::numeric,0)-coalesce((appr.requested_action->'financials'->>'originalTotal')::numeric,0),2)else 0 end,'guestPaidDifference',case when coalesce(appr.requested_action->'financials'->>'responsibility','')='guest'then diff else 0 end));
end if;
insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)values(p_staff_user_id,'reservation_check_in','reservation',r.id,jsonb_build_object('status',r.status,'roomId',r.room_id),jsonb_build_object('status','checked_in','roomId',room.id,'room',room.number,'managerEarlyApproval',early_approved,'earlyCheckInViaEta',early_blocked and eta_ok));end$$;

create or replace function public.express_qr_self_check_in(p_qr_token_hash text, p_user_id uuid)
returns table(reservation_id text, room_number text, room_floor text, digital_key text)
language plpgsql security definer set search_path=public as $$
declare actor text; tok qr_tokens%rowtype; r reservations%rowtype;
  room rooms%rowtype; i invoices%rowtype; policy jsonb; tz text;
  local_now timestamp; key_plain text; open_day date;
begin
  select role into actor from user_accounts where id = p_user_id and active;
  if actor is null or actor <> 'guest' then raise exception 'SELF_CHECKIN_FORBIDDEN'; end if;
  if nullif(trim(coalesce(p_qr_token_hash,'')),'') is null
    or length(p_qr_token_hash) <> 64 then raise exception 'SELF_CHECKIN_INVALID_QR'; end if;
  select * into tok from qr_tokens
    where token_hash = p_qr_token_hash and resource_type = 'reservation'
      and purpose = 'check_in' and revoked_at is null
      and (expires_at is null or expires_at > now()) for share;
  if not found then raise exception 'SELF_CHECKIN_INVALID_QR'; end if;
  select * into r from reservations where id = tok.resource_id for update;
  if not found or r.user_id is distinct from p_user_id then raise exception 'SELF_CHECKIN_FORBIDDEN'; end if;
  if r.status <> 'confirmed' then raise exception 'SELF_CHECKIN_NOT_CONFIRMED'; end if;
  if r.identity_status <> 'verified' then raise exception 'SELF_CHECKIN_ID_UNVERIFIED'; end if;
  select inv.* into i from invoices inv where inv.reservation_id = r.id for update;
  if not found then raise exception 'FOLIO_NOT_FOUND'; end if;
  if coalesce(i.balance,0) > 0 then raise exception 'SELF_CHECKIN_BALANCE_DUE'; end if;
  policy := coalesce(r.operational_policy_snapshot, current_operational_policy_snapshot());
  tz := coalesce(policy->>'hotelTimezone','Asia/Manila');
  local_now := now() at time zone tz;
  select operating_date into open_day from hotel_operational_policies where key = 'default';
  if local_now::date < r.check_in
     or not hotel_check_in_window_open(r.check_out, local_now, open_day, policy) then
    raise exception 'SELF_CHECKIN_OUTSIDE_WINDOW';
  end if;
  if local_now < (r.check_in + coalesce((policy->>'checkInTime')::time,'15:00'::time))
    and not coalesce(r.early_check_in_approved_until > now(),false)
    and not coalesce((policy->>'earlyCheckInAllowed')::boolean,false) then
    raise exception 'SELF_CHECKIN_TOO_EARLY';
  end if;
  if r.room_id is null then raise exception 'SELF_CHECKIN_NO_ROOM'; end if;
  select * into room from rooms where id = r.room_id for update;
  if not found or not coalesce(room.administratively_active,true) or room.status <> 'available' or room.housekeeping <> 'clean' then
    raise exception 'SELF_CHECKIN_ROOM_NOT_READY';
  end if;
  if maintenance_room_is_blocked(room.id) then
    raise exception 'SELF_CHECKIN_ROOM_NOT_READY';
  end if;
  key_plain := encode(gen_random_bytes(24),'hex');
  update reservations set status = 'checked_in',
    checked_in_at = coalesce(checked_in_at, now()),
    digital_key_hash = encode(digest(key_plain,'sha256'),'hex')
    where id = r.id;
  update rooms set status = 'occupied' where id = room.id;
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
  values (p_user_id,'express_self_check_in','reservation',r.id,
    jsonb_build_object('status','confirmed','room',room.number),
    jsonb_build_object('status','checked_in','room',room.number));
  insert into qr_scan_events(qr_token_id,scanner_user_id,scanner_role,resource_type,resource_id,action,result)
  values (tok.id,p_user_id,'guest','reservation',r.id,'express_check_in','authorized');
  return query select r.id, room.number, room.floor::text, key_plain;
end$$;

revoke all on function public.front_desk_check_in(text,text,uuid) from public,anon,authenticated;
grant execute on function public.front_desk_check_in(text,text,uuid) to service_role;
revoke all on function public.express_qr_self_check_in(text,uuid) from public,anon,authenticated;
grant execute on function public.express_qr_self_check_in(text,uuid) to service_role;

commit;
