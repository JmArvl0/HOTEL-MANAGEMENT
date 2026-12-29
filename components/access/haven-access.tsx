"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, Building2, CalendarDays, Check, ChevronLeft, ChevronRight, ChevronsUpDown,
  CirclePause, Clock3, ContactRound, History, IdCard, KeyRound, LockKeyhole, Mail, Pencil, Phone, RefreshCw, ShieldCheck,
  ShieldOff, SlidersHorizontal, UserRoundCheck, UserRoundCog, UserRoundPlus, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { TablePagination } from "@/components/ui/table-pagination";
import { ROLE_CAPABILITIES } from "@/lib/admin";
import { accessPageSize, accessRestriction, accountEvents, accountState, initialFilters, roleName,
  type Account, type AccessEvent, type AccessFilters, type AccessScope, type AccessSummary } from "@/lib/access";
import { useRecords } from "@/components/ui/use-records";
import { formatHotelDateTime, HOTEL_TIME_ZONE } from "@/lib/format";
import { AccessDialog, type AccessTask } from "./access-task";
import "@/components/manager/staff-inbox.css";
import "./access.css";

type Directory = { summary?: AccessSummary; rows: Account[]; total: number };
type Compare = (role: Account["role"]) => void;
export type AccountTarget = { id: string; action?: "status" | "recovery" };
const columns = [
  ["name", "Account"], ["role", "Role"], ["department", "Department"], ["account_status", "Status"], ["updated_at", "Updated"],
] as const;
type Column = typeof columns[number][0];
const updatedDate = new Intl.DateTimeFormat("en-PH", { day: "numeric", month: "short", year: "numeric", timeZone: HOTEL_TIME_ZONE });
const statuses = [["", "All"], ["pending", "Setup pending"], ["recovery", "Recovery required"], ["suspended", "Suspended"], ["active", "Active"]] as const;
const panels = [
  { label: "Details", icon: ContactRound },
  { label: "Permissions", icon: ShieldCheck },
  { label: "History", icon: History },
] as const;

function RecentChanges({ url }: { url: string }) {
  const { data, failed, retry } = useRecords<AccessEvent[]>(url, 0);
  return <section className="ax-history">
    <h3>Recent access changes</h3>
    {failed ? <p role="alert">History unavailable. <button className="btn btn-soft" onClick={retry}>Retry</button></p>
      : !data ? <p role="status">Loading changes…</p> : !data.length ? <p>No account changes recorded.</p>
      : <ol>{data.map(event => <li key={event.id}><span>{accountEvents[event.action]}</span>
        <time dateTime={event.created_at}>{formatHotelDateTime(event.created_at)}</time></li>)}</ol>}
  </section>;
}

function AccountStatus({ row }: { row: Account }) {
  const state = accountState(row);
  const Icon = state === "Active" ? UserRoundCheck : state === "Suspended" ? ShieldOff
    : state === "Setup pending" ? Clock3 : row.recovery_required ? KeyRound : CirclePause;
  return <span className="ax-state" data-state={state}><Icon size={14} aria-hidden />{state}</span>;
}

