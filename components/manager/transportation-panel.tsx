"use client";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useCallback, useEffect, useRef, useState } from "react";
import { TransportPickupProfile } from "@/components/customer/transport-pickup-profile";
import { ArrowLeft, ArrowRight, CalendarDays, CarTaxiFront, Check, Clock3, FileText, Info, Search, Users, X } from "lucide-react";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { HavenEmptyState } from "@/components/ui/haven-data-controls";

import { HavenSkeleton } from "@/components/ui/haven-skeleton";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import type { FormField } from "@/components/ui/FormDialog";
import { canCancelTransportation, canOperateTransportation } from "@/lib/permissions";
import { formatPeso } from "@/lib/format";
import { SERVICE_TYPE_LABELS, TRANSPORTATION_STATUS_LABELS, isTerminalStatus, type TransportationAction, type TransportationStatus } from "@/lib/transportation-display";
import type { Role } from "@/lib/types";
import { FrontDeskRideBooking } from "@/components/manager/front-desk-ride-booking";
import "./transportation-workspace.css";

// Staff Transportation workspace. Front Desk executes the whole operational path;
// Manager supervises (view + cancel/reject with reason); Owner is read-only.
// Every button here is re-checked server-side by the route guard and the RPC role gate.
type StaffTrip = {
  id: string; reservation_id: string; service_type: "PICKUP" | "DROPOFF" | "ROUND_TRIP";
  pickup_location: string; dropoff_location: string; pickup_date: string; pickup_time: string;
  return_location: string | null; return_date: string | null; return_time: string | null;
  passenger_count: number; special_instructions: string | null; status: TransportationStatus;
  driver_name: string | null; fare_amount: number | null; staff_notes: string | null; customer_visible_notes: string | null;
  fleetDispatched?: boolean;
  fleetManaged?: boolean;
  fleetAttention?: boolean;
  fleetAccepted?: boolean;
  cancellation_reason: string | null; completed_at: string | null; version: number; created_at: string;
  transport_vehicle_types?: { name: string } | null;
  reservations?: { confirmation_number: string | null; guest_name: string | null; guest_email: string | null; check_in: string; check_out: string } | null;
};
type VehicleType = { id: string; name: string; seats: number; description: string | null; base_fare: number; booking_fee: number };

const label = (value: unknown) => String(value ?? "—").replaceAll("_", " ");
const formatDate = (value: string) => new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
const formatTime = (value: string) => new Date(`2000-01-01T${value}:00`).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const required = (message: string) => (v: string | number | boolean) => (String(v ?? "").trim() ? null : message);

type Queue = "today" | "planning" | "upcoming" | "history" | "all";
type RideLeg = { kind: "Pickup" | "Outbound" | "Return"; date: string; time: string; from: string; to: string };
const QUEUES: { value: Queue; label: string }[] = [
  { value: "today", label: "Today" }, { value: "planning", label: "Needs planning" },
  { value: "upcoming", label: "Upcoming" }, { value: "history", label: "History" }, { value: "all", label: "All" },
];
const STAGES: { status: TransportationStatus; label: string; action?: TransportationAction; actionLabel?: string }[] = [
  { status: "REQUESTED", label: "Requested", action: "REVIEW", actionLabel: "Review request" },
  { status: "REVIEWED", label: "Reviewed", action: "SCHEDULE", actionLabel: "Schedule trip" },
  { status: "SCHEDULED", label: "Scheduled", action: "ASSIGN", actionLabel: "Assign driver & vehicle" },
  { status: "ASSIGNED", label: "Assigned", action: "START", actionLabel: "Start trip" },
  { status: "IN_PROGRESS", label: "In progress", action: "COMPLETE", actionLabel: "Complete trip" },
  { status: "COMPLETED", label: "Completed" },
];
const guestName = (trip: StaffTrip) => label(trip.reservations?.guest_name);
const bookingRef = (trip: StaffTrip) => label(trip.reservations?.confirmation_number ?? trip.reservation_id);
const isPlanning = (trip: StaffTrip) => !isTerminalStatus(trip.status) &&
  (trip.fleetManaged ? Boolean(trip.fleetAttention) : !trip.fleetDispatched && ["REQUESTED", "REVIEWED", "SCHEDULED"].includes(trip.status));
