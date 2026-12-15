begin;

-- Every new type, exact-room and breakfast hold comes through this function.
-- A retry returns earlier and an explicit exact-room replacement has already
-- expired its old row. Keep the existing room-type -> account lock order.
do $migration$
declare
  definition text := pg_get_functiondef('public.create_booking_hold(uuid,text,date,date,integer,text,text,text,text,text,text,text,text,jsonb,jsonb,jsonb)'::regprocedure);
  inventory_lock constant text := 'perform pg_advisory_xact_lock(hashtextextended(lower(p_room_type),0));';
begin
  if position('declare t room_types%rowtype;' in definition) = 0
     or position(inventory_lock in definition) = 0 then
    raise exception 'Unexpected create_booking_hold definition';
  end if;
  definition := replace(definition, 'declare t room_types%rowtype;', $decl$declare
 guest_hold_limit constant integer := 3;
 t room_types%rowtype;$decl$);
  execute replace(definition, inventory_lock, inventory_lock || $cap$
 -- Different attempts for the same guest can target different room types.
 perform pg_advisory_xact_lock(hashtextextended('booking-guest:' || p_user_id, 0));
 if (select count(*) from public.booking_holds h
     where h.user_id = p_user_id and h.status = 'active'
       and h.reservation_id is null and h.expires_at > now()) >= guest_hold_limit then
   raise exception 'HOLD_LIMIT_REACHED';
 end if;$cap$);
end $migration$;

revoke all on function public.create_booking_hold(uuid,text,date,date,integer,text,text,text,text,text,text,text,text,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.create_booking_hold(uuid,text,date,date,integer,text,text,text,text,text,text,text,text,jsonb,jsonb,jsonb) to service_role;

commit;
