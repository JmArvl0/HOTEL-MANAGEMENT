-- Preview databases may already have UUID room IDs. Normalize them before the
-- initial migration creates text room references, preserving existing ID values.
do $$
declare
  rooms_table regclass := to_regclass('public.rooms');
  id_column smallint;
  foreign_keys jsonb;
  fk record;
  linked_column record;
begin
  select attnum into id_column
  from pg_attribute
  where attrelid = rooms_table and attname = 'id'
    and atttypid = 'uuid'::regtype and not attisdropped;

  if not found then
    return;
  end if;

  lock table public.rooms in access exclusive mode;

  select coalesce(jsonb_agg(jsonb_build_object(
    'table_oid', conrelid,
    'column_number', conkey[array_position(confkey, id_column)],
    'constraint_name', conname,
    'definition', pg_get_constraintdef(oid)
  ) order by conrelid, conname), '[]'::jsonb)
  into foreign_keys
  from pg_constraint
  where contype = 'f' and confrelid = rooms_table
    and id_column = any(confkey) and conparentid = 0;

  for fk in
    select * from jsonb_to_recordset(foreign_keys)
      as item(table_oid oid, constraint_name text)
  loop
    execute format('alter table %s drop constraint %I', fk.table_oid::regclass, fk.constraint_name);
  end loop;

  alter table public.rooms alter column id drop default;
  alter table public.rooms alter column id type text using id::text;
  alter table public.rooms alter column id set default
    ('RM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)));

  -- Also handle room_id columns from a partially created baseline with no FK.
  for linked_column in
    select a.attrelid::regclass as relation, a.attname
    from pg_attribute a
    where a.atttypid = 'uuid'::regtype and a.attnum > 0 and not a.attisdropped
      and (
        (a.attname = 'room_id' and a.attrelid in (
          to_regclass('public.reservations'),
          to_regclass('public.housekeeping_tasks'),
          to_regclass('public.maintenance_orders')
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
end
$$;
