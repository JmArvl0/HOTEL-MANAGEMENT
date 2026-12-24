-- Front Desk can clear a stay's phone, arrival note or guest notes.
-- null keeps the saved value; an empty text clears it. Changes no rows.
create or replace function public.front_desk_update_guest(
  p_reservation_id text, p_phone text, p_expected_arrival text, p_operational_notes text, p_staff_user_id uuid
) returns void language plpgsql security definer set search_path=public as $$
declare stay reservations%rowtype;
begin
  perform hotel_actor(p_staff_user_id, array['front_desk', 'manager', 'owner', 'admin']);
  select * into stay from reservations where id = p_reservation_id for update;
  if not found or stay.status not in ('pending', 'confirmed', 'checked_in') then raise exception 'RESERVATION_NOT_EDITABLE'; end if;
  update reservations set
    guest_phone = case when p_phone is null then guest_phone else nullif(trim(p_phone), '') end,
    expected_arrival = case when p_expected_arrival is null then expected_arrival else nullif(trim(p_expected_arrival), '') end,
    special_requests = case when p_operational_notes is null then special_requests else nullif(trim(p_operational_notes), '') end
  where id = stay.id;
  insert into audit_logs (user_id, action, entity_type, entity_id, after_data)
    values (p_staff_user_id, 'update_stay_contact', 'reservation', stay.id,
      jsonb_build_object('phoneEdited', p_phone is not null,
        'arrivalEdited', p_expected_arrival is not null,
        'notesEdited', p_operational_notes is not null));
end;
$$;
revoke all on function public.front_desk_update_guest(text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.front_desk_update_guest(text, text, text, text, uuid) to service_role;
