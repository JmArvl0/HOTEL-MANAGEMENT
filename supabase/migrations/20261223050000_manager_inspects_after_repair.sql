-- Who checks a room before it is Ready. Needs 20261223040000.
--
--   * A cleaning can only be finished with a complete checklist. The room is then Ready
--     directly. When the housekeeper found damage, a problem report must exist first.
--   * The Manager inspects a room only when it comes back from a high, urgent or critical
--     repair block. The policy housekeeping_inspection_required now switches this rule.
--     A report that Maintenance found usable before confirming a block is a false alarm
--     and needs no inspection.
--   * Only a Manager records an inspection result.
--   * A Manager can send any Ready room without a guest back for cleaning, with a reason.
--
-- No existing row changes. Rooms already waiting for inspection keep waiting, and a Manager
-- passes or fails them. A newer cleaning of the same room replaces that inspection.

alter table public.rooms add column manager_inspection_required boolean not null default false;

create function public.require_manager_inspection_after_repair() returns trigger
language plpgsql security definer set search_path=public as $$
declare room rooms%rowtype; v_task text;
begin
  if not coalesce((select housekeeping_inspection_required from hotel_operational_policies where key='default'),true) then
    return new;
  end if;
  select * into room from rooms where id=new.room_id for update;
  if not found then return new; end if;
  update rooms set manager_inspection_required=true where id=room.id;
  -- A clean room with no cleaning ahead goes straight to inspection. In every other case the
  -- next cleaning ends in one, also when a guest is still in the room.
  if room.housekeeping='clean' and room.status<>'occupied' and not (new.status='resolved' and coalesce(new.cleanup_required,false)) then
    insert into housekeeping_tasks(room_id,room_number,task,task_type,priority,status,due,notes,source_type,inspection_status)
      values(room.id,room.number,'Inspection after repair','inspection','high','assigned','Before room readiness',
        'Repair finished: '||new.issue,'maintenance_order','pending') returning id into v_task;
    update rooms set housekeeping='inspection',readiness_task_id=v_task,
      status=case when status in ('available','reserved') then 'dirty' else status end where id=room.id;
  end if;
  return new;
end $$;

create trigger require_manager_inspection_after_repair after update of status,serviceability_impact on public.maintenance_orders
  for each row when (new.room_id is not null and new.priority in ('high','urgent','critical')
    and old.status in ('open','assigned','in_progress','waiting_parts','deferred')
    and old.serviceability_impact in ('blocked','out_of_service')
    and (new.status in ('resolved','completed')
      or (new.serviceability_impact='serviceable' and old.serviceability_decided_at is not null)))
  execute function public.require_manager_inspection_after_repair();
revoke all on function public.require_manager_inspection_after_repair() from public, anon, authenticated;

