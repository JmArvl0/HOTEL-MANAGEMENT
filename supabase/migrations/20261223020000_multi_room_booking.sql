-- Multi-room booking (plan Task 28).
--
-- A guest or Front Desk books 2 to 4 rooms for the same dates in one go. Every room keeps
-- its own hold, reservation, folio, check-in, checkout and cancellation. A small group
-- record links them, so the single-room code keeps working room by room.
--
--   * Holds: all rooms are held in one transaction or none are.
--   * Payment: one Xendit payment covers the group. Each room's share is that room's own
--     deposit (or total), so the shares add up to the charge exactly. Every room is
--     confirmed or none is.
--   * Promo code: one code per booking. It takes money off one room, the eligible room
--     where it saves the most, and counts as one use.
--   * Hold limit: single rooms keep the limit of 3. A group may bring the guest to 4 rooms,
--     and rooms waiting for an online payment count too.
--   * Requests and the ride are stored on the first room only, so they are filed once.

create table public.booking_groups (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  user_id uuid references public.user_accounts(id) on delete set null,
  created_by uuid references public.user_accounts(id) on delete set null,
  -- What the one online payment charges, fixed when the checkout is created.
  checkout_amount numeric(12,2) check (checkout_amount > 0),
  created_at timestamptz not null default now()
);
alter table public.booking_groups enable row level security;
revoke all on public.booking_groups from public, anon, authenticated;
grant select, insert, update on public.booking_groups to service_role;

alter table public.booking_holds
  add column booking_group_id uuid references public.booking_groups(id),
  add column group_position smallint,
  add constraint booking_holds_group_check check ((booking_group_id is null) = (group_position is null));
alter table public.reservations
  add column booking_group_id uuid references public.booking_groups(id),
  add column group_position smallint,
  add constraint reservations_group_check check ((booking_group_id is null) = (group_position is null));
create index booking_holds_group on public.booking_holds (booking_group_id) where booking_group_id is not null;
create index reservations_group on public.reservations (booking_group_id) where booking_group_id is not null;

create function public.booking_group_max_rooms() returns integer
language sql immutable as $$ select 4 $$;

create function public.create_booking_group(p_user uuid, p_actor uuid) returns uuid
language sql security definer set search_path = public as $$
  insert into booking_groups(reference, user_id, created_by)
  values ('HVG-' || to_char(clock_timestamp(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)), p_user, p_actor)
  returning id;
$$;

-- Take the room-type locks of a whole group in one fixed order, before any room is touched.
create function public.lock_booking_group_types(p_types text[]) returns void
language plpgsql security definer set search_path = public as $$
declare v_type text;
begin
  for v_type in select distinct lower(t) from unnest(p_types) t order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended(v_type, 0));
  end loop;
end $$;

create function public.copy_booking_group() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.reservation_id is null and new.reservation_id is not null and new.booking_group_id is not null then
    update reservations set booking_group_id = new.booking_group_id, group_position = new.group_position
    where id = new.reservation_id;
  end if;
  return new;
end $$;
create trigger copy_booking_group after update of reservation_id on public.booking_holds
  for each row execute function public.copy_booking_group();

-- Rooms held together are released together. Replacing a group moves its rooms one by one,
-- so that one path turns this off for the group being replaced.
create function public.release_booking_group_holds() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('haven.replaced_group', true), '') <> new.booking_group_id::text then
    update booking_holds set status = 'expired'
    where booking_group_id = new.booking_group_id and token <> new.token and status = 'active' and reservation_id is null;
  end if;
  return new;
end $$;
create trigger release_booking_group_holds after update of status on public.booking_holds
  for each row when (old.status = 'active' and new.status = 'expired' and new.booking_group_id is not null)
  execute function public.release_booking_group_holds();

create function pg_temp.group_patch(p_function regprocedure, p_edits text[])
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

-- ---------------------------------------------------------------- promo codes

