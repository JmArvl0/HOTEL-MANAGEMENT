"use client";

import { useMemo, useState } from "react";
import { BedDouble, Bell, Boxes, Brush, Building2, Clock3, DoorClosed, RefreshCw, SlidersHorizontal, Wrench } from "lucide-react";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { CareSwitch, useCarePhone, type CareView } from "@/components/manager/housekeeping-views";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { Modal } from "@/components/ui/Modal";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { departments, type Department, type OversightData, type ReviewItem } from "@/lib/owner-oversight";
import { hotelDate, pesos } from "./executive-display";
import { OwnerCareDetail, OwnerRoomCare } from "./owner-room-care";
import { Equipment } from "@/components/maintenance/equipment";
import { OwnerRepairs } from "./owner-repairs";
import type { SupplyView } from "@/components/manager/supply-view-switch";
import { ServiceArt } from "@/components/shared/service-art";
import { OwnerRequests, OwnerStock } from "./owner-services";
import "./owner-oversight.css";

const icons = { frontDesk: BedDouble, housekeeping: Brush, maintenance: Wrench, requests: Bell, stock: Boxes };
const scopes = {
  attention: "Needs attention", impact: "Room impact", occupied: "Occupied rooms", ready: "Ready rooms",
  blocked: "Blocked rooms", overdue: "Overdue room care", critical: "Critical repairs",
  arrivals: "Arrivals left", departures: "Departures left", all: "All records",
};
export type Scope = keyof typeof scopes;
export type OversightStart = { scope?: Scope; department?: Department };
type Props = {
  data: OversightData; start?: OversightStart; mode: "operations" | "departments";
  refresh: () => void; busy: boolean; error: string; open: (target: "financial" | "exceptions") => void;
};
const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const readable = (s: string) => s.replaceAll("_", " ");
const priority = (row: ReviewItem) => {
  const request = row.queue === "requests";
  if (row.critical || (request && ["critical", "urgent"].includes(row.priority ?? ""))) return 0;
  if (row.blocked) return 1;
  if (row.overdue) return 2;
  if ((request && row.priority === "high") || (row.stock && row.stock.quantity <= 0)) return 3;
  return row.attention ? 4 : 5;
};
const severity = (row: ReviewItem) => row.critical ? "Critical" : row.overdue ? "Overdue" : row.attention && !row.blocked ? "Review" : "";
const countLabel = (n: number, noun: string) => n + " " + noun + (n === 1 ? "" : "s");
const deptKeys = Object.keys(departments) as Department[];
const scopeOptions = options(scopes);

// Index linked work once. A room can have several work orders and one verified arrival.
function roomIndex(items: ReviewItem[]) {
  const index = new Map<string, ReviewItem[]>();
  for (const row of items) {
    if (!row.roomId) continue;
    const group = index.get(row.roomId) ?? [];
    group.push(row);
    index.set(row.roomId, group);
  }
  return index;
}

function matches(row: ReviewItem, scope: Scope) {
  switch (scope) {
    case "attention": return row.attention;
    case "impact": return row.queue === "rooms";
    case "occupied": return row.occupied;
    case "ready": return row.ready;
    case "blocked": return row.blocked;
    case "overdue": return row.queue === "housekeeping" && row.overdue;
    case "critical": return row.critical;
    case "arrivals": case "departures": return row.queue === scope;
    default: return true;
  }
}

function DepartmentMatrix({ items, selected, choose }: {
  items: ReviewItem[]; selected: string; choose: (key: string) => void;
}) {
  const groups = deptKeys.map(key => {
    const rows = items.filter(row => row.department === key && row.queue !== "rooms");
    const detail = key === "frontDesk" ? countLabel(rows.filter(row => row.queue === "arrivals").length, "arrival") + " · " +
      countLabel(rows.filter(row => row.queue === "departures").length, "departure")
      : countLabel(rows.length, { housekeeping: "open task", maintenance: "open order", requests: "open request item", stock: "low-stock item" }[key]);
    return { key, detail, count: rows.filter(row => row.attention).length };
  });
  return <section className="si-box ho-matrix">
    <header className="si-heading"><h2>Department health</h2><small>Needs attention</small></header>
    <div className="ho-desktop">
      {groups.map(({ key, detail, count }) => {
        const Icon = icons[key];
        return <button type="button" key={key} aria-pressed={key === selected} onClick={() => choose(key)}>
          <Icon aria-hidden size={18} /><span>{departments[key]}<small>{detail}</small></span>
          <b aria-label={count + " need attention"}>{count}</b>
        </button>;
      })}
    </div>
    <div className="ho-phone">
      <HavenSelect ariaLabel="Department" options={options(departments)} value={selected} onChange={choose} />
      {groups.map(({ key, detail, count }) => key === selected && <small key={key}>{detail} · {count} to review</small>)}
    </div>
  </section>;
}