function Profile({ row, scope, actorId, base, open, onCompare }: {
  row: Account; scope: AccessScope; actorId: string; base: string; open: (task: AccessTask) => void; onCompare?: Compare;
}) {
  const [panel, setPanel] = useState<typeof panels[number]["label"]>("Details");
  const restricted = accessRestriction(scope, actorId, row);
  const suspended = row.account_status === "suspended";
  const pending = row.recovery_required && !suspended;
  const facts = [
    [Building2, "Department", row.department], [IdCard, "Employee reference", row.employee_reference],
    [Phone, "Phone", row.phone], [CalendarDays, "Created", formatHotelDateTime(row.created_at)],
  ] as const;
  const statusAction = <button className={suspended ? "btn btn-primary" : "btn btn-secondary"} onClick={() => open({ action: "status", item: row })}>
    <CirclePause size={16} />{suspended ? "Review suspension" : "Change status"}</button>;

  return <article className="ax-profile" aria-label="Account profile">
    <header className="ax-identity">
      <ProfilePhoto self={row.id === actorId} size={52} />
      <div><h3>{row.name}</h3><p>{roleName(row.role)}</p></div>
      <AccountStatus row={row} />
    </header>
    <div className="ax-email"><Mail size={16} />{row.email}</div>
    {restricted ? <div className="ax-locked"><LockKeyhole size={17} />{restricted}</div> : <>
      {(suspended || pending) && <div className="ax-prompt" data-blocked={suspended}>
        <div><strong>{suspended ? "Sign-in suspended" : "Password setup needed"}</strong>
          <p>{suspended
            ? row.recovery_required ? "Review the suspension before issuing a setup link." : "Review the account before restoring access."
            : "Verify the recipient. A new one-hour link replaces the previous one."}</p>
        </div>
        {pending ? <button className="btn btn-primary" onClick={() => open({ action: "recovery", item: row })}><KeyRound size={16} />Issue setup link</button> : statusAction}
      </div>}
      <div className="ax-actions">
        {scope === "admin" && <>
          <button className="btn btn-secondary" onClick={() => open({ action: "metadata", item: row })}><Pencil size={16} />Edit profile</button>
          {!(suspended && row.role === "guest") && <button className="btn btn-secondary" onClick={() => open({ action: "role", item: row })}>
            <UserRoundCog size={16} />{row.role === "guest" ? "Convert to staff" : "Change role"}</button>}
        </>}
        {!suspended && statusAction}
        {!suspended && !pending && <button className="btn btn-secondary" onClick={() => open({ action: "recovery", item: row })}><KeyRound size={16} />Reset access</button>}
      </div>
    </>}
    <SlidingRail active={panel} className="haven-glide" role="group" aria-label="Profile sections"
      onClick={event => {
        // On short sheets the actions above the rail can fill the entire visible area.
        const rail = event.currentTarget;
        if ((event.target as Element).closest("button") && rail.clientHeight) {
          requestAnimationFrame(() => rail.scrollIntoView({ block: "start", inline: "nearest" }));
        }
      }}>
      {panels.map(({ label, icon: Icon }) => <button key={label} type="button" aria-pressed={panel === label} onClick={() => setPanel(label)}>
        <Icon size={16} aria-hidden />{label}</button>)}
    </SlidingRail>
    {panel === "Details" && <>
      <dl className="ax-facts">{facts.map(([Icon, name, value]) => <div key={name}>
        <dt><Icon size={16} />{name}</dt><dd>{value || <span>Not recorded</span>}</dd></div>)}</dl>
      <div className="ax-updated">Updated {formatHotelDateTime(row.updated_at)}</div>
    </>}
    {panel === "Permissions" && <section className="ax-capabilities">
      <header><h3>{roleName(row.role)} permissions</h3>
        {onCompare && <button className="btn btn-soft" onClick={() => onCompare(row.role)}>Compare roles<ArrowUpRight size={16} /></button>}</header>
      {accountState(row) !== "Active" && <p>These apply when the account is active.</p>}
      <ul>{ROLE_CAPABILITIES[row.role]?.map(value => <li key={value}><Check size={16} aria-hidden />{value}</li>)}</ul>
    </section>}
    {panel === "History" && <RecentChanges url={base + "&account=" + row.id} />}
  </article>;
}

