"use client";

import { useVisibleRefresh } from "@/hooks/use-visible-refresh";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarClock, ChevronDown, CircleAlert, CircleCheck, Clock3, Link2, RefreshCw, Search, Settings2, ShieldCheck, Unlink } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { TablePagination } from "@/components/ui/table-pagination";
import { roleName } from "@/lib/access";
import { formatHotelDateTime } from "@/lib/format";
import { WORKFORCE_STATUS_LABELS, type WorkforceMember, type WorkforceSnapshot } from "@/lib/workforce";
import "./staff-inbox.css";
import "./staff-task-dialog.css";
import "./workforce-panel.css";

type Edit = { mode: "configure"; settings: WorkforceSnapshot["settings"] } | { mode: "link"; member?: WorkforceMember };

export function currentStatus(member: WorkforceMember, now: number) {
  if (member.validUntil && Date.parse(member.validUntil) <= now) return "stale";
  if (member.status === "on_duty" && member.shiftEndsAt && Date.parse(member.shiftEndsAt) <= now) return "outside_shift";
  return member.status;
}

function Availability({ member, now }: { member: WorkforceMember; now: number }) {
  const state = currentStatus(member, now);
  const ok = state === "on_duty";
  const attention = ["unmapped", "stale", "department_mismatch"].includes(state);
  const Icon = ok ? CircleCheck : attention ? CircleAlert : Clock3;
  return <span className="wf-badge" data-tone={ok ? "good" : attention ? "warn" : "quiet"}>
    <Icon size={15} aria-hidden />{WORKFORCE_STATUS_LABELS[state]}
  </span>;
}

