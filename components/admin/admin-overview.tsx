"use client";

import { useRef, useState } from "react";
import {
  Activity, AlertTriangle, Bell, CheckCircle2, ChevronRight, Clock3,
  FileClock, HardDrive, KeyRound, LockKeyhole, Server, ShieldCheck, Users,
} from "lucide-react";
import { formatHotelDateTime } from "@/lib/format";
import { buildAdminPosture, buildAdminReviewSignals, type AdminReviewSignal } from "@/lib/admin-overview";
import type { RecordItem } from "@/lib/types";
import type { SystemHealth } from "@/lib/system-health";
import "./admin-overview.css";

export type AdminOverviewData = { metrics: Record<string, number>; roleCounts: Record<string, number>; recentAudit: RecordItem[] };
export type AdminOverviewDestination = "users" | "security" | "system" | "audit";

const filters = [
  { key: "all", label: "All" }, { key: "access", label: "Access" },
  { key: "security", label: "Security" }, { key: "system", label: "System" },
] as const;
type Filter = (typeof filters)[number]["key"];
const categoryLabel = { access: "Account access", security: "Security", system: "System health" };
const categoryIcon = { access: Users, security: LockKeyhole, system: Server };
const postureIcon = { database: Server, storage: HardDrive, migrations: Activity, deployment: ShieldCheck };
const sourceLabel = { users: "Users & Staff", security: "Security events", system: "System Health" };