-- Same function as 20261201010000, plus the checklist and the narrower inspection rule.
create or replace function public.housekeeping_complete_task(p_task_id text,p_checklist jsonb,p_notes text,p_staff_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  actor text;
  task housekeeping_tasks%rowtype;
  room rooms%rowtype;
  vacant_clean boolean;
  changes_room boolean;
  needs_inspection boolean;
  blocked boolean;
  next_state text;
begin
  actor:=hotel_actor(p_staff_user_id,array['housekeeping','owner','admin']);
  select * into task from housekeeping_tasks where id=p_task_id for update;
  if not found then raise exception 'TASK_NOT_FOUND'; end if;
  if task.status<>'in_progress' then raise exception 'TASK_NOT_COMPLETABLE'; end if;
  if task.started_by is distinct from p_staff_user_id and actor='housekeeping' then
    raise exception 'TASK_ASSIGNED_TO_ANOTHER_WORKER';
  end if;
  if task.task_type not in ('guest_request','inspection') then
    if not coalesce(p_checklist @> '{"bed_and_linen":true,"bathroom":true,"trash":true,"amenities":true}'::jsonb
        and jsonb_typeof(p_checklist->'damage_found')='boolean',false) then
      raise exception 'CHECKLIST_INCOMPLETE';
    end if;
    if (p_checklist->>'damage_found')::boolean
      and not exists(select 1 from maintenance_orders where housekeeping_task_id=task.id) then
      raise exception 'DAMAGE_REPORT_REQUIRED';
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(task.room_id,0));
  select * into room from rooms where id=task.room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  vacant_clean:=task.task_type in ('checkout_cleaning','reclean','maintenance_cleanup','room_preparation');
  if vacant_clean and room.status in ('occupied','reserved') then raise exception 'ROOM_STATE_CHANGED'; end if;
  changes_room:=(vacant_clean and (room.readiness_task_id=task.id
      or (room.readiness_task_id is null and room.housekeeping='cleaning')))
    or (task.task_type='stayover_cleaning' and room.status='occupied'
      and (task.reservation_id is null or exists(select 1 from reservations where id=task.reservation_id
        and room_id=room.id and status='checked_in')));
  needs_inspection:=changes_room and vacant_clean and room.manager_inspection_required;
  blocked:=maintenance_room_is_blocked(room.id);
  next_state:=case when not changes_room then room.housekeeping when needs_inspection then 'inspection' else 'clean' end;
  update housekeeping_tasks
    set status='completed',completed_at=now(),completed_by=p_staff_user_id,checklist=coalesce(p_checklist,'{}'),
        notes=concat_ws(E'\n',notes,nullif(trim(p_notes),'')),
        inspection_status=case when needs_inspection then 'pending' else 'not_required' end,
        version=version+1,updated_at=now()
    where id=task.id;
  if changes_room then
    update rooms set housekeeping=next_state,
      readiness_task_id=case when vacant_clean then task.id else readiness_task_id end,
      status=case when not vacant_clean then status when blocked then 'maintenance'
        when status in ('dirty','maintenance') then 'available' else status end
      where id=room.id;
    if vacant_clean then
      -- This cleaning replaces any older inspection still waiting on the room.
      update housekeeping_tasks set
        status=case when status='completed' then status else 'cancelled' end,
        inspection_status='not_required',inspection_reason='Replaced by a newer cleaning',version=version+1,updated_at=now()
        where room_id=room.id and id<>task.id and inspection_status='pending'
          and (status='completed' or task_type='inspection');
      if not needs_inspection and not blocked then
        insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
          values(p_staff_user_id,'housekeeping_room_ready','room',room.id,
            jsonb_build_object('taskId',task.id,'inspectionStatus','not_required','cleanedBy',p_staff_user_id));
      end if;
    end if;
  end if;
  if task.guest_request_id is not null then
    update guest_requests set status='completed' where id=task.guest_request_id and status<>'completed';
  end if;
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
    values(p_staff_user_id,'housekeeping_complete_task','housekeeping_task',task.id,
      jsonb_build_object('status',task.status),
      jsonb_build_object('status','completed','maintenanceBlocked',blocked,'roomStateChanged',changes_room));
  return jsonb_build_object('taskId',task.id,'status','completed','roomState',next_state,
    'maintenanceBlocked',blocked,'roomStateChanged',changes_room);
end
$$;

-- Same function as 20261223040000, for the Manager only, and only while the room waits.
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
    and role='manager') then raise exception 'HOUSEKEEPING_INSPECTION_FORBIDDEN'; end if;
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
    or room.housekeeping<>'inspection'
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
    update rooms set housekeeping='clean',manager_inspection_required=false,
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

create function public.manager_send_room_back(p_room_id text,p_reason text,p_idempotency_key uuid,p_manager_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare room rooms%rowtype; v_task text; payload jsonb; result jsonb;
begin
  perform hotel_actor(p_manager_user_id,array['manager']);
  if nullif(trim(p_reason),'') is null then raise exception 'REASON_REQUIRED'; end if;
  payload:=jsonb_build_object('reason',trim(p_reason));
  result:=hotel_request_result(p_idempotency_key,'manager_send_room_back',p_room_id,p_manager_user_id,payload);
  if result is not null then return result; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_room_id,0));
  select * into room from rooms where id=p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if not room.administratively_active or room.status not in ('available','reserved') or room.housekeeping<>'clean'
    or maintenance_room_is_blocked(room.id)
    or exists(select 1 from reservations where room_id=room.id and status='checked_in') then
    raise exception 'ROOM_NOT_READY_TO_CHECK';
  end if;
  insert into housekeeping_tasks(room_id,room_number,task,task_type,priority,status,due,notes,source_type)
    values(room.id,room.number,'Clean again after Manager check','reclean','high','pending','Before next arrival',
      'Manager check: '||trim(p_reason),'manager_check') returning id into v_task;
  update rooms set status='dirty',housekeeping='reclean_required' where id=room.id;
  result:=jsonb_build_object('taskId',v_task,'roomId',room.id,'roomState','reclean_required');
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
    values(p_manager_user_id,'manager_send_room_back','room',room.id,
      jsonb_build_object('status',room.status,'housekeeping',room.housekeeping),result||payload);
  insert into hotel_operation_requests(id,action,entity,actor,payload,result)
    values(p_idempotency_key,'manager_send_room_back',p_room_id,p_manager_user_id,payload,result);
  return result;
end
$$;

revoke all on function public.housekeeping_complete_task(text,jsonb,text,uuid), public.housekeeping_inspect_task(text,text,text,uuid,uuid),
  public.manager_send_room_back(text,text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.housekeeping_complete_task(text,jsonb,text,uuid), public.housekeeping_inspect_task(text,text,text,uuid,uuid),
  public.manager_send_room_back(text,text,uuid,uuid) to service_role;
notify pgrst, 'reload schema';
