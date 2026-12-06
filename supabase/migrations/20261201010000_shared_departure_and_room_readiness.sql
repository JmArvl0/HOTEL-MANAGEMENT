begin;

alter table public.rooms add column readiness_task_id text references public.housekeeping_tasks(id) on delete set null;
-- The approval that authorized a departure stays visible on its turnover.
alter table public.housekeeping_tasks add column checkout_approval_id uuid references public.manager_approval_requests(id) on delete set null;

-- The reservation row serializes both departure entry points. The audit keeps
-- the committed outcome even if the task is subsequently worked or cancelled.
-- Lock order (documented 2026-12-06): approval row when one executes, then
-- reservation, invoice, active assignment, room advisory lock, room row, and
-- document advisory locks last. Do not lock an approval after these rows.
create function public.hotel_complete_departure(p_reservation_id text,p_actor uuid,p_approval_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  stay reservations%rowtype;
  assignment reservation_room_assignments%rowtype;
  folio invoices%rowtype;
  room rooms%rowtype;
  task_id text;
  blocked boolean;
  room_status text;
  result jsonb;
begin
  select * into stay from reservations where id=p_reservation_id for update;
  if not found then raise exception 'RESERVATION_NOT_CHECKOUT_READY'; end if;
  if stay.status='checked_out' then
    select after_data into result from audit_logs
      where entity_type='reservation' and entity_id=stay.id and action='reservation_checkout'
        and after_data ? 'folioState'
      order by created_at desc limit 1;
    if result is not null then return result; end if;
    -- Historical checkout may predate a linked turnover. Report that fact
    -- without dispatching a new clean for a room that may now have another stay.
    select id into task_id from housekeeping_tasks
      where source_type='checkout' and source_id=stay.id and task_type='checkout_cleaning'
      order by created_at desc,id desc limit 1;
    select * into folio from invoices where reservation_id=stay.id;
    return jsonb_build_object('reservationId',stay.id,'status','checked_out',
      'roomId',stay.room_id,'roomNumber',stay.room_number,'housekeepingTaskId',task_id,
      'folioState',case when folio.balance is null then 'unavailable'
        when folio.balance>0 then 'outstanding' else 'settled' end,'balance',folio.balance);
  end if;
  if stay.status<>'checked_in' then raise exception 'RESERVATION_NOT_CHECKOUT_READY'; end if;
  select * into folio from invoices where reservation_id=stay.id for update;
  if not found or folio.balance is null then raise exception 'FOLIO_NOT_FOUND'; end if;
  if p_approval_id is null and folio.balance>0 then raise exception 'FOLIO_BALANCE_REQUIRED'; end if;
  select * into assignment from reservation_room_assignments
    where reservation_id=stay.id and status='active' for update;
  if not found or assignment.room_id is distinct from stay.room_id then
    raise exception 'ACTIVE_ASSIGNMENT_NOT_FOUND';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(assignment.room_id,0));
  select * into room from rooms where id=assignment.room_id for update;
  if not found then raise exception 'ACTIVE_ASSIGNMENT_NOT_FOUND'; end if;
  blocked:=maintenance_room_is_blocked(room.id);
  room_status:=case when blocked then 'maintenance' else 'dirty' end;

  update reservation_room_assignments
    set status='completed',released_at=now(),
        reason=case when p_approval_id is not null then 'Manager-approved checkout exception' else reason end
    where id=assignment.id;
  update reservations set status='checked_out',checked_out_at=coalesce(checked_out_at,now()) where id=stay.id;
  update rooms set status=room_status,housekeeping='dirty',readiness_task_id=null where id=room.id;
  insert into housekeeping_tasks(room_id,room_number,reservation_id,task,task_type,priority,status,due,notes,source_type,source_id,checkout_approval_id)
    values(room.id,room.number,stay.id,'Post-checkout room turnover','checkout_cleaning','high','pending',
      'Before next arrival','Automatically created at checkout','checkout',stay.id,p_approval_id)
    on conflict do nothing returning id into task_id;
  if task_id is null then
    select id into task_id from housekeeping_tasks where source_type='checkout'
      and source_id=stay.id and task_type='checkout_cleaning' and status<>'cancelled';
  end if;
  if task_id is null then raise exception 'TURNOVER_NOT_CREATED'; end if;

  result:=jsonb_build_object('reservationId',stay.id,'status','checked_out','roomId',room.id,
    'roomNumber',room.number,'roomStatus',room_status,'assignmentStatus','completed',
    'maintenanceBlocked',blocked,'housekeepingTaskId',task_id,'approvalId',p_approval_id,
    'folioState',case when folio.balance>0 then 'outstanding' else 'settled' end,'balance',folio.balance);
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
    values(p_actor,'reservation_checkout','reservation',stay.id,
      jsonb_build_object('status',stay.status,'room',room.number),result);
  return result;
