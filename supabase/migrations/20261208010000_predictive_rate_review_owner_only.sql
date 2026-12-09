begin;

-- 2026-12-08: Predictive Analytics rate proposals (room_rate_plans.created_from_analytics)
-- are the Owner's decision alone. Admin keeps its Owner/Admin authority over every
-- other rate plan. Mirrors lib/analytics/access.ts (canApprovePredictiveRates) and the
-- route check in app/api/catalog/rate-plans/[id]/review. Body is otherwise identical
-- to 20260929010000_room_rate_plans.sql.
--
-- Not applied to any hosted database by this file. Verify the live definition
-- (DIRECT_URL) and the remote ledger before `supabase db push`.

create or replace function public.admin_review_room_rate_plan(
  p_plan_id uuid, p_decision text, p_reason text, p_actor_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare actor text; p room_rate_plans%rowtype; new_status text;
begin
  select role into actor from user_accounts where id = p_actor_user_id and active;
  if actor is null or actor not in ('owner', 'admin') then raise exception 'ADMIN_AUTHORITY_REQUIRED'; end if;
  if p_decision not in ('approve', 'reject') or nullif(trim(p_reason), '') is null then raise exception 'INVALID_RATE_PLAN_REVIEW'; end if;
  select * into p from room_rate_plans where id = p_plan_id for update;
  if not found then raise exception 'RATE_PLAN_NOT_FOUND'; end if;
  if p.created_from_analytics and actor <> 'owner' then raise exception 'OWNER_AUTHORITY_REQUIRED'; end if;
  if p.status <> 'pending' then raise exception 'RATE_PLAN_ALREADY_REVIEWED'; end if;
  new_status := case p_decision when 'approve' then 'active' else 'rejected' end;
  update room_rate_plans set status = new_status, decided_by = p_actor_user_id,
    decided_at = now(), decision_reason = trim(p_reason) where id = p.id;
  insert into audit_logs (user_id, action, entity_type, entity_id, before_data, after_data)
  values (p_actor_user_id, 'review_room_rate_plan', 'room_rate_plan', p.id::text,
    jsonb_build_object('name', p.name, 'status', 'pending', 'nightlyRate', p.nightly_rate),
    jsonb_build_object('decision', p_decision, 'status', new_status, 'reason', trim(p_reason)));
  return jsonb_build_object('id', p.id, 'status', new_status);
end $$;

revoke all on function public.admin_review_room_rate_plan(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.admin_review_room_rate_plan(uuid, text, text, uuid) to service_role;

commit;
