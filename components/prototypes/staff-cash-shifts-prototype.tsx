"use client";

import { Fragment, useState } from "react";
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, Banknote, Check,
  ChevronDown, ClipboardCheck, Clock3, FileText, LayoutDashboard,
  LockKeyhole, Moon, Search, ShieldCheck, Sun, Wallet,
} from "lucide-react";
import { canOperateCashShift, canReconcileFinancials, canViewAccountingLedger } from "@/lib/permissions";
import type { Role } from "@/lib/types";
import "./staff-cash-shifts-prototype.css";

type StaffRole = Exclude<Role, "guest">;
type View = "cash" | "shift";
type HistoryFilter = "all" | "closed" | "reconciled";

const roles: StaffRole[] = ["front_desk", "accounting", "housekeeping", "maintenance", "manager", "owner", "admin"];
const names: Record<StaffRole, string> = {
  front_desk: "Front Desk", accounting: "Accounting", housekeeping: "Housekeeping",
  maintenance: "Maintenance", manager: "Manager", owner: "Owner", admin: "System Admin",
};
const shiftCopy: Record<StaffRole, { heading: string; summary: string; owner: string; next: string; label: string }> = {
  front_desk: { heading: "Arrival handover", summary: "Room 312 is ready; the next desk team must confirm the guest's late arrival.", owner: "Front Desk", next: "Acknowledge in Operational Handover", label: "Needs acknowledgement" },
  accounting: { heading: "Cash follow-up", summary: "The closed drawer variance needs an Accounting explanation before reconciliation.", owner: "Accounting", next: "Review in Cash & Shifts", label: "Needs review" },
  housekeeping: { heading: "Room turnover", summary: "Room 418 needs an independent inspection before Front Desk can use it for an arrival.", owner: "Housekeeping", next: "Inspect in Housekeeping", label: "Assigned to you" },
  maintenance: { heading: "Room repair", summary: "Room 506 remains out of service until the air-conditioning work order is resolved.", owner: "Maintenance", next: "Update the work order", label: "Assigned to you" },
  manager: { heading: "Cross-team handover", summary: "Housekeeping's inspection and the desk's arrival decision need a coordinated owner.", owner: "Manager", next: "Coordinate in Hotel Operations", label: "Needs coordination" },
  owner: { heading: "Operating-day signal", summary: "One department follow-up is still open. Review the operational summary before day close.", owner: "Department team", next: "View owner overview", label: "For oversight" },
  admin: { heading: "Access boundary", summary: "System Admin manages access and configuration. Operational handovers remain with the responsible department.", owner: "Department team", next: "No operational action", label: "Information only" },
};
const history = [
  { id: "CS-0613", owner: "Anna Reyes", time: "Yesterday · 5:48 PM", expected: 18250, counted: 18250, status: "Reconciled" as const },
  { id: "CS-0612", owner: "Mara Santos", time: "Nov 12 · 6:02 PM", expected: 24100, counted: 23900, status: "Closed" as const },
  { id: "CS-0611", owner: "Anna Reyes", time: "Nov 11 · 5:51 PM", expected: 16200, counted: 16200, status: "Reconciled" as const },
];
const movements = [
  { id: "HVN-2481", guest: "Elena Cruz", kind: "Cash received", time: "1:18 PM", amount: 8500 },
  { id: "HVN-2478", guest: "David Lim", kind: "Cash received", time: "12:42 PM", amount: 12400 },
  { id: "RF-0614", guest: "Mika Santos", kind: "Cash payout", time: "11:06 AM", amount: -1500 },
];
const peso = (value: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value);

