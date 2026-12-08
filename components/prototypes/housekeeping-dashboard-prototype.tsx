"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle, ArrowRight, BedDouble, Bell, Check, CheckCheck, ChevronRight,
  ClipboardCheck, Clock3, Filter, LayoutDashboard, Menu, Moon, RotateCcw,
  Search, ShieldCheck, Sparkles, Sun, Wrench, X,
} from "lucide-react";
import "./housekeeping-dashboard-prototype.css";

type Stage = "queued" | "cleaning" | "inspection" | "ready" | "blocked" | "reclean" | "completed";
type FilterKey = "mine" | "all" | "arrival" | "inspection" | "blocked";
type Room = {
  id: string;
  number: string;
  floor: string;
  type: string;
  task: string;
  stage: Stage;
  owner: string;
  arrival?: string;
  priority?: boolean;
  note: string;
  context: string;
  activity: string[];
};

const initialRooms: Room[] = [
  { id: "402", number: "402", floor: "4th floor", type: "Deluxe King", task: "Checkout turnover", stage: "queued", owner: "Maria Santos", arrival: "2:00 PM", priority: true, note: "Early arrival confirmed. Please check the bathroom amenities and minibar before handoff.", context: "Guest checked out at 10:12 AM. Front Desk is waiting for a ready room.", activity: ["10:12 AM · Checkout opened turnover", "10:18 AM · Assigned to Maria Santos"] },
  { id: "317", number: "317", floor: "3rd floor", type: "Premier Twin", task: "Final inspection", stage: "inspection", owner: "Maria Santos", arrival: "3:00 PM", priority: true, note: "Cleaning completed by Ana Reyes. Inspect linen, bathroom and room presentation.", context: "Inspection is required before Front Desk can release the room.", activity: ["9:54 AM · Cleaning completed by Ana Reyes", "10:01 AM · Inspection assigned to Maria Santos"] },
  { id: "508", number: "508", floor: "5th floor", type: "Suite", task: "Checkout turnover", stage: "cleaning", owner: "Maria Santos", arrival: "4:00 PM", note: "Extra towels requested for the arriving family.", context: "Cleaning is in progress. Room stays unavailable until inspection passes.", activity: ["9:36 AM · Turnover assigned to Maria Santos", "10:03 AM · Cleaning started"] },
  { id: "212", number: "212", floor: "2nd floor", type: "Superior Queen", task: "Stayover service", stage: "queued", owner: "Maria Santos", note: "Service requested after 11:00 AM. Guest asked for fresh linens.", context: "In-house guest service; do not change room readiness.", activity: ["9:48 AM · Guest request approved", "10:05 AM · Assigned to Maria Santos"] },
  { id: "618", number: "618", floor: "6th floor", type: "Deluxe King", task: "Checkout turnover", stage: "blocked", owner: "Ana Reyes", arrival: "2:30 PM", priority: true, note: "Air-conditioning fault reported during cleaning. Maintenance owns the repair.", context: "Room cannot be released until Maintenance clears the restriction and cleanup is completed.", activity: ["9:40 AM · Turnover assigned to Ana Reyes", "10:14 AM · Maintenance issue reported"] },
  { id: "224", number: "224", floor: "2nd floor", type: "Superior Twin", task: "Checkout turnover", stage: "reclean", owner: "Ana Reyes", note: "Inspection found a bathroom mirror mark. Reclean requested.", context: "The room needs another clean and inspection before release.", activity: ["9:22 AM · Cleaning completed", "10:17 AM · Inspection failed; reclean created"] },
  { id: "409", number: "409", floor: "4th floor", type: "Deluxe King", task: "Checkout turnover", stage: "ready", owner: "Ana Reyes", arrival: "2:00 PM", note: "Inspection passed. Front Desk has been notified.", context: "Ready for Front Desk room assignment.", activity: ["9:12 AM · Cleaning completed", "9:32 AM · Inspection passed; room ready"] },
];

const stageLabel: Record<Stage, string> = {
  queued: "To start", cleaning: "Cleaning", inspection: "Inspect now",
  ready: "Ready", blocked: "Maintenance hold", reclean: "Reclean", completed: "Service done",
};

