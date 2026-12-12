-- Keep a guest request and its room task together.
--
-- housekeeping_complete_task already completes the linked request, but the reverse was
-- missing: completing the request left its housekeeping task open in Tasks. This replaces
-- staff_progress_guest_request with the same checks, errors, request audit and result, and
-- moves the linked task in the same transaction:
--   complete  closes the linked task, whatever its open state, credited to the same worker
--   start     starts the linked task when that worker could start it from Tasks. It stays
--             open when it belongs to someone else, has no room, or the room already has
--             active work (one active task per room); the request itself still starts.
-- Only guest_request tasks linked to this request are touched. Room state never changes.
-- A repeated complete is still refused with REQUEST_ALREADY_CLOSED and changes nothing.
-- Withdrawal already cancels the linked task (customer_withdraw_guest_request).
-- Tasks left open before this migration are not changed here.
begin;

create or replace function public.staff_progress_guest_request(p_request_id uuid, p_action text, p_staff_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  actor text;
  g guest_requests%rowtype;
  t housekeeping_tasks%rowtype;
  next_status text;
begin
  select role into actor from user_accounts where id=p_staff_user_id and active;
  if actor is null or actor not in ('housekeeping','maintenance','front_desk') then raise exception 'REQUEST_PROGRESS_FORBIDDEN'; end if;
  if p_action is null or p_action not in ('start','complete') then raise exception 'INVALID_PROGRESS_ACTION'; end if;
  -- Task before request, the same lock order as housekeeping_complete_task.
  perform 1 from housekeeping_tasks
    where task_type='guest_request' and (guest_request_id=p_request_id or (source_type='guest_request' and source_id=p_request_id::text))
    order by id for update;
  select * into g from guest_requests where id=p_request_id for update;
  if not found then raise exception 'GUEST_REQUEST_NOT_FOUND'; end if;
  if g.approval_status<>'approved' then raise exception 'REQUEST_NOT_APPROVED'; end if;
  if g.department<>actor then raise exception 'REQUEST_DEPARTMENT_FORBIDDEN'; end if;
  if g.status in ('completed','cancelled') then raise exception 'REQUEST_ALREADY_CLOSED'; end if;
  if p_action='start' then
    if g.status<>'open' then raise exception 'REQUEST_NOT_STARTABLE'; end if;
    next_status:='in_progress';
    update guest_requests set status=next_status where id=g.id;
  else
    next_status:='completed';
    update guest_requests set status=next_status,completed_by=p_staff_user_id,completed_at=now() where id=g.id;
  end if;
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
    values(p_staff_user_id,case when p_action='start' then 'staff_start_guest_request' else 'staff_complete_guest_request' end,
      'guest_request',g.id::text,jsonb_build_object('status',g.status),jsonb_build_object('status',next_status));

  if actor='housekeeping' then
    for t in select * from housekeeping_tasks
      where task_type='guest_request' and (guest_request_id=g.id or (source_type='guest_request' and source_id=g.id::text))
        and status in ('pending','assigned','deferred','in_progress')
      order by id
    loop
      if p_action='start' and (t.status='in_progress' or t.room_id is null
        or (t.assigned_user_id is not null and t.assigned_user_id<>p_staff_user_id)) then continue; end if;
      begin
        if p_action='start' then
          update housekeeping_tasks set status='in_progress',assigned_user_id=p_staff_user_id,assigned_at=coalesce(assigned_at,now()),
            started_by=p_staff_user_id,started_at=now(),deferred_by=null,deferred_at=null,deferred_reason=null,
            version=version+1,updated_at=now() where id=t.id;
        else
          update housekeeping_tasks set status='completed',assigned_user_id=coalesce(assigned_user_id,p_staff_user_id),
            assigned_at=coalesce(assigned_at,now()),started_by=coalesce(started_by,p_staff_user_id),started_at=coalesce(started_at,now()),
            completed_by=p_staff_user_id,completed_at=now(),inspection_status='not_required',
            version=version+1,updated_at=now() where id=t.id;
        end if;
        if t.assigned_user_id is null then
          insert into housekeeping_task_assignments(task_id,assigned_user_id,assigned_by,reason)
            values(t.id,p_staff_user_id,p_staff_user_id,'Self-assigned from the guest request');
        end if;
        insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
          values(p_staff_user_id,case when p_action='start' then 'housekeeping_start_task' else 'housekeeping_complete_task' end,
            'housekeeping_task',t.id,jsonb_build_object('status',t.status),
            jsonb_build_object('status',next_status,'guestRequestId',g.id,'roomStateChanged',false));
      exception when unique_violation then
        -- Another task is active in this room. The request can start; its task waits.
        if p_action<>'start' then raise; end if;
      end;
    end loop;
  end if;
  return jsonb_build_object('id',g.id,'status',next_status);
end
$$;

revoke all on function public.staff_progress_guest_request(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.staff_progress_guest_request(uuid,text,uuid) to service_role;

notify pgrst,'reload schema';
commit;