function itinerary(trip: StaffTrip): RideLeg[] {
  const outbound: RideLeg = { kind: trip.service_type === "ROUND_TRIP" ? "Outbound" : "Pickup", date: trip.pickup_date, time: trip.pickup_time, from: trip.pickup_location, to: trip.dropoff_location };
  return trip.service_type === "ROUND_TRIP" && trip.return_date && trip.return_time ? [outbound, {
    kind: "Return", date: trip.return_date, time: trip.return_time, from: trip.dropoff_location,
    to: trip.return_location || "Destination unavailable",
  }] : [outbound];
}
function dispatchLeg(trip: StaffTrip, queue: Queue, today: string) {
  const legs = itinerary(trip);
  if (queue === "all") return legs[0];
  if (queue === "history") return isTerminalStatus(trip.status) ? legs[0] : undefined;
  if (isTerminalStatus(trip.status)) return undefined;
  if (queue === "planning") return isPlanning(trip) ? legs[0] : undefined;
  if (queue === "today") return legs.find((leg) => leg.date === today);
  return legs.find((leg) => leg.date > today);
}

export default function TransportationPanel({ role, initialQueue = "all" }: { role: Role; initialQueue?: "all" | "today" }) {
  const [trips, setTrips] = useState<StaffTrip[]>([]);
  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const feedback = useToasts();
  const [queue, setQueue] = useState<Queue>(initialQueue);
  const [serviceFilter, setServiceFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const selectedButton = useRef<HTMLButtonElement | null>(null);
  const detailHeading = useRef<HTMLHeadingElement | null>(null);
  const dialogs = useActionDialogs();
  const canOperate = canOperateTransportation(role);
  const canCancel = canCancelTransportation(role);
  const notify = (message: string, tone: "info" | "success" | "warning" | "error" = "success") => feedback.push({ title: message, tone, ...(tone === "error" || tone === "warning" ? { duration: 0 } : {}) });

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const response = await fetchPublic("/api/transportation", { cache: "no-store" });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.error ?? "Unable to load transportation requests.");
      setTrips(body.data ?? []);
      setVehicleTypes(body.vehicleTypes ?? []);
      setError("");
    } catch (cause) {
      setError(userMessage(cause, "Unable to load transportation requests."));
    }
    if (!quiet) setLoading(false);
  }, []);
  useEffect(() => { const initial = window.setTimeout(() => load(), 0); const timer = window.setInterval(() => load(true), 30000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [load]);

  async function transition(trip: StaffTrip, action: TransportationAction, details: Record<string, unknown> = {}) {
    const response = await fetchPublic(`/api/transportation/${trip.id}/transition`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, expectedVersion: trip.version, details }) });
    const body = await readResponse(response);
    if (!response.ok) { notify(body.error ?? `Unable to ${action.toLowerCase()} this request.`, body.outcome === "unknown" ? "warning" : "error"); return false; }
    await load(true);
    return true;
  }

  async function act(trip: StaffTrip, action: TransportationAction) {
    if (action === "REVIEW") {
      const data = await dialogs.askForm({
        title: "Review transportation request", description: `${label(trip.reservations?.guest_name)} · ${SERVICE_TYPE_LABELS[trip.service_type]} · ${trip.pickup_location} → ${trip.dropoff_location}`,
        fields: [
          { key: "staffNotes", label: "Internal review notes (optional)", type: "textarea", rows: 2 },
          { key: "customerVisibleNotes", label: "Note for the guest (optional)", type: "textarea", rows: 2 },
        ], submitText: "Mark reviewed",
      });
      if (!data) return;
      if (await transition(trip, "REVIEW", { staffNotes: String(data.staffNotes ?? "").trim() || undefined, customerVisibleNotes: String(data.customerVisibleNotes ?? "").trim() || undefined })) notify("Request reviewed.");
    }
    if (action === "SCHEDULE") {
      const data = await dialogs.askForm({
        title: "Schedule transportation", description: "Confirm the pickup date and time the guest will see.",
        fields: [
          { key: "pickupDate", label: "Pickup date", type: "date", required: true, defaultValue: trip.pickup_date, validation: (v: string | number | boolean) => (datePattern.test(String(v ?? "").trim()) ? null : "Enter a valid date.") },
          { key: "pickupTime", label: "Pickup time (HH:MM, 24-hour)", type: "text", required: true, defaultValue: trip.pickup_time, validation: (v: string | number | boolean) => (timePattern.test(String(v ?? "").trim()) ? null : "Enter the time as HH:MM.") },
          { key: "customerVisibleNotes", label: "Note for the guest (optional)", type: "textarea", rows: 2 },
        ], submitText: "Schedule",
      });
      if (!data) return;
      if (await transition(trip, "SCHEDULE", { pickupDate: String(data.pickupDate), pickupTime: String(data.pickupTime), customerVisibleNotes: String(data.customerVisibleNotes ?? "").trim() || undefined })) notify("Transportation scheduled.");
    }
    if (action === "ASSIGN") {
      const legs = trip.service_type === "ROUND_TRIP" ? 2 : 1;
      const flatFare = (type: VehicleType) => (type.base_fare + type.booking_fee) * legs;
      const eligibleVehicles = vehicleTypes.filter((type) => type.seats >= trip.passenger_count);
      if (!eligibleVehicles.length) { notify("No available vehicle type has enough seats for this ride.", "error"); return; }
      const fields: FormField[] = [
        { key: "driverName", label: "Driver name", type: "text", required: true, validation: (v: string | number | boolean) => (String(v ?? "").trim().length >= 2 ? null : "Enter the driver's name.") },
        { key: "vehicleTypeId", label: "Vehicle type", type: "select", required: true, defaultValue: "", options: eligibleVehicles.map((type) => ({ value: type.id, label: `${type.name} (${type.seats} seats) · ${formatPeso(flatFare(type))}` })), validation: (v: string | number | boolean) => (String(v ?? "").trim() ? null : "Choose a vehicle type — its fare is charged to the guest folio.") },
      ];
      const data = await dialogs.askForm({ title: "Assign driver & vehicle", description: `The guest sees the assignment once saved. The vehicle's flat fare${legs === 2 ? " (×2 legs)" : ""} is added to the guest's folio on assignment.`, fields, submitText: "Assign" });
      if (!data) return;
      const vehicle = eligibleVehicles.find((type) => type.id === data.vehicleTypeId);
      if (!vehicle) return;
      if (await transition(trip, "ASSIGN", { driverName: String(data.driverName).trim(), vehicleTypeId: vehicle.id, expectedFareMinor: Math.round(flatFare(vehicle) * 100) })) {
        notify(flatFare(vehicle) ? "Driver assigned. Fare added to the guest folio." : "Driver assigned. No fare is due.");
      }
    }
    if (action === "START") {
      const ok = await dialogs.askConfirm({ title: "Start trip", message: `Mark the ${label(trip.reservations?.guest_name)} trip as in progress?`, confirmText: "Start trip" });
      if (!ok) return;
      if (await transition(trip, "START")) notify("Trip in progress.");
    }
    if (action === "COMPLETE") {
      const data = await dialogs.askForm({
        title: "Complete trip", description: "Confirm the guest was transported.",
        fields: [{ key: "customerVisibleNotes", label: "Note for the guest (optional)", type: "textarea", rows: 2 }], submitText: "Complete trip",
      });
      if (!data) return;
      if (await transition(trip, "COMPLETE", { customerVisibleNotes: String(data.customerVisibleNotes ?? "").trim() || undefined })) notify("Trip completed.");
    }
    if (action === "CANCEL" || action === "REJECT") {
      const reason = await dialogs.askPrompt({
        title: action === "CANCEL" ? "Cancel transportation request" : "Reject transportation request",
        message: action === "CANCEL" ? "The request history is kept; the guest sees the cancellation and reason. Any fare already posted is reversed by the Manager or Owner." : "Rejection records why the hotel cannot take this request.",
        label: "Reason", multiline: true, rows: 3, required: true, validation: required("Please enter a reason."),
      });
      if (!reason) return;
      if (await transition(trip, action, { reason: String(reason).trim() })) notify(action === "CANCEL" ? "Request cancelled." : "Request rejected.");
    }
  }

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const scoped = trips.filter((trip) => serviceFilter === "all" || trip.service_type === serviceFilter);
  const term = search.trim().toLowerCase();
  const rows = scoped.flatMap((trip) => {
    const leg = dispatchLeg(trip, queue, today);
    return leg && (!term || JSON.stringify(trip).toLowerCase().includes(term)) ? [{ trip, leg }] : [];
  }).sort((a, b) => {
    const order = `${a.leg.date}T${a.leg.time}`.localeCompare(`${b.leg.date}T${b.leg.time}`);
    if (queue === "all" && isTerminalStatus(a.trip.status) !== isTerminalStatus(b.trip.status))
      return isTerminalStatus(a.trip.status) ? 1 : -1;
    return queue === "history" ? -order : order;
  });
  const page = useTablePagination(rows);
  const selected = page.rows.find((row) => row.trip.id === selectedTripId)?.trip ?? page.rows[0]?.trip;
  const groups = new Map<string, typeof page.rows>();
  for (const row of page.rows) groups.set(row.leg.date, [...(groups.get(row.leg.date) ?? []), row]);
  const count = (value: Queue) => scoped.filter((trip) => Boolean(dispatchLeg(trip, value, today))).length;
  const hasActiveFilters = queue !== initialQueue || serviceFilter !== "all" || term !== "";
  const clearFilters = () => { setQueue(initialQueue); setServiceFilter("all"); setSearch(""); setSelectedTripId(null); page.setPage(1); };
  const changeQueue = (value: Queue) => { setQueue(value); setSelectedTripId(null); page.setPage(1); };
  const statusLabel = (trip: StaffTrip) => {
    if (!trip.fleetManaged || isTerminalStatus(trip.status)) return TRANSPORTATION_STATUS_LABELS[trip.status];
    if (trip.fleetAttention) return "Fleet needs attention";
    return trip.fleetAccepted ? "Accepted by Fleet" : "Sending to Fleet";
  };
  const nextStep = (trip: StaffTrip) => {
    if (isTerminalStatus(trip.status)) return { title: trip.status === "COMPLETED" ? "Trip complete" : "Trip closed", detail: "This request has no remaining dispatch steps." };
    if (trip.fleetManaged || trip.fleetDispatched) return trip.fleetAttention
      ? { title: "Fleet needs attention", detail: "Open Pickup & Fleet to review delivery and retry the saved request when available." }
      : { title: trip.fleetAccepted ? "Follow Fleet progress" : "Sending to Fleet", detail: "Open Pickup & Fleet to check delivery and confirm the final fare." };
    if (trip.status === "REQUESTED") return { title: "Review request", detail: "Check the guest request before scheduling." };
    if (trip.status === "REVIEWED") return { title: "Schedule trip", detail: "Confirm the pickup time the guest will see." };
    if (trip.status === "SCHEDULED") return { title: "Assign driver & vehicle", detail: "Pickup is scheduled; driver and vehicle are still unassigned." };
    if (trip.status === "ASSIGNED") return { title: "Start trip", detail: "The driver and vehicle are ready for dispatch." };
    return { title: "Complete trip", detail: "Record completion after the guest reaches the destination." };
  };
  const localAction = (trip: StaffTrip) => {
    if (!canOperate || trip.fleetManaged || trip.fleetDispatched && ["REVIEWED", "SCHEDULED"].includes(trip.status)) return null;
    return STAGES.find((stage) => stage.status === trip.status)?.action ?? null;
  };
  const selectTrip = (trip: StaffTrip, button: HTMLButtonElement) => {
    selectedButton.current = button;
    setSelectedTripId(trip.id);
    window.requestAnimationFrame(() => detailHeading.current?.focus({ preventScroll: true }));
  };
  const backToQueue = () => {
    setSelectedTripId(null);
    window.requestAnimationFrame(() => selectedButton.current?.focus());
  };

  return <div className="transportation-workspace">
    <header className="td-page-heading"><div><h1>Transportation</h1><p>See what leaves next and coordinate each guest transfer.</p></div>
      {canOperate && <FrontDeskRideBooking onSubmitted={() => { void load(true); notify("Ride saved for Fleet delivery."); }} />}
    </header>
    {error ? <HavenEmptyState icon={<CarTaxiFront size={22} aria-hidden="true" />} title="Transportation unavailable" body={error} /> :
    <div className="td-workspace" data-detail-open={selectedTripId !== null && Boolean(selected)}>
      <section className="td-panel td-queue" aria-labelledby="td-queue-heading">
        <header className="td-queue-head"><div><h2 id="td-queue-heading">Dispatch queue</h2><p>Pickup and return times are shown in Manila time.</p></div><CarTaxiFront size={20} aria-hidden="true" /></header>
        <div className="td-planning-line"><span><Clock3 size={15} aria-hidden="true" /> {count("planning")} {count("planning") === 1 ? "trip needs" : "trips need"} planning</span><button type="button" onClick={() => changeQueue("planning")}>Show planning queue</button></div>
        <div className="td-filters"><div className="td-quick-filters" role="group" aria-label="Dispatch filters">{QUEUES.map((item) => <button key={item.value} type="button" aria-pressed={queue === item.value} onClick={() => changeQueue(item.value)}>{item.label}<b>{count(item.value)}</b></button>)}</div>
          <div className="td-search"><label><Search size={16} aria-hidden="true" /><span className="td-sr-only">Search transportation requests</span><input type="search" aria-label="Search transportation requests" placeholder="Guest, booking, route or driver" value={search} onChange={(event) => { setSearch(event.target.value); setSelectedTripId(null); page.setPage(1); }} /></label>
            <select aria-label="Filter by service type" value={serviceFilter} onChange={(event) => { setServiceFilter(event.target.value); setSelectedTripId(null); page.setPage(1); }}><option value="all">All services</option><option value="PICKUP">Airport pickup</option><option value="DROPOFF">Hotel drop-off</option><option value="ROUND_TRIP">Round trip</option></select></div>
        </div>
        <div className="td-list" role="region" aria-label="Trip list" tabIndex={0}>
          {loading ? <div className="td-loading" role="status" aria-label="Loading transportation requests"><HavenSkeleton /><HavenSkeleton /><HavenSkeleton /></div>
          : page.rows.length ? Array.from(groups, ([date, group]) => <section className="td-group" key={date}><h3><span>{date === today ? "Today · " : ""}{formatDate(date)}</span><span>{group.length} {group.length === 1 ? "trip" : "trips"}</span></h3><ul>{group.map(({ trip, leg }) => <li key={trip.id}><button type="button" className="td-row" aria-current={selected?.id === trip.id ? "true" : undefined} onClick={(event) => selectTrip(trip, event.currentTarget)}>
            <span className="td-row-time"><strong>{formatTime(leg.time)}</strong><small>{leg.kind}</small></span><span className="td-row-name"><strong>{guestName(trip)}</strong><small>{bookingRef(trip)} · {SERVICE_TYPE_LABELS[trip.service_type]}</small><small className="td-row-route" title={`${leg.from} → ${leg.to}`}>{leg.from} → {leg.to}</small></span>
            <span className="td-row-state"><span className="td-status" data-status={trip.status}>{statusLabel(trip)}</span><small>{trip.fleetAttention ? "Check Fleet" : trip.status === "SCHEDULED" && !trip.fleetManaged ? "Needs driver" : trip.status === "REVIEWED" && !trip.fleetManaged ? "Needs schedule" : trip.driver_name ?? ""}</small></span>
          </button></li>)}</ul></section>)
          : <div className="td-empty"><CarTaxiFront size={24} aria-hidden="true" /><h3>{trips.length === 0 ? "No transportation requests" : "No trips match this view"}</h3><p>{trips.length === 0 ? "Guest transfer requests appear here as soon as they are submitted at booking or from the guest account." : "No requests match the current filters or search."}</p>{trips.length > 0 && hasActiveFilters && <button type="button" onClick={clearFilters}><X size={13} aria-hidden="true" /> Clear filters</button>}</div>}
        </div>
        <footer className="td-queue-footer"><TablePagination {...page} onPageChange={(value) => { page.setPage(value); setSelectedTripId(null); }} noun="transportation requests" allTotal={trips.length} />{hasActiveFilters && <button type="button" onClick={clearFilters}>Clear filters</button>}</footer>
      </section>
      <aside className="td-panel td-detail" aria-label="Trip details">
        <button type="button" className="td-back" onClick={backToQueue}><ArrowLeft size={15} aria-hidden="true" /> Back to queue</button>
        {selected ? <>
          <header className="td-detail-head"><div className="td-reference"><span><FileText size={15} aria-hidden="true" /> Trip {selected.id.slice(0, 8)}</span><span className="td-status" data-status={selected.status}>{statusLabel(selected)}</span></div>
            <div className="td-guest"><span className="td-avatar" aria-hidden="true">{guestName(selected).split(/\s+/).slice(0, 2).map((part) => part[0]).join("")}</span><div><h2 tabIndex={-1} ref={detailHeading}>{guestName(selected)}</h2><p>Booking {bookingRef(selected)} · {SERVICE_TYPE_LABELS[selected.service_type]}</p></div></div>
            <p className="td-meta"><span><Users size={14} aria-hidden="true" /> {selected.passenger_count} {selected.passenger_count === 1 ? "passenger" : "passengers"}</span>{selected.reservations && <span><CalendarDays size={14} aria-hidden="true" /> Stay {formatDate(selected.reservations.check_in)} – {formatDate(selected.reservations.check_out)}</span>}</p>
          </header>
          <div className="td-detail-scroll" tabIndex={0} role="region" aria-label="Trip itinerary and progress">
            <section className="td-next-step" aria-label="Next operational step"><div><span>Next step</span><strong>{nextStep(selected).title}</strong><p>{nextStep(selected).detail}</p></div><span className="td-next-step-icon">{isTerminalStatus(selected.status) ? <Check size={18} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}</span></section>
            <section><div className="td-section-head"><h3>Itinerary</h3><span>{itinerary(selected).length} {itinerary(selected).length === 1 ? "leg" : "legs"}</span></div><div className="td-legs">{itinerary(selected).map((leg) => <div className="td-leg" key={leg.kind}><div className="td-leg-time"><b>{leg.kind}</b><strong>{formatTime(leg.time)}</strong><span>{formatDate(leg.date)} · PHT</span></div><ol className="td-stops"><li>{leg.from}</li><li>{leg.to}</li></ol></div>)}</div></section>
            <section><div className="td-section-head"><h3>Trip progress</h3></div><ol className="td-stages">{STAGES.map((stage, index) => { const current = STAGES.findIndex((item) => item.status === selected.status); return <li key={stage.status} data-done={current >= 0 && index < current} aria-current={index === current ? "step" : undefined}><i aria-hidden="true" /><span>{stage.label}</span></li>; })}</ol></section>
            <dl className="td-dispatch">
              <div><dt>Driver</dt><dd data-state={selected.driver_name ? "ready" : selected.fleetManaged ? "info" : "pending"}>{selected.driver_name || (selected.fleetManaged ? "Fleet coordination" : "Unassigned")}</dd></div>
              <div><dt>Vehicle</dt><dd data-state={selected.transport_vehicle_types?.name ? "ready" : "pending"}>{selected.transport_vehicle_types?.name || "Unassigned"}</dd></div>
              <div><dt>Folio fare</dt><dd data-state={selected.fare_amount == null ? selected.fleetManaged ? "info" : "pending" : "ready"}>{selected.fare_amount == null ? selected.fleetManaged ? "Pending Fleet confirmation" : "Pending assignment" : Number(selected.fare_amount) === 0 ? "No charge due" : `${formatPeso(selected.fare_amount)} on folio`}</dd></div>
            </dl>
            {selected.special_instructions && <div className="td-note"><Info size={16} aria-hidden="true" /><div><strong>Guest instructions</strong><p>{selected.special_instructions}</p></div></div>}
            {selected.cancellation_reason && <div className="td-note"><Info size={16} aria-hidden="true" /><div><strong>{selected.status === "REJECTED" ? "Rejection reason" : "Cancellation reason"}</strong><p>{selected.cancellation_reason}</p></div></div>}
            {selected.staff_notes && <details><summary>Internal note</summary><p>{selected.staff_notes}</p></details>}
            {selected.customer_visible_notes && <details><summary>Note for the guest</summary><p>{selected.customer_visible_notes}</p></details>}
          </div>
          <footer className="td-detail-footer"><div className="td-detail-footnote"><span>{role === "owner" ? "Owner view · Read only" : isTerminalStatus(selected.status) ? "Trip history" : selected.fleetManaged ? "Fleet coordinated" : "Hotel operated"}</span><small>Every transition is server-validated and audited.</small></div>
            <div className="td-actions">{canCancel && !isTerminalStatus(selected.status) && <button type="button" className="td-danger" onClick={() => void act(selected, "CANCEL")}>Cancel trip</button>}{canCancel && ["REQUESTED", "REVIEWED"].includes(selected.status) && <button type="button" className="td-danger" onClick={() => void act(selected, "REJECT")}>Reject request</button>}{localAction(selected) && <button type="button" className="td-primary" onClick={() => void act(selected, localAction(selected)!)}>{STAGES.find((stage) => stage.status === selected.status)?.actionLabel}</button>}
              <TransportPickupProfile requestId={selected.id} requestVersion={selected.version} staff canEdit={canOperate} canPrepare={canOperate} /></div>
          </footer>
        </> : <div className="td-empty"><FileText size={24} aria-hidden="true" /><h3>No trip selected</h3><p>Choose a trip from the dispatch queue.</p></div>}
      </aside>
    </div>}
    <ToastStack controller={feedback} />
    {dialogs.view}
  </div>;
}
