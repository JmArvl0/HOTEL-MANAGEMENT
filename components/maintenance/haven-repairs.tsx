"use client";

import { useState, type KeyboardEvent } from "react";
import { Building2, Plus, RefreshCw } from "lucide-react";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { useRecords } from "@/components/ui/use-records";
import { RepairDialog, type SaveRepair } from "@/components/maintenance/repair-dialog";
import { RepairMap } from "@/components/maintenance/repair-map";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { MaintenanceHome } from "@/lib/maintenance-home";
import { ageText, blocksRoom, isFinished, isWaiting, nextAction, placeOf, priorityOf, sortRepairs, STATUS_TEXT, whyNow, type Repair, type RepairAction } from "@/lib/repairs";
import type { Role } from "@/lib/types";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "./haven-repairs.css";

const BUTTON: Partial<Record<RepairAction, string>> = { assign: "Claim", start: "Start repair", diagnose: "Record cause", resolve: "Mark fixed", close: "Close order", escalate: "Raise priority" };
// These close the dialog. The other steps keep it open on the next one, which already shows the progress.
const FINISHED: Partial<Record<RepairAction, string>> = { close: "Order closed", defer: "Repair on hold", progress: "Update saved", cancel: "Repair cancelled", escalate: "Priority raised" };
const PAGE = 25;
const TABS = ["Map", "List"];
const day = (value: string) => new Date(value).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });

