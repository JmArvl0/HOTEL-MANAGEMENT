"use client";

import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CalendarDays, CalendarCheck, Clock3, ChartGantt, ChevronDown, List, Hotel, LogIn, LogOut, DoorOpen, KeyRound, History, Wrench, Sparkles } from "lucide-react";
import { deskTime } from "@/lib/haven-today";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { HavenEmptyState } from "@/components/ui";
import { calendarBars, groupRoomsByType, groupRoomsByFloor, roomBoardState, windowDays, type RackAssignment, type RackBar, type RackReservation, type RackRoom } from "@/lib/room-rack";
import { RoomPopover, RoomStatus, roomReason } from "./room-presentation";

const dateFormat = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-PH", { weekday: "short", timeZone: "UTC" });
const dateLabel = (iso: string) => dateFormat.format(new Date(iso));
const weekdayLabel = (iso: string) => weekday.format(new Date(iso));
const compactScreen = () => window.matchMedia?.("(max-width: 700px)");
function watchScreen(change: () => void) {
  const screen = compactScreen();
  screen?.addEventListener("change", change);
  return () => screen?.removeEventListener("change", change);
}

/** Keep overlapping allocations visible in separate lanes rather than covering a guest. */
function withLanes(bars: RackBar[]) {
  const ends: number[] = [];
  return bars.map(bar => {
    let lane = ends.findIndex(end => end <= bar.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = bar.start + bar.span;
    return { ...bar, lane };
  });
}

export type CalendarSelection = { date?: string; mode?: "timeline" | "agenda" };
type CalendarProps = {
  byFloor?: boolean;
  bookingSearch?: string;
  rooms: RackRoom[]; reservations: RackReservation[]; assignments?: RackAssignment[];
  from: string; days: number; today: string; blockedRoomIds: Set<string>;
  states?: Map<string, ReturnType<typeof roomBoardState>>;
  selection?: CalendarSelection; onSelection?: (value: CalendarSelection) => void;
  onSelectRoom: (room: RackRoom, tab?: "housekeeping" | "maintenance") => void; onOpenReservation: (id: string) => void;
};

function StayButton({ bar, room, onOpen, agenda, today }: {
  today: string;
  bar: RackBar & { lane: number }; room: RackRoom; onOpen: (id: string) => void; agenda: boolean;
}) {
  const [preview, setPreview] = useState<{ anchor: HTMLButtonElement; touch: boolean } | null>(null);
  const touch = useRef(false);
  const r = bar.reservation;
  const guest = r.guest_name || "Guest";
  const departing = r.status === "checked_in" && r.check_out.slice(0, 10) === today;
  const status = departing ? "Due out" : r.status === "checked_in" ? "In-house" : r.status === "checked_out" ? "Checked out" : r.status === "pending" ? "Pending" : "Confirmed";
  const Icon = departing ? LogOut : r.status === "pending" ? Clock3 : r.status === "checked_in" ? KeyRound : r.status === "checked_out" ? History : CalendarCheck;
  const label = `${guest}, ${r.confirmation_number ?? r.id}, room ${room.number}, ${r.check_in.slice(0, 10)} to ${r.check_out.slice(0, 10)}, checkout day excluded, ${status}`;
  const open = () => { setPreview(null); onOpen(r.id); };
  return <>
    <button type="button" className="room-calendar-stay" data-departing={departing} data-stay={r.status}
      style={agenda ? undefined : { gridColumn: `${bar.start + 1} / span ${bar.span}`, gridRow: bar.lane + 1 }}
      aria-label={label} aria-haspopup="dialog"
      onPointerEnter={e => { if (e.pointerType === "mouse") setPreview({ anchor: e.currentTarget, touch: false }); }}
      onPointerLeave={() => { if (preview && !preview.touch) setPreview(null); }}
      onPointerDown={e => { touch.current = e.pointerType === "touch" || e.pointerType === "pen"; }}
      onFocus={e => { if (!touch.current && e.currentTarget.matches(":focus-visible")) setPreview({ anchor: e.currentTarget, touch: false }); }}
      onBlur={() => { if (preview && !preview.touch) setPreview(null); }}
      onClick={e => {
        if (touch.current && e.detail > 0 && !preview?.touch) setPreview({ anchor: e.currentTarget, touch: true });
        else open();
        touch.current = false;
      }}>
      <Icon size={15} aria-hidden="true" /><strong>{guest}</strong>
      <span>{status}{r.status === "confirmed" && /^\d{2}:\d{2}/.test(r.expected_arrival ?? "") ? " · " + deskTime(String(r.expected_arrival)) : ""}</span>
    </button>
    {preview && <RoomPopover anchor={preview.anchor} label={label}
      interactive={preview.touch} onClose={() => setPreview(null)}>
      <strong>{guest}</strong><span>Room {room.number} · {status}</span>
      <span>{dateLabel(r.check_in)} → {dateLabel(r.check_out)} · {r.confirmation_number || r.id}</span>
      {preview.touch && <button type="button" onClick={open}>View reservation</button>}
    </RoomPopover>}
  </>;
}

function CalendarGroup({ group, dates, bars, agendaIndex, calendar }: {
  group: ReturnType<typeof groupRoomsByType>[number]; dates: string[];
  bars: Map<string, RackBar[]>; agendaIndex: number | null; calendar: CalendarProps;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const { today, states, blockedRoomIds, reservations, onOpenReservation, onSelectRoom } = calendar;
  const agenda = agendaIndex !== null;
  const columns = agenda ? 1 : dates.length;
  return <tbody>
    <tr className="room-calendar-group"><th colSpan={columns + 1} scope="rowgroup">
      <button type="button" className="room-group-toggle" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed}>
        <ChevronDown size={16} aria-hidden="true" />{group.type}<span>{group.rooms.length} {group.rooms.length === 1 ? "room" : "rooms"}</span>
      </button>
    </th></tr>
    {!collapsed && group.rooms.map(room => {
      const stays = withLanes(bars.get(room.id) ?? []).filter(b => agendaIndex === null || (b.start <= agendaIndex && b.start + b.span > agendaIndex));
      const state = (states?.get(room.id) ?? roomBoardState(room, reservations, today, blockedRoomIds)).state;
      const blocked = blockedRoomIds.has(room.id);
      const issue = roomReason(room, blocked);
      const restricted = state === "out_of_service" || blocked;
      const currentDay = agenda ? dates[agendaIndex] === today ? 0 : -1 : dates.indexOf(today);
      const lanes = Math.max(1, ...stays.map(b => b.lane + 1));
      return <tr key={room.id}>
        <th scope="row"><button type="button" className="room-calendar-room" onClick={() => onSelectRoom(room)}>
          <b>Room {room.number}</b><small>{calendar.byFloor ? room.type : "Floor " + (room.floor ?? "—")}</small>
          <RoomStatus room={room} state={state} />
          {issue && <small>{issue}</small>}
        </button></th>
        <td colSpan={columns} className="room-calendar-allocations">
          <div className="room-calendar-track" style={agenda ? undefined : {
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${lanes}, minmax(55px, auto))`,
          }}>
            {!agenda && dates.map((date, i) => <span key={date} aria-hidden="true" className={`room-calendar-day${date === today ? " is-today" : ""}${date === calendar.selection?.date ? " is-selected" : ""}`}
              style={{ gridColumn: i + 1, gridRow: "1 / -1" }} />)}
            {(restricted || state === "dirty") && currentDay !== -1 && !stays.some(b => b.start <= (agendaIndex ?? currentDay) && b.start + b.span > (agendaIndex ?? currentDay)) && <button type="button" className="calendar-restriction" data-cleaning={!restricted}
              onClick={() => onSelectRoom(room, restricted ? "maintenance" : "housekeeping")}
              style={agenda ? undefined : { gridColumn: currentDay + 1, gridRow: "1 / -1" }}>
              {restricted ? <><Wrench size={14} aria-hidden="true" />Blocked now</> : <><Sparkles size={14} aria-hidden="true" />Turnover</>}
            </button>}
            {agenda && !stays.length && !((restricted || state === "dirty") && currentDay === 0) && <span className="calendar-empty-day">No allocation</span>}
            {stays.map(bar => <StayButton today={today} key={bar.segmentId ?? bar.reservation.id} bar={bar} room={room} agenda={agenda} onOpen={onOpenReservation} />)}
          </div>
        </td>
      </tr>;
    })}
  </tbody>;
}

export default function RoomCalendar(props: CalendarProps) {
  const { rooms, reservations, assignments, from, days, today, onOpenReservation } = props;
  const mobile = useSyncExternalStore(watchScreen, () => !!compactScreen()?.matches, () => false);
  const [local, setLocal] = useState<CalendarSelection>({});
  const { selection = local, onSelection = setLocal } = props;
  const { mode, date: selected = "" } = selection;
  const agenda = mode ? mode === "agenda" : mobile && !props.byFloor;
  const dates = useMemo(() => windowDays(from, days), [from, days]);
  const index = dates.includes(selected) ? dates.indexOf(selected) : Math.max(0, dates.indexOf(today));
  const bars = useMemo(() => calendarBars(reservations, from, days, assignments), [reservations, from, days, assignments]);
  const [filter, setFilter] = useState("All rooms");
  const scroller = useRef<HTMLDivElement>(null);
  const night = dates[index];
  const allocations = useMemo(() => {
    const arrival = new Set<string>(), departure = new Set<string>(), allocated = new Set<string>();
    // Use the same effective room segments as the timeline. A move within
    // a stay must not count as a new arrival or a departure.
    const byId = new Map(reservations.map(stay => [stay.id, stay]));
    for (const [id, segments] of bars) {
      for (const bar of segments) {
        const stay = byId.get(bar.reservation.id);
        if (bar.start <= index && bar.start + bar.span > index) {
          allocated.add(id);
          if (stay?.check_in.slice(0,10) === night) arrival.add(id);
        }
        if (bar.start + bar.span === index && stay?.check_out.slice(0,10) === night) departure.add(id);
      }
    }
    // A checked-in departure on the first date has no night in this window.
    if (index === 0) for (const stay of reservations) {
      if (stay.room_id && stay.check_out.slice(0,10) === night && ["confirmed", "checked_in", "checked_out"].includes(stay.status)) {
        departure.add(stay.room_id);
      }
    }
    return [
      { label: "All rooms", icon: Hotel, rows: rooms },
      { label: "Arrivals", icon: LogIn, rows: rooms.filter(room => arrival.has(room.id)) },
      { label: "Departures", icon: LogOut, rows: rooms.filter(room => departure.has(room.id)) },
      { label: "Unallocated", icon: DoorOpen, rows: rooms.filter(room => !allocated.has(room.id)) },
    ];
  }, [bars, index, night, reservations, rooms]);
  const visible = allocations.find(option => option.label === filter)?.rows ?? rooms;
  const groups = useMemo(() => props.byFloor ? groupRoomsByFloor(visible) : groupRoomsByType(visible), [visible, props.byFloor]);
  useLayoutEffect(() => {
    const host = scroller.current;
    if (!host || agenda) return;
    const cell = host.querySelector<HTMLElement>("thead [data-selected=true]");
    const pin = host.querySelector<HTMLElement>("thead th");
    if (!pin || !cell) return;
    const x = cell.getBoundingClientRect().left - host.getBoundingClientRect().left;
    if (x < pin.offsetWidth || x + cell.offsetWidth > host.clientWidth) {
      host.scrollLeft += x - pin.offsetWidth - (host.clientWidth - pin.offsetWidth - cell.offsetWidth) / 2;
    }
  }, [agenda, selection, from, days, visible.length]);
  const needle = props.bookingSearch?.trim().toLowerCase();
  const unassigned = reservations.filter(r => ["pending", "confirmed"].includes(r.status) && !r.room_id &&
    (!needle || [r.guest_name, r.confirmation_number, r.id, r.room_type].join(" ").toLowerCase().includes(needle)));
  return <section className="room-calendar" aria-label="Booking calendar" data-mode={agenda ? "agenda" : "timeline"}>
    <div className="calendar-tools">
      <div className="calendar-context">
        <strong aria-live="polite">{agenda ? "Agenda" : "Timeline"} · {weekdayLabel(dates[index])}, {dateLabel(dates[index])}</strong>
        {props.bookingSearch === undefined && <p className="room-calendar-note">Empty nights need an availability check. Checkout day is excluded.</p>}
      </div>
      <SlidingRail active={agenda ? "agenda" : "timeline"} role="group" aria-label="Calendar layout">
        <button type="button" aria-pressed={!agenda} onClick={() => onSelection({ ...selection, mode: "timeline" })}><ChartGantt size={17} aria-hidden="true" /> Timeline</button>
        <button type="button" aria-pressed={agenda} onClick={() => onSelection({ ...selection, mode: "agenda" })}><List size={17} aria-hidden="true" /> Agenda</button>
      </SlidingRail>
    </div>
    <SlidingRail active={filter} role="group" aria-label="Rooms on selected date">
      {allocations.map(({ label, icon: Icon, rows }) => <button key={label} type="button" aria-pressed={filter === label} onClick={() => setFilter(filter === label ? "All rooms" : label)}><Icon size={16} aria-hidden="true" />{label}<b>{rows.length}</b></button>)}
    </SlidingRail>
    {unassigned.length > 0 && props.bookingSearch !== undefined && <div className="stay-unassigned">
      <strong>Unassigned · {unassigned.length}</strong>
      {unassigned.map(r => <button key={r.id} type="button" onClick={() => onOpenReservation(r.id)}
        title={r.room_type + " · " + r.status}>{r.guest_name || r.confirmation_number || "Guest"} <span>{dateLabel(r.check_in)} → {dateLabel(r.check_out)}</span> <ChevronDown size={14} aria-hidden="true" /></button>)}
    </div>}
    {unassigned.length > 0 && props.bookingSearch === undefined && <details className="room-calendar-unassigned">
      <summary>{unassigned.length} {unassigned.length === 1 ? "booking" : "bookings"} awaiting room assignment <span>· All rooms</span></summary>
      <ul>{unassigned.map(r => <li key={r.id}>
        <span><b>{r.guest_name ?? "Guest"}</b> · {dateLabel(r.check_in)} → {dateLabel(r.check_out)} · {r.room_type} · {r.status === "pending" ? "Pending" : "Confirmed"}</span>
        <button type="button" className="table-action action-neutral" onClick={() => onOpenReservation(r.id)}>Review {r.confirmation_number ?? r.id}</button>
      </li>)}</ul>
    </details>}
    {agenda && <div role="group" aria-label="Agenda date" className="calendar-days">
      {dates.map((d, i) => <button key={d} type="button" aria-pressed={i === index} onClick={() => onSelection({ ...selection, date: d })}>
        {d === today ? "Today" : weekdayLabel(d)}<strong>{dateLabel(d)}</strong>
      </button>)}
    </div>}
    {!rooms.length ? <HavenEmptyState icon={<CalendarDays size={22} aria-hidden="true" />} title="No rooms match" body="Clear room filters or choose another floor or room type." /> :
      <div ref={scroller} className="room-calendar-scroll" tabIndex={0} aria-label={agenda ? "Daily agenda" : "Booking calendar, scroll horizontally for more dates"}>
        <table className="room-calendar-table" style={{ minWidth: agenda ? 0 : (mobile ? 115 : 176) + days * (mobile ? 76 : 91) }}>
          <caption className="sr-only">Assigned bookings per room from {dateLabel(from)} through {dateLabel(dates.at(-1)!)}</caption>
          <colgroup><col style={{ width: agenda ? "41%" : mobile ? 115 : 176 }} />{(agenda ? [dates[index]] : dates).map(d => <col key={d} />)}</colgroup>
          <thead><tr><th scope="col">Room · Now</th>{(agenda ? [dates[index]] : dates).map(d =>
            <th scope="col" key={d} data-selected={d === dates[index]} aria-current={d === today ? "date" : undefined}>
              <button type="button" className="rack-date" aria-pressed={d === night} aria-label={`Select ${dateLabel(d)}`} onClick={() => onSelection({ ...selection, date: d })}
                onKeyDown={event => {
                  const position = dates.indexOf(d);
                  const next = { ArrowRight: position + 1, ArrowLeft: position - 1, Home: 0, End: days - 1 }[event.key];
                  if (agenda || next == null || !dates[next]) return;
                  event.preventDefault();
                  onSelection({ ...selection, date: dates[next] });
                  scroller.current?.querySelectorAll<HTMLButtonElement>("thead button")[next]?.focus({ preventScroll: true });
                }}>
                <span>{d === today ? "Today" : d.endsWith("-01") ? dateLabel(d).replace(/\d/g,"").trim() : weekdayLabel(d)}</span>
                <b>{Number(d.slice(-2))}</b>
              </button>
            </th>)}</tr></thead>
          {!groups.length && <tbody><tr><td colSpan={agenda ? 2 : days + 1}><button type="button" className="btn btn-soft" onClick={() => setFilter("All rooms")}>No {filter.toLowerCase()} rooms · Show all rooms</button></td></tr></tbody>}
          {groups.map(group => <CalendarGroup key={group.type} group={group} calendar={{...props, selection: { ...selection, date: night }}} dates={dates} bars={bars} agendaIndex={agenda ? index : null} />)}
        </table>
      </div>}
    {props.bookingSearch !== undefined && <div className="stay-calendar-key">
      <span><CalendarCheck size={14} /> Confirmed</span>
      <span><KeyRound size={14} /> In-house</span>
      <span><LogOut size={14} /> Due out</span>
      <span><Clock3 size={14} /> Pending</span>
      <small>Checkout day excluded · Check availability for open nights</small>
    </div>}
  </section>;
}