export default function AdminOverview({ data, system, systemState, onNavigate }: {
  data: AdminOverviewData;
  system: SystemHealth | null;
  systemState: "loading" | "ready" | "error";
  onNavigate: (section: AdminOverviewDestination) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState("");
  const detailRef = useRef<HTMLElement>(null);
  const signals = buildAdminReviewSignals(data.metrics ?? {}, systemState === "ready" ? system : null);
  const visible = signals.filter((signal) => filter === "all" || signal.category === filter);
  const selected = visible.find((signal) => signal.id === selectedId) ?? visible[0];
  const SelectedIcon = selected ? categoryIcon[selected.category] : null;
  const posture = buildAdminPosture(systemState === "ready" ? system : null);
  const systemSignalCount = signals.filter((signal) => signal.category === "system").length;
  const unknownCheckCount = posture.filter((row) => row.state === "unknown").length;
  const verifiedCheckCount = posture.filter((row) => row.state === "healthy").length;
  const postureLabel = systemState === "loading" ? "Checking" : systemState === "error" ? "Unavailable" : posture.some((row) => row.state === "attention") ? "Needs attention" : unknownCheckCount ? "Partly verified" : "Verified healthy";
  const statusTitle = signals.length ? `${signals.length} signal${signals.length === 1 ? "" : "s"} to review` : systemState === "ready" ? "No current review signals" : systemState === "loading" ? "Checking system health" : "System checks unavailable";
  const statusDetail = systemState === "ready" && system ? `System checked ${formatHotelDateTime(system.db.checkedAt)}` : systemState === "loading" ? "Account checks are available now" : "Account checks are available; system status is unknown";
  const selectSignal = (signal: AdminReviewSignal) => {
    setSelectedId(signal.id);
    if (window.matchMedia?.("(max-width: 900px)").matches) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ block: "start", behavior: reduceMotion ? "instant" : "smooth" }));
    }
  };

  return <div className="admin-gov">
    <section className="admin-gov-head" aria-labelledby="admin-gov-title">
      <div><p className="admin-gov-eyebrow">SYSTEM ADMINISTRATION / OVERVIEW</p><h1 id="admin-gov-title">Your governance desk.</h1><p>Review access risks, verify system posture, and trace recent changes from one place.</p></div>
      <div className="admin-gov-head-status"><span className="admin-gov-head-icon"><Bell size={18} aria-hidden="true" /></span><span><strong>{statusTitle}</strong><small>{statusDetail}</small></span></div>
    </section>

    <section className="admin-gov-metrics" aria-label="Governance summary">
      <button type="button" className={`admin-gov-metric${Number(data.metrics?.attention ?? 0) ? " admin-gov-metric-urgent" : ""}`} onClick={() => onNavigate("users")}><span><KeyRound size={17} aria-hidden="true" /> Accounts to review</span><strong>{Number(data.metrics?.attention ?? 0)}</strong><small>Suspended or recovery-required</small></button>
      <button type="button" className="admin-gov-metric" onClick={() => onNavigate("system")}><span><Server size={17} aria-hidden="true" /> System checks</span><strong>{systemState === "ready" ? systemSignalCount : "—"}</strong><small>{systemState === "error" ? "System checks unavailable" : systemState === "loading" ? "Checking system health" : "Confirmed issues to inspect"}</small></button>
      <button type="button" className="admin-gov-metric" onClick={() => onNavigate("users")}><span><Users size={17} aria-hidden="true" /> Active accounts</span><strong>{Number(data.metrics?.activeUsers ?? 0)}</strong><small>Current account register</small></button>
      <button type="button" className="admin-gov-metric" onClick={() => onNavigate("system")}><span><CheckCircle2 size={17} aria-hidden="true" /> Verified checks</span><strong>{systemState === "ready" ? `${verifiedCheckCount} / ${posture.length}` : "—"}</strong><small>{systemState === "ready" ? unknownCheckCount ? `${unknownCheckCount} undetermined` : "Latest system probe" : "Awaiting system probe"}</small></button>
    </section>

    <div className="admin-gov-primary">
      <section className="admin-gov-card admin-gov-queue" aria-labelledby="admin-gov-queue-title">
        <div className="admin-gov-card-head"><div><p className="admin-gov-overline">DECISIONS FIRST</p><h2 id="admin-gov-queue-title">Review queue <span>{signals.length}</span></h2><p>Choose a signal to see its evidence and next step.</p></div></div>
        <div className="admin-gov-filters" role="group" aria-label="Filter review queue">{filters.map(({ key, label }) => <button key={key} type="button" className={filter === key ? "active" : ""} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div>
        {visible.length ? <div className="admin-gov-review-list">{visible.map((signal) => { const Icon = categoryIcon[signal.category]; return <button key={signal.id} type="button" className={`admin-gov-review-row${selected?.id === signal.id ? " selected" : ""}`} aria-current={selected?.id === signal.id ? "true" : undefined} onClick={() => selectSignal(signal)}><span className={`admin-gov-review-icon ${signal.category}`}><Icon size={18} aria-hidden="true" /></span><span className="admin-gov-review-copy"><span className="admin-gov-review-meta">{categoryLabel[signal.category]}</span><strong>{signal.title}</strong><small>{signal.summary}</small></span><span className={`admin-gov-priority ${signal.priority}`}>{signal.priority === "high" ? "High" : "Medium"}</span><ChevronRight size={16} aria-hidden="true" /></button> })}</div> : <div className={`admin-gov-empty ${systemState}`}>{systemState === "error" ? <AlertTriangle size={22} aria-hidden="true" /> : systemState === "loading" ? <Clock3 size={22} aria-hidden="true" /> : <CheckCircle2 size={22} aria-hidden="true" />}<strong>{filter === "all" && systemState === "ready" ? "No current review signals" : `No ${filter === "all" ? "review" : filter} signals`}</strong><p>{systemState === "error" ? "No account or security signals were found. System checks are unavailable." : systemState === "loading" ? "No account or security signals were found. System checks are still loading." : "No signals in this view. Other governance modules remain available from the sidebar."}</p></div>}
        <div className="admin-gov-card-foot"><span>Showing {visible.length} of {signals.length} live signals</span><span>Read only overview</span></div>
      </section>

      <section ref={detailRef} className="admin-gov-card admin-gov-detail" aria-labelledby="admin-gov-detail-title">
        {selected ? <><div className="admin-gov-detail-top"><span className={`admin-gov-review-icon ${selected.category}`}>{SelectedIcon && <SelectedIcon size={20} aria-hidden="true" />}</span><span className={`admin-gov-priority ${selected.priority}`}>{selected.priority === "high" ? "High" : "Medium"} priority</span></div><p className="admin-gov-overline">SELECTED SIGNAL / {categoryLabel[selected.category].toUpperCase()}</p><h2 id="admin-gov-detail-title" aria-live="polite">{selected.title}</h2><p className="admin-gov-detail-summary">{selected.summary}</p><div className="admin-gov-evidence"><h3>What we know</h3><ul>{selected.evidence.map((point) => <li key={point}><CheckCircle2 size={15} aria-hidden="true" />{point}</li>)}</ul></div><div className="admin-gov-next"><span>RECOMMENDED NEXT STEP</span><p>{selected.next}</p></div><div className="admin-gov-detail-source"><span>Source module</span><button type="button" onClick={() => onNavigate(selected.source)}>Open {sourceLabel[selected.source]} <ChevronRight size={15} aria-hidden="true" /></button></div></> : <div className="admin-gov-detail-empty"><ShieldCheck size={28} aria-hidden="true" /><h2 id="admin-gov-detail-title">{systemState === "ready" ? "Nothing selected" : "System status pending"}</h2><p>{systemState === "error" ? "System checks could not be loaded. Open System Health to inspect them." : systemState === "loading" ? "Account signals are current while system checks load." : "Select a review signal when one appears, or inspect the governance modules from the sidebar."}</p><button type="button" onClick={() => onNavigate("system")}>Open System Health <ChevronRight size={15} aria-hidden="true" /></button></div>}
      </section>
    </div>

    <div className="admin-gov-secondary">
      <section className="admin-gov-card admin-gov-posture" aria-labelledby="admin-gov-posture-title"><div className="admin-gov-card-head"><div><p className="admin-gov-overline">TECHNICAL OVERSIGHT</p><h2 id="admin-gov-posture-title">System posture</h2><p>Checks stay separate from account decisions.</p></div><span className={`admin-gov-posture-badge ${systemState === "ready" && posture.some((row) => row.state === "attention") ? "attention" : systemState === "ready" && !unknownCheckCount ? "healthy" : "unknown"}`}>{postureLabel}</span></div><div className="admin-gov-posture-list">{posture.map((row) => { const Icon = postureIcon[row.id as keyof typeof postureIcon]; return <div key={row.id}><Icon size={17} aria-hidden="true" /><span><strong>{row.label}</strong><small>{row.detail}</small></span><b className={row.state}>{row.status}</b></div> })}</div><div className="admin-gov-posture-foot"><span>{systemState === "ready" && system ? `Checked ${formatHotelDateTime(system.db.checkedAt)}` : systemState === "error" ? "System status could not be verified" : "Checking system status"}</span><button type="button" onClick={() => onNavigate("system")}>Open System Health <ChevronRight size={14} aria-hidden="true" /></button></div></section>
      <section className="admin-gov-card admin-gov-activity" aria-labelledby="admin-gov-activity-title"><div className="admin-gov-card-head"><div><p className="admin-gov-overline">AUDITABILITY</p><h2 id="admin-gov-activity-title">Recent activity</h2><p>Changes remain traceable to the audit ledger.</p></div><FileClock size={20} aria-hidden="true" /></div>{data.recentAudit?.length ? <ol>{data.recentAudit.slice(0, 3).map((item) => <li key={String(item.id)}><span className="admin-gov-timeline-dot" /><div><strong>{String(item.action ?? "Activity recorded").replaceAll("_", " ")}</strong><small>{String(item.entity_type ?? "Administrative record").replaceAll("_", " ")}</small></div><time dateTime={String(item.created_at)}>{formatHotelDateTime(String(item.created_at))}</time></li>)}</ol> : <p className="admin-gov-no-activity">No recent governance activity was returned.</p>}<div className="admin-gov-activity-foot"><button type="button" onClick={() => onNavigate("audit")}>View audit log <ChevronRight size={14} aria-hidden="true" /></button></div></section>
    </div>
    <p className="admin-gov-note"><AlertTriangle size={15} aria-hidden="true" />Review signals summarize existing records. Make account, security, and system changes in their source modules.</p>
  </div>;
}
