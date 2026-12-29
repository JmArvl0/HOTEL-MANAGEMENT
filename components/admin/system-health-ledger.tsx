"use client";

import { useState } from "react";
import { Activity, FileClock, Layers, ShieldAlert } from "lucide-react";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { Modal } from "@/components/ui/Modal";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { PendingMigrationsModal } from "./pending-migrations-modal";
import { formatHotelDateTime } from "@/lib/format";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import PaymentSettingsPanel from "@/components/owner/payment-settings-panel";
import type { SystemHealth } from "@/lib/system-health";

const label = (value: unknown) => String(value ?? "—").replaceAll("_", " ");
type Notify = (message: string, tone?: "info" | "success" | "warning" | "error") => void;
type Ledger = "migrations" | "audit" | "";
const filters = ["Applied", "Pending", "Differences", "Unknown dates"];

export function PaymentHealthPanel({ payments, gateway, notify, onRefresh }: {
  payments: SystemHealth["payments"]; gateway?: SystemHealth["gateway"]; notify?: Notify; onRefresh?: () => void;
}) {
  if (!payments) return <HavenSkeletonCard hasHeader />;
  return <PaymentSettingsPanel role="admin" payments={payments} gateway={gateway} notify={notify} onRefresh={onRefresh}/>;
}