function ReviewLine({ row, format }: { row: ReviewItem; format: Intl.DateTimeFormat }) {
  return <div className="ho-copy">
    <strong>{row.room && "Room " + row.room + " · "}{readable(row.title)}</strong>
    <small>{departments[row.department]} · {readable(row.status)}{row.detail && " · " + readable(row.detail)}</small>
    {(row.created || row.due) && <small>{row.created && <span>Reported {format.format(new Date(row.created))}</span>}
      {row.due != null && <span>Due {format.format(row.due)}</span>}</small>}
  </div>;
}

function RiskExplorer({ rows, scope, linked, format, reset, repairs, repairView, setRepairView, service, stock, stockView, setStockView }: {
  service: boolean; stock: boolean; stockView: SupplyView; setStockView: (value: SupplyView) => void;
  repairs: boolean; repairView: number; setRepairView: (value: number) => void;
  rows: ReviewItem[]; scope: Scope; linked: Map<string, ReviewItem[]>; format: Intl.DateTimeFormat; reset: () => void;
}) {
  const [id, setId] = useState("");
  const selected = rows.find(row => row.id === id);
  const group = selected?.roomId ? linked.get(selected.roomId) : undefined;
  const page = useTablePagination(rows, 6);
  return <>
    {!rows.length && <div className="ho-empty"><strong>No matching records</strong>
      <small>Nothing matches this view at the last update.</small>
      <button className="si-button" onClick={reset}>Show all records</button></div>}
    {service ? <OwnerRequests rows={rows} review={setId} format={format} />
      : stock ? <OwnerStock rows={rows} review={setId} view={stockView} change={setStockView} />
      : repairs ? <OwnerRepairs rows={rows} linked={linked} format={format} review={setId} view={repairView} onChange={setRepairView} /> : page.rows.map(row => {
      const Icon = row.blocked ? DoorClosed : icons[row.department];
      const related = row.queue === "rooms" && row.roomId && linked.get(row.roomId);
      const connections = related ? related.filter(item => item.queue !== "rooms") : [];
      const flag = connections.some(item => item.critical) ? "Critical repair" : severity(row);
      return <article key={row.id} className="ho-record">
        <Icon size={18} aria-hidden />
        <div>
          <ReviewLine row={row} format={format} />
          {row.queue === "rooms" && <small>{connections.length ? connections.slice(0, 3).map(item => readable(item.title)).join(" · ") + (connections.length > 3 ? " +" + (connections.length - 3) : "") : "No linked active work or movements"}</small>}
        </div>
        {flag && <span className="ho-flag" data-critical={flag.startsWith("Critical")}>{flag}</span>}
        <button type="button" className="si-button" onClick={() => setId(row.id)}>
          {row.queue === "rooms" ? "Review room" : row.queue === "arrivals" || row.queue === "departures" ? "Review stay" : row.queue === "stock" ? "Review stock" : "Review issue"}
        </button>
      </article>;
    })}
    {!repairs && !stock && !service && page.pageCount > 1 && <TablePagination {...page} noun="records" onPageChange={page.setPage} />}
    {selected && <Modal isOpen className="desk-sheet ho-dialog" onClose={() => setId("")}
      title={selected.room ? "Room " + selected.room : departments[selected.department]} description={scopes[scope] + " · Read-only"}>
      {selected.queue === "housekeeping" ? <OwnerCareDetail row={selected} linked={linked} format={format} /> : <div className="ho-details">
        {selected.queue === "maintenance" && <Equipment issue={selected.title} className="ho-repair-art" />}
        {(selected.queue === "requests" || selected.queue === "stock") &&
          <ServiceArt kind={selected.title} fallback={selected.queue === "stock" ? "package" : "bell"} className="ho-repair-art" />}
        {selected.pendingReview && <strong>Awaiting Front Desk review</strong>}
        <ReviewLine row={selected} format={format} />
        {group?.some(item => item.blocked) && <strong>Unavailable for assignment</strong>}
        {group && group.length > 1 && <><h3>Linked to this room</h3>
          {group.filter(item => item.id !== selected.id).map(item => <ReviewLine key={item.id} row={item} format={format} />)}</>}
      </div>}
    </Modal>}
  </>;
}

