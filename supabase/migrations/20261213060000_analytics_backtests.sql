-- Task 8: results of checking the occupancy forecast against past nights.
-- One row per model version and last checked night; a rerun on the same day replaces it.
create table public.analytics_backtests (
  model_version text not null check (model_version <> ''),
  from_date date not null,
  through_date date not null,
  active_rooms integer not null check (active_rooms >= 0),
  nights_checked integer not null check (nights_checked >= 0),
  scores jsonb not null check (jsonb_typeof(scores) = 'array'),
  generated_at timestamptz not null default now(),
  primary key (model_version, through_date),
  check (from_date <= through_date)
);
alter table public.analytics_backtests enable row level security;
revoke all on table public.analytics_backtests from public, anon, authenticated, service_role;
grant select on table public.analytics_backtests to service_role;

create or replace function public.save_analytics_backtest(
  p_model_version text, p_from date, p_through date, p_active_rooms integer, p_nights integer, p_scores jsonb
) returns timestamptz language plpgsql security definer set search_path=public as $$
declare v_saved_at timestamptz;
begin
  if nullif(trim(p_model_version),'') is null or p_from is null or p_through is null or p_from > p_through
    or coalesce(p_active_rooms,-1) < 0 or coalesce(p_nights,-1) < 0
    or jsonb_typeof(p_scores) is distinct from 'array' or jsonb_array_length(p_scores) > 20 then
    raise exception 'INVALID_BACKTEST';
  end if;
  insert into analytics_backtests(model_version,from_date,through_date,active_rooms,nights_checked,scores)
  values(p_model_version,p_from,p_through,p_active_rooms,p_nights,p_scores)
  on conflict (model_version,through_date) do update set from_date=excluded.from_date, active_rooms=excluded.active_rooms,
    nights_checked=excluded.nights_checked, scores=excluded.scores, generated_at=now()
  returning generated_at into v_saved_at;
  return v_saved_at;
end$$;
revoke all on function public.save_analytics_backtest(text,date,date,integer,integer,jsonb) from public,anon,authenticated;
grant execute on function public.save_analytics_backtest(text,date,date,integer,integer,jsonb) to service_role;
