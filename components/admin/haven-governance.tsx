"use client";

import { useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Download, FileSpreadsheet, Printer, BriefcaseBusiness, ChevronRight, CircleCheck, CirclePause, Clock3, ConciergeBell, Crown, KeyRound, Link2Off,
  LockKeyhole, ReceiptText, RefreshCw, ShieldCheck, Brush, UserRound, UserRoundX, Wrench, type LucideIcon } from "lucide-react";
import { AccessDialog, type AccessTask } from "@/components/access/access-task";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { TablePagination } from "@/components/ui/table-pagination";
import { useRecords } from "@/components/ui/use-records";
import { accessPageSize, accessRestriction, accountState, roleName, type AccessFilters, type Account } from "@/lib/access";
import { ROLE_CAPABILITIES } from "@/lib/admin";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import { formatHotelDateTime } from "@/lib/format";
import { accessChecks, accountStates, blocked, directoryFilters, governanceCsv, startingRole,
  type AccessCheck, type AccountState, type GovernanceReport, type GovernanceSummary, type Selection } from "@/lib/governance";
import type { Role } from "@/lib/types";
import "@/components/manager/staff-inbox.css";
import "@/components/access/access.css";
import "./haven-governance.css";

const roleIcons: Record<Role, LucideIcon> = {
  owner: Crown, admin: ShieldCheck, manager: BriefcaseBusiness, front_desk: ConciergeBell,
  housekeeping: Brush, maintenance: Wrench, accounting: ReceiptText, guest: UserRound,
};
const stateIcons: Record<AccountState, LucideIcon> = {
  Active: CircleCheck, "Setup pending": Clock3, "Recovery required": KeyRound, Suspended: CirclePause, Inactive: UserRoundX,
};

const checks: Record<AccessCheck, { title: string; why: string; tone?: AccountState; icon: LucideIcon }> = {
  link: { title: "Setup link needed", tone: "Setup pending", icon: Link2Off,
    why: "These staff have no working link. Issue a one-hour link when they’re ready." },
  reset: { title: "Password reset needed", tone: "Recovery required", icon: KeyRound,
    why: "Verify who requested the reset before issuing a link." },
  block: { title: "Suspended accounts", tone: "Suspended", icon: CirclePause,
    why: "Review the reason before restoring access." },
  power: { title: "System permissions", icon: ShieldCheck,
    why: "Owners and administrators can change system settings. Check who still needs this access." },
};
const none: Selection = { role: "", state: "", check: "" };
const plural = (count: number) => count + (count === 1 ? " account" : " accounts");
const displayRole = (role: Role) => role === "admin" ? "Admin" : roleName(role);
type OpenAccount = (account: Account, action?: "status" | "recovery") => void;

function AccountRow({ row, actorId, byRole, open, openAccount }: {
  row: Account; actorId: string; byRole: boolean; open: (task: AccessTask) => void; openAccount?: OpenAccount;
}) {
  const state = accountState(row);
  const Icon = stateIcons[state];
  const restriction = accessRestriction("admin", actorId, row);
  const recovery = state === "Setup pending" || state === "Recovery required";
  const action = recovery ? "Issue link" : "Review";
  const identity = <>
    <ProfilePhoto self={row.id === actorId} size={36} />
    <span className="gv-name"><strong>{row.name}</strong><small>{byRole ? row.email : displayRole(row.role)}</small></span>
  </>;
  return <li>
    {openAccount ? <button className="gv-profile" aria-label={"View profile, " + row.name} onClick={() => openAccount(row)}>{identity}</button>
      : <span className="gv-profile">{identity}</span>}
    <span className="gv-pill" data-state={state}><Icon size={14} aria-hidden />{state}</span>
    {restriction ? <span className="gv-lock" title={restriction}>
      <LockKeyhole size={14} aria-hidden />{row.id === actorId ? "You" : "Protected"}<span className="sr-only">. {restriction}</span>
    </span> : state !== "Active" ? <button className="si-link" aria-label={action + ", " + row.name}
      onClick={() => open({ action: recovery ? "recovery" : "status", item: row })}>
      {action}<ArrowRight size={14} aria-hidden />
    </button> : openAccount && <button className="si-link" aria-label={"View " + row.name} onClick={() => openAccount(row)}>
      View<ArrowRight size={14} aria-hidden />
    </button>}
  </li>;
}

/** Counts by role for paper and PDF. The screen shows the same figures as an interactive list. */
function PrintTable({ summary }: { summary: GovernanceSummary }) {
  return <table className="gv-print"><caption>Accounts by role and status</caption>
    <thead><tr><th scope="col">Role</th>{accountStates.map(state => <th scope="col" key={state}>{state}</th>)}<th scope="col">Total</th></tr></thead>
    <tbody>{summary.roles.map(row => <tr key={row.role}><th scope="row">{roleName(row.role)}</th>
      {accountStates.map(state => <td key={state}>{row.states[state]}</td>)}<td>{row.total}</td></tr>)}
      <tr><th scope="row">All accounts</th>{accountStates.map(state => <td key={state}>{summary.states[state]}</td>)}<td>{summary.total}</td></tr></tbody>
  </table>;
}

