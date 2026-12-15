-- Approving a maintenance guest request no longer fails when its booking has a room but no
-- room number saved.
--
-- create_maintenance_for_guest_request copied reservations.room_number into the new work
-- order, whose room_number is required. A booking that carried room_id without room_number
-- made the approval fail with a not-null error. The room number now comes from the room record
-- (rooms.number), falling back to the booking's copy; everything else in the function is the
-- body from 20261103120000.
--
-- Data: bookings that have a room but no room number get that room's number. Only empty values
-- are filled; nothing is overwritten. One audit row lists the booking ids that were filled.
-- A booking with no room at all still cannot open a work order (unchanged).
begin;

create or replace function public.create_maintenance_for_guest_request()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare r reservations%rowtype; room_no text;
begin
  if new.department<>'maintenance' or new.approval_status<>'approved' or new.status in ('cancelled','completed') then return new; end if;
  if new.reservation_id is not null then select * into r from reservations where id=new.reservation_id; end if;
  -- The room record is the authority for the number; the booking's copy can be missing.
  if r.room_id is not null then select number into room_no from rooms where id=r.room_id; end if;
  room_no := coalesce(room_no, r.room_number);
  insert into maintenance_orders(room_id,room_number,reservation_id,guest_request_id,target_type,target_label,issue,category,priority,status,serviceability_impact,source_type,source_id)
  values(r.room_id,room_no,new.reservation_id,new.id,'room',room_no,new.request,'Guest request',
    case when new.priority in ('low','normal','high','urgent','critical') then new.priority else 'normal' end,
    'open','serviceable','guest_request',new.id::text)
  on conflict (guest_request_id) where guest_request_id is not null do nothing;
  return new;
end
$function$;

revoke all on function public.create_maintenance_for_guest_request() from public, anon, authenticated;
grant execute on function public.create_maintenance_for_guest_request() to service_role;

with filled as (
  update reservations rv set room_number=rm.number
  from rooms rm
  where rm.id=rv.room_id and rv.room_id is not null and rv.room_number is null
  returning rv.id
)
insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
select null,'backfill_reservation_room_number','reservation','migration:20261215110000',
  jsonb_build_object('reservationIds',jsonb_agg(id order by id),'count',count(*))
from filled having count(*)>0;

notify pgrst,'reload schema';
commit;
