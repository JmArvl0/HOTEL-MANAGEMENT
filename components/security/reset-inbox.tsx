"use client";

import Image from "next/image";
import { useState } from "react";
import { CheckCircle2, CircleAlert, FileClock, Inbox, KeyRound, RefreshCw, ShieldCheck } from "lucide-react";
import { PeriodControls } from "@/components/activity/activity-period";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { InboxEntry, StaffInbox } from "@/components/manager/staff-inbox";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { Modal } from "@/components/ui/Modal";
import { useRecords } from "@/components/ui/use-records";
import { activityDefaults, type ActivityQuery } from "@/lib/activity";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatHotelDateTime } from "@/lib/format";
import type { Notice } from "./haven-security";
import "@/components/activity/haven-activity.css";
import "./security.css";

const states = {
  requested: { label: "Requested", icon: FileClock, hint: "Request recorded" },
  otp_verified: { label: "Code verified", icon: KeyRound, hint: "No completion recorded" },
  completed: { label: "Completed", icon: CheckCircle2, hint: "Password changed" },
  failed: { label: "Failed", icon: CircleAlert, hint: "Review the attempt" },
};
type State = keyof typeof states;
type Attempt = { id: string; email: string; status: State; otp_verified: boolean; ip_address: string | null;
  created_at: string; completed_at?: string | null; has_selfie: boolean };
type Result = { rows: Attempt[]; total: number; counts: Record<State, number>;
  from: string; to: string; zone: string; today: string; asOf: string };
const options = Object.entries(states).map(([value, state]) => ({ value, label: state.label }));

function AttemptDetail({ item, zone, notify }: { item: Attempt; zone: string; notify: Notice }) {
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  async function inspect() {
    setBusy(true);
    try {
      const response = await fetchPublic("/api/admin/password-resets/" + item.id + "/selfie", { cache: "no-store" });
      const body = await readResponse(response);
      if (!response.ok || typeof body?.data?.url !== "string") throw new Error();
      setPreview(body.data.url);
    } catch { notify("The selfie could not be loaded.", "error"); }
    finally { setBusy(false); }
  }
  const status = states[item.status];
  const verified = item.otp_verified;
  return <article className="si-box si-body hs-attempt">
    <header className="si-record"><div><small>Reset record</small><h2 tabIndex={-1}>{item.email}</h2></div>
      <span className="hs-state" data-status={item.status}><status.icon size={16} />{status.label}</span></header>
    <dl><div><dt>Recorded</dt><dd>{formatHotelDateTime(item.created_at, zone)}</dd></div>
      <div><dt>IP address</dt><dd>{item.ip_address || "Not recorded"}</dd></div></dl>
    <h3>Reset timeline</h3>
    <ol className="hs-timeline">
      <li><FileClock size={17} /><div><strong>Record created</strong><p>{formatHotelDateTime(item.created_at, zone)}</p></div></li>
      <li><KeyRound size={17} /><div><strong>Email code</strong><p>{verified ? "Verified" : "No verification recorded"}</p></div></li>
      <li><status.icon size={17} /><div><strong>{item.status === "completed" ? "Password changed" : item.status === "failed" ? "Reset failed" : "No completion recorded"}</strong>
        <p>{item.completed_at ? formatHotelDateTime(item.completed_at, zone) : item.status === "requested" ? "A request does not confirm an email was sent."
          : item.status === "failed" ? "The ledger does not specify a cause." : "No further timestamp available."}</p></div></li>
    </ol>
    {item.has_selfie && <button className="si-button" disabled={busy} onClick={inspect}>{busy ? "Loading…" : "Inspect selfie"}</button>}
    {preview && <Modal isOpen onClose={() => setPreview("")} title="Selfie on file" className="staff-task-dialog hs-review" headerVariant="plain"
      description={"Previously collected for " + item.email} size="md" footer={<button className="btn btn-secondary" onClick={() => setPreview("")}>Close</button>}>
      <Image unoptimized width={720} height={960} src={preview} alt={"Selfie on file for " + item.email} style={{ maxWidth: "100%", height: "auto" }} />
    </Modal>}
  </article>;
}

