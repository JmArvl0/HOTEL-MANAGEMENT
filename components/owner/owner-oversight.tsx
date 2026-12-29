"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, ChevronRight, Map as FloorPlan, Radio, BedDouble, Bell, Boxes, Brush, Building2, Clock3, DoorClosed, RefreshCw, SlidersHorizontal, Wrench } from "lucide-react";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { CareSwitch, useCarePhone, type CareView } from "@/components/manager/housekeeping-views";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { Modal } from "@/components/ui/Modal";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { departments, type Department, type OversightData, type ReviewItem } from "@/lib/owner-oversight";
import { pesos } from "./executive-display";
import { OwnerCareDetail, OwnerRoomCare } from "./owner-room-care";
import { Equipment } from "@/components/maintenance/equipment";
import { OwnerRepairs } from "./owner-repairs";
import type { SupplyView } from "@/components/manager/supply-view-switch";
import { ServiceArt } from "@/components/shared/service-art";
import { OwnerRequests, OwnerStock } from "./owner-services";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { OversightFloors, DepartmentFloors, roomState } from "./oversight-floors";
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

function DepartmentSelector({ items, selected, choose }: {
  items: ReviewItem[]; selected: string; choose: (key: string) => void;
}) {
  const groups = deptKeys.map(key => {
    const rows = items.filter(row => row.department === key && row.queue !== "rooms");
    const detail = key === "frontDesk" ? countLabel(rows.filter(row => row.queue === "arrivals").length, "arrival") + " · " +
      countLabel(rows.filter(row => row.queue === "departures").length, "departure")
      : countLabel(rows.length, { housekeeping: "open task", maintenance: "open order", requests: "open request item", stock: "low-stock item" }[key]);
    return { key, detail, count: rows.filter(row => row.attention).length };
  });
  return <section className="si-box ho-teams">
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

type Context = { linked: Map<string, ReviewItem[]>; format: Intl.DateTimeFormat; review: (row: ReviewItem) => void };
const action = (row: ReviewItem) => row.queue === "rooms" ? "Review room" : row.queue === "arrivals" || row.queue === "departures"
  ? "Review stay" : row.queue === "stock" ? "Review stock" : "Review issue";

function Flag({ row }: { row: ReviewItem }) {
  const label = severity(row) || (row.blocked ? "Blocked" : "");
  return label ? <span className="ho-flag" data-critical={row.critical || row.blocked}>{label}</span> : null;
}

function ReviewLine({ row, format, summary = false }: { row: ReviewItem; format: Intl.DateTimeFormat; summary?: boolean }) {
  const status = row.queue === "rooms" ? roomState(row) : readable(row.status);
  return <div className="ho-copy">
    <strong>{!summary && row.room && "Room " + row.room + " · "}{readable(row.title)}</strong>
    <small>{!summary && departments[row.department] + " · "}{status}{row.detail && " · " + readable(row.detail)}</small>
    {(row.created || row.due != null) && <small>{row.created && <span>Reported {format.format(new Date(row.created))}</span>}
      {row.due != null && <span>{row.overdue ? "Overdue since" : "Due"} {format.format(row.due)}</span>}</small>}
  </div>;
}

function Artwork({ row }: { row: ReviewItem }) {
  if (row.queue === "maintenance") return <Equipment issue={row.title} className="ho-repair-art" />;
  if (row.queue === "requests" || row.queue === "stock") return <ServiceArt kind={row.title}
    fallback={row.queue === "stock" ? "package" : "bell"} className="ho-repair-art" />;
  const Icon = row.blocked ? DoorClosed : icons[row.department];
  return <span className="ho-art"><Icon size={30} aria-hidden /></span>;
}

function Related({ items, review, format }: { items: ReviewItem[] } & Pick<Context, "review" | "format">) {
  if (!items.length) return null;
  return <section className="ho-linked"><h3>Linked to this room</h3>
    {items.map(item => <button type="button" key={item.id} onClick={() => review(item)}>
      <ReviewLine row={item} format={format} /><ChevronRight size={17} aria-hidden />
    </button>)}
  </section>;
}

function Inspector({ row, linked, format, review }: Context & { row: ReviewItem }) {
  const group = row.roomId ? linked.get(row.roomId) ?? [] : [];
  const connections = group.filter(record => record.id !== row.id);
  return <aside className="si-box ho-inspector" aria-label="Selected record">
    <div className="ho-inspect-top">
      <div><div className="si-actions"><Flag row={row} /><strong>{row.room ? "Room " + row.room : departments[row.department]}</strong></div>
        <h2>{readable(row.title)}</h2><small>{readable(row.detail)}</small></div>
      <Artwork row={row} />
    </div>
    <div className="ho-inspect-body">
      <dl className="ho-facts">
        <div><dt>{row.queue === "rooms" ? "Board status" : departments[row.department]}</dt>
          <dd>{row.queue === "rooms" ? roomState(row) : readable(row.status)}</dd></div>
        {row.due != null ? <div><dt>{row.overdue ? "Overdue since" : "Due"}</dt><dd>{format.format(row.due)}</dd></div>
          : row.created && <div><dt>Reported</dt><dd>{format.format(new Date(row.created))}</dd></div>}
      </dl>
      {row.pendingReview && <strong>Awaiting Front Desk review</strong>}
      {group.some(item => item.blocked) && <strong className="ho-blocked">Unavailable for assignment</strong>}
      <Related items={connections.slice(0, 3)} review={review} format={format} />
      {connections.length > 3 && <small>{connections.length - 3} more in details</small>}
      <button type="button" className="si-button primary" aria-haspopup="dialog" onClick={() => review(row)}>
        <ArrowUpRight size={17} aria-hidden />{action(row)}</button>
    </div>
  </aside>;
}

function Detail({ row, linked, review, format, back, close }: Context & { row: ReviewItem; close: () => void; back?: () => void }) {
  const group = row.roomId ? linked.get(row.roomId) ?? [] : [];
  return <Modal isOpen focusableBody className="desk-sheet ho-dialog" onClose={close}
    title={row.room ? "Room " + row.room : departments[row.department]} description={row.room ? departments[row.department] + " · Read-only" : "Read-only"}
    footer={<div className="ho-done">{back && <button type="button" className="btn btn-soft" onClick={back}>Back</button>}
      <button className="btn btn-primary" type="button" onClick={close}>Done</button></div>}>
    {row.queue === "housekeeping" ? <OwnerCareDetail row={row} linked={linked} format={format} /> : <div className="ho-details">
      <div className="ho-dialog-heading">
        <div><Flag row={row} /><ReviewLine row={row} format={format} summary /></div>
        <Artwork row={row} />
      </div>
      {row.pendingReview && <strong>Awaiting Front Desk review</strong>}
      {group.some(item => item.blocked) && <strong className="ho-blocked">Unavailable for assignment</strong>}
      <Related items={group.filter(item => item.id !== row.id)} review={review} format={format} />
    </div>}
  </Modal>;
}

function Watch({ rows, linked, format, review, showMap }: Context & { rows: ReviewItem[]; showMap: boolean }) {
  const [picked, select] = useState("");
  const page = useTablePagination(rows, 6);
  const selected = page.rows.find(row => row.id === picked) ?? page.rows[0];
  return <div className={showMap ? "ho-watch" : "ho-watch ho-pair"}>
    <div className="ho-queue">
      {page.rows.map(row => {
        const Icon = row.blocked ? DoorClosed : icons[row.department];
        const repair = row.queue === "rooms" && row.roomId && linked.get(row.roomId)?.some(item => item.critical);
        return <button type="button" className="ho-record" key={row.id}
          aria-pressed={showMap ? undefined : row === selected} onClick={event => {
            select(row.id);
            const width = event.currentTarget.closest(".ho")?.clientWidth;
            if (showMap || row === selected || (width && width <= 810)) review(row);
          }}>
          <Icon size={18} aria-hidden />
          <div className="ho-copy">
            <strong>{row.room && "Room " + row.room + " · "}{readable(row.title)}</strong>
            <small>{departments[row.department]} · {readable(row.status)}
              {row.due != null ? " · " + format.format(row.due) : row.queue === "arrivals" || row.queue === "departures" ? " · " + row.detail : ""}</small>
          </div>
          {repair ? <span className="ho-flag" data-critical="true">Critical repair</span> : <Flag row={row} />}
          <ChevronRight size={16} aria-hidden />
        </button>;
      })}
      {page.pageCount > 1 && <TablePagination {...page} noun="records" onPageChange={page.setPage} />}
    </div>
    {!showMap && selected && <Inspector row={selected} format={format} linked={linked} review={review} />}
  </div>;
}

export function OwnerOversight({ data, start, mode, refresh, busy, error, open }: Props) {
  const byDepartment = mode === "departments";
  const [layout, setLayout] = useState<"map" | "watch">(start?.scope ? "watch" : "map");
  const [pickedRoom, pickRoom] = useState("");
  const [path, setPath] = useState<string[]>([]);
  const [department, setDepartment] = useState<string>(start?.department ?? (byDepartment ? "frontDesk" : ""));
  const [scope, setScope] = useState<Scope>(start?.scope ?? (byDepartment ? "all" : "attention"));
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
  const care = scope === "overdue" || (department === "housekeeping" && (byDepartment || scope === "attention"));
  const { items = [], metrics: m, timeZone, accounting, management } = data;
  const format = useMemo(() => new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone }), [timeZone]);
  const linked = useMemo(() => roomIndex(items), [items]);
  const rankedRooms = useMemo(() => {
    const rank = (room: ReviewItem) => (linked.get(room.roomId!) ?? []).reduce((best, item) => Math.min(best, priority(item)), 5);
    return items.filter(room => room.queue === "rooms" && room.roomId)
      .map(room => ({ room, rank: rank(room) })).sort((a, b) => a.rank - b.rank).map(entry => entry.room);
  }, [items, linked]);
  const room = rankedRooms.find(record => record.id === pickedRoom) ?? rankedRooms[0];
  const work = room && linked.get(room.roomId!)?.filter(item => item.queue !== "rooms").sort((a, b) => priority(a) - priority(b));
  const active = pickedRoom === room?.id ? room : work?.find(item => item.attention) ?? room;
  const detail = path.length ? items.find(row => row.id === path[path.length - 1]) : undefined;
  const reviewId = (id: string) => setPath(prev => prev.includes(id) ? prev.slice(0, prev.indexOf(id) + 1) : [...prev, id]);
  const review = (row: ReviewItem) => reviewId(row.id);
  const context = { linked, format, review };
  const showMap = !byDepartment && layout === "map" && !!room;
  const base = useMemo(() => items.filter(row => {
    if (!matches(row, scope) || (byDepartment && row.queue === "rooms")) return false;
    if (!department || department === row.department) return true;
    return scope === "impact" && row.roomId && linked.get(row.roomId)?.some(item => item.department === department);
  }), [items, department, byDepartment, scope, linked]);
  const filtered = search || status || urgency || sort !== "priority" || (!byDepartment && department);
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
    if (!byDepartment) setLayout("watch");
    setScope(next); setDepartment(dept); setSearch(""); setUrgency(""); setStatus(""); setSort("priority");
  }
  const reset = () => { setSearch(""); setDepartment(byDepartment ? department : ""); setUrgency(""); setStatus(""); setSort("priority"); };
  return <div className="si-workspace si-large he ho" aria-busy={busy}>
    <header className="si-title">
      <h1 className="sr-only">{byDepartment ? "Department oversight" : "Executive operations"}</h1>
      <SlidingRail role="group" aria-label="Oversight layout" active={layout}>
        <button type="button" aria-pressed={layout === "map"} onClick={() => setLayout("map")}>
          <FloorPlan size={16} aria-hidden />Floor map</button>
        <button type="button" aria-pressed={layout === "watch"} onClick={() => setLayout("watch")}>
          <Radio size={16} aria-hidden />Watch</button>
      </SlidingRail>
      <div className="si-actions">
        <small title={timeZone}>Read-only · {data.at ? format.format(data.at) : "Update time unavailable"}</small>
        <button className="si-button" disabled={busy} onClick={refresh}><RefreshCw size={16} aria-hidden />{busy ? "Refreshing…" : "Refresh"}</button>
      </div>
    </header>
    {error && <div className="si-box he-feedback" role="alert">Refresh failed. Showing the last successful snapshot. {error}</div>}
    {!byDepartment && <ModuleSummaryCards ariaLabel="Operating overview" layout="workload" activeQueue={scope} onSelect={key => choose(key as Scope)} cards={[
      { label: "Current occupancy", value: m.occupancy == null ? "—" : m.occupancy + "%", hint: m.serviceable ? m.occupied + " of " + m.serviceable + " rooms" : "No serviceable rooms", icon: BedDouble, queue: "occupied", tone: "active" },
      { label: "Blocked rooms", value: m.blockedRooms, hint: "Unavailable for assignment", icon: DoorClosed, queue: "blocked", tone: "attention" },
      { label: "Overdue room care", value: m.overdueHousekeeping, hint: "Past turnover deadline", icon: Clock3, queue: "overdue", tone: "today" },
      { label: "Critical repairs", value: m.criticalMaintenance, hint: "Critical or urgent orders", icon: Wrench, queue: "critical", tone: "danger" },
    ]} />}
    {byDepartment && <DepartmentSelector items={items} selected={department} choose={key => choose("all", key)} />}
    {byDepartment && layout === "map" && !(care && careView === "floors") && !(repairs && repairView === 1) &&
      <DepartmentFloors key={department} rows={rows} linked={linked} review={review} name={departments[department as Department]} />}
    {showMap && <div className="ho-pair">
      <OversightFloors rooms={rankedRooms} active={room} select={record => pickRoom(record.id)} review={review} linked={linked} />
      <Inspector row={active} {...context} />
    </div>}
    {!byDepartment && layout === "map" && !room && <div className="si-box ho-empty">No rooms on the current board</div>}
    <section className="si-box ho-records">
        <div className="si-heading">
          <div><h2>{byDepartment ? departments[department as Department] : scopes[scope]}</h2>
            <small role="status">{rows.length} of {countLabel(base.length, "record")}</small></div>
          {!byDepartment && <SlidingRail active={scope} role="group" aria-label="Operational views" scrollControls>
            {(["attention", "impact", "all"] as const).map(key => <button key={key} aria-pressed={scope === key} onClick={() => choose(key)}>
              {key === "attention" ? "Attention" : key === "impact" ? "Room impact" : "All"}
            </button>)}
          </SlidingRail>}
        </div>
        <div className="ho-tools">
          {care && <CareSwitch value={careView} onChange={setCareView} />}
          <HavenSearchInput label="Search records" placeholder="Search room, issue or reference" value={search} onValueChange={setSearch} debounceMs={140} />
          <HavenSelect ariaLabel="Sort records" options={options({ priority: "Priority first", oldest: "Oldest first", recent: "Newest first" })} value={sort} onChange={setSort} />
          <button className="si-button" aria-expanded={filters} onClick={() => showFilters(!filters)}>
            <SlidersHorizontal size={15} aria-hidden />Filters{(department && !byDepartment || urgency || status) && " applied"}
          </button>
          {filtered && <button className="si-button" onClick={reset}>Reset</button>}
          {filters && <div className="ho-controls">
            {!byDepartment && <>
              <HavenSelect value={scope} ariaLabel="Operating view" options={scopeOptions} onChange={value => choose(value as Scope)} />
              <HavenSelect value={department} ariaLabel="Department" options={options({ "": "All departments", ...departments })} onChange={key => {setDepartment(key); setStatus("");}} />
            </>}
            <HavenSelect ariaLabel="Urgency" options={options({ "": "Any urgency", attention: "Needs attention", critical: "Critical", overdue: "Overdue" })} value={urgency} onChange={setUrgency} />
            <HavenSelect ariaLabel="Status" options={[{ value: "", label: "All statuses" }, ...statuses.map(value => ({ value, label: readable(value) }))]} value={status} onChange={setStatus} />
          </div>}
        </div>
        {!rows.length ? <div className="ho-empty"><strong>No matching records</strong>
          {filtered && <button className="si-button" onClick={reset}>Reset filters</button>}
          {!byDepartment && scope !== "all" && <button className="si-button" onClick={() => choose("all")}>Show all records</button>}
        </div> : care ? <OwnerRoomCare view={careView} rows={rows} linked={linked} format={format} today={data.today} />
          : service ? <OwnerRequests rows={rows} review={reviewId} format={format} />
          : stock ? <OwnerStock rows={rows} review={reviewId} view={stockView} change={setStockView} />
          : repairs ? <OwnerRepairs rows={rows} linked={linked} format={format} review={reviewId} view={repairView} onChange={setRepairView} />
          : <Watch key={JSON.stringify([scope, department, search, status, urgency, sort])} rows={rows} showMap={showMap} {...context} />}
    </section>
    {detail && <Detail key={detail.id} row={detail} {...context} close={() => setPath([])}
      back={path.length > 1 ? () => setPath(prev => prev.slice(0, -1)) : undefined} />}
    {byDepartment && <section className="si-box ho-governance">
      <Building2 size={19} aria-hidden />
      <div><h2>Management</h2><small>{management ? management.pending + " pending manager review · " + management.owner + " awaiting Owner" : "Approval counts unavailable"}</small></div>
      <button className="si-button" onClick={() => open("exceptions")}>Review exceptions</button>
      <div><h2>Accounting</h2><small>{accounting ? pesos(accounting.outstanding) + " outstanding · " + pesos(accounting.refunds) + " refunded" : "Financial summary unavailable"}</small></div>
      <button className="si-button" onClick={() => open("financial")}>Haven Money</button>
    </section>}
  </div>;
}
