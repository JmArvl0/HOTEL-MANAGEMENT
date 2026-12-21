"use client";

import { useEffect, useState } from "react";
import { Check, ContactRound, Pencil, UserRoundCog, ChevronLeft, ChevronRight, CirclePause, Clock3, History, KeyRound, LockKeyhole, RefreshCw, ShieldCheck, SlidersHorizontal, UserRoundCheck, UserRoundPlus, Users } from "lucide-react";
import { InboxEntry, InboxHeader } from "@/components/manager/staff-inbox";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { TablePagination } from "@/components/ui/table-pagination";
import { ROLE_CAPABILITIES } from "@/lib/admin";
import { accessPageSize, accessRestriction, accountEvents, accountState, initialFilters, roleName,
  type Account, type AccessEvent, type AccessFilters, type AccessScope, type AccessSummary } from "@/lib/access";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatHotelDateTime } from "@/lib/format";
import { AccessDialog, type AccessTask } from "./access-task";
import "./access.css";

type Directory = { summary?: AccessSummary; rows: Account[]; total: number };
function useRecords<T>(url: string, revision: number) {
  const key = revision + url;
  const [result, setResult] = useState<{ key: string; data?: T }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetchPublic(url, { cache: "no-store", signal: controller.signal });
        const { data } = await readResponse(response);
        if (!response.ok || !data) throw new Error();
        if (!controller.signal.aborted) setResult({ key, data });
      } catch {
        if (!controller.signal.aborted) setResult({ key });
      }
    }
    void load();
    return () => controller.abort();
  }, [url, key, attempt]);
  return { data: result?.key === key ? result.data : undefined, failed: result?.key === key && !result.data,
    retry: () => { setResult(undefined); setAttempt(n => n + 1); } };
}

function RecentChanges({ url }: { url: string }) {
  const { data, failed, retry } = useRecords<AccessEvent[]>(url, 0);
  return <section className="ax-history">
    <h3>Recent access changes</h3>
    {failed ? <p role="alert">History unavailable. <button className="si-button" onClick={retry}>Retry</button></p>
      : !data ? <p role="status">Loading changes…</p> : !data.length ? <p>No account changes recorded.</p>
      : <ol>{data.map(event => <li key={event.id}><span>{accountEvents[event.action]}</span>
        <time dateTime={event.created_at}>{formatHotelDateTime(event.created_at)}</time></li>)}</ol>}
  </section>;
}

function AccountStatus({ row }: { row: Account }) {
  const state = accountState(row);
  const Icon = state === "Active" ? UserRoundCheck : state === "Suspended" ? CirclePause : row.recovery_required ? KeyRound : Clock3;
  return <span className="ax-state" data-state={state}><Icon size={15} />{state}</span>;
}

function Avatar({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/);
  return <span aria-hidden="true" className="ax-avatar">{(parts[0].slice(0, 1) + (parts.length > 1 ? parts.at(-1)!.slice(0, 1) : "")).toUpperCase()}</span>;
}

const panels = [
  { label: "Details", icon: ContactRound },
  { label: "Permissions", icon: ShieldCheck },
  { label: "History", icon: History },
] as const;

