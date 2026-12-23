-- A booking of several rooms keeps the guest's checkout requests on its first room, so
-- they are filed once. Cancelling that room left them waiting for review on a cancelled
-- booking, and the rooms still booked showed no request at all.
--
-- When a room is cancelled:
--   * its notes and options go to the next booked room of the same booking, unless that
--     room has its own;
--   * checkout requests nobody has reviewed yet move to that room;
--   * with no room left, and for requests made for the cancelled room itself, the ones
--     nobody has reviewed are withdrawn.
-- Reviewed requests stay as they are. Existing cancelled bookings are not changed.

create function public.settle_requests_of_cancelled_room() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_next text; v_checkout uuid := md5(new.id || '|checkout')::uuid; v_moved integer := 0; v_withdrawn integer;
begin
  if new.booking_group_id is not null then
    select id into v_next from reservations
    where booking_group_id = new.booking_group_id and id <> new.id and status in ('pending', 'confirmed', 'checked_in')
    order by group_position limit 1 for update;
  end if;

  if v_next is not null then
    update reservations set
      special_requests = coalesce(nullif(trim(special_requests), ''), new.special_requests),
      request_options = case when coalesce(request_options, '[]'::jsonb) = '[]'::jsonb then new.request_options else request_options end
    where id = v_next and (nullif(trim(new.special_requests), '') is not null or coalesce(new.request_options, '[]'::jsonb) <> '[]'::jsonb);

    -- The keys are the ones file_booking_guest_requests would give the new room, so a
    -- request can move again and is never filed twice.
    update guest_requests set reservation_id = v_next, batch_id = md5(v_next || '|checkout')::uuid,
      idempotency_key = md5(v_next || '|' || request_type)::uuid
    where reservation_id = new.id and batch_id = v_checkout
      and approval_status = 'pending' and status = 'open' and assigned_to is null;
    get diagnostics v_moved = row_count;
  end if;

  update guest_requests set status = 'cancelled', approval_status = 'withdrawn'
  where reservation_id = new.id and approval_status = 'pending' and status = 'open' and assigned_to is null;
  get diagnostics v_withdrawn = row_count;

  if v_moved + v_withdrawn > 0 then
    insert into audit_logs(user_id, action, entity_type, entity_id, after_data)
    values (null, 'settle_requests_of_cancelled_room', 'reservation', new.id,
      jsonb_build_object('moved', v_moved, 'movedTo', case when v_moved > 0 then v_next end, 'withdrawn', v_withdrawn));
  end if;
  return new;
end $$;
revoke all on function public.settle_requests_of_cancelled_room() from public, anon, authenticated;

create trigger settle_requests_of_cancelled_room after update of status on public.reservations
  for each row when (new.status = 'cancelled' and old.status is distinct from new.status)
  execute function public.settle_requests_of_cancelled_room();
