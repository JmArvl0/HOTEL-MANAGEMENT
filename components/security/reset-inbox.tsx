"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { CheckCircle2, CircleAlert, ChevronDown, ChevronLeft, ChevronRight, FileClock, KeyRound, RefreshCw, ShieldCheck } from "lucide-react";
import { ActivityLayoutSwitch, PeriodControls, type ActivityLayout } from "@/components/activity/activity-period";
import { TablePagination } from "@/components/ui/table-pagination";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { Modal } from "@/components/ui/Modal";
import { useRecords } from "@/components/ui/use-records";
import { activityDefaults, pageSize, type ActivityQuery } from "@/lib/activity";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatHotelDateTime } from "@/lib/format";
import type { Notice } from "./haven-security";
import "@/components/activity/haven-activity.css";
import "@/components/manager/staff-inbox.css";
import "./reset-inbox.css";

const states = {
  failed: { label: "Failed", icon: CircleAlert },
  requested: { label: "Requested", icon: FileClock },
  otp_verified: { label: "Code verified", icon: KeyRound },
  completed: { label: "Completed", icon: CheckCircle2 },
};
type State = keyof typeof states;
type Attempt = { id: string; email: string; status: State; otp_verified: boolean; ip_address: string | null;
  created_at: string; completed_at?: string | null; has_selfie: boolean };
type Result = { rows: Attempt[]; total: number; counts: Record<State, number>;
  from: string; to: string; zone: string; today: string; asOf: string };
const options = Object.entries(states).map(([value, state]) => ({ value, label: state.label }));

function Status({ state }: { state: State }) {
  const { label, icon: Icon } = states[state];
  return <span className="reset-status" data-state={state}><Icon size={14} />{label}</span>;
}

