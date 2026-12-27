"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { deskTime } from "@/lib/haven-today";
import { ArrowLeft, CalendarClock, CalendarDays, ChevronRight, CircleAlert, History, KeyRound, LogIn, LogOut, MoreHorizontal } from "lucide-react";
import { TablePagination } from "@/components/ui/table-pagination";
import { HavenEmptyState } from "@/components/ui";
import { bookingPayment, bookingState, stayLabel, type BookingDestination } from "@/lib/booking-presentation";
import { type ReservationQueue } from "@/lib/reservation-workspace";
import type { RackReservation, RackRoom } from "@/lib/room-rack";
import type { Readiness } from "@/lib/hotel-operations";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { roomOfGroup } from "@/lib/group-booking";
import { BookingReference } from "./booking-reference";
import { RoomPopover } from "./room-presentation";
import "./booking-list.css";

export type BoardTab = ReservationQueue;
type Entry = ReturnType<typeof bookingState>;
type Open = (row: RackReservation, destination: BookingDestination) => void;
type Page = { page: number; total: number; onChange: (page: number) => void };
type Assessments = Record<string, Readiness>;
type ListProps = {
  desk?: StayDesk; split?: boolean; localDay?: boolean;
  reservations: RackReservation[]; daily: RackReservation[]; today: string; onOpen: Open;
  canOperate: boolean; showRoom: boolean; rooms: RackRoom[]; blockedRoomIds: Set<string>; serverPage: Page;
  assessments?: Assessments; updating: boolean; filtered: boolean; onClear: () => void;
  /** Set when the search covers only the selected dates. */
  onSearchAll?: () => void;
};

// One guarded read for visible arrivals and the highest priority daily stays.
// Page-specific assessments already returned by the advanced filter are reused.
function useArrivalChecks({ reservations, daily, today, canOperate, assessments, updating }: ListProps) {
  const ids = new Set<string>();
  if (canOperate) {
    for (const row of [...reservations, ...daily]) {
      if (row.status === "confirmed" && row.check_in.slice(0, 10) <= today && !assessments?.[row.id]) ids.add(row.id);
      if (ids.size === 20) break;
    }
  }
  const query = new URLSearchParams([...ids].map(id => ["id", id])).toString();
  const [result, setResult] = useState<{ query: string; entries: Assessments } | null>(null);
  useEffect(() => {
    if (!query || updating) return;
    const controller = new AbortController();
    async function load() {
      let entries: Assessments = {};
      try {
        const response = await fetchPublic(`/api/front-desk/arrivals/readiness?${query}`, { signal: controller.signal, cache: "no-store" });
        if (response.ok) entries = (await readResponse(response)).data ?? {};
      } catch { /* The check-in workflow always verifies eligibility again. */ }
      if (!controller.signal.aborted) setResult({ query, entries });
    }
    void load();
    return () => controller.abort();
  }, [query, reservations, updating]);
  const current = result?.query === query ? result.entries : undefined;
  return { checks: { ...current, ...assessments }, pending: current ? new Set<string>() : ids };
}

const lanes = [
  ["arrivals", "Arrivals", LogIn], ["departures", "Departures", LogOut],
  ["staying", "Staying over", KeyRound], ["upcoming", "Upcoming", CalendarClock],
  ["unresolved", "Past arrival", CircleAlert], ["closed", "Closed", History],
] as const;
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
function dayLabel(day: string) {
  const date = Date.parse(day.slice(0, 10));
  return Number.isFinite(date) ? shortDate.format(date) : "Unknown";
}

function laneOf(entry: Entry, today: string) {
  if (entry.inHouse) return entry.due ? "departures" : "staying";
  if (!["confirmed", "pending"].includes(entry.row.status)) return "closed";
  const day = entry.row.check_in.slice(0, 10);
  return day === today ? "arrivals" : day < today ? "unresolved" : "upcoming";
}

function arrivalTime(row: RackReservation) {
  const raw = row.expected_arrival?.trim();
  return raw && /^([01]\d|2[0-3]):[0-5]\d/.test(raw) ? raw.slice(0, 5) : null;
}

