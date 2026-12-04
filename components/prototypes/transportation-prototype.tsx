"use client";

// An isolated design prototype adapted from the archived pre-merge dispatch
// workspace. Every record and transition here is local sample data.
import { useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, CarTaxiFront, Check, Clock3, FileText, Info, LayoutDashboard, Moon, RotateCcw, Search, Sun, Users } from "lucide-react";
import "./transportation-prototype.css";

type Status = "REQUESTED" | "REVIEWED" | "SCHEDULED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED";
type Service = "PICKUP" | "DROPOFF" | "ROUND_TRIP";
type Trip = {
  id: string; guest: string; booking: string; service: Service; status: Status;
  date: string; time: string; from: string; to: string; passengers: number;
  stay: string; driver?: string; vehicle?: string; fare?: string;
  returnDate?: string; returnTime?: string; returnTo?: string; note?: string;
};
type Queue = "today" | "planning" | "upcoming" | "history" | "all";

const today = "2026-12-03";
const sampleTrips: Trip[] = [
  { id: "TR-2087", guest: "Elena Cruz", booking: "HV-10482", service: "PICKUP", status: "SCHEDULED", date: today, time: "09:20", from: "Ninoy Aquino International Airport, Terminal 3", to: "Haven Hotel & Residences", passengers: 2, stay: "3–6 Dec", note: "Guest has two large suitcases and requested a child seat." },
  { id: "TR-2094", guest: "David Lim", booking: "HV-10501", service: "DROPOFF", status: "ASSIGNED", date: today, time: "11:45", from: "Haven Hotel & Residences", to: "Ninoy Aquino International Airport, Terminal 1", passengers: 1, stay: "30 Nov–3 Dec", driver: "Jordan Ramos", vehicle: "Executive sedan", fare: "₱1,250" },
  { id: "TR-2098", guest: "Amara Tan", booking: "HV-10518", service: "ROUND_TRIP", status: "REVIEWED", date: today, time: "14:30", from: "Haven Hotel & Residences", to: "Ayala Museum, Makati", returnDate: today, returnTime: "18:00", returnTo: "Haven Hotel & Residences", passengers: 3, stay: "2–5 Dec", note: "Please allow room for a folded wheelchair." },
  { id: "TR-2103", guest: "Noah Reyes", booking: "HV-10526", service: "PICKUP", status: "IN_PROGRESS", date: today, time: "16:10", from: "Ninoy Aquino International Airport, Terminal 2", to: "Haven Hotel & Residences", passengers: 2, stay: "3–7 Dec", driver: "Mara Santos", vehicle: "Premium van", fare: "₱1,650" },
  { id: "TR-2106", guest: "Isabel Flores", booking: "HV-10532", service: "PICKUP", status: "REQUESTED", date: "2026-12-04", time: "08:15", from: "Ninoy Aquino International Airport, Terminal 3", to: "Haven Hotel & Residences", passengers: 1, stay: "4–8 Dec" },
  { id: "TR-2110", guest: "Gabriel Chua", booking: "HV-10541", service: "ROUND_TRIP", status: "SCHEDULED", date: "2026-12-04", time: "10:00", from: "Haven Hotel & Residences", to: "Bonifacio Global City", returnDate: "2026-12-04", returnTime: "19:30", returnTo: "Haven Hotel & Residences", passengers: 4, stay: "3–6 Dec" },
  { id: "TR-2064", guest: "Mika Santos", booking: "HV-10444", service: "DROPOFF", status: "COMPLETED", date: "2026-12-02", time: "07:10", from: "Haven Hotel & Residences", to: "Ninoy Aquino International Airport, Terminal 3", passengers: 1, stay: "28 Nov–2 Dec", driver: "Jordan Ramos", vehicle: "Executive sedan", fare: "₱1,250" },
];
const serviceNames: Record<Service, string> = { PICKUP: "Airport pickup", DROPOFF: "Hotel drop-off", ROUND_TRIP: "Round trip" };
const stages: { status: Status; label: string; action?: string }[] = [
  { status: "REQUESTED", label: "Requested", action: "Review request" },
  { status: "REVIEWED", label: "Reviewed", action: "Schedule trip" },
  { status: "SCHEDULED", label: "Scheduled", action: "Assign driver & vehicle" },
  { status: "ASSIGNED", label: "Assigned", action: "Start trip" },
  { status: "IN_PROGRESS", label: "In progress", action: "Complete trip" },
  { status: "COMPLETED", label: "Completed" },
];
const queues: { value: Queue; label: string }[] = [
  { value: "today", label: "Today" }, { value: "planning", label: "Needs planning" },
  { value: "upcoming", label: "Upcoming" }, { value: "history", label: "History" }, { value: "all", label: "All" },
];
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
const formatDate = (value: string) => dateFormat.format(new Date(`${value}T00:00:00Z`));
const formatTime = (value: string) => timeFormat.format(new Date(`2000-01-01T${value}:00Z`));
const initials = (name: string) => name.split(" ").slice(0, 2).map(part => part[0]).join("");
const isPlanning = (trip: Trip) => ["REQUESTED", "REVIEWED", "SCHEDULED"].includes(trip.status);
const isHistory = (trip: Trip) => trip.status === "COMPLETED";
const matchesQueue = (trip: Trip, queue: Queue) => queue === "all" ||
  queue === "today" && !isHistory(trip) && (trip.date === today || trip.returnDate === today) ||
  queue === "planning" && isPlanning(trip) ||
  queue === "upcoming" && !isHistory(trip) && trip.date > today ||
  queue === "history" && isHistory(trip);