end
$$;

create function public.front_desk_checkout_result(p_reservation_id text,p_staff_user_id uuid,p_key uuid default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
  if not exists(select 1 from user_accounts where id=p_staff_user_id and active
    and account_status='active' and not coalesce(recovery_required,false)
    and role in ('front_desk','owner','admin')) then raise exception 'CHECKOUT_FORBIDDEN'; end if;
  if p_key is not null then
    result:=hotel_request_result(p_key,'reservation_checkout',p_reservation_id,p_staff_user_id,'{}'::jsonb);
    if result is not null then return result; end if;
  end if;
  result:=hotel_complete_departure(p_reservation_id,p_staff_user_id,null);
  if p_key is not null then
    insert into hotel_operation_requests(id,action,entity,actor,payload,result)
      values(p_key,'reservation_checkout',p_reservation_id,p_staff_user_id,'{}'::jsonb,result);
  end if;
  return result;
end
$$;

-- Preserve the existing void RPC for callers deployed before this change.
create or replace function public.front_desk_checkout(p_reservation_id text,p_staff_user_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform front_desk_checkout_result(p_reservation_id,p_staff_user_id);
end
$$;

revoke all on function public.hotel_complete_departure(text,uuid,uuid),
  public.front_desk_checkout_result(text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.front_desk_checkout_result(text,uuid,uuid) to service_role;

-- The approved departure arrangement leaves a real receivable. Collect it
-- through the same drawer, payment and receipt path as other stay payments.
do $migration$
declare body text; patched text;
begin
  select pg_get_functiondef('public.record_staff_payment(text,numeric,text,text,uuid,uuid,boolean,boolean)'::regprocedure) into body;
  patched:=replace(body,
    $original$(r.status not in('confirmed','checked_in') and not (r.status in('cancelled','no_show') and exists(select 1 from invoices where reservation_id=r.id and terminal_settlement is not null)))$original$,
    $payment$(r.status not in('confirmed','checked_in')
      and not (r.status in('cancelled','no_show') and exists(select 1 from invoices where reservation_id=r.id and terminal_settlement is not null))
      and not (r.status='checked_out' and exists (
        select 1 from manager_approval_requests checkout_approval where checkout_approval.reservation_id=r.id
          and checkout_approval.request_type='checkout_exception'
          and checkout_approval.status='approved' and checkout_approval.execution_status='executed'
      )))$payment$);
  if patched=body then raise exception 'CHECKOUT_COLLECTION_BODY_UNEXPECTED'; end if;
  body:=patched;
  patched:=replace(body,
    $original$if round(p_amount,2)>round(i.balance,2)and not p_allow_overpayment then$original$,
    $payment$if r.status='checked_out' and coalesce(i.balance,0)<=0 then raise exception 'RESERVATION_NOT_PAYMENT_READY'; end if;
 if round(p_amount,2)>round(i.balance,2)and (not p_allow_overpayment or r.status='checked_out') then$payment$);
  if patched=body then raise exception 'CHECKOUT_COLLECTION_BALANCE_GUARD_UNEXPECTED'; end if;
  execute patched;
end
$migration$;

-- Preserve the unrelated approval branches and their later migration patches.
do $migration$
declare body text; patched text; branch_start integer; branch_end integer;
begin
  select pg_get_functiondef('public.front_desk_execute_manager_approval(uuid,text,uuid)'::regprocedure) into body;
  branch_start:=strpos(body,'elsif a.request_type=''checkout_exception''then');
  branch_end:=strpos(body,'elsif a.request_type=''stay_extension''then');
  if branch_start=0 or branch_end<=branch_start then raise exception 'CHECKOUT_APPROVAL_BRANCH_UNEXPECTED'; end if;
  body:=overlay(body placing $branch$
elsif a.request_type='checkout_exception' then
  perform hotel_actor(p_staff_user_id,array['front_desk']);
  if r.status<>'checked_in' or nullif(trim(a.requested_action->>'arrangement'),'') is null then
    raise exception 'APPROVAL_STALE';
  end if;
  departure_result:=hotel_complete_departure(r.id,p_staff_user_id,a.id);
$branch$ from branch_start for branch_end-branch_start);
  patched:=replace(body,'declare actor text;','declare departure_result jsonb; actor text;');
  if patched=body then raise exception 'CHECKOUT_APPROVAL_DECLARATION_UNEXPECTED'; end if;
  body:=patched;
  patched:=replace(body,'select * into a from manager_approval_requests where id=p_approval_id for update;if not found',
    $replay$select * into a from manager_approval_requests where id=p_approval_id for update;
if found and a.status='approved' and a.execution_status='executed' and a.request_type='checkout_exception' then
  perform hotel_actor(p_staff_user_id,array['front_desk']);
  if not exists(select 1 from reservations where id=a.reservation_id and status='checked_out') then
    raise exception 'APPROVAL_STALE';
  end if;
  departure_result:=hotel_complete_departure(a.reservation_id,p_staff_user_id,a.id);
  return jsonb_build_object('status','executed','requestType',a.request_type,'reservationId',a.reservation_id,'departure',departure_result);
end if;
if not found$replay$);
  if patched=body then raise exception 'CHECKOUT_APPROVAL_REPLAY_UNEXPECTED'; end if;
  body:=patched;
  patched:=replace(body,$original$return jsonb_build_object('status','executed','requestType',a.request_type,'reservationId',r.id);$original$,
    $output$return jsonb_build_object('status','executed','requestType',a.request_type,'reservationId',r.id)
  || case when departure_result is not null then jsonb_build_object('departure',departure_result) else '{}'::jsonb end;$output$);
  if patched=body then raise exception 'CHECKOUT_APPROVAL_RESULT_UNEXPECTED'; end if;
  execute patched;
end
$migration$;

-- Keep the existing start checks, including the current DND patch.
do $migration$
declare body text; patched text;
begin
  select pg_get_functiondef('public.housekeeping_start_task(text,uuid)'::regprocedure) into body;
  patched:=replace(body,$original$update rooms set housekeeping='cleaning'where id=room.id;$original$,
    $work$if t.task_type <> 'guest_request' then
    update rooms set housekeeping='cleaning',
      readiness_task_id=case when t.task_type<>'stayover_cleaning' then t.id else readiness_task_id end
      where id=room.id;
    room.housekeeping:='cleaning';
  end if;$work$);
  if patched=body then raise exception 'HOUSEKEEPING_START_BODY_UNEXPECTED'; end if;
  patched:=replace(patched,$original$if actor not in('owner','admin','housekeeping')$original$,
    $work$if actor is null or actor not in('owner','admin','housekeeping')$work$);
  execute replace(patched,$original$'roomState','cleaning'$original$,$output$'roomState',room.housekeeping$output$);

  select pg_get_functiondef('public.housekeeping_defer_task(text,text,uuid)'::regprocedure) into body;
  patched:=replace(body,$original$if room.status='occupied'then$original$,
    $work$if t.task_type='stayover_cleaning' and room.status='occupied' then$work$);
  if patched=body then raise exception 'HOUSEKEEPING_DEFER_BODY_UNEXPECTED'; end if;
  execute replace(patched,$original$if actor not in('owner','admin','housekeeping')$original$,
    $work$if actor is null or actor not in('owner','admin','housekeeping')$work$);
end
$migration$;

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
  needs_inspection:=changes_room and vacant_clean and coalesce(
    (select housekeeping_inspection_required from hotel_operational_policies where key='default'),true);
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
    update rooms set housekeeping='clean',status=case when blocked then 'maintenance'
      when status in ('dirty','maintenance') then 'available' else status end where id=room.id;
    if not blocked then
      insert into audit_logs(user_id,action,entity_type,entity_id,after_data)
        values(p_staff_user_id,'housekeeping_room_ready','room',room.id,jsonb_build_object('taskId',task.id,'inspectionStatus','passed'));
    end if;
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

notify pgrst,'reload schema';
commit;