export type StayDesk = {
  selected?: string; content: ReactNode; error?: boolean; suspended?: boolean;
  select: (id: string | null) => void;
};

// Keep full operational instructions in the selected stay and the actions popover.
const shortBlocker: Record<string, string> = {
  ROOM_REQUIRED: "No room", ROOM_NOT_READY: "Room not ready", ROOM_CONFLICT: "Room conflict",
  BALANCE_DUE: "Balance due", DEPOSIT_VERIFICATION_REQUIRED: "Check deposit",
  IDENTITY_REQUIRED: "Check ID", OCCUPANT_REGISTER_REQUIRED: "Check guests",
  PARTY_PRIMARY_REQUIRED: "Check guest", PRIMARY_AGE_UNVERIFIED: "Check age",
  ARRIVAL_DATE_WINDOW: "Review dates", EARLY_APPROVAL_REQUIRED: "Early arrival",
  GUEST_DO_NOT_RENT: "Manager review", ROOM_DISCREPANCY_OPEN: "Check room",
};

function DeskRow({ entry, today, onOpen, canOperate, desk, showRoom, focusInspector }: {
  entry: Entry; showRoom: boolean; today: string; onOpen: Open; canOperate: boolean; desk?: StayDesk;
  focusInspector: () => void;
}) {
  const { row, task, note, issues, overdue, inHouse, due } = entry;
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const payment = bookingPayment(row);
  const guest = row.guest_name || "Guest";
  const ref = row.confirmation_number || row.id;
  const room = [showRoom && row.room_number && "Room " + row.room_number, row.room_type].filter(Boolean).join(" · ");
  const group = row.booking_group && roomOfGroup(row.booking_group.position, row.booking_group.size) + " booked together";
  const lane = laneOf(entry, today);
  const arrival = arrivalTime(row);
  const status = ({ checked_in: "In-house", checked_out: "Checked out", cancelled: "Cancelled",
    no_show: "No Show", pending: "Pending", confirmed: "Confirmed" } as Record<string, string>)[row.status] || row.status;
  const fullCue = !showRoom ? status : overdue ? "Overdue checkout" : lane === "closed" ? status
    : due ? payment.title : row.status === "pending" ? "Pending"
    : note || (inHouse ? payment.title : status);
  const cue = entry.checking ? "Checking…" : entry.firstBlocker ? shortBlocker[entry.firstBlocker] ?? "Review stay"
    : fullCue === "Ready for check-in" ? "Ready" : fullCue === "Check readiness on opening" ? "Review arrival"
    : fullCue === "Identity review required" ? "Check ID" : fullCue === "Payment review required" ? "Check payment" : fullCue;
  const warning = overdue || issues.length > 0 || row.status === "pending";
  const stamp = lane === "closed" || inHouse ? dayLabel(row.check_out)
    : lane === "arrivals" ? arrival ? deskTime(arrival) : "Time open" : dayLabel(row.check_in);
  function open(destination: BookingDestination) {
    anchor?.focus({ preventScroll: true });
    setAnchor(null);
    if (destination === "booking" && desk) desk.select(row.id);
    else onOpen(row, destination);
  }
  return <div className="stay-row" data-picked={desk?.selected === row.id}>
    <button type="button" className="stay-select" aria-pressed={desk?.selected === row.id} aria-label={guest}
      aria-describedby={"stay-" + row.id} onClick={event => {
        open("booking");
        if (desk && event.detail === 0) focusInspector();
      }}>
      <span className="stay-stamp">{stamp}</span>
      <span className="stay-person"><strong>{guest}</strong>
        <small>{room}</small>
        {group && <small>{group}</small>}
      </span>
      <span className="stay-cue" title={fullCue} data-tone={overdue ? "late" : entry.checking ? "neutral" : warning ? "review"
        : cue === "Ready" || cue === "Settled" ? "clear" : "neutral"}>{cue}</span>
      <span className="booking-sr" id={"stay-" + row.id}>
        {[ref, stamp, room, group, status, fullCue !== status && fullCue, stayLabel(row)].filter(Boolean).join(", ")}
      </span>
    </button>
    <button type="button" className="stay-more" aria-label={`More actions for ${guest} · ${ref}`}
      aria-haspopup="dialog" aria-expanded={!!anchor} onClick={event => setAnchor(anchor ? null : event.currentTarget)}>
      <MoreHorizontal size={17} aria-hidden="true" /></button>
    {anchor && <RoomPopover anchor={anchor} label={"Actions for " + guest} onClose={() => setAnchor(null)}>
      <strong>{guest} · {status}</strong><BookingReference code={ref} />
      <span>{stayLabel(row)}</span><span>{payment.title} · {payment.note}</span>
      {showRoom && issues.length > 0 && <ul className="booking-requirements">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
      <button type="button" onClick={() => open("booking")}>View booking</button>
      {canOperate && <button type="button" onClick={() => open("folio")}>View folio</button>}
      {canOperate && inHouse && <button type="button" onClick={() => open("checkout")}>Review checkout</button>}
      {task.destination === "arrival" && <button type="button" onClick={() => open(task.destination)}>{task.label}</button>}
    </RoomPopover>}
  </div>;
}

function ReservationDesk({ showRoom, entries, today, onOpen, canOperate, desk, paging, updating }: {
  entries: Entry[]; showRoom: boolean; today: string; onOpen: Open; canOperate: boolean; desk?: StayDesk; paging: ReactNode; updating: boolean;
}) {
  const groups = lanes.map(([id, label, Icon]) => {
    const key = (row: RackReservation) => id === "staying" || id === "departures" ? row.check_out : row.check_in + (arrivalTime(row) ?? "99:99");
    const stays = entries.filter(entry => laneOf(entry, today) === id)
      .sort((a, b) => id === "closed" ? 0 : key(a.row).localeCompare(key(b.row)));
    return { id, label, Icon, stays };
  }).filter(group => group.stays.length);
  const first = groups[0]?.stays[0].row.id;
  const selected = desk?.selected;
  const host = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const returnToRow = useRef<HTMLButtonElement>(null);
  const callback = useRef(desk?.select);
  useLayoutEffect(() => { callback.current = desk?.select; });
  const outside = !!selected && !entries.some(entry => entry.row.id === selected);
  // On compact screens a user enters details explicitly. Never push the first
  // record over the search results while someone is typing on a phone.
  useEffect(() => {
    const target = host.current;
    if (!target || !first || updating || desk?.suspended || !callback.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if ((!selected || outside) && back.current && getComputedStyle(back.current).display === "none") callback.current?.(first);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [first, selected, outside, updating, desk?.suspended]);
  useEffect(() => {
    if (selected && back.current && getComputedStyle(back.current).display !== "none") {
      back.current.focus({ preventScroll: true });
      back.current.scrollIntoView?.({ block: "start" });
    }
  }, [selected]);
  function selectedRow() {
    return host.current?.querySelector<HTMLButtonElement>(".stay-select[aria-pressed=true]") ??
      host.current?.querySelector<HTMLButtonElement>(".stay-select");
  }
  function toList() {
    const button = selectedRow();
    desk?.select(null);
    requestAnimationFrame(() => button?.focus());
  }
  return <div className="stay-split" ref={host} data-focused={!!selected && !outside}>
    <div className="stay-directory" inert={updating}>
      <div className="stay-scroll">{groups.map(({ id, label, Icon, stays }) =>
        <section key={id} className="stay-lane" data-lane={id} aria-label={label}>
          <h3><Icon size={17} aria-hidden="true" /> {label} <b>{stays.length}</b></h3>
          {stays.map(entry => <DeskRow showRoom={showRoom} key={entry.row.id} entry={entry} today={today} onOpen={onOpen}
            canOperate={canOperate} desk={desk} focusInspector={() => returnToRow.current?.focus()} />)}
        </section>)}</div>
      {paging}
    </div>
    {desk && <section className="stay-inspector" aria-label="Selected reservation">
      <button ref={returnToRow} type="button" className="stay-return" onClick={() => selectedRow()?.focus()}>
        <ArrowLeft size={17} aria-hidden="true" /> Back to selected stay
      </button>
      <button ref={back} type="button" className="stay-back" onClick={toList}><ArrowLeft size={17} /> Reservations</button>
      {outside || !selected ? <p className="stay-feedback">Select a stay to view details.</p>
        : desk?.error ? <div role="alert" className="stay-feedback">Unable to load this stay.
            <button type="button" className="btn btn-soft" onClick={() => desk.select(selected)}>Retry</button></div>
          : desk?.content ?? <p className="stay-feedback" role="status">Loading reservation…</p>}
    </section>}
  </div>;
}

function BookingAttention({ entries, onOpen }: { entries: Entry[]; onOpen: Open }) {
  const [expanded, setExpanded] = useState(false);
  if (entries.length === 0) return null;
  return <aside className="booking-attention" aria-label="Needs attention" data-expanded={expanded} data-overflow={entries.length > 3}>
    <div><h2>Needs attention <span>{entries.length}</span></h2><small>Today &amp; overdue</small></div>
    <div className="booking-flags">
      {entries.slice(0, expanded ? undefined : 3).map(({ row, issues, task, overdue }) =>
        <button key={row.id} type="button" data-overdue={overdue} onClick={() => onOpen(row, task.destination)}>
          <strong>{row.guest_name || row.confirmation_number || row.id}</strong>
          <small>{row.room_number && `Room ${row.room_number} · `}{issues[0]}</small>
        </button>)}
    </div>
    {entries.length > 1 && <button type="button" className="btn btn-soft" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? "Show less" : `Show all ${entries.length}`}</button>}
  </aside>;
}

export default function BoardReservationTabs(props: ListProps) {
  const { reservations, daily, today, rooms, blockedRoomIds, canOperate, serverPage, onOpen, updating, filtered, onClear, onSearchAll } = props;
  const { checks, pending } = useArrivalChecks(props);
  const describe = (row: RackReservation) => bookingState(row, today, rooms, blockedRoomIds, canOperate, checks[row.id], pending.has(row.id));
  const flagged = daily.map(describe).filter(entry => entry.flag !== null)
    .sort((a, b) => a.flag! - b.flag! || a.row.check_in.localeCompare(b.row.check_in));
  const { page, total, onChange } = serverPage;
  const start = (page - 1) * 10;
  const pagination = <TablePagination page={page} total={total} pageCount={Math.max(1, Math.ceil(total / 10))}
    start={total ? start + 1 : 0} end={start + reservations.length} onPageChange={onChange} noun={total === 1 ? "booking" : "bookings"} />;
  return <div className="booking-results" aria-busy={updating}>
    {props.split ? flagged.length > 0 && <details className="stay-flags">
      <summary><CircleAlert size={16} aria-hidden="true" /> Needs attention <b>{flagged.length}</b><span>Today &amp; overdue</span></summary>
      <div>{flagged.map(({ row, task, issues }) => <button key={row.id} type="button" onClick={() => onOpen(row, task.destination)}>
        <strong>{row.guest_name || row.confirmation_number || row.id}</strong> {issues[0]} <ChevronRight size={16} />
      </button>)}</div>
    </details> : <BookingAttention entries={flagged} onOpen={onOpen} />}
    <section className="stay-results" aria-label="Bookings">
      {reservations.length === 0 ? <div className="booking-empty">
        <HavenEmptyState icon={<CalendarDays size={22} />} title="No bookings match"
          body={props.localDay ? "Try another queue or search all dates." : onSearchAll ? "Only the selected dates were searched." : filtered ? "Clear the filters or try a different guest or reference." : "Choose another date range or search the full history."} />
        {onSearchAll && <button type="button" className="btn btn-accent" onClick={onSearchAll}>Search full history</button>}
        {filtered && <button type="button" className="btn btn-soft" onClick={onClear}>Clear search and filters</button>}
      </div> :
      <ReservationDesk showRoom={props.showRoom} entries={reservations.map(describe)} today={today} canOperate={canOperate} onOpen={onOpen}
        desk={props.desk} updating={updating} paging={total > 10 && !props.localDay && pagination} />}
    </section>
    {updating && <span className="booking-sr" role="status">Updating bookings…</span>}
  </div>;
}
