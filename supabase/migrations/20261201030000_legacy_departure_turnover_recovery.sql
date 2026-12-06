begin;

-- Recovery for a recorded departure that has no linked turnover (for example,
-- a departure completed before automatic turnover creation). It creates one
-- checkout_cleaning turnover and aligns the room with the ordinary departure
-- rule, but only when no other stay occupies the room. It never changes the
-- stay, folio, assignment, or payments. Replays return the existing turnover.
create function public.front_desk_recover_departure_turnover(p_reservation_id text,p_staff_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  stay reservations%rowtype;
  room rooms%rowtype;
  task_id text;
  blocked boolean;
  created boolean:=false;
  room_status text;
begin
  perform hotel_actor(p_staff_user_id,array['front_desk']);

  -- Lock the reservation first, matching the departure lock order.
  select * into stay from reservations where id=p_reservation_id for update;
  if not found or stay.status<>'checked_out' then raise exception 'RESERVATION_NOT_CHECKOUT_READY'; end if;
  if not exists(select 1 from audit_logs where entity_type='reservation' and entity_id=stay.id
      and action='reservation_checkout') then
    raise exception 'DEPARTURE_NOT_RECORDED';
  end if;

  select id into task_id from housekeeping_tasks where source_type='checkout' and source_id=stay.id
    and task_type='checkout_cleaning' and status<>'cancelled' order by created_at desc,id desc limit 1;
  if task_id is not null then
    return jsonb_build_object('reservationId',stay.id,'roomId',stay.room_id,'roomNumber',stay.room_number,
      'housekeepingTaskId',task_id,'created',false);
  end if;

  perform pg_advisory_xact_lock(hashtextextended(stay.room_id,0));
  select * into room from rooms where id=stay.room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if room.status='occupied' or exists(
      select 1 from reservation_room_assignments a
        where a.room_id=room.id and a.status='active' and a.reservation_id<>stay.id)
     or exists(select 1 from reservations r
        where r.room_id=room.id and r.status='checked_in' and r.id<>stay.id) then
    raise exception 'ROOM_IN_USE';
  end if;

  blocked:=maintenance_room_is_blocked(room.id);
  room_status:=case when blocked then 'maintenance' else 'dirty' end;
  update rooms set status=room_status,housekeeping='dirty' where id=room.id;

  insert into housekeeping_tasks(room_id,room_number,reservation_id,task,task_type,priority,status,due,notes,source_type,source_id)
    values(room.id,room.number,stay.id,'Post-checkout room turnover','checkout_cleaning','high','pending',
      'Before next arrival','Recovered for a departure recorded without a turnover','checkout',stay.id)
    on conflict do nothing returning id into task_id;
  if task_id is null then
    select id into task_id from housekeeping_tasks where source_type='checkout' and source_id=stay.id
      and task_type='checkout_cleaning' and status<>'cancelled';
  else
    created:=true;
  end if;
  if task_id is null then raise exception 'TURNOVER_NOT_CREATED'; end if;
  update rooms set readiness_task_id=task_id where id=room.id;

  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
    values(p_staff_user_id,'checkout_turnover_recovered','reservation',stay.id,
      jsonb_build_object('roomStatus',room.status,'housekeeping',room.housekeeping),
      jsonb_build_object('housekeepingTaskId',task_id,'roomStatus',room_status,'maintenanceBlocked',blocked));
  return jsonb_build_object('reservationId',stay.id,'roomId',room.id,'roomNumber',room.number,
    'roomStatus',room_status,'housekeepingTaskId',task_id,'created',created);
end
$$;

revoke all on function public.front_desk_recover_departure_turnover(text,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.front_desk_recover_departure_turnover(text,uuid) to service_role;

notify pgrst,'reload schema';
commit;
