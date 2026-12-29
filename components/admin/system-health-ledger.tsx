"use client";

import { SlidingRail } from "@/components/ui/sliding-rail";
import { useRef, useState } from "react";
import { CreditCard, FileText, Layers, ShieldAlert } from "lucide-react";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { PendingMigrationsModal } from "./pending-migrations-modal";
import { formatHotelDateTime } from "@/lib/format";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { DepositMethodSwitch } from "@/components/ui/deposit-method-switch";
import type { SystemHealth } from "@/lib/system-health";

const label = (value: unknown) => String(value ?? "—").replaceAll("_", " ");

const tabs = [
  { key: "migrations", label: "Applied Migrations", Icon: Layers },
  { key: "payment", label: "Payment Configuration", Icon: CreditCard },
  { key: "audit", label: "Audit Trail", Icon: FileText },
] as const;

type TabKey = (typeof tabs)[number]["key"];

export function PaymentHealthPanel({ payments, gateway, notify, onRefresh }: { payments: SystemHealth["payments"]; gateway?: SystemHealth["gateway"]; notify?: (message: string, tone?: "info" | "success" | "warning" | "error") => void; onRefresh?: () => void }) {
  if (!payments)
    return (
      <HavenSkeletonCard hasHeader />
    );
  return (
    <>
      <div className="panel-heading">
        <div>
          <h3>Payment configuration</h3>
          <p>Owner and Admin can switch online checkout for new reservations.</p>
        </div>
        <StatusBadge status={payments.status === "Active" ? "paid" : "expired"} label={payments.status} />
      </div>
      <dl className="system-health-config">
        <div><dt>Xendit sandbox</dt><dd>{gateway?.xenditConfigured ? "Configured · Test mode only" : "Not configured"} · /api/webhooks/xendit</dd></div>
        <div>
          <dt>Configured by</dt>
          <dd>{payments.configuredBy ?? "Unknown"}</dd>
        </div>
        <div>
          <dt>Last updated</dt>
          <dd>
            {payments.lastUpdated
              ? new Date(payments.lastUpdated).toLocaleString("en-PH", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })
              : "Unknown"}
          </dd>
        </div>
        <DepositMethodSwitch
          key={payments.version}
          current={payments.depositMethod}
          version={payments.version}
          xenditOn={gateway?.xenditConfigured}
          notify={notify}
          onRefresh={onRefresh}
        />
      </dl>
    </>
  );
}

