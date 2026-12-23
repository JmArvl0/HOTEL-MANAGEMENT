-- A high, urgent or critical problem reported on a room blocks that room at once. Before
-- this, the room could still be assigned until Maintenance recorded the cause.
--
--   * It uses the existing block (serviceability_impact), so every check on assigning,
--     checking in and selling a room already respects it.
--   * Raising the priority of an open report to these levels blocks the room too, also when
--     Maintenance had said it was usable. Lowering a priority never releases a room.
--   * An occupied room keeps its guest and an assigned booking keeps its room.
--   * Maintenance releases it by fixing it or by recording that it is usable. A report that
--     blocks a room cannot be cancelled, and the room cannot pass inspection.
-- Planned equipment service is not a reported problem and never blocks. Reports already open
-- are not changed.

create function public.block_room_for_serious_problem() returns trigger
language plpgsql set search_path = public as $$
declare v_levels text[] := array['low','normal','high','urgent','critical'];
begin
  if tg_op = 'UPDATE' and new.status = 'cancelled' and old.status <> 'cancelled'
    and old.room_id is not null and old.serviceability_impact in ('blocked','out_of_service') then
    raise exception 'WORK_ORDER_BLOCKS_ROOM';
  end if;
  if new.room_id is not null and new.priority in ('high','urgent','critical')
    and new.serviceability_impact = 'serviceable' and new.source_type is distinct from 'preventive_asset'
    and new.status in ('open','assigned','in_progress','waiting_parts','deferred')
    and (tg_op = 'INSERT' or array_position(v_levels, new.priority) > coalesce(array_position(v_levels, old.priority), 0)) then
    new.serviceability_impact := 'blocked';
    new.serviceability_reason := 'Serious problem reported. Maintenance has not checked it yet.';
    new.serviceability_decided_by := null;
    new.serviceability_decided_at := null;
  end if;
  return new;
end $$;

create trigger block_room_for_serious_problem before insert or update of priority, status on public.maintenance_orders
  for each row execute function public.block_room_for_serious_problem();

-- The room row is locked here, so a room being assigned at the same moment is either
-- assigned first or refused.
create function public.hold_room_with_serious_problem() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.serviceability_impact <> 'serviceable' then return new; end if;
  perform 1 from rooms where id = new.room_id for update;
  update rooms set status = 'maintenance' where id = new.room_id and status not in ('occupied','reserved');
  insert into maintenance_order_events(order_id, event_type, from_status, to_status, note, metadata)
  values (new.id, 'room_blocked', new.status, new.status, new.serviceability_reason,
    jsonb_build_object('roomId', new.room_id, 'priority', new.priority, 'automatic', true));
  insert into audit_logs(user_id, action, entity_type, entity_id, after_data)
  values (case when tg_op = 'INSERT' then new.reported_by end, 'maintenance_block_room', 'room', new.room_id,
    jsonb_build_object('orderId', new.id, 'priority', new.priority, 'automatic', true));
  return new;
end $$;

create trigger hold_room_with_serious_problem after insert or update of priority on public.maintenance_orders
  for each row when (new.room_id is not null and new.serviceability_impact = 'blocked' and new.serviceability_decided_at is null
    and new.priority in ('high','urgent','critical') and new.status in ('open','assigned','in_progress','waiting_parts','deferred'))
  execute function public.hold_room_with_serious_problem();

revoke all on function public.block_room_for_serious_problem() from public, anon, authenticated;
revoke all on function public.hold_room_with_serious_problem() from public, anon, authenticated;

