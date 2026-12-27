"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowUpDown, BedDouble, CalendarClock, CalendarDays, CheckCircle2, ChevronRight, CircleAlert, Clock, Coins, DoorOpen, History, Rows3, Search } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { BillingOverview } from "./billing-overview";
import type { FolioWhen } from "@/lib/folios";
import css from "./billing-desk.module.css";

export type BillRow = {
  id: string; guest: string; room: string | null; roomType?: string | null;
  reservationId: string; confirmation?: string | null; when: FolioWhen;
  due: number | null; credit: number | null; date?: string;
  closed?: boolean; missed?: boolean; overstay?: boolean; corrected?: boolean;
};
const groups = { today: "Leaves today", left: "Already left", tomorrow: "Leaves tomorrow", later: "Staying longer", upcoming: "Not arrived", closed: "Cancelled or no-show" };
const states = {
  due: ["Balance due", Clock], review: ["Unavailable", CircleAlert], credit: ["Guest credit", Coins],
  settled: ["Settled", CheckCircle2], upcoming: ["Not arrived", CalendarClock], closed: ["Closed", History],
} as const;
const filters = { all: ["All", Rows3], ...states, corrected: ["Corrected", History] } as const;
type Filter = keyof typeof filters;
const php = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
export const asMoney = (amount: number) => php.format(amount);
const compact = (n: number) => asMoney(n).replace(/\.00$/, "");

export function billState(row: BillRow): keyof typeof states {
  if (row.due == null || row.credit == null) return "review";
  if (row.credit > 0) return "credit";
  if (row.when === "upcoming") return "upcoming";
  if (row.due > 0) return "due";
  return row.closed ? "closed" : "settled";
}

function sum(rows: BillRow[], key: "due" | "credit") {
  return rows.reduce((n, row) => n + Math.round((row[key] ?? 0) * 100), 0) / 100;
}

export function overviewOf(rows: BillRow[]) {
  const due = rows.filter(row => billState(row) === "due");
  const unknown = rows.filter(row => billState(row) === "review");
  const parts: [string, FolioWhen[]][] = [["Today", ["today"]], ["Tomorrow", ["tomorrow"]], ["Later", ["later"]]];
  if ([...due, ...unknown].some(row => row.when === "left" || row.when === "closed")) parts.push(["Past stays", ["left", "closed"]]);
  return {
    count: rows.length, settled: rows.filter(row => billState(row) === "settled").length,
    credit: unknown.length ? null : sum(rows, "credit"),
    amount: unknown.some(row => row.when !== "upcoming") ? null : sum(due, "due"),
    breakdown: parts.map(([label, keys]) => ({ label, amount: unknown.some(row => keys.includes(row.when)) ? null
      : sum(due.filter(row => keys.includes(row.when)), "due") })),
  };
}

function BillButton({ row, active, onSelect }: { row: BillRow; active: boolean; onSelect: (keyboard: boolean) => void }) {
  const state = billState(row), [name, Icon] = states[state];
  const text = state === "review" ? name : row.missed ? "Arrival date passed" : row.overstay && state === "due" ? "Overdue" : name;
  const value = state === "review" ? null : row.credit || row.due;
  return <button type="button" className={css.record} aria-pressed={active} data-state={state}
    onClick={event => onSelect(event.detail === 0)}>
    <span className={css.room}>{row.room ? <><span className="sr-only">Room </span>{row.room}</> : <BedDouble size={18} aria-label="No room" />}</span>
    <span className={css.name}><b>{row.guest}</b><small>{row.roomType || row.confirmation || row.reservationId}</small></span>
    <span className={css.value}><b>{value === null ? "—" : compact(value)}</b><small><Icon size={14} aria-hidden />{text}</small></span>
    <ChevronRight size={16} aria-hidden />
  </button>;
}

type DirectoryProps<T extends BillRow> = {
  rows: T[]; scope: string;
  search?: string; setSearch?: (value: string) => void;
  selected?: string; onSelect?: (id: string | null) => void; suspended?: boolean;
  children: (row: T) => ReactNode;
};