function Profile({ row, scope, actorId, base, open }: {
  row: Account; scope: AccessScope; actorId: string; base: string; open: (task: AccessTask) => void;
}) {
  const [panel, setPanel] = useState<typeof panels[number]["label"]>("Details");
  const restricted = accessRestriction(scope, actorId, row);
  const suspended = row.account_status === "suspended";
  const pending = row.recovery_required && !suspended;
  const facts = [
    ["Department", row.department], ["Employee reference", row.employee_reference],
    ["Phone", row.phone], ["Account created", formatHotelDateTime(row.created_at)],
    ["Last updated", formatHotelDateTime(row.updated_at)],
  ];
  const statusAction = <button className={"si-button" + (suspended ? " primary" : "")} onClick={() => open({ action: "status", item: row })}>
    <CirclePause size={15} />{suspended ? "Review suspension" : "Change status"}</button>;

  return <article className="si-box si-body ax-profile" aria-label="Account profile">
    <header className="ax-identity">
      <Avatar name={row.name} />
      <div><h2>{row.name}</h2><p>{roleName(row.role)}</p><span>{row.email}</span></div>
      <AccountStatus row={row} />
    </header>
    {restricted ? <div className="ax-locked"><LockKeyhole size={16} />{restricted}</div> : <>
      {(suspended || pending) && <div className="ax-prompt">
        <div><strong>{suspended ? "Sign-in suspended" : "Password setup needed"}</strong>
          <p>{suspended
            ? row.recovery_required ? "Review the suspension before issuing a setup link." : "Review the account before restoring access."
            : "Verify the recipient. A new link replaces the previous one."}</p>
        </div>
        {pending ? <button className="si-button primary" onClick={() => open({ action: "recovery", item: row })}><KeyRound size={15} />Issue setup link</button> : statusAction}
      </div>}
      <div className="si-actions">
        {scope === "admin" && <>
          <button className="si-button" onClick={() => open({ action: "metadata", item: row })}><Pencil size={15} />Edit profile</button>
          {!(suspended && row.role === "guest") && <button className="si-button" onClick={() => open({ action: "role", item: row })}>
            <UserRoundCog size={16} />{row.role === "guest" ? "Convert to staff" : "Change role"}</button>}
        </>}
        {!suspended && statusAction}
        {!suspended && !pending && <button className="si-button" onClick={() => open({ action: "recovery", item: row })}><KeyRound size={15} />Reset access</button>}
      </div>
    </>}
    <div className="ax-views" role="group" aria-label="Profile sections">
      {panels.map(({ label, icon: Icon }) => <button key={label} type="button" aria-pressed={panel === label} onClick={() => setPanel(label)}>
        <Icon size={16} aria-hidden />{label}</button>)}
    </div>
    {panel === "Details" && <dl className="si-facts">
      {facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value || <span>Not recorded</span>}</dd></div>)}
    </dl>}
    {panel === "Permissions" && <section className="ax-capabilities">
      <h3>{roleName(row.role)} permissions</h3>
      <p>These apply when the account is active.</p>
      <ul>{ROLE_CAPABILITIES[row.role]?.map(value => <li key={value}><Check size={16} aria-hidden />{value}</li>)}</ul>
    </section>}
    {panel === "History" && <RecentChanges url={base + "&account=" + row.id} />}
  </article>;
}

const choices = (label: string, values: string[], format = (value: string) => value) =>
  [{ value: "", label }, ...values.map(value => ({ value, label: format(value) }))];

