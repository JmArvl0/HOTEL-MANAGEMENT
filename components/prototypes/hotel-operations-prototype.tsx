"use client";

import { useState } from "react";
import {
  ArrowLeft, ArrowRight, BellRing, CheckCircle2, ClipboardList, Clock3,
  LayoutDashboard, Moon, RotateCcw, Search, ShieldCheck, Sun,
} from "lucide-react";
import { canAccess, canViewAccountingLedger } from "@/lib/permissions";
import type { Role } from "@/lib/types";
import "./hotel-operations-prototype.css";

type StaffRole = Extract<Role, "front_desk" | "housekeeping" | "maintenance" | "accounting" | "manager" | "owner">;
type Source = "Bookings" | "Room discrepancies" | "Housekeeping" | "Guest requests" | "Maintenance" | "Accounting" | "Operating day" | "Identity review" | "Shift handover";
type Queue = "all" | "mine" | "waiting";
type WorkItem = {
  id: string;
  title: string;
  source: Source;
  reference: string;
  location: string;
  urgency: "now" | "today" | "watch";
  due: string;
  owner: string;
  visibleTo: StaffRole[];
  actionBy: StaffRole[];
  createdBy?: StaffRole;
  summary: string;
  nextStep: string;
  sourceContext: string;
  handoff: string;
  done?: boolean;
};

const roles: StaffRole[] = ["front_desk", "housekeeping", "maintenance", "accounting", "manager", "owner"];
const roleName: Record<StaffRole, string> = {
  front_desk: "Front Desk", housekeeping: "Housekeeping", maintenance: "Maintenance",
  accounting: "Accounting", manager: "Manager", owner: "Owner",
};

// This preview deliberately keeps each department's source workflow as its authority.
// Visibility is also checked against the existing shared permission functions.
function canPreviewSource(role: StaffRole, source: Source) {
  switch (source) {
    case "Bookings": return canAccess(role, "reservations");
    case "Housekeeping": return canAccess(role, "housekeeping_tasks");
    case "Guest requests": return canAccess(role, "guest_requests");
    case "Maintenance": return canAccess(role, "maintenance_orders");
    case "Accounting": return canViewAccountingLedger(role);
    case "Room discrepancies": return ["front_desk", "manager", "owner"].includes(role);
    case "Operating day": return ["front_desk", "accounting", "manager", "owner"].includes(role);
    case "Identity review": return ["manager", "owner"].includes(role);
    case "Shift handover": return roles.includes(role);
  }
}

