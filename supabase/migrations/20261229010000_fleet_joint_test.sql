-- Fleet joint test, 2026-12-29. Apply before deploying the matching app version.
-- 1. PICKED_UP is a Fleet status with an active driver.
-- 2. A ride that loses its driver before pickup keeps receiving updates.
-- 3. Checking in or out no longer stops the updates of a ride.
-- 4. Guests can rate a completed ride leg once; the rating is queued for Fleet.
begin;

create or replace function public.receive_fleet_transport_status(p_event jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare l fleet_transport_links%rowtype; old fleet_transport_inbox%rowtype; eid text:=p_event->>'event_id'; v bigint; outcome text;
 status text:=p_event->>'status';
 stages text[]:=array['RECEIVED','ACCEPTED','SCHEDULED','ASSIGNED','IN_TRANSIT','PICKED_UP','COMPLETED'];
begin
 if eid is null or length(eid) not between 1 and 200 or p_event->>'source_system'<>'PMS'
  or status not in('RECEIVED','ACCEPTED','SCHEDULED','ASSIGNED','IN_TRANSIT','PICKED_UP','COMPLETED','CANCELLED','REJECTED') then raise exception 'FLEET_EVENT_INVALID'; end if;
 perform pg_advisory_xact_lock(hashtextextended(eid,0));
 select * into l from fleet_transport_links where external_request_id=coalesce(p_event->>'external_request_id',p_event->>'external_booking_id') for update;
 if not found then raise exception 'FLEET_REQUEST_NOT_FOUND'; end if;
 if not exists(select 1 from fleet_transport_outbox where link_id=l.id and attempts>0) then raise exception 'FLEET_NOT_DISPATCHED'; end if;
 select * into old from fleet_transport_inbox where event_id=eid;
 if found then
  if old.payload<>p_event or old.link_id<>l.id then raise exception 'FLEET_EVENT_CONFLICT'; end if;
  return jsonb_build_object('delivered',true,'duplicate',true,'outcome',old.outcome);
 end if;
 if l.fleet_reference is not null and p_event->>'fleet_reference' is distinct from l.fleet_reference then raise exception 'FLEET_REFERENCE_CONFLICT'; end if;
 v:=(p_event->>'request_version')::bigint;
 if v is not null and v<1 then raise exception 'FLEET_EVENT_INVALID'; end if;
 outcome:=case when v is null then 'NEEDS_REVIEW' when v<=l.partner_version then 'STALE'
  when l.partner_status in('COMPLETED','CANCELLED','REJECTED') and status<>l.partner_status then 'NEEDS_REVIEW'
  when l.needs_review then 'NEEDS_REVIEW'
  -- Before pickup Fleet can lose the driver or vehicle and assign another one.
  when status in('SCHEDULED','ASSIGNED') and l.partner_status in('ASSIGNED','IN_TRANSIT') then 'APPLIED'
  -- Fleet can switch pickup reporting off during a ride.
  when status='IN_TRANSIT' and l.partner_status='PICKED_UP' then 'APPLIED'
  when status not in('CANCELLED','REJECTED') and array_position(stages,status)<array_position(stages,l.partner_status) then 'NEEDS_REVIEW'
  else 'APPLIED' end;
 insert into fleet_transport_inbox(event_id,link_id,payload,outcome) values(eid,l.id,p_event,outcome);
 if outcome='APPLIED' then
  update fleet_transport_links set partner_status=status,partner_version=v,
   fleet_reference=coalesce(fleet_reference,p_event->>'fleet_reference'),
   assignment_active=coalesce((p_event->>'assignment_active')::boolean,false) and status in('ASSIGNED','IN_TRANSIT','PICKED_UP'),updated_at=now() where id=l.id;
 elsif outcome='NEEDS_REVIEW' then
  update fleet_transport_links set needs_review=true,assignment_active=false,updated_at=now() where id=l.id;
 end if;
 return jsonb_build_object('delivered',true,'duplicate',false,'outcome',outcome);
end $$;

create or replace function public.authorize_fleet_pickup_photo(p_external text,p_photo uuid,p_version integer,p_assignment uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare authorized jsonb;
begin
 select jsonb_build_object('request_id',tr.id,'photo_path',p.photo_path,'photo_version',p.photo_version) into authorized
 from fleet_transport_links fl join transportation_requests tr on tr.id=fl.request_id
 join reservations r on r.id=tr.reservation_id join transport_pickup_profiles p on p.request_id=tr.id
 where fl.external_request_id=p_external and fl.assignment_active and not fl.needs_review
  and fl.partner_status in('ASSIGNED','IN_TRANSIT','PICKED_UP') and fl.partner_version>0
  and fl.guest_safety->>'assignment_reference'=p_assignment::text
  and r.status in('confirmed','checked_in') and tr.status not in('COMPLETED','CANCELLED','REJECTED')
  and p.sharing_enabled and p.photo_reference=p_photo and p.photo_version=p_version and p.photo_path is not null;
 return authorized;
end $$;

create or replace function public.queue_fleet_tracking_renewal(p_actor uuid,p_link uuid,p_key uuid,p_expected integer,p_assignment uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare l fleet_transport_links%rowtype; t transportation_requests%rowtype; existing fleet_tracking_renewals%rowtype;
begin
 if not exists(select 1 from user_accounts where id=p_actor and role='front_desk' and active and account_status='active') then raise exception 'FLEET_FORBIDDEN'; end if;
 select tr.* into t from transportation_requests tr join fleet_transport_links fl on fl.request_id=tr.id where fl.id=p_link for update of tr;
 select * into l from fleet_transport_links where id=p_link for update;
 if not found then raise exception 'FLEET_REQUEST_NOT_FOUND'; end if;
 if not l.assignment_active or l.needs_review or l.partner_status not in('ASSIGNED','IN_TRANSIT','PICKED_UP') or t.status in('COMPLETED','CANCELLED','REJECTED')
  or l.guest_safety->>'assignment_reference' is distinct from p_assignment::text
  or not exists(select 1 from reservations where id=t.reservation_id and status in('confirmed','checked_in'))
  or not exists(select 1 from transport_pickup_profiles where request_id=t.id and sharing_enabled) then raise exception 'FLEET_ASSIGNMENT_NOT_ACTIVE'; end if;
 select * into existing from fleet_tracking_renewals where id=p_key;
 if found then
  if existing.link_id<>p_link or existing.expected_version is distinct from p_expected or existing.assignment_reference is distinct from p_assignment then raise exception 'FLEET_EVENT_CONFLICT'; end if;
  return existing.id;
 end if;
 select * into existing from fleet_tracking_renewals where link_id=p_link and state in('PENDING','SENDING','FAILED') for update;
 if found and existing.assignment_reference=p_assignment then return existing.id; end if;
 if found then update fleet_tracking_renewals set state='NEEDS_REVIEW',last_error='ASSIGNMENT_CHANGED' where id=existing.id; end if;
 if l.partner_version is distinct from p_expected::bigint or p_key is null then raise exception 'FLEET_REQUEST_STALE'; end if;
 insert into fleet_tracking_renewals(id,link_id,expected_version,assignment_reference,previous_tracking_url,created_by)
 values(p_key,p_link,p_expected,p_assignment,l.guest_safety->'tracking'->>'url',p_actor);
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data) values(p_actor,'fleet_tracking_renewal_requested','transportation_request',t.id::text,jsonb_build_object('eventId',p_key,'expectedVersion',p_expected));
 return p_key;
end $$;

create or replace function public.get_transportation_fleet_fare(p_request uuid) returns jsonb
language sql stable security definer set search_path=public as $$
 with leg_fares as (
  select l.leg, evidence.fare
  from fleet_transport_links l
  cross join lateral (
   select i.payload#>'{wire_snapshot,fare}' as fare
   from fleet_transport_inbox i
   where i.link_id=l.id and i.outcome='APPLIED'
    and (i.payload->>'request_version')::bigint=l.partner_version
   order by i.received_at desc,i.event_id
   limit 1
  ) evidence
  where l.request_id=p_request and not l.needs_review
   and l.partner_status in('SCHEDULED','ASSIGNED','IN_TRANSIT','PICKED_UP','COMPLETED')
   and evidence.fare->>'currency'='PHP' and evidence.fare->>'fare_revision_id' is not null
 ), quote as (
  select count(*) as legs,bool_or(leg='OUTBOUND') as outbound,
   sum((fare->>'fare_amount_minor')::numeric) as minor,
   md5(jsonb_agg(jsonb_build_array(leg,fare->>'fare_revision_id',fare->>'fare_amount_minor') order by leg)::text) as revision
  from leg_fares
 )
 select jsonb_build_object('postedAmount',t.fare_amount,
  'quote',case when q.outbound and q.legs=(case t.service_type when 'ROUND_TRIP' then 2 else 1 end)
   and q.minor between 0 and 999999999999
   then jsonb_build_object('amountMinor',q.minor,'revision',q.revision) end,
  'canPost',t.status not in('CANCELLED','REJECTED') and r.status in('confirmed','checked_in') and t.fare_posted_at is null)
 from transportation_requests t join reservations r on r.id=t.reservation_id cross join quote q
 where t.id=p_request;
$$;

-- Arriving and leaving are expected during a stay with rides. Only a changed
-- date, a cancellation or a no-show puts an unfinished ride up for review.
create or replace function public.fleet_invalidate_stay_preparation() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 if old.check_in is not distinct from new.check_in and old.check_out is not distinct from new.check_out
  and new.status in('checked_in','checked_out') then return new; end if;
 update fleet_transport_outbox ob set state='NEEDS_REVIEW',last_error='LOCAL_STAY_CHANGED'
 from fleet_transport_links fl join transportation_requests tr on tr.id=fl.request_id
 where ob.link_id=fl.id and tr.reservation_id=new.id and fl.partner_status is distinct from 'COMPLETED';
 update fleet_transport_links fl set needs_review=true,assignment_active=false,updated_at=now()
 from transportation_requests tr where tr.id=fl.request_id and tr.reservation_id=new.id
  and fl.partner_status is distinct from 'COMPLETED';
 return new;
end $$;

create table public.fleet_ride_ratings(
 link_id uuid primary key references public.fleet_transport_links(id) on delete restrict,
 stars integer not null check(stars between 1 and 5),
 tags text[] not null default '{}' check(cardinality(tags)<=10),
 comment text check(comment is null or length(comment) between 1 and 500),
 state text not null default 'PENDING' check(state in('PENDING','SENDING','SENT','FAILED','NEEDS_REVIEW')),
 attempts integer not null default 0, next_attempt_at timestamptz not null default now(),
 lease_id uuid, lease_until timestamptz, last_error text,
 created_by uuid not null references public.user_accounts(id),
 created_at timestamptz not null default now(), sent_at timestamptz
);
create index fleet_ride_ratings_due on public.fleet_ride_ratings(next_attempt_at) where state in('PENDING','SENDING','FAILED');
alter table public.fleet_ride_ratings enable row level security;
revoke all on public.fleet_ride_ratings from public,anon,authenticated;
grant select,insert,update on public.fleet_ride_ratings to service_role;

-- One rating per leg. The same rating sent again is accepted; a different one is not.
create function public.save_fleet_ride_rating(p_actor uuid,p_request uuid,p_leg text,p_stars integer,p_tags text[],p_comment text) returns uuid
language plpgsql security definer set search_path=public as $$
declare l fleet_transport_links%rowtype; saved fleet_ride_ratings%rowtype; note text:=nullif(trim(p_comment),''); labels text[]:=coalesce(p_tags,'{}');
begin
 if not exists(select 1 from user_accounts where id=p_actor and role='guest' and active and account_status='active') then raise exception 'RIDE_RATING_FORBIDDEN'; end if;
 select fl.* into l from fleet_transport_links fl join transportation_requests tr on tr.id=fl.request_id
  join reservations r on r.id=tr.reservation_id
  where fl.request_id=p_request and fl.leg=p_leg and r.user_id=p_actor for update of fl;
 if not found then raise exception 'RIDE_RATING_NOT_FOUND'; end if;
 if l.partner_status is distinct from 'COMPLETED' then raise exception 'RIDE_RATING_NOT_COMPLETED'; end if;
 if p_stars is null or p_stars not between 1 and 5 or cardinality(labels)>10 or length(note)>500
  or exists(select 1 from unnest(labels) tag where tag is null or length(tag) not between 1 and 40) then raise exception 'RIDE_RATING_INVALID'; end if;
 select * into saved from fleet_ride_ratings where link_id=l.id;
 if found then
  if (saved.stars,saved.tags,saved.comment) is distinct from (p_stars,labels,note) then raise exception 'RIDE_RATING_EXISTS'; end if;
  return l.id;
 end if;
 insert into fleet_ride_ratings(link_id,stars,tags,comment,created_by) values(l.id,p_stars,labels,note,p_actor);
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data) values(p_actor,'fleet_ride_rated','transportation_request',p_request::text,jsonb_build_object('leg',l.leg,'stars',p_stars));
 return l.id;
end $$;

create function public.claim_fleet_ride_rating(p_link uuid,p_lease uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare rating fleet_ride_ratings%rowtype; external_id text;
begin
 select * into rating from fleet_ride_ratings where link_id=p_link for update;
 if not found or p_lease is null or rating.state not in('PENDING','FAILED','SENDING') or rating.attempts>=8 or rating.next_attempt_at>now()
  or (rating.state='SENDING' and rating.lease_until>now()) then return null; end if;
 update fleet_ride_ratings set state='SENDING',attempts=attempts+1,lease_id=p_lease,lease_until=now()+interval '30 seconds' where link_id=p_link;
 select external_request_id into external_id from fleet_transport_links where id=p_link;
 return jsonb_build_object('externalRequestId',external_id,'stars',rating.stars,'tags',to_jsonb(rating.tags),'comment',rating.comment);
end $$;

create function public.finish_fleet_ride_rating(p_link uuid,p_lease uuid,p_state text,p_error text,p_retry_after timestamptz default null) returns text
language plpgsql security definer set search_path=public as $$
declare rating fleet_ride_ratings%rowtype;
begin
 if p_state is null or p_state not in('SENT','FAILED','NEEDS_REVIEW') then raise exception 'FLEET_EVENT_INVALID'; end if;
 select * into rating from fleet_ride_ratings where link_id=p_link for update;
 if not found or rating.state<>'SENDING' or p_lease is null or rating.lease_id is distinct from p_lease then return null; end if;
 update fleet_ride_ratings set state=p_state,last_error=p_error,lease_id=null,lease_until=null,
  sent_at=case when p_state='SENT' then now() end,
  next_attempt_at=greatest(now()+make_interval(secs=>least(3600,(30*power(2,least(rating.attempts,7)))::integer)),p_retry_after)
  where link_id=p_link;
 return p_state;
end $$;

revoke all on function public.save_fleet_ride_rating(uuid,uuid,text,integer,text[],text),public.claim_fleet_ride_rating(uuid,uuid),
 public.finish_fleet_ride_rating(uuid,uuid,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.save_fleet_ride_rating(uuid,uuid,text,integer,text[],text),public.claim_fleet_ride_rating(uuid,uuid),
 public.finish_fleet_ride_rating(uuid,uuid,text,text,timestamptz) to service_role;
commit;
