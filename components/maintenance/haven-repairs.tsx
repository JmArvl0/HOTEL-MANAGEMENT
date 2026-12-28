"use client";

import { useId, useRef, useState } from "react";
import { ArrowLeftRight, BedDouble, CalendarClock, ChevronDown, ClipboardList, MessageSquare, PackageOpen, Plus, RefreshCw, Repeat2, SlidersHorizontal } from "lucide-react";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { useRecords } from "@/components/ui/use-records";
import type { MaintenanceHome } from "@/lib/maintenance-home";
import { blocksRoom, isFinished, isWaiting, placeOf, priorityOf, sortRepairs, type Repair, type RepairAction } from "@/lib/repairs";
import type { Role } from "@/lib/types";
import { RepairDialog, type SaveRepair } from "./repair-dialog";
import { sendRepairStep } from "./save-repair";
import { RepairLayouts } from "./repair-layouts";
import { RepairMap } from "./repair-map";
import { Dispatch, RouteView } from "./repair-dispatch";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "./haven-repairs.css";
import "./repair-dispatch.css";

const FINISHED: Partial<Record<RepairAction, string>> = { close: "Order closed", defer: "Repair on hold", progress: "Update saved", cancel: "Repair cancelled", escalate: "Priority raised", handover: "Repair handed over" };
const destinations = [
  ["overview", "My shift", ClipboardList], ["guest_requests", "Guest requests", MessageSquare],
  ["housekeeping_tasks", "Housekeeping", BedDouble], ["inventory", "Supplies", PackageOpen],
  ["team_operations", "Shift handover", ArrowLeftRight],
] as const;
type Destination = (typeof destinations)[number][0];
type Props = {
  items: Repair[]; role: Role; actorId: string; search: string; setSearch: (value: string) => void; onReport?: () => void; reload: () => Promise<void>;
  onRoom?: (order: Repair) => void; canOpen?: (target: Destination) => boolean; onOpenWork?: (target: Destination, search?: string) => void;
};
const day = (value: string) => new Date(value).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });

