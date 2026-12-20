"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Check, Copy, MoreHorizontal, X } from "lucide-react";
import { TablePagination } from "@/components/ui/table-pagination";
import { HavenEmptyState } from "@/components/ui";
import { bookingPayment, bookingState, stayLabel, type BookingDestination } from "@/lib/booking-presentation";
import { type ReservationQueue } from "@/lib/reservation-workspace";
import type { RackReservation, RackRoom } from "@/lib/room-rack";
import type { Readiness } from "@/lib/hotel-operations";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { RoomPopover } from "./room-presentation";
import "./booking-list.css";

export type BoardTab = ReservationQueue;
type Entry = ReturnType<typeof bookingState>;
type Open = (row: RackReservation, destination: BookingDestination) => void;
type Page = { page: number; total: number; onChange: (page: number) => void };
type Assessments = Record<string, Readiness>;
type ListProps = {
  reservations: RackReservation[]; daily: RackReservation[]; today: string; onOpen: Open;
  canOperate: boolean; showRoom: boolean; rooms: RackRoom[]; blockedRoomIds: Set<string>; serverPage: Page;
  resultKey: string; assessments?: Assessments; updating: boolean; filtered: boolean; onClear: () => void;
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

function BookingReference({ code }: { code: string }) {
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timeout = window.setTimeout(() => setFeedback(""), 2200);
    return () => clearTimeout(timeout);
  }, [feedback]);
  async function copy() {
    try { await navigator.clipboard.writeText(code); setFeedback("Copied"); }
    catch { setFeedback("Select the reference to copy"); }
  }
  return <div className="booking-reference">
    <span>{code}</span>
    <button type="button" aria-label={`Copy reference ${code}`} onClick={copy} title="Copy reference">
      {feedback === "Copied" ? <Check size={14} /> : <Copy size={13} />}
    </button>
    <span role="status">{feedback}</span>
  </div>;
}