export function PasswordResetAuditView({ notify, onSettings }: { notify: Notice; onSettings: () => void }) {
  const [query, setQuery] = useState(activityDefaults);
  const [revision, setRevision] = useState(0);
  const [previous, setPrevious] = useState<Result>();
  const [back, setBack] = useState(false);
  const { period, search, from, to, asOf, page, queue } = query;
  const params = new URLSearchParams({ section: "password_resets", period, search, from, to, asOf, page: String(page), status: queue === "all" ? "" : queue });
  const { data, failed, retry } = useRecords<Result>("/api/admin/data?" + params, revision);
  if (data && previous !== data) setPrevious(data);
  const calendar = data ?? previous;
  function update(patch: Partial<ActivityQuery>) {
    setBack(!!patch.page && patch.page < page);
    setQuery({ ...query, page: 1, asOf: calendar?.asOf ?? "", ...patch });
  }
  function refresh() { update({ asOf: "" }); setRevision(n => n + 1); }
  const filtered = search !== "" || queue !== "all";
  return <section className="si-workspace ha-workspace hsec" aria-label="Haven Security">
    <header className="si-title"><div><small>Haven Security · Recovery inbox</small><h1>Password reset audit</h1></div>
      <div className="si-options"><button className="si-button" aria-label="Refresh records" onClick={refresh}><RefreshCw size={16} /></button>
        <button className="si-button" onClick={onSettings}><ShieldCheck size={16} />Security configuration</button></div>
    </header>
    {calendar && <div className="ha-row hs-range">
      <PeriodControls query={query} data={calendar} update={update} />
      <button className="si-button" aria-pressed={period === "all"} onClick={() => update({ period: "all", from: "", to: "", asOf: "" })}>All dates</button>
      {data && <small>{data.zone} · As of {formatHotelDateTime(data.asOf, data.zone)}</small>}
    </div>}
    {calendar && <div className="si-tools">
      <HavenSearchInput label="Search reset attempts" value={search} onValueChange={value => update({ search: value.slice(0, 100) })}
        placeholder="Email, IP or status" debounceMs={280} />
      <HavenSelect ariaLabel="Filter by reset status" value={queue} options={[{ value: "all", label: "All statuses" }, ...options]}
        onChange={value => update({ queue: value })} />
      {filtered && <button className="si-button" onClick={() => update({ search: "", queue: "all" })}>Clear filters</button>}
    </div>}
    {failed ? <div className="si-box si-empty" role="alert">Reset ledger unavailable. <button className="si-button" onClick={retry}>Retry</button></div>
      : !data ? <div role="status" aria-label="Loading recovery records"><HavenSkeletonCard hasHeader /></div>
      : <>
        <ModuleSummaryCards layout="workload" ariaLabel="Password reset summary" activeQueue={queue}
          onSelect={value => update({ queue: queue === value ? "all" : value })}
          cards={Object.entries(states).map(([key, state]) => ({ ...state, queue: key, value: data.counts[key as State],
            tone: key === "failed" && data.counts.failed ? "danger" : key === "completed" ? "done" : undefined }))} />
        {!data.rows.length ? <div className="si-box si-empty">
          <h3>{filtered ? "No reset attempts match these filters" : "No records for this period"}</h3>
          {page > 1 && <button className="si-button" onClick={() => update({ page: 1 })}>First page</button>}</div>
          : <StaffInbox rows={data.rows} title="Reset attempts" icon={Inbox} name="attempt" noun="attempts"
              initialId={back ? data.rows.at(-1)?.id : undefined}
              serverPage={{ number: page, total: data.total, change: value => update({ page: value }) }}
              hint={data.total + (data.total === 1 ? " record" : " records")} label={row => row.email}
              renderEntry={(row, selected, select) => {
                const state = states[row.status];
                return <InboxEntry selected={selected} onSelect={select} icon={<state.icon size={17} />}
                  title={row.email} subtitle={formatHotelDateTime(row.created_at, data.zone)}
                  status={<span className="hs-state" data-status={row.status}>{state.label}</span>} />;
              }}>
              {row => <AttemptDetail key={row.id} item={row} zone={data.zone} notify={notify} />}
            </StaffInbox>}
      </>}
  </section>;
}
