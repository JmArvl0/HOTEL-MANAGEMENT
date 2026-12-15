-- Preview databases may already have UUID room, guest and reservation IDs. Normalize
-- them before the initial migration creates text references, preserving existing ID
-- values. Databases that already use text IDs, including production, are unchanged.
do $$
declare
  target record;
  parent regclass;
  id_column smallint;
  foreign_keys jsonb;
  fk record;
  linked_column record;
begin
  for target in
    select * from (values
      ('public.rooms', 'room_id', 'RM-', array['public.reservations', 'public.housekeeping_tasks', 'public.maintenance_orders']),
      ('public.guests', 'guest_id', 'GST-', array['public.reservations', 'public.guest_requests', 'public.reviews']),
      ('public.reservations', 'reservation_id', 'RSV-', array['public.guest_requests', 'public.reviews', 'public.payments', 'public.folio_items'])
    ) as item(relation, link_name, prefix, linked_tables)
  loop
    parent := to_regclass(target.relation);
    if parent is null then
      continue;
    end if;

    select attnum into id_column
    from pg_attribute
    where attrelid = parent and attname = 'id'
      and atttypid = 'uuid'::regtype and not attisdropped;

    if not found then
      continue;
    end if;

    execute format('lock table %s in access exclusive mode', parent);

    select coalesce(jsonb_agg(jsonb_build_object(
      'table_oid', conrelid,
      'column_number', conkey[array_position(confkey, id_column)],
      'constraint_name', conname,
      'definition', pg_get_constraintdef(oid)
    ) order by conrelid, conname), '[]'::jsonb)
    into foreign_keys
    from pg_constraint
    where contype = 'f' and confrelid = parent
      and id_column = any(confkey) and conparentid = 0;

    for fk in
      select * from jsonb_to_recordset(foreign_keys)
        as item(table_oid oid, constraint_name text)
    loop
      execute format('alter table %s drop constraint %I', fk.table_oid::regclass, fk.constraint_name);
    end loop;

    execute format('alter table %s alter column id drop default', parent);
    execute format('alter table %s alter column id type text using id::text', parent);
    execute format('alter table %s alter column id set default (%L || upper(substr(replace(gen_random_uuid()::text, ''-'', ''''), 1, 8)))',
      parent, target.prefix);

    -- Also handle link columns from a partially created baseline with no FK.
    for linked_column in
      select a.attrelid::regclass as relation, a.attname
      from pg_attribute a
      where a.atttypid = 'uuid'::regtype and a.attnum > 0 and not a.attisdropped
        and (
          (a.attname = target.link_name and a.attrelid in (
            select to_regclass(name) from unnest(target.linked_tables) as name
          ))
          or exists (
            select 1 from jsonb_to_recordset(foreign_keys)
              as item(table_oid oid, column_number smallint)
            where item.table_oid = a.attrelid and item.column_number = a.attnum
          )
        )
      order by a.attrelid, a.attnum
    loop
      execute format('alter table %s alter column %I type text using %I::text',
        linked_column.relation, linked_column.attname, linked_column.attname);
    end loop;

    for fk in
      select * from jsonb_to_recordset(foreign_keys)
        as item(table_oid oid, constraint_name text, definition text)
    loop
      execute format('alter table %s add constraint %I %s',
        fk.table_oid::regclass, fk.constraint_name, fk.definition);
    end loop;
  end loop;
end
$$;
