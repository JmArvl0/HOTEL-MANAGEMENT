"use client";

import { assess } from "@/lib/repair-priority";
import { Check, ClipboardCheck, ShieldAlert, Wrench } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { actionRequest, checksOf, doneText, needsReason, REASON_MIN, REPORT_MAX, reportRequest, type HavenAction, type ProblemReport } from "@/lib/ai/actions";
import { AI_SAVED_EVENT, fetchPublic, readResponse } from "@/lib/client-errors";
import "./task-card.css";

/** Two at a time, so the first record comes first. The next one appears when a step is done. */
const SHOWN = 2;
const nameOf = (action: HavenAction) => action.shown ?? action.label;


/** Sends one confirmed step. `sure` is false when HAVEN cannot tell if it was saved, so it must not be sent again blindly. */
async function send({ url, body }: { url: string; body: object }): Promise<{ ok: true } | { ok: false; problem: string; sure: boolean }> {
  const response = await fetchPublic(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await readResponse(response);
  if (!response.ok) return { ok: false, problem: result.error ?? "This was not saved.", sure: result.outcome !== "unknown" };
  window.dispatchEvent(new Event(AI_SAVED_EVENT));
  return { ok: true };
}

export function useSend() {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [unsure, setUnsure] = useState(false);
  const working = useRef(false);
  async function run(request: { url: string; body: object }, done: () => void) {
    if (working.current) return;
    working.current = true; setBusy(true); setProblem("");
    const result = await send(request);
    working.current = false; setBusy(false);
    if (result.ok) done();
    else { setProblem(result.problem); setUnsure(!result.sure); }
  }
  return { busy, problem, unsure, run };
}

const Done = ({ children }: { children: ReactNode }) => <p className="ab-done" role="status"><Check size={18} aria-hidden="true" />{children}</p>;

export function PriorityNote({ priority, reason, holdsRoom = false }: { priority: string; reason: string; holdsRoom?: boolean }) {
  return <div className="ab-priority" data-priority={priority} aria-live="polite" aria-atomic="true">
    <ShieldAlert size={18} aria-hidden="true" />
    <div><strong>Automatic priority · {priority}</strong> <span>{reason}</span>
      {holdsRoom && <strong>Haven blocks the room pending review.</strong>}
    </div>
  </div>;
}

function ConfirmCard({ action, onDone, onCancel }: { action: HavenAction; onDone: () => void; onCancel: () => void }) {
  const { busy, problem, unsure, run } = useSend(), [reason, setReason] = useState("");
  const title = useRef<HTMLElement>(null), id = useId(), asks = needsReason(action), checks = checksOf(action), [key] = useState(() => crypto.randomUUID());
  const [verified, setVerified] = useState<string[]>([]);
  useEffect(() => { title.current?.focus(); }, []);
  return <div className="ab-confirm" role="group" aria-labelledby={id}>
    <b id={id} ref={title} tabIndex={-1}><ClipboardCheck size={18} aria-hidden />{nameOf(action)}?</b><p>{action.effect}</p>
    {checks.length > 0 && <fieldset className="ab-checks" disabled={busy || unsure}>
      <legend>Room checklist</legend>
      {checks.map(check => <label key={check}>
        <input type="checkbox" checked={verified.includes(check)} onChange={event => setVerified(event.target.checked
          ? [...verified, check] : verified.filter(value => value !== check))} />
        {check}
      </label>)}
    </fieldset>}
    {asks && <label>Reason<input value={reason} maxLength={500} disabled={busy} onChange={event => setReason(event.target.value)} /></label>}
    {problem && <p role="alert">{problem}</p>}
    <div className="ab-actions">
      {!unsure && <button type="button" className="ab-main" disabled={busy || verified.length !== checks.length || (asks && reason.trim().length < REASON_MIN)} onClick={() => void run(actionRequest(action, reason, key), onDone)}>{busy ? "Saving" : "Confirm"}</button>}
      <button type="button" disabled={busy} onClick={onCancel}>{unsure ? "Close" : "Cancel"}</button></div></div>;
}

/** The steps this person can confirm here. Pressing one only shows what it will change. */
export function ActionButtons({ actions, children }: { actions: HavenAction[]; children?: ReactNode }) {
  const [asking, setAsking] = useState<HavenAction | null>(null), [done, setDone] = useState<HavenAction[]>([]);
  const left = actions.filter(action => !done.some(item => item.id === action.id)).slice(0, SHOWN);
  return <>{done.map(action => <Done key={action.id}>{nameOf(action)}. {doneText(action)}</Done>)}
    {asking ? <ConfirmCard key={`${asking.kind}:${asking.id}`} action={asking} onCancel={() => setAsking(null)} onDone={() => { setDone(list => [...list, asking]); setAsking(null); }} />
      : (left.length > 0 || children) && <div className="ab-actions">{left.map((action, index) => <button key={`${action.kind}:${action.id}`} type="button" className={index ? undefined : "ab-main"} onClick={() => setAsking(action)}>{nameOf(action)}</button>)}{children}</div>}</>;
}

/** A repair report drafted from the person's words. They can change it, and nothing is sent until they press Send. */
export function ReportCard({ report }: { report: ProblemReport }) {
  const [draft, setDraft] = useState(report), [state, setState] = useState<"open" | "sent" | "closed">("open");
  const { busy, problem, unsure, run } = useSend(), [key] = useState(() => crypto.randomUUID()), id = useId();
  const rating = assess({ issue: draft.problem, role: draft.reporter ?? "front_desk" });
  if (state === "sent") return <Done>Reported. Maintenance can see it now.</Done>;
  if (state === "closed") return <p role="status">Not sent.</p>;
  return <div className="ab-confirm" role="group" aria-labelledby={id}>
    <b id={id}><Wrench size={18} aria-hidden="true" />Report a problem in room {report.room}</b>
    <label>What is wrong<textarea rows={3} value={draft.problem} maxLength={REPORT_MAX} disabled={busy} onChange={event => setDraft({ ...draft, problem: event.target.value })} /></label>
    {draft.problem.trim().length >= REASON_MIN && <PriorityNote priority={rating.priority} reason={rating.reason}
      holdsRoom={["high", "urgent", "critical"].includes(rating.priority)} />}
    {problem && <p role="alert">{problem}</p>}
    {/* The same key goes with every try, so a second press never makes a second report. */}
    <div className="ab-actions"><button type="button" className="ab-main" disabled={busy || draft.problem.trim().length < REASON_MIN} onClick={() => void run(reportRequest({ ...draft, priority: rating.priority }, key), () => setState("sent"))}>{busy ? "Sending" : unsure ? "Check and send again" : "Send report"}</button>
      <button type="button" disabled={busy} onClick={() => setState("closed")}>Cancel</button></div></div>;
}