/** Haven Repairs: what to fix first, where the work is, and one next step for each repair. */
export default function HavenRepairs({ items, role, actorId, search, setSearch, onReport, reload }: {
  items: Repair[]; role: Role; actorId: string; search: string; setSearch: (value: string) => void; onReport?: () => void; reload: () => Promise<void>;
}) {
  const [revision, setRevision] = useState(0);
  const [source, setSource] = useState(items);
  const [home, setHome] = useState<MaintenanceHome>();
  // A link to one repair arrives as a search, which belongs to the list.
  const [view, setView] = useState(() => search.trim() ? 1 : 0);
  const [show, setShow] = useState("all");
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const feedback = useToasts();
  // New orders on screen also need a new arrivals check. The last good one stays until it lands.
  if (items !== source) { setSource(items); setRevision(value => value + 1); }
  const check = useRecords<MaintenanceHome>("/api/maintenance/home", revision);
  if (check.data && check.data !== home) setHome(check.data);
  const facts = check.failed || !home ? null : new Map(home.orders.map(order => [order.id, order]));
  const ranking = facts && new Map(home!.orders.map((order, index) => [order.id, index]));

  const all = sortRepairs(items, ranking), open = all.filter(order => !isFinished(order));
  const act = (order: Repair) => nextAction(order, role, actorId);
  const first = open.find(order => !isWaiting(order) && order.status !== "resolved" && (role !== "maintenance" || act(order)));
  const mine = (order: Repair) => order.assigned_user_id === actorId;
  const views: [string, string, Repair[]][] = [["all", "All open", open], ...(role === "maintenance" ? [["mine", "Mine", open.filter(mine)] as [string, string, Repair[]]] : []),
    ["free", "Not claimed", open.filter(order => !order.assigned_user_id)], ["waiting", "On hold", open.filter(isWaiting)], ["blocked", "Rooms blocked", open.filter(order => order.room_number && blocksRoom(order))], ["finished", "Finished", all.filter(isFinished)]];
  const text = search.trim().toLowerCase();
  // Looking for one repair from "All open" also finds finished ones, so a link to an old order still works.
  const pool = text && show === "all" ? all : views.find(([key]) => key === show)![2];
  const matches = pool.filter(order => !text || [order.id, placeOf(order), order.issue, order.category, order.assignee].join(" ").toLowerCase().includes(text));
  const plain = show === "all" && !text;
  const rows = plain ? matches.filter(order => order !== first) : matches;
  const selected = items.find(order => order.id === openId);
  const services = home?.preventive ? [...home.preventive.overdue, ...home.preventive.dueSoon] : [];

  async function refresh() { setRefreshing(true); setNow(Date.now()); await reload(); setRevision(value => value + 1); setRefreshing(false); }
  const save: SaveRepair = async (order, action, payload) => {
    const url = action === "escalate" ? `/api/manager/maintenance/${order.id}/escalate` : `/api/maintenance/orders/${order.id}/${action}`;
    const response = await fetchPublic(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const body = await readResponse(response);
    if (!response.ok) { void reload(); throw new Error(body.error); }
    if (!(action in FINISHED)) { await reload(); return; }
    feedback.push({ title: `${FINISHED[action]}: ${placeOf(order)}`, tone: "success" });
    setOpenId("");
    await reload();
  };
  function tabKey(event: KeyboardEvent) {
    const next = { ArrowRight: 1 - view, ArrowLeft: 1 - view, Home: 0, End: 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault(); setView(next); document.getElementById(`hr-tab-${next}`)?.focus();
  }
  function listRoom(number: string) { setSearch(`Room ${number}`); choose("all"); setView(1); document.getElementById("hr-tab-1")?.focus(); }
  const choose = (next: string) => { setShow(next); setLimit(PAGE); };
  const label = (order: Repair, action: RepairAction) => action === "start" && isWaiting(order) ? "Resume" : BUTTON[action];

  const row = (order: Repair) => { const action = act(order), why = whyNow(order, facts?.get(order.id));
    return <li key={order.id} className="hr-row">
      <span className="hr-place" aria-hidden="true">{order.room_number ?? <Building2 size={20} />}</span>
      <button className="gv-name hr-what" onClick={() => setOpenId(order.id)}><strong><span className="sr-only">{placeOf(order)}: </span>{order.issue}</strong><small>{[!order.room_number && placeOf(order), order.category?.trim(), `${priorityOf(order)} priority`].filter(Boolean).join(", ")}</small></button>
      <span className="hr-why" data-tone={why.tone}>{why.text}</span>
      <span className="hr-status"><b>{STATUS_TEXT[order.status]}</b><small>{[mine(order) ? "You" : order.assignee, !isFinished(order) && ageText(order, now)].filter(Boolean).join(", ")}</small></span>
      {action ? <button className={`si-button${action === "assign" || action === "escalate" ? "" : " primary"}`} aria-label={`${label(order, action)}, ${placeOf(order)}`} onClick={() => setOpenId(order.id)}>{label(order, action)}</button>
        : <button className="si-button hr-view" aria-label={`View, ${placeOf(order)}`} onClick={() => setOpenId(order.id)}>View</button>}</li>; };

  const firstAction = first && act(first);
  return <section className="si-workspace gv hs hr" aria-label="Haven Repairs">
    <header className="si-title"><div><h1>Haven Repairs</h1><p className="gv-muted">{role === "manager" ? "Maintenance does the repair. You can raise its priority." : "What to fix first, and the next step for each repair"}</p></div>
      <div className="si-options"><div className="hs-tabs" role="tablist" aria-label="View">{TABS.map((name, index) => <button key={name} role="tab" id={`hr-tab-${index}`} aria-controls="hr-panel" aria-selected={view === index} tabIndex={view === index ? 0 : -1} onClick={() => setView(index)} onKeyDown={tabKey}>{name}</button>)}</div>
        <button className="si-button" disabled={refreshing} onClick={() => void refresh()}><RefreshCw size={15} aria-hidden />Refresh</button>
        {onReport && <button className="si-button primary" onClick={onReport}><Plus size={16} aria-hidden />Report a problem</button>}</div></header>
    <div className="hs-panel">
      {first ? <section className="gv-hero hr-hero" aria-label="Fix first"><span className="hr-room" aria-hidden="true">{first.room_number ?? <Building2 size={30} />}</span>
        <div><p className="hr-headline"><span className="sr-only">{placeOf(first)}: </span>{first.issue}</p><p>{whyNow(first, facts?.get(first.id)).text}. {priorityOf(first)[0].toUpperCase() + priorityOf(first).slice(1)} priority, {STATUS_TEXT[first.status].toLowerCase()}.</p></div>
        <button className="si-button" onClick={() => setOpenId(first.id)}>{firstAction ? label(first, firstAction) : "View repair"}</button></section>
        : <section className="gv-hero hr-hero" aria-label="Fix first" data-clear><div><p className="hr-headline">{open.length ? "Nothing for you to start now" : "No open repairs"}</p><p>{open.length ? "The open repairs are on hold, with someone else or ready to close." : "Every reported problem is closed."}</p></div></section>}
      {check.failed && <div className="si-box hs-cleared" role="alert"><p><strong>Guest arrivals could not be checked</strong> {home || view ? "Repairs are sorted by priority and age for now." : "The map needs that check, so here is the list."}</p><button className="si-button" onClick={check.retry}><RefreshCw size={15} aria-hidden />Try again</button></div>}
      <div className="hs-panel" id="hr-panel" role="tabpanel" aria-labelledby={`hr-tab-${view}`}>
      {view === 0 && !home && !check.failed && <div role="status" aria-label="Loading the floor map"><HavenSkeletonCard hasHeader /></div>}
      {view === 0 && home && <RepairMap orders={open} rooms={home.rooms} facts={facts} onOpen={order => setOpenId(order.id)} onList={listRoom} />}
      {(view === 1 || !home && check.failed) && items.length > 0 && <><div className="hs-tools"><div className="gv-pills" role="group" aria-label="Show only">{views.map(([key, name, list]) => <button key={key} aria-pressed={show === key} onClick={() => choose(key)}>{name}<b>{list.length}</b></button>)}</div>
        <HavenSearchInput value={search} onValueChange={value => { setSearch(value); setLimit(PAGE); }} label="Find a repair" placeholder="Room or problem" /></div>
      {(rows.length > 0 || !plain) && <section className="si-box hs-list hr-list" aria-label="Repairs">
        <header><h2>{text ? "Matching repairs" : !plain ? views.find(([key]) => key === show)![1] : first && first === open[0] ? "After that" : "Other repairs"}</h2>{plain && <p className="gv-muted">{facts ? "Arriving guests first, then guests in the room, then blocked rooms" : "Blocked rooms first, then priority and age"}</p>}</header>
        {rows.length > 0 ? <><div className="hr-cols" aria-hidden="true"><span>Room</span><span>Problem</span><span>Why now</span><span>Status</span><span>Next step</span></div>
          <ul>{rows.slice(0, limit).map(row)}</ul>
          {rows.length > limit && <button className="si-button hr-more" onClick={() => setLimit(value => value + PAGE)}>Show more, {rows.length - limit} left</button>}</>
          : <div className="si-empty"><h3>Nothing here</h3><p>{text ? "Try another room or word." : "No repair is in this group now."}</p><button className="si-button gv-retry" onClick={() => { setSearch(""); choose("all"); }}>Show all open</button></div>}
      </section>}</>}</div>
      {!check.failed && home && (home.repeats.length > 0 || services.length > 0) && <div className="hr-duo">
        {home.repeats.length > 0 && <section className="si-box hs-list" aria-label="Keeps coming back"><header><h2>Keeps coming back</h2><p className="gv-muted">Same room and problem in 90 days</p></header><ul className="hr-plain">{home.repeats.map(item => <li key={`${item.room}-${item.category}`}><span>Room {item.room}, {item.category.toLowerCase()}</span><b>{item.orders} times</b><small>Last reported {day(item.lastAt)}{item.open ? `, ${item.open} still open` : ""}</small></li>)}</ul></section>}
        {services.length > 0 && <section className="si-box hs-list" aria-label="Service due"><header><h2>Service due</h2><p className="gv-muted">Facilities plans the service. It never blocks a room.</p></header><ul className="hr-plain">{services.map(item => <li key={item.id}><span>{item.name}</span><b data-tone={item.days < 0 ? "bad" : undefined}>{item.days < 0 ? `${-item.days} ${item.days === -1 ? "day" : "days"} late` : item.days === 0 ? "Today" : `In ${item.days} ${item.days === 1 ? "day" : "days"}`}</b><small>{item.place ? `${item.place}, due` : "Due"} {day(item.dueDate)}</small></li>)}</ul></section>}
      </div>}
    </div>
    <ToastStack controller={feedback} />
    {selected && <RepairDialog key={selected.id} order={selected} role={role} actorId={actorId} impact={facts?.get(selected.id)} now={now} save={save} onClose={() => setOpenId("")} />}
  </section>;
}