function downloadCsv(summary: GovernanceSummary) {
  const url = URL.createObjectURL(new Blob([governanceCsv(summary)], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "haven-governance-" + summary.asOf.slice(0, 10) + ".csv";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}


function ExportReport({ summary, close }: { summary: GovernanceSummary; close: () => void }) {
  const [error, setError] = useState(false);
  return <Modal isOpen size="sm" title="Export account report" onClose={close} className="staff-task-dialog gv-sheet"
    description={formatHotelDateTime(summary.asOf)}>
    <div className="si-workspace gv-desk gv-export">
      <p>{plural(summary.total)} by role and status. No names or emails.</p>
      {error && <p role="alert">The file could not be prepared. Try again.</p>}
      <button className="si-button primary" onClick={() => {
        try { downloadCsv(summary); close(); } catch { setError(true); }
      }}><FileSpreadsheet size={17} aria-hidden />Download CSV</button>
      <button className="si-button" onClick={() => {
        close();
        requestAnimationFrame(() => window.print());
      }}><Printer size={17} aria-hidden />Print or save as PDF</button>
    </div>
  </Modal>;
}

export function HavenGovernance({ actorId, openDirectory, openAccount }: {
  actorId: string; openDirectory: (filters: Partial<AccessFilters>) => void; openAccount?: OpenAccount;
}) {
  const [selection, setSelection] = useState<Selection>({ ...none, check: "link" });
  const [mode, setMode] = useState<"checks" | "roles">("checks");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [lastSummary, setLastSummary] = useState<GovernanceSummary>();
  const [sheet, setSheet] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [task, setTask] = useState<AccessTask>();
  const [message, setMessage] = useState("");
  const detail = useRef<HTMLElement>(null);
  const params = new URLSearchParams({ ...selection, page: String(page) });
  const { data, failed, retry } = useRecords<GovernanceReport>("/api/admin/data?section=reports&" + params, revision);
  // Keep only the last checked totals while the selected five-row list loads.
  if (data && data.summary !== lastSummary) setLastSummary(data.summary);
  const summary = data?.summary ?? lastSummary;

  function choose(next: Partial<Selection>) {
    setSelection({ ...none, ...next });
    setPage(1);
    setMessage("");
  }
  function open(next: Partial<Selection>) {
    choose(next);
    if (detail.current && getComputedStyle(detail.current).display === "none") setSheet(true);
  }
  function refresh(note = "") {
    setMessage(note);
    setRevision(value => value + 1);
  }

  const title = <div><h1>Admin reports</h1>
    <p className="gv-muted">{summary ? "Checked " + formatHotelDateTime(summary.asOf) :
      failed ? "The last check did not finish" : "Checking accounts…"}</p></div>;
  if (!summary) return <section className="si-workspace gv-desk" aria-label="Admin reports">
    <header className="si-title">{title}</header>
    {failed ? <div className="si-box si-empty" role="alert"><h3>Accounts could not be checked</h3>
      <button className="si-button gv-retry" onClick={retry}><RefreshCw size={15} aria-hidden />Try again</button></div>
      : <div role="status" aria-label="Loading account report"><HavenSkeletonCard hasHeader /></div>}
  </section>;

  const { role, state, check } = selection;
  const current = summary.roles.find(row => row.role === role);
  const heading = check ? checks[check].title : role ? displayRole(role) : state;
  const total = data?.total ?? (check ? summary.checks[check] : current ?
    (state ? current.states[state] : current.total) : summary.states[state || "Active"]);
  const staff = summary.roles.filter(row => row.role !== "guest");
  const guests = summary.roles.find(row => row.role === "guest");
  const sum = (rows: typeof staff, active = false) => rows.reduce((n, row) => n + (active ? row.states.Active : row.total), 0);
  const clear = !accessChecks.some(key => key !== "power" && summary.checks[key]);
  const panel = <>
    {check && total > 0 && <p className="gv-why">{checks[check].why}</p>}
    {current && role && <>
      <details key={role}><summary>Role capabilities</summary>
        <ul>{ROLE_CAPABILITIES[role].map(item => <li key={item}>{item}</li>)}</ul>
      </details>
      {(current.total > 0 || state) && <SlidingRail active={state || "all"} className="haven-glide"
        role="group" aria-label={"Filter " + heading + " by status"}>
        <button aria-pressed={!state} onClick={() => choose({ role })}>All <b>{current.total}</b></button>
        {accountStates.filter(value => current.states[value] > 0 || state === value).map(value =>
          <button key={value} aria-pressed={state === value} onClick={() => choose({ role, state: value })}>
            {value} <b>{current.states[value]}</b>
          </button>)}
      </SlidingRail>}
    </>}
    {message && <p className="gv-why" role="status">{message}</p>}
    {failed ? <div className="si-empty" role="alert"><h3>This list could not be loaded</h3>
      <button className="si-button gv-retry" onClick={retry}>Try again</button></div>
      : !data ? <div className="gv-loading" role="status">Loading accounts…</div>
      : !data.rows.length ? <div className="si-empty"><h3><CircleCheck size={17} aria-hidden />
        {role && !state ? "No one has this role." : "No accounts in this list."}</h3></div>
      : <ul className="gv-people">{data.rows.map(row =>
        <AccountRow key={row.id} row={row} actorId={actorId} byRole={!!role} open={setTask} openAccount={openAccount} />)}</ul>}
    <footer className="gv-foot">
      <button className="si-link" onClick={() => openDirectory(directoryFilters(selection))}>
        {check === "link" ? "All pending setups" : "Open in Users & Staff"}<ArrowUpRight size={15} aria-hidden />
      </button>
      {data && data.pageCount > 1 && <TablePagination page={data.page} pageCount={data.pageCount} total={data.total}
        start={(data.page - 1) * accessPageSize + 1} end={(data.page - 1) * accessPageSize + data.rows.length}
        noun="accounts" onPageChange={setPage} />}
    </footer>
  </>;

  return <section className="si-workspace gv-desk" aria-label="Admin reports">
    <header className="si-title">{title}
      <div className="si-options">
        <button className="si-button gv-refresh" aria-label="Refresh report" title="Refresh report" onClick={() => refresh()}>
          <RefreshCw size={17} aria-hidden />
        </button>
        <button className="si-button primary" disabled={!data} onClick={() => setExporting(true)}>
          <Download size={16} aria-hidden />Export
        </button>
      </div>
    </header>
    <div className="gv-states si-box" role="group" aria-label="Accounts by sign-in status">
      {accountStates.map(value => {
        const Icon = stateIcons[value];
        return <button key={value} data-state={value} aria-pressed={state === value && !role} onClick={() => open({ state: value })}>
          <Icon size={17} aria-hidden /><span>{value === "Active" ? "Can sign in" : value}</span>
          <strong>{summary.states[value]}{value === "Active" && <small> of {summary.total}</small>}</strong>
        </button>;
      })}
    </div>
    <div className="gv-main">
      <section className="si-box gv-queue" aria-label="Account groups">
        <SlidingRail className="haven-glide" active={mode} role="group" aria-label="Account totals">
          <button aria-pressed={mode === "checks"} onClick={() => {
            setMode("checks");
            choose({ check: accessChecks.find(key => summary.checks[key] > 0) ?? "link" });
          }}>Review first</button>
          <button aria-pressed={mode === "roles"} onClick={() => {
            setMode("roles");
            choose({ role: startingRole(summary.roles) });
          }}>By role</button>
        </SlidingRail>
        {mode === "checks" ? <div className="gv-list">
          {clear && <p className="gv-clear"><CircleCheck size={17} aria-hidden />No setup, reset or suspension issues</p>}
          {accessChecks.map(key => {
            const { title: name, tone, icon: Icon } = checks[key];
            return <button key={key} aria-pressed={check === key} onClick={() => open({ check: key })}>
              <span className="gv-chip" data-state={tone}><Icon size={18} aria-hidden /></span>
              <span className="gv-name">{name}</span><b>{summary.checks[key]}</b><ChevronRight size={16} aria-hidden />
            </button>;
          })}
        </div> : <div className="gv-list">
          {summary.roles.map(row => {
            const Icon = roleIcons[row.role];
            return <button key={row.role} aria-pressed={role === row.role} onClick={() => open({ role: row.role })}>
              <Icon size={18} aria-hidden /><span className="gv-name">{displayRole(row.role)}
                <small>{row.role === "accounting" ? "Retired role" : !row.total ? "No accounts" :
                  blocked(row) ? blocked(row) + " can’t sign in" : "All active"}</small>
              </span><b>{row.total}</b><ChevronRight size={16} aria-hidden />
            </button>;
          })}
        </div>}
      </section>
      <section className="si-box gv-detail" ref={detail} aria-labelledby="gv-subject">
        <header className="gv-subject"><h2 id="gv-subject">{heading}</h2><span aria-live="polite">{plural(total)}</span></header>
        {!sheet && panel}
      </section>
    </div>
    <div className="gv-split"><span>Staff <b>{sum(staff, true)} of {sum(staff)}</b> can sign in</span>
      {guests && <span>Guests <b>{guests.states.Active} of {guests.total}</b> can sign in</span>}</div>
    <PrintTable summary={summary} />
    {sheet && !task && <Modal isOpen onClose={() => setSheet(false)} title={heading} size="lg"
      description={plural(total)} className="staff-task-dialog gv-sheet">
      <div className="si-workspace gv-desk">{panel}</div>
    </Modal>}
    {task && <AccessDialog task={task} scope="admin" close={() => setTask(undefined)} saved={note => refresh(note)} />}
    {exporting && data && <ExportReport summary={summary} close={() => setExporting(false)} />}
  </section>;
}
