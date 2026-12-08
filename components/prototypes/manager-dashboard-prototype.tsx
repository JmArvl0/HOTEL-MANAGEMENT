"use client";

import { useRef, useState } from "react";
import {
  Activity, ArrowRight, ArrowUpRight, BedDouble, Bell, CalendarDays,
  CheckCircle2, ChevronDown, ClipboardCheck, Clock3, FileText, LayoutDashboard,
  Moon, Package, ShieldCheck, Sun, Users, Wrench,
} from "lucide-react";
import { HavenLogo } from "@/components/ui/haven-logo";
import "./manager-dashboard-prototype.css";

type Category = "approval" | "guest" | "operations";
type Filter = "all" | Category;
type Decision = {
  id: string;
  category: Category;
  severity: "high" | "medium";
  title: string;
  context: string;
  age: string;
  source: string;
  impact: string;
  evidence: string[];
  next: string;
  handoff: string;
};

const decisions: Decision[] = [
  {
    id: "late-checkout", category: "approval", severity: "high",
    title: "Late checkout exception", context: "Room 506 · requested until 15:00",
    age: "12 min", source: "Approvals & Escalations",
    impact: "A departure decision is needed before Front Desk can confirm the request.",
    evidence: ["Standard checkout is 12:00.", "The next arrival is expected at 17:00.", "Availability must be checked again when the request is reviewed."],
    next: "Review the exception in Approvals & Escalations. Front Desk executes an approved change.",
    handoff: "Front Desk receives the reviewed outcome and confirms the guest arrangement.",
  },
  {
    id: "guest-escalation", category: "guest", severity: "high",
    title: "Guest service escalation", context: "Room 318 · unresolved service request",
    age: "24 min", source: "Guest Requests",
    impact: "A guest-facing concern needs a Manager response and department coordination.",
    evidence: ["The request was escalated by Front Desk.", "Housekeeping owns the service work.", "The guest has not received a confirmed resolution."],
    next: "Inspect the request record, coordinate the owning team, and record the response.",
    handoff: "The assigned department completes the work and Front Desk closes the guest loop.",
  },
  {
    id: "room-hold", category: "operations", severity: "medium",
    title: "Room hold affects arrivals", context: "Room 412 · maintenance block",
    age: "38 min", source: "Maintenance",
    impact: "Two arrival plans may need an alternate ready room.",
    evidence: ["Maintenance recorded a serviceability hold.", "The room is excluded from ready inventory.", "Front Desk owns the physical reassignment."],
    next: "Check the maintenance order and coordinate a room plan with Front Desk.",
    handoff: "Maintenance restores serviceability; Front Desk updates the assignment.",
  },
  {
    id: "refund-exception", category: "approval", severity: "medium",
    title: "Refund exception review", context: "Booking HVN-2841 · policy exception",
    age: "1 hr", source: "Approvals & Escalations",
    impact: "Accounting is waiting for an authorized exception decision.",
    evidence: ["The requested amount differs from the standard policy result.", "The approval record stores the proposed reason.", "A current feasibility check is required before review."],
    next: "Review the exception and recorded policy result in Approvals & Escalations.",
    handoff: "Accounting executes a financial approval after the Manager decision.",
  },
  {
    id: "stock", category: "operations", severity: "medium",
    title: "Linen stock at reorder point", context: "Hotel Supplies · housekeeping linen",
    age: "2 hr", source: "Hotel Supplies",
    impact: "A replenishment decision may affect room-turnover capacity.",
    evidence: ["Sample on-hand count reached the configured reorder point.", "Housekeeping has active room-care work.", "The inventory register holds the authoritative quantity."],
    next: "Review the stock record and coordinate replenishment with Housekeeping.",
    handoff: "The owning team records any supply movement in Hotel Supplies.",
  },
];

const filters: { key: Filter; label: string }[] = [
  { key: "all", label: "All decisions" },
  { key: "approval", label: "Approvals" },
  { key: "guest", label: "Guest impact" },
  { key: "operations", label: "Operations" },
];
const categoryLabel: Record<Category, string> = {
  approval: "Approval", guest: "Guest impact", operations: "Operations",
};
const categoryIcon = { approval: ClipboardCheck, guest: Users, operations: Wrench };
const sourceIcon = { "Approvals & Escalations": ClipboardCheck, "Guest Requests": Bell, Maintenance: Wrench, "Hotel Supplies": Package };
const serviceRows = {
  arrivals: [
    { id: "HVN-2847", room: "506", time: "14:30", state: "Room care needed" },
    { id: "HVN-2852", room: "—", time: "16:00", state: "Assignment needed" },
    { id: "HVN-2859", room: "320", time: "17:15", state: "Ready" },
  ],
  departures: [
    { id: "HVN-2788", room: "318", time: "12:00", state: "Guest request open" },
    { id: "HVN-2791", room: "504", time: "12:00", state: "Ready to close" },
  ],
};