export default function StaffCashShiftsPrototype() {
  const [role, setRole] = useState<StaffRole>("front_desk");
  const [view, setView] = useState<View>("cash");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [countOpen, setCountOpen] = useState(false);
  const [count, setCount] = useState("");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const cashOperator = canOperateCashShift(role);
  const canSeeMoney = cashOperator || canViewAccountingLedger(role);
  const mayReconcile = canReconcileFinancials(role);
  const shownHistory = history.filter(row => (filter === "all" || row.status.toLowerCase() === filter) && `${row.id} ${row.owner}`.toLowerCase().includes(search.toLowerCase()));

  function selectRole(next: StaffRole) {
    setRole(next);
    setView(canOperateCashShift(next) || canViewAccountingLedger(next) ? "cash" : "shift");
    setCountOpen(false);
    setCount("");
    setFilter("all");
    setSearch("");
    setSelected(null);
    setHandoverOpen(false);
    setFeedback("");
  }

  return <div className="scs-shell" data-theme={theme}>
    <aside className="scs-sidebar" aria-label="Prototype navigation">
      <div className="scs-brand"><span>H</span><div><strong>HAVEN</strong><small>HOTEL MANAGEMENT</small></div></div>
      <p className="scs-nav-caption">WORKSPACE PREVIEW</p>
      <div className="scs-nav-item"><LayoutDashboard size={17} aria-hidden="true" /> Overview</div>
      <div className="scs-nav-item scs-nav-active"><Wallet size={17} aria-hidden="true" /> Cash &amp; Shifts</div>
      <div className="scs-nav-item"><ClipboardCheck size={17} aria-hidden="true" /> Operational Handover</div>
      <p className="scs-sidebar-foot">A design preview with illustrative records. Navigation here is visual only.</p>
    </aside>

    <div className="scs-main">
      <header className="scs-topbar">
        <div><small>STAFF WORKSPACE / DESIGN PREVIEW</small><strong>Cash &amp; shift operations</strong></div>
        <div className="scs-top-actions">
          <label htmlFor="scs-role">Account</label>
          <select id="scs-role" value={role} onChange={event => selectRole(event.target.value as StaffRole)}>{roles.map(item => <option key={item} value={item}>{names[item]}</option>)}</select>
          <button type="button" aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`} onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon size={18} /> : <Sun size={18} />}</button>
        </div>
      </header>

      <main className="scs-content">
        <div className="scs-demo-note"><ShieldCheck size={17} aria-hidden="true" /><span><strong>Prototype only.</strong> All names and amounts are samples. Controls change this preview only.</span><span className="scs-demo-label">NO HOTEL DATA</span></div>
        <div className="scs-heading"><div><span className="scs-eyebrow">{names[role].toUpperCase()} VIEW</span><h1>Cash &amp; shift operations</h1><p>{cashOperator ? "A clear path from drawer activity to count, close, and handover." : role === "owner" ? "Read-only financial oversight and operational follow-up." : "The shift work assigned to this account, with cash access clearly scoped."}</p></div><span className="scs-date"><Clock3 size={17} aria-hidden="true" /> Sample shift · 14 Nov 2026</span></div>

        <div className="scs-tabs" role="tablist" aria-label="Preview module">
          {canSeeMoney && <button id="scs-cash-tab" type="button" role="tab" aria-controls="scs-cash-panel" aria-selected={view === "cash"} onClick={() => setView("cash")}><Banknote size={17} aria-hidden="true" />{role === "owner" ? "Finance overview" : "Cash drawer"}</button>}
          <button id="scs-shift-tab" type="button" role="tab" aria-controls="scs-shift-panel" aria-selected={view === "shift"} onClick={() => setView("shift")}><ClipboardCheck size={17} aria-hidden="true" />Shift handover</button>
        </div>
        {feedback && <p className="scs-feedback" role="status"><Check size={17} aria-hidden="true" />{feedback}<button type="button" onClick={() => setFeedback("")} aria-label="Dismiss message">×</button></p>}

        {view === "cash" && canSeeMoney ? <div id="scs-cash-panel" role="tabpanel" aria-labelledby="scs-cash-tab">
          {role === "owner" ? <div className="scs-owner-grid">
            <section className="scs-card scs-owner-summary"><span className="scs-eyebrow">READ-ONLY FINANCE SNAPSHOT</span><h2>Drawer review status</h2><p>The Owner can inspect financial records but cannot count, close, or reconcile a drawer.</p><div className="scs-owner-facts"><div><span>Open drawers</span><strong>1</strong></div><div><span>Awaiting Accounting</span><strong>1</strong></div><div><span>Recorded variance</span><strong>−{peso(200)}</strong></div></div></section>
            <section className="scs-card scs-next-card"><span className="scs-eyebrow">NEXT OWNER STEP</span><h2>Review the financial picture</h2><p>Follow the accounting ledger and operating-day summary. Drawer reconciliation stays with Accounting.</p><span className="scs-status scs-status-neutral">View only</span></section>
          </div> : <>
            <div className="scs-cash-grid">
              <section className="scs-card scs-drawer" aria-labelledby="scs-drawer-title">
                <div className="scs-card-head"><div><span className="scs-eyebrow">CURRENT SHARED DRAWER</span><h2 id="scs-drawer-title">Main counter <span>· CS-0614</span></h2></div><span className="scs-status scs-status-good"><span className="scs-dot" />Open</span></div>
                <div className="scs-custody"><span className="scs-avatar">MS</span><div><strong>Mara Santos</strong><small>Front Desk · Opened 9:12 AM</small></div><span>4h 18m elapsed</span></div>
                <div className="scs-figures"><div><span>Expected cash</span><strong>{peso(32300)}</strong><small>Calculated from linked paid activity</small></div><div><span>Counted cash</span><strong>{count && role === "front_desk" ? peso(Number(count)) : "Not counted"}</strong><small>{count && role === "front_desk" ? "Unsaved preview count" : "Physical count still needed"}</small></div><div className={count && role === "front_desk" ? Number(count) === 32300 ? "scs-figure-good" : "scs-figure-warn" : ""}><span>Difference</span><strong>{count && role === "front_desk" ? peso(Number(count) - 32300) : "—"}</strong><small>{count ? "Preview only · not recorded" : "Available after count"}</small></div></div>
                <div className="scs-basis"><div><span>Opening float</span><strong>{peso(5000)}</strong></div><div><span>Cash received</span><strong>+{peso(28800)}</strong></div><div><span>Cash payouts</span><strong>−{peso(1500)}</strong></div></div>
                <div className="scs-drawer-foot"><p><strong>{role === "front_desk" ? "Your next step" : "Current drawer"}</strong><span>{role === "front_desk" ? "Enter a physical count before closing. The draft stays separate from recorded cash." : "Front Desk is holding the drawer. Accounting can review its records and closed shifts."}</span></p>{role === "front_desk" ? <button type="button" className="scs-primary" onClick={() => setCountOpen(!countOpen)}>{countOpen ? "Hide count" : "Count drawer"} <ArrowRight size={16} aria-hidden="true" /></button> : <span className="scs-status scs-status-neutral">Read current activity</span>}</div>
                {countOpen && role === "front_desk" && <form className="scs-count" onSubmit={event => { event.preventDefault(); if (count !== "" && Number(count) >= 0) setFeedback("Sample count reviewed. No drawer was closed and no record was saved."); }}><label htmlFor="scs-count">Physical cash counted (PHP)</label><div><input id="scs-count" type="number" min="0" step="0.01" value={count} onChange={event => setCount(event.target.value)} placeholder="Enter the independent count" required /><button type="submit" className="scs-primary">Review count</button></div><small>A difference needs an explanation in the live close flow. This preview never submits one.</small></form>}
              </section>
              <aside className="scs-rail"><section className="scs-card scs-rail-card"><span className="scs-eyebrow">{mayReconcile ? "ACCOUNTING QUEUE" : "SHIFT READINESS"}</span><h2>{mayReconcile ? "1 closed shift to review" : "Count needed to close"}</h2><p>{mayReconcile ? "CS-0612 is short by ₱200.00. Reconciliation records the difference; it does not change the guest payments." : "The drawer is open and cash activity is linked. Mara's physical count is still missing."}</p><span className="scs-status scs-status-warn">{mayReconcile ? "Awaiting reconciliation" : "Not counted"}</span></section><section className="scs-card scs-rail-card"><span className="scs-eyebrow">TEAM FOLLOW-UP</span><h2>Handover is separate</h2><p>A drawer note can be handed to the next shift. It does not transfer cash custody or replace reconciliation.</p><button type="button" className="scs-text-button" onClick={() => setView("shift")}>Preview shift handover <ArrowRight size={16} aria-hidden="true" /></button></section></aside>
            </div>
            <section className="scs-card scs-section"><div className="scs-section-head"><div><span className="scs-eyebrow">CURRENT DRAWER</span><h2>Cash activity</h2><p>Linked paid movements only · Manila time</p></div><span className="scs-status scs-status-neutral">3 sample records</span></div><div className="scs-movements">{movements.map(row => <div key={row.id} className="scs-movement"><span className={row.amount < 0 ? "scs-movement-icon scs-out" : "scs-movement-icon"}>{row.amount < 0 ? <ArrowUpRight size={18} /> : <ArrowDownLeft size={18} />}</span><div><strong>{row.kind}</strong><small>{row.guest} · {row.id}</small></div><time>{row.time}</time><b className={row.amount < 0 ? "scs-negative" : ""}>{row.amount < 0 ? "−" : "+"}{peso(Math.abs(row.amount))}</b></div>)}</div></section>
          </>}
          <section className="scs-card scs-section">
            <div className="scs-section-head"><div><span className="scs-eyebrow">RECORDED DRAWERS</span><h2>Shift history</h2><p>Reconciliation state and counted difference remain distinct.</p></div><span className="scs-status scs-status-neutral">All dates</span></div>
            <div className="scs-history-controls">
              <label className="scs-search"><Search size={17} aria-hidden="true" /><span className="scs-sr-only">Search shift history</span><input type="search" value={search} onChange={event => { setSearch(event.target.value); setSelected(null); }} placeholder="Search shift or owner" /></label>
              <label className="scs-filter">Status <select value={filter} onChange={event => { setFilter(event.target.value as HistoryFilter); setSelected(null); }}><option value="all">All</option><option value="closed">Awaiting review</option><option value="reconciled">Reconciled</option></select></label>
            </div>
            <div className="scs-history-list">
              {shownHistory.map(row => <Fragment key={row.id}>
                <button type="button" aria-expanded={selected === row.id} aria-controls={`scs-shift-detail-${row.id}`} onClick={() => setSelected(selected === row.id ? null : row.id)} onKeyDown={event => { if (event.key === "Escape" && selected === row.id) setSelected(null); }}>
                  <span><strong>{row.id}</strong><small>{row.owner} · {row.time}</small></span>
                  <span><small>Expected</small><strong>{peso(row.expected)}</strong></span>
                  <span><small>Counted</small><strong>{peso(row.counted)}</strong></span>
                  <span className={`scs-status ${row.status === "Closed" ? "scs-status-warn" : "scs-status-good"}`}>{row.status === "Closed" ? "Awaiting review" : row.status}</span>
                  <span className="scs-history-cue">{selected === row.id ? "Hide details" : "View details"}<ChevronDown size={18} aria-hidden="true" /></span>
                </button>
                <div id={`scs-shift-detail-${row.id}`} className="scs-history-detail" data-open={selected === row.id} role="region" aria-label={`Shift ${row.id} details`} aria-hidden={selected !== row.id} inert={selected !== row.id}><div className="scs-history-detail-clip"><div className="scs-history-detail-card"><FileText size={19} aria-hidden="true" /><div className="scs-history-detail-copy"><span className="scs-history-eyebrow">SHIFT DETAILS</span><strong>Cash count and review · {row.id}</strong><p>{row.counted === row.expected ? "Balanced · no recorded difference" : `Short by ${peso(row.expected - row.counted)} · original difference remains visible`}</p><div className="scs-history-detail-facts"><div><small>Recorded difference</small><b>{peso(row.counted - row.expected)}</b></div><div><small>Review state</small><b>{row.status === "Closed" ? "Accounting review pending" : "Accounting review complete"}</b></div></div></div>{mayReconcile && row.status === "Closed" && <button type="button" className="scs-primary" onClick={() => setFeedback("Reconciliation preview only. Accounting records this in the live drawer workflow.")}>Preview review</button>}</div></div></div>
              </Fragment>)}
              {shownHistory.length === 0 && <p className="scs-empty">No sample shifts match this search.</p>}
            </div>
          </section>
        </div> : <div id="scs-shift-panel" role="tabpanel" aria-labelledby="scs-shift-tab" className="scs-shift-grid">
          <section className="scs-card scs-shift-primary"><div className="scs-card-head"><div><span className="scs-eyebrow">SHIFT FOLLOW-UP · {names[role].toUpperCase()}</span><h2>{shiftCopy[role].heading}</h2></div><span className="scs-status scs-status-warn">{shiftCopy[role].label}</span></div><p className="scs-shift-summary">{shiftCopy[role].summary}</p><div className="scs-shift-facts"><div><span>Responsible team</span><strong>{shiftCopy[role].owner}</strong></div><div><span>Timing</span><strong>This shift</strong></div><div><span>Next step</span><strong>{shiftCopy[role].next}</strong></div></div><button type="button" className="scs-text-button" aria-expanded={handoverOpen} onClick={() => setHandoverOpen(!handoverOpen)}>{handoverOpen ? "Hide sample handover" : "Read sample handover"}<ChevronDown size={16} aria-hidden="true" /></button>{handoverOpen && <div className="scs-handover-detail"><strong>Handover note</strong><p>Confirm the source record, record the responsible owner, and acknowledge the follow-up in its authorized workflow. The sample note stays in this prototype.</p></div>}</section>
          <aside className="scs-card scs-shift-side"><span className="scs-eyebrow">ACCOUNT BOUNDARY</span><h2>{cashOperator ? "Cash is in your workspace" : role === "owner" ? "Owner has financial read access" : "No cash drawer access"}</h2><p>{cashOperator ? "Drawer actions stay in Cash & Shifts. Operational follow-up stays in the handover module." : role === "owner" ? "Financial oversight is read only. Accounting retains reconciliation authority." : role === "admin" ? "System configuration does not grant cash handling or shift execution." : "Your account sees its operational shift work, without drawer balances or cash controls."}</p><span className="scs-lock"><LockKeyhole size={17} aria-hidden="true" /> Existing role permissions preserved</span></aside>
        </div>}
        <p className="scs-footer-note">Preview based on existing role permissions. Any new cross-role access would require a separate product and security decision.</p>
      </main>
    </div>
  </div>;
}