-- Same function as 20261201010000, except that a blocked room is refused when it passes.
create or replace function public.housekeeping_inspect_task(
  p_task_id text,p_result text,p_reason text,p_idempotency_key uuid,p_staff_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  task housekeeping_tasks%rowtype;
  room rooms%rowtype;
  blocked boolean;
  reclean_id text;
  payload jsonb;
  result jsonb;
begin
  if not exists(select 1 from user_accounts where id=p_staff_user_id and active
    and account_status='active' and not coalesce(recovery_required,false)
    and role in ('housekeeping','owner','admin')) then raise exception 'HOUSEKEEPING_INSPECTION_FORBIDDEN'; end if;
  if p_result is null or p_result not in ('passed','failed')
    or (p_result='failed' and nullif(trim(p_reason),'') is null) then
    raise exception 'INVALID_INSPECTION_RESULT';
  end if;
  payload:=jsonb_build_object('result',p_result,'reason',nullif(trim(p_reason),''));
  if p_idempotency_key is not null then
    result:=hotel_request_result(p_idempotency_key,'housekeeping_inspection',p_task_id,p_staff_user_id,payload);
    if result is not null then return result; end if;
  end if;
  select * into task from housekeeping_tasks where id=p_task_id for update;
  if not found then raise exception 'TASK_NOT_FOUND'; end if;
  if task.inspection_status<>'pending' or not (task.status='completed'
    or (task.task_type='inspection' and task.status in ('assigned','in_progress'))) then
    raise exception 'INSPECTION_ALREADY_RECORDED';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(task.room_id,0));
  select * into room from rooms where id=task.room_id for update;
  if not found or room.status in ('occupied','reserved') then raise exception 'ROOM_NOT_VACANT_FOR_READINESS'; end if;
  if task.task_type in ('guest_request','stayover_cleaning')
    or (room.readiness_task_id is not null and room.readiness_task_id<>task.id)
    or (task.task_type<>'inspection' and room.housekeeping<>'inspection')
    or (room.readiness_task_id is null and task.task_type<>'inspection' and exists (
      select 1 from housekeeping_tasks newer where newer.room_id=room.id and newer.id<>task.id
        and newer.task_type in ('checkout_cleaning','reclean','maintenance_cleanup','room_preparation')
        and newer.status='completed' and newer.completed_at>task.completed_at
    )) then
    raise exception 'INSPECTION_STALE';
  end if;
  blocked:=maintenance_room_is_blocked(room.id);
  if blocked and p_result='passed' then raise exception 'ROOM_UNDER_MAINTENANCE'; end if;
  update housekeeping_tasks set status='completed',completed_at=coalesce(completed_at,now()),
    completed_by=coalesce(completed_by,p_staff_user_id),inspection_status=p_result,inspected_by=p_staff_user_id,
    inspected_at=now(),inspection_reason=nullif(trim(p_reason),''),version=version+1,updated_at=now()
    where id=task.id;
  if p_result='failed' then
    update rooms set housekeeping='reclean_required',
      status=case when blocked then 'maintenance' else 'dirty' end where id=room.id;
    insert into housekeeping_tasks(room_id,room_number,task,task_type,priority,status,due,notes,source_type,source_id,parent_task_id,idempotency_key)
      values(room.id,room.number,'Reclean after failed inspection','reclean','high','pending','Before next arrival',
        'Inspection failed: '||trim(p_reason),'inspection',task.id,task.id,p_idempotency_key)
      returning id into reclean_id;
  else
    update rooms set housekeeping='clean',
      status=case when status in ('dirty','maintenance') then 'available' else status end where id=room.id;
    insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
      values(p_staff_user_id,'housekeeping_room_ready','room',room.id,jsonb_build_object('taskId',task.id,'inspectionStatus','passed'));
  end if;
  result:=jsonb_build_object('taskId',task.id,'status','completed','inspectionStatus',p_result,
    'roomState',case when p_result='failed' then 'reclean_required' else 'clean' end,
    'maintenanceBlocked',blocked,'recleanTaskId',reclean_id);
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
    values(p_staff_user_id,'housekeeping_inspect_task','housekeeping_task',task.id,
      jsonb_build_object('inspectionStatus',task.inspection_status,'roomState',room.housekeeping),result);
  if p_idempotency_key is not null then
    insert into hotel_operation_requests(id,action,entity,actor,payload,result)
      values(p_idempotency_key,'housekeeping_inspection',p_task_id,p_staff_user_id,payload,result);
  end if;
  return result;
end
$$;
revoke all on function public.housekeeping_inspect_task(text,text,text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.housekeeping_inspect_task(text,text,text,uuid,uuid) to service_role;