function Filters({ value, summary, owner, roles, close, apply }: {
  value: AccessFilters; summary?: AccessSummary; owner: boolean; roles: string[];
  close: () => void; apply: (value: AccessFilters) => void;
}) {
  const [draft, setDraft] = useState(value);
  const choices = [
    ["role", "Role", "All roles", roles.map(role => [role, roleName(role)])],
    ["department", "Department", "All departments", (summary?.departments ?? []).map(name => [name, name])],
    ["status", "Status", "All statuses", [["active", "Active"], ["pending", "Setup pending"], ["inactive", "Inactive (includes setup)"], ["suspended", "Suspended"]]],
    ["recovery", "Recovery state", "All recovery states", [["yes", "Recovery required"], ["no", "Password already set"]]],
  ] as const;
  return <Modal isOpen title="Filter accounts" size="sm" onClose={close} confirmDiscard={false} className="staff-task-dialog ax-dialog"
    footer={<div className="staff-task-actions">
      <button className="btn btn-soft ax-reset" onClick={() => setDraft({ ...initialFilters, q: value.q })}>Reset</button>
      <button className="btn btn-secondary" onClick={close}>Cancel</button>
      <button className="btn btn-primary" onClick={() => apply(draft)}>Apply filters</button>
    </div>}>
    <div className="ax-form">{choices.map(([key, label, all, options]) => <label key={key}>{label}
      <select aria-label={"Filter by " + label.toLowerCase()} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })}>
        <option value="">{all}</option>
        {options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}
      </select></label>)}
      {summary && <div className="ax-population">{owner
        ? summary.staff + (summary.staff === 1 ? " Admin" : " Admins") + " · " + (summary.total - summary.staff) + (summary.total - summary.staff === 1 ? " Owner" : " Owners")
        : summary.staff + " staff · " + (summary.total - summary.staff) + (summary.total - summary.staff === 1 ? " guest" : " guests")}</div>}
    </div>
  </Modal>;
}

