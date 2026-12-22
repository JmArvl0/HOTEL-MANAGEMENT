"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CalendarDays, ChartGantt, Check, ChevronDown, List } from "lucide-react";
import { HavenEmptyState } from "@/components/ui";
import { calendarBars, groupRoomsByType, roomBoardState, windowDays, type RackAssignment, type RackBar, type RackReservation, type RackRoom } from "@/lib/room-rack";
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
  rooms: RackRoom[]; reservations: RackReservation[]; assignments?: RackAssignment[];
  from: string; days: number; today: string; blockedRoomIds: Set<string>;
  states?: Map<string, ReturnType<typeof roomBoardState>>;
  selection?: CalendarSelection; onSelection?: (value: CalendarSelection) => void;
  onSelectRoom: (room: RackRoom) => void; onOpenReservation: (id: string) => void;
};

function StayButton({ bar, room, onOpen, agenda }: {
  bar: RackBar & { lane: number }; room: RackRoom; onOpen: (id: string) => void; agenda: boolean;
}) {
  const [preview, setPreview] = useState<{ anchor: HTMLButtonElement; touch: boolean } | null>(null);
  const touch = useRef(false);
  const r = bar.reservation;
  const guest = r.guest_name || "Guest";
  const status = r.status === "checked_in" ? "In-house" : r.status === "checked_out" ? "Checked out" : "Confirmed";
  const label = `${guest}, ${r.confirmation_number ?? r.id}, room ${room.number}, ${r.check_in.slice(0, 10)} to ${r.check_out.slice(0, 10)}, checkout day excluded, ${status}`;
  const open = () => { setPreview(null); onOpen(r.id); };
  return <>
    <button type="button" className="room-calendar-stay" data-stay={r.status}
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
      <strong>{guest}</strong>
      <span>{status}{(!agenda && bar.span > 1) && r.confirmation_number && ` · ${r.confirmation_number}`}</span>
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
          <b>Room {room.number}</b><small>Floor {room.floor ?? "—"}</small>
          <RoomStatus room={room} state={state} />
          {issue && <small>{issue}</small>}
        </button></th>
        <td colSpan={columns} className="room-calendar-allocations">
          <div className="room-calendar-track" style={agenda ? undefined : {
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${lanes}, minmax(66px, auto))`,
          }}>
            {!agenda && dates.map((date, i) => <span key={date} aria-hidden="true" className={`room-calendar-day${date === today ? " is-today" : ""}`}
              style={{ gridColumn: i + 1, gridRow: "1 / -1" }} />)}
            {restricted && currentDay !== -1 && <span aria-label="Currently blocked" className="calendar-restriction"
              style={agenda ? undefined : { gridColumn: currentDay + 1, gridRow: "1 / -1" }}>
              {!stays.some(b => b.start <= (agendaIndex ?? currentDay) && b.start + b.span > (agendaIndex ?? currentDay)) && "Blocked now"}
            </span>}
            {agenda && !stays.length && !(restricted && currentDay === 0) && <span className="calendar-empty-day">No allocation</span>}
            {stays.map(bar => <StayButton key={bar.segmentId ?? bar.reservation.id} bar={bar} room={room} agenda={agenda} onOpen={onOpenReservation} />)}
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
  const agenda = mode ? mode === "agenda" : mobile;
  const dates = useMemo(() => windowDays(from, days), [from, days]);
  const index = dates.includes(selected) ? dates.indexOf(selected) : Math.max(0, dates.indexOf(today));
  const groups = useMemo(() => groupRoomsByType(rooms), [rooms]);
  const bars = useMemo(() => calendarBars(reservations, from, days, assignments), [reservations, from, days, assignments]);
  const unassigned = reservations.filter(r => ["pending", "confirmed"].includes(r.status) && !r.room_id);
  return <section className="room-calendar" aria-label="Booking calendar" data-mode={agenda ? "agenda" : "timeline"}>
    <div className="calendar-tools">
      <div className="calendar-context">
        <strong aria-live="polite">{agenda ? "Agenda" : "Timeline"} · {weekdayLabel(dates[index])}, {dateLabel(dates[index])}</strong>
        <p className="room-calendar-note">Empty nights need an availability check. Checkout day is excluded.</p>
      </div>
      <div className="front-office-view" role="group" aria-label="Calendar layout">
        <button type="button" aria-pressed={!agenda} onClick={() => onSelection({ ...selection, mode: "timeline" })}><ChartGantt size={17} aria-hidden="true" /> Timeline</button>
        <button type="button" aria-pressed={agenda} onClick={() => onSelection({ ...selection, mode: "agenda" })}><List size={17} aria-hidden="true" /> Agenda</button>
      </div>
    </div>
    {unassigned.length > 0 && <details className="room-calendar-unassigned">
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
      <div className="room-calendar-scroll" tabIndex={0} aria-label={agenda ? "Daily agenda" : "Booking calendar, scroll horizontally for more dates"}>
        <table className="room-calendar-table" style={{ minWidth: agenda ? 0 : 158 + days * 132 }}>
          <caption className="sr-only">Assigned bookings per room from {dateLabel(from)} through {dateLabel(dates.at(-1)!)}</caption>
          <colgroup><col style={{ width: agenda ? "41%" : 158 }} />{(agenda ? [dates[index]] : dates).map(d => <col key={d} />)}</colgroup>
          <thead><tr><th scope="col">Room · Now</th>{(agenda ? [dates[index]] : dates).map(d =>
            <th scope="col" key={d} data-selected={d === dates[index]} aria-current={d === today ? "date" : undefined}>
              <span>{d === today ? "Today" : weekdayLabel(d)}</span><b>{dateLabel(d)} {d === dates[index] && <Check size={15} aria-label="Selected" />}</b>
            </th>)}</tr></thead>
          {groups.map(group => <CalendarGroup key={group.type} group={group} calendar={props} dates={dates} bars={bars} agendaIndex={agenda ? index : null} />)}
        </table>
      </div>}
  </section>;
}
