-- Three gaps in the Manager's approvals.
--
-- 1. Compensation above the Manager limit goes to the Owner. A Manager can no longer approve an amount
--    that they could never put on the bill, and can send it to the Owner whatever its severity.
--    The limit itself does not change.
-- 2. Rejecting a guest escalation closes it. The Manager's reason is kept for the staff, the alert goes
--    away, and the staff can escalate the same request again.
-- 3. A refund exception counts refund exceptions that are approved but not paid yet, so one deposit
--    cannot be promised twice.
-- Changes rows only for gap 2: guest requests left "escalated" after their last escalation was rejected.
begin;

do $$
declare body text; changed text;
begin
  select pg_get_functiondef('public.review_manager_approval(uuid,text,text,integer,uuid)'::regprocedure) into body;
  if position('REFUND_ALREADY_APPROVED' in body) = 0 then
    changed := replace(body, 'if not found or requested_amount<=0 or requested_amount>i.amount then raise exception''COMPENSATION_EXCEEDS_FOLIO'';end if;end if;',
      'if not found or requested_amount<=0 or requested_amount>i.amount then raise exception''COMPENSATION_EXCEEDS_FOLIO'';end if;perform hotel_assert_correction_limit(actor,requested_amount);end if;');
    if changed = body then raise exception 'REVIEW_COMPENSATION_CHANGED'; end if;
    body := changed;
    changed := replace(body, 'then raise exception''REFUND_EXCEPTION_EXCEEDS_SETTLED_PAYMENT'';end if;',
      'then raise exception''REFUND_EXCEPTION_EXCEEDS_SETTLED_PAYMENT'';end if;
 if requested_amount>deposit_paid-already_refunded-(select coalesce(sum(eligible_amount),0)from refund_requests where reservation_id=r.id and exception_approval_id is not null and status in(''pending'',''failed''))then raise exception''REFUND_ALREADY_APPROVED'';end if;');
    if changed = body then raise exception 'REVIEW_REFUND_CHANGED'; end if;
    body := changed;
    changed := replace(body, 'if a.request_type=''guest_escalation''and p_decision=''approve''then update guest_requests set escalation_status=''coordinated'',',
      'if a.request_type=''guest_escalation''then update guest_requests set escalation_status=case when p_decision=''approve''then''coordinated''else''resolved''end,');
    if changed = body then raise exception 'REVIEW_ESCALATION_CHANGED'; end if;
    execute changed;
  end if;

  select pg_get_functiondef('public.escalate_manager_approval_to_owner(uuid,text,integer,uuid)'::regprocedure) into body;
  if position('manager_correction_limit' in body) = 0 then
    changed := replace(body, 'if a.severity not in(''high'',''critical'') then',
      'if a.severity not in(''high'',''critical'') and not(a.request_type=''guest_compensation'' and round(coalesce((a.requested_action->>''amount'')::numeric,0),2)>(select manager_correction_limit from hotel_operational_policies where key=''default'')) then');
    if changed = body then raise exception 'OWNER_ESCALATION_CHANGED'; end if;
    execute changed;
  end if;
end $$;

update public.guest_requests g
set escalation_status = 'resolved', manager_resolution = last.decision_reason
from (
  select distinct on (guest_request_id) guest_request_id, status, decision_reason
  from public.manager_approval_requests
  where request_type = 'guest_escalation' and guest_request_id is not null
  order by guest_request_id, requested_at desc, id desc
) last
where last.guest_request_id = g.id and last.status = 'rejected' and g.escalation_status = 'escalated';

commit;
