"use client";

import { useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight, CircleAlert, MoreHorizontal, RefreshCw, Search, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useHotelResource } from "@/components/manager/hotel-operations-client";
import { hotelToday } from "@/lib/booking";
import type { BookingPageRow } from "@/lib/front-office-booking-fallback";
import { deskMoney, folioAmount } from "./desk-finance";
import "./stay-queue.css";

type Stay = BookingPageRow & { folio_balance?: number | string | null };
type Mode = "arrival" | "departure";
type QueueProps = {
  mode: Mode;
  currentId: string;
  disabled?: boolean;
  onSelect: (id: string, name: string) => Promise<boolean>;
};

// The board is a navigation aid. The selected stay rechecks eligibility and amounts.
function issue(row: Stay, arrival: boolean, today: string) {
  if (!arrival && row.check_out < today) return "Past checkout";
  if (arrival && row.check_in < today) return "Past arrival date";
  if (arrival && row.identity_status !== "verified") return "Check ID";
  const balance = folioAmount(row.folio_balance);
  if (balance === null) return "Check balance";
  if (balance > 0) return deskMoney(balance) + " due";
  if (arrival && !row.room_id) return "Choose room";
  return null;
}

export function StayQueue(props: QueueProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = props.mode === "arrival" ? "Arrivals" : "Departures";
  return <>
    <button type="button" className="sq-trigger" ref={trigger} disabled={props.disabled}
      onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={"Search " + title.toLowerCase()}>
      <Search size={17} aria-hidden="true" /><span>{title}</span>
    </button>
    {open && <GuestList {...props} title={title} close={() => setOpen(false)} trigger={trigger} />}
  </>;
}

function GuestList({ mode, currentId, onSelect, title, close, trigger }: QueueProps & {
  title: string; close: () => void; trigger: React.RefObject<HTMLButtonElement | null>;
}) {
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [attention, setAttention] = useState(false);
  const [pending, setPending] = useState("");
  const [failed, setFailed] = useState(false);
  const { data, loading, error, refresh } = useHotelResource<{ daily: Stay[] }>("/api/staff/bookings?scope=board");
  const today = hotelToday();
  const arrival = mode === "arrival";
  const date = arrival ? "check_in" : "check_out";
  const valid = Array.isArray(data?.daily);
  const needle = query.trim().toLowerCase();
  const stays = (valid ? data!.daily : [])
    .filter(row => row.status === (arrival ? "confirmed" : "checked_in") && row[date]?.slice(0, 10) <= today)
    .filter(row => [row.guest_name, row.room_number, row.confirmation_number, row.id].some(value => value?.toLowerCase().includes(needle)))
    .map(row => ({ row, reason: issue(row, arrival, today) }))
    .filter(item => !attention || item.reason)
    .sort((a, b) => a.row[date].localeCompare(b.row[date]) || (a.row.guest_name || "").localeCompare(b.row.guest_name || ""));

  async function pick(row: Stay) {
    if (pending) return;
    if (row.id === currentId) return close();
    setPending(row.id);
    setFailed(false);
    try {
      if (await onSelect(row.id, row.guest_name || "Guest")) return close();
    } catch {
      // Keep the previous booking selected if its replacement could not load.
    }
    setFailed(true);
    setPending("");
  }

  return <Modal isOpen title={title} description="Today and overdue" className="sq-dialog" size="md"
    confirmDiscard={false} onClose={() => { if (!pending) close(); }} initialFocusRef={search} returnFocusRef={trigger}>
    <div className="sq-head">
      <div className="sq-find">
        <Search size={18} aria-hidden="true" />
        <input type="search" ref={search} value={query} aria-label="Guest, room or reference"
          placeholder="Guest, room or reference" disabled={!!pending} onChange={event => setQuery(event.target.value)} />
        {query && <button type="button" aria-label="Clear search" disabled={!!pending} onClick={() => { setQuery(""); search.current?.focus(); }}><X size={16}/></button>}
      </div>
      <button type="button" className="sq-filter" disabled={!!pending} aria-pressed={attention}
        onClick={() => setAttention(!attention)}>{attention && <Check size={15}/>}Needs attention</button>
    </div>
    {failed && <p role="alert">Couldn’t open that stay. Select it again to retry.</p>}
    {loading ? <p role="status">Loading stays…</p> : error || !valid ?
      <div role="alert" className="sq-empty">Couldn’t load the queue.
        <button type="button" className="btn btn-soft" onClick={() => void refresh()}><RefreshCw size={16} />Retry</button>
      </div> : !stays.length ? <div className="sq-empty" role="status">
        {query || attention ? <>No matching stays.<button type="button" className="btn btn-soft"
          onClick={() => { setQuery(""); setAttention(false); search.current?.focus(); }}>Clear filters</button></> : "No stays due."}
      </div> :
      <div className="sq-results" aria-busy={!!pending}>
        {stays.map(({ row, reason }) => <button type="button" key={row.id} onClick={() => void pick(row)}
          aria-current={currentId === row.id || undefined} disabled={!!pending}>
          <span className="sq-avatar" aria-hidden="true">{(row.guest_name || "Guest").trim().split(/\s+/).slice(0, 2).map(n => n[0]).join("")}</span>
          <span className="sq-guest">{row.guest_name || "Guest"}<small data-issue={!!reason}>
            {reason && <CircleAlert size={14} aria-hidden="true" />}{pending === row.id ? "Opening…" : reason ?? (arrival ? "Room assigned" : "No balance due")}</small></span>
          <span className="sq-room">{row.room_number ? "Room " + row.room_number : row.room_type}<small>{row.confirmation_number}</small></span>
          {currentId === row.id ? <Check size={18} aria-label="Current stay" /> : <ChevronRight size={17} aria-hidden="true" />}
        </button>)}
      </div>}
  </Modal>;
}

export function StayTools({ disabled, children }: { disabled?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <>
    <button ref={trigger} type="button" disabled={disabled} className="sq-trigger" aria-label="Reservation tools"
      aria-haspopup="dialog" onClick={() => setOpen(true)}><MoreHorizontal size={18} aria-hidden="true"/><span>Tools</span></button>
    {open && <Modal isOpen size="sm" title="Reservation tools" className="sq-dialog" returnFocusRef={trigger} onClose={() => setOpen(false)}>
      <div className="sq-tools" onClick={event => { if ((event.target as HTMLElement).closest("button")) setOpen(false); }}>{children}</div>
    </Modal>}
  </>;
}