export function SystemHealthLedger({
  data,
  checked, stale,
  onProbe,
  notify,
}: {
  data: SystemHealth;
  checked: string; stale?: boolean;
  onProbe?: () => void;
  notify?: (message: string, tone?: "info" | "success" | "warning" | "error") => void;
}) {
  const [view, setView] = useState("Applied");
  const [pendingOpen, setPendingOpen] = useState(false);
  const { applied, appliedCount, status, pending = [], remoteOnly = [] } = data.migrations;
  const gap = (view === "Differences" || view === "Pending") && status === "unknown";
  const rows = view === "Applied" ? applied : view === "Pending" ? pending : view === "Unknown dates"
    ? applied.filter(row => !row.appliedAt) : [...pending, ...remoteOnly];
  const stamp = (at: string) => formatHotelDateTime(at, data.zone);
  const activity = data?.activity ?? {};
  const probes = data?.recentProbes ?? [];
  const [tab, setTab] = useState<TabKey>("migrations");
  const [search, setSearch] = useState("");
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onTabKeys = (event: React.KeyboardEvent) => {
    const order = tabs.map((t) => t.key);
    const at = order.indexOf(tab);
    if (event.key === "ArrowRight") setTab(order[(at + 1) % order.length]);
    else if (event.key === "ArrowLeft") setTab(order[(at - 1 + order.length) % order.length]);
    else if (event.key === "Home") setTab(order[0]);
    else if (event.key === "End") setTab(order[order.length - 1]);
    else return;
    event.preventDefault();
    const next = order[(at + (event.key === "ArrowLeft" ? -1 : 1) + order.length) % order.length];
    tabRefs.current[event.key === "Home" ? order[0] : event.key === "End" ? order[order.length - 1] : next]?.focus();
  };
  const filtered = rows.filter((row) =>
    `${row.version} ${row.name}`.toLowerCase().includes(search.toLowerCase()),
  );
  const page = useTablePagination(filtered);
  const clearSearch = () => setSearch("");

  return (
    <section className="system-health-ledger" aria-label="System health ledger">
      <div className="data-panel system-health-ledger-tabs">
        <SlidingRail active={tab} className="system-health-tablist"
          role="tablist"
          aria-label="System health ledgers"
          onKeyDown={onTabKeys}
        >
          {tabs.map(({ key, label: tabLabel, Icon }) => (
            <button
              key={key}
              ref={(element) => {
                tabRefs.current[key] = element;
              }}
              type="button"
              role="tab"
              id={`sys-tab-${key}`}
              aria-selected={tab === key}
              aria-controls={`sys-panel-${key}`}
              tabIndex={tab === key ? 0 : -1}
              className={tab === key ? "active" : ""}
              onClick={() => setTab(key)}
            >
              <span className="sys-ico--inline" aria-hidden="true">
                <Icon size={14} />
              </span>
              {tabLabel}
            </button>
          ))}
        </SlidingRail>
      </div>
      <div className="data-panel system-health-ledger-content">
        <div
          role="tabpanel"
          id="sys-panel-migrations"
          aria-labelledby="sys-tab-migrations"
          hidden={tab !== "migrations"}
        >
          <div className="panel-heading">
            <div>
              <h3>Migration ledger</h3>
              <p>{appliedCount == null ? "Applied count unavailable" : appliedCount + " applied"} · {data.migrations.localCount ?? "Unknown"} local</p>
            </div>
            <StatusBadge
              status={status === "in_sync" ? "healthy" : status !== "unknown" ? "pending" : ""}
              label={status === "in_sync" ? "In sync" : status === "unknown" ? "Unknown" : "Versions differ"}
            />
          </div>
          <div className="hp-filters" role="group" aria-label="Migration comparison">
            {["Applied","Pending","Differences","Unknown dates"].map(option =>
              <button key={option} aria-pressed={view === option} className="si-button" onClick={() => setView(option)}>{option}</button>)}
            {pending.length > 0 && status !== "unknown" && !stale && <button className="si-button" onClick={() => setPendingOpen(true)}>View pending files</button>}
          </div>
          <PendingMigrationsModal open={pendingOpen && !stale && !!pending.length} onClose={() => setPendingOpen(false)} pending={pending} onCopied={() => notify?.("Command copied.", "success")} />
          {!gap && appliedCount != null && <div className="system-health-searchrow">
            <HavenSearchInput
              value={search}
              onValueChange={setSearch}
              label="Search migrations"
              placeholder="Search version or name..."
            />
            <span className="system-health-count" aria-live="polite">
              {filtered.length} of {rows.length} shown
            </span>
          </div>}
          {gap || appliedCount == null ? <div className="si-empty">Comparison unavailable. Run checks to refresh the ledger.</div> : !rows.length ? <div className="si-empty">{view === "Applied" ? "No migrations recorded." : view === "Pending" ? "No pending migrations." : view === "Unknown dates" ? "All applied versions have a recorded date." : "No version differences."}</div> : filtered.length === 0 ? (
            <div className="empty">
              <ShieldAlert size={21} aria-hidden="true" />
              <h3>No migrations match this search</h3>
              <p>Try clearing the search to see every applied migration.</p>
              <button className="table-action" onClick={clearSearch}>
                Clear search
              </button>
            </div>
          ) : (
            <div className="system-health-tablewrap">
              <table className="system-health-table system-health-table--migrations" aria-label={view === "Differences" ? "Migration differences" : view === "Unknown dates" ? "Unknown migration dates" : view + " migrations"}>
                {/* Column minimums live in system-health.css as --sys-col-*. The
                    LAST column (Status) deliberately carries no width: it is the
                    only unconstrained one, so the browser hands it the leftover
                    width and the other columns stay content-width and adjacent.
                    Give it a width and the slack moves back between columns —
                    see the note in system-health.css. */}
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
            note={`Last checked ${checked} · auto-refresh every minute`}
          />}
        </div>
        <div
          role="tabpanel"
          id="sys-panel-payment"
          aria-labelledby="sys-tab-payment"
          hidden={tab !== "payment"}
        >
          {!data.payments || stale ? <p className="si-empty">Refresh checks to verify payment configuration.</p> : <PaymentHealthPanel payments={data.payments} gateway={data.gateway} notify={notify} onRefresh={onProbe} />}
        </div>
        <div
          role="tabpanel"
          id="sys-panel-audit"
          aria-labelledby="sys-tab-audit"
          hidden={tab !== "audit"}
        >
          <div className="panel-heading">
            <div>
              <h3>Audit trail</h3>
              <p>
                Recent hotel events · {activity.auditEvents24h ?? "Count unavailable"} in the last 24 hours
              </p>
            </div>
          </div>
          {probes.length > 0 ? (
            <div className="system-health-tablewrap">
              <table className="system-health-table system-health-table--audit" aria-label="System audit trail">
                {/* Column minimums live in system-health.css as --sys-col-*.
                    Entity is the one unconstrained column: short single tokens
                    absorb the leftover, while By keeps its own allotment so
                    actor names never shred mid-word. */}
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
              {onProbe ? <button className="si-button" onClick={onProbe}>Run checks again</button> : null}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
