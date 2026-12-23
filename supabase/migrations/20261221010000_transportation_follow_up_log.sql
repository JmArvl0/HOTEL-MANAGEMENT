-- Staff-only manual coordination. A log entry never represents a Fleet acknowledgment.
create table public.transportation_follow_up_log (
  event_id uuid primary key,
  link_id uuid not null references public.fleet_transport_links(id) on delete restrict,
  actor_id uuid not null references public.user_accounts(id) on delete restrict,
  action text not null check (action in ('CONTACT_ATTEMPT','CONTACT_REACHED','ESCALATED','RESOLVED')),
  note text not null check (length(note) between 1 and 1000 and note ~ '[^[:space:]]'),
  recorded_at timestamptz not null default now(),
  next_follow_up_at timestamptz,
  check (next_follow_up_at is null or (action <> 'RESOLVED' and next_follow_up_at > recorded_at))
);
create index transportation_follow_up_history on public.transportation_follow_up_log
  (link_id, recorded_at desc, event_id);
alter table public.transportation_follow_up_log enable row level security;
revoke all on public.transportation_follow_up_log from public, anon, authenticated, service_role;
grant select on public.transportation_follow_up_log to service_role;
grant insert (event_id, link_id, actor_id, action, note, next_follow_up_at)
  on public.transportation_follow_up_log to service_role;
