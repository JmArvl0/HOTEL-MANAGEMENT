"use client";

import Image from "next/image";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { ArrowRight, CalendarRange, Check, ChevronRight, CircleCheck, Clock3, History, Loader2, Plus, RefreshCw, X } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { canApprovePredictiveRates } from "@/lib/analytics/access";
import { analyticsDay, shiftDate } from "@/lib/analytics/types";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { DAY_LABELS, daysBitmask, daysFallInRange, daysLabel } from "@/lib/days-of-week";
import { userMessage } from "@/lib/errors";
import { formatPeso, formatStayDate, HOTEL_TIME_ZONE } from "@/lib/format";
import { canProposeRoomTypeRate, canSetRoomTypeRate } from "@/lib/permissions";
import type { RatePlan } from "@/lib/rate-plans";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";
import type { Role } from "@/lib/types";
import "./room-studio-tools.css";
import "./rate-plan-desk.css";

type Room = { id: string; name: string; base_rate: number | string; photo_urls?: string[] };
type Props = {
  role: Role;
  room: Room;
  initialPlanId?: string;
  onClose: (changed: boolean) => void;
  onPending?: (pending: { status: string }[]) => void;
};
const filters = ["All", "Pending", "Active", "History"] as const;
const states = {
  pending: ["Pending", Clock3], active: ["Active", CircleCheck],
  rejected: ["Rejected", X], retired: ["Retired", History],
} as const;
const actions = {
  approve: ["Approve plan", "Only new bookings can use this rate.", "Plan approved."],
  reject: ["Reject plan", "This rate won’t go live.", "Plan rejected."],
  retire: ["Retire plan", "New bookings will stop using this plan. Existing prices stay fixed.", "Plan retired."],
} as const;
type Decision = keyof typeof actions;
const period = (plan: RatePlan) => plan.start_date === plan.end_date ? formatStayDate(plan.start_date)
  : `${formatStayDate(plan.start_date)} – ${formatStayDate(plan.end_date)}`;
const stamp = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: HOTEL_TIME_ZONE });

function PlanState({ plan }: { plan: RatePlan }) {
  const [label, Icon] = states[plan.status];
  return <span className="rpd-state" data-state={plan.status}><Icon size={14} aria-hidden="true"/>
    {plan.status === "pending" && plan.created_from_analytics ? "Owner review" : label}</span>;
}

function Comparison({ room, rate, label }: { room: Room; rate: number | string; label: string }) {
  return <div className="rst-compare" aria-live="polite">
    <div>Base rate<strong>{formatPeso(room.base_rate)}</strong></div>
    <ArrowRight size={18} aria-hidden="true"/>
    <div>{label}<strong>{rate === "" ? "Not set" : formatPeso(rate)}</strong></div>
  </div>;
}

function PlanFields({ room }: { room: Room }) {
  const today = analyticsDay(new Date());
  const [start, setStart] = useState(() => shiftDate(today, 1));
  const [rate, setRate] = useState("");
  return <>
    <div className="rst-pair">
      <label className="rst-field">Plan name
        <input className="form-input" name="name" required minLength={3} maxLength={80} placeholder="Holiday weekend"/>
      </label>
      <label className="rst-field">Rate per night (₱)
        <input className="form-input" type="number" name="rate" min={0} max={10000000} step="0.01" required
          value={rate} onChange={e => setRate(e.target.value)} placeholder={String(room.base_rate)}/>
      </label>
    </div>
    <div className="rst-pair">
      <label className="rst-field">First night<input className="form-input" name="start" type="date" required
        min={today} value={start} onChange={event => setStart(event.target.value)}/></label>
      <label className="rst-field">Last night<input className="form-input" name="end" type="date" required
        min={start || today} defaultValue={shiftDate(today, 7)}/></label>
    </div>
    <fieldset className="rst-group"><legend>Applies on</legend>
      <div className="rst-days">{DAY_LABELS.map(day => <label key={day}>
        <input type="checkbox" name="days" value={day} defaultChecked/>{day}
      </label>)}</div>
    </fieldset>
    <Comparison room={room} rate={rate} label="Proposed"/>
    <p className="rpd-note">Owner or Admin approval is required. The shortest matching date range takes priority for new bookings.</p>
  </>;
}

