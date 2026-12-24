-- A repair can change hands, and a claimed repair can no longer be taken by someone else.
--
-- 1. maintenance_assign_work_order refuses a technician who claims a repair that is already with
--    another technician. Before this, the second claim won and the first technician was not told.
-- 2. maintenance_hand_over_order: the technician who has a repair gives it to a teammate, or leaves it
--    for anyone. The Manager or Owner can do the same for any technician's repair, also when that
--    technician has left or the account is off. Work that was started goes back to "claimed", so the
--    next technician starts it. The cause already found, the parts and the room block all stay.
--    A repair that is fixed but not closed needs a named technician, who does the last check.
--    Every hand over needs a reason and is recorded.
-- Changes no rows.
begin;

do $$
declare body text; changed text;
begin
  select pg_get_functiondef('public.maintenance_assign_work_order(text,uuid,uuid)'::regprocedure) into body;
  if position('WORK_ORDER_ASSIGNED_TO_ANOTHER_TECHNICIAN' in body) = 0 then
    changed := replace(body, 'if m.status not in(''open'',''assigned'',''deferred'',''waiting_parts'')',
      'if actor=''maintenance'' and m.assigned_user_id is not null and m.assigned_user_id<>p_staff_user_id then raise exception ''WORK_ORDER_ASSIGNED_TO_ANOTHER_TECHNICIAN'';end if;if m.status not in(''open'',''assigned'',''deferred'',''waiting_parts'')');
    if changed = body then raise exception 'MAINTENANCE_ASSIGN_CHANGED'; end if;
    execute changed;
  end if;
end $$;

create or replace function public.maintenance_hand_over_order(p_order_id text, p_assigned_user_id uuid, p_reason text, p_expected_version integer, p_staff_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare actor text; m maintenance_orders%rowtype; target_name text; note text := trim(coalesce(p_reason,'')); next_status text;
begin
  actor := hotel_actor(p_staff_user_id, array['maintenance','manager','owner']);
  if char_length(note) not between 3 and 500 then raise exception 'HAND_OVER_REASON_REQUIRED'; end if;
  select * into m from maintenance_orders where id = p_order_id for update;
  if not found then raise exception 'WORK_ORDER_NOT_FOUND'; end if;
  if m.assigned_user_id is null or m.status not in ('assigned','in_progress','waiting_parts','deferred','resolved') then raise exception 'WORK_ORDER_NOT_HANDED_OVER'; end if;
  if actor = 'maintenance' and m.assigned_user_id <> p_staff_user_id then raise exception 'WORK_ORDER_ASSIGNED_TO_ANOTHER_TECHNICIAN'; end if;
  if m.version is distinct from p_expected_version then raise exception 'STALE_VERSION'; end if;
  if p_assigned_user_id = m.assigned_user_id then raise exception 'SAME_MAINTENANCE_ASSIGNEE'; end if;
  if p_assigned_user_id is null then
    if m.status = 'resolved' then raise exception 'FIXED_ORDER_NEEDS_TECHNICIAN'; end if;
  else
    select name into target_name from user_accounts where id = p_assigned_user_id and role = 'maintenance' and active and account_status = 'active';
    if not found then raise exception 'INVALID_MAINTENANCE_ASSIGNEE'; end if;
  end if;
  next_status := case when m.status not in ('assigned','in_progress') then m.status when p_assigned_user_id is null then 'open' else 'assigned' end;
  update maintenance_orders set status = next_status, assigned_user_id = p_assigned_user_id, assignee = target_name,
    assigned_by = case when p_assigned_user_id is not null then p_staff_user_id end,
    assigned_at = case when p_assigned_user_id is not null then now() end,
    notes = concat_ws(E'\n', notes, 'Handed over: ' || note), version = version + 1, updated_at = now() where id = m.id;
  update maintenance_order_assignments set released_at = now(), release_reason = note where order_id = m.id and released_at is null;
  if p_assigned_user_id is not null then
    insert into maintenance_order_assignments(order_id,assigned_user_id,assigned_by) values(m.id,p_assigned_user_id,p_staff_user_id);
  end if;
  insert into maintenance_order_events(order_id,event_type,from_status,to_status,note,actor_user_id,metadata)
    values(m.id,'handed_over',m.status,next_status,note,p_staff_user_id,jsonb_build_object('fromUserId',m.assigned_user_id,'assignedUserId',p_assigned_user_id));
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
    values(p_staff_user_id,'maintenance_hand_over_order','maintenance_order',m.id,
      jsonb_build_object('assignedUserId',m.assigned_user_id,'status',m.status),
      jsonb_build_object('assignedUserId',p_assigned_user_id,'status',next_status,'reason',note));
  return jsonb_build_object('id',m.id,'status',next_status,'assignedUserId',p_assigned_user_id);
end $$;
revoke all on function public.maintenance_hand_over_order(text,uuid,text,integer,uuid) from public, anon, authenticated;
grant execute on function public.maintenance_hand_over_order(text,uuid,text,integer,uuid) to service_role;

commit;
