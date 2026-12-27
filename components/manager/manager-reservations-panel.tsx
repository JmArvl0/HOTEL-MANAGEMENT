"use client";

import { useMemo, useState } from "react";
import { CalendarCheck, List, QrCode, Search } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { FocusHeading, FocusTag, type FocusTone } from "@/components/ui/staff-focus";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { byAttentionThenStay, needsAttention, reservationProblems, type AttentionRow } from "@/lib/manager-attention";
import type { RecordItem } from "@/lib/types";
import "./manager-reservations.css";

/**
 * MANAGER RESERVATIONS: what is wrong, and who fixes it.
 *
 * Problems are derived by lib/manager-attention from server-authorized data.
 * Nothing here changes a reservation. Each action opens the workflow that
 * already owns the fix: a Front Desk handover note, the room's cleaning task,
 * or the Manager's own approval.
 */

const peso = (value: unknown) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 }).format(Number(value || 0));
const plain = (value: unknown) => String(value ?? "").replaceAll("_", " ");
const monthDay = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("en-PH", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const asDate = (value: unknown) => new Date(`${String(value ?? "").slice(0, 10)}T00:00:00Z`);
const day = (value: unknown) => Number.isFinite(asDate(value).getTime()) ? monthDay.format(asDate(value)) : "Date unavailable";
const nights = (row: AttentionRow) => Math.max(0, Math.round((asDate(row.check_out).getTime() - asDate(row.check_in).getTime()) / 86400000) || 0);
const stay = (row: AttentionRow) => `${day(row.check_in)} to ${day(row.check_out)}, ${nights(row)}\u00a0night${nights(row) === 1 ? "" : "s"}`;

type Queue = "attention" | "arrivals" | "departures" | "in_house" | "upcoming" | "closed" | "all";
const CLOSED = ["checked_out", "cancelled", "no_show"];
// Hotel dates compare as ISO strings. Today is the hotel's day (Asia/Manila), never the browser's.
const QUEUES: { value: Queue; label: string; has: (row: AttentionRow, today: string) => boolean }[] = [
  { value: "attention", label: "Needs attention", has: needsAttention },
  { value: "arrivals", label: "Arriving today", has: (row, today) => String(row.check_in) === today && ["confirmed", "checked_in"].includes(String(row.status)) },
  { value: "departures", label: "Leaving today", has: (row, today) => String(row.check_out) === today && ["confirmed", "checked_in"].includes(String(row.status)) },
  { value: "in_house", label: "In house", has: row => row.status === "checked_in" },
  { value: "upcoming", label: "Upcoming", has: (row, today) => String(row.check_in) > today && ["pending", "confirmed"].includes(String(row.status)) },
  { value: "closed", label: "Closed", has: row => CLOSED.includes(String(row.status)) },
  { value: "all", label: "All", has: () => true },
];
const STATUS: Record<string, string> = { pending: "Not confirmed yet", confirmed: "Confirmed", checked_in: "In house", checked_out: "Checked out", cancelled: "Cancelled", no_show: "No-show" };

type Owner = "front_desk" | "housekeeping" | "guest_requests" | "transportation" | null;
/** The problem in one plain sentence, and the team that can fix it. */
const PROBLEMS: Record<string, { owner: Owner; says: (row: AttentionRow) => string }> = {
  overdue_checkout: { owner: "front_desk", says: row => `Was due to leave on ${day(row.check_out)} and has not checked out.` },
  room_needs_replacing: { owner: "front_desk", says: row => `Maintenance blocked Room ${row.room_number}. The guest needs another room.` },
  room_unavailable: { owner: "front_desk", says: row => `Room ${row.room_number} is switched off. The guest needs another room.` },
  awaiting_inspection: { owner: "housekeeping", says: row => `Arrives today. Room ${row.room_number} is cleaned but not inspected.` },
  room_not_ready: { owner: "housekeeping", says: row => `Arrives today. Room ${row.room_number} is not ready yet.` },
  arrival_unresolved: { owner: "front_desk", says: row => `Was due on ${day(row.check_in)} and has not checked in. Possible no-show.` },
  pending_arrival_overdue: { owner: "front_desk", says: row => `Was due on ${day(row.check_in)} but never paid.` },
  manager_review: { owner: null, says: row => `Waiting for your decision: ${plain(row.pending_approval_type)}.` },
  room_assignment_pending: { owner: "front_desk", says: () => "Arrives today and has no room yet." },
  refund_pending: { owner: null, says: () => "A refund for this booking is not finished." },
  transportation_pending: { owner: "transportation", says: () => "Asked for a ride that nobody has reviewed." },
  escalated_request: { owner: "guest_requests", says: () => "A guest request was escalated." },
};
const OPENS = {
  housekeeping: { section: "housekeeping_tasks", label: "Open cleaning task" },
  guest_requests: { section: "guest_requests", label: "Open guest requests" },
  transportation: { section: "transportation", label: "Open transportation" },
} as const;
type WorkSection = (typeof OPENS)[keyof typeof OPENS]["section"];

type Props = {
  items: RecordItem[];
  search: string;
  setSearch: (value: string) => void;
  viewReservation: (item: RecordItem) => void;
  onReviewException: (item: RecordItem) => void;
  onScan: (() => void) | null;
  onOpenBookings?: () => void;
  /** Starts a Front Desk handover note about this booking. The Manager still picks the person and sends it. */
  onTellFrontDesk?: (item: RecordItem, note: string) => void;
  onOpenWork?: (section: WorkSection, search?: string) => void;
  canOpen?: (section: WorkSection) => boolean;
};

function Row({ row, today, open, onToggle, viewReservation, onReviewException, onTellFrontDesk, onOpenWork, canOpen }: {
  row: AttentionRow; today: string; open: boolean; onToggle: () => void;
} & Pick<Props, "viewReservation" | "onReviewException" | "onTellFrontDesk" | "onOpenWork" | "canOpen">) {
  const problems = reservationProblems(row, today);
  const says = problems.map(problem => PROBLEMS[problem.key]?.says(row) ?? problem.label);
  const owner = problems.map(problem => PROBLEMS[problem.key]?.owner).find(Boolean) ?? null;
  const work = owner && owner !== "front_desk" ? OPENS[owner] : null;
  const balance = row.folio_balance == null ? NaN : Number(row.folio_balance);
  const tone: FocusTone = problems[0]?.severity ?? (row.status === "checked_in" ? "ok" : "plain");
  return <article className="rv-row">
    <button type="button" className="rv-open" aria-expanded={open} aria-controls={`rv-${row.id}`} onClick={onToggle}>
      <span className="rv-room">{String(row.room_number || "—")}<small>{row.room_number ? "Room" : "No room"}</small></span>
      <span className="rv-lead"><strong>{String(row.guest_name || "Guest")}</strong><span>{says[0] ?? `${plain(row.room_type)}, ${stay(row)}`}</span></span>
      <FocusTag tone={tone}>{problems[0]?.label ?? STATUS[String(row.status)] ?? plain(row.status)}</FocusTag>
    </button>
    {open && <div className="rv-more" id={`rv-${row.id}`}>
      <dl className="sf-facts">
        <div><dt>Booking</dt><dd>{String(row.confirmation_number || row.id)}</dd></div>
        <div><dt>Stay</dt><dd>{stay(row)}</dd></div>
        <div><dt>Room type</dt><dd>{plain(row.room_type) || "Not set"}</dd></div>
        <div><dt>Total</dt><dd>{peso(row.total)}</dd></div>
        <div><dt>Still to pay</dt><dd>{Number.isFinite(balance) ? balance > 0 ? peso(balance) : "Nothing" : "Unavailable"}</dd></div>
        <div><dt>Booked through</dt><dd>{plain(row.source || "Direct")}</dd></div>
      </dl>
      {says.length > 1 && <ul aria-label="Other problems">{says.slice(1).map(text => <li key={text}>Also: {text}</li>)}</ul>}
      <div className="si-actions">
        {row.pending_approval_type && <button type="button" className="si-button primary" onClick={() => onReviewException(row)}>Review request</button>}
        {owner === "front_desk" && onTellFrontDesk && <button type="button" className={`si-button${row.pending_approval_type ? "" : " primary"}`}
          onClick={() => onTellFrontDesk(row, `${row.guest_name || "Guest"}: ${says.join(" ")}`)}>Tell Front Desk</button>}
        {work && onOpenWork && canOpen?.(work.section) && <button type="button" className={`si-button${row.pending_approval_type ? "" : " primary"}`}
          onClick={() => onOpenWork(work.section, owner === "housekeeping" ? String(row.room_number) : undefined)}>{work.label}</button>}
        <button type="button" className="si-button" onClick={() => viewReservation(row)}>Open reservation</button>
      </div>
    </div>}
  </article>;
}

export function ManagerReservationsPanel({ items, search, setSearch, onScan, onOpenBookings, ...actions }: Props) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const [picked, setPicked] = useState<Queue | null>(null);
  const [openId, setOpenId] = useState("");
  // Worst first, then by date. Finished stays go last.
  const rows = useMemo(() => {
    const closed = (row: AttentionRow) => Number(CLOSED.includes(String(row.status)));
    const worst = byAttentionThenStay(today);
    return [...items as AttentionRow[]].sort((a, b) => closed(a) - closed(b) || worst(a, b));
  }, [items, today]);
  const counts = useMemo(() => Object.fromEntries(QUEUES.map(({ value, has }) => [value, rows.filter(row => has(row, today)).length])) as Record<Queue, number>, [rows, today]);
  // Open on the problems. A search looks through every stay, and a quiet day shows them all.
  const queue = picked ?? (counts.attention && !search ? "attention" : "all");
  const visible = useMemo(() => rows.filter(row => QUEUES.find(item => item.value === queue)!.has(row, today)), [rows, queue, today]);
  const page = useTablePagination(visible);
  const calm = counts.all - counts.closed - counts.attention;
  const choose = (value: Queue) => { setPicked(value); page.setPage(1); setOpenId(""); };

  return <div className="si-workspace si-large rv-workspace">
    <FocusHeading title={!counts.attention ? "Every stay is on track" : counts.attention === 1 ? "1 stay needs attention" : `${counts.attention} stays need attention`}
      text={`${longDay.format(asDate(today))}.${counts.attention && calm > 0 ? ` The other ${calm} ${calm === 1 ? "is" : "are"} on track.` : ""}`}>
      {onOpenBookings && <button type="button" className="si-button" onClick={onOpenBookings}><List size={18} aria-hidden="true" />Desk and calendar</button>}
      {onScan && <button type="button" className="si-button" onClick={onScan}><QrCode size={18} aria-hidden="true" />Scan QR</button>}
    </FocusHeading>
    <div className="rv-tools"><HavenSearchInput value={search} onValueChange={value => { setSearch(value); page.setPage(1); }} label="Search reservations" placeholder="Guest, room or booking" /></div>
    <SlidingRail active={queue} role="group" aria-label="Which stays">
      {QUEUES.map(({ value, label }) => <button type="button" key={value} aria-pressed={queue === value} onClick={() => choose(value)}>
        {label} <b>{counts[value]}</b>
      </button>)}
    </SlidingRail>
    <section className="si-box rv-list" aria-label="Reservations">
      {page.rows.map(row => <Row key={row.id} row={row} today={today} open={openId === row.id} onToggle={() => setOpenId(openId === row.id ? "" : row.id)} {...actions} />)}
      {visible.length === 0 && <div className="si-empty">
        <h3>{queue === "attention" ? <CalendarCheck size={20} aria-hidden="true" /> : <Search size={20} aria-hidden="true" />}{queue === "attention" ? "No stay needs attention" : "No stays here"}</h3>
        <p>{search ? "Clear the search or choose All." : "Choose another tab to see the other stays."}</p>
        {(search || queue !== "all") && <button type="button" className="si-button" onClick={() => { setSearch(""); choose("all"); }}>Show all stays</button>}
      </div>}
      {page.pageCount > 1 && <TablePagination {...page} onPageChange={value => { page.setPage(value); setOpenId(""); }} noun="reservations" />}
    </section>
  </div>;
}