function Team({ staff, link, now }: {
  staff: WorkforceMember[]; link?: (member: WorkforceMember) => void; now: number;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const term = search.trim().toLowerCase();
  const matches = term ? staff.filter(m => [m.name, m.employeeId, roleName(m.role)].some(text => text?.toLowerCase().includes(term))) : staff;
  const pageCount = Math.ceil(matches.length / 8);
  const visible = Math.max(1, Math.min(page, pageCount));
  const start = (visible - 1) * 8;
  const rows = matches.slice(start, start + 8);
  if (!staff.length) return <p>No operational staff accounts found.</p>;
  return <>
    {(staff.length > 8 || search) && <label className="wf-search"><Search size={17} />
      <input type="search" value={search} placeholder="Staff, role or employee ID" aria-label="Find staff availability"
        onChange={e => { setSearch(e.target.value); setPage(1); }} /></label>}
    {!rows.length ? <p role="status">No staff match this search.</p> : <table className="wf-table" aria-label="Employee availability">
      <thead><tr><th>Staff</th><th>Employee ID</th><th>Availability</th><th>Shift</th><th>Last update</th><th>Open tasks</th></tr></thead>
      <tbody>{rows.map(member => <tr key={member.userId}>
        <th scope="row"><strong>{member.name}</strong><small>{roleName(member.role)}</small></th>
        <td data-label="Employee ID">{link ? <button className="wf-id" type="button"
          aria-label={(member.linkId ? "Review employee link for " : "Link employee ID for ") + member.name}
          onClick={() => link(member)}><Link2 size={15} />{member.employeeId || "Link ID"}</button> : member.employeeId || "Not linked"}</td>
        <td><Availability member={member} now={now} /></td>
        <td data-label="Shift">{member.shiftStartsAt ? <>{formatHotelDateTime(member.shiftStartsAt)}
          <small>to {formatHotelDateTime(member.shiftEndsAt)}</small></> : "No shift received"}</td>
        <td data-label="Last update">{formatHotelDateTime(member.observedAt)}
          {member.validUntil && <small>Valid until {formatHotelDateTime(member.validUntil)}</small>}</td>
        <td data-label="Open cleaning tasks">{member.openTasks}</td>
      </tr>)}</tbody></table>}
    {pageCount > 1 && <TablePagination page={visible} pageCount={pageCount} total={matches.length} start={start + 1} end={start + rows.length}
      noun="staff" onPageChange={setPage} />}
  </>;
}

function WorkforceEditor({ edit, data, unavailable, close, saved }: {
  edit: Edit; data: WorkforceSnapshot; unavailable: boolean; close: () => void; saved: (message: string) => void;
}) {
  // Keep the link ID and version that were reviewed, even during a background refresh.
  const [selected, select] = useState(edit.mode === "link" ? edit.member : undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const settings = edit.mode === "configure" ? edit.settings : undefined;
  const live = data.staff.find(member => member.userId === selected?.userId);
  const stale = settings ? settings.version !== data.settings.version : !!selected && (!live || selected.linkId !== live.linkId);
  const deleting = !!selected?.linkId;
  const blocked = busy || unavailable || stale || (!settings && !selected);
  const title = settings ? "Workforce connection" : "Employee link";
  const button = settings ? "Save connection settings" : deleting ? "Remove employee link" : "Link employee";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked || !data.canManage) return;
    const fields = new FormData(event.currentTarget);
    const reason = String(fields.get("reason") ?? "").trim();
    if (reason.length < 3) return setError("Enter a reason of at least three characters.");
    const payload = settings
      ? { action: "configure", sourceSystem: fields.get("source"), propertyId: fields.get("property"), autoAssignCheckout: fields.get("auto") === "on", expectedVersion: settings.version, reason }
      : deleting ? { action: "unlink", userId: selected?.userId, linkId: selected?.linkId, reason }
        : { action: "link", userId: selected?.userId, employeeId: fields.get("employeeId"), reason };
    setBusy(true);
    setError("");
    try {
      const response = await fetchPublic("/api/staff/workforce", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.error ?? "Unable to save Workforce settings.");
      saved(settings ? "Workforce connection saved." : selected?.name + (deleting ? " is no longer linked." : " linked to Workforce."));
    } catch (caught) {
      setError(userMessage(caught, "Unable to save Workforce settings."));
      setBusy(false);
    }
  }
  return <Modal isOpen title={title} className="staff-task-dialog wf-dialog" onClose={close}
    showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={false}
    footer={<div className="staff-task-actions">
      <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>
      <button className={deleting ? "btn btn-accent danger-action" : "btn btn-primary"} type="submit" form="wf-edit" disabled={blocked}>
        {busy ? "Saving…" : button}</button>
    </div>}>
    <form id="wf-edit" onSubmit={submit}>
      <fieldset disabled={busy}>
        {settings ? <>
          <label>Source system<input name="source" required maxLength={120} defaultValue={settings.sourceSystem} /></label>
          <label>Property ID<input name="property" required maxLength={120} defaultValue={settings.propertyId} /></label>
          <label className="wf-toggle"><input name="auto" type="checkbox" defaultChecked={settings.autoAssignCheckout}
            disabled={!data.receiverConfigured && !settings.autoAssignCheckout} />Automatically assign checkout cleaning</label>
          <p className="wf-impact"><ShieldCheck size={18} />{!data.receiverConfigured
            ? "Configure the receiver before enabling automatic assignment."
            : "Only Housekeeping staff verified on duty can receive automatic assignments."}</p>
        </> : <>
          <label>Hotel staff account<select required value={selected?.userId || ""} onChange={e => {
            select(data.staff.find(member => member.userId === e.target.value)); setError("");
          }}>
            <option value="">Choose staff</option>
            {data.staff.map(member => <option key={member.userId} value={member.userId}>{member.name} · {roleName(member.role)}</option>)}
          </select></label>
          {deleting ? <div className="wf-current"><span>Current employee ID</span><strong>{selected?.employeeId}</strong></div>
            : <label>Workforce employee ID<input key={selected?.userId} name="employeeId" required maxLength={120}
              disabled={!selected} placeholder="Exact employee ID" /></label>}
          <p className="wf-impact" data-danger={deleting}>{deleting ? <Unlink size={18} /> : <Link2 size={18} />}
            {deleting ? "Removing this link clears cached availability. Existing assignments and audit history remain."
              : "Verify the employee ID with Workforce. Linking leaves hotel roles and attendance unchanged."}</p>
        </>}
        <label>{settings ? "Reason for settings change" : "Reason for mapping change"}
          <textarea name="reason" key={selected?.userId} required rows={2} minLength={3} maxLength={500} placeholder="For the audit log" /></label>
        {(stale || unavailable || error) && <p role="alert">{stale ? "This record changed. Reopen it to review the latest details."
          : unavailable ? "Availability cannot be verified. Wait for a successful refresh." : error}</p>}
      </fieldset>
    </form>
  </Modal>;
}

