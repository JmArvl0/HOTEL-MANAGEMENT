import { useState } from "react";
import { BellRing, CalendarClock, ChartNoAxesCombined, RotateCw } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatHotelDateTime } from "@/lib/format";
import type { SystemHealth } from "@/lib/system-health";
import "@/components/manager/staff-task-dialog.css";

type Job = NonNullable<SystemHealth["automations"]>[number];
type Request = { job: Job; retry: boolean };
type Result = { text: string; warning: boolean };
const uncertain = { text: "Run unconfirmed. Check the latest evidence before retrying.", warning: true };
type Totals = { sent: number; skipped: number; error: number };
export function reminderResult(data?: { preArrival?: Totals; preDeparture?: Totals }): Result {
  if (!data) return uncertain;
  const a = data.preArrival, b = data.preDeparture;
  if (!a || !b || ![a.sent,b.sent,a.skipped,b.skipped,a.error,b.error].every(n => Number.isInteger(n) && n >= 0)) return uncertain;
  const failures = a.error + b.error;
  return { text: (a.sent + b.sent) + " sent · " + (a.skipped + b.skipped) + " skipped · " + failures + (failures === 1 ? " error" : " errors"), warning: failures > 0 };
}

export function Automations({ data, refresh, stale, viewAccuracy }: { viewAccuracy: () => void; data: SystemHealth; refresh: () => void; stale: boolean }) {
  const [task, setTask] = useState<Request>();
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<string, Result>>({});

  const current = data.automations?.find(job => job.name === task?.job.name);
  const blockedTask = stale || current?.name !== "Guest reminders" || !!current.cooldownUntil || !!(task?.retry && current.unavailable);
  async function run() {
    if (!task || busy || blockedTask) return;
    setBusy(true);
    const url = "/api/guest-reminders" + (task.retry ? "?retryFailed=1" : "");
    let outcome = uncertain;
    try {
      const response = await fetchPublic(url, { method: "POST" });
      const body = await readResponse(response);
      if (response.ok) outcome = reminderResult(body.data);
      else if (body.outcome !== "unknown") outcome = { text: body.message ?? body.error ?? "Could not start this job.", warning: true };
    } catch { /* Preserve the unconfirmed outcome. */ }
    setResults(prev => ({ ...prev, [task.job.name]: outcome }));
    setBusy(false);
    setTask(undefined);
    refresh();
  }
  return <section className="si-box hp-jobs" aria-label="Automations">
    <h2><CalendarClock size={18} />Automations</h2>
    {!data.automations?.length && <p>Schedule unavailable.</p>}
    {stale && <p role="status">Run checks again before starting a job.</p>}
    <div className="hp-pair">{data.automations?.map(job => {
      const guest = job.name === "Guest reminders";
      const result = results[job.name];
      const Icon = guest ? BellRing : ChartNoAxesCombined;
      const blocked = busy || stale || !!job.cooldownUntil;
      return <article className="sys-job" key={job.name}>
        <h3><Icon size={17} />{job.name}</h3>
        <p>{job.localSchedule ? "Daily " + job.localSchedule : job.schedule}</p>
        <div className="hp-last">
          <span>{job.unavailable ? "History unavailable" : job.lastRun ? job.lastRunLabel + " · " + formatHotelDateTime(job.lastRun, data.zone) : guest ? "No delivery attempts recorded" : "No runs recorded"}</span>
          {job.lastRun && <strong data-tone={job.lastStatus === "failed" ? "critical" : job.lastStatus === "succeeded" ? "healthy" : "unknown"}>
            {job.lastStatus === "succeeded" ? guest ? "Sent" : "Succeeded" : job.lastStatus === "failed" ? "Failed" : "Unconfirmed"}</strong>}
        </div>
        {job.cooldownUntil && <p>Next run available {formatHotelDateTime(job.cooldownUntil, data.zone)}</p>}
        {result && <p className="hp-result" role="status" data-tone={result.warning ? "attention" : "neutral"}>Manual run · {result.text}</p>}
        {!guest && <p>Manual generation is available to Managers.</p>}
        <div className="si-actions">
          {!guest ? <button className="si-button" onClick={viewAccuracy}>View forecast accuracy</button> :
            <button className="si-button" disabled={blocked} onClick={() => setTask({ job, retry: false })} aria-label={"Run " + job.name + " now"}>Run now</button>}
          {guest && <button className="si-button" disabled={blocked || job.unavailable} onClick={() => setTask({ job, retry: true })}><RotateCw size={14} />Retry failed reminders</button>}
        </div>
        {guest && job.unavailable && <p>Retry requires access to recorded delivery failures.</p>}
      </article>;
    })}</div>
    {task && <Modal isOpen title={task.retry ? "Retry failed reminders?" : "Run " + task.job.name.toLowerCase() + "?"}
      className="staff-task-dialog hp-confirm" headerVariant="plain" onClose={() => { if (!busy) setTask(undefined); }}
      showCloseButton={!busy} closeOnOverlayClick={false} footer={<div className="staff-task-actions">
        <button disabled={busy} className="btn btn-secondary" onClick={() => setTask(undefined)}>Cancel</button>
        <button disabled={busy || blockedTask} className="btn btn-primary" onClick={run}>{busy ? "Running…" : task.retry ? "Retry failed" : "Confirm run"}</button>
      </div>}>
      <p>{task.retry ? "Only previously failed emails for tomorrow’s eligible stays can be retried. This will not create new reminders or in-app notifications."
        : "This may send guest emails and in-app notifications for tomorrow’s arrivals and departures. Review the hotel date before sending."}</p>
      <p>{formatHotelDateTime(data.db.checkedAt, data.zone)} · {data.zone ?? "Hotel time"}</p>
      {blockedTask && <p role="alert">Conditions changed. Close and review the latest checks.</p>}
    </Modal>}
  </section>;
}