export function SystemHealthLedger({ data, checked, stale, onProbe, notify, tab, onTab, openActivity }: {
  data: SystemHealth;
  checked: string; stale?: boolean;
  onProbe: () => void;
  notify?: Notify;
  tab: Ledger;
  onTab: (tab: Ledger) => void;
  openActivity: () => void;
}) {
  const [view, setView] = useState("Applied");
  const [pendingOpen, setPendingOpen] = useState(false);
  const [search, setSearch] = useState("");
  const { applied, appliedCount, status, pending = [], remoteOnly = [] } = data.migrations;
  const gap = (view === "Differences" || view === "Pending") && status === "unknown";
  const rows = view === "Applied" ? applied : view === "Pending" ? pending : view === "Unknown dates"
    ? applied.filter(row => !row.appliedAt) : [...pending, ...remoteOnly];
  const stamp = (at: string) => formatHotelDateTime(at, data.zone);
  const activity = data.activity;
  const probes = data.recentProbes ?? [];
  const query = search.replaceAll("_", " ").trim().toLowerCase();
  const filtered = tab === "migrations" ? rows.filter(row => `${row.version} ${label(row.name)}`.toLowerCase().includes(query)) : [];
  const page = useTablePagination(filtered);
  const updateSearch = (next: string) => { setSearch(next); page.setPage(1); };
  const clearSearch = () => updateSearch("");
  const canReview = tab === "migrations" && pending.length > 0 && status !== "unknown" && !stale;
  if (pendingOpen && !canReview) setPendingOpen(false);
  if (!tab) return null;
  if (pendingOpen && canReview) return <PendingMigrationsModal open onClose={() => setPendingOpen(false)}
    pending={pending} onCopied={() => notify?.("Command copied.", "success")}/>;

  return <Modal isOpen size="xl" title={tab === "migrations" ? "Migration ledger" : "Audit trail"}
    description={(stale ? "Previous results" : "Last checked") + " · " + checked}
    className="staff-task-dialog hp-ledger-modal" onClose={() => onTab("")}
    footer={<div className="staff-task-actions">
      {canReview && <button className="btn btn-soft" onClick={() => setPendingOpen(true)}>View pending files</button>}
      {tab === "audit" && <button className="btn btn-soft" onClick={openActivity}><Activity size={16}/>Open activity</button>}
      <button className="btn btn-primary" onClick={() => onTab("")}>Done</button>
    </div>}>
    <section className="system-health-ledger" aria-label="System health ledger">
      <SlidingRail active={tab} className="system-health-tablist" role="tablist" aria-label="System health ledgers" scrollControls>
        {([["migrations", "Migrations", Layers], ["audit", "Audit trail", FileClock]] as const).map(([key, name, Icon]) =>
          <button type="button" key={key} id={"sys-tab-" + key} role="tab" aria-selected={tab === key}
            tabIndex={tab === key ? 0 : -1} aria-controls={"sys-panel-" + key} onClick={() => onTab(key)}>
            <Icon size={16} aria-hidden="true"/>{name}
          </button>)}
      </SlidingRail>
      <div className="system-health-ledger-content">
        <div role="tabpanel" id="sys-panel-migrations" aria-labelledby="sys-tab-migrations" hidden={tab !== "migrations"}>
          <div className="hp-ledger-summary">
            <span>{appliedCount == null ? "Applied count unavailable" : appliedCount + " applied"} · {data.migrations.localCount ?? "Unknown"} local</span>
            <StatusBadge status={status === "in_sync" ? "healthy" : status !== "unknown" ? "pending" : ""}
              label={status === "in_sync" ? "In sync" : status === "unknown" ? "Unknown" : "Versions differ"}/>
          </div>
          <div className="hp-filters">
            <SlidingRail role="group" active={view} aria-label="Migration comparison" scrollControls>
              {filters.map(option => <button type="button" key={option} aria-pressed={view === option}
                onClick={() => { setView(option); page.setPage(1); }}>{option}</button>)}
            </SlidingRail>
            {!gap && appliedCount != null && <div className="system-health-searchrow">
              <HavenSearchInput value={search} onValueChange={updateSearch} label="Search migrations" placeholder="Version or name"/>
              <span className="system-health-count" aria-live="polite">{filtered.length} of {rows.length} shown</span>
            </div>}
          </div>
          {gap || appliedCount == null ? <div className="si-empty">Comparison unavailable. Run checks to refresh the ledger.</div> : !rows.length ? <div className="si-empty">{view === "Applied" ? "No migrations recorded." : view === "Pending" ? "No pending migrations." : view === "Unknown dates" ? "All applied versions have a recorded date." : "No version differences."}</div> : filtered.length === 0 ? (
            <div className="empty">
              <ShieldAlert size={21} aria-hidden="true" />
              <h3>No migrations match this search</h3>
              <p>Clear the search to see this list.</p>
              <button className="btn btn-soft" onClick={clearSearch}>
                Clear search
              </button>
            </div>
          ) : (
            <div className="system-health-tablewrap">
              <table className="system-health-table system-health-table--migrations" aria-label={view === "Differences" ? "Migration differences" : view === "Unknown dates" ? "Unknown migration dates" : view + " migrations"}>
                <colgroup>
                  <col className="col-version" />
                  <col className="col-name" />
                  <col className="col-date" />
                  <col className="col-status" />
                </colgroup>
                <thead>
                  <tr>
                    <th>Version</th>
                    <th>Name</th>
                    <th>Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map((row) => (
                    <tr key={row.version}>
                      <td>
                        <button className="hp-copy" aria-label={"Copy version " + row.version} onClick={async () => {
                          try { await navigator.clipboard.writeText(row.version); notify?.("Version copied.", "success"); }
                          catch { notify?.("Select the version to copy it manually.", "warning"); }
                        }}><code className="version-code">{row.version}</code></button>
                      </td>
                      <td>{label(row.name)}</td>
                      <td>
                        {row.appliedAt ? (
                          <>
                            {stamp(row.appliedAt)}
                            {row.approximate ? (
                              <span title="First recorded by this ledger — approximate for migrations applied before tracking began" aria-label="approximate date"> · Approx.</span>
                            ) : null}
                          </>
                        ) : (
                          pending.includes(row) ? "Not applied" : "Unknown"
                        )}
                      </td>
                      <td>
                        {pending.includes(row) ? <StatusBadge status="pending" /> : remoteOnly.includes(row) ? <StatusBadge status="info" label="Remote only" /> : <StatusBadge status="applied" />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!gap && appliedCount != null && <TablePagination
            {...page}
            onPageChange={page.setPage}
            noun={view === "Applied" ? "applied migrations" : "versions"}
          />}
        </div>
        <div role="tabpanel" id="sys-panel-audit" aria-labelledby="sys-tab-audit" hidden={tab !== "audit"}>
          <p className="hp-ledger-summary">Recent hotel events · {activity.auditEvents24h ?? "Count unavailable"} in the last 24 hours</p>
          {probes.length > 0 ? (
            <div className="system-health-tablewrap">
              <table className="system-health-table system-health-table--audit" aria-label="System audit trail">
                <colgroup>
                  <col className="col-time" />
                  <col className="col-action" />
                  <col className="col-entity" />
                  <col className="col-by" />
                </colgroup>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>By</th>
                  </tr>
                </thead>
                <tbody>
                  {probes.map((probe, index) => (
                    <tr key={`${probe.at}-${probe.action}-${index}`}>
                      <td>{stamp(probe.at)}</td>
                      <td>{label(probe.action)}</td>
                      <td>{label(probe.entity)}</td>
                      <td><span className="hp-by">By </span>{probe.actor ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">
              <ShieldAlert size={21} aria-hidden="true" />
              <h3>{data.recentProbes == null ? "Audit history unavailable" : "No audit events yet"}</h3>
              <button className="btn btn-soft" onClick={onProbe}>Run checks again</button>
            </div>
          )}
        </div>
      </div>
    </section>
  </Modal>;
}