export default function HavenRepairs({ items, role, actorId, search, setSearch, onReport, reload, onRoom, canOpen, onOpenWork }: Props) {
  const [revision, setRevision] = useState(0);
  const [source, setSource] = useState(items);
  const [home, setHome] = useState<MaintenanceHome>();
  const [view, setView] = useState(0);
  const [show, setShow] = useState("all");
  const [picked, pick] = useState("");
  const [openId, setOpenId] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [refining, refine] = useState(false);
  const [priority, setPriority] = useState("");
  const [floor, setFloor] = useState("");
  const shell = useRef<HTMLElement>(null);
  const uid = useId();
  const feedback = useToasts();
  if (items !== source) { setSource(items); setRevision(value => value + 1); }
  const check = useRecords<MaintenanceHome>("/api/maintenance/home", revision);
  if (check.data && check.data !== home) setHome(check.data);
  const facts = check.failed || !home ? null : new Map(home.orders.map(order => [order.id, order]));
  const ranking = facts && new Map(home!.orders.map((order, index) => [order.id, index]));
  const floors = new Map(home?.rooms.map(room => [room.number, String(room.floor)]));
  const all = sortRepairs(items, ranking), open = all.filter(order => !isFinished(order));
  const views: [string, string, Repair[]][] = [["all", "All open", open],
    ...(role === "maintenance" ? [["mine", "Mine", open.filter(order => order.assigned_user_id === actorId)] as [string, string, Repair[]]] : []),
    ["blocked", "Blocked", open.filter(order => order.room_number && blocksRoom(order))],
    ["free", "Unclaimed", open.filter(order => !order.assigned_user_id)], ["waiting", "On hold", open.filter(isWaiting)], ["finished", "Finished", all.filter(isFinished)]];
  const text = search.trim().toLowerCase();
  // A direct search must still find a closed order from another workspace.
  const pool = text && show === "all" ? all : views.find(([key]) => key === show)?.[2] ?? open;
  const matches = pool.filter(order => (!text || [order.id, placeOf(order), order.issue, order.category, order.assignee].join(" ").toLowerCase().includes(text))
    && (!priority || priorityOf(order) === priority)
    && (!floor || (floor === "shared" ? !order.room_number : floors.get(order.room_number ?? "") === floor)));
  const selected = matches.find(order => order.id === picked) ?? matches[0];
  const dialog = items.find(order => order.id === openId);
  const services = home?.preventive ? [...home.preventive.overdue, ...home.preventive.dueSoon] : [];
  const links = destinations.filter(([key]) => onOpenWork && canOpen?.(key) && (key !== "overview" || role === "maintenance"));
  const filtered = !!(priority || floor || text || show !== "all");

  async function refresh() {
    setRefreshing(true);
    try { await reload(); setRevision(value => value + 1); setNow(Date.now()); }
    finally { setRefreshing(false); }
  }
  const save: SaveRepair = async (order, action, payload) => {
    try { await sendRepairStep(order, action, payload); } catch (problem) { void reload(); throw problem; }
    if (action in FINISHED) {
      feedback.push({ title: `${FINISHED[action]}: ${placeOf(order)}`, tone: "success" });
      setOpenId("");
    }
    await reload();
  };
  function switchTo(index: number) {
    setView(index);
    document.getElementById(`${uid}-tab-${index}`)?.focus();
  }
  const choose = (next: string) => { setShow(next); pick(""); };
  function clear() { setSearch(""); choose("all"); setPriority(""); setFloor(""); }
  function edit(order: Repair) { pick(order.id); setOpenId(order.id); }
  function select(order: Repair) {
    const width = shell.current?.clientWidth;
    if (width && width < 760) edit(order);
    else pick(order.id);
  }
  const shared = { orders: matches, order: selected, actorId, role, now, floors, facts, edit, onRoom, pick };

  return <section ref={shell} className="si-workspace repair-desk" aria-label="Haven Repairs">
    <header className="rd-header"><h1>Maintenance</h1>
      <RepairLayouts uid={uid} view={view} onChange={setView} />
      <div className="rd-actions">
        <button className="si-button" title="Refresh repairs" aria-label="Refresh repairs" disabled={refreshing} onClick={() => void refresh()}><RefreshCw size={17} aria-hidden /></button>
        {onReport && role === "maintenance" && <button className="si-button primary" onClick={onReport} aria-label="Report issue"><Plus size={18} aria-hidden /><span>Report issue</span></button>}
      </div>
    </header>
    {check.failed && <div className="si-box rd-failure" role="alert"><p><strong>Guest arrivals could not be checked</strong> Repairs are sorted by priority and age.</p><button className="si-button" onClick={check.retry}><RefreshCw size={16} aria-hidden />Try again</button></div>}
    <div className="rd-tools">
      <div className="rd-filters" role="group" aria-label="Show only">{views.map(([key, name, list]) =>
        <button type="button" key={key} aria-pressed={show === key} onClick={() => choose(key)}>{name}{key !== "finished" && <span>{list.length}</span>}</button>)}</div>
      <select aria-label="Work order filter" value={show} onChange={event => choose(event.target.value)}>{views.map(([key, name, list]) => <option key={key} value={key}>{name} · {list.length}</option>)}</select>
      <div className="rd-lookup"><HavenSearchInput value={search} onValueChange={value => { setSearch(value); pick(""); }} label="Find a repair" placeholder="Search room or issue" />
        <button className="si-button" type="button" aria-expanded={refining} aria-label="Filter repairs" title="Filter repairs" onClick={() => refine(!refining)}><SlidersHorizontal size={17} aria-hidden /></button>
      </div>
    </div>
    {(refining || floor || priority) && <div className="rd-refine">
      {refining ? <><label>Priority<select value={priority} onChange={e => setPriority(e.target.value)}><option value="">All priorities</option>
        {["Critical", "Urgent", "High", "Normal", "Low"].map(p => <option key={p} value={p.toLowerCase()}>{p}</option>)}</select></label>
        <label>Location<select value={floor} onChange={e => setFloor(e.target.value)}><option value="">All locations</option>
          {[...new Set(floors.values())].sort((a, b) => Number(a) - Number(b)).map(value => <option key={value} value={value}>Floor {value}</option>)}<option value="shared">Shared areas</option></select></label></>
        : <span>{[priority && (priority + " priority"), floor === "shared" ? "Shared areas" : floor && `Floor ${floor}`].filter(Boolean).join(" · ")}</span>}
      <button className="si-link" onClick={clear}>Reset filters</button>
    </div>}
    <div id={uid} role="tabpanel" aria-labelledby={`${uid}-tab-${view}`} className="rd-stage" key={view}>
      {view === 1 && !home && !check.failed ? <div role="status" aria-label="Loading the floor map"><HavenSkeletonCard hasHeader /></div>
        : view === 1 && (matches.length || (!filtered && home)) ? <RepairMap orders={matches} rooms={home?.rooms ?? []} facts={facts} filtered={filtered} onOpen={edit}
          onList={number => { clear(); setSearch(`Room ${number}`); switchTo(0); }} />
        : !matches.length ? <div className="si-box si-empty"><h2>{filtered ? "No matching repairs" : "No open repairs"}</h2>{filtered && <button className="si-button" onClick={clear}>Show all open</button>}</div>
        : view === 2 ? <RouteView {...shared} /> : <Dispatch {...shared} select={select} />}
    </div>
    <div className="rd-related">
      {links.map(([key, name, Icon]) => <button key={key} className="si-link" onClick={() => onOpenWork?.(key)}><Icon size={17} aria-hidden />{name}</button>)}
      {!check.failed && !!home?.repeats.length && <details><summary><Repeat2 size={17} aria-hidden />Repeat issues<ChevronDown size={15} aria-hidden /></summary>
        <div><small>Same room and problem in the last 90 days</small>{home.repeats.map(item => <p key={item.room + item.category}><b>Room {item.room} · {item.category}</b> {item.orders} times · Last reported {day(item.lastAt)}{item.open ? ` · ${item.open} still open` : ""}</p>)}</div></details>}
      {!check.failed && services.length > 0 && <details><summary><CalendarClock size={17} aria-hidden />Service due<ChevronDown size={15} aria-hidden /></summary>
        <div><small>Planned service does not block a room.</small>{services.map(item => <p key={item.id}><b>{item.name} {item.place && "· " + item.place}</b> {day(item.dueDate)} · {item.days < 0 ? `${-item.days} ${item.days === -1 ? "day" : "days"} late` : item.days === 0 ? "Today" : `In ${item.days} ${item.days === 1 ? "day" : "days"}`}</p>)}</div></details>}
    </div>
    <ToastStack controller={feedback} />
    {dialog && <RepairDialog key={dialog.id} order={dialog} role={role} actorId={actorId} impact={facts?.get(dialog.id)} now={now} save={save} onClose={() => setOpenId("")} />}
  </section>;
}
