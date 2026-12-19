-- Completing a maintenance guest request now closes its linked work order.
--
-- Before this, a technician who completed a request from Guest Requests left its work order
-- open in Maintenance orders. staff_progress_guest_request gains an optional repair note
-- (p_repair_note) and keeps every existing check, error, audit and the housekeeping task sync
-- from 20261212020000. When Maintenance completes a request, each linked open work order:
--   * is resolved with the repair note (also used as the diagnosis when none was recorded)
--     and then completed, with 'resolved' and 'closed' events and one audit row;
--   * needs the note: without it the call fails with REPAIR_NOTE_REQUIRED and nothing changes;
--   * must not belong to another technician (WORK_ORDER_ASSIGNED_TO_ANOTHER_TECHNICIAN);
--   * must not be blocking its room (WORK_ORDER_BLOCKS_ROOM): that room is released only by
--     resolving the work order in Maintenance orders, which runs the room checks.
-- An order that is already resolved is only closed. Room state never changes here and no
-- cleanup task is created. Housekeeping and Front Desk calls work exactly as before.
-- The old three-argument signature is replaced; existing callers that pass three arguments
-- reach the new function through the default. Work orders left open before this migration are
-- not changed.
begin;

drop function if exists public.staff_progress_guest_request(uuid,text,uuid);

create or replace function public.staff_progress_guest_request(p_request_id uuid, p_action text, p_staff_user_id uuid, p_repair_note text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  actor text;
  g guest_requests%rowtype;
  t housekeeping_tasks%rowtype;
  m maintenance_orders%rowtype;
  note text := nullif(trim(p_repair_note),'');
  next_status text;
begin
  select role into actor from user_accounts where id=p_staff_user_id and active;
  if actor is null or actor not in ('housekeeping','maintenance','front_desk') then raise exception 'REQUEST_PROGRESS_FORBIDDEN'; end if;
  if p_action is null or p_action not in ('start','complete') then raise exception 'INVALID_PROGRESS_ACTION'; end if;
  -- Task before request, the same lock order as housekeeping_complete_task.
  perform 1 from housekeeping_tasks
    where task_type='guest_request' and (guest_request_id=p_request_id or (source_type='guest_request' and source_id=p_request_id::text))
    order by id for update;
  -- Work order before request, the same lock order as maintenance_resolve_work_order.
  perform 1 from maintenance_orders where guest_request_id=p_request_id order by id for update;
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
  if actor='maintenance' and p_action='complete' then
    for m in select * from maintenance_orders
      where guest_request_id=g.id and status in ('open','assigned','in_progress','waiting_parts','deferred','resolved')
      order by id
    loop
      if m.status<>'resolved' then
        -- The same guards as the work-order workflow: one technician's order, and a room
        -- that Maintenance blocked is released only from the work order itself.
        if m.assigned_user_id is not null and m.assigned_user_id<>p_staff_user_id then raise exception 'WORK_ORDER_ASSIGNED_TO_ANOTHER_TECHNICIAN'; end if;
        if m.serviceability_impact in ('blocked','out_of_service') then raise exception 'WORK_ORDER_BLOCKS_ROOM'; end if;
        if note is null then raise exception 'REPAIR_NOTE_REQUIRED'; end if;
        if length(note)>1000 then raise exception 'REPAIR_NOTE_TOO_LONG'; end if;
        update maintenance_orders set status='resolved',assigned_user_id=coalesce(assigned_user_id,p_staff_user_id),
          started_by=coalesce(started_by,p_staff_user_id),started_at=coalesce(started_at,now()),
          diagnosis=coalesce(nullif(trim(diagnosis),''),note),resolution=note,resolved_by=p_staff_user_id,resolved_at=now(),
          waiting_reason=null,version=version+1,updated_at=now()
          where id=m.id;
        insert into maintenance_order_events(order_id,event_type,from_status,to_status,note,actor_user_id,metadata)
          values(m.id,'resolved',m.status,'resolved',note,p_staff_user_id,jsonb_build_object('guestRequestId',g.id,'cleanupRequired',false));
      end if;
      update maintenance_orders set status='completed',completed_by=p_staff_user_id,completed_at=now(),version=version+1,updated_at=now()
        where id=m.id;
      insert into maintenance_order_events(order_id,event_type,from_status,to_status,actor_user_id,metadata)
        values(m.id,'closed','resolved','completed',p_staff_user_id,jsonb_build_object('guestRequestId',g.id));
      insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
        values(p_staff_user_id,'maintenance_complete_from_guest_request','maintenance_order',m.id,
          jsonb_build_object('status',m.status),
          jsonb_build_object('status','completed','guestRequestId',g.id,'resolution',coalesce(note,m.resolution),'roomStateChanged',false));
    end loop;
  end if;
  return jsonb_build_object('id',g.id,'status',next_status);
end
$$;

revoke all on function public.staff_progress_guest_request(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.staff_progress_guest_request(uuid,text,uuid,text) to service_role;

notify pgrst,'reload schema';
commit;