function Selfie({ item, notify, inline }: { item: Attempt; notify: Notice; inline: boolean }) {
  const [preview, setPreview] = useState("");
  const [imageFailed, setImageFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  async function inspect() {
    setBusy(true);
    setImageFailed(false);
    try {
      const response = await fetchPublic("/api/admin/password-resets/" + item.id + "/selfie", { cache: "no-store" });
      const body = await readResponse(response);
      if (!response.ok || typeof body?.data?.url !== "string") throw new Error();
      setPreview(body.data.url);
    } catch { notify("The selfie could not be loaded.", "error"); }
    finally { setBusy(false); }
  }
  const photo = imageFailed ? <p role="alert">This photo could not be displayed. Close it and try again.</p>
    : <Image unoptimized width={720} height={960} src={preview} alt={"Selfie on file for " + item.email}
        className="reset-photo" onError={() => setImageFailed(true)} />;
  const close = () => setPreview("");
  return <div className="reset-proof">
    <button className="si-button" disabled={busy} onClick={inline && preview ? close : inspect}
      aria-expanded={inline ? !!preview : undefined}>{busy ? "Loading…" : inline && preview ? "Hide selfie" : "Inspect selfie"}</button>
    {preview && (inline ? photo : <Modal isOpen onClose={close} title="Selfie on file" className="ha-event-modal"
      description={item.email} size="md" footer={<button className="btn btn-secondary" onClick={close}>Close</button>}>
      {photo}
    </Modal>)}
  </div>;
}

function AttemptDetail({ item, zone, notify, mode }: {
  item: Attempt; zone: string; notify: Notice; mode: ActivityLayout | "sheet";
}) {
  const { icon: ResultIcon } = states[item.status];
  return <article className="reset-detail" aria-label="Reset record">
    {mode !== "timeline" && <header className="si-record">
      <h2>{item.email}</h2><Status state={item.status} />
    </header>}
    <ol aria-label="Reset timeline">
      <li><FileClock size={17} /><div><strong>Request recorded</strong>
        <time dateTime={item.created_at}>{formatHotelDateTime(item.created_at, zone)}</time></div></li>
      <li><KeyRound size={17} /><div><strong>Email code</strong><p>{item.otp_verified ? "Verified" : "No verification recorded"}</p></div></li>
      <li><ResultIcon size={17} /><div><strong>{item.status === "completed" ? "Password changed" : item.status === "failed" ? "Reset failed" : "No completion recorded"}</strong>
        <p>{item.completed_at ? formatHotelDateTime(item.completed_at, zone) : item.status === "requested" ? "A request does not confirm an email was sent."
          : item.status === "failed" ? "The ledger does not specify a cause." : "No further timestamp available."}</p></div></li>
    </ol>
    <dl><dt>IP address</dt><dd>{item.ip_address || "Not recorded"}</dd></dl>
    {item.has_selfie && <Selfie item={item} notify={notify} inline={mode === "sheet"} />}
  </article>;
}

function ResetRecords({ data, notify, page, initialLast, navigate, layout, resume }: {
  data: Result; notify: Notice; page: number; initialLast: boolean; navigate: (page: number, inSheet?: boolean) => void;
  layout: ActivityLayout; resume: boolean;
}) {
  const { rows, total, zone } = data;
  const [index, select] = useState(initialLast ? rows.length - 1 : 0);
  const [expanded, expand] = useState(false);
  const [open, setOpen] = useState(resume && layout === "desk");
  const inspector = useRef<HTMLDivElement>(null);
  const current = rows[index];
  const timeline = layout === "timeline";
  const start = (page - 1) * pageSize + 1;
  function show(i: number) {
    select(i);
    if (timeline) expand(i !== index || !expanded);
    else if (inspector.current && getComputedStyle(inspector.current).display === "none") setOpen(true);
  }
  return <div className={timeline ? "ha-stream" : "ha-desk"}>
    <section className="si-box ha-list" aria-label="Reset attempts">
      {rows.map((row, i) => {
        const active = index === i && (!timeline || expanded);
        return <div key={row.id}>
          <button type="button" className="si-entry" onClick={() => show(i)} aria-current={!timeline ? active : undefined}
            aria-expanded={timeline ? active : undefined}>
            <span className="si-copy"><strong>{row.email}</strong><small>{formatHotelDateTime(row.created_at, zone)}</small></span>
            <Status state={row.status} />
            {timeline && <ChevronDown size={16} />}
          </button>
          {timeline && active && <AttemptDetail item={row} mode="timeline" zone={zone} notify={notify} />}
        </div>;
      })}
      <TablePagination page={page} pageCount={Math.ceil(total / pageSize)} start={start} end={start + rows.length - 1}
        total={total} noun={total === 1 ? "attempt" : "attempts"} onPageChange={navigate} />
    </section>
    {!timeline && <div className="si-box ha-inspector" ref={inspector}>
      <AttemptDetail key={current.id} item={current} zone={zone} mode="desk" notify={notify} />
    </div>}
    {open && <Modal isOpen title="Reset attempt" description={zone} className="ha-event-modal" onClose={() => setOpen(false)}
      footer={<>
        <nav className="ha-nav" aria-label="Browse attempts">
          <button aria-label="Previous attempt" disabled={start + index === 1}
            onClick={() => index ? select(index - 1) : navigate(page - 1, true)}><ChevronLeft size={17} /></button>
          <HavenSelect ariaLabel="Jump to attempt" value={String(index)} options={rows.map((item, i) => ({
            value: String(i), label: (start + i) + " of " + total,
          }))} onChange={value => select(Number(value))} />
          <button aria-label="Next attempt" disabled={start + index === total}
            onClick={() => rows[index + 1] ? select(index + 1) : navigate(page + 1, true)}><ChevronRight size={17} /></button>
        </nav>
        <button className="btn btn-accent" onClick={() => setOpen(false)}>Done</button>
      </>}>
      <div className="si-workspace reset-sheet">
        <AttemptDetail key={current.id} item={current} zone={zone} mode="sheet" notify={notify} />
      </div>
    </Modal>}
  </div>;
}

export function PasswordResetAuditView({ notify, onSettings }: { notify: Notice; onSettings: () => void }) {
  const [layout, setLayout] = useState<ActivityLayout>("desk");
  const [query, setQuery] = useState(activityDefaults);
  const [revision, setRevision] = useState(0);
  const [previous, setPrevious] = useState<Result>();
  const [back, setBack] = useState(false);
  const [resume, setResume] = useState(false);
  const { period, search, from, to, asOf, page, queue } = query;
  const params = new URLSearchParams({ section: "password_resets", period, search, from, to, asOf, page: String(page), status: queue === "all" ? "" : queue });
  const { data, failed, retry } = useRecords<Result>("/api/admin/data?" + params, revision);
  if (data && previous !== data) setPrevious(data);
  const calendar = data ?? previous;
  function update(patch: Partial<ActivityQuery>, inSheet = false) {
    setResume(inSheet);
    setBack(!!patch.page && patch.page < page);
    setQuery(previous => ({ ...previous, page: 1, asOf: calendar?.asOf ?? "", ...patch }));
  }
  function refresh() { update({ asOf: "" }); setRevision(n => n + 1); }
  const filtered = search !== "" || queue !== "all";
  return <section className="si-workspace ha-workspace reset-audit" aria-label="Haven Security">
    <header className="si-title">
      <h1>Password reset audit</h1>
      <ActivityLayoutSwitch value={layout} onChange={setLayout} />
    </header>
    {calendar && <>
      <div className="ha-row ha-tools">
        <div className="ha-dates"><PeriodControls query={query} data={calendar} update={update} allDates /></div>
        <div className="si-options">
          <button className="si-button" onClick={onSettings}><ShieldCheck size={16} />Security configuration</button>
          <button className="si-button ha-refresh" aria-label="Refresh records" title="Refresh records" onClick={refresh}><RefreshCw size={16} /></button>
        </div>
      </div>
      <div className="ha-overview si-box" role="group" aria-label="Password reset summary" aria-describedby="reset-summary-hint">
        <span id="reset-summary-hint" className="ha-sr">All statuses for this search and period.</span>
        {options.map(({ value, label }) => {
          const state = value as State;
          const Icon = states[state].icon;
          return <button key={value} aria-pressed={queue === value} onClick={() => update({ queue: queue === value ? "all" : value })}>
            <Icon size={16} data-state={state} /><span>{label}</span><strong>{data?.counts[state] ?? "—"}</strong>
          </button>;
        })}
      </div>
      <div className="si-tools">
        <HavenSearchInput label="Search reset attempts" value={search} onValueChange={value => update({ search: value.slice(0, 100) })}
          placeholder="Email, IP or status" debounceMs={280} />
        <HavenSelect ariaLabel="Filter by reset status" value={queue} options={[{ value: "all", label: "All statuses" }, ...options]}
          onChange={value => update({ queue: value })} />
        {filtered && <button className="si-link" onClick={() => update({ search: "", queue: "all" })}>Clear filters</button>}
        {data && <small className="si-result">{period === "custom" && from + " – " + to + " · "}As of {formatHotelDateTime(data.asOf, data.zone)} · {data.zone}</small>}
      </div>
    </>}
    {failed ? <div className="si-box si-empty" role="alert">Reset ledger unavailable. <button className="si-button" onClick={retry}>Retry</button></div>
      : !data ? <div role="status" aria-label="Loading recovery records"><HavenSkeletonCard hasHeader /></div>
      : !data.rows.length ? <div className="si-box si-empty" role="status">
        <h3>{filtered ? "No reset attempts match these filters" : "No records for this period"}</h3>
        {page > 1 && <button className="si-button" onClick={() => update({ page: 1 })}>First page</button>}
      </div> : <ResetRecords data={data} layout={layout} notify={notify} page={page} initialLast={back}
        resume={resume} navigate={(page, inSheet) => update({ page }, inSheet)} />}
  </section>;
}
