-- Run after migrations. Checks 1-3 must be empty. Checks 4-5 are inventories.
-- 1. Effective EXECUTE grants, including inherited grants and the PUBLIC default.
select 'unexpected_execute' as problem,
       format('public.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid)) as routine,
       grantee.role_name
from pg_catalog.pg_proc p
cross join (values ('anon'), ('authenticated'), ('public')) as grantee(role_name)
where p.pronamespace = 'public'::regnamespace
  and not exists (
    select 1 from pg_catalog.pg_depend d
    where d.classid = 'pg_proc'::regclass and d.objid = p.oid
      and d.refclassid = 'pg_extension'::regclass and d.deptype = 'e'
  )
  and has_function_privilege(grantee.role_name, p.oid, 'EXECUTE')
order by routine, role_name;

-- 2. A function-level setting is required even when the session sets a path.
select 'missing_search_path' as problem,
       format('public.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid)) as routine
from pg_catalog.pg_proc p
where p.pronamespace = 'public'::regnamespace and p.prosecdef
  and not exists (
    select 1 from unnest(p.proconfig) as config(setting)
    where config.setting ~ '^search_path='
  )
order by routine;

-- 3. Ordinary and partitioned tables, views, materialized views and foreign tables.
select 'unexpected_table_privilege' as problem, c.relname as relation,
       grantee.role_name, access.privilege
from pg_catalog.pg_class c
cross join (values ('anon'), ('authenticated')) as grantee(role_name)
cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) as access(privilege)
where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
  and has_table_privilege(grantee.role_name, c.oid, access.privilege)
order by relation, role_name, privilege;

-- 4. Informational. Only ordinary and partitioned tables support RLS.
select 'info_rls_disabled' as problem, c.relname as relation
from pg_catalog.pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  and not c.relrowsecurity
order by relation;

-- 5. Informational. Show every public bucket, including expected catalog images.
select 'info_public_bucket' as problem, b.id as bucket_id, b.name as bucket_name
from storage.buckets b
where b.public is true
order by bucket_name, bucket_id;
