"use client";

import { useState, type ReactNode } from "react";
import { CalendarDays, CalendarClock, History, KeyRound, List, LogIn, LogOut, SlidersHorizontal, X } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { HavenSearchInput } from "@/components/ui";
import { HavenSelect } from "@/components/ui/haven-select";
import { bookingFilters, type BookingFilters } from "@/lib/booking-filters";
import type { ReservationQueue } from "@/lib/reservation-workspace";

type Field = keyof BookingFilters;
type Filter = { key: Field; name: string; choices: string[] };
const names: Record<string, string> = {
  deposit: "Deposit paid", partial: "Partial payment", partial_refund: "Partial refund",
  ready: "Ready for check-in", blocked: "Arrival blocked", due: "Amount due", clear: "Zero balance",
  credit: "Credit", unknown: "Balance unavailable",
};
const label = (value: string) => names[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
const options = bookingFilters.shape;

const queues = [
  ["today", "Today", CalendarDays], ["arrivals", "Arrivals", LogIn], ["departures", "Departures", LogOut],
  ["in_house", "In-house", KeyRound], ["upcoming", "Upcoming", CalendarClock], ["closed", "Closed", History], ["all", "All", List],
] as const;
type Props = {
  summary?: ReactNode;
  todayActive?: boolean; todayCount?: number;
  query: string; onSearch: (value: string) => void; autoFocus: boolean;
  filters: BookingFilters; onFilters: (next: BookingFilters) => void; roomTypes: string[];
  tab: ReservationQueue; onQueue: (next: string) => void; canOperate: boolean;
  counts: Partial<Record<ReservationQueue, number>>;
  scope: string; onScope: (value: string) => void; daily: boolean; range: ReactNode; note: string;
  closed: string; onClosed: (value: string) => void; onReset: () => void;
};

export default function BookingToolbar({ summary, todayActive, todayCount, query, onSearch, filters, onFilters, roomTypes, autoFocus,
  tab, onQueue, canOperate, counts, scope, onScope, daily, range, note, closed, onClosed, onReset }: Props) {
  const [expanded, setExpanded] = useState(false);
  const fields: Filter[] = [
    { key: "payment", name: "Payment", choices: options.payment.unwrap().options },
    { key: "roomType", name: "Room type", choices: roomTypes },
    { key: "assignment", name: "Assignment", choices: options.assignment.unwrap().options },
    { key: "source", name: "Booking source", choices: options.source.unwrap().options },
    { key: "balance", name: "Folio balance", choices: options.balance.unwrap().options },
  ];
  if (canOperate) fields.push({ key: "readiness", name: "Arrival readiness", choices: options.readiness.unwrap().options });
  const active = fields.filter(({ key }) => filters[key]);
  function update(key: Field, value: string) {
    const next = { ...filters };
    if (value) Object.assign(next, { [key]: value });
    else delete next[key];
    onFilters(next);
  }

  return <div className="booking-tools" role="search" aria-label="Booking search and filters">
    <HavenSearchInput label="Search bookings" value={query} onValueChange={onSearch} autoFocus={autoFocus}
      placeholder="Guest, room or reference" debounceMs={160} />
    <div className="booking-range" data-expanded={expanded}>
      {!daily && <HavenSelect ariaLabel="Booking date scope" value={scope} onChange={onScope}
        options={[{ value: "window", label: "Selected window" }, { value: "history", label: "Full history · all dates" }]} />}
      {!daily && scope === "window" && range}
      {tab === "closed" && <HavenSelect ariaLabel="Closed booking outcome" value={closed} onChange={onClosed}
        options={[{ value: "all", label: "All closed outcomes" }, { value: "checked_out", label: "Completed" },
          { value: "cancelled", label: "Cancelled" }, { value: "no_show", label: "No-show" }]} />}
    </div>
    <button type="button" className="btn btn-soft booking-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <SlidersHorizontal size={15} aria-hidden="true" /> Filters{active.length > 0 && <b>{active.length}</b>}
    </button>
    {summary}
    {expanded && <div className="booking-refine">
      {fields.map(({ key, name, choices }) => <div key={key}><span>{name}</span>
        <HavenSelect ariaLabel={name} value={filters[key] || ""} onChange={value => update(key, value)}
          options={[{ value: "", label: "Any" }, ...choices.map(value => ({ value, label: key === "roomType" ? value : label(value) }))]} />
      </div>)}
    </div>}
    <div className="booking-queues">
      <SlidingRail active={todayActive ? "today" : tab} role="group" aria-label="Booking queue">
        {queues.map(([value, title, Icon]) => {
          if (value === "today" && todayActive === undefined) return null;
          const count = value === "today" ? todayCount : counts[value];
          return <button key={value} type="button" aria-label={count == null ? title : title + " " + count} aria-pressed={value === (todayActive ? "today" : tab)}
            onClick={() => onQueue(value)}><Icon size={16} aria-hidden="true" />{title}
            <b aria-hidden="true">{count}</b>
          </button>;
        })}
      </SlidingRail>
      {note && <span className="booking-period">{note}</span>}
    </div>
    {(active.length > 0 || query.trim() || !daily && scope === "history") && <div className="booking-chips">
      {active.map(({ key, name }) => <button key={key} type="button" onClick={() => update(key, "")}
        aria-label={`Remove ${name} filter`}>{name} · {key === "roomType" ? filters[key] : label(filters[key]!)}<X aria-hidden="true" size={13} /></button>)}
      <button type="button" onClick={onReset}>Clear filters</button>
    </div>}
  </div>;
}