const filters: { key: FilterKey; label: string }[] = [
  { key: "mine", label: "My work" }, { key: "all", label: "All rooms" },
  { key: "arrival", label: "Arrival watch" }, { key: "inspection", label: "Inspection" },
  { key: "blocked", label: "Blocked" },
];

function matchesFilter(room: Room, filter: FilterKey) {
  return filter === "all" ||
    filter === "mine" && room.owner === "Maria Santos" && room.stage !== "ready" && room.stage !== "completed" ||
    filter === "arrival" && !!room.arrival && room.stage !== "ready" ||
    filter === "inspection" && room.stage === "inspection" ||
    filter === "blocked" && room.stage === "blocked";
}

function nextAction(room: Room) {
  if (room.stage === "queued" || room.stage === "reclean") return room.task === "Stayover service" ? "Start service" : "Start cleaning";
  if (room.stage === "cleaning") return room.task === "Stayover service" ? "Complete service" : "Finish cleaning";
  if (room.stage === "inspection") return "Pass inspection";
  return null;
}

export default function HousekeepingDashboardPrototype() {
  const [rooms, setRooms] = useState(initialRooms);
  const [selectedId, setSelectedId] = useState("402");
  const [filter, setFilter] = useState<FilterKey>("mine");
  const [query, setQuery] = useState("");
  const [dark, setDark] = useState(false);
  const [mobileDetail, setMobileDetail] = useState(false);
  const [recleanOpen, setRecleanOpen] = useState(false);
  const [recleanReason, setRecleanReason] = useState("");
  const [notice, setNotice] = useState("");

  const selected = rooms.find(room => room.id === selectedId) ?? rooms[0];
  const priorityRoom = rooms.find(room => room.priority && room.stage !== "ready" && room.stage !== "blocked");
  const counts = {
    mine: rooms.filter(room => room.owner === "Maria Santos" && room.stage !== "ready" && room.stage !== "completed").length,
    arrival: rooms.filter(room => room.arrival && room.stage !== "ready").length,
    inspection: rooms.filter(room => room.stage === "inspection").length,
    blocked: rooms.filter(room => room.stage === "blocked").length,
    ready: rooms.filter(room => room.stage === "ready").length,
  };
  const shown = useMemo(() => rooms.filter(room => {
    const needle = query.trim().toLowerCase();
    return matchesFilter(room, filter) && (!needle || [room.number, room.task, room.type, room.owner, room.floor].some(value => value.toLowerCase().includes(needle)));
  }), [rooms, filter, query]);

  function scrollToPane(selector: string) {
    if (window.innerWidth > 980) return;
    requestAnimationFrame(() => document.querySelector(selector)?.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    }));
  }

  function chooseFilter(key: FilterKey) {
    setFilter(key);
    setQuery("");
    setMobileDetail(false);
    scrollToPane(".hkd-queue");
    const first = rooms.find(room => matchesFilter(room, key));
    if (first) setSelectedId(first.id);
  }

  function selectRoom(id: string) {
    setSelectedId(id);
    setMobileDetail(true);
    setRecleanOpen(false);
    setRecleanReason("");
    scrollToPane(".hkd-detail");
  }

  function updateStage(id: string, stage: Stage, message: string, detail: string) {
    setRooms(current => current.map(room => room.id === id ? { ...room, stage, context: detail, activity: [...room.activity, "Preview · " + message] } : room));
    setNotice("Sample room " + id + ": " + message + ".");
    setRecleanOpen(false);
    setRecleanReason("");
  }

  function advance(room: Room) {
    if (room.stage === "queued" && room.task === "Stayover service") updateStage(room.id, "cleaning", "stayover service started", "Guest service is in progress. Complete the request when it is done.");
    else if (room.stage === "queued" || room.stage === "reclean") updateStage(room.id, "cleaning", "cleaning started", "Cleaning is in progress. Finish the task to request inspection.");
    else if (room.stage === "cleaning" && room.task === "Stayover service") updateStage(room.id, "completed", "stayover service completed", "Guest service is complete. Room readiness remains unchanged.");
    else if (room.stage === "cleaning") updateStage(room.id, "inspection", "cleaning completed", "Awaiting inspection before Front Desk can release the room.");
    else if (room.stage === "inspection") updateStage(room.id, "ready", "inspection passed", "Ready for Front Desk room assignment.");
  }

  function reset() {
    setRooms(initialRooms);
    setSelectedId("402");
    setFilter("mine");
    setQuery("");
    setMobileDetail(false);
    setRecleanOpen(false);
    setRecleanReason("");
    setNotice("Sample shift reset.");
  }

  return <div className={"hkd-shell" + (dark ? " hkd-dark" : "")}>
    <aside className="hkd-sidebar" aria-label="Preview navigation">
      <div className="hkd-brand"><span className="hkd-brand-mark"><BedDouble size={21} aria-hidden="true" /></span><span><strong>haven<span className="hkd-brand-dot">.</span></strong><small>HOTEL OPERATIONS</small></span></div>
      <div className="hkd-nav-group"><span className="hkd-nav-caption">WORKSPACE</span><div className="hkd-nav-item hkd-nav-active"><LayoutDashboard size={18} aria-hidden="true" /> Dashboard</div><div className="hkd-nav-item"><ClipboardCheck size={18} aria-hidden="true" /> My tasks <span>{counts.mine}</span></div><div className="hkd-nav-item"><BedDouble size={18} aria-hidden="true" /> Rooms</div><div className="hkd-nav-item"><Bell size={18} aria-hidden="true" /> Guest requests</div></div>
      <div className="hkd-nav-group"><span className="hkd-nav-caption">COORDINATION</span><div className="hkd-nav-item"><Wrench size={18} aria-hidden="true" /> Maintenance</div><div className="hkd-nav-item"><ShieldCheck size={18} aria-hidden="true" /> Handover</div></div>
      <div className="hkd-sidebar-bottom"><span className="hkd-online-dot" /> Sample shift <span>· Housekeeping</span></div>
    </aside>

    <div className="hkd-main">
      <header className="hkd-topbar"><div className="hkd-mobile-brand"><span className="hkd-brand-mark"><BedDouble size={19} aria-hidden="true" /></span><strong>haven<span className="hkd-brand-dot">.</span></strong></div><div className="hkd-breadcrumb"><Menu size={16} aria-hidden="true" /><span>Housekeeping</span><ChevronRight size={15} aria-hidden="true" /><strong>Dashboard</strong></div><div className="hkd-top-actions"><span className="hkd-date">TUE, 8 DEC · SAMPLE SHIFT</span><button type="button" onClick={() => setDark(!dark)} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} title={dark ? "Light theme" : "Dark theme"}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button><span className="hkd-avatar" aria-label="Maria Santos account">MS</span></div></header>

      <main className="hkd-content">
        <div className="hkd-demo"><Sparkles size={16} aria-hidden="true" /><span><strong>Dashboard concept</strong> · Sample rooms and local-only actions. No hotel records change here.</span><button type="button" onClick={reset}><RotateCcw size={15} aria-hidden="true" /> Reset demo</button></div>
        <div className="hkd-heading"><div><span className="hkd-kicker">HOUSEKEEPING / SHIFT OVERVIEW</span><h1>Good morning, Maria.</h1><p>Stay ahead of arrivals and move each room to its next handoff.</p></div><div className="hkd-heading-mark"><Clock3 size={18} aria-hidden="true" /><div><small>SHIFT SNAPSHOT</small><strong>10:40 AM</strong></div></div></div>

        <section className="hkd-priority" aria-label="Next priority"><div className="hkd-priority-icon">{priorityRoom ? <AlertCircle size={24} aria-hidden="true" /> : <CheckCheck size={24} aria-hidden="true" />}</div><div className="hkd-priority-copy"><span>{priorityRoom ? "NEXT PRIORITY · ARRIVAL WATCH" : "ARRIVAL HANDOFF"}</span><h2>{priorityRoom ? "Room " + priorityRoom.number + " needs to be ready for a " + priorityRoom.arrival + " arrival." : "Priority arrival rooms are ready or with the next team."}</h2><p>{priorityRoom ? priorityRoom.task + " · " + (priorityRoom.owner === "Maria Santos" ? "Assigned to you" : "Assigned to " + priorityRoom.owner) + " · Front Desk is waiting for the handoff." : "Check the queue for remaining room work and maintenance holds."}</p></div>{priorityRoom && <button type="button" onClick={() => { setFilter("all"); selectRoom(priorityRoom.id); }}><span>Open room {priorityRoom.number}</span><ArrowRight size={18} aria-hidden="true" /></button>}</section>

        <section className="hkd-stats" aria-label="Shift snapshot">
          <button type="button" onClick={() => chooseFilter("mine")} aria-pressed={filter === "mine"}><span className="hkd-stat-icon hkd-stat-icon-blue"><ClipboardCheck size={19} aria-hidden="true" /></span><span>Assigned to me</span><strong>{counts.mine}</strong><small>Open work this shift</small></button>
          <button type="button" onClick={() => chooseFilter("arrival")} aria-pressed={filter === "arrival"}><span className="hkd-stat-icon hkd-stat-icon-amber"><Clock3 size={19} aria-hidden="true" /></span><span>Arrival watch</span><strong>{counts.arrival}</strong><small>Not ready for arrivals</small></button>
          <button type="button" onClick={() => chooseFilter("inspection")} aria-pressed={filter === "inspection"}><span className="hkd-stat-icon hkd-stat-icon-teal"><Search size={19} aria-hidden="true" /></span><span>Awaiting inspection</span><strong>{counts.inspection}</strong><small>Cleaning complete</small></button>
          <button type="button" onClick={() => chooseFilter("blocked")} aria-pressed={filter === "blocked"}><span className="hkd-stat-icon hkd-stat-icon-red"><Wrench size={19} aria-hidden="true" /></span><span>Blocked rooms</span><strong>{counts.blocked}</strong><small>Need coordination</small></button>
        </section>

        <div className={"hkd-workspace" + (mobileDetail ? " hkd-detail-open" : "")}>
          <section className="hkd-queue" aria-labelledby="hkd-queue-title"><div className="hkd-section-head"><div><span className="hkd-kicker">YOUR WORK</span><h2 id="hkd-queue-title">Room queue <small>{shown.length}</small></h2></div><span className="hkd-section-note"><Filter size={15} aria-hidden="true" /> Prioritized by handoff</span></div>
            <div className="hkd-queue-tools"><label className="hkd-search"><Search size={17} aria-hidden="true" /><span className="hkd-sr-only">Search room, task, or teammate</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search room, task, or teammate" /></label><div className="hkd-filter-list" aria-label="Filter room queue">{filters.map(item => <button type="button" key={item.key} aria-pressed={filter === item.key} onClick={() => chooseFilter(item.key)}>{item.label}</button>)}</div></div>
            <div className="hkd-room-list">{shown.length ? shown.map(room => <button type="button" key={room.id} className="hkd-room" aria-current={selected.id === room.id} onClick={() => selectRoom(room.id)}><span className="hkd-room-leading"><span className="hkd-room-icon"><BedDouble size={19} aria-hidden="true" /></span><span><strong>Room {room.number}</strong><small>{room.type} · {room.floor}</small></span></span><span className={"hkd-badge hkd-badge-" + room.stage}>{stageLabel[room.stage]}</span><span className="hkd-room-task">{room.task}{room.priority && room.stage !== "ready" && <span className="hkd-priority-tag">PRIORITY</span>}</span><span className="hkd-room-meta"><span>{room.arrival ? "Arrival " + room.arrival : "In-house service"}</span><span>{room.owner === "Maria Santos" ? "Assigned to you" : room.owner}</span></span><ChevronRight className="hkd-row-chevron" size={17} aria-hidden="true" /></button>) : <div className="hkd-empty"><Search size={25} aria-hidden="true" /><strong>No rooms match</strong><span>Try another filter or search term.</span></div>}</div>
          </section>

          <section className="hkd-detail" aria-label="Selected room handoff"><button type="button" className="hkd-back" onClick={() => { setMobileDetail(false); scrollToPane(".hkd-queue"); }}><ChevronRight size={17} aria-hidden="true" /> Back to room queue</button><div className="hkd-detail-head"><div><span className="hkd-kicker">SELECTED HANDOFF</span><h2>Room {selected.number}</h2><p>{selected.type} · {selected.task}</p></div><span className={"hkd-badge hkd-badge-" + selected.stage}>{stageLabel[selected.stage]}</span></div>
            <div className="hkd-detail-body"><div className={"hkd-decision hkd-decision-" + selected.stage}><div className="hkd-decision-icon">{selected.stage === "ready" || selected.stage === "completed" ? <CheckCheck size={22} aria-hidden="true" /> : selected.stage === "blocked" ? <Wrench size={22} aria-hidden="true" /> : <Clock3 size={22} aria-hidden="true" />}</div><div><small>WHAT HAPPENS NEXT</small><strong>{selected.stage === "queued" || selected.stage === "reclean" ? "Start this task when you are ready." : selected.stage === "cleaning" ? selected.task === "Stayover service" ? "Complete the guest service when done." : "Finish cleaning, then request inspection." : selected.stage === "inspection" ? "Inspect before the room can be released." : selected.stage === "blocked" ? "Wait for Maintenance clearance." : selected.stage === "completed" ? "Guest service is complete." : "Room is ready for Front Desk."}</strong><p>{selected.context}</p></div></div>
              <div className="hkd-facts"><div><small>ROOM</small><strong>{selected.number} · {selected.floor}</strong></div><div><small>ARRIVAL</small><strong>{selected.arrival ?? "In-house guest"}</strong></div><div><small>ASSIGNED TO</small><strong>{selected.owner}</strong></div><div><small>WORK TYPE</small><strong>{selected.task}</strong></div></div>
              <div className="hkd-note"><span><Bell size={16} aria-hidden="true" /> SERVICE NOTE</span><p>{selected.note}</p></div>
              <div className="hkd-activity"><h3>Recorded activity</h3><ol>{selected.activity.map((entry, index) => <li key={index}>{entry}</li>)}</ol></div>
            </div>
            <div className="hkd-detail-actions">{nextAction(selected) && selected.owner === "Maria Santos" ? <button type="button" className="hkd-primary" onClick={() => advance(selected)}>{selected.stage === "inspection" ? <Check size={17} aria-hidden="true" /> : <ArrowRight size={17} aria-hidden="true" />}{nextAction(selected)}</button> : <span>{selected.stage === "blocked" ? "Maintenance owns the next step." : selected.stage === "ready" || selected.stage === "completed" ? "Handoff complete." : "Assigned teammate owns the next step."}</span>}{selected.stage === "inspection" && selected.owner === "Maria Santos" && <button type="button" className="hkd-secondary" aria-expanded={recleanOpen} onClick={() => setRecleanOpen(!recleanOpen)}>Needs reclean</button>}{recleanOpen && selected.stage === "inspection" && <div className="hkd-reclean"><label htmlFor="hkd-reclean-reason">Reason for reclean</label><textarea id="hkd-reclean-reason" value={recleanReason} onChange={event => setRecleanReason(event.target.value)} placeholder="Describe what needs correcting" /><div><button type="button" onClick={() => setRecleanOpen(false)}><X size={15} aria-hidden="true" /> Cancel</button><button type="button" disabled={!recleanReason.trim()} onClick={() => updateStage(selected.id, "reclean", "inspection failed; reclean requested", "Reclean required: " + recleanReason.trim())}>Request reclean</button></div></div>}</div>
          </section>
        </div>
        <footer className="hkd-footer"><span><CheckCheck size={16} aria-hidden="true" /> {counts.ready} sample room{counts.ready === 1 ? "" : "s"} ready for Front Desk</span><span>Prototype for review · no live hotel data</span></footer>
      </main>
      <div className="hkd-toast" role="status" aria-live="polite">{notice}</div>
    </div>
  </div>;
}