export function BillingDirectory<T extends BillRow>({ rows, scope, search, setSearch, selected, onSelect, suspended, children }: DirectoryProps<T>) {
  const [localQuery, setQuery] = useState(""), [localId, setId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all"), [timing, setTiming] = useState("all"), [order, setOrder] = useState("date");
  const [limit, setLimit] = useState(25), [focused, setFocused] = useState(false);
  const host = useRef<HTMLDivElement>(null), back = useRef<HTMLButtonElement>(null);
  const query = search ?? localQuery, writeQuery = setSearch ?? setQuery;
  const needle = query.trim().toLowerCase();
  const matching = rows.filter(row => (timing === "all" || row.when === timing)
    && (!needle || [row.guest, row.room, row.roomType, row.reservationId, row.confirmation, row.id].join(" ").toLowerCase().includes(needle)));
  const counts = new Map<Filter, number>();
  for (const row of matching) {
    const state = billState(row);
    counts.set(state, (counts.get(state) ?? 0) + 1);
    if (row.corrected) counts.set("corrected", (counts.get("corrected") ?? 0) + 1);
  }
  counts.set("all", matching.length);
  const timings = Object.keys(groups) as FolioWhen[];
  const visible = matching.filter(row => filter === "all" || (filter === "corrected" ? row.corrected : billState(row) === filter))
    .sort((a, b) => order === "name" ? a.guest.localeCompare(b.guest)
      : order === "due" ? (b.due ?? -1) - (a.due ?? -1)
      : timings.indexOf(a.when) - timings.indexOf(b.when) || (a.date ?? "").localeCompare(b.date ?? ""));
  const shown = visible.slice(0, limit);
  const picked = shown.find(row => row.id === (onSelect ? selected : localId));
  const active = picked ?? shown[0];
  const groupRows = order === "date" ? timings.map(key => ({ title: groups[key], list: shown.filter(row => row.when === key) }))
    : [{ title: order === "due" ? "Largest balances" : "Guests", list: shown }];
  const isDetail = focused && !!picked;

  // Fetch only the visible Front Desk selection. A compact queue waits for an explicit tap.
  useEffect(() => {
    const el = host.current;
    if (!onSelect || !active || suspended || picked || !el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 850) onSelect(active.id);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [active, picked, onSelect, suspended]);

  function choose(row: T, keyboard: boolean) {
    if (onSelect) onSelect(row.id); else setId(row.id);
    setFocused(true);
    if (keyboard || (host.current?.clientWidth ?? 0) <= 850) requestAnimationFrame(() => back.current?.focus());
  }
  function goBack() {
    setFocused(false);
    requestAnimationFrame(() => host.current?.querySelector<HTMLButtonElement>('button[data-state][aria-pressed=true]')?.focus());
  }
  function resetList() { setLimit(25); setFocused(false); host.current?.querySelector('[data-list]')?.scrollTo?.(0, 0); }
  function narrow(key: Filter) { setFilter(key); resetList(); }
  function reset(key: Filter) { setTiming("all"); writeQuery(""); narrow(key); }
  const metrics = overviewOf(rows);

  return <div className={css.workspace} ref={host} data-focus={isDetail}>
    <div className={css.controls}>
      <BillingOverview {...metrics} scope={scope} onDue={() => reset("due")} onCredit={() => reset("credit")} onSettled={() => reset("settled")} />
      <div className={css.tools}>
        <label className={css.search}><Search size={18} aria-hidden />
          <input type="search" aria-label="Find a folio" placeholder="Guest, room or booking reference" value={query} maxLength={120}
            onChange={e => { writeQuery(e.target.value); narrow("all"); }} />
        </label>
        <label><CalendarDays size={16} aria-hidden /><select aria-label="Stay timing" value={timing} onChange={e => { setTiming(e.target.value); resetList(); }}>
          <option value="all">All dates</option>{timings.map(key => (timing === key || rows.some(row => row.when === key)) && <option value={key} key={key}>{groups[key]}</option>)}
        </select></label>
        <label><ArrowUpDown size={16} aria-hidden /><select aria-label="Sort folios" value={order} onChange={e => { setOrder(e.target.value); resetList(); }}>
          <option value="date">Departure first</option><option value="due">Largest due</option><option value="name">Guest name</option>
        </select></label>
        <span role="status">{visible.length} {visible.length === 1 ? "folio" : "folios"}</span>
      </div>
      <SlidingRail active={filter} role="group" aria-label="Folio filters" data-bills="">
        {(Object.keys(filters) as Filter[]).map(key => {
          const [title, Icon] = filters[key];
          return !counts.has(key) && key !== filter ? null : <button key={key} type="button" aria-pressed={key === filter} onClick={() => narrow(key)}>
            <Icon size={16} aria-hidden />{key === "review" ? "Review" : title}<b>{counts.get(key) ?? 0}</b>
          </button>;
        })}
      </SlidingRail>
    </div>
    {!active ? <div className={css.empty}><h3>{rows.length ? "No matching folios" : "No folios to display"}</h3>
      {rows.length > 0 && <button type="button" className="btn btn-soft" onClick={() => reset("all")}>Clear filters</button>}</div>
      : <div className={css.split}>
        <div className={css.directory} data-list="">
          {groupRows.map(({ title, list }) => list.length > 0 && <section key={title} aria-label={title}>
            <h3><DoorOpen size={17} aria-hidden />{title}<b>{list.length}</b></h3>
            {list.map(row => <BillButton key={row.id} row={row} active={row === active} onSelect={keyboard => choose(row, keyboard)} />)}
          </section>)}
          {visible.length > shown.length && <button type="button" className="btn btn-soft" onClick={() => setLimit(limit + 25)}>Show more · {visible.length - shown.length} left</button>}
        </div>
        <section className={css.inspector} aria-label="Selected folio" onKeyDown={event => {
          if (event.key === "Escape" && event.currentTarget.contains(event.target as Node)) goBack();
        }}>
          <button type="button" ref={back} className={css.back} onClick={goBack}><ArrowLeft size={16} aria-hidden />Back to folios</button>
          {onSelect && !picked ? <p className={css.empty} role="status">Loading folio…</p> : children(active)}
        </section>
      </div>}
  </div>;
}