export function HavenAccess({ scope, actorId, creating, setCreating, startWith, onCompare, openAccount }: {
  scope: AccessScope; actorId: string; creating: boolean; setCreating: (value: boolean) => void;
  startWith?: Partial<AccessFilters>; onCompare?: Compare; openAccount?: AccountTarget;
}) {
  const owner = scope === "owner";
  const base = owner ? "/api/owner/data?section=admins" : "/api/admin/data?section=users";
  const roles = owner ? ["owner", "admin"] : Object.keys(ROLE_CAPABILITIES);
  const [filters, setFilters] = useState({ ...initialFilters, ...startWith });
  const [page, setPage] = useState(1);
  const [order, setOrder] = useState<{ sort: Column; dir: "asc" | "desc" }>({ sort: "name", dir: "asc" });
  const [selected, select] = useState(openAccount?.id ?? "");
  const focusTarget = useRef<HTMLButtonElement | null>(null);
  const [requested, setRequested] = useState(openAccount);
  const [filtering, showFilters] = useState(false);
  const [revision, setRevision] = useState(0);
  const [task, setTask] = useState<AccessTask>();
  const [message, setMessage] = useState("");
  const [summary, setSummary] = useState<AccessSummary>();
  const [includeCounts, setIncludeCounts] = useState(true);
  const params = new URLSearchParams({ ...filters, ...order, page: String(page), summary: includeCounts ? "1" : "0" });
  const { data, failed, retry } = useRecords<Directory>(base + "&" + params, revision);
  if (data?.summary && summary !== data.summary) setSummary(data.summary);
  const rows = data?.rows ?? [];
  const index = selected === "first" ? 0 : selected === "last" ? rows.length - 1
    : rows.findIndex(row => row.id === selected || (selected.includes("@") && row.email.toLowerCase() === selected));
  const current = rows[index];
  const total = data?.total ?? 0;
  const offset = (page - 1) * accessPageSize;
  const pageCount = Math.ceil(total / accessPageSize);
  const quick = filters.recovery === "yes" ? "recovery" : filters.status === "inactive" ? "" : filters.status;
  const chips: [keyof AccessFilters, string][] = [];
  if (filters.role) chips.push(["role", roleName(filters.role)]);
  if (filters.department) chips.push(["department", filters.department]);
  if (filters.recovery === "no") chips.push(["recovery", "Password set"]);
  if (filters.status && filters.status !== quick) chips.push(["status", filters.status === "pending" ? "Setup pending" : roleName(filters.status)]);
  const filtered = Object.values(filters).some(Boolean);
  // Resolve a report link once against fresh, scoped records. Never fall back to another person.
  if (requested && data) {
    setRequested(undefined);
    if (current && current.id === requested.id && requested.action && !accessRestriction(scope, actorId, current) &&
      !(requested.action === "recovery" && current.account_status === "suspended")) {
      setTask({ action: requested.action, item: current });
    } else if (!current) setMessage("This account is no longer in the results.");
  }
  function navigate(n: number, value = "") {
    setRequested(undefined);
    select(value);
    setPage(n);
    setIncludeCounts(!summary);
    setMessage("");
  }
  function change(values: Partial<AccessFilters>) {
    setFilters({ ...filters, ...values });
    navigate(1);
    showFilters(false);
  }
  function closeProfile() {
    setRequested(undefined);
    select("");
    setMessage("");
  }
  function refresh(note = "", email?: string) {
    if (email) {
      setFilters({ ...initialFilters, q: email });
      setPage(1);
      select(email.toLowerCase());
    }
    setMessage(note);
    setIncludeCounts(true);
    setRevision(n => n + 1);
  }
  function step(direction: number) {
    const next = index + direction;
    if (rows[next]) select(rows[next].id);
    else navigate(page + direction, direction < 0 ? "last" : "first");
  }
  function sortBy(sort: Column) {
    setOrder({ sort, dir: sort === order.sort && order.dir === "asc" ? "desc" : "asc" });
    navigate(1);
  }
  const dialog = creating ? { action: "create" as const } : task;
  return <section className="si-workspace ax" aria-label="Haven Access">
    <header className="si-title">
      <h1>{owner ? "Admin Governance" : "Users & Staff"}</h1>
      <div className="si-options">
        {onCompare && <button className="si-button" onClick={() => onCompare(owner ? "admin" : "front_desk")}><ShieldCheck size={17} />Compare roles</button>}
        <button className="si-button primary" onClick={() => setCreating(true)}><UserRoundPlus size={17} />{owner ? "Create Admin" : "Create staff account"}</button>
      </div>
    </header>
    {summary && !failed && <SlidingRail active={quick} className="haven-glide" role="group" aria-label="Accounts summary" scrollControls>
      {statuses.map(([key, label]) => <button key={key} aria-pressed={quick === key} onClick={() => change({
        status: key === "recovery" ? "" : key, recovery: key === "recovery" ? "yes" : "",
      })}>{label} <b>{summary[key || "total"]}</b></button>)}
    </SlidingRail>}
    <div className="ax-tools">
      <HavenSearchInput value={filters.q} onValueChange={q => change({ q: q.slice(0, 200) })} label="Search accounts" placeholder="Name, email or staff ID" debounceMs={250} />
      <HavenSelect value={filters.role} ariaLabel="Filter by role" onChange={role => change({ role })}
        options={[{ label: "All roles", value: "" }, ...roles.map(value => ({ label: roleName(value), value }))]} />
      <button className="si-button" aria-haspopup="dialog" onClick={() => showFilters(true)}><SlidersHorizontal size={16} />Filters</button>
      {filtered && <button className="ax-clear" onClick={() => change(initialFilters)}>Clear filters</button>}
      <button className="si-button ax-refresh" aria-label="Refresh accounts" onClick={() => refresh()}><RefreshCw size={16} /></button>
    </div>
    {chips.length > 0 && <div className="ax-chips">{chips.map(([key, text]) => <button key={key} onClick={() => change({ [key]: "" })}>
      {text}<X size={14} aria-label="Remove filter" /></button>)}</div>}
    {message && !current && <div className="ax-note" role="status">{message}</div>}
    {failed ? <div className="si-box si-empty" role="alert">Account records unavailable. <button className="si-button" onClick={retry}>Retry</button></div>
      : <div className="si-box ax-roster">
        <div className="ax-line ax-columns">
          {columns.map(([key, label]) => {
            const Icon = key !== order.sort ? ChevronsUpDown : order.dir === "asc" ? ArrowUp : ArrowDown;
            return <button key={key} data-col={key} aria-pressed={key === order.sort} onClick={() => sortBy(key)}
              aria-label={"Sort by " + label.toLowerCase()} aria-description={order.sort === key ? order.dir === "asc" ? "Ascending" : "Descending" : undefined}>
              {label}<Icon size={14} /></button>;
          })}
        </div>
        {!data ? <div role="status" aria-label="Loading accounts"><HavenSkeletonCard hasHeader /></div>
          : !rows.length ? <div className="si-empty"><h3>{page > 1 ? "No more accounts" : filtered ? "No accounts match these filters" : "No accounts on record"}</h3>
            {page > 1 && <button className="si-button" onClick={() => navigate(1)}>First page</button>}</div>
          : <>
            {rows.map(row => <div key={row.id} className="ax-line ax-row">
              <button className="ax-person" aria-haspopup="dialog" onClick={() => select(row.id)}
                ref={node => { if (node && row.id === current?.id) focusTarget.current = node; }}>
                <ProfilePhoto self={row.id === actorId} size={36} />
                <span><strong>{row.name}{row.id === actorId && <small>You</small>}</strong><span>{row.email}</span></span>
              </button>
              {onCompare ? <button className="ax-role" aria-label={"Compare " + roleName(row.role) + " permissions"} onClick={() => onCompare(row.role)}>
                {roleName(row.role)}<ArrowUpRight size={14} /></button> : <span className="ax-role">{roleName(row.role)}</span>}
              <span data-col="department">{row.department || "—"}</span>
              <AccountStatus row={row} />
              <time data-col="updated_at" dateTime={row.updated_at}>{row.updated_at ? updatedDate.format(new Date(row.updated_at)) : "—"}</time>
              <ChevronRight size={16} />
            </div>)}
            <TablePagination page={page} pageCount={pageCount} total={total} start={offset + 1} end={offset + rows.length}
              noun="accounts" allTotal={pageCount > 1 ? total : summary?.total} onPageChange={navigate} />
          </>}
      </div>}
    {filtering && <Filters value={filters} owner={owner} roles={roles} summary={summary} close={() => showFilters(false)} apply={change} />}
    {selected && !requested && !failed && !dialog && (current || !data) && <Modal isOpen size="lg" title="Account details" confirmDiscard={false} className="ax-sheet"
      returnFocusRef={focusTarget} onClose={closeProfile} footer={<div className="ax-footer">
        {current && <nav aria-label="Browse accounts">
          <button type="button" aria-label="Previous account" disabled={offset + index === 0} onClick={() => step(-1)}><ChevronLeft size={18} /></button>
          <select aria-label="Jump to account" value={current.id} onChange={event => select(event.target.value)}>
            {rows.map((row, i) => <option key={row.id} value={row.id}>{offset + i + 1} of {total} · {row.name}</option>)}
          </select>
          <button type="button" aria-label="Next account" disabled={offset + index + 1 >= total} onClick={() => step(1)}><ChevronRight size={18} /></button>
        </nav>}
        <button className="btn btn-primary" onClick={closeProfile}>Done</button>
      </div>}>
      {message && <div className="ax-note" role="status">{message}</div>}
      {current ? <Profile key={current.id} row={current} scope={scope} actorId={actorId} base={base} open={setTask} onCompare={onCompare} />
        : <p role="status">Loading account…</p>}
    </Modal>}
    {dialog && <AccessDialog task={dialog} scope={scope} close={() => { setCreating(false); setTask(undefined); }} saved={refresh} />}
  </section>;
}
