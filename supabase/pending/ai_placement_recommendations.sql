-- UNNUMBERED DRAFT. Do not move into migrations until the linked migration
-- ledger and live objects have been checked by an authorized project member.
-- Background guidance stores only approved IDs and aggregate-source versions.

create table public.ai_placement_targets (
  role text not null check (role in ('front_desk','housekeeping','maintenance','accounting','manager','owner','admin')),
  module_id text not null check (module_id ~ '^[a-z_]+$'),
  module_name text not null,
  source_tables text[] not null,
  checked_at timestamptz not null default '-infinity',
  primary key (role, module_id)
);

create table public.ai_placement_results (
  role text not null,
  module_id text not null,
  outcome text not null check (outcome in ('selected','absent')),
  action_id text,
  fact_ids text[] not null default '{}',
  source_version text not null check (source_version ~ '^[a-f0-9]{64}$'),
  prompt_version text not null,
  model text,
  analyzed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (role, module_id),
  foreign key (role, module_id) references public.ai_placement_targets(role, module_id) on delete cascade,
  check ((outcome = 'selected' and action_id is not null and cardinality(fact_ids) > 0) or
         (outcome = 'absent' and action_id is null and cardinality(fact_ids) = 0))
);

create table public.ai_placement_work (
  role text not null,
  module_id text not null,
  generation bigint not null default 1,
  queued_at timestamptz not null default now(),
  lease_until timestamptz,
  attempts integer not null default 0,
  last_outcome text,
  primary key (role, module_id),
  foreign key (role, module_id) references public.ai_placement_targets(role, module_id) on delete cascade
);

create table public.ai_placement_attempts (
  id uuid primary key default gen_random_uuid(),
  role text not null,
  module_id text not null,
  generation bigint not null,
  model text,
  outcome text not null default 'reserved',
  created_at timestamptz not null default now()
);
create index ai_placement_attempts_recent_idx on public.ai_placement_attempts(created_at desc);

alter table public.ai_placement_targets enable row level security;
alter table public.ai_placement_results enable row level security;
alter table public.ai_placement_work enable row level security;
alter table public.ai_placement_attempts enable row level security;
revoke all on public.ai_placement_targets, public.ai_placement_results, public.ai_placement_work, public.ai_placement_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.ai_placement_targets, public.ai_placement_results, public.ai_placement_work, public.ai_placement_attempts to service_role;

