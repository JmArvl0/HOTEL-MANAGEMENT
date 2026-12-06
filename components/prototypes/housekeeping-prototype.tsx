"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft, ArrowRight, BedDouble, Check, CheckCircle2, ClipboardCheck,
  ClipboardList, Clock3, Filter, LockKeyhole, Moon, RotateCcw, Search,
  ShieldAlert, Sun, Wrench,
} from "lucide-react";
import "./housekeeping-prototype.css";

type Role = "housekeeping" | "front_desk" | "manager" | "maintenance" | "owner";
type Stage = "dirty" | "cleaning" | "inspection" | "reclean" | "maintenance" | "cleanup" | "ready" | "dnd";
type FilterKey = "all" | "arrivals" | "mine" | "inspection" | "blocked" | "ready";
type Room = {
  number: number;
  type: string;
  stage: Stage;
  arrival?: string;
  arrivalMinute?: number;
  assignee?: string;
  priority?: boolean;
  task: string;
  note: string;
  history: string[];
};

const roleNames: Record<Role, string> = {
  housekeeping: "Housekeeping", front_desk: "Front Desk", manager: "Manager",
  maintenance: "Maintenance", owner: "Owner",
};
const roleOrder: Role[] = ["housekeeping", "front_desk", "manager", "maintenance", "owner"];
const sampleRooms: Room[] = [
  { number: 304, type: "Deluxe King", stage: "dirty", arrival: "2:00 PM", arrivalMinute: 14 * 60, priority: true, task: "Checkout cleaning", note: "Early check-in requested. Replace extra pillows before inspection.", history: ["10:35 AM · Checkout opened turnover task"] },
  { number: 205, type: "Deluxe Twin", stage: "inspection", arrival: "2:30 PM", arrivalMinute: 14 * 60 + 30, assignee: "Ana Reyes", task: "Checkout cleaning", note: "Cleaning completed. Inspection is still required before room release.", history: ["11:52 AM · Ana Reyes completed cleaning", "9:46 AM · Checkout opened turnover task"] },
  { number: 412, type: "Executive Suite", stage: "cleaning", arrival: "3:00 PM", arrivalMinute: 15 * 60, assignee: "Mara Santos", task: "Checkout cleaning", note: "Restock the minibar and replace both robes.", history: ["11:57 AM · Mara Santos started cleaning", "10:20 AM · Checkout opened turnover task"] },
  { number: 417, type: "Deluxe King", stage: "maintenance", arrival: "3:30 PM", arrivalMinute: 15 * 60 + 30, task: "Checkout cleaning", note: "WO-1042: leaking shower valve. Maintenance owns the repair. A cleanup task follows resolution.", history: ["11:08 AM · Maintenance restriction recorded", "10:52 AM · Checkout opened turnover task"] },
  { number: 301, type: "Deluxe King", stage: "ready", arrival: "1:00 PM", arrivalMinute: 13 * 60, assignee: "Mara Santos", task: "Checkout cleaning", note: "Inspection passed. The room is available for Front Desk readiness checks.", history: ["10:28 AM · Housekeeping inspection passed; room ready", "10:02 AM · Cleaning completed"] },
  { number: 315, type: "Deluxe King", stage: "dnd", assignee: "Mara Santos", task: "Stayover cleaning", note: "Guest requested privacy. Front Desk must clear Do Not Disturb before routine service resumes.", history: ["9:20 AM · Do Not Disturb recorded for in-house stay"] },
];
const labels: Record<Stage, string> = {
  dirty: "To clean", cleaning: "Cleaning", inspection: "Inspection needed", reclean: "Reclean needed",
  maintenance: "Maintenance hold", cleanup: "Cleanup needed", ready: "Ready", dnd: "Do Not Disturb",
};
const filters: { key: FilterKey; label: string }[] = [
  { key: "all", label: "All rooms" }, { key: "arrivals", label: "Arrival watch" },
  { key: "mine", label: "My tasks" }, { key: "inspection", label: "To inspect" },
  { key: "blocked", label: "Blocked" }, { key: "ready", label: "Ready" },
];
const isBlocked = (room: Room) => room.stage === "maintenance" || room.stage === "dnd";
const isArrivalWatch = (room: Room) => Boolean(room.arrivalMinute && room.arrivalMinute <= 15 * 60 + 15 && room.stage !== "ready");
const initialRooms = () => sampleRooms.map(room => ({ ...room, history: [...room.history] }));