export default function ManagerDashboardPrototype() {
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState(decisions[0].id);
  const [dark, setDark] = useState(false);
  const [serviceTab, setServiceTab] = useState<"arrivals" | "departures">("arrivals");
  const [sourceOpen, setSourceOpen] = useState(false);
  const detailRef = useRef<HTMLElement>(null);
  const visible = decisions.filter((decision) => filter === "all" || decision.category === filter);
  const selected = visible.find((decision) => decision.id === selectedId) ?? visible[0];
  const SelectedIcon = categoryIcon[selected.category];
  const SourceIcon = sourceIcon[selected.source as keyof typeof sourceIcon];

  const selectDecision = (decision: Decision) => {
    setSelectedId(decision.id);
    setSourceOpen(false);
    if (window.matchMedia?.("(max-width: 880px)").matches) {
      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  };

  return <div className={`mdp${dark ? " mdp-dark" : ""}`}>
    <aside className="mdp-sidebar" aria-label="Prototype navigation">
      <div className="mdp-brand"><HavenLogo size={40} small /><span><strong>HAVEN</strong><small>HOTEL MANAGEMENT</small></span></div>
      <p className="mdp-side-label">Workspace</p>
      <nav aria-label="Preview sections">
        <a className="mdp-side-active" href="#decision-desk"><LayoutDashboard size={17} aria-hidden="true" /> Dashboard</a>
        <a href="#decision-queue"><ClipboardCheck size={17} aria-hidden="true" /> Decision queue <span>{decisions.length}</span></a>
        <a href="#service-board"><CalendarDays size={17} aria-hidden="true" /> Today’s service</a>
        <a href="#department-pulse"><Activity size={17} aria-hidden="true" /> Department pulse</a>
      </nav>
      <div className="mdp-side-divider" />
      <p className="mdp-side-label">Manager modules</p>
      <div className="mdp-side-module"><ShieldCheck size={16} aria-hidden="true" /> Approvals & Escalations</div>
      <div className="mdp-side-module"><BedDouble size={16} aria-hidden="true" /> Hotel Operations</div>
      <div className="mdp-side-module"><Users size={16} aria-hidden="true" /> Staff & Duty</div>
      <div className="mdp-sidebar-foot"><span className="mdp-live-dot" /> Manager role preview<br /><small>Sample data · No live actions</small></div>
    </aside>

    <main className="mdp-main" id="decision-desk">
      <header className="mdp-topbar"><div><span>Manager workspace</span><b>Dashboard</b></div><div className="mdp-top-actions"><span className="mdp-sample-chip">Prototype · sample data</span><button type="button" aria-label={`Switch to ${dark ? "light" : "dark"} preview`} onClick={() => setDark(!dark)}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button><span className="mdp-avatar" aria-label="Manager account">MG</span></div></header>
      <div className="mdp-content">
        <section className="mdp-intro" aria-labelledby="mdp-title"><div><h1 id="mdp-title">Decisions first. The hotel in view.</h1><p>Review what needs your authority, then coordinate the teams carrying today’s service.</p></div><div className="mdp-shift-status"><span><Clock3 size={16} aria-hidden="true" /> Sample shift · 8 Dec</span><strong>{decisions.length} items need review</strong><small>Illustrative queue for design feedback</small></div></section>

        <section className="mdp-pulse-strip" aria-label="Sample hotel snapshot">
          <div><span>Occupancy</span><strong>78%</strong><small>39 of 50 serviceable rooms</small></div>
          <div><span>Arrivals remaining</span><strong>7 <em>/ 12</em></strong><small>2 need room review</small></div>
          <div><span>Departures remaining</span><strong>4 <em>/ 9</em></strong><small>1 guest request open</small></div>
          <div><span>Rooms ready</span><strong>11</strong><small>3 dirty · 1 blocked</small></div>
        </section>

        <div className="mdp-decision-grid">
          <section className="mdp-panel mdp-queue" id="decision-queue" aria-labelledby="mdp-queue-title">
            <div className="mdp-panel-head"><div><h2 id="mdp-queue-title">Decision queue <span>{decisions.length}</span></h2><p>Choose a case to see its impact, evidence, and owning module.</p></div><ClipboardCheck size={21} aria-hidden="true" /></div>
            <div className="mdp-filters" role="group" aria-label="Filter decisions">{filters.map((item) => <button key={item.key} type="button" aria-pressed={filter === item.key} onClick={() => { setFilter(item.key); setSourceOpen(false); }}>{item.label}</button>)}</div>
            <div className="mdp-decision-list">{visible.map((decision) => {
              const Icon = categoryIcon[decision.category];
              return <button type="button" className={`mdp-decision-row${selected.id === decision.id ? " selected" : ""}`} key={decision.id} aria-current={selected.id === decision.id ? "true" : undefined} onClick={() => selectDecision(decision)}><span className={`mdp-case-icon ${decision.category}`}><Icon size={18} aria-hidden="true" /></span><span className="mdp-case-copy"><small>{categoryLabel[decision.category]} · {decision.age} ago</small><strong>{decision.title}</strong><span>{decision.context}</span></span><b className={`mdp-severity ${decision.severity}`}>{decision.severity === "high" ? "High" : "Medium"}</b><ArrowRight size={16} aria-hidden="true" /></button>;
            })}</div>
            <div className="mdp-panel-foot">Showing {visible.length} of {decisions.length} illustrative cases <span>Selection only</span></div>
          </section>

          <section className="mdp-panel mdp-brief" ref={detailRef} aria-labelledby="mdp-brief-title">
            <div className="mdp-brief-top"><span className={`mdp-case-icon ${selected.category}`}><SelectedIcon size={20} aria-hidden="true" /></span><span className={`mdp-severity ${selected.severity}`}>{selected.severity === "high" ? "High priority" : "Medium priority"}</span></div>
            <p className="mdp-brief-label">{categoryLabel[selected.category]} · selected case</p>
            <h2 id="mdp-brief-title" aria-live="polite">{selected.title}</h2>
            <p className="mdp-brief-impact">{selected.impact}</p>
            <div className="mdp-evidence"><h3>What to check</h3><ul>{selected.evidence.map((fact) => <li key={fact}><CheckCircle2 size={15} aria-hidden="true" />{fact}</li>)}</ul></div>
            <div className="mdp-next"><strong>Manager’s next step</strong><p>{selected.next}</p></div>
            <div className="mdp-brief-source"><span>Source: {selected.source}</span><button type="button" aria-expanded={sourceOpen} onClick={() => setSourceOpen(!sourceOpen)}>{sourceOpen ? "Hide handoff" : "Preview handoff"} <ChevronDown size={15} aria-hidden="true" /></button></div>
            {sourceOpen && <div className="mdp-handoff" role="region" aria-label="Sample handoff"><SourceIcon size={17} aria-hidden="true" /><p><strong>{selected.source}</strong><br />{selected.handoff}</p></div>}
          </section>
        </div>

        <div className="mdp-service-grid">
          <section className="mdp-panel mdp-service" id="service-board" aria-labelledby="mdp-service-title"><div className="mdp-panel-head"><div><h2 id="mdp-service-title">Today’s service</h2><p>Arrival and departure plans that need coordination.</p></div><CalendarDays size={20} aria-hidden="true" /></div><div className="mdp-service-tabs" role="tablist" aria-label="Service queue"><button type="button" role="tab" aria-selected={serviceTab === "arrivals"} onClick={() => setServiceTab("arrivals")}>Arrivals <span>7 remaining</span></button><button type="button" role="tab" aria-selected={serviceTab === "departures"} onClick={() => setServiceTab("departures")}>Departures <span>4 remaining</span></button></div><div role="tabpanel" aria-label={serviceTab === "arrivals" ? "Sample arrivals" : "Sample departures"}><div className="mdp-service-table"><div className="mdp-table-head"><span>Booking</span><span>Room</span><span>{serviceTab === "arrivals" ? "Expected" : "Due"}</span><span>Readiness</span></div>{serviceRows[serviceTab].map((row) => <div className="mdp-service-row" key={row.id}><strong>{row.id}</strong><span>{row.room}</span><span>{row.time}</span><b className={row.state === "Ready" || row.state === "Ready to close" ? "ready" : "attention"}>{row.state}</b></div>)}</div></div><p className="mdp-service-note">Sample rows show how the live room board could surface readiness. Front Desk keeps assignment and check-in authority.</p></section>
          <section className="mdp-panel mdp-departments" id="department-pulse" aria-labelledby="mdp-departments-title"><div className="mdp-panel-head"><div><h2 id="mdp-departments-title">Department pulse</h2><p>Where Manager follow-up may unblock the shift.</p></div><Activity size={20} aria-hidden="true" /></div><div className="mdp-department-list"><div><Wrench size={17} aria-hidden="true" /><span><strong>Maintenance</strong><small>1 urgent order · room 412 blocked</small></span><b>Review</b></div><div><BedDouble size={17} aria-hidden="true" /><span><strong>Housekeeping</strong><small>3 rooms awaiting turnover</small></span><b>Coordinate</b></div><div><Bell size={17} aria-hidden="true" /><span><strong>Guest Requests</strong><small>1 overdue request · 1 escalation</small></span><b>Follow up</b></div><div><Package size={17} aria-hidden="true" /><span><strong>Hotel Supplies</strong><small>1 item at reorder point</small></span><b>Inspect</b></div></div><div className="mdp-forecast"><FileText size={18} aria-hidden="true" /><p><strong>Forecast context</strong><br />Friday’s sample outlook suggests a busy arrival window. Review the saved forecast before changing plans.</p><ArrowUpRight size={16} aria-hidden="true" /></div></section>
        </div>
        <p className="mdp-disclaimer"><ShieldCheck size={16} aria-hidden="true" /> Design preview with sample records. No approval, assignment, financial, or room action is performed here.</p>
      </div>
    </main>
  </div>;
}
