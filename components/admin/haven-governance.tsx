"use client";

import { useRef, useState, type CSSProperties } from "react";
import { BriefcaseBusiness, ChevronRight, CircleCheck, CirclePause, Clock3, ConciergeBell, Crown, KeyRound, Link2Off,
  LockKeyhole, ReceiptText, RefreshCw, ShieldCheck, Brush, UserRound, UserRoundX, Wrench, type LucideIcon } from "lucide-react";
import { AccessDialog, type AccessTask } from "@/components/access/access-task";
import { DownloadMenu, printDownload } from "@/components/ui/download-menu";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { TablePagination } from "@/components/ui/table-pagination";
import { useRecords } from "@/components/ui/use-records";
import { accessPageSize, accessRestriction, accountState, roleName, type AccessFilters, type Account } from "@/lib/access";
import { ROLE_CAPABILITIES } from "@/lib/admin";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import { formatHotelDateTime } from "@/lib/format";
import { accessChecks, accountStates, blocked, directoryFilters, governanceCsv,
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
const checks: Record<AccessCheck, { title: string; hint: string; why: string; tone: AccountState; icon: LucideIcon }> = {
  link: { title: "Setup link needed", hint: "Staff with no working link", tone: "Suspended", icon: Link2Off,
    why: "These staff cannot sign in and have no working setup link. A new link lasts one hour, so issue it when they are ready." },
  reset: { title: "Password reset needed", hint: "Locked out until it is done", tone: "Recovery required", icon: KeyRound,
    why: "Confirm the request came from the account holder before issuing a link." },
  block: { title: "Suspended accounts", hint: "Check that each block still applies", tone: "Suspended", icon: CirclePause,
    why: "A suspended account stays blocked until someone reviews it." },
  power: { title: "Can change system settings", hint: "Owners and administrators", tone: "Setup pending", icon: ShieldCheck,
    why: "These roles can change accounts, security and hotel policies. Check that each person still needs this access." },
};
const none: Selection = { role: "", state: "", check: "" };
const plural = (count: number) => count + (count === 1 ? " account" : " accounts");
const displayRole = (role: Role) => role === "guest" ? "Guests" : roleName(role);

function Meter({ states }: { states: Record<AccountState, number> }) {
  return <span className="gv-meter" aria-hidden="true">{accountStates.filter(state => states[state] > 0).map(state =>
    <i key={state} data-state={state} style={{ "--n": states[state] } as CSSProperties} />)}</span>;
}

function AccountRow({ row, actorId, byRole, open }: { row: Account; actorId: string; byRole: boolean; open: (task: AccessTask) => void }) {
  const state = accountState(row);
  const Icon = stateIcons[state];
  const restriction = accessRestriction("admin", actorId, row);
  const recovery = state === "Setup pending" || state === "Recovery required";
  const action = recovery ? "Issue link" : "Review";
  return <li>
    <span className="ax-avatar" aria-hidden="true"><ProfilePhoto self={row.id === actorId} /></span>
    <span className="gv-name"><strong>{row.name}</strong><small>{byRole ? row.email : roleName(row.role)}</small></span>
    <span className="gv-pill" data-state={state}><Icon size={14} aria-hidden />{state}</span>
    {restriction ? <span className="gv-lock" title={restriction}><LockKeyhole size={14} aria-hidden />{row.id === actorId ? "You" : "Protected"}<span className="sr-only">. {restriction}</span></span>
      : state !== "Active" && <button className="si-button" aria-label={action + ", " + row.name}
        onClick={() => open({ action: recovery ? "recovery" : "status", item: row })}>{action}</button>}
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

export function HavenGovernance({ actorId, openDirectory }: { actorId: string; openDirectory: (filters: Partial<AccessFilters>) => void }) {
  const [chosen, setChosen] = useState<Selection>();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [report, setReport] = useState<GovernanceReport>();
  const [sheet, setSheet] = useState(false);
  const [task, setTask] = useState<AccessTask>();
  const [message, setMessage] = useState("");
  const detail = useRef<HTMLElement>(null);
  const params = new URLSearchParams({ ...(chosen ?? none), page: String(page) });
  const { data, failed, retry } = useRecords<GovernanceReport>("/api/admin/data?section=reports&" + params, revision);
  // Keep the last checked totals on screen while another list loads.
  if (data && data !== report) setReport(data);
  const summary = (data ?? report)?.summary;
  const selection = chosen ?? (data ?? report)?.selection ?? none;

  function choose(next: Partial<Selection>) {
    setChosen({ ...none, ...next });
    setPage(1);
    setMessage("");
  }
  function open(next: Partial<Selection>) {
    choose(next);
    // Narrow workspaces hide the side panel, so the same list opens in a sheet.
    if (detail.current && getComputedStyle(detail.current).display === "none") setSheet(true);
  }
  function refresh(note = "") {
    setMessage(note);
    setRevision(value => value + 1);
  }

  const title = <div><small>Administration</small><h1>Haven Governance</h1>
    <p className="gv-muted">{summary ? "Checked " + formatHotelDateTime(summary.asOf) : failed ? "The last check did not finish" : "Checking accounts…"}</p></div>;
  if (!summary) return <section className="si-workspace gv" aria-label="Haven Governance">
    <header className="si-title">{title}</header>
    {failed ? <div className="si-box si-empty" role="alert"><h3>Accounts could not be checked</h3>
      <p>No numbers are shown because they may be wrong. Your accounts are not affected.</p>
      <button className="si-button primary gv-retry" onClick={retry}><RefreshCw size={15} />Try again</button></div>
      : <div role="status" aria-label="Loading account report"><HavenSkeletonCard hasHeader /></div>}
  </section>;

  const { role, state, check } = selection;
  const current = summary.roles.find(row => row.role === role);
  const review = checks[check || "link"];
  const heading = check ? review.title : role ? displayRole(role) : state;
  const HeadIcon = check ? review.icon : role ? roleIcons[role] : stateIcons[state || "Active"];
  const total = check ? summary.checks[check] : current ? current.total : summary.states[state || "Active"];
  const staff = summary.roles.filter(row => row.role !== "guest");
  const guests = summary.roles.find(row => row.role === "guest");
  const sum = (rows: typeof staff, active = false) => rows.reduce((n, row) => n + (active ? row.states.Active : row.total), 0);
  const openChecks = accessChecks.filter(key => summary.checks[key] > 0);
  const clear = !openChecks.some(key => key !== "power");

  const panel = (inSheet: boolean) => <>
    <header className="gv-subject">
      <span className="gv-chip" data-state={check ? review.tone : role ? undefined : state}><HeadIcon size={24} aria-hidden /></span>
      <div>{!inSheet && <h2 id="gv-subject">{heading}</h2>}
        <p className="gv-muted">{plural(total)}{current && !check && total > 0 && " · " + (blocked(current) ? blocked(current) + " cannot sign in" : "all can sign in")}</p></div>
    </header>
    {check ? <p className="gv-why">{review.why}</p> : current && role && <>
      <p className="gv-why"><strong>Can use:</strong> {ROLE_CAPABILITIES[role].join(", ")}</p>
      {total > 0 && <div className="gv-pills" role="group" aria-label={"Filter " + heading + " by status"}>
        <button aria-pressed={!state} onClick={() => choose({ role })}>All <b>{total}</b></button>
        {accountStates.filter(value => current.states[value] > 0).map(value =>
          <button key={value} aria-pressed={state === value} onClick={() => choose({ role, state: value })}>{value} <b>{current.states[value]}</b></button>)}
      </div>}
    </>}
    {message && <p className="gv-why" role="status">{message}</p>}
    {failed ? <div className="si-empty gv-line" role="alert"><h3>This list could not be loaded</h3><button className="si-button gv-retry" onClick={retry}>Try again</button></div>
      : !data ? <div className="gv-line gv-loading" role="status">Loading accounts…</div>
      : !data.rows.length ? <div className="si-empty gv-line"><h3><CircleCheck size={17} aria-hidden />No accounts here</h3><p>{role && !state ? "No one has this role." : "No one is in this list right now."}</p></div>
      : <ul className="gv-people gv-line">{data.rows.map(row => <AccountRow key={row.id} row={row} actorId={actorId} byRole={!!role} open={setTask} />)}</ul>}
    <footer className="gv-foot">
      {data && data.total > 0 && <TablePagination page={data.page} pageCount={data.pageCount} total={data.total}
        start={(data.page - 1) * accessPageSize + 1} end={(data.page - 1) * accessPageSize + data.rows.length} noun="accounts"
        onPageChange={next => { setChosen(selection); setPage(next); }} />}
      <button className="si-button" onClick={() => openDirectory(directoryFilters(selection))}>Open in Users &amp; Staff<ChevronRight size={15} aria-hidden /></button>
    </footer>
  </>;

  return <section className="si-workspace gv" aria-label="Haven Governance">
    <header className="si-title">{title}
      <div className="si-options">
        <button className="si-button" onClick={() => refresh()}><RefreshCw size={15} aria-hidden />Refresh</button>
        <DownloadMenu label="Export account report" disabled={failed} actions={[
          { value: "csv", label: "Download CSV", run: () => downloadCsv(summary) }, printDownload]} />
      </div>
    </header>
    <div className="gv-lead">
      <section className="gv-hero" aria-labelledby="gv-access">
        <h2 id="gv-access">Can sign in now</h2>
        <p className="gv-total">{summary.states.Active}<span>of {plural(summary.total)}</span></p>
        <p className="gv-split"><span>Staff <b>{sum(staff, true)} of {sum(staff)}</b></span>{guests && <span>Guests <b>{guests.states.Active} of {guests.total}</b></span>}</p>
        <Meter states={summary.states} />
        <div className="gv-keys" role="group" aria-label="Accounts that cannot sign in">
          {accountStates.slice(1).map(value => <button key={value} data-state={value} aria-pressed={state === value && !role} onClick={() => open({ state: value })}>
            <b>{summary.states[value]}</b><small>{value}</small></button>)}
        </div>
      </section>
      <section className="si-box" aria-labelledby="gv-first">
        <header className="si-heading"><h2 id="gv-first">Review first</h2><small>{clear ? "All clear" : "Most urgent on top"}</small></header>
        <ul className="gv-checks">
          {clear && <li><div><span className="gv-chip" data-state="Active"><CircleCheck size={18} aria-hidden /></span>
            <span className="gv-name"><strong>No access problems</strong><small>Staff setup links, resets and suspensions checked</small></span></div></li>}
          {openChecks.map(key => { const { title: name, hint, tone, icon: Icon } = checks[key]; return <li key={key}>
            <button aria-pressed={check === key} onClick={() => open({ check: key })}>
              <span className="gv-chip" data-state={tone}><Icon size={18} aria-hidden /></span>
              <span className="gv-name"><strong>{name}</strong><small>{hint}</small></span><b>{summary.checks[key]}</b><ChevronRight size={16} aria-hidden />
            </button></li>; })}
        </ul>
      </section>
    </div>
    <div className="gv-main">
      <section className="si-box" aria-labelledby="gv-roles">
        <header className="si-heading"><h2 id="gv-roles">Roles</h2><small>{plural(summary.total)} in total</small></header>
        <div className="gv-roles">{summary.roles.map(row => { const Icon = roleIcons[row.role]; return <button key={row.role}
          aria-pressed={role === row.role} onClick={() => open({ role: row.role })}>
          <span className="gv-chip"><Icon size={18} aria-hidden /></span>
          <span className="gv-name"><strong>{displayRole(row.role)}</strong>
            <small>{!row.total ? "No accounts" : (row.role === "accounting" ? "Retired role · " : "") + (blocked(row) ? blocked(row) + " cannot sign in" : "All can sign in")}</small>
            <Meter states={row.states} /></span><b>{row.total}</b>
        </button>; })}</div>
      </section>
      <section className="si-box gv-detail" ref={detail} aria-labelledby="gv-subject">{panel(false)}</section>
    </div>
    <PrintTable summary={summary} />
    {sheet && !task && <Modal isOpen onClose={() => setSheet(false)} title={heading} className="staff-task-dialog ax-dialog gv-sheet">
      <div className="si-workspace gv">{panel(true)}</div></Modal>}
    {task && <AccessDialog task={task} scope="admin" close={() => setTask(undefined)} saved={note => { setChosen(selection); refresh(note); }} />}
  </section>;
}
