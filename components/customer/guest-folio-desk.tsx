"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronRight, CreditCard, List, ReceiptText } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import type { FolioPaymentState, ReservationCategory } from "@/lib/customer";

type Stay = {
  id: string;
  group: ReservationCategory;
  title: string;
  dates: string;
  reference: string;
  amount: string | null;
  state: FolioPaymentState | "credit";
  status: string;
  thumbnail: ReactNode;
  detail: ReactNode;
};
const groups = [
  ["current", "Current stay"], ["upcoming", "Upcoming"], ["past", "Past stays"], ["cancelled", "Cancelled or missed"],
] as const;

// The server sends only the directory labels and rendered details for this page.
// No raw payment records, policy snapshots or internal invoice fields are needed here.
export function GuestFolioDesk({ stays }: { stays: Stay[] }) {
  const [selection, setSelection] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const detail = useRef<HTMLDivElement>(null);
  const directory = useRef<HTMLDivElement>(null);
  const detailId = useId();
  const ordered = groups.flatMap(([key]) => stays.filter(stay => stay.group === key));
  const selected = ordered.find(stay => stay.id === selection) ?? ordered[0];
  if (!selected) return null;
  if (stays.length === 1) return selected.detail;

  function inspect(id: string, keyboard: boolean) {
    setSelection(id);
    setOpen(true);
    requestAnimationFrame(() => {
      const compact = directory.current && getComputedStyle(directory.current).display === "none";
      if (compact || keyboard) {
        detail.current?.focus({ preventScroll: true });
        detail.current?.scrollIntoView?.({ block: compact ? "start" : "nearest" });
      }
    });
  }
  function back() {
    setOpen(false);
    requestAnimationFrame(() => directory.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus());
  }
  return (
    <div className="guest-desk" data-open={open && selection === selected.id}>
      <div className="guest-desk-list" aria-label="Stays" role="group" ref={directory}>
        {groups.map(([key, label]) => {
          const records = ordered.filter(stay => stay.group === key);
          if (!records.length) return null;
          return <section key={key}>
            <h2>{label}</h2>
            {records.map(stay => (
              <button key={stay.id} type="button" className="guest-desk-stay" aria-controls={detailId}
                aria-pressed={selected.id === stay.id} onClick={event => inspect(stay.id, event.detail === 0)}>
                {stay.thumbnail}
                <span><b>{stay.title}</b><small>{stay.dates}</small>
                  <small className={records.some(item => item.id !== stay.id && item.title === stay.title && item.dates === stay.dates) ? "" : "guest-bill-sr"}>{stay.reference}</small>
                </span>
                <span data-state={stay.state}><b>{stay.amount}</b><small>{stay.status}</small></span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            ))}
          </section>;
        })}
      </div>
      <div className="guest-desk-detail" id={detailId} ref={detail} tabIndex={-1} role="region"
        aria-label={selected.title + " · " + selected.dates}
        onKeyDown={event => {
          if (event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) back();
        }}>
        <button className="guest-desk-back" type="button" onClick={back}><ArrowLeft size={16} aria-hidden="true" />Back to stays</button>
        {selected.detail}
      </div>
    </div>
  );
}

type Entry = { key: string; payment?: boolean; receipt?: boolean; row: ReactNode };
const views = [
  ["entries", "Activity", List], ["payments", "Payments", CreditCard], ["receipts", "Receipts", ReceiptText],
] as const;

export function GuestActivity({ entries }: { entries: Entry[] }) {
  const [view, setView] = useState<typeof views[number][0]>("entries");
  const visible = entries.filter(entry => view === "entries" || (view === "payments" ? entry.payment : entry.receipt));
  return (
    <div className="guest-activity">
      <SlidingRail active={view} role="group" aria-label="Folio sections">
        {views.map(([key, name, Icon]) => (
          <button type="button" key={key} aria-pressed={key === view} onClick={() => setView(key)}>
            <Icon aria-hidden="true" size={16}/>{name}
          </button>
        ))}
      </SlidingRail>
      {visible.length ? (
        <ol>{visible.map(entry => <li key={entry.key}>{entry.row}</li>)}</ol>
      ) : <p role="status">{view === "receipts" ? "Receipts appear after payment verification." :
          view === "payments" ? "No payments recorded." : "No activity yet."}</p>}
    </div>
  );
}