-- p_rooms: [{"position":1,"roomType":"Deluxe King","charge":9000}]. Returns the
-- promo_code_check answer for the room where the code saves the most, plus "position".
create function public.booking_group_promo(p_code text, p_user uuid, p_rooms jsonb, p_check_in date, p_check_out date, p_except_hold uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare room jsonb; answer jsonb; best jsonb; refused jsonb;
begin
  for room in select value from jsonb_array_elements(p_rooms) order by (value->>'position')::integer loop
    answer := promo_code_check(p_code, p_user, room->>'roomType', p_check_in, p_check_out, (room->>'charge')::numeric, p_except_hold);
    if answer ? 'reason' then
      refused := coalesce(refused, answer);
    elsif best is null or (answer->>'discount')::numeric > (best->>'discount')::numeric then
      best := answer || jsonb_build_object('position', (room->>'position')::integer);
    end if;
  end loop;
  return coalesce(best, refused);
end $$;

create function public.preview_group_promo_code(p_code text, p_user uuid, p_room_types text[], p_check_in date, p_check_out date, p_hold uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rooms jsonb; own_hold uuid; answer jsonb;
begin
  if cardinality(p_room_types) not between 2 and booking_group_max_rooms() then raise exception 'INVALID_GROUP_ROOMS'; end if;
  select jsonb_agg(jsonb_build_object('position', t.position, 'roomType', t.name,
    'charge', (select round(sum(rate), 2) from room_nightly_rates(t.name, p_check_in, p_check_out))))
  into rooms from unnest(p_room_types) with ordinality t(name, position);
  select mine.token into own_hold from booking_holds lead join booking_holds mine on mine.booking_group_id = lead.booking_group_id
  where lead.token = p_hold and lead.user_id = p_user and mine.promo_code_id is not null limit 1;
  answer := booking_group_promo(p_code, p_user, rooms, p_check_in, p_check_out, own_hold);
  if answer ? 'reason' then return answer; end if;
  return jsonb_build_object('code', answer->'snapshot'->'code', 'discountType', answer->'snapshot'->'discountType',
    'discountValue', answer->'snapshot'->'discountValue', 'discount', answer->'discount', 'position', answer->'position');
end $$;

-- ---------------------------------------------------------------- guest holds

-- The single-room limit stays 3. While a group is being created the guest may reach 4 rooms.
select pg_temp.group_patch('public.create_booking_hold(uuid,text,date,date,integer,text,text,text,text,text,text,text,text,jsonb,jsonb,jsonb)', array[[
  $a$and h.reservation_id is null and h.expires_at > now()) >= guest_hold_limit then$a$,
  $b$and h.reservation_id is null and h.expires_at > now())
       >= (case when current_setting('haven.booking_group', true) = 'on' then booking_group_max_rooms() else guest_hold_limit end) then$b$
]]);