const sampleWork: WorkItem[] = [
  {
    id: "arrival-1", title: "Confirm arrival readiness", source: "Bookings", reference: "HV-10482", location: "Room 312",
    urgency: "now", due: "Arrival in 35 min", owner: "Front Desk", visibleTo: ["front_desk", "manager"], actionBy: ["front_desk"],
    summary: "The guest is due soon. Identity and room readiness still need a final check before check-in.",
    nextStep: "Open the reservation readiness review, then use the existing check-in flow after its final checks pass.",
    sourceContext: "Bookings owns the reservation, identity evidence, arrival check and final check-in decision.",
    handoff: "If the room is not ready, coordinate with Housekeeping through the room task.",
  },
  {
    id: "room-1", title: "Resolve a room status mismatch", source: "Room discrepancies", reference: "RD-218", location: "Room 418",
    urgency: "now", due: "Reported 12 min ago", owner: "Front Desk + Manager", visibleTo: ["front_desk", "manager", "owner"], actionBy: ["front_desk", "manager"],
    summary: "The front office and physical room status disagree. Confirm the room's actual condition before it can be offered.",
    nextStep: "Review the discrepancy evidence and coordinate the correction with the responsible room team.",
    sourceContext: "The room discrepancy workflow keeps the observation and reconciliation history.",
    handoff: "Housekeeping or Maintenance updates its own work record before Front Desk relies on the room status.",
  },
  {
    id: "turnover-1", title: "Inspect a finished turnover", source: "Housekeeping", reference: "HK-410", location: "Room 410",
    urgency: "now", due: "Next arrival in 1h 20m", owner: "Housekeeping", visibleTo: ["housekeeping", "front_desk", "manager", "owner"], actionBy: ["housekeeping"],
    summary: "Cleaning is finished; an independent inspection is still pending before the room is ready.",
    nextStep: "Use Housekeeping's inspection step. Front Desk can monitor readiness but cannot sign off the task.",
    sourceContext: "Housekeeping owns task claim, cleaning, inspection and the room-ready transition.",
    handoff: "The room rack reflects the inspected result for the arrival team.",
  },
  {
    id: "guest-1", title: "Deliver an approved guest request", source: "Guest requests", reference: "GR-2048", location: "Room 312",
    urgency: "today", due: "Requested this shift", owner: "Housekeeping", visibleTo: ["housekeeping", "front_desk", "manager"], actionBy: ["housekeeping"],
    summary: "Extra towels were approved and assigned to Housekeeping. Stock must be available when fulfillment is recorded.",
    nextStep: "Complete the assigned item in Guest Requests after delivery; its stock deduction stays in that workflow.",
    sourceContext: "Guest Requests owns approval, per-item department progress and stock-linked completion.",
    handoff: "Front Desk sees the guest-facing outcome after Housekeeping completes the item.",
  },
  {
    id: "repair-1", title: "Diagnose a blocked room", source: "Maintenance", reference: "WO-118", location: "Room 506",
    urgency: "now", due: "Guest impact now", owner: "Maintenance", visibleTo: ["maintenance", "manager", "owner"], actionBy: ["maintenance"],
    summary: "An air-conditioning issue keeps the room out of sale. The serviceability decision needs a recorded diagnosis.",
    nextStep: "Open the work order to diagnose, record parts and decide when the room is safe to restore.",
    sourceContext: "Maintenance owns the work order and serviceability decision. The room rack consumes that result.",
    handoff: "Front Desk receives the restored room status only after Maintenance clears the restriction.",
  },
  {
    id: "cash-1", title: "Explain a closed drawer variance", source: "Accounting", reference: "CS-092", location: "Cash & Shifts",
    urgency: "today", due: "Before day close", owner: "Accounting", visibleTo: ["accounting", "owner"], actionBy: ["accounting"],
    summary: "A closed cash drawer has a recorded variance requiring reconciliation review.",
    nextStep: "Review the drawer count and ledger in Accounting before the operating-day assessment is cleared.",
    sourceContext: "Accounting keeps the drawer, reconciliation and financial evidence. This preview shows no amounts.",
    handoff: "The operating-day assessment reads the reconciled result; Hotel Operations does not alter the ledger.",
  },
  {
    id: "close-1", title: "Review operating-day blockers", source: "Operating day", reference: "5 Dec 2026", location: "Night audit",
    urgency: "today", due: "After day-end checks", owner: "Accounting / designated Manager", visibleTo: ["front_desk", "accounting", "manager", "owner"], actionBy: ["accounting", "manager"],
    summary: "Arrival and departure checks remain open. A close attempt must recheck every blocker at commit time.",
    nextStep: "Review the assessment. Front Desk clears operational blockers; an eligible closer confirms the final close in the existing flow.",
    sourceContext: "The night-audit assessment exposes role-scoped information and the server decides who can close.",
    handoff: "Outstanding room and reservation work routes back to the responsible department.",
  },
  {
    id: "identity-1", title: "Review a possible duplicate guest", source: "Identity review", reference: "IR-031", location: "Guest profiles",
    urgency: "watch", due: "Review this week", owner: "Manager", visibleTo: ["manager", "owner"], actionBy: ["manager"],
    summary: "Two records share exact contact evidence. A name match alone cannot justify a merge.",
    nextStep: "Inspect the evidence and eligibility in Identity Review before recording a decision.",
    sourceContext: "Identity Review protects login-linked and loyalty-bearing records from unsafe merges.",
    handoff: "Guest Management continues to own profile edits and booking links.",
  },
  {
    id: "handover-1", title: "Follow up on a room restriction", source: "Shift handover", reference: "HO-076", location: "Room 506",
    urgency: "today", due: "Due this shift", owner: "Maintenance", visibleTo: ["maintenance", "housekeeping", "manager", "owner"], actionBy: ["maintenance"],
    createdBy: "housekeeping",
    summary: "The previous shift asked Maintenance to confirm the repair plan and keep the room team informed.",
    nextStep: "Update the linked handover and work order. Resolving the handover does not clear the room restriction.",
    sourceContext: "Shift handover owns the note, due time, assignee and history. Maintenance owns the repair.",
    handoff: "Housekeeping waits for a serviceability update before scheduling room-ready work.",
  },
  {
    id: "handover-2", title: "Verify guest arrival note was passed on", source: "Shift handover", reference: "HO-073", location: "Front Office",
    urgency: "watch", due: "Completed last shift", owner: "Front Desk", visibleTo: ["front_desk", "manager"], actionBy: ["front_desk"],
    createdBy: "front_desk",
    summary: "The handover was resolved and remains available for audit and context.",
    nextStep: "No action is needed. Reopen the handover only if the follow-up changed.",
    sourceContext: "Shift handover retains its status and versioned activity history.",
    handoff: "The current Front Desk queue is clear for this item.", done: true,
  },
];