// Both entry points use the same on-demand, per-room plan history and decisions.
export function RatePlanDesk({ room, role, initialPlanId, onClose, onPending }: Props) {
  const [plans, setPlans] = useState<RatePlan[] | null>(null);
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [selected, select] = useState(initialPlanId);
  const [decision, decide] = useState<Decision | null>(null);
  const [creating, create] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [issue, setIssue] = useState("");
  const [success, setSuccess] = useState("");
  const [unknown, setUnknown] = useState(false);
  const changed = useRef(false);
  const listUrl = `/api/catalog/room-types/${encodeURIComponent(room.id)}/rate-plans`;
  const canPropose = canProposeRoomTypeRate(role);
  const catalogAccess = canPropose || canSetRoomTypeRate(role);
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!catalogAccess) return;
    setLoadError("");
    setPlans(null);
    const response = await fetchPublic(listUrl, { cache: "no-store", signal });
    const body = await readResponse(response);
    if (signal?.aborted) return;
    if (!response.ok || !Array.isArray(body.data)) {
      setLoadError(userMessage(body.error, "Unable to load rate plans."));
      return;
    }
    setPlans(body.data);
  }, [catalogAccess, listUrl]);
  useInitialLoad(load);

  if (!catalogAccess) return null;
  const plan = plans?.find(row => row.id === selected);
  const canReview = plan?.status === "pending" && (plan.created_from_analytics ? canApprovePredictiveRates(role) : canSetRoomTypeRate(role));
  const editing = creating || !!decision;
  const visible = plans?.filter(row => filter === "All" || (filter === "History" ? ["rejected", "retired"].includes(row.status) : states[row.status][0] === filter))
    .sort((a,b) => Number(b.status === "pending") - Number(a.status === "pending"));
  const back = () => {
    if (busy) return;
    setIssue("");
    setSuccess("");
    if (unknown) {
      setUnknown(false);
      decide(null);
      create(false);
      select(undefined);
      void load();
    } else if (decision) decide(null);
    else if (creating) create(false);
    else if (plan) select(undefined);
    else {
      if (plans) onPending?.(plans.filter(row => row.status === "pending").map(({ status }) => ({ status })));
      onClose(changed.current);
    }
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (unknown || busy) return;
    const values = new FormData(event.currentTarget);
    const reason = String(values.get("reason") ?? "").trim();
    const fail = (field: string, message: string) => {
      setIssue(message);
      event.currentTarget.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
    };
    if (reason.length < 3) return fail("reason", "Enter a reason with at least three characters.");
    let url = listUrl;
    let payload;
    if (creating && canPropose) {
      const name = String(values.get("name")).trim(), days = values.getAll("days").map(String);
      const startDate = String(values.get("start")), endDate = String(values.get("end"));
      if (name.length < 3) return fail("name", "Enter a plan name with at least three characters.");
      if (!daysFallInRange(startDate, endDate, daysBitmask(days))) return fail("days", "Choose at least one weekday within the dates.");
      payload = { name, days, startDate, endDate, nightlyRate: Number(values.get("rate")), reason };
    } else if (plan && decision && (decision === "retire" ? plan.status === "active" : canReview)) {
      url = `/api/catalog/rate-plans/${encodeURIComponent(plan.id)}/${decision === "retire" ? "retire" : "review"}`;
      payload = decision === "retire" ? { reason } : { reason, decision };
    } else return;
    setBusy(true);
    setIssue("");
    try {
      const response = await fetchPublic(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await readResponse(response);
      if (!response.ok) {
        if (result.outcome === "unknown") {
          changed.current = true;
          setUnknown(true);
        }
        setIssue(userMessage(result.error, "Unable to save the rate plan."));
        return;
      }
      changed.current = true;
      setSuccess(decision ? actions[decision][2] : "Plan sent for approval.");
      decide(null);
      create(false);
      setFilter("All");
      select(undefined);
      await load();
    } finally { setBusy(false); }
  };

  const photo = room.photo_urls?.[0];
  const title = creating ? "Propose rate plan" : decision ? actions[decision][0] : plan?.name ?? "Rate plans";
  return <Modal key={decision ?? (creating ? "new" : plan ? "detail" : "list")} isOpen size="lg"
    title={title} description={plan || creating ? room.name : `${room.name} · ${formatPeso(room.base_rate)} base per night`}
    onClose={back} className="studio-tools rate-plan-desk" confirmDiscard={editing && !unknown}
    showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={!busy}
    footer={<>
      <ModalCloseButton disabled={busy}>{unknown ? "Check plan status" : editing ? "Cancel" : plan ? "Back to plans" : "Close"}</ModalCloseButton>
      {editing ? !unknown && <button form="rpd-form" type="submit" className={decision && decision !== "approve" ? "btn danger-action" : "btn btn-accent"} disabled={busy}>
        {busy && <Loader2 className="spin" size={16}/>}{decision ? actions[decision][0] : "Send for approval"}</button>
        : plan ? canReview ? <>
          <button type="button" className="btn btn-soft danger-action" onClick={() => decide("reject")}><X size={16}/>Reject</button>
          <button type="button" className="btn btn-accent" onClick={() => decide("approve")}><Check size={16}/>Approve</button>
        </> : plan.status === "active" && <button type="button" className="btn btn-soft danger-action" onClick={() => decide("retire")}>Retire plan</button>
        : plans && canPropose && <button type="button" className="btn btn-accent" onClick={() => { setSuccess(""); create(true); }}>
          <Plus size={16}/>Propose rate plan</button>}
    </>}>
    <div className="rst-stack">
      {success && <span className="rpd-success" role="status"><CircleCheck size={18}/>{success}</span>}
      {loadError ? <div className="rst-empty"><p role="alert">{loadError}</p>
        <button className="btn btn-soft" type="button" onClick={() => void load()}><RefreshCw size={16}/>Retry</button></div>
        : !plans ? <div className="rst-empty" role="status"><Loader2 className="spin"/>Loading rate plans…</div>
        : plan ? <>
          <div className="rpd-summary">
            {photo && <Image src={photo} width={72} height={56} unoptimized={roomPhotoNeedsDirectUrl(photo)} alt=""/>}
            <div><strong>{decision ? plan.name : period(plan)}</strong>
              <span>{decision && `${period(plan)} · `}{plan.start_date === plan.end_date ? "One night" : daysLabel(plan.days_of_week)}</span></div>
            <PlanState plan={plan}/>
          </div>
          <Comparison room={room} rate={plan.nightly_rate} label={plan.status === "pending" ? "Proposed" : "Plan rate"}/>
          <div className="rpd-record">
            <strong>{plan.created_from_analytics ? "Predictive recommendation" : "Manual plan"}</strong>
            {plan.created_at && <small>Submitted {stamp.format(new Date(plan.created_at))}</small>}
            {plan.reason && (!plan.created_from_analytics || role !== "admin") && <p>{plan.reason}</p>}
          </div>
          {!decision && (plan.decision_reason || plan.decided_at) && <details className="rpd-record">
            <summary>Decision history</summary>
            {plan.decided_at && <small>{stamp.format(new Date(plan.decided_at))}</small>}
            {plan.decision_reason && <p>{plan.decision_reason}</p>}
          </details>}
          <p className="rpd-note">{decision ? actions[decision][1] :
            plan.status === "pending" && !canReview ? plan.created_from_analytics ? "Only the Owner can review this rate." : "Awaiting Owner or Admin review."
              : "Existing bookings keep their rates. For new bookings, the shortest matching plan takes priority."}</p>
        </> : !creating && <>
          {selected && <p role="status" className="rpd-note">This plan is no longer available. Showing the room’s current plans.</p>}
          {!!plans.length && <SlidingRail role="group" aria-label="Filter plans" active={filter} className="rpd-filter">
            {filters.map(value => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{value}</button>)}
          </SlidingRail>}
          {visible?.length ? <div className="rpd-list">
            {visible.map(row => <button type="button" key={row.id}
              aria-label={`${row.name} · ${period(row)} · ${formatPeso(row.nightly_rate)} · ${row.status === "pending" && row.created_from_analytics ? "Owner review" : states[row.status][0]}`}
              onClick={() => {setSuccess(""); select(row.id);}}>
              <span><strong>{row.name}</strong><small>{period(row)}{row.start_date !== row.end_date && ` · ${daysLabel(row.days_of_week)}`}</small></span>
              <span><strong>{formatPeso(row.nightly_rate)}</strong><PlanState plan={row}/></span>
              <ChevronRight size={17} aria-hidden="true"/>
            </button>)}
          </div> : <div className="rst-empty"><CalendarRange/>
            {plans.length ? <><strong>No matching plans</strong><button className="btn btn-soft" type="button" onClick={() => setFilter("All")}>Show all</button></>
              : <><strong>No rate plans yet</strong>Every night uses the base rate.</>}
          </div>}
        </>}
      {editing && <form className="rst-stack" id="rpd-form" onSubmit={save}>
        <fieldset disabled={busy || unknown} className="rst-stack rpd-fields">
          {creating && <PlanFields room={room}/>}
          <label className="rst-field">Reason<textarea className="form-input" rows={3} name="reason" required minLength={3} maxLength={creating ? 500 : 1000}/></label>
        </fieldset>
        {issue && <p role="alert" className="rpd-issue">{issue}</p>}
      </form>}
    </div>
  </Modal>;
}
