-- Day close without Accounting (local; not applied to any database yet).
--
-- * The Owner may start operating-day tracking and close the night audit, as
--   well as the designated day-close Managers; existing Accounting users keep
--   working.
-- * A closed drawer awaiting Accounting reconciliation is a warning, not a
--   blocker: reconciliation belongs to Finance and is handed off there.
-- * OPEN_CASH_SHIFT blocks only drawers opened on or before the business date
--   being closed, so a 24-hour desk can keep its live drawer open.
-- * Folio totals that differ from their recorded sources are reported as a
--   FOLIO_TOTAL_REVIEW warning (see hotel_folio_total_review).
begin;

create or replace function public.hotel_can_manage_operating_day(p_actor uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists (
    select 1 from user_accounts u cross join hotel_operational_policies p
    where p.key='default' and u.id=p_actor and u.active and u.account_status='active'
      and not coalesce(u.recovery_required,false)
      and (u.role in ('accounting','owner')
        or (u.role='manager' and u.id in (p.day_close_primary_id,p.day_close_backup_id)))
  );
$$;

-- Invoices for stays touching the business date whose amount differs from
-- reservation total + posted charges (extension charges are already inside
-- the reservation total) - credit adjustments + debit adjustments.
-- Terminal settlements (cancellation/no-show) are excluded: their amount is
-- the frozen retained obligation plus fee recorded in terminal_settlement.
-- This is a WARNING. Several historical flows (amendments that set the
-- invoice to a new total, room-type differences added directly to the
-- invoice, transport included at booking) make the formula ambiguous, so it
-- prompts review instead of blocking the close.
create function public.hotel_folio_total_review(p_day date) returns jsonb
language sql stable security definer set search_path=public as $$
  with stays as (
    select r.id, r.total from reservations r
    where r.check_in<=p_day and r.check_out>=p_day and r.status in ('confirmed','checked_in','checked_out')
  )
  select coalesce(jsonb_agg(i.id order by i.id),'[]'::jsonb)
  from stays s join invoices i on i.reservation_id=s.id
  where i.terminal_settlement is null and i.status<>'cancelled'
    and round(i.amount,2) is distinct from round(coalesce(s.total,0)
      + coalesce((select sum(c.amount) from folio_charges c where c.invoice_id=i.id and c.category is distinct from 'extension'),0)
      - coalesce((select sum(a.amount) from financial_adjustments a where a.invoice_id=i.id and a.direction='credit'),0)
      + coalesce((select sum(a.amount) from financial_adjustments a where a.invoice_id=i.id and a.direction='debit'),0),2);
$$;
revoke all on function public.hotel_folio_total_review(date) from public,anon,authenticated,service_role;

create or replace function public.hotel_night_audit_preview(p_actor uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare actor text;p hotel_operational_policies%rowtype;metrics jsonb;blockers jsonb:='[]';warnings jsonb:='[]';item record;folio_review jsonb;begin
 actor:=hotel_actor(p_actor,array['front_desk','accounting','manager','owner']);select * into p from hotel_operational_policies where key='default';
 if p.operating_date is null then return jsonb_build_object('active',false,'canManage',hotel_can_manage_operating_day(p_actor),'calendarDate',hotel_today(),'blockers',jsonb_build_array(jsonb_build_object('code','OPERATING_DAY_NOT_ACTIVE')),'warnings','[]'::jsonb);end if;
 for item in select id,status,check_in,check_out from reservations where
  (status in('pending','confirmed') and check_in<=p.operating_date and (status<>'pending' or lower(coalesce(source,''))<>'website' or payment_due_at is null or payment_due_at>now())) or
  (status='checked_in' and check_out<=p.operating_date)
 loop blockers:=blockers||jsonb_build_array(jsonb_build_object('code',case when item.status='checked_in' then 'UNRESOLVED_DEPARTURE' else 'UNRESOLVED_ARRIVAL' end,'reservationId',item.id));end loop;
 -- Only drawers that belong to the day being closed; a drawer opened on a
 -- later hotel-local date carries into the next business day.
 if exists(select 1 from cash_shifts where status='open' and (opened_at at time zone p.hotel_timezone)::date<=p.operating_date) then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','OPEN_CASH_SHIFT'));end if;
 if exists(select 1 from cash_shifts where status='closed' and reconciled_at is null) then warnings:=warnings||jsonb_build_array(jsonb_build_object('code','UNRECONCILED_CASH_SHIFT'));end if;
 metrics:=hotel_daily_metrics(p.operating_date);
 if p.operating_date>=hotel_today() then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','CALENDAR_DAY_STILL_OPEN'));end if;
 if (now() at time zone p.hotel_timezone)<(p.operating_date+coalesce(p.no_show_cutoff_time,'23:59'::time)) then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','CLOSE_CUTOFF_NOT_REACHED'));end if;
 if jsonb_array_length(metrics->'unreconciledInvoices')>0 then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','LEDGER_RECONCILIATION_REQUIRED'));end if;
 if jsonb_array_length(metrics->'missingRates')>0 then blockers:=blockers||jsonb_build_array(jsonb_build_object('code','FROZEN_RATES_REQUIRED'));end if;
 folio_review:=hotel_folio_total_review(p.operating_date);
 if jsonb_array_length(folio_review)>0 then warnings:=warnings||jsonb_build_array(jsonb_build_object('code','FOLIO_TOTAL_REVIEW','invoiceIds',folio_review));end if;
 if exists(select 1 from housekeeping_tasks where inspection_status='pending') then warnings:=warnings||jsonb_build_array(jsonb_build_object('code','PENDING_INSPECTIONS'));end if;
 if exists(select 1 from hotel_handovers where not archived and status<>'resolved') then warnings:=warnings||jsonb_build_array(jsonb_build_object('code','OPEN_HANDOVER_WORK'));end if;
 return jsonb_build_object('active',true,'canManage',hotel_can_manage_operating_day(p_actor),'businessDate',p.operating_date,'calendarDate',hotel_today(),'timezone',p.hotel_timezone,'version',p.operating_version,'assessedAt',clock_timestamp(),
 'blockers',blockers,'warnings',warnings,'metrics',case when actor in('accounting','manager','owner') then metrics else null end,
 'recentCloses',case when actor in('accounting','manager','owner') then coalesce((select jsonb_agg(to_jsonb(c)) from (select * from hotel_night_audits order by business_date desc limit 30)c),'[]'::jsonb) else '[]'::jsonb end);
end$$;

commit;