function BookingRow({ entry, onOpen, canOperate, showRoom }: { entry: Entry; onOpen: Open; canOperate: boolean; showRoom: boolean }) {
  const { row, task, issues, note, inHouse, due, overdue } = entry;
  const [popup, setPopup] = useState<{ anchor: HTMLButtonElement; kind: "actions" | "issues" } | null>(null);
  const guest = row.guest_name || "Guest";
  const ref = row.confirmation_number || row.id;
  const payment = bookingPayment(row);
  const closed = ["checked_out", "no_show", "cancelled"].includes(row.status);
  const status = ({ checked_in: "In-house", checked_out: "Checked out", no_show: "No Show", cancelled: "Cancelled",
    pending: "Pending", confirmed: "Confirmed" } as Record<string, string>)[row.status] ?? row.status;
  const tone = closed ? "muted" : inHouse ? "info" : row.status === "confirmed" ? "success" : "warning";
  const more = entry.checking ? [] : issues.filter(issue => issue !== note);
  const actions: { label: string; destination: BookingDestination }[] = [{ label: "View booking", destination: "booking" }];
  if (canOperate) actions.push({ label: "View folio", destination: "folio" });
  if (canOperate && inHouse) actions.push({ label: "Review checkout", destination: "checkout" });
  const secondary = actions.filter(action => action.destination !== task.destination);
  function open(destination: BookingDestination) {
    popup?.anchor.focus({ preventScroll: true });
    setPopup(null);
    onOpen(row, destination);
  }
  return <tr>
    <td className="booking-identity">
      <button className="booking-name" type="button" onClick={() => open("booking")} title="View booking">{guest}</button>
      <BookingReference code={ref} />
    </td>
    <td className="booking-stay">
      {showRoom ? <><strong>{row.room_number ? `Room ${row.room_number}` : "Not assigned"}</strong>
        <span> · {row.room_type}</span></> : <strong>{row.room_type}</strong>}
      <small>{stayLabel(row)}</small>
    </td>
    <td className="booking-payment" data-tone={payment.tone}>
      <strong>{payment.title}</strong>
      <small className={payment.title === "Settled" ? "booking-sr" : undefined}>{payment.note}</small>
    </td>
    <td className="booking-readiness">
      <span className="booking-status" data-tone={tone}>{status}</span>
      {showRoom && note && <div className="booking-reason" data-tone={entry.checking ? "muted" : overdue ? "danger" : due || issues.length ? "warning" : task.priority ? "success" : "muted"}>
        <span>{note}</span>
        {more.length > 0 && <button type="button" aria-haspopup="dialog" aria-expanded={popup?.kind === "issues"}
          aria-label={`Show all requirements for ${guest}`} onClick={e => setPopup(popup?.kind === "issues" ? null : { kind: "issues", anchor: e.currentTarget })}>+{more.length}</button>}
      </div>}
    </td>
    <td className="booking-next-action">
      <div className="booking-buttons">
        <button className="booking-primary" type="button" data-priority={!!task.priority} onClick={() => open(task.destination)}>{task.label}</button>
        {secondary.length > 0 && <button className="booking-more" type="button" aria-label={`More actions for ${guest} · ${ref}`}
          aria-haspopup="dialog" aria-expanded={popup?.kind === "actions"}
          onClick={e => setPopup(popup?.kind === "actions" ? null : { kind: "actions", anchor: e.currentTarget })}><MoreHorizontal size={18} /></button>}
      </div>
      {popup && <RoomPopover anchor={popup.anchor} label={`${popup.kind === "issues" ? "Requirements" : "Actions"} for ${guest}`} onClose={() => setPopup(null)}>
        <strong>{guest}</strong>
        {popup.kind === "actions" ? secondary.map(action => <button key={action.destination} type="button"
          onClick={() => open(action.destination)}>{action.label}</button>) : <>
          <ul className="booking-requirements">{issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul>
          <button type="button" onClick={() => open(task.destination)}>{task.label}</button>
          <button type="button" onClick={() => { popup.anchor.focus(); setPopup(null); }}><X size={14} /> Close</button>
        </>}
      </RoomPopover>}
    </td>
  </tr>;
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
  const { reservations, daily, today, rooms, blockedRoomIds, canOperate, serverPage, onOpen, updating, filtered, onClear } = props;
  const { checks, pending } = useArrivalChecks(props);
  const describe = (row: RackReservation) => bookingState(row, today, rooms, blockedRoomIds, canOperate, checks[row.id], pending.has(row.id));
  const flagged = daily.map(describe).filter(entry => entry.flag !== null)
    .sort((a, b) => a.flag! - b.flag! || a.row.check_in.localeCompare(b.row.check_in));
  const { page, total, onChange } = serverPage;
  const start = (page - 1) * 10;
  return <div className="booking-results" aria-busy={updating}>
    <BookingAttention entries={flagged} onOpen={onOpen} />
    <section key={props.resultKey} className="booking-ledger" aria-label="Bookings" inert={updating}>
      {reservations.length === 0 ? <div className="booking-empty">
        <HavenEmptyState icon={<CalendarDays size={22} />} title="No bookings match"
          body={filtered ? "Clear the filters or try a different guest or reference." : "Choose another date range or search the full history."} />
        {filtered && <button type="button" className="btn btn-soft" onClick={onClear}>Clear search and filters</button>}
      </div> :
      <div className="booking-scroll">
        <table className="booking-table" role="table" aria-label="Booking list">
          <thead><tr><th scope="col">Guest &amp; reference</th><th scope="col">Room &amp; stay</th>
            <th scope="col">Payment</th><th scope="col">Status &amp; readiness</th><th scope="col">Next action</th></tr></thead>
          <tbody>{reservations.map(row => <BookingRow key={row.id} entry={describe(row)} onOpen={onOpen} canOperate={canOperate} showRoom={props.showRoom} />)}</tbody>
        </table>
      </div>}
      <TablePagination page={page} total={total} pageCount={Math.max(1, Math.ceil(total / 10))}
        start={total ? start + 1 : 0} end={start + reservations.length} onPageChange={onChange} noun={total === 1 ? "booking" : "bookings"} />
    </section>
    {updating && <span className="booking-sr" role="status">Updating bookings…</span>}
  </div>;
}
