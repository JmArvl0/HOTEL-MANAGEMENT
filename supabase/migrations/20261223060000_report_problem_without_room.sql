-- Reporting a problem that is not in a room (the lobby, a hallway, equipment) works.
--
-- maintenance_create_work_order leaves room_number empty when no room is given, but the column
-- was still required from the first schema (20260826125341), so every such report failed.
-- The number is now required only when the work is for a room. A room report without a room is
-- still refused, and so is a guest request whose booking has no room (unchanged).
--
-- No row changes. Does not depend on 20261223040000 or 20261223050000.
begin;

alter table public.maintenance_orders alter column room_number drop not null;
alter table public.maintenance_orders drop constraint if exists maintenance_orders_room_number_required;
alter table public.maintenance_orders add constraint maintenance_orders_room_number_required
  check (target_type <> 'room' or room_number is not null);

notify pgrst,'reload schema';
commit;