create function public.ensure_ai_placement_work(p_role text, p_module_id text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.ai_placement_work(role, module_id) values (p_role, p_module_id)
  on conflict (role, module_id) do update set
    generation = ai_placement_work.generation + 1, queued_at = now(),
    lease_until = null, attempts = 0, last_outcome = null
  where ai_placement_work.attempts >= 3 and ai_placement_work.queued_at < now() - interval '1 hour';
  return true;
end;
$$;

create function public.enqueue_ai_placement_work(p_role text, p_module_id text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.ai_placement_work(role, module_id) values (p_role, p_module_id)
  on conflict (role, module_id) do update set
    generation = ai_placement_work.generation + 1, queued_at = now(),
    lease_until = null, attempts = 0, last_outcome = null;
  return true;
end;
$$;

create function public.claim_ai_placement_reconcile(p_limit integer)
returns table(role text, module_name text, module_id text)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return query
  with picked as (
    select t.role, t.module_id from public.ai_placement_targets t
    order by t.checked_at, t.role, t.module_id
    limit greatest(1, least(p_limit, 8)) for update skip locked
  )
  update public.ai_placement_targets t set checked_at = now()
  from picked p where t.role = p.role and t.module_id = p.module_id
  returning t.role, t.module_name, t.module_id;
end;
$$;

create function public.claim_ai_placement_work(p_limit integer)
returns table(role text, module_name text, module_id text, generation bigint)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return query
  with picked as (
    select w.role, w.module_id, t.module_name from public.ai_placement_work w
    join public.ai_placement_targets t on t.role = w.role and t.module_id = w.module_id
    where (w.lease_until is null or w.lease_until < now()) and w.attempts < 3
    order by w.queued_at, w.role, w.module_id
    limit greatest(1, least(p_limit, 3)) for update of w skip locked
  ), updated as (
    update public.ai_placement_work w set lease_until = now() + interval '2 minutes', attempts = w.attempts + 1
    from picked p where w.role = p.role and w.module_id = p.module_id
    returning w.role, w.module_id, w.generation
  )
  select u.role, p.module_name, u.module_id, u.generation from updated u
  join picked p on p.role = u.role and p.module_id = u.module_id;
end;
$$;

create function public.reserve_ai_placement_call(p_role text, p_module_id text, p_generation bigint)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('ai_placement_daily_budget', 0));
  delete from public.ai_placement_attempts where created_at < now() - interval '30 days';
  if (select count(*) from public.ai_placement_attempts where created_at >= now() - interval '24 hours') >= 100 then return null; end if;
  insert into public.ai_placement_attempts(role, module_id, generation) values (p_role, p_module_id, p_generation) returning id into v_id;
  return v_id;
end;
$$;

create function public.finish_ai_placement_work(
  p_role text, p_module_id text, p_generation bigint, p_outcome text,
  p_source_version text, p_action_id text, p_fact_ids text[], p_model text, p_prompt_version text
) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare v_generation bigint;
begin
  select w.generation into v_generation from public.ai_placement_work w
  where w.role = p_role and w.module_id = p_module_id for update;
  if v_generation is distinct from p_generation then return false; end if;
  if p_outcome in ('selected','absent') then
    insert into public.ai_placement_results(role, module_id, outcome, source_version, prompt_version, action_id, fact_ids, model, analyzed_at, expires_at)
    values (p_role, p_module_id, p_outcome, p_source_version, p_prompt_version, p_action_id, p_fact_ids, p_model, now(), now() + interval '6 hours')
    on conflict (role, module_id) do update set outcome = excluded.outcome, source_version = excluded.source_version,
      prompt_version = excluded.prompt_version, action_id = excluded.action_id, fact_ids = excluded.fact_ids, model = excluded.model,
      analyzed_at = excluded.analyzed_at, expires_at = excluded.expires_at;
  elsif p_outcome <> 'unchanged' then
    return false;
  end if;
  delete from public.ai_placement_work w where w.role = p_role and w.module_id = p_module_id and w.generation = p_generation;
  return true;
end;
$$;

create function public.release_ai_placement_work(p_role text, p_module_id text, p_generation bigint, p_outcome text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.ai_placement_work set lease_until = now() + interval '5 minutes', last_outcome = p_outcome
  where ai_placement_work.role = p_role and ai_placement_work.module_id = p_module_id and ai_placement_work.generation = p_generation;
  return found;
end;
$$;

revoke all on function public.ensure_ai_placement_work(text,text), public.enqueue_ai_placement_work(text,text),
  public.claim_ai_placement_reconcile(integer), public.claim_ai_placement_work(integer),
  public.reserve_ai_placement_call(text,text,bigint),
  public.finish_ai_placement_work(text,text,bigint,text,text,text,text[],text,text),
  public.release_ai_placement_work(text,text,bigint,text) from public, anon, authenticated;
grant execute on function public.ensure_ai_placement_work(text,text), public.enqueue_ai_placement_work(text,text),
  public.claim_ai_placement_reconcile(integer), public.claim_ai_placement_work(integer),
  public.reserve_ai_placement_call(text,text,bigint),
  public.finish_ai_placement_work(text,text,bigint,text,text,text,text[],text,text),
  public.release_ai_placement_work(text,text,bigint,text) to service_role;

-- A source mutation writes only queue metadata. Errors are swallowed so a
-- guidance outage cannot roll back a booking, room update, or payment.
create function public.queue_ai_placement_source_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.ai_placement_work(role, module_id)
  select role, module_id from public.ai_placement_targets where TG_TABLE_NAME = any(source_tables)
  on conflict (role, module_id) do update set generation = ai_placement_work.generation + 1,
    queued_at = now(), lease_until = null, attempts = 0, last_outcome = null;
  return null;
exception when others then
  return null;
end;
$$;
revoke all on function public.queue_ai_placement_source_change() from public, anon, authenticated;

do $$
declare v_table text;
begin
  foreach v_table in array array[
    'reservations','rooms','maintenance_orders','guest_requests','transportation_requests',
    'hotel_operational_policies','housekeeping_tasks','payments','invoices','refund_requests',
    'payment_reconciliations','inventory','inventory_movements','lost_found_items'
  ] loop
    if to_regclass('public.' || v_table) is not null then
      execute format('create trigger %I after insert or update or delete on public.%I for each statement execute function public.queue_ai_placement_source_change()', 'ai_placement_' || v_table, v_table);
    end if;
  end loop;
end;
$$;
