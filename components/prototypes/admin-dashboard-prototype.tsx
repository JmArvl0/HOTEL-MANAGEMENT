"use client";

import { useState } from "react";
import {
  Activity, ArrowRight, Bell, Building2, CheckCircle2, ChevronRight,
  CircleAlert, Clock3, FileClock, KeyRound, LayoutDashboard, LockKeyhole,
  Moon, Server, Settings2, ShieldCheck, Sun, Users,
} from "lucide-react";
import { HavenLogo } from "@/components/ui/haven-logo";
import "./admin-dashboard-prototype.css";

type Category = "access" | "security" | "system";
type Filter = "all" | Category;
type Review = {
  id: string;
  category: Category;
  priority: "High" | "Medium";
  title: string;
  summary: string;
  time: string;
  source: string;
  next: string;
  evidence: string[];
};

const reviews: Review[] = [
  {
    id: "access-recovery", category: "access", priority: "High",
    title: "Two staff accounts require recovery",
    summary: "Access is paused until an administrator completes the recovery review.",
    time: "12 min ago", source: "Users & Staff", next: "Review account status and recovery requests in Users & Staff.",
    evidence: ["2 recovery-required accounts", "No account changes made from this dashboard"],
  },
  {
    id: "security-signin", category: "security", priority: "High",
    title: "Unusual sign-in attempts recorded",
    summary: "Three failed attempts were recorded for one staff account today.",
    time: "28 min ago", source: "Security events", next: "Inspect the event trail before changing account access.",
    evidence: ["3 failed attempts in the sample event trail", "Source event details remain in Security events"],
  },
  {
    id: "system-migration", category: "system", priority: "Medium",
    title: "Database migration needs inspection",
    summary: "One migration is awaiting verification in the system ledger.",
    time: "1 hr ago", source: "System Health", next: "Compare the migration ledger and verify the deployment state.",
    evidence: ["1 pending migration in this sample", "No database action is available from the overview"],
  },
];

const filters: { key: Filter; label: string }[] = [
  { key: "all", label: "All" }, { key: "access", label: "Access" },
  { key: "security", label: "Security" }, { key: "system", label: "System" },
];

const categoryLabel: Record<Category, string> = { access: "Account access", security: "Security", system: "System health" };
const categoryIcon = { access: Users, security: LockKeyhole, system: Server };