function roleGuidance(role: Role, room: Room) {
  if (room.stage === "ready") return role === "front_desk"
    ? "Housekeeping released this room. Complete the reservation's remaining readiness and check-in checks in Front Desk."
    : "Housekeeping inspection passed. The room status is ready; Front Desk still owns check-in.";
  if (room.stage === "maintenance") return role === "maintenance"
    ? "Resolve the work order in Maintenance. A cleanup task will still be needed before Housekeeping can release the room."
    : "Maintenance owns the restriction. Keep this room out of the ready pool until repair, cleanup and inspection finish.";
  if (room.stage === "dnd") return role === "front_desk"
    ? "Coordinate the guest's privacy instruction in the stay record before routine service can resume."
    : "Do Not Disturb is active for this stay. Routine cleaning must wait for the recorded instruction to clear.";
  if (room.stage === "inspection") return role === "housekeeping"
    ? "Inspect the room and record pass or fail. Cleaning alone cannot release it for arrival."
    : "Cleaning is complete. Housekeeping inspection is the remaining room-release step.";
  if (room.stage === "cleaning") return role === "housekeeping"
    ? "Finish the cleaning checklist. This turnover then waits for inspection."
    : "Cleaning is in progress. The room remains unavailable until Housekeeping inspection passes.";
  if (role === "housekeeping") return "Claim this task, clean the room, then record the inspection result.";
  if (role === "manager") return "Review arrival risk and adjust task priority if needed. Housekeeping retains the release decision.";
  return "Housekeeping owns the next room-care step. The ready state updates only after inspection passes.";
}

function readiness(room: Room) {
  switch (room.stage) {
    case "ready": return { title: "Ready for arrival", state: "Clean · Available", owner: "Housekeeping" };
    case "inspection": return { title: "Release pending", state: "Inspection pending", owner: "Housekeeping" };
    case "cleaning": return { title: "Cleaning in progress", state: "Cleaning", owner: "Housekeeping" };
    case "reclean": return { title: "Reclean required", state: "Not available for check-in", owner: "Housekeeping" };
    case "maintenance": return { title: "Out of service", state: "Repair hold", owner: "Maintenance" };
    case "cleanup": return { title: "Cleanup required", state: "Dirty · Vacant", owner: "Housekeeping" };
    case "dnd": return { title: "Service paused", state: "Occupied · Privacy hold", owner: "Front Desk + Housekeeping" };
    case "dirty": return { title: "Not ready for arrival", state: "Dirty · Vacant", owner: "Housekeeping" };
  }
}

function arrivalHint(room: Room) {
  if (room.arrivalMinute === undefined) return "No arrival scheduled";
  const minutes = room.arrivalMinute - (12 * 60 + 15);
  if (minutes <= 0) return "Arrival time reached";
  const hours = Math.floor(minutes / 60);
  const remaining = `${hours ? `${hours}h ` : ""}${minutes % 60 ? `${minutes % 60}m` : ""}`.trim();
  return `${remaining} remaining`;
}

function handoffDecision(room: Room, role: Role) {
  if (room.stage === "inspection") return {
    title: "Inspection is the release gate",
    detail: role === "housekeeping" ? "Pass to release the room, or fail to request reclean." : roleGuidance(role, room),
  };
  const titles: Record<Stage, string> = {
    dirty: "Cleaning is the next step", cleaning: "Cleaning is underway",
    inspection: "Inspection is the release gate", reclean: "Reclean before release",
    maintenance: "Repair holds room release", cleanup: "Cleanup follows the repair",
    ready: "Ready for Front Desk", dnd: "Guest privacy pauses service",
  };
  return { title: titles[room.stage], detail: roleGuidance(role, room) };
}