const queueLabels: Record<Queue, string> = { all: "All relevant", mine: "My actions", waiting: "Waiting on teams" };
const urgencyLabels = { now: "Needs attention", today: "This shift", watch: "Follow up" };
const searchText = (item: WorkItem) => `${item.title} ${item.source} ${item.reference} ${item.location} ${item.owner}`.toLowerCase();

export default function HotelOperationsPrototype() {
  const [role, setRole] = useState<StaffRole>("front_desk");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [queue, setQueue] = useState<Queue>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [sourceOpen, setSourceOpen] = useState(false);

  const scoped = sampleWork.filter(item => item.visibleTo.includes(role) && canPreviewSource(role, item.source)
    && (item.source !== "Shift handover" || role === "manager" || role === "owner" || item.actionBy.includes(role) || item.createdBy === role));
  const active = scoped.filter(item => !item.done);
  const myActions = active.filter(item => item.actionBy.includes(role));
  const waiting = active.filter(item => !item.actionBy.includes(role));
  const matchesQueue = (item: WorkItem, value: Queue) => value === "all" || !item.done && (value === "mine" ? item.actionBy.includes(role) : !item.actionBy.includes(role));
  const filtered = scoped.filter(item => matchesQueue(item, queue) && searchText(item).includes(query.trim().toLowerCase()));
  const selected = filtered.find(item => item.id === selectedId) ?? filtered[0];
  const counts: Record<Queue, number> = { all: scoped.length, mine: myActions.length, waiting: waiting.length };

  function chooseRole(value: StaffRole) { setRole(value); setQueue("all"); setQuery(""); setSelectedId(""); setSourceOpen(false); }
  function chooseQueue(value: Queue) { setQueue(value); setSelectedId(""); setSourceOpen(false); }
  function reset() { chooseRole("front_desk"); setTheme("light"); }

  return <div className={`hop-shell ${theme === "light" ? "hop-light" : "hop-dark"}`}>
    <aside className="hop-nav" aria-label="Prototype navigation">
      <div className="hop-brand"><span>H</span><div><strong>HAVEN</strong><small>HOTEL MANAGEMENT</small></div></div>
      <p>STAFF WORKSPACE</p>
      <div><LayoutDashboard size={18} aria-hidden="true" /> Overview</div>
      <div className="hop-nav-current"><ClipboardList size={18} aria-hidden="true" /> Hotel operations</div>
      <div><BellRing size={18} aria-hidden="true" /> Department modules</div>
      <small className="hop-nav-foot">Design preview · sample records</small>
    </aside>
    <main className="hop-main">
      <header className="hop-topbar">
        <div><small>Operations workspace</small><strong>{roleName[role]}</strong></div>
        <div className="hop-top-actions">
          <label htmlFor="hop-role">Preview account</label>
          <select id="hop-role" value={role} onChange={event => chooseRole(event.target.value as StaffRole)}>{roles.map(value => <option value={value} key={value}>{roleName[value]}</option>)}</select>
          <button type="button" aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`} onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon size={18} /> : <Sun size={18} />}</button>
        </div>
      </header>
      <div className="hop-content">
        <div className="hop-demo-note" role="note"><span><ShieldCheck size={16} aria-hidden="true" /><strong>Prototype</strong> · Sample shift, no account or database changes.</span><button type="button" onClick={reset}><RotateCcw size={14} aria-hidden="true" /> Reset preview</button></div>
        <div className="hop-heading"><div><span>THE SHIFT AT A GLANCE</span><h1>Hotel operations</h1><p>Find the next relevant item, see who owns it, and continue in the right module.</p></div><div className="hop-heading-date"><Clock3 size={18} aria-hidden="true" /><span>Sample operating day<strong>5 Dec 2026 · Manila</strong></span></div></div>
        <section className="hop-summary" aria-label="Shift summary">
          <div><span>My actions</span><strong>{myActions.length}</strong><small>Work this account can progress</small></div>
          <div><span>Waiting on teams</span><strong>{waiting.length}</strong><small>Visible for coordination</small></div>
          <div><span>Modules in view</span><strong>{new Set(active.map(item => item.source)).size}</strong><small>Each keeps its own record</small></div>
        </section>
        <div className="hop-workspace">
          <section className="hop-panel hop-queue" aria-labelledby="hop-queue-title">
            <div className="hop-panel-head"><div><h2 id="hop-queue-title">Shift queue</h2><p>Sorted by urgency in this sample.</p></div><span>{filtered.length} shown</span></div>
            <div className="hop-search"><Search size={18} aria-hidden="true" /><label className="hop-visually-hidden" htmlFor="hop-search">Search shift work</label><input id="hop-search" type="search" placeholder="Search room, reference or module" value={query} onChange={event => { setQuery(event.target.value); setSelectedId(""); setSourceOpen(false); }} /></div>
            <div className="hop-filters" role="group" aria-label="Shift queue filters">{(Object.keys(queueLabels) as Queue[]).map(value => <button type="button" key={value} aria-pressed={queue === value} onClick={() => chooseQueue(value)}>{queueLabels[value]} <b>{counts[value]}</b></button>)}</div>
            <div className="hop-list" role="region" aria-label="Shift work list" tabIndex={0}>{filtered.length ? filtered.map(item => <button type="button" key={item.id} className="hop-row" aria-current={selected?.id === item.id ? "true" : undefined} onClick={() => { setSelectedId(item.id); setSourceOpen(false); }}>
              <span className="hop-row-top"><small>{item.source} · {item.reference}</small><span className="hop-urgency" data-urgency={item.done ? "done" : item.urgency}>{item.done ? "Completed" : urgencyLabels[item.urgency]}</span></span>
              <strong>{item.title}</strong><span className="hop-row-bottom"><span>{item.location} · {item.due}</span><ArrowRight size={17} aria-hidden="true" /></span>
            </button>) : <div className="hop-empty"><CheckCircle2 size={25} aria-hidden="true" /><h3>No items match</h3><p>Try another filter or a different search.</p><button type="button" onClick={() => { setQueue("all"); setQuery(""); }}>Clear filters</button></div>}</div>
            <div className="hop-list-foot">Showing only work visible to {roleName[role]} in this sample.</div>
          </section>
          <section className="hop-panel hop-detail" aria-label="Selected work detail">
            {selected ? <>
              <div className="hop-detail-head"><span>{selected.source} / {selected.reference}</span><span className="hop-urgency" data-urgency={selected.done ? "done" : selected.urgency}>{selected.done ? "Completed" : urgencyLabels[selected.urgency]}</span></div>
              <div className="hop-detail-scroll">
                {sourceOpen ? <>
                  <button type="button" className="hop-back" onClick={() => setSourceOpen(false)}><ArrowLeft size={16} aria-hidden="true" /> Back to decision brief</button>
                  <span className="hop-eyebrow">SOURCE MODULE PREVIEW</span><h2>{selected.source}</h2><p className="hop-lead">{selected.sourceContext}</p>
                  <div className="hop-source-record"><small>Sample record</small><strong>{selected.reference}</strong><span>{selected.location}</span><p>{selected.summary}</p></div>
                  <div className="hop-ownership"><ShieldCheck size={19} aria-hidden="true" /><p>In the live system, this module remains the source of truth. Its own permissions and final checks govern any update.</p></div>
                </> : <>
                  <span className="hop-eyebrow">DECISION BRIEF</span><h2>{selected.title}</h2><p className="hop-lead">{selected.summary}</p>
                  <div className="hop-next"><span>NEXT STEP</span><strong>{selected.nextStep}</strong></div>
                  <dl className="hop-facts"><div><dt>Responsible team</dt><dd>{selected.owner}</dd></div><div><dt>Timing</dt><dd>{selected.due}</dd></div><div><dt>Related record</dt><dd>{selected.reference} · {selected.location}</dd></div><div><dt>Your view</dt><dd>{selected.done ? "Completed context" : selected.actionBy.includes(role) ? "Action in source module" : "Coordinate or monitor"}</dd></div></dl>
                  <div className="hop-handoff"><h3>Connected handoff</h3><p>{selected.handoff}</p></div>
                </>}
              </div>
              <div className="hop-detail-foot">{!sourceOpen && <button type="button" className="hop-primary" onClick={() => setSourceOpen(true)}>Preview {selected.source} <ArrowRight size={17} aria-hidden="true" /></button>}<small>Sample navigation only · no live write</small></div>
            </> : <div className="hop-empty"><ClipboardList size={25} aria-hidden="true" /><h2>Select work to review</h2><p>The detail appears here when an item matches your filters.</p></div>}
          </section>
        </div>
      </div>
    </main>
  </div>;
}
