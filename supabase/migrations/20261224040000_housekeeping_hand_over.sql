-- Housekeeping work can change hands, and "Do later" no longer marks an uncleaned room clean.
--
-- 1. housekeeping_hand_over_task: the worker who has a task gives it to a teammate, or leaves it for
--    anyone. The Manager or Owner can do the same for any worker's task, also when that worker has
--    left or the account is off. Work that was started goes back to "not started", so the next worker
--    starts it and passes the same checks. Every hand over needs a reason and is recorded.
-- 2. housekeeping_start_task remembers the room state from before the work, in room_state_before.
-- 3. housekeeping_defer_task puts that state back. It used to write 'clean'.
-- A guest request that goes back to "not started" is open again, so it can be started later.
-- Changes no rows. Work started before this migration has no saved state, so its room goes back to dirty.
begin;

alter table public.housekeeping_tasks add column if not exists room_state_before text;

do $$
declare body text; changed text;
begin
  select pg_get_functiondef('public.housekeeping_start_task(text,uuid)'::regprocedure) into body;
  if position('room_state_before' in body) = 0 then
    changed := replace(body, 'started_by=p_staff_user_id,started_at=now(),',
      'started_by=p_staff_user_id,started_at=now(),room_state_before=case when t.task_type<>''guest_request'' then room.housekeeping end,');
    if changed = body then raise exception 'HOUSEKEEPING_START_TASK_CHANGED'; end if;
    execute changed;
  end if;
end $$;

-- Undoes the start of a task that is not finished: the room gets its earlier state back, a guest request is open again.
create or replace function public.housekeeping_release_started_work(p_task housekeeping_tasks)
returns void language plpgsql security definer set search_path=public as $$
begin
  if p_task.status <> 'in_progress' then return; end if;
  if p_task.task_type = 'guest_request' then
    update guest_requests set status = 'open' where status = 'in_progress'
      and (id = p_task.guest_request_id or (p_task.source_type = 'guest_request' and id::text = p_task.source_id));
  else
    update rooms set housekeeping = coalesce(nullif(p_task.room_state_before, 'cleaning'), 'dirty')
      where id = p_task.room_id and housekeeping = 'cleaning';
  end if;
end $$;
revoke all on function public.housekeeping_release_started_work(housekeeping_tasks) from public, anon, authenticated;
grant execute on function public.housekeeping_release_started_work(housekeeping_tasks) to service_role;

create or replace function public.housekeeping_defer_task(p_task_id text, p_reason text, p_staff_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare actor text; t housekeeping_tasks%rowtype;
begin
  select role into actor from user_accounts where id = p_staff_user_id and active;
  if actor is null or actor not in ('owner','admin','housekeeping') then raise exception 'HOUSEKEEPING_ACTION_FORBIDDEN'; end if;
  if nullif(trim(p_reason),'') is null then raise exception 'DEFERRAL_REASON_REQUIRED'; end if;
  select * into t from housekeeping_tasks where id = p_task_id for update;
  if not found or t.status not in ('assigned','in_progress') then raise exception 'TASK_NOT_DEFERRABLE'; end if;
  if t.task_type not in ('stayover_cleaning','guest_request') then raise exception 'CHECKOUT_CLEANING_NOT_DEFERRABLE'; end if;
  if t.assigned_user_id is distinct from p_staff_user_id and t.started_by is distinct from p_staff_user_id and actor = 'housekeeping' then
    raise exception 'TASK_ASSIGNED_TO_ANOTHER_WORKER';
  end if;
  update housekeeping_tasks set status = 'deferred', deferred_by = p_staff_user_id, deferred_at = now(), deferred_reason = trim(p_reason),
    version = version + 1, updated_at = now() where id = t.id;
  perform housekeeping_release_started_work(t);
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
    values(p_staff_user_id,'housekeeping_defer_task','housekeeping_task',t.id,jsonb_build_object('status',t.status),
      jsonb_build_object('status','deferred','reason',trim(p_reason)));
  return jsonb_build_object('taskId',t.id,'status','deferred');
end $$;

create or replace function public.housekeeping_hand_over_task(p_task_id text, p_assigned_user_id uuid, p_reason text, p_expected_version integer, p_staff_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare actor text; t housekeeping_tasks%rowtype; note text := trim(coalesce(p_reason,'')); next_status text;
begin
  actor := hotel_actor(p_staff_user_id, array['housekeeping','manager','owner']);
  if char_length(note) not between 3 and 500 then raise exception 'HAND_OVER_REASON_REQUIRED'; end if;
  select * into t from housekeeping_tasks where id = p_task_id for update;
  if not found then raise exception 'TASK_NOT_FOUND'; end if;
  if t.assigned_user_id is null or t.task_type = 'inspection' or t.status not in ('assigned','deferred','in_progress') then raise exception 'TASK_NOT_HANDED_OVER'; end if;
  if actor = 'housekeeping' and t.assigned_user_id <> p_staff_user_id then raise exception 'TASK_ASSIGNED_TO_ANOTHER_WORKER'; end if;
  if t.version is distinct from p_expected_version then raise exception 'STALE_VERSION'; end if;
  if p_assigned_user_id = t.assigned_user_id then raise exception 'SAME_HOUSEKEEPING_ASSIGNEE'; end if;
  if p_assigned_user_id is not null and not exists(select 1 from user_accounts where id = p_assigned_user_id
      and role = 'housekeeping' and active and account_status = 'active') then raise exception 'INVALID_HOUSEKEEPING_ASSIGNEE'; end if;
  next_status := case when t.status = 'deferred' then 'deferred' when p_assigned_user_id is null then 'pending' else 'assigned' end;
  update housekeeping_tasks set status = next_status, assigned_user_id = p_assigned_user_id, assignee = null,
    assigned_by = case when p_assigned_user_id is not null then p_staff_user_id end,
    assigned_at = case when p_assigned_user_id is not null then now() end,
    started_by = null, started_at = null, notes = concat_ws(E'\n', notes, 'Handed over: ' || note),
    version = version + 1, updated_at = now() where id = t.id;
  perform housekeeping_release_started_work(t);
  if p_assigned_user_id is not null then
    insert into housekeeping_task_assignments(task_id,previous_user_id,assigned_user_id,assigned_by,reason)
      values(t.id,t.assigned_user_id,p_assigned_user_id,p_staff_user_id,note);
  end if;
  insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
    values(p_staff_user_id,'housekeeping_hand_over_task','housekeeping_task',t.id,
      jsonb_build_object('assignedUserId',t.assigned_user_id,'status',t.status,'startedBy',t.started_by,'startedAt',t.started_at),
      jsonb_build_object('assignedUserId',p_assigned_user_id,'status',next_status,'reason',note));
  return jsonb_build_object('taskId',t.id,'status',next_status,'assignedUserId',p_assigned_user_id);
end $$;
revoke all on function public.housekeeping_hand_over_task(text,uuid,text,integer,uuid) from public, anon, authenticated;
grant execute on function public.housekeeping_hand_over_task(text,uuid,text,integer,uuid) to service_role;

commit;
