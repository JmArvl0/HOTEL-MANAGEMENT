"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  CalendarDays, CarFront, LogIn, LogOut, CircleCheck, ClipboardCheck, Coffee, ConciergeBell, DoorOpen,
  Handshake, Plus, QrCode, RefreshCw, Search, Moon, Sun, Sunrise, Wallet, Wrench,
} from "lucide-react";
import { DashboardSwitch, DashboardTimeline, type DashboardEvent, type DashboardView } from "@/components/shared/dashboard-views";
import { cashMoney } from "@/lib/cash-shift-display";
import { deskPlan, deskTime, flagNames, tripNames, type ScheduleEntry } from "@/lib/haven-today";
import type { DashboardData } from "@/lib/types";
import type { ReservationQueue } from "@/lib/reservation-workspace";
import type { FrontDeskToday } from "@/lib/front-desk-today";
import type { DeskControls } from "./haven-desk";
import { HavenPriorities, NextTask, useDeskOrder } from "./haven-priorities";
import "@/components/manager/staff-inbox.css";
import "./haven-today.css";

type Destination = DashboardData["notifications"][number]["section"];
type Props = {
  data: DashboardData; desk?: DeskControls; allowed: string[]; navigate: (target: Destination) => void;
  /** Reports a problem in a room or another place to Maintenance. */
  report?: () => void; scan: () => void; create: () => void; queue: (tab: ReservationQueue) => void; rack: () => void;
};
const dateFormat = new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });

function deskSchedule(plan: ReturnType<typeof deskPlan>, desk: DeskControls, today: FrontDeskToday): DashboardEvent[] {
  const schedule = [...plan.earlier, ...plan.next, ...plan.later, ...plan.untimed].map<DashboardEvent>(({ id, name, time, arrival, trip }) => {
    if (trip) return {
      id: trip.kind + "-" + id, title: `${tripNames[trip.kind]} · ${name}`, icon: CarFront, time: deskTime(trip.time),
      detail: `${trip.from} to ${trip.to} · ${trip.driver || "No driver listed"}`,
      status: trip.status.replaceAll("_", " ").toLowerCase(), tone: "info",
      action: "View transport", onOpen: () => desk.actions.onOpenTransportation(id),
    };
    const restricted = arrival?.flags.find(flag => flag.type === "do_not_rent" || flag.type === "security_alert");
    const late = arrival && arrival.minutesLate > 0;
    return {
      id: "arrival-" + id, title: `Arrival · ${name}`, icon: LogIn, time: time ? deskTime(time) : undefined,
      detail: [arrival?.roomType, arrival?.roomNumber && "Room " + arrival.roomNumber, !arrival?.hasRoom && "Unassigned"].filter(Boolean).join(" · "),
      status: restricted ? flagNames[restricted.type] : arrival?.roomBlocked ? "Room blocked" : late ? "Late" : arrival?.pending ? "Pending confirmation" : !arrival?.hasRoom ? "Needs room" : arrival?.roomReady ? "Room ready" : "Room not ready",
      tone: restricted || arrival?.roomBlocked || late ? "bad" : arrival?.pending || !arrival?.hasRoom || !arrival.roomReady ? "warn" : "good",
      action: "View booking", onOpen: () => desk.actions.onOpenReservation(id),
    };
  });
  for (const stay of today.departures) schedule.push({
    id: "departure-" + stay.id, title: `Departure · ${stay.guestName}`, icon: LogOut,
    detail: [stay.roomNumber && "Room " + stay.roomNumber, stay.reference].filter(Boolean).join(" · "),
    status: stay.overdue ? "Overdue" : "Due today", tone: stay.overdue ? "bad" : "neutral",
    action: "View booking", onOpen: () => desk.actions.onOpenReservation(stay.id),
  });
  return schedule;
}