export default function AdminDashboardPrototype() {
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState(reviews[0].id);
  const [dark, setDark] = useState(false);
  const visibleReviews = reviews.filter((item) => filter === "all" || item.category === filter);
  const selected = visibleReviews.find((item) => item.id === selectedId) ?? visibleReviews[0];
  const SelectedIcon = categoryIcon[selected.category];

  return <div className={`adp${dark ? " adp-dark" : ""}`}>
    <aside className="adp-sidebar" aria-label="Prototype navigation">
      <div className="adp-brand"><HavenLogo size={40} small /><span><strong>HAVEN</strong><small>SYSTEM ADMINISTRATION</small></span></div>
      <div className="adp-nav-label">Dashboard sections</div>
      <nav aria-label="Dashboard sections">
        <a className="adp-nav-active" href="#overview"><LayoutDashboard size={18} aria-hidden="true" /> Overview</a>
        <a href="#review-queue"><CircleAlert size={18} aria-hidden="true" /> Review queue <span>3</span></a>
        <a href="#system-posture"><Activity size={18} aria-hidden="true" /> System posture</a>
        <a href="#recent-activity"><FileClock size={18} aria-hidden="true" /> Activity</a>
      </nav>
      <div className="adp-side-foot"><ShieldCheck size={17} aria-hidden="true" /><span>Governance preview<br /><small>No live data or actions</small></span></div>
    </aside>

    <main className="adp-main" id="overview">
      <header className="adp-topbar">
        <div className="adp-topbar-location"><span>Workspace</span><ChevronRight size={14} aria-hidden="true" /><strong>Admin dashboard</strong></div>
        <div className="adp-topbar-actions"><span className="adp-sample-label">Prototype · sample data</span><button type="button" className="adp-theme-button" onClick={() => setDark((value) => !value)} aria-label={`Switch to ${dark ? "light" : "dark"} preview`} title={`Switch to ${dark ? "light" : "dark"} preview`}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button><span className="adp-avatar" aria-label="System Administrator">SA</span></div>
      </header>

      <div className="adp-content">
        <section className="adp-intro" aria-labelledby="adp-title">
          <div><p className="adp-eyebrow">SYSTEM ADMINISTRATION / OVERVIEW</p><h1 id="adp-title">Your governance desk.</h1><p>Review access risks, verify system posture, and trace recent changes from one place.</p></div>
          <div className="adp-intro-status"><span className="adp-status-icon"><Bell size={19} aria-hidden="true" /></span><span><strong>3 items to review</strong><small>Sample scenario for design review</small></span><ArrowRight size={18} aria-hidden="true" /></div>
        </section>

        <section className="adp-metrics" aria-label="Governance summary">
          <div className="adp-metric adp-metric-urgent"><span><KeyRound size={17} aria-hidden="true" /> Access reviews</span><strong>2</strong><small>Recovery and sign-in signals</small></div>
          <div className="adp-metric"><span><Server size={17} aria-hidden="true" /> System checks</span><strong>1</strong><small>Migration needs inspection</small></div>
          <div className="adp-metric"><span><Users size={17} aria-hidden="true" /> Active accounts</span><strong>126</strong><small>Staff and guest accounts</small></div>
          <div className="adp-metric"><span><CheckCircle2 size={17} aria-hidden="true" /> Services online</span><strong>4 / 4</strong><small>Sample monitored services</small></div>
        </section>

        <div className="adp-primary-grid">
          <section className="adp-card adp-queue" id="review-queue" aria-labelledby="adp-queue-heading">
            <div className="adp-card-head"><div><p className="adp-overline">DECISIONS FIRST</p><h2 id="adp-queue-heading">Review queue <span>3</span></h2><p>Choose a signal to see its evidence and next step.</p></div></div>
            <div className="adp-filters" role="group" aria-label="Filter review queue">{filters.map(({ key, label }) => <button key={key} type="button" className={filter === key ? "adp-filter-active" : ""} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div>
            <div className="adp-review-list">{visibleReviews.map((item) => { const Icon = categoryIcon[item.category]; return <button type="button" className={`adp-review-row${selected.id === item.id ? " adp-review-selected" : ""}`} key={item.id} aria-current={selected.id === item.id ? "true" : undefined} onClick={() => setSelectedId(item.id)}><span className={`adp-review-icon adp-${item.category}`}><Icon size={18} aria-hidden="true" /></span><span className="adp-review-copy"><span className="adp-review-meta">{categoryLabel[item.category]} <span aria-hidden="true">·</span> {item.time}</span><strong>{item.title}</strong><small>{item.summary}</small></span><span className={`adp-priority adp-priority-${item.priority.toLowerCase()}`}>{item.priority}</span><ChevronRight className="adp-row-arrow" size={16} aria-hidden="true" /></button> })}</div>
            <div className="adp-card-foot"><span>Showing {visibleReviews.length} of {reviews.length} sample signals</span><span>Read only preview</span></div>
          </section>

          <section className="adp-card adp-detail" aria-labelledby="adp-detail-heading" aria-live="polite">
            <div className="adp-detail-top"><span className={`adp-review-icon adp-${selected.category}`}><SelectedIcon size={20} aria-hidden="true" /></span><span className={`adp-priority adp-priority-${selected.priority.toLowerCase()}`}>{selected.priority} priority</span></div>
            <p className="adp-overline">SELECTED SIGNAL / {categoryLabel[selected.category].toUpperCase()}</p>
            <h2 id="adp-detail-heading">{selected.title}</h2><p className="adp-detail-summary">{selected.summary}</p>
            <div className="adp-evidence"><h3>What we know</h3><ul>{selected.evidence.map((point) => <li key={point}><CheckCircle2 size={15} aria-hidden="true" />{point}</li>)}</ul></div>
            <div className="adp-next"><span>RECOMMENDED NEXT STEP</span><p>{selected.next}</p></div>
            <div className="adp-detail-source"><span>Source module</span><strong>{selected.source}</strong><small>Live integration would open this module.</small></div>
          </section>
        </div>

        <div className="adp-secondary-grid">
          <section className="adp-card adp-posture" id="system-posture" aria-labelledby="adp-posture-heading"><div className="adp-card-head"><div><p className="adp-overline">TECHNICAL OVERSIGHT</p><h2 id="adp-posture-heading">System posture</h2><p>Checks stay separate from account decisions.</p></div><span className="adp-online"><span />Operational</span></div><div className="adp-posture-list"><div><Server size={17} aria-hidden="true" /><span><strong>Database connectivity</strong><small>Responding in sample state</small></span><b>Healthy</b></div><div><ShieldCheck size={17} aria-hidden="true" /><span><strong>Security policy</strong><small>Session and OTP configuration</small></span><b>Configured</b></div><div><Building2 size={17} aria-hidden="true" /><span><strong>Hotel setup</strong><small>Rooms and policy records</small></span><b>Available</b></div><div><CircleAlert size={17} aria-hidden="true" /><span><strong>Migration ledger</strong><small>Verification requested</small></span><b className="adp-check">Check</b></div></div></section>
          <section className="adp-card adp-activity" id="recent-activity" aria-labelledby="adp-activity-heading"><div className="adp-card-head"><div><p className="adp-overline">AUDITABILITY</p><h2 id="adp-activity-heading">Recent activity</h2><p>Changes remain traceable to the audit ledger.</p></div><FileClock size={20} aria-hidden="true" /></div><ol><li><span className="adp-timeline-dot" /><div><strong>Account role updated</strong><small>Users & Staff · sample admin event</small></div><time>09:42</time></li><li><span className="adp-timeline-dot" /><div><strong>Security policy reviewed</strong><small>Security Configuration · sample event</small></div><time>08:15</time></li><li><span className="adp-timeline-dot" /><div><strong>Room metadata changed</strong><small>Room Configuration · sample event</small></div><time>Yesterday</time></li></ol></section>
        </div>
        <div className="adp-prototype-note"><Settings2 size={17} aria-hidden="true" /><p><strong>Prototype scope</strong> — This preview tests the overview hierarchy and selection flow. Values and events are synthetic; production modules and authority checks are unchanged.</p><Clock3 size={16} aria-hidden="true" /></div>
      </div>
    </main>
  </div>;
}
