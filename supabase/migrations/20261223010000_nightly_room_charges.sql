-- Nightly room charges at the night audit (plan Task 30).
--
-- Closing an operating day posts one room charge for every room-night of that day, so room
-- revenue lands on the night it was earned.
--
-- Money model: the folio already owes the whole stay from booking (reservations.total and
-- invoices.amount). A posting says WHICH NIGHT part of that amount belongs to. It is never
-- added to an invoice, so a guest cannot be charged twice and balances, deposits, receipts
-- and refunds do not change.
--
-- Rows are written only by the close, in the same transaction, and never change. Days closed
-- before this migration are not backfilled: their snapshot stays the only record.
begin;

create table public.room_charge_postings (
  id uuid primary key default gen_random_uuid(),
  business_date date not null references public.hotel_night_audits(business_date),
  reservation_id text not null references public.reservations(id),
  room_number text,
  room_type text,
  -- What the guest pays for the night: the frozen rate less its share of a promo discount.
  -- Service charge and VAT are inside the amount, never on top of it.
  amount numeric(12,2) not null check (amount >= 0),
  net_amount numeric(12,2) not null,
  service_charge numeric(12,2) not null,
  vat_amount numeric(12,2) not null,
  posted_at timestamptz not null default clock_timestamp(),
  constraint room_charge_postings_once unique (reservation_id, business_date),
  constraint room_charge_postings_split check (net_amount + service_charge + vat_amount = amount)
);
create index room_charge_postings_day on public.room_charge_postings (business_date);
alter table public.room_charge_postings enable row level security;
revoke all on public.room_charge_postings from public, anon, authenticated, service_role;
grant select on public.room_charge_postings to service_role;
create trigger hotel_immutable_close before update or delete on public.room_charge_postings
  for each row execute function public.hotel_immutable_close();

-- The room-nights of one day and their price. Early departure keeps the contracted nights;
-- cancelled and no-show bookings have none. The day total and the postings both read this.
create function public.hotel_room_nights(p_day date)
returns table (reservation_id text, amount numeric)
language sql stable security definer set search_path = public as $$
  select r.id, promo_net_night(r.nightly_rates, p_day, r.discount_amount, (r.promo_snapshot->>'discountedTo')::date)
  from reservations r where r.check_in <= p_day and r.check_out > p_day
    and (r.status in ('confirmed','checked_in') or (r.status = 'checked_out' and p_day < hotel_today()));
$$;

-- What the next close will post, for the review screen.
create function public.hotel_room_charge_preview(p_day date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('reservationId', r.id, 'guest', r.guest_name,
    'room', r.room_number, 'roomType', r.room_type, 'amount', n.amount) order by r.room_number nulls last, r.id), '[]'::jsonb)
  from hotel_room_nights(p_day) n join reservations r on r.id = n.reservation_id;
$$;

-- Same split as accounting_generate_document and inclusiveTaxBreakdown in lib/accounting.ts:
-- VAT takes the rounding, so the parts always add up to the amount.
create function public.post_room_charges() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into room_charge_postings (business_date, reservation_id, room_number, room_type, amount, net_amount, service_charge, vat_amount)
  select new.business_date, r.id, r.room_number, r.room_type, gross, net, service, gross - net - service
  from hotel_room_nights(new.business_date) n
  join reservations r on r.id = n.reservation_id
  cross join hotel_operational_policies p
  cross join lateral (select round(n.amount, 2) as gross,
    coalesce((r.operational_policy_snapshot->>'vatRateBp')::numeric, p.vat_rate_bp, 0) / 10000 as vat_rate,
    coalesce((r.operational_policy_snapshot->>'serviceChargeBp')::numeric, p.service_charge_bp, 0) / 10000 as service_rate) rate
  cross join lateral (select round(gross / ((1 + service_rate) * (1 + vat_rate)), 2) as net) base
  cross join lateral (select round(net * service_rate, 2) as service) part
  where p.key = 'default';
  -- The closed total and its lines are one record. If they ever differ, nothing closes.
  if (select coalesce(sum(amount), 0) from room_charge_postings where business_date = new.business_date)
    is distinct from (new.snapshot->>'roomAccrual')::numeric then
    raise exception 'ROOM_CHARGES_MISMATCH';
  end if;
  return null;
end $$;
create trigger post_room_charges after insert on public.hotel_night_audits
  for each row execute function public.post_room_charges();

-- Thin edits to live functions. Each anchor must match exactly once, so a drifted body
-- (KI-003) stops the migration instead of being overwritten.
create function pg_temp.room_charge_patch(p_function regprocedure, p_edits text[])
returns void language plpgsql as $$
declare definition text := replace(pg_get_functiondef(p_function), chr(13), ''); edit integer; anchor text; patched text;
begin
  for edit in 1..array_length(p_edits, 1) loop
    -- A Windows checkout adds carriage returns to this file, so both sides are compared without them.
    anchor := replace(p_edits[edit][1], chr(13), '');
    patched := replace(p_edits[edit][2], chr(13), '');
    if cardinality(string_to_array(definition, anchor)) <> 2 then
      raise exception 'Unexpected definition of %: %', p_function, anchor;
    end if;
    definition := replace(definition, anchor, patched);
  end loop;
  execute definition;
end $$;

select pg_temp.room_charge_patch('public.hotel_daily_metrics(date)', array[
  [$a$ with stays as (
  select r.* from reservations r where r.check_in<=p_day and r.check_out>p_day
   and (r.status in('confirmed','checked_in') or (r.status='checked_out' and p_day<hotel_today()))
 ), rates as (
  select r.id,promo_net_night(r.nightly_rates,p_day,r.discount_amount,(r.promo_snapshot->>'discountedTo')::date) amount from stays r
 )$a$,
   $b$ with rates as (
  select reservation_id id,amount from hotel_room_nights(p_day)
 )$b$],
  [$a$(select count(*) from stays)$a$, $b$(select count(*) from rates)$b$]
]);

select pg_temp.room_charge_patch('public.hotel_night_audit_preview(uuid)', array[[
  $a$'metrics',case when actor in('manager','owner') then metrics else null end,$a$,
  $b$'metrics',case when actor in('manager','owner') then metrics else null end,
 'roomCharges',case when actor in('manager','owner') then hotel_room_charge_preview(p.operating_date) else null end,$b$
]]);
drop function pg_temp.room_charge_patch(regprocedure, text[]);

do $grants$
declare signature regprocedure;
begin
  for signature in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('hotel_room_nights', 'hotel_room_charge_preview', 'post_room_charges') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', signature);
  end loop;
end $grants$;

commit;