function Agenda({ plan, desk }: { plan: ReturnType<typeof deskPlan>; desk: DeskControls }) {
  const [expanded, setExpanded] = useState(false);
  const entries = (rows: ScheduleEntry[]) => rows.map(({ id, name, time, arrival, trip }) =>
    <button key={id} type="button" className="ht-event" onClick={() => arrival ? desk.actions.onOpenReservation(id) : desk.actions.onOpenTransportation(id)}>
      <span>{time ? deskTime(time) : "No time"}</span>
      <span><b>{name}</b><small>{trip ? tripNames[trip.kind] + " · " + trip.from + " to " + trip.to
        : "Arrival · " + (arrival?.roomNumber ? "Room " + arrival.roomNumber : arrival?.roomType)}</small></span>
    </button>);
  const { next, later, earlier, untimed } = plan;
  const more = next.length > 3 || later.length > 2 || earlier.length > 0 || untimed.length > 0;
  return <section className="si-box ht-agenda">
    <div className="si-heading">
      <h2><CalendarDays size={17} aria-hidden="true" />Today’s schedule</h2>
      <small>Hotel time{desk.today && " · " + deskTime(desk.today.now)}</small>
    </div>
    {desk.today?.transfers === null && <div className="ht-note">Transfer schedule unavailable</div>}
    {earlier.length > 0 && expanded && <><h3>Earlier today</h3>{entries(earlier)}</>}
    <h3 className="ht-now">Next 60 minutes</h3>
    {next.length ? entries(expanded ? next : next.slice(0, 3)) : <p className="ht-note">No scheduled activity in the next hour.</p>}
    {later.length > 0 && <><h3>Later today</h3>{entries(expanded ? later : later.slice(0, 2))}</>}
    {expanded && untimed.length > 0 && <><h3>Time unspecified</h3>{entries(untimed)}</>}
    {more && <button type="button" className="si-link ht-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? "Show less" : `Full schedule (${next.length + later.length + earlier.length + untimed.length})`}
    </button>}
  </section>;
}

function Readiness({ today, rack }: { today: FrontDeskToday; rack: Props["rack"] }) {
  const [selected, select] = useState("");
  const types = today.roomTypes;
  const active = types.find(row => row.type === selected) ?? types.find(row => row.arrivals > row.ready) ?? types[0];
  const maximum = types.reduce((max, { ready, arrivals }) => Math.max(max, ready, arrivals), 1);
  return <section className="si-box ht-rooms">
    <div className="si-heading">
      <h2><DoorOpen size={17} aria-hidden="true" />Room readiness</h2>
      <button type="button" className="si-link" onClick={rack}>Room Rack</button>
    </div>
    {!active ? <p className="ht-note">No more arrivals expected today.</p> : <>
      <div className="ht-type" aria-live="polite">
        <div><b>{active.type}</b><strong data-short={active.arrivals > active.ready}>
          {active.arrivals > active.ready ? active.arrivals - active.ready + " short" : "Covered"}
        </strong></div>
        <small>{active.ready} ready · {active.arrivals} needed · {active.preparing} preparing</small>
      </div>
      <div className="ht-chart" role="group" aria-label="Compare ready and needed rooms">
        {types.map(({ type, ready, arrivals, preparing }) =>
          <button type="button" key={type} aria-pressed={type === active.type} onClick={() => select(type)}
            aria-label={`${type}, ${ready} ready, ${arrivals} needed, ${preparing} preparing`}>
            <span className="ht-bars" aria-hidden="true">
              <i style={{ height: `${ready / maximum * 100}%` }} />
              <i style={{ height: `${arrivals / maximum * 100}%` }} />
            </span>
            <span>{type}</span>
          </button>)}
      </div>
      <div className="ht-legend"><span>Ready</span><span>Needed</span></div>
      <p className="ht-note">Ready includes assigned clean rooms.</p>
    </>}
  </section>;
}

function RoomsToReplace({ today, desk }: { today: FrontDeskToday; desk: DeskControls }) {
  if (!today.replaceRooms?.length) return null;
  return <section className="si-box" aria-label="Rooms to replace">
    <div className="si-heading"><h2><Wrench size={17} aria-hidden="true" />Rooms to replace <span className="ht-count">{today.replaceRooms.length}</span></h2></div>
    <p className="ht-note">Maintenance blocked these rooms after they were assigned. The bookings are kept. Choose another room for each one.</p>
    {today.replaceRooms.map(row => <button type="button" key={row.id} className="ht-reservation" onClick={() => desk.actions.onOpenReservation(row.id)}>
      <span><b>{row.guestName}</b><small>Room {row.roomNumber} · {row.reference}</small></span>
      <span>{row.checkIn === today.today ? "Arrives today" : dateFormat.format(new Date(row.checkIn))}</span>
    </button>)}
  </section>;
}

function Drawer({ metrics: m, open }: { metrics: DashboardData["metrics"]; open: () => void }) {
  const unknown = m.shiftUnavailable || m.shiftOpen == null || (m.shiftOpen && (m.cashThisShift == null || m.shiftFloat == null));
  return <section className="si-box ht-cash">
    <div className="si-heading">
      <h2><Wallet size={17} aria-hidden="true" />Shared drawer</h2>
      <small data-open={!unknown && m.shiftOpen}>{unknown ? "Unavailable" : m.shiftOpen ? "Shift open" : "Shift closed"}</small>
    </div>
    {unknown ? <p className="ht-note">Check Cash &amp; Shifts to verify drawer status.</p> : m.shiftOpen ?
      <div className="ht-totals">
        <span>Cash collected<b>{cashMoney(m.cashThisShift)}</b></span>
        <span>Opening float<b>{cashMoney(m.shiftFloat)}</b></span>
        {m.shiftRefunds != null && <>
          <span>Refunds paid<b>{cashMoney(m.shiftRefunds)}</b></span>
          <span>Expected cash<b>{cashMoney(m.shiftExpected)}</b></span>
        </>}
      </div> : <p className="ht-note">Open a shift before collecting cash.</p>}
    <button className="si-link ht-more" type="button" onClick={open}>Cash &amp; Shifts</button>
  </section>;
}