export default function WorkforcePanel({ compact = false }: { compact?: boolean }) {
  const [data, setData] = useState<WorkforceSnapshot | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [edit, setEdit] = useState<Edit>();
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(0);
  const load = useCallback(async (signal?: AbortSignal) => {
    setRefreshing(true);
    try {
      const response = await fetchPublic("/api/staff/workforce", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok || !Array.isArray(body.data?.staff) || !body.data?.settings) throw new Error(body.error ?? "We couldn't load staff availability. Try again shortly.");
      setData(body.data); setNow(Date.now()); setError("");
    } catch (caught) {
      if (!signal?.aborted) setError(userMessage(caught, "We couldn't load staff availability. Try again shortly."));
    } finally { if (!signal?.aborted) setRefreshing(false); }
  }, []);
  useInitialLoad(load);
  const background = useRef<AbortController | null>(null);
  useVisibleRefresh(useCallback(() => {
    setNow(Date.now());
    background.current?.abort();
    background.current = new AbortController();
    return load(background.current.signal);
  }, [load]));
  useEffect(() => () => background.current?.abort(), []);

  const eligible = data?.staff.filter(member => member.role === "housekeeping" && currentStatus(member, now) === "on_duty").length ?? 0;
  const showTeam = !compact || data?.scope === "team";
  function link(member?: WorkforceMember) {
    setMessage("");
    setEdit({ mode: "link", member });
  }
  function saved(note: string) {
    setMessage(note);
    setEdit(undefined);
    background.current?.abort();
    background.current = new AbortController();
    void load(background.current.signal);
  }
  return <section className="si-workspace workforce-panel" aria-label="Workforce availability" data-compact={compact}>
    <div className="si-box wf-card">
      <header className="wf-heading">
        <h3>{compact ? "Shift status" : "Workforce availability"}</h3>
        <div className="wf-tools">
          {data?.canManage && !error && <>
            <button className="si-button" aria-haspopup="dialog" type="button" onClick={() => {
              setMessage(""); setEdit({ mode: "configure", settings: data.settings });
            }}><Settings2 size={16} />Connection</button>
            <button className="si-button" aria-haspopup="dialog" type="button" disabled={!data.staff.length}
              onClick={() => link()}><Link2 size={16} />Employee links</button>
          </>}
          <button type="button" className="si-button" aria-label={refreshing ? "Refreshing…" : "Refresh"} title="Refresh availability"
            disabled={refreshing || !!edit} onClick={() => void load()}><RefreshCw size={16} aria-hidden /></button>
        </div>
      </header>
      {message && <p role="status" className="wf-success">{message}</p>}
      {error ? <div role="alert"><p>{error}</p><p>Duty availability cannot be verified. Existing task activity is shown separately.</p></div>
        : !data ? <p role="status">Loading Workforce availability…</p> : <>
          <div className="wf-summary">
            <span className="wf-badge" data-tone={data.receiverConfigured ? "quiet" : "warn"}>
              {data.receiverConfigured ? <CircleCheck size={15} /> : <CircleAlert size={15} />}
              {data.receiverConfigured ? "Receiver configured" : "Connection not configured"}
            </span>
            <span className="wf-badge" data-tone={data.settings.autoAssignCheckout ? "good" : "quiet"}><CalendarClock size={15} />
              {data.settings.autoAssignCheckout ? "Automatic checkout assignment enabled" : "Automatic checkout assignment off"}
            </span>
            {showTeam && <span>{eligible} Housekeeping staff verified on duty</span>}
          </div>
          {data.unassignedCheckoutTasks > 0 && <p className="wf-notice"><Clock3 size={17} />{data.unassignedCheckoutTasks} checkout cleaning task{data.unassignedCheckoutTasks === 1 ? "" : "s"} awaiting assignment.</p>}
          {showTeam ? <details open={!compact} className="wf-team">
            <summary><ChevronDown size={16} />Employee availability and shifts<small>Philippine time</small></summary>
            <Team staff={data.staff} now={now} link={data.canManage ? link : undefined} />
          </details> : data.staff.map(member => <div key={member.userId} className="wf-own">
            <Availability member={member} now={now} />
            <span>{member.shiftStartsAt ? `Shift ${formatHotelDateTime(member.shiftStartsAt)} to ${formatHotelDateTime(member.shiftEndsAt)} · Philippine time` : "Your shift has not been received."}</span>
            <span>Last Workforce update {formatHotelDateTime(member.observedAt)}</span>
          </div>)}
          <details className="wf-explain"><summary><ChevronDown size={16} />How automatic assignment works</summary>
            <p>After the connection is verified and automatic assignment is enabled, pending checkout cleanings go to verified on-duty Housekeeping staff with the fewest unfinished cleanings. Ties are random. Workforce updates must arrive at least every 15 minutes.</p>
          </details>
        </>}
    </div>
    {data?.canManage && edit && <WorkforceEditor edit={edit} data={data} unavailable={!!error} close={() => setEdit(undefined)} saved={saved} />}
  </section>;
}
