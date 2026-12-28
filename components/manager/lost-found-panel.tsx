"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight, Boxes, ChevronLeft, ChevronRight, ClipboardList, GalleryHorizontalEnd, KeyRound, LayoutGrid, List,
  PanelLeft, Plus, RefreshCw, Search, ShieldCheck, SlidersHorizontal, X,
} from "lucide-react";
import { HavenFilterBadges, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { TablePagination, paginateTableRows } from "@/components/ui/table-pagination";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { foundMetrics, foundReference, LOST_FOUND_ROLES, manilaDateKey, type FoundEvent, type FoundItem } from "@/lib/operations";
import type { Role } from "@/lib/types";
import { endpoint, HistoryDialog, ItemForm, sheet } from "./lost-found-dialogs";
import { ItemButton, ItemDetail, type ItemAction } from "./lost-found-item";
import { ModuleSummaryCards } from "./module-summary-cards";
import styles from "./staff-booking-dialog.module.css";
import "./lost-found.css";

const statuses = {
  all: "All statuses", in_custody: "In custody", found: "Found", secured: "Secured", claim_pending: "Open claim",
  release_authorized: "Ready for release", closed: "Closed", released: "Released", disposed: "Disposed",
};
const dates = { all: "Any date", today: "Today", "7d": "Last 7 days", "30d": "Last 30 days" };
type Filters = { status: keyof typeof statuses; location: string; date: keyof typeof dates };
const noFilters: Filters = { status: "all", location: "", date: "all" };

function FilterDialog({ filters, locations, apply, clear, close }: {
  filters: Filters; locations: string[]; apply: (next: Filters) => void; clear: () => void; close: () => void;
}) {
  const [values, setValues] = useState(filters);
  return <Modal isOpen className={sheet} title="Filters" onClose={close} confirmDiscard={false} footer={<div className={styles.footer}>
    <button type="button" className="lf-link" onClick={clear}>Clear filters</button>
    <button type="button" className="lf-button" data-tone="primary" onClick={() => apply(values)}>Apply filters</button>
  </div>}>
    <div className={styles.form}>
      <label className={styles.field}>Status
        <select value={values.status} onChange={e => setValues({ ...values, status: e.target.value as Filters["status"] })}>
          {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className={styles.field}>Found at
        <select value={values.location} onChange={e => setValues({ ...values, location: e.target.value })}>
          <option value="">All locations</option>
          {locations.map(place => <option key={place}>{place}</option>)}
        </select>
      </label>
      <label className={styles.field}>Found date
        <select value={values.date} onChange={e => setValues({ ...values, date: e.target.value as Filters["date"] })}>
          {Object.entries(dates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
  </Modal>;
}

function QueueDialog({ rows, item, select, close }: {
  rows: FoundItem[]; item: FoundItem; select: (item: FoundItem) => void; close: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(() => Math.floor(rows.indexOf(item) / 8) + 1);
  const term = query.trim().toLowerCase();
  const list = paginateTableRows(term ? rows.filter(row =>
    [row.description, row.found_location, foundReference(row.id)].join(" ").toLowerCase().includes(term)) : rows, page, 8);
  return <Modal isOpen className={sheet} title="Item queue" onClose={close} initialFocusRef={input} confirmDiscard={false}
    footer={<div className={styles.footer}>
      {list.pageCount > 1 && <TablePagination {...list} noun="items" onPageChange={setPage} />}
      <button type="button" className="lf-button" onClick={close}>Close</button>
    </div>}>
    <div className={styles.form}>
      <label className={styles.field}>Search this queue
        <input ref={input} type="search" placeholder="Item, location or reference"
          value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} />
      </label>
      <div className="lf-picker" key={list.page}>
        {list.rows.map(row => <ItemButton key={row.id} item={row} current={item.id === row.id} select={() => select(row)} />)}
        {!list.rows.length && <p role="status">No matching items.</p>}
      </div>
    </div>
  </Modal>;
}

function matches(status: string, queue: Filters["status"]) {
  if (queue === "all") return true;
  if (queue === "in_custody") return status === "found" || status === "secured";
  if (queue === "closed") return status === "released" || status === "disposed";
  return status === queue;
}

type Data = { items: FoundItem[]; events: FoundEvent[] };
type Flow = "filters" | "record" | "queue" | "history" | ItemAction;
const pageSize = 12;

export default function LostFoundPanel({ role }: { role: Role }) {
  return LOST_FOUND_ROLES.includes(role) ? <Workspace key={role} role={role} /> : null;
}

function Workspace({ role }: { role: Role }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState(noFilters);
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [selected, setSelected] = useState("");
  const [gallery, setGallery] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [flow, setFlow] = useState<Flow | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const response = await fetchPublic(endpoint, { cache: "no-store", signal: controller.signal });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.message ?? body.error);
      if (controller.signal.aborted) return;
      setData(body.data);
      setNow(Date.now());
    } catch (caught) {
      if (!controller.signal.aborted) setError(userMessage(caught, "Unable to load items. Try again."));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => { if (mounted) void load(); });
    return () => { mounted = false; request.current?.abort(); };
  }, [load]);

  const items = useMemo(() => [...(data?.items ?? [])].sort((a, b) => Date.parse(b.found_at) - Date.parse(a.found_at)), [data]);
  const metrics = useMemo(() => foundMetrics(items), [items]);
  const found = items.filter(item => item.status === "found").length;
  const closed = items.length - metrics.inCustody - metrics.openClaims - metrics.readyForRelease;
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const today = filters.date === "today" ? manilaDateKey(new Date(now)) : null;
    return items.filter(item => {
      if (!matches(item.status, filters.status)) return false;
      if (filters.location && item.found_location !== filters.location) return false;
      if (today && manilaDateKey(item.found_at) !== today) return false;
      if ((filters.date === "7d" || filters.date === "30d") &&
        Date.parse(item.found_at) < now - (filters.date === "7d" ? 7 : 30) * 86_400_000) return false;
      if (!term) return true;
      return [item.description, foundReference(item.id), item.found_location, item.custodian_name,
        item.storage_location, role === "housekeeping" ? "" : item.claimant_note].join(" ").toLowerCase().includes(term);
    });
  }, [items, filters, search, now, role]);

  const item = rows.find(row => row.id === selected) ?? rows[0];
  const index = rows.indexOf(item);
  const rest = rows.filter(row => row !== item).slice(0, 5);
  const list = paginateTableRows(rows, Math.floor(Math.max(0, index) / pageSize) + 1, pageSize);
  const filterNames = [
    filters.status !== "all" && statuses[filters.status], filters.location, filters.date !== "all" && dates[filters.date],
  ].filter(Boolean);
  const filtered = Boolean(search || filterNames.length);
  const busy = loading || Boolean(error);
  function close() { setFlow(null); }
  function apply(next: Filters) {
    setFilters(next);
    setNow(Date.now());
    setSelected("");
    setMessage("");
    close();
  }
  function clear() { apply(noFilters); setSearch(""); }
  function startClaim() {
    if (!items.some(row => row.status === "secured")) return setMessage("No secured items are ready for a claim.");
    setSearch("");
    apply({ ...noFilters, status: "secured" });
  }
  function select(row: FoundItem) {
    setSelected(row.id);
    close();
    if (gallery) return setDetailOpen(true);
    requestAnimationFrame(() => {
      const heading = host.current?.querySelector<HTMLElement>(".lf-detail h2");
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView?.({ block: "nearest" });
    });
  }
  function refresh() {
    close();
    setDetailOpen(false);
    setSelected(item?.id ?? "");
    setMessage("");
    void load();
  }
  function saved(id: string, feedback: string) {
    if (flow === "record") {
      clear();
      setGallery(false);
    }
    refresh();
    setSelected(id);
    setMessage(feedback);
  }
  const detail = item && <ItemDetail item={item} role={role} busy={busy} open={setFlow} />;
  return <section className="lost-found lf-workspace">
    <header className="lf-title">
      <h1>Lost &amp; Found</h1>
      <div className="lf-switch" role="group" aria-label="Item view">
        <button type="button" aria-pressed={!gallery} onClick={() => setGallery(false)}><PanelLeft size={16} aria-hidden />Desk</button>
        <button type="button" aria-pressed={gallery} onClick={() => setGallery(true)}><LayoutGrid size={16} aria-hidden />Gallery</button>
      </div>
      <div className="lf-tools">
        <HavenSearchInput value={search} onValueChange={value => { setSearch(value); setSelected(""); setMessage(""); }}
          label="Search items" placeholder="Search items or locations" debounceMs={0} />
        <button type="button" className="lf-button lf-square" title="Filters" aria-label="Filters" aria-haspopup="dialog"
          onClick={() => setFlow("filters")}><SlidersHorizontal size={17} aria-hidden />{filterNames.length > 0 && <b>{filterNames.length}</b>}</button>
        <button type="button" className="lf-button lf-square" aria-label="Refresh items" title="Refresh items" disabled={loading} onClick={refresh}><RefreshCw size={16} aria-hidden /></button>
        {role === "housekeeping" && <button type="button" className="lf-button" data-tone="primary" aria-haspopup="dialog" aria-label="Report found item"
          disabled={busy || !data} onClick={() => setFlow("record")}><Plus size={17} aria-hidden />Report<span>found item</span></button>}
        {role === "front_desk" && <button type="button" className="lf-button" data-tone="primary" aria-label="Find secured items"
          disabled={busy || !data} onClick={startClaim}><Search size={16} aria-hidden /><span>Find</span>secured<span>items</span></button>}
      </div>
    </header>

    {(message || error) && <div className="lf-feedback">
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error} <button type="button" className="lf-link" onClick={refresh}>Retry</button></p>}
    </div>}

    {data && (gallery
      ? <HavenFilterBadges value={filters.status} label="Item status" onChange={value => apply({ ...filters, status: value as Filters["status"] })} options={[
        { value: "all", label: "All", count: items.length }, { value: "found", label: "Found", count: found },
        { value: "secured", label: "Secured", count: metrics.inCustody - found },
        { value: "claim_pending", label: "Open claims", count: metrics.openClaims },
        { value: "release_authorized", label: "Ready for release", count: metrics.readyForRelease },
        { value: "closed", label: "Closed", count: closed },
      ]} />
      : <ModuleSummaryCards layout="workload" ariaLabel="Lost and found summary" activeQueue={filters.status}
        onSelect={value => apply({ ...filters, status: value === filters.status ? "all" : value as Filters["status"] })} cards={[
          { queue: "all", label: "All items", value: items.length, hint: closed + " closed", icon: Boxes, tone: "today" },
          { queue: "in_custody", label: "In custody", value: metrics.inCustody, hint: found + " to secure", icon: ShieldCheck, tone: "active" },
          { queue: "claim_pending", label: "Open claims", value: metrics.openClaims, hint: "With Manager", icon: ClipboardList, tone: "attention" },
          { queue: "release_authorized", label: "Ready for release", value: metrics.readyForRelease, hint: "With Front Desk", icon: KeyRound, tone: "done" },
        ]} />)}
    {filtered && <div className="lf-result">
      <span role="status">{rows.length} {rows.length === 1 ? "match" : "matches"}{filterNames.length > 0 && " · " + filterNames.join(" · ")}</span>
      <button type="button" className="lf-link" onClick={clear}><X size={15} aria-hidden />Clear filters</button>
    </div>}
    {loading && !data && <p className="lf-empty" role="status">Loading items…</p>}
    {data && !item && <div className="lf-empty"><GalleryHorizontalEnd size={26} aria-hidden />
      <h2>{filtered ? "No matching items" : "No items reported"}</h2>
      <p>{filtered ? "Try another search or clear the filters." : "New reports will appear here."}</p>
    </div>}

    {item && (gallery ? <>
      <div className="lf-gallery">
        {list.rows.map(row => <ItemButton key={row.id} item={row} gallery current={row === item} select={() => select(row)} />)}
      </div>
      {list.pageCount > 1 && <TablePagination {...list} noun="items" onPageChange={next => {
        setSelected(rows[(next - 1) * pageSize].id);
      }} />}
      {detailOpen && <Modal isOpen className={sheet} onClose={() => setDetailOpen(false)} title="Item details">
        <div className={styles.form}>{detail}</div>
      </Modal>}
    </> : <div className="lf-desk" ref={host}>
      {rest.length > 0 && <div className="lf-mobile-nav">
        <button type="button" className="lf-button lf-square" aria-label="Previous item" disabled={!index} onClick={() => select(rows[index - 1])}><ChevronLeft size={18} aria-hidden /></button>
        <button type="button" className="lf-button" aria-haspopup="dialog" onClick={() => setFlow("queue")}><List size={17} aria-hidden />Queue <small>{index + 1} of {rows.length}</small></button>
        <button type="button" className="lf-button lf-square" aria-label="Next item" disabled={index === rows.length - 1} onClick={() => select(rows[index + 1])}><ChevronRight size={18} aria-hidden /></button>
      </div>}
      {detail}
      {rest.length > 0 && <section className="lf-other" aria-label="Other items">
        <header><h2>Other items</h2><button type="button" className="lf-link" aria-haspopup="dialog" onClick={() => setFlow("queue")}>View all<ArrowUpRight size={16} aria-hidden /></button></header>
        {rest.map(row => <ItemButton key={row.id} item={row} select={() => select(row)} />)}
      </section>}
    </div>)}
    {items.length >= 100 && <small>Search and counts cover the latest 100 reports.</small>}

    {flow === "filters" && <FilterDialog filters={filters} locations={[...new Set(items.map(row => row.found_location))].sort((a, b) => a.localeCompare(b))}
      apply={apply} clear={clear} close={close} />}
    {flow === "queue" && item && <QueueDialog rows={rows} item={item} select={select} close={close} />}
    {flow === "history" && item && data && <HistoryDialog item={item} events={data.events} role={role} close={close} />}
    {flow && flow !== "filters" && flow !== "queue" && flow !== "history" && (flow === "record" || item) &&
      <ItemForm task={flow === "record" ? { action: flow } : { action: flow, item }} role={role} close={close} saved={saved} refresh={refresh} />}
  </section>;
}