export function OwnerOversight({ data, start, mode, refresh, busy, error, open }: Props) {
  const matrix = mode === "departments";
  const [department, setDepartment] = useState<string>(start?.department ?? (matrix ? "frontDesk" : ""));
  const [scope, setScope] = useState<Scope>(start?.scope ?? (matrix ? "all" : "attention"));
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [urgency, setUrgency] = useState("");
  const [filters, showFilters] = useState(false);
  const [sort, setSort] = useState("priority");
  const [stockView, setStockView] = useState<SupplyView>("Shelves");
  const [repairView, setRepairView] = useState(0);
  const mobile = useCarePhone();
  const [selectedLayout, setCareView] = useState<CareView | null>(null);
  const careView = selectedLayout ?? (mobile ? "focus" : "split");
  const care = scope === "overdue" || (department === "housekeeping" && (scope === "all" || scope === "attention"));
  const { items = [], metrics: m, timeZone, accounting, management } = data;
  const format = useMemo(() => new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone }), [timeZone]);
  const linked = useMemo(() => roomIndex(items), [items]);
  const base = useMemo(() => items.filter(row => {
    if (!matches(row, scope) || (matrix && row.queue === "rooms")) return false;
    if (!department || department === row.department) return true;
    return scope === "impact" && row.roomId && linked.get(row.roomId)?.some(item => item.department === department);
  }), [items, department, matrix, scope, linked]);
  const filtered = search || status || urgency || sort !== "priority" || (!matrix && department);
  const statuses = [...new Set([...base.map(row => row.status), ...(status ? [status] : [])])].sort();
  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    const contains = (row: ReviewItem) => readable([row.room && "Room " + row.room, row.title, row.detail, departments[row.department], row.status].join(" ")).toLowerCase().includes(query);
    const urgent = (item: ReviewItem) => urgency === "attention" ? item.attention : urgency === "critical" ? item.critical : item.overdue;
    const subset = base.filter(row => (!status || row.status === status)
      && (!urgency || urgent(row) || (scope === "impact" && row.roomId && linked.get(row.roomId)?.some(urgent)))
      && (!query || contains(row) || (row.queue === "rooms" && row.roomId && linked.get(row.roomId)?.some(contains))));
    const ranked = subset.map(row => {
      const group = row.queue === "rooms" && row.roomId ? linked.get(row.roomId) : undefined;
      let rank = priority(row), time = row.created ? Date.parse(row.created) : null;
      for (const item of group ?? []) {
        rank = Math.min(rank, priority(item));
        if (!item.created) continue;
        const ms = Date.parse(item.created);
        time = time == null ? ms : sort === "recent" ? Math.max(time, ms) : Math.min(time, ms);
      }
      return { row, rank, time };
    });
    return ranked.sort((a, b) => {
      if (sort === "priority" && a.rank !== b.rank) return a.rank - b.rank;
      if (a.time == null || b.time == null) return Number(a.time == null) - Number(b.time == null);
      return sort === "recent" ? b.time - a.time : a.time - b.time;
    }).map(item => item.row);
  }, [base, status, search, urgency, sort, linked, scope]);
  const service = department === "requests" && rows.length > 0 && rows.every(row => row.queue === "requests");
  const stock = department === "stock" && rows.length > 0 && rows.every(row => row.queue === "stock");
  const repairs = (scope === "critical" || department === "maintenance") && rows.length > 0 && rows.every(row => row.queue === "maintenance");
  function choose(next: Scope, dept = "") {
    showFilters(false);
    setScope(next); setDepartment(dept); setSearch(""); setUrgency(""); setStatus(""); setSort("priority");
  }
  const reset = () => choose(scope, matrix ? department : "");
  return <div className="si-workspace si-large he ho" aria-busy={busy}>
    <header className="si-title">
      <div><small>Haven Oversight</small>
        <h1>{matrix ? "Department oversight" : "Executive operations"}</h1>
        <small>{data.today && hotelDate(data.today)} · {timeZone} · Read-only</small></div>
      <div className="si-actions"><small>{data.at ? "Updated " + format.format(data.at) : "Update time unavailable"}</small>
        <button className="si-button" disabled={busy} onClick={refresh}><RefreshCw size={16} />{busy ? "Refreshing…" : "Refresh"}</button></div>
    </header>
    {error && <div className="si-box he-feedback" role="alert">Refresh failed. Showing the last successful snapshot. {error}</div>}
    {!matrix && <ModuleSummaryCards ariaLabel="Operating overview" layout="workload" activeQueue={scope} onSelect={key => choose(key as Scope)} cards={[
      { label: "Current occupancy", value: m.occupancy == null ? "—" : m.occupancy + "%", hint: m.serviceable ? m.occupied + " of " + m.serviceable + " rooms" : "No serviceable rooms", icon: BedDouble, queue: "occupied", tone: "active" },
      { label: "Blocked rooms", value: m.blockedRooms, hint: "Unavailable for assignment", icon: DoorClosed, queue: "blocked", tone: "attention" },
      { label: "Overdue room care", value: m.overdueHousekeeping, hint: "Past turnover deadline", icon: Clock3, queue: "overdue", tone: "today" },
      { label: "Critical repairs", value: m.criticalMaintenance, hint: "Critical or urgent orders", icon: Wrench, queue: "critical", tone: "danger" },
    ]} />}
    <div className={matrix ? care || repairs || service || stock ? "ho-grid ho-care-grid" : "ho-grid" : undefined}>
      {matrix && <DepartmentMatrix items={items} selected={department} choose={key => choose("all", key)} />}
      <section className="si-box">
        <div className="si-heading">
          <div><h2>{matrix ? departments[department as Department] : scopes[scope]}</h2>
            <small role="status">{rows.length} of {countLabel(base.length, "record")}</small></div>
          {!matrix && <div className="he-switch" role="group" aria-label="Operational views">
            {(["attention", "impact", "all"] as const).map(key => <button key={key} aria-pressed={scope === key} onClick={() => choose(key)}>
              {key === "attention" ? "Attention" : key === "impact" ? "Room impact" : "All"}
            </button>)}
          </div>}
        </div>
        <div className="ho-tools">
          {care && <CareSwitch value={careView} onChange={setCareView} />}
          <HavenSearchInput label="Search records" placeholder="Search room, issue or reference" value={search} onValueChange={setSearch} debounceMs={140} />
          <HavenSelect ariaLabel="Sort records" options={options({ priority: "Priority first", oldest: "Oldest first", recent: "Newest first" })} value={sort} onChange={setSort} />
          <button className="si-button" aria-expanded={filters} onClick={() => showFilters(!filters)}>
            <SlidersHorizontal size={15} aria-hidden />Filters{(department && !matrix || urgency || status) && " applied"}
          </button>
          {filtered && <button className="si-button" onClick={reset}>Reset</button>}
          {filters && <div className="ho-controls">
            {!matrix && <>
              <HavenSelect value={scope} ariaLabel="Operating view" options={scopeOptions} onChange={value => choose(value as Scope)} />
              <HavenSelect value={department} ariaLabel="Department" options={options({ "": "All departments", ...departments })} onChange={key => {setDepartment(key); setStatus("");}} />
            </>}
            <HavenSelect ariaLabel="Urgency" options={options({ "": "Any urgency", attention: "Needs attention", critical: "Critical", overdue: "Overdue" })} value={urgency} onChange={setUrgency} />
            <HavenSelect ariaLabel="Status" options={[{ value: "", label: "All statuses" }, ...statuses.map(value => ({ value, label: readable(value) }))]} value={status} onChange={setStatus} />
          </div>}
        </div>
        {care && rows.length ? <OwnerRoomCare view={careView} rows={rows} linked={linked} format={format} today={data.today} />
          : <RiskExplorer service={service} stock={stock} stockView={stockView} setStockView={setStockView}
              repairs={repairs} repairView={repairView} setRepairView={setRepairView} key={JSON.stringify([scope, department, search, status, urgency, sort])} rows={rows} scope={scope} linked={linked} format={format} reset={() => choose("all", matrix ? department : "")} />}
      </section>
    </div>
    {matrix && <section className="si-box ho-governance">
      <Building2 size={19} aria-hidden />
      <div><h2>Management</h2><small>{management ? management.pending + " pending manager review · " + management.owner + " awaiting Owner" : "Approval counts unavailable"}</small></div>
      <button className="si-button" onClick={() => open("exceptions")}>Review exceptions</button>
      <div><h2>Accounting</h2><small>{accounting ? pesos(accounting.outstanding) + " outstanding · " + pesos(accounting.refunds) + " refunded" : "Financial summary unavailable"}</small></div>
      <button className="si-button" onClick={() => open("financial")}>Haven Money</button>
    </section>}
  </div>;
}