-- p_details holds the shared guest details plus
-- "rooms": [{"roomType","roomId","guests","breakfastOfferId"?}] and optionally
-- "holdToken" (any room of the group being replaced) and "promoCode".
create function public.create_group_booking_hold_attempt(p_user uuid, p_attempt uuid, p_details jsonb, p_breakfast_enabled boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  prior jsonb; rooms jsonb := p_details->'rooms'; room jsonb; details jsonb;
  shared jsonb := p_details - 'rooms' - 'holdToken' - 'promoCode';
  room_count integer; place integer; v_group uuid; replaced_group uuid; replaced uuid;
  created uuid; lead uuid; pick jsonb; expires timestamptz;
begin
  if jsonb_typeof(p_details) is distinct from 'object' or p_attempt is null then raise exception 'INVALID_GROUP_ROOMS'; end if;
  perform pg_advisory_xact_lock(hashtextextended('booking-attempt:' || p_user || ':' || p_attempt, 0));
  prior := read_booking_hold_attempt(p_user, p_attempt, p_details);
  if prior is not null then return prior; end if;

  if jsonb_typeof(rooms) is distinct from 'array' then raise exception 'INVALID_GROUP_ROOMS'; end if;
  room_count := jsonb_array_length(rooms);
  if room_count not between 2 and booking_group_max_rooms()
    or exists (select 1 from jsonb_array_elements(rooms) e
      where nullif(e.value->>'roomType', '') is null or nullif(e.value->>'roomId', '') is null) then
    raise exception 'INVALID_GROUP_ROOMS';
  end if;

  -- Same order as a single hold: expired rows, room types, then the guest.
  perform expire_booking_holds();
  perform lock_booking_group_types(array(select e.value->>'roomType' from jsonb_array_elements(rooms) e));
  perform pg_advisory_xact_lock(hashtextextended('booking-guest:' || p_user, 0));

  if p_details->>'holdToken' is not null then
    select booking_group_id into replaced_group from booking_holds
    where token = (p_details->>'holdToken')::uuid and user_id = p_user and status = 'active' and reservation_id is null
      and expires_at > now();
    if replaced_group is null then raise exception 'HOLD_NOT_FOUND'; end if;
    perform set_config('haven.replaced_group', replaced_group::text, true);
    perform 1 from booking_holds where booking_group_id = replaced_group order by group_position for update;
  end if;

  -- A room of the old group that kept its type and dates was already accepted under the
  -- stay rules, exactly like editing the details of a single held room.
  for room in select value from jsonb_array_elements(rooms) loop
    if not exists (select 1 from booking_holds h where h.booking_group_id = replaced_group and h.status = 'active'
      and h.expires_at > now() and h.room_type = room->>'roomType'
      and h.check_in = (p_details->>'checkIn')::date and h.check_out = (p_details->>'checkOut')::date) then
      perform stay_rule_enforce(room->>'roomType', (p_details->>'checkIn')::date, (p_details->>'checkOut')::date);
    end if;
  end loop;

  -- Rooms the guest took out of the booking are released first. Rooms that stay are handed
  -- over one by one below, which keeps the breakfast price already agreed for them.
  update booking_holds set status = 'expired' where booking_group_id = replaced_group and status = 'active'
    and selected_room_id not in (select e.value->>'roomId' from jsonb_array_elements(rooms) e);

  -- Unpaid online checkouts still block rooms, so they count towards the limit of a group.
  if room_count + (select count(*) from booking_holds h where h.user_id = p_user and h.booking_group_id is distinct from replaced_group
      and ((h.status = 'active' and h.reservation_id is null and h.expires_at > now())
        or (h.status = 'payment_submitted' and exists (select 1 from payments p where p.reservation_id = h.reservation_id
          and p.payment_gateway = 'xendit' and p.status = 'pending_verification')))) > booking_group_max_rooms() then
    raise exception 'HOLD_LIMIT_REACHED';
  end if;

  v_group := create_booking_group(p_user, p_user);
  perform set_config('haven.booking_group', 'on', true);
  for room, place in select e.value, e.ordinality from jsonb_array_elements(rooms) with ordinality e order by e.ordinality loop
    details := shared || room;
    if place > 1 then
      details := details || jsonb_build_object('requestOptions', '[]'::jsonb, 'specialRequests', null, 'transportationPreferences', null);
    end if;
    select token into replaced from booking_holds where booking_group_id = replaced_group and status = 'active'
      and selected_room_id = room->>'roomId';
    if p_breakfast_enabled then
      created := hotel_create_breakfast_booking_hold(p_user, room->>'roomId', details, (room->>'breakfastOfferId')::uuid, replaced);
    else
      created := create_exact_booking_hold(p_user, room->>'roomId', details, replaced);
    end if;
    update booking_holds set booking_group_id = v_group, group_position = place where token = created;
    if place = 1 then lead := created; end if;
  end loop;
  perform set_config('haven.booking_group', '', true);
  perform set_config('haven.replaced_group', '', true);

  if nullif(trim(p_details->>'promoCode'), '') is not null then
    pick := booking_group_promo(p_details->>'promoCode', p_user,
      (select jsonb_agg(jsonb_build_object('position', group_position, 'roomType', room_type, 'charge', subtotal))
       from booking_holds where booking_group_id = v_group),
      (p_details->>'checkIn')::date, (p_details->>'checkOut')::date);
    if pick ? 'reason' then raise exception '%', pick->>'reason'; end if;
    select token into created from booking_holds where booking_group_id = v_group and group_position = (pick->>'position')::integer;
    -- Takes the code's row lock and checks the limits again before the use is counted.
    perform promo_apply_to_hold(p_user, created, p_details->>'promoCode', null);
  end if;

  insert into booking_hold_attempts values (p_user, p_attempt, md5(p_details::text), lead);
  select min(expires_at) into expires from booking_holds where booking_group_id = v_group;
  return jsonb_build_object('token', lead, 'expiresAt', expires, 'replayed', false, 'roomType', rooms->0->>'roomType');
end $$;

-- ---------------------------------------------------------------- one online payment

-- The first room's payment carries the provider reference, session and full charge until the
-- money arrives. The other rooms wait with the same deadline.
create function public.hotel_begin_group_xendit_checkout(p_group uuid, p_user_id uuid, p_channel text, p_payment_choice text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  g booking_groups%rowtype; h booking_holds%rowtype; lead_hold booking_holds%rowtype; p payments%rowtype;
  deposits numeric; totals numeric; charge numeric; ref text; may_create boolean; all_pending boolean;
begin
  perform lock_booking_group_types(array(select room_type from booking_holds where booking_group_id = p_group));
  perform 1 from booking_holds where booking_group_id = p_group order by group_position for update;
  select * into g from booking_groups where id = p_group for update;
  select * into lead_hold from booking_holds where booking_group_id = p_group and group_position = 1 and user_id = p_user_id;
  if not found then raise exception 'HOLD_NOT_FOUND'; end if;

  if lead_hold.reservation_id is null then
    if not exists (select 1 from hotel_operational_policies where key = 'default' and deposit_method = 'xendit') then
      raise exception 'DEPOSIT_METHOD_INACTIVE';
    end if;
    ref := 'haven-test-' || gen_random_uuid()::text;
    for h in select * from booking_holds where booking_group_id = p_group order by group_position loop
      -- Raises on an expired hold, a changed rate or a room that is gone, which undoes every room.
      perform * from submit_gateway_deposit(h.token, p_user_id, ref || ':room' || h.group_position);
      select * into h from booking_holds where token = h.token;
      update payments set method = 'gateway_xendit', payment_gateway = 'xendit', gateway_reference_id = null,
        provider_reference_id = case when h.group_position = 1 then ref end,
        gateway_expires_at = now() + interval '16 minutes', gateway_updated_at = now()
      where reservation_id = h.reservation_id and purpose = 'reservation_deposit';
      update reservations set payment_method = 'gateway_xendit', payment_due_at = now() + interval '16 minutes' where id = h.reservation_id;
      update invoices set method = 'gateway_xendit' where reservation_id = h.reservation_id;
    end loop;
    select * into lead_hold from booking_holds where token = lead_hold.token;
  end if;

  perform 1 from reservations where booking_group_id = p_group order by id for update;
  select * into p from payments where reservation_id = lead_hold.reservation_id and purpose = 'reservation_deposit'
    and payment_gateway = 'xendit' for update;
  if not found then raise exception 'XENDIT_PAYMENT_NOT_FOUND'; end if;
  select sum(q.amount), sum(r.total), bool_and(r.status = 'pending' and q.status = 'pending_verification')
  into deposits, totals, all_pending
  from reservations r join payments q on q.reservation_id = r.id and q.purpose = 'reservation_deposit' and q.payment_gateway = 'xendit'
  where r.booking_group_id = p_group;

  charge := case p_payment_choice when 'full' then totals when 'deposit' then deposits else coalesce(g.checkout_amount, deposits) end;
  may_create := all_pending and p.gateway_reference_id is null and p.gateway_creation_started_at is null
    and p.gateway_expires_at > now() + interval '11 minutes';
  if may_create then
    update booking_groups set checkout_amount = charge where id = p_group;
    update payments set gateway_checkout_amount = charge, gateway_creation_started_at = now(),
      gateway_requested_channel = p_channel, gateway_updated_at = now() where id = p.id returning * into p;
  elsif charge is distinct from coalesce(g.checkout_amount, deposits) then
    raise exception 'XENDIT_AMOUNT_ALREADY_SELECTED';
  end if;

  return jsonb_build_object('paymentId', p.id, 'reservationId', lead_hold.reservation_id, 'status', p.status, 'reference', p.provider_reference_id,
    'checkoutUrl', case when all_pending and p.gateway_expires_at > now() then p.gateway_checkout_url end,
    'sessionId', p.gateway_reference_id, 'expiresAt', p.gateway_expires_at, 'amount', charge, 'create', may_create,
    'paymentChoice', case when charge = totals then 'full' else 'deposit' end,
    'firstName', lead_hold.first_name, 'lastName', lead_hold.last_name, 'channel', p.gateway_requested_channel);
end $$;

select pg_temp.group_patch('public.hotel_begin_xendit_checkout(uuid,uuid,text,text)', array[[
  $a$  perform pg_advisory_xact_lock(hashtextextended(lower(h.room_type),0));$a$,
  $b$  if h.booking_group_id is not null then
    return hotel_begin_group_xendit_checkout(h.booking_group_id,p_user_id,p_channel,p_payment_choice);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(lower(h.room_type),0));$b$
]]);

-- The session covers the group, and its deadline applies to every room.
select pg_temp.group_patch('public.hotel_attach_xendit_session(text,text,text,timestamp with time zone,numeric)', array[
  [$a$declare p payments%rowtype;begin$a$, $b$declare p payments%rowtype;v_group uuid;expected numeric;begin$b$],
  [$a$  if p_session !~ '^ps-[a-zA-Z0-9-]+$'$a$,
   $b$  select r.booking_group_id,g.checkout_amount into v_group,expected from reservations r
    left join booking_groups g on g.id=r.booking_group_id where r.id=p.reservation_id;
  if v_group is null then expected:=coalesce(p.gateway_checkout_amount,p.amount);end if;
  if p_session !~ '^ps-[a-zA-Z0-9-]+$'$b$],
  [$a$p_amount is distinct from coalesce(p.gateway_checkout_amount,p.amount)$a$, $b$p_amount is distinct from expected$b$],
  [$a$  update reservations set payment_due_at=p_expires where id=p.reservation_id and status='pending';$a$,
   $b$  update reservations set payment_due_at=p_expires where id=p.reservation_id and status='pending';
  if v_group is not null then
    update payments q set gateway_expires_at=p_expires,gateway_updated_at=now() from reservations r
      where r.booking_group_id=v_group and q.reservation_id=r.id and q.id<>p.id and q.purpose='reservation_deposit'
        and q.payment_gateway='xendit' and q.status='pending_verification';
    update reservations set payment_due_at=p_expires where booking_group_id=v_group and id<>p.reservation_id and status='pending';
  end if;$b$]
]);

create function public.hotel_process_group_xendit_event(p_group uuid, p_payment uuid, p_event text, p_session text, p_amount numeric,
  p_currency text, p_transaction text, p_channel text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  g booking_groups%rowtype; p payments%rowtype; room record; deposits numeric; totals numeric; all_pending boolean;
  share numeric; suffix text; outcome text; room_ids jsonb;
begin
  perform lock_booking_group_types(array(select room_type from reservations where booking_group_id = p_group));
  perform 1 from reservations where booking_group_id = p_group order by id for update;
  perform 1 from payments q join reservations r on r.id = q.reservation_id where r.booking_group_id = p_group
    and q.purpose = 'reservation_deposit' and q.payment_gateway = 'xendit' order by q.id for update of q;
  select * into g from booking_groups where id = p_group;
  select * into p from payments where id = p_payment;
  select sum(q.amount), sum(r.total), bool_and(r.status = 'pending' and q.status = 'pending_verification' and q.gateway_expires_at > now()),
    jsonb_agg(r.id order by r.group_position)
  into deposits, totals, all_pending, room_ids
  from reservations r join payments q on q.reservation_id = r.id and q.purpose = 'reservation_deposit' and q.payment_gateway = 'xendit'
  where r.booking_group_id = p_group;

  if p.gateway_reference_id is null or p.gateway_reference_id is distinct from p_session or g.checkout_amount is distinct from p_amount
    or p.currency is distinct from p_currency or p_currency is distinct from 'PHP'
    or (all_pending and p_amount is distinct from deposits and p_amount is distinct from totals) then
    raise exception 'XENDIT_SESSION_MISMATCH';
  end if;
  if p_event = 'payment_session.completed' and (p_transaction is null or p_transaction !~ '^py-[a-zA-Z0-9-]+$') then
    raise exception 'XENDIT_TRANSACTION_REQUIRED';
  end if;

  if p.status = 'paid' then
    if p_event = 'payment_session.completed' and p.gateway_payment_id is distinct from p_transaction then raise exception 'XENDIT_SESSION_MISMATCH'; end if;
    outcome := 'already_paid';
  elsif p_event = 'payment_session.completed' and all_pending then
    -- Each room receives its own deposit, or its own total. No amount is divided, so no
    -- centavo can be lost. Any failure below undoes the whole payment.
    for room in select r.id reservation_id, r.total, r.group_position, q.* from reservations r
      join payments q on q.reservation_id = r.id and q.purpose = 'reservation_deposit' and q.payment_gateway = 'xendit'
      where r.booking_group_id = p_group order by r.group_position loop
      share := case when p_amount = deposits then room.amount else room.total end;
      suffix := case when room.id = p.id then '' else ':room' || room.group_position end;
      update payments set gateway_payment_id = p_transaction || suffix, gateway_channel = p_channel, reference = p_transaction || suffix,
        gateway_checkout_amount = share, gateway_updated_at = now() where id = room.id;
      if share > room.amount then
        insert into payments(invoice_id, reservation_id, amount, currency, method, reference, purpose, status,
          payment_gateway, gateway_channel, submitted_at, verified_at, notes)
        values (room.invoice_id, room.reservation_id, share - room.amount, room.currency, room.method, p_transaction || suffix || ':balance',
          'stay_payment', 'paid', 'xendit', p_channel, room.submitted_at, now(), 'Balance portion of the Xendit payment');
      end if;
      perform * from hotel_confirm_xendit_payment(room.id, p_session || suffix, 'xendit:completed:' || p_session || suffix);
    end loop;
    outcome := 'confirmed';
  elsif p_event = 'payment_session.completed' then
    -- Never revive released rooms or confirm part of a group. Accounting reviews the money.
    update payments set gateway_payment_id = p_transaction, gateway_channel = p_channel,
      notes = 'Xendit sandbox payment for several rooms arrived after inventory release; Accounting review required',
      gateway_updated_at = now() where id = p.id;
    outcome := 'review_required';
  else
    update payments q set status = 'expired', gateway_updated_at = now() from reservations r
      where r.booking_group_id = p_group and q.reservation_id = r.id and q.purpose = 'reservation_deposit'
        and q.payment_gateway = 'xendit' and q.status = 'pending_verification';
    update booking_holds set status = 'expired' where booking_group_id = p_group and status = 'payment_submitted';
    update reservations set status = 'cancelled', payment_status = 'failed', cancellation_reason = 'Xendit sandbox checkout expired'
      where booking_group_id = p_group and status = 'pending';
    outcome := 'expired';
  end if;
  insert into audit_logs(action, entity_type, entity_id, after_data) values ('xendit_webhook', 'payment', p.id::text,
    jsonb_build_object('event', p_event, 'sessionId', p_session, 'outcome', outcome, 'bookingGroup', g.reference, 'reservations', room_ids));
  return jsonb_build_object('reservationId', p.reservation_id, 'outcome', outcome);
end $$;

select pg_temp.group_patch('public.hotel_process_xendit_event(text,text,text,numeric,text,text,text)', array[[
  $a$  select * into r from reservations where id=p.reservation_id;
$a$,
  $b$  select * into r from reservations where id=p.reservation_id;
  if r.booking_group_id is not null then
    return hotel_process_group_xendit_event(r.booking_group_id,p.id,p_event,p_session,p_amount,p_currency,p_transaction,p_channel);
  end if;
$b$
]]);

-- A payment under review concerns every room it was meant to pay for.
create or replace function public.guest_xendit_review_status(p_reservation text, p_guest uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from reservations own
    join reservations r on r.id=own.id or r.booking_group_id=own.booking_group_id
    join payments p on p.reservation_id=r.id
    join xendit_payment_reviews v on v.payment_id=p.id
    where own.id=p_reservation and own.user_id=p_guest and r.user_id=p_guest and v.state='open');
$$;

-- ---------------------------------------------------------------- cancellation

-- One checkout pays for the whole group, so a single room cannot leave it half way.
select pg_temp.group_patch('public.cancel_reservation(text,uuid,text)', array[[
  $a$ if nullif(trim(p_reason),'') is null then raise exception 'CANCELLATION_REASON_REQUIRED';end if;$a$,
  $b$ if nullif(trim(p_reason),'') is null then raise exception 'CANCELLATION_REASON_REQUIRED';end if;
 if r.status='pending' and r.booking_group_id is not null
   and coalesce(current_setting('haven.cancelled_group',true),'')<>r.booking_group_id::text then raise exception 'GROUP_PAYMENT_PENDING';end if;$b$
]]);

-- Cancels the chosen rooms, or every room that has not arrived, in one transaction. Each room
-- keeps its own policy, fee and refund request. Unpaid rooms share one online payment, so they
-- are only cancelled together. p_reason_code is given by Front Desk only.
create function public.cancel_booking_group(p_group uuid, p_actor uuid, p_reason text, p_reason_code text default null, p_rooms text[] default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare room reservations%rowtype; settled jsonb; result jsonb := '[]';
begin
  perform hotel_lock_operating_day();
  if exists (select 1 from user_accounts where id = p_actor and role = 'guest')
    and not exists (select 1 from reservations where booking_group_id = p_group and user_id = p_actor) then
    raise exception 'RESERVATION_OWNERSHIP_REQUIRED';
  end if;
  perform 1 from reservations where booking_group_id = p_group order by id for update;
  if exists (select 1 from unnest(p_rooms) chosen where not exists (select 1 from reservations
      where id = chosen and booking_group_id = p_group and status in ('pending', 'confirmed'))) then
    raise exception 'RESERVATION_NOT_CANCELLABLE';
  end if;
  if exists (select 1 from reservations where booking_group_id = p_group and status = 'pending' and id = any(p_rooms))
    and exists (select 1 from reservations where booking_group_id = p_group and status = 'pending' and id <> all(p_rooms)) then
    raise exception 'GROUP_PAYMENT_PENDING';
  end if;
  perform set_config('haven.cancelled_group', p_group::text, true);
  for room in select * from reservations where booking_group_id = p_group and status in ('pending', 'confirmed')
    and (p_rooms is null or id = any(p_rooms)) order by id loop
    if p_reason_code is null then
      select to_jsonb(c) into settled from cancel_reservation(room.id, p_actor, p_reason) c;
    else
      settled := hotel_staff_close_reservation(p_actor, room.id, 'cancelled', p_reason_code, p_reason);
    end if;
    result := result || jsonb_build_array(settled || jsonb_build_object('reservationId', room.id));
  end loop;
  perform set_config('haven.cancelled_group', '', true);
  if jsonb_array_length(result) = 0 then raise exception 'RESERVATION_NOT_CANCELLABLE'; end if;
  return result;
end $$;

-- ---------------------------------------------------------------- Front Desk

-- p_rooms: [{"roomType","guests","quotedTotal"}]. Uses the single-room booking for each room.
create function public.hotel_staff_booking_group_create(p_actor uuid, p_key uuid, p_guest_id text, p_guest_name text, p_email text,
  p_phone text, p_stay_phone text, p_check_in date, p_check_out date, p_source text, p_requests text, p_arrival text, p_rooms jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  payload jsonb := jsonb_build_object('sha256', encode(sha256(convert_to(jsonb_build_object('guestId', p_guest_id, 'name', p_guest_name,
    'email', p_email, 'phone', p_phone, 'stayPhone', p_stay_phone, 'in', p_check_in, 'out', p_check_out, 'source', p_source,
    'requests', p_requests, 'arrival', p_arrival, 'rooms', p_rooms)::text, 'UTF8')), 'hex'));
  result jsonb; room jsonb; place integer; made jsonb; v_group uuid; v_guest text := p_guest_id; bookings jsonb := '[]'; amount numeric := 0;
begin
  perform hotel_actor(p_actor, array['front_desk']);
  result := hotel_request_result(p_key, 'staff_booking_group_create', 'booking_group', p_actor, payload);
  if result is not null then return result; end if;
  if jsonb_typeof(p_rooms) is distinct from 'array' then raise exception 'INVALID_GROUP_ROOMS'; end if;
  if jsonb_array_length(p_rooms) not between 2 and booking_group_max_rooms()
    or exists (select 1 from jsonb_array_elements(p_rooms) e where e.value->>'quotedTotal' is null) then
    raise exception 'INVALID_GROUP_ROOMS';
  end if;
  perform lock_booking_group_types(array(select e.value->>'roomType' from jsonb_array_elements(p_rooms) e));
  v_group := create_booking_group(null, p_actor);
  for room, place in select e.value, e.ordinality from jsonb_array_elements(p_rooms) with ordinality e order by e.ordinality loop
    made := hotel_staff_booking_create(p_actor, md5(p_key::text || ':room' || place)::uuid, v_guest,
      case when v_guest is null then p_guest_name end, p_email, case when v_guest is null then p_phone end, p_stay_phone,
      room->>'roomType', p_check_in, p_check_out, (room->>'guests')::integer, p_source,
      case when place = 1 then p_requests end, p_arrival, (room->>'quotedTotal')::numeric, false);
    update reservations set booking_group_id = v_group, group_position = place where id = made->>'reservation_id' returning guest_id into v_guest;
    bookings := bookings || jsonb_build_array(made || jsonb_build_object('room_type', room->>'roomType'));
    amount := amount + (made->>'total')::numeric;
  end loop;
  result := (bookings->0) || jsonb_build_object('total', amount, 'group_id', v_group,
    'group_reference', (select reference from booking_groups where id = v_group), 'rooms', bookings);
  insert into hotel_operation_requests(id, action, entity, actor, payload, result)
    values (p_key, 'staff_booking_group_create', 'booking_group', p_actor, payload, result);
  return result;
end $$;

create function public.hotel_staff_booking_group_result(p_actor uuid, p_key uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare result jsonb;
begin
  perform hotel_actor(p_actor, array['front_desk']);
  select r.result into result from hotel_operation_requests r
    where r.id = p_key and r.actor = p_actor and r.action = 'staff_booking_group_create';
  return result;
end $$;

-- One payment at the desk for several rooms. Every room with a balance takes a share in
-- proportion to that balance, rounded down to the centavo. The centavos left over go one
-- by one to the rooms in order, so the shares always add up to the money received.
create function public.hms_collect_group_payment(p_group uuid, p_amount numeric, p_method text, p_reference text, p_key uuid, p_staff uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  payload jsonb := jsonb_build_object('amount', p_amount, 'method', lower(trim(p_method)), 'reference', trim(p_reference));
  result jsonb; room record; due numeric; spare numeric; share numeric; paid jsonb; payments_made jsonb := '[]'; taken integer := 0;
begin
  -- Same lock order as a single payment: day, request, drawer, stays, folios.
  perform hotel_lock_operating_day();
  perform hotel_actor(p_staff, array['front_desk']);
  result := hotel_request_result(p_key, 'booking_group_payment', p_group::text, p_staff, payload);
  if result is not null then return result; end if;
  if p_amount is null or p_amount <> round(p_amount, 2) or p_amount <= 0 then raise exception 'INVALID_PAYMENT_AMOUNT'; end if;
  if lower(trim(p_method)) = 'cash' then perform pg_advisory_xact_lock(hashtextextended('cash_shift_open', 0)); end if;
  perform 1 from reservations where booking_group_id = p_group order by id for update;
  perform 1 from invoices i join reservations r on r.id = i.reservation_id where r.booking_group_id = p_group order by r.id for update of i;
  select coalesce(sum(i.balance), 0) into due from invoices i join reservations r on r.id = i.reservation_id
    where r.booking_group_id = p_group and r.status in ('confirmed', 'checked_in') and i.balance > 0;
  if due = 0 then raise exception 'RESERVATION_NOT_PAYMENT_READY'; end if;
  if p_amount > due then raise exception 'PAYMENT_EXCEEDS_BALANCE'; end if;
  select p_amount - sum(trunc(p_amount * i.balance / due, 2)) into spare from invoices i join reservations r on r.id = i.reservation_id
    where r.booking_group_id = p_group and r.status in ('confirmed', 'checked_in') and i.balance > 0;
  for room in select r.id, r.confirmation_number, r.room_type, r.group_position, i.balance from reservations r join invoices i on i.reservation_id = r.id
    where r.booking_group_id = p_group and r.status in ('confirmed', 'checked_in') and i.balance > 0 order by r.group_position loop
    share := trunc(p_amount * room.balance / due, 2);
    if spare > 0 and share < room.balance then share := share + 0.01; spare := spare - 0.01; end if;
    continue when share = 0;
    taken := taken + 1;
    paid := hms_collect_payment(room.id, share, p_method,
      case when taken = 1 then p_reference else nullif(trim(p_reference), '') || ':room' || room.group_position end,
      md5(p_key::text || ':' || room.id)::uuid, p_staff, false);
    payments_made := payments_made || jsonb_build_array(jsonb_build_object('reservationId', room.id, 'confirmationNumber', room.confirmation_number,
      'roomType', room.room_type, 'position', room.group_position, 'amount', share, 'balance', paid->'balance', 'receipt', paid->'receipt'));
  end loop;
  if (select sum((e.value->>'amount')::numeric) from jsonb_array_elements(payments_made) e) is distinct from p_amount then
    raise exception 'GROUP_PAYMENT_NOT_ALLOCATED';
  end if;
  result := jsonb_build_object('amount', p_amount, 'balance', due - p_amount, 'payments', payments_made);
  insert into hotel_operation_requests(id, action, entity, actor, payload, result)
    values (p_key, 'booking_group_payment', p_group::text, p_staff, payload, result);
  return result;
end $$;

-- Booking lists show which rooms belong together.
create function public.booking_group_label(p_reservation text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('booking_group', jsonb_build_object('id', g.id, 'reference', g.reference, 'position', r.group_position,
    'size', (select count(*) from reservations m where m.booking_group_id = g.id)))
  from reservations r join booking_groups g on g.id = r.booking_group_id where r.id = p_reservation;
$$;
select pg_temp.group_patch('public.hotel_front_office_booking_page(uuid,text,date,date,text,text,text,integer)', array[
  [$a$jsonb_build_object('folio_balance',i.balance) order by r.created_at desc,r.id)
      from list r$a$, $b$jsonb_build_object('folio_balance',i.balance)||coalesce(booking_group_label(r.id),'{}') order by r.created_at desc,r.id)
      from list r$b$],
  [$a$jsonb_build_object('folio_balance',i.balance) order by r.created_at desc,r.id)
      from daily r$a$, $b$jsonb_build_object('folio_balance',i.balance)||coalesce(booking_group_label(r.id),'{}') order by r.created_at desc,r.id)
      from daily r$b$]
]);

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (
    'booking_group_max_rooms', 'create_booking_group', 'lock_booking_group_types', 'copy_booking_group', 'release_booking_group_holds',
    'booking_group_promo', 'preview_group_promo_code', 'create_group_booking_hold_attempt', 'hotel_begin_group_xendit_checkout',
    'hotel_process_group_xendit_event', 'guest_xendit_review_status', 'cancel_booking_group', 'hotel_staff_booking_group_create',
    'hotel_staff_booking_group_result', 'hms_collect_group_payment', 'booking_group_label') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
-- The remaining helpers stay ungranted: only the functions above call them.
grant execute on function
  public.booking_group_promo(text,uuid,jsonb,date,date,uuid),
  public.preview_group_promo_code(text,uuid,text[],date,date,uuid),
  public.create_group_booking_hold_attempt(uuid,uuid,jsonb,boolean),
  public.guest_xendit_review_status(text,uuid),
  public.cancel_booking_group(uuid,uuid,text,text,text[]),
  public.hotel_staff_booking_group_create(uuid,uuid,text,text,text,text,text,date,date,text,text,text,jsonb),
  public.hotel_staff_booking_group_result(uuid,uuid),
  public.hms_collect_group_payment(uuid,numeric,text,text,uuid,uuid)
to service_role;