export function HavenAccess({ scope, actorId, creating, setCreating }: {
  scope: AccessScope; actorId: string; creating: boolean; setCreating: (value: boolean) => void;
}) {
  const owner = scope === "owner";
  const base = owner ? "/api/owner/data?section=admins" : "/api/admin/data?section=users";
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState("");
  const [more, setMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const [task, setTask] = useState<AccessTask>();
  const [message, setMessage] = useState("");
  const [summary, setSummary] = useState<AccessSummary>();
  const [includeCounts, setIncludeCounts] = useState(true);
  const params = new URLSearchParams({ ...filters, page: String(page), summary: includeCounts ? "1" : "0" });
  const { data, failed, retry } = useRecords<Directory>(base + "&" + params, revision);
  if (data?.summary && summary !== data.summary) setSummary(data.summary);
  const rows = data?.rows ?? [];
  const index = Math.max(0, rows.findIndex(row => row.id === selected));
  const current = rows[index];
  const total = data?.total ?? 0;
  const offset = (page - 1) * accessPageSize;
  const pageCount = Math.ceil(total / accessPageSize);
  const filterCount = [filters.status, filters.role, filters.recovery, filters.department].filter(Boolean).length;
  const active = filterCount === 1 && !filters.q ? (filters.recovery === "yes" ? "recovery" : filters.status) : "";
  const filtered = Object.values(filters).some(Boolean);
  function navigate(n: number, value = "") {
    setSelected(value);
    setPage(n);
    setIncludeCounts(!summary);
    setMessage("");
  }
  function change(values: Partial<AccessFilters>) {
    setFilters({ ...filters, ...values });
    navigate(1);
  }
  function refresh(note = "", email?: string) {
    if (email) {
      setFilters({ ...initialFilters, q: email });
      setPage(1);
      setSelected("");
    }
    setMessage(note);
    setIncludeCounts(true);
    setRevision(n => n + 1);
  }
  function step(direction: number) {
    const next = index + direction;
    if (rows[next]) setSelected(rows[next].id);
    else navigate(page + direction, direction < 0 ? "last" : "");
  }
  if (current && selected === "last") setSelected(rows[rows.length - 1].id);
  const dialog = creating ? { action: "create" as const } : task;
  const picker = (field: keyof AccessFilters, label: string, options: { value: string; label: string }[]) =>
    <HavenSelect value={filters[field]} ariaLabel={"Filter by " + label} options={options} onChange={value => change({ [field]: value })} />;

  return <section className="si-workspace ax" aria-label="Haven Access">
    <div className="si-title"><div><small>Haven Access</small>
      <h1>{owner ? "Owner and Admin accounts" : "People directory"}</h1>
      {summary && !failed && <div className="ax-totals"><span>Accounts on record</span><b>{summary.total}</b><span>{owner ? "Admins" : "Staff accounts"}</span><b>{summary.staff}</b>
        {owner && <><span>Owners</span><b>{summary.total - summary.staff}</b></>}</div>}
      </div>
      <div className="si-options">
        <button className="si-button" aria-label="Refresh accounts" onClick={() => refresh()}><RefreshCw size={16} /></button>
        <button className="si-button primary" onClick={() => setCreating(true)}><UserRoundPlus size={16} />{owner ? "Create Admin" : "Create staff account"}</button>
      </div>
    </div>
    {summary && !failed && <ModuleSummaryCards layout="workload" ariaLabel="Accounts summary" activeQueue={active}
        onSelect={value => change({ ...initialFilters, ...(active === value ? {} : value === "recovery" ? { recovery: "yes" } : { status: value }) })}
        cards={[
          { queue: "active", label: "Active", value: summary.active, icon: UserRoundCheck, hint: "Access enabled", tone: "done" },
          { queue: "pending", label: "Setup pending", value: summary.pending, icon: Clock3, hint: "Inactive · password needed", tone: "today" },
          { queue: "suspended", label: "Suspended", value: summary.suspended, icon: CirclePause, hint: "Sign-in blocked", tone: summary.suspended ? "danger" : undefined },
          { queue: "recovery", label: "Recovery required", value: summary.recovery, icon: KeyRound, hint: "Includes pending setup", tone: summary.recovery ? "attention" : undefined },
        ]} />}
    <div className="si-tools">
      <HavenSearchInput value={filters.q} onValueChange={q => change({ q: q.slice(0, 200) })} label="Search accounts" placeholder="Name, email or ID" debounceMs={250} />
      <button className="si-button ax-toggle" aria-expanded={more} aria-controls="ax-filters" onClick={() => setMore(!more)}><SlidersHorizontal size={16} /><span>Filters</span>{filterCount > 0 && " (" + filterCount + ")"}</button>
      <div id="ax-filters" data-open={more}>
        {picker("role", "role", choices("All roles", owner ? ["owner", "admin"] : Object.keys(ROLE_CAPABILITIES), roleName))}
        {picker("status", "status", choices("All statuses", ["active", "inactive", "suspended", "pending"], value => value === "pending" ? "Setup pending" : roleName(value)))}
        {picker("recovery", "recovery state", choices("All recovery states", ["yes", "no"], value => value === "yes" ? "Recovery required" : "No recovery required"))}
        {picker("department", "department", choices("All departments", summary?.departments ?? []))}
      </div>
      {filtered && <button className="si-button" onClick={() => change(initialFilters)}>Clear filters</button>}
    </div>
    {message && <div className="ax-note" role="status">{message}</div>}
    {failed ? <div className="si-box si-empty" role="alert">Account records unavailable. <button className="si-button" onClick={retry}>Retry</button></div>
      : !data ? <div role="status" aria-label="Loading accounts"><HavenSkeletonCard hasHeader /></div>
      : !current ? <div className="si-box si-empty"><h3>{page > 1 ? "No more accounts" : filtered ? "No accounts match these filters" : "No accounts on record"}</h3>
        {page > 1 && <button className="si-button" onClick={() => navigate(1)}>First page</button>}</div>
      : <div className="si-split">
        <section className="si-list si-box">
          <InboxHeader icon={Users} title="Accounts" hint={total + (total === 1 ? " result" : " results")} />
          <div className="si-entries">{rows.map(row => <div key={row.id}>
            <InboxEntry selected={row.id === current.id} onSelect={() => setSelected(row.id)}
              icon={<Avatar name={row.name} />}
              title={row.name} subtitle={[roleName(row.role), row.department?.toLowerCase() !== roleName(row.role).toLowerCase() && row.department].filter(Boolean).join(" · ")} status={<AccountStatus row={row} />} />
          </div>)}</div>
          <TablePagination page={page} pageCount={pageCount} total={total} start={offset + 1} end={offset + rows.length}
            noun="accounts" allTotal={pageCount > 1 ? total : summary?.total} onPageChange={navigate} />
        </section>
        <div className="si-reading">
          <nav className="si-focus" aria-label="Browse accounts">
            <button aria-label="Previous account" disabled={offset + index === 0} onClick={() => step(-1)}><ChevronLeft size={17} /></button>
            <HavenSelect ariaLabel="Jump to account" value={current.id} onChange={setSelected}
              options={rows.map((row, i) => ({ value: row.id, label: (offset + i + 1) + " of " + total + " · " + row.name }))} />
            <button aria-label="Next account" disabled={offset + index + 1 >= total} onClick={() => step(1)}><ChevronRight size={17} /></button>
          </nav>
          <Profile key={current.id} row={current} scope={scope} actorId={actorId} base={base} open={setTask} />
        </div>
      </div>}
    {dialog && <AccessDialog task={dialog} scope={scope} close={() => { setCreating(false); setTask(undefined); }} saved={refresh} />}
  </section>;
}