export default function TransportationPrototype() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [trips, setTrips] = useState(sampleTrips);
  const [queue, setQueue] = useState<Queue>("today");
  const [service, setService] = useState<Service | "all">("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(sampleTrips[0].id);
  const [detailOpen, setDetailOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const selectedButton = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);

  const scoped = useMemo(() => trips.filter(trip => service === "all" || trip.service === service), [trips, service]);
  const rows = useMemo(() => scoped.filter(trip => matchesQueue(trip, queue) && (!search.trim() ||
    [trip.guest, trip.booking, trip.id, trip.from, trip.to, trip.driver ?? ""].some(value => value.toLowerCase().includes(search.trim().toLowerCase()))))
    .sort((a, b) => queue === "history" ? `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`) : `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)), [scoped, queue, search]);
  const selected = rows.find(trip => trip.id === selectedId) ?? rows[0];
  const groups = new Map<string, Trip[]>();
  for (const trip of rows) groups.set(trip.date, [...(groups.get(trip.date) ?? []), trip]);
  const count = (value: Queue) => scoped.filter(trip => matchesQueue(trip, value)).length;
  const nextIndex = selected ? stages.findIndex(stage => stage.status === selected.status) : -1;
  const next = nextIndex >= 0 ? stages[nextIndex] : undefined;

  function changeQueue(value: Queue) { setQueue(value); setSelectedId(""); setDetailOpen(false); }
  function selectTrip(trip: Trip, button: HTMLButtonElement) {
    selectedButton.current = button;
    setSelectedId(trip.id); setDetailOpen(true);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }
  function backToQueue() {
    setDetailOpen(false);
    requestAnimationFrame(() => selectedButton.current?.focus());
  }
  function advance() {
    if (!selected || nextIndex < 0 || nextIndex >= stages.length - 1) return;
    const following = stages[nextIndex + 1];
    setTrips(current => current.map(trip => trip.id === selected.id ? {
      ...trip, status: following.status,
      ...(following.status === "ASSIGNED" ? { driver: "Jordan Ramos", vehicle: "Executive sedan", fare: "₱1,250" } : {}),
    } : trip));
    setNotice(`${selected.guest}: ${following.label.toLowerCase()} in this sample only.`);
  }
  function reset() { setTrips(sampleTrips); setQueue("today"); setService("all"); setSearch(""); setSelectedId(sampleTrips[0].id); setDetailOpen(false); setNotice("Sample trips reset."); }

  return <div className={`transport-prototype-shell ${theme === "light" ? "theme-light" : "theme-dark"}`}>
    <aside className="transport-prototype-nav" aria-label="Prototype navigation">
      <div className="transport-prototype-brand"><span>H</span><strong>HAVEN</strong><small>HOTEL MANAGEMENT</small></div>
      <p>FRONT OFFICE</p>
      <div><LayoutDashboard size={17} aria-hidden="true" /> Dashboard</div>
      <div><Search size={17} aria-hidden="true" /> Reservations</div>
      <div className="is-active"><CarTaxiFront size={17} aria-hidden="true" /> Transportation</div>
      <span className="transport-prototype-nav-note">Design review only</span>
    </aside>
    <main className="transport-prototype-main">
      <header className="transport-prototype-topbar"><div><span>Front Office</span><strong>Transportation</strong></div>
        <button type="button" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}>
          {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
        </button>
      </header>
      <div className="transport-prototype-content">
        <div className="transport-prototype-banner" role="note"><strong>Prototype</strong><span>Pre-merge dispatch design with sample trips. Actions change this preview only.</span><button type="button" onClick={reset}><RotateCcw size={14} aria-hidden="true" /> Reset sample</button></div>
        {notice && <div className="transport-prototype-notice" role="status">{notice}<button type="button" onClick={() => setNotice("")}>Dismiss</button></div>}
        <div className="transportation-prototype">
          <header className="tpp-page-heading"><h1>Transportation</h1><p>See what leaves next and coordinate each guest transfer.</p></header>
          <div className="tpp-workspace" data-detail-open={detailOpen && Boolean(selected)}>
            <section className="tpp-panel tpp-queue" aria-labelledby="tpp-queue-heading">
              <header className="tpp-queue-head"><div><h2 id="tpp-queue-heading">Dispatch queue</h2><p>Pickup and return times are shown in Manila time.</p></div><CarTaxiFront size={20} aria-hidden="true" /></header>
              <div className="tpp-planning-line"><span><Clock3 size={15} aria-hidden="true" /> {count("planning")} {count("planning") === 1 ? "trip" : "trips"} need planning</span><button type="button" onClick={() => changeQueue("planning")}>Show planning queue</button></div>
              <div className="tpp-filters">
                <div className="tpp-quick-filters" role="group" aria-label="Dispatch filters">{queues.map(item => <button key={item.value} type="button" aria-pressed={queue === item.value} onClick={() => changeQueue(item.value)}>{item.label}<b>{count(item.value)}</b></button>)}</div>
                <div className="tpp-search"><label><Search size={16} aria-hidden="true" /><span className="tpp-sr-only">Search transportation requests</span><input type="search" placeholder="Guest, booking, route or driver" value={search} onChange={event => { setSearch(event.target.value); setSelectedId(""); setDetailOpen(false); }} /></label>
                  <select aria-label="Filter by service type" value={service} onChange={event => { setService(event.target.value as Service | "all"); setSelectedId(""); setDetailOpen(false); }}><option value="all">All services</option><option value="PICKUP">Airport pickup</option><option value="DROPOFF">Hotel drop-off</option><option value="ROUND_TRIP">Round trip</option></select></div>
              </div>
              <div className="tpp-list" role="region" aria-label="Trip list" tabIndex={0}>{rows.length ? Array.from(groups, ([date, grouped]) => <section className="tpp-group" key={date}>
                <h3><span>{date === today ? "Today · " : ""}{formatDate(date)}</span><span>{grouped.length} {grouped.length === 1 ? "trip" : "trips"}</span></h3>
                <ul>{grouped.map(trip => <li key={trip.id}><button type="button" className="tpp-row" aria-current={selected?.id === trip.id ? "true" : undefined} onClick={event => selectTrip(trip, event.currentTarget)}>
                  <span className="tpp-row-time"><strong>{formatTime(trip.time)}</strong><small>{trip.service === "ROUND_TRIP" ? "Outbound" : "Pickup"}</small></span>
                  <span className="tpp-row-name"><strong>{trip.guest}</strong><small>{trip.booking} · {serviceNames[trip.service]}</small><small className="tpp-row-route" title={`${trip.from} → ${trip.to}`}>{trip.from} → {trip.to}</small></span>
                  <span className="tpp-row-state"><span className="tpp-status" data-status={trip.status}>{stages.find(stage => stage.status === trip.status)?.label}</span><small>{trip.status === "SCHEDULED" ? "Needs driver" : trip.status === "REVIEWED" ? "Needs schedule" : trip.status === "REQUESTED" ? "Review request" : trip.driver ?? ""}</small></span>
                </button></li>)}</ul>
              </section>) : <div className="tpp-empty"><CarTaxiFront size={24} aria-hidden="true" /><h3>No trips match this view</h3><p>Try another dispatch filter or search.</p><button type="button" onClick={() => { changeQueue("today"); setService("all"); setSearch(""); }}>Clear filters</button></div>}</div>
              <footer className="tpp-queue-footer"><span>Showing {rows.length} of {trips.length} sample trips</span>{(queue !== "today" || service !== "all" || search) && <button type="button" onClick={() => { changeQueue("today"); setService("all"); setSearch(""); }}>Clear filters</button>}</footer>
            </section>
            <aside className="tpp-panel tpp-detail" aria-label="Trip details">
              <button type="button" className="tpp-back" onClick={backToQueue}><ArrowLeft size={15} aria-hidden="true" /> Back to queue</button>
              {selected ? <>
                <header className="tpp-detail-head"><div className="tpp-reference"><span><FileText size={15} aria-hidden="true" /> Trip {selected.id}</span><span className="tpp-status" data-status={selected.status}>{next?.label}</span></div>
                  <div className="tpp-guest"><span className="tpp-avatar" aria-hidden="true">{initials(selected.guest)}</span><div><h2 tabIndex={-1} ref={heading}>{selected.guest}</h2><p>Booking {selected.booking} · {serviceNames[selected.service]}</p></div></div>
                  <p className="tpp-meta"><span><Users size={14} aria-hidden="true" /> {selected.passengers} {selected.passengers === 1 ? "passenger" : "passengers"}</span><span><CalendarDays size={14} aria-hidden="true" /> Stay {selected.stay}</span></p>
                </header>
                <div className="tpp-detail-scroll" tabIndex={0} role="region" aria-label="Trip itinerary and progress">
                  <section className="tpp-next-step" aria-label="Next operational step"><div><span>Next step</span><strong>{next?.action ?? "Trip complete"}</strong><p>{selected.status === "SCHEDULED" ? "Pickup is scheduled; driver and vehicle are still unassigned." : selected.status === "REVIEWED" ? "Confirm the pickup time the guest will see." : selected.status === "REQUESTED" ? "Check the guest request before scheduling." : selected.status === "ASSIGNED" ? "The driver and vehicle are ready for dispatch." : selected.status === "IN_PROGRESS" ? "Record completion after the guest reaches the destination." : "This trip has no remaining dispatch steps."}</p></div><span className="tpp-next-step-icon">{next?.action ? <ArrowRight size={18} aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}</span></section>
                  <section><div className="tpp-section-head"><h3>Itinerary</h3><span>{selected.service === "ROUND_TRIP" ? "2 legs" : "1 leg"}</span></div><div className="tpp-legs"><div className="tpp-leg"><div className="tpp-leg-time"><b>{selected.service === "ROUND_TRIP" ? "Outbound" : "Pickup"}</b><strong>{formatTime(selected.time)}</strong><span>{formatDate(selected.date)} · PHT</span></div><ol className="tpp-stops"><li>{selected.from}</li><li>{selected.to}</li></ol></div>
                    {selected.returnDate && selected.returnTime && <div className="tpp-leg"><div className="tpp-leg-time"><b>Return</b><strong>{formatTime(selected.returnTime)}</strong><span>{formatDate(selected.returnDate)} · PHT</span></div><ol className="tpp-stops"><li>{selected.to}</li><li>{selected.returnTo}</li></ol></div>}</div></section>
                  <section><div className="tpp-section-head"><h3>Trip progress</h3></div><ol className="tpp-stages">{stages.map((stage, index) => <li key={stage.status} data-done={index < nextIndex} aria-current={index === nextIndex ? "step" : undefined}><i aria-hidden="true" /><span>{stage.label}</span></li>)}</ol></section>
                  <dl className="tpp-dispatch">
                    <div><dt>Driver</dt><dd data-state={selected.driver ? "ready" : "pending"}>{selected.driver ?? "Unassigned"}</dd></div>
                    <div><dt>Vehicle</dt><dd data-state={selected.vehicle ? "ready" : "pending"}>{selected.vehicle ?? "Unassigned"}</dd></div>
                    <div><dt>Folio fare</dt><dd data-state={selected.fare ? "ready" : "pending"}>{selected.fare ? `${selected.fare} posted` : "Pending assignment"}</dd></div>
                  </dl>
                  {selected.note && <div className="tpp-note"><Info size={16} aria-hidden="true" /><div><strong>Guest instructions</strong><p>{selected.note}</p></div></div>}
                </div>
                <footer className="tpp-detail-footer"><p>Preview interaction · sample only</p>{next?.action && <button type="button" onClick={advance}>{next.action}</button>}</footer>
              </> : <div className="tpp-empty"><FileText size={24} aria-hidden="true" /><h3>No trip selected</h3><p>Choose a trip from the dispatch queue.</p></div>}
            </aside>
          </div>
        </div>
      </div>
    </main>
  </div>;
}