function ShiftLinks({ data, desk, allowed, navigate }: Pick<Props, "data" | "desk" | "allowed" | "navigate">) {
  const follow = desk?.today?.followUp;
  const approvals = follow?.approvals;
  const actionable = approvals?.filter(row => row.actionable).length ?? 0;
  const links = [
    { section: "guest_requests", icon: ConciergeBell, label: "Guest requests", text: data.metrics.openRequests + " open" },
    { section: "team_operations", icon: Handshake, label: "Handovers", text: follow?.handovers == null ? "View handovers" : follow.handovers + " assigned to you" },
    { section: "approvals", icon: ClipboardCheck, label: "Approvals", text: approvals ? `${actionable} ready · ${approvals.length - actionable} waiting` : "View approvals" },
  ] as const;
  return <section className="si-box ht-links" aria-label="Shift follow-up">
    {links.map(({ section, icon: Icon, label, text }) => allowed.includes(section) &&
      <button type="button" key={section} onClick={() => navigate(section)}>
        <Icon size={17} aria-hidden="true" /><span><b>{label}</b><small>{text}</small></span>
      </button>)}
  </section>;
}

export function HavenToday({ data, desk, allowed, navigate, report, scan, create, queue, rack }: Props) {
  const [view, setView] = useState<DashboardView>("brief");
  const [refreshing, setRefreshing] = useState(false);
  async function refresh() {
    if (!desk || refreshing) return;
    setRefreshing(true);
    try { await desk.refresh(); } finally { setRefreshing(false); }
  }
  const m = data.metrics;
  const today = desk?.today;
  const plan = useMemo(() => today ? deskPlan(today) : null, [today]);
  const { next, rest, skip } = useDeskOrder(plan);
  const hour = Number(today?.now.slice(0, 2));
  const Daylight = hour >= 18 || hour < 5 ? Moon : hour < 10 ? Sunrise : Sun;
  const priorities = view === "timeline" && next ? [next, ...rest] : rest;
  const due = today?.departures.filter(row => !row.overdue);
  const balances = due ? due.filter(row => Number(row.balance) > 0).length : m.departureBalancesAttention;
  const unknown = due?.some(row => row.balance == null) || (desk?.stale && !today);
  const overdue = (today?.departures.length ?? 0) - (due?.length ?? 0);
  const balanceHint = balances == null || (!balances && unknown) ? "Check balances"
    : !balances && overdue ? "0 due today" : `${balances} balance${balances === 1 ? "" : "s"} due${unknown ? " · check others" : ""}`;
  const late = today?.arrivals.filter(row => row.minutesLate > 0).length;
  const unassigned = today?.arrivals.filter(row => !row.hasRoom).length ?? m.unassignedArrivals;
  const shortage = today?.roomTypes.reduce((n, row) => n + Math.max(0, row.arrivals - row.ready), 0) ?? 0;
  const readyRooms = desk?.actions.onAssignRoom ?? rack;
  const counts = [
    { label: "Arrivals today", value: today?.arrivals.length ?? m.arrivals, open: () => queue("arrivals"),
      hint: unassigned + " unassigned" + (late == null ? "" : " · " + late + " late") },
    { label: "Departures today", value: due?.length ?? m.departures, open: () => queue("departures"),
      hint: overdue ? `${balanceHint} · +${overdue} overdue` : balanceHint },
    { label: "In-house stays", value: today?.inHouse?.length ?? m.inHouse, open: () => queue("in_house"),
      hint: m.openRequests + (m.openRequests === 1 ? " open request" : " open requests") },
    { label: "Rooms ready", value: m.availableRooms, open: readyRooms,
      hint: today?.preparing != null ? today.preparing + " preparing" : m.dirtyRooms + " awaiting cleaning" },
  ];
  return <div className="si-workspace si-large ht-workspace overview-role-front_desk">
    <header className="ht-header">
      <div className="ht-heading">
        <div className="ht-stamp"><Daylight size={16} aria-hidden="true" />{today ? dateFormat.format(new Date(today.today)) : "Front Desk"}
          <span role="status">{refreshing ? "Updating…" : today ? "Updated " + deskTime(today.now) : "Update unavailable"}</span>
          {desk && <button type="button" disabled={refreshing} onClick={refresh} title="Refresh dashboard" aria-label="Refresh dashboard"><RefreshCw size={14} /></button>}
        </div>
        <h1>Haven Today</h1>
        {!desk?.stale && plan && (plan.urgent > 0 || shortage > 0) && <p>{[
          plan.urgent > 0 && `${plan.urgent} ${plan.urgent === 1 ? "stay needs" : "stays need"} attention`,
          shortage > 0 && `Short by ${shortage} ${shortage === 1 ? "room" : "rooms"}`,
        ].filter(Boolean).join(" · ")}</p>}
      </div>
      {plan && <DashboardSwitch value={view} onChange={setView} />}
      <div className="ht-actions">
        {desk && <button type="button" className="si-button ht-search" title="Find a guest, room, booking or action (Ctrl or Cmd + K)" aria-label="Search guest, room, booking or action" onClick={desk.search}><Search size={16} /><span>Find</span><kbd>⌘ / Ctrl K</kbd></button>}
        <button type="button" className="si-button" onClick={scan}><QrCode size={18} />Scan QR</button>
        {report && <button type="button" className="si-button" onClick={report}><Wrench size={18} />Report a problem</button>}
        <Link href="/breakfast-service" className="si-button"><Coffee size={18} />Breakfast</Link>
        {allowed.includes("reservations") && <button type="button" className="si-button primary" onClick={create}><Plus size={18} />New booking</button>}
      </div>
    </header>
    {desk?.stale && <div role="alert" className="si-box ht-alert">
      <span>{today ? "Refresh failed. Some dashboard details may be out of date. Verify live records before acting." :
        "Today’s stay details are unavailable. Open a booking queue or try again."}</span>
      <button type="button" className="si-link" disabled={refreshing} onClick={refresh}>Try again</button>
    </div>}
    {desk && plan && today && (view === "brief" ? <div className="ht-grid ht-brief">
      {next ? <NextTask key={next.id} row={next} desk={desk} approvals={() => navigate("approvals")} onSkip={skip} />
      : <div className="ht-next ht-empty" role="status">{desk.stale ? "Refresh to check for new activity."
        : <><CircleCheck size={24} aria-hidden="true" />No arrivals, departures or transfers to review.</>}</div>}
      <Readiness today={today} rack={rack} />
    </div> : <>
      {today.transfers === null && <div className="ht-note" role="status">Transfer schedule unavailable</div>}
      <DashboardTimeline title="Today’s schedule" items={deskSchedule(plan, desk, today)} />
    </>)}
    <div className="ht-counts" role="group" aria-label="Front Desk queues">
      {counts.map(({ label, value, hint, open }) => <button key={label} type="button" onClick={open} aria-label={label + ": " + (value ?? "unavailable") + ". " + hint}>
        <span><b>{value ?? "—"}</b> {label}</span><small>{hint}</small>
      </button>)}
    </div>
    <div className="ht-grid">
      <div className="ht-column">
        {desk && today && <RoomsToReplace today={today} desk={desk} />}
        {desk && priorities.length > 0 && <HavenPriorities tasks={priorities} desk={desk} approvals={() => navigate("approvals")} title={view === "timeline" ? "Desk priorities" : "Then"} />}
        <ShiftLinks data={data} desk={desk} allowed={allowed} navigate={navigate} />
        <section className="si-box ht-recent">
          <div className="si-heading">
            <h2>Recent reservations</h2>
            <button type="button" className="si-link" onClick={() => queue("all")}>View all</button>
          </div>
          {data.recentReservations.length === 0 && <p className="ht-note">No recent reservations.</p>}
          {data.recentReservations.map(row => <button type="button" key={row.id} className="ht-reservation"
            onClick={() => desk?.actions.onOpenReservation(row.id)}>
            <span><b>{row.guest_name || "Guest"}</b><small>{row.confirmation_number || row.id} · {row.room_type}</small></span>
            <span>{row.check_in && Number.isFinite(Date.parse(String(row.check_in))) ? dateFormat.format(new Date(String(row.check_in))) : "Date unavailable"}<small>{String(row.status).replaceAll("_", " ")}</small></span>
          </button>)}
        </section>
      </div>
      <div className="ht-column">
        {view === "brief" && plan && desk && <Agenda plan={plan} desk={desk} />}
        {view === "timeline" && today && <Readiness today={today} rack={rack} />}
        {allowed.includes("cash_shifts") && <Drawer metrics={m} open={() => navigate("cash_shifts")} />}
      </div>
    </div>
  </div>;
}
