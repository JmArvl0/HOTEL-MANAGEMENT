"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, CarFront, CircleAlert, ClipboardList, RefreshCw } from "lucide-react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { canOperateTransportation } from "@/lib/permissions";
import { openFollowUp } from "@/lib/transportation-follow-up";
import { formatStayDate } from "@/lib/format";
import { deskTime } from "@/lib/haven-today";
import { SERVICE_TYPE_LABELS } from "@/lib/transportation-display";
import { bookingRef, dispatchBoard, dispatchQueues, dispatchRide, dispatchRows, dispatchStatus, guestName,
  hotelClock, legLabel, type DispatchQueue, type DispatchRow, type StaffTrip, type VehicleType } from "@/lib/dispatch";
import type { Role } from "@/lib/types";
import { HavenSearchInput, HavenSkeletonList } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { FrontDeskRideBooking } from "./front-desk-ride-booking";
import { ModuleSummaryCards } from "./module-summary-cards";
import { StaffInbox, inboxPageSize } from "./staff-inbox";
import { DispatchTaskDialog, type DispatchTask } from "./dispatch-task";
import { DispatchItinerary } from "./dispatch-itinerary";
import "./transportation-workspace.css";

const services = [{ value: "all", label: "All services" },
  ...Object.entries(SERVICE_TYPE_LABELS).map(([value, label]) => ({ value, label }))];
const jump = ({ trip, leg, legs }: DispatchRow) =>
  `${guestName(trip)} · ${legLabel(leg, legs.length > 1)} · ${deskTime(leg.time)} · ${bookingRef(trip)}`;

type Feed = { trips: StaffTrip[]; vehicles: VehicleType[]; updated: Date };
function useDispatchFeed() {
  const [feed, setFeed] = useState<Feed>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const load = useCallback(async (quiet = false) => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    if (!quiet) setBusy(true);
    try {
      const response = await fetchPublic("/api/transportation", { cache: "no-store", signal: request.signal });
      const body = await readResponse(response);
      if (!response.ok || !Array.isArray(body.data)) throw new Error(body.error ?? "Unable to load transportation requests.");
      if (request.signal.aborted) return;
      setFeed({ trips: body.data, vehicles: body.vehicleTypes ?? [], updated: new Date() });
      setError("");
    } catch (cause) {
      if (!request.signal.aborted) setError(userMessage(cause, "Unable to refresh trips. Try again."));
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }, []);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) void load(true); };
    const initial = window.setTimeout(refresh, 0);
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("haven-ride-details-updated", refresh);
    return () => {
      pending.current?.abort();
      window.clearTimeout(initial);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("haven-ride-details-updated", refresh);
    };
  }, [load]);
  return { feed, error, busy, load };
}

function TripEntry({ row, heading, selected, select, updated }: {
  row: DispatchRow; updated: Date; heading?: string; selected: boolean; select: () => void;
}) {
  const { trip, leg, legs } = row;
  const open = trip.fleetLegs?.map(item => openFollowUp(item.latest)).filter(Boolean);
  const due = open?.some(entry => entry?.next_follow_up_at && Date.parse(entry.next_follow_up_at) <= updated.getTime());
  return <>
    {heading && <h3 className="dp-group" data-urgent={row.rank === 0}>{heading}</h3>}
    <button type="button" className="si-entry" onClick={select} aria-current={selected || undefined}>
      <span className="dp-depart"><strong>{deskTime(leg.time)}</strong><small>{legLabel(leg, legs.length > 1)}</small>
        {row.delta === null && <small>{formatStayDate(leg.date)}</small>}
      </span>
      <span className="si-copy">
        <strong>{guestName(trip)}</strong>
        <small>{bookingRef(trip)}</small>
        <small className="dp-path" title={leg.from + " to " + leg.to}>{leg.from} → {leg.to}</small>
        <span className="dp-state" data-risk={row.fleet || row.late}>
          {row.late && "Time passed · "}{dispatchStatus(trip)}
        </span>
        {open?.length ? <small className="dp-follow-flag">{due ? "Follow-up due" : open.some(entry => entry?.action === "ESCALATED") ? "Escalated" : "Follow-up open"}</small> : null}
      </span>
    </button>
  </>;
}