function progressState(stage: Stage, index: number): "done" | "current" | "pending" {
  if (stage === "ready") return "done";
  const current = stage === "inspection" ? 2 : 1;
  return index < current ? "done" : index === current ? "current" : "pending";
}

export default function HousekeepingPrototype() {
  const [role, setRole] = useState<Role>("housekeeping");
  const [rooms, setRooms] = useState(initialRooms);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");
  const [selectedNumber, setSelectedNumber] = useState(205);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [failOpen, setFailOpen] = useState(false);
  const [failReason, setFailReason] = useState("");
  const [mobileDetail, setMobileDetail] = useState(true);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    if (mobileDetail && window.innerWidth <= 1000) {
      document.querySelector(".hkp-detail")?.scrollIntoView?.({ block: "start" });
    }
  }, [mobileDetail, selectedNumber]);

  const matches = (room: Room) => {
    if (filter === "arrivals" && !isArrivalWatch(room)) return false;
    if (filter === "mine" && !(role === "housekeeping" && room.assignee === "Mara Santos" && room.stage !== "ready")) return false;
    if (filter === "inspection" && room.stage !== "inspection") return false;
    if (filter === "blocked" && !isBlocked(room)) return false;
    if (filter === "ready" && room.stage !== "ready") return false;
    return `${room.number} ${room.type} ${room.task} ${room.assignee ?? ""}`.toLowerCase().includes(query.trim().toLowerCase());
  };
  const shown = rooms.filter(matches).sort((a, b) =>
    Number(a.stage === "ready") - Number(b.stage === "ready") ||
    Number(isBlocked(a)) - Number(isBlocked(b)) ||
    (a.arrivalMinute ?? Infinity) - (b.arrivalMinute ?? Infinity) || a.number - b.number,
  );
  const selected = shown.find(room => room.number === selectedNumber) ?? shown[0];
  const selectedReadiness = selected ? readiness(selected) : null;
  const selectedDecision = selected ? handoffDecision(selected, role) : null;
  const arrivalWatch = rooms.filter(isArrivalWatch).length;
  const inspections = rooms.filter(room => room.stage === "inspection").length;
  const held = rooms.filter(isBlocked).length;
  const ready = rooms.filter(room => room.stage === "ready").length;

  function changeFilter(value: FilterKey) { setFilter(value); setMobileDetail(false); setFailOpen(false); }
  function changeRole(value: Role) { setRole(value); setFilter("all"); setQuery(""); setMobileDetail(true); setFailOpen(false); setAnnouncement(`Previewing ${roleNames[value]}. Sample room states are shared.`); }
  function reset() { setRooms(initialRooms()); setFilter("all"); setQuery(""); setSelectedNumber(205); setFailOpen(false); setMobileDetail(true); setAnnouncement("Sample room states reset."); }
  function updateRoom(number: number, action: "claim" | "start" | "complete" | "pass" | "fail" | "prioritize" | "resolve") {
    setRooms(current => current.map(room => {
      if (room.number !== number) return room;
      const next = { ...room, history: [...room.history] };
      let event = "";
      if (action === "claim") { next.assignee = "Mara Santos"; event = "12:15 PM · Mara Santos claimed the task"; }
      if (action === "start") { next.stage = "cleaning"; event = "12:15 PM · Mara Santos started cleaning"; }
      if (action === "complete") { next.stage = "inspection"; event = "12:15 PM · Cleaning complete; inspection pending"; }
      if (action === "pass") { next.stage = "ready"; next.note = "Inspection passed. The room is available for Front Desk readiness checks."; event = "12:15 PM · Housekeeping inspection passed; room ready"; }
      if (action === "fail") { next.stage = "reclean"; next.assignee = undefined; next.task = "Reclean"; next.priority = true; next.note = failReason.trim(); event = `12:15 PM · Inspection failed; reclean requested: ${failReason.trim()}`; }
      if (action === "prioritize") { next.priority = !next.priority; event = `12:15 PM · Manager ${next.priority ? "raised" : "returned"} task priority`; }
      if (action === "resolve") { next.stage = "cleanup"; next.task = "Maintenance cleanup"; next.note = "Work order resolved. Housekeeping cleanup and inspection are still required."; event = "12:15 PM · Maintenance resolved work order; cleanup task opened"; }
      next.history.unshift(event);
      return next;
    }));
    setFailOpen(false); setFailReason("");
    setAnnouncement(`Room ${number}: ${action === "pass" ? "inspection passed and ready" : action === "resolve" ? "repair resolved; cleanup needed" : action === "fail" ? "reclean requested" : `${action} recorded`}.`);
  }

  return <div className={`hkp-shell hkp-${theme}`}>
    <aside className="hkp-nav" aria-label="Prototype staff navigation">
      <div className="hkp-brand"><span aria-hidden="true">H</span><div><strong>HAVEN</strong><small>HOTEL MANAGEMENT</small></div></div>
      <span className="hkp-nav-heading">OPERATIONS</span>
      <div className="hkp-nav-link"><BedDouble size={17} aria-hidden="true" /> Room Management</div>
      <div className="hkp-nav-link hkp-nav-current"><ClipboardList size={17} aria-hidden="true" /> {role === "maintenance" ? "Room Management" : role === "owner" ? "Executive Operations" : "Housekeeping"}</div>
      <div className="hkp-nav-link"><Wrench size={17} aria-hidden="true" /> Maintenance</div>
      <p className="hkp-nav-foot">Design prototype · sample records</p>
    </aside>
    <div className="hkp-main">
      <header className="hkp-topbar">
        <div><small>OPERATIONS / {role === "maintenance" ? "ROOM MANAGEMENT" : role === "owner" ? "EXECUTIVE OPERATIONS" : "HOUSEKEEPING"}</small><strong>Room readiness desk</strong></div>
        <div className="hkp-top-actions">
          <label htmlFor="hkp-role">Preview as</label>
          <select id="hkp-role" value={role} onChange={event => changeRole(event.target.value as Role)}>{roleOrder.map(value => <option value={value} key={value}>{roleNames[value]}</option>)}</select>
          <button type="button" onClick={reset} aria-label="Reset sample rooms" title="Reset sample rooms"><RotateCcw size={17} /></button>
          <button type="button" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}><span aria-hidden="true">{theme === "light" ? <Moon size={17} /> : <Sun size={17} />}</span></button>
        </div>
      </header>
      <main className="hkp-content">
        <div className="hkp-demo"><ShieldAlert size={16} aria-hidden="true" /><span><strong>Prototype only.</strong> Changes stay in this browser page. Switch accounts to see the same sample room state.</span></div>
        <div className="hkp-heading"><div><span>SHIFT WORKSPACE</span><h1>{role === "maintenance" ? "Room readiness" : role === "owner" ? "Room readiness overview" : "Housekeeping"}</h1><p>Move rooms from checkout to ready, with a clear handoff for every team.</p></div><div className="hkp-clock"><Clock3 size={18} aria-hidden="true" /><div><small>SAMPLE HOTEL TIME</small><strong>12:15 PM · 5 Dec 2026</strong></div></div></div>
        <div className="hkp-summary" aria-label="Room readiness summary">
          <button type="button" onClick={() => changeFilter("arrivals")} aria-pressed={filter === "arrivals"}><span>Arrival watch</span><strong>{arrivalWatch}</strong><small>Due by 3:15 PM, still not ready</small></button>
          <button type="button" onClick={() => changeFilter("inspection")} aria-pressed={filter === "inspection"}><span>Waiting for inspection</span><strong>{inspections}</strong><small>Cleaning done, release pending</small></button>
          <button type="button" onClick={() => changeFilter("blocked")} aria-pressed={filter === "blocked"}><span>Blocked rooms</span><strong>{held}</strong><small>Repair or privacy instruction</small></button>
          <button type="button" onClick={() => changeFilter("ready")} aria-pressed={filter === "ready"}><span>Ready for Front Desk</span><strong>{ready}</strong><small>Inspection passed</small></button>
        </div>
        <div className={`hkp-workspace${mobileDetail ? " hkp-detail-open" : ""}`}>
          <section className="hkp-panel hkp-queue" aria-labelledby="hkp-queue-title">
            <div className="hkp-panel-head"><div><span>ROOM TURNOVER</span><h2 id="hkp-queue-title">Shared room queue <small>{shown.length}</small></h2></div><Filter size={17} aria-hidden="true" /></div>
            <label className="hkp-search"><Search size={16} aria-hidden="true" /><span className="hkp-sr-only">Search rooms or staff</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search room or staff" /></label>
            <div className="hkp-filters" aria-label="Filter rooms">{filters.filter(item => item.key !== "mine" || role === "housekeeping").map(item => <button type="button" key={item.key} aria-pressed={filter === item.key} onClick={() => changeFilter(item.key)}>{item.label}</button>)}</div>
            <div className="hkp-rows">{shown.length ? shown.map(room => <button type="button" className="hkp-row" key={room.number} aria-current={selected?.number === room.number} onClick={() => { setSelectedNumber(room.number); setMobileDetail(true); setFailOpen(false); }}>
              <span className="hkp-row-top"><strong>Room {room.number}</strong><span className={`hkp-stage hkp-stage-${room.stage}`}>{labels[room.stage]}</span></span>
              <span className="hkp-row-mid">{room.task} · {room.type}</span>
              <span className="hkp-row-bottom"><span>{room.arrival ? `Arrival ${room.arrival}` : "In-house guest"}</span><span>{room.priority && room.stage !== "ready" ? "Priority · " : ""}{room.assignee ?? (room.stage === "maintenance" ? "Maintenance" : "Unassigned")}</span></span>
            </button>) : <div className="hkp-empty"><Search size={24} aria-hidden="true" /><strong>No matching rooms</strong><span>Try another filter or search.</span></div>}</div>
            <div className="hkp-queue-foot">Sample room records · Status changes follow the same room across accounts.</div>
          </section>
          <section className="hkp-panel hkp-detail" aria-label="Selected room handoff">
            {selected ? <>
              <button type="button" className="hkp-back" onClick={() => { setMobileDetail(false); if (window.innerWidth <= 1000) window.scrollTo(0, 0); }}><ArrowLeft size={16} aria-hidden="true" /> Back to rooms</button>
              <div className="hkp-detail-head"><div><span>ROOM HANDOFF</span><h2>Room {selected.number}</h2><p>{selected.type} · {selected.task}</p></div><span className={`hkp-stage hkp-stage-${selected.stage}`}>{labels[selected.stage]}</span></div>
              <div className="hkp-detail-scroll">
                <div className="hkp-operational-summary">
                  <section className="hkp-decision-card" data-stage={selected.stage} aria-label={`Room readiness: ${selectedReadiness?.title}. ${selectedReadiness?.state}`}>
                    <h3>{selectedDecision?.title}</h3>
                    <p>{selectedDecision?.detail}</p>
                  </section>
                  <section className="hkp-arrival-card" aria-label="Next arrival" data-watch={isArrivalWatch(selected)}>
                    <span>NEXT ARRIVAL</span>
                    <strong>{selected.arrival ?? "In-house stay"}</strong>
                    <p>{arrivalHint(selected)}</p>
                  </section>
                </div>
                {selected.task !== "Stayover cleaning" && <ol className="hkp-progress" aria-label="Room turnover progress">{["Checkout", "Cleaning", "Inspection", "Ready"].map((step, index) => {
                  const state = progressState(selected.stage, index);
                  return <li key={step} data-state={state} aria-current={state === "current" ? "step" : undefined}><span className="hkp-progress-mark" aria-hidden="true">{state === "done" ? <Check size={17} /> : null}</span><strong>{step}</strong></li>;
                })}</ol>}
                <dl className="hkp-facts"><div><dt>Responsible team</dt><dd>{selectedReadiness?.owner}</dd></div><div><dt>Task assignee</dt><dd>{selected.assignee ?? "Unassigned"}</dd></div></dl>
                <section className="hkp-note" aria-label="Service notes"><h3>Service notes</h3><p>{selected.note}</p></section>
                <div className="hkp-history"><h3>Recorded activity</h3><ol>{selected.history.map((event, index) => <li key={`${event}-${index}`}>{event}</li>)}</ol></div>
              </div>
              <div className="hkp-detail-foot">
                {role === "housekeeping" && (selected.stage === "dirty" || selected.stage === "reclean" || selected.stage === "cleanup") && (selected.assignee ? selected.assignee === "Mara Santos" ? <button className="hkp-primary" type="button" onClick={() => updateRoom(selected.number, "start")}>Start cleaning <ArrowRight size={16} /></button> : <p>{selected.assignee} owns this task.</p> : <button className="hkp-primary" type="button" onClick={() => updateRoom(selected.number, "claim")}>Claim task <ArrowRight size={16} /></button>)}
                {role === "housekeeping" && selected.stage === "cleaning" && (selected.assignee === "Mara Santos" ? <button className="hkp-primary" type="button" onClick={() => updateRoom(selected.number, "complete")}>Complete cleaning <Check size={16} /></button> : <p>{selected.assignee} is cleaning this room.</p>)}
                {role === "housekeeping" && selected.stage === "inspection" && <div className="hkp-action-group"><button className="hkp-primary" type="button" onClick={() => updateRoom(selected.number, "pass")}>Pass inspection</button><button type="button" onClick={() => setFailOpen(!failOpen)}>Fail / reclean</button></div>}
                {role === "housekeeping" && selected.stage === "inspection" && failOpen && <form className="hkp-fail" onSubmit={event => { event.preventDefault(); if (failReason.trim()) updateRoom(selected.number, "fail"); }}><label htmlFor="hkp-reason">Reason for reclean</label><textarea id="hkp-reason" value={failReason} onChange={event => setFailReason(event.target.value)} required maxLength={500} /><button className="hkp-primary" type="submit" disabled={!failReason.trim()}>Record failed inspection</button></form>}
                {role === "manager" && !["ready", "dnd", "maintenance"].includes(selected.stage) && <button className="hkp-primary" type="button" onClick={() => updateRoom(selected.number, "prioritize")}>{selected.priority ? "Return to normal priority" : "Prioritize task"} <ArrowRight size={16} /></button>}
                {role === "maintenance" && selected.stage === "maintenance" && <button className="hkp-primary" type="button" onClick={() => updateRoom(selected.number, "resolve")}>Preview repair resolution <ArrowRight size={16} /></button>}
                {role === "front_desk" && <p>View only here · Use Bookings and Room Management for Front Desk actions.</p>}
                {role === "owner" && <p>Oversight view · Room-care actions stay with the responsible team.</p>}
                {role === "maintenance" && selected.stage !== "maintenance" && <p>View only here · Maintenance work remains in its work orders.</p>}
                {role === "housekeeping" && (selected.stage === "ready" || selected.stage === "dnd" || selected.stage === "maintenance") && <p>{selected.stage === "ready" ? "Room release recorded." : "Waiting for the responsible team before room care resumes."}</p>}
              </div>
            </> : <div className="hkp-empty"><ClipboardCheck size={26} aria-hidden="true" /><strong>Select a room</strong><span>Room details and the team handoff will appear here.</span></div>}
          </section>
        </div>
        <div className="hkp-flow" aria-label="Room release sequence"><span><ClipboardList size={16} aria-hidden="true" /> Checkout creates task</span><ArrowRight size={15} aria-hidden="true" /><span><BedDouble size={16} aria-hidden="true" /> Housekeeping cleans</span><ArrowRight size={15} aria-hidden="true" /><span><ClipboardCheck size={16} aria-hidden="true" /> Housekeeping inspects</span><ArrowRight size={15} aria-hidden="true" /><span><CheckCircle2 size={16} aria-hidden="true" /> Front Desk sees ready</span><LockKeyhole size={16} aria-hidden="true" /><small>Repair and privacy holds pause release.</small></div>
      </main>
    </div>
    <span className="hkp-sr-only" role="status" aria-live="polite">{announcement}</span>
  </div>;
}