export default function TransportationPanel({ role, initialQueue = "all", initialLegId }: {
  role: Role; initialQueue?: "all" | "today"; initialLegId?: string;
}) {
  const { feed, error, busy, load } = useDispatchFeed();
  const [notice, setNotice] = useState<{ message: string }>();
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const [queue, setQueue] = useState<DispatchQueue>(initialQueue);
  const [service, setService] = useState("all");
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState(initialLegId);
  const [task, setTask] = useState<DispatchTask>();
  const board = useMemo(() => feed && dispatchBoard(feed.trips.map(dispatchRide), hotelClock(feed.updated)), [feed]);
  const rows = useMemo(() => board ? dispatchRows(board, queue, service, search, target) : [], [board, queue, service, search, target]);
  const match = target ? rows.find(row => row.leg.id === target) : undefined;
  const stale = Boolean(error);
  const clear = () => { setTarget(undefined); setQueue("all"); setSearch(""); setService("all"); };
  const changeQueue = (key: DispatchQueue) => { setTarget(undefined); setQueue(key); };
  const searched = useCallback((value: string) => { setTarget(undefined); setSearch(value); }, []);
  const counts = board?.counts;
  const taskTrip = task && feed?.trips.find(row => row.id === task.trip.id);
  const changed = task && (taskTrip?.version !== task.trip.version || taskTrip.fleetManaged !== task.trip.fleetManaged ||
    taskTrip.fleetDispatched !== task.trip.fleetDispatched);
  const saved = (message: string) => {
    setTask(undefined);
    setTarget(undefined);
    void load();
    setNotice({ message });
  };

  return <div className="si-workspace dp-workspace">
    <header className="si-title">
      <div>
        <small>{role === "front_desk" ? "Front Desk" : "Operations"} {board && " · " + formatStayDate(board.today)}</small>
        <h1>Transportation</h1>
      </div>
      <div className="dp-tools">
        {board && <small>{stale ? "Last update" : "Updated"} {deskTime(board.now)} PHT</small>}
        <button type="button" className="si-button dp-refresh" disabled={busy} onClick={() => void load()} aria-label="Refresh trips" title="Refresh trips">
          <RefreshCw size={16} aria-hidden="true" />
        </button>
        {canOperateTransportation(role) && <FrontDeskRideBooking onSubmitted={() => { clear(); saved("Ride saved for Fleet delivery."); }} />}
      </div>
    </header>
    <div className="dp-notice" role="status" aria-atomic="true">{notice && <><span>{notice.message}</span>
      <button type="button" className="si-link" onClick={() => setNotice(undefined)}>Dismiss</button></>}</div>
    {error && <div role="alert" className="si-box dp-alert">
      <span>{error} {feed && "Showing the last update. Refresh before taking action."}</span>
      <button type="button" className="si-link" disabled={busy} onClick={() => void load()}>Try again</button>
    </div>}
    {!board && !error && <HavenSkeletonList />}
    {board && counts && feed && <>
      <ModuleSummaryCards layout="workload" ariaLabel="Transportation workload" activeQueue={queue}
        onSelect={key => { clear(); changeQueue(key as DispatchQueue); }} cards={[
          { label: dispatchQueues.today, queue: "today", value: counts.today, icon: CalendarDays, tone: "today",
            hint: `${board.movements} ${board.movements === 1 ? "leg" : "legs"} · ${board.nextHour} next hour` },
          { label: dispatchQueues.waiting, queue: "waiting", value: counts.waiting, icon: ClipboardList, tone: "attention",
            hint: "Pending Fleet reply" },
          { label: dispatchQueues.road, queue: "road", value: counts.road, icon: CarFront, tone: "done", hint: "Trips in progress" },
          { label: dispatchQueues.fleet, queue: "fleet", value: counts.fleet, icon: CircleAlert, tone: counts.fleet ? "danger" : "active",
            hint: counts.fleet ? "Review exceptions" : "No exceptions" },
        ]} />
      <div className="si-tools">
        <HavenSearchInput label="Search transportation requests" placeholder="Guest or reference"
          value={search} onValueChange={searched} debounceMs={120} />
        <HavenSelect ariaLabel="Service type" options={services} value={service} onChange={value => { setTarget(undefined); setService(value); }} />
        <div className="dp-switch" role="group" aria-label="Transportation filters">
          {(["all", "followups", "upcoming", "history", "planning"] as const).map(key => key === "planning" && !counts.planning && queue !== key ? null : <button type="button" key={key}
            aria-pressed={queue === key} onClick={() => changeQueue(key)}>{dispatchQueues[key]}{key === "followups" && " (" + counts.followups + ")"}</button>)}
        </div>
        {(queue !== "all" || search || service !== "all") && <button type="button" className="si-link" onClick={clear}>Clear filters</button>}
        <small className="si-result">{rows.length} of {counts.all} trips</small>
      </div>
      {target && !match ? <section className="si-box si-empty" role="status">
        <h3>This trip is no longer on today’s schedule</h3>
        <p>Check for a time change or a closed request before proceeding.</p>
        <button className="si-link" type="button" onClick={clear}>Browse all trips</button>
      </section> : rows.length ? <StaffInbox rows={rows} name="trip" noun="trips" initialId={match?.id} onNavigate={() => setTarget(undefined)}
        title="Transportation requests" listLabel="Trip list" icon={CarFront} hint={dispatchQueues[queue] + " · PHT"} label={jump}
        renderEntry={(row, selected, select) => {
          const index = rows.indexOf(row);
          const heading = index % inboxPageSize === 0 || rows[index - 1].group !== row.group ? row.group : undefined;
          return <TripEntry updated={feed.updated} row={row} heading={heading} selected={selected} select={select} />;
        }}>
        {row => <DispatchItinerary key={row.id} role={role} row={row} stale={stale || busy}
          onLogged={() => { void load(); setNotice({ message: "Follow-up saved" }); }}
          act={action => setTask({ trip: row.trip, action })} />}
      </StaffInbox> : <section className="si-box si-empty" role="status">
        <h3>{counts.all ? "No requests match the current filters or search." : "No transportation requests"}</h3>
        {!counts.all && <p>Guest requests will appear here as soon as they are submitted.</p>}
      </section>}
      {task && <DispatchTaskDialog task={task} vehicles={feed.vehicles} stale={stale || Boolean(changed)} saved={saved}
        close={() => { setTask(undefined); void load(true); }} />}
    </>}
  </div>;
}
