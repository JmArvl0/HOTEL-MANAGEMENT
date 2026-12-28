"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { BadgeCheck, Check, Hand, Stethoscope, Wrench } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useRecords } from "@/components/ui/use-records";
import { userMessage } from "@/lib/errors";
import { RepairHistory } from "./repair-history";
import { Equipment } from "./equipment";
import { autoRaise } from "@/lib/repair-priority";
import { ageText, blocksRoom, isRoom, isUnchecked, managerInspects, nextAction, otherActions, placeOf, priorityOf, STATUS_TEXT, stepsDone, whyNow, type Repair, type RepairAction, type RepairImpact } from "@/lib/repairs";
import type { Role } from "@/lib/types";

const STEPS = [["Claim", Hand], ["Start", Wrench], ["Cause", Stethoscope], ["Fix", Check], ["Close", BadgeCheck]] as const;
const SAVE: Record<RepairAction, string> = { assign: "Claim repair", start: "Start repair", diagnose: "Save cause", resolve: "Mark fixed", close: "Close order", defer: "Put on hold", progress: "Save update", cancel: "Cancel repair", escalate: "Raise priority", handover: "Hand over" };
const OTHER: Partial<Record<RepairAction, string>> = { defer: "Put on hold", progress: "Add an update", diagnose: "Change the cause", cancel: "Cancel repair", handover: "Hand over" };
const PARTS = [["none", "Not needed"], ["required", "Needed"], ["ordered", "Ordered"], ["available", "Here already"]] as const;
const PARTS_TEXT: Record<string, string> = { required: "Needed", ordered: "Ordered", available: "Here already" };
const NOTE: Partial<Record<RepairAction, [string, string]>> = {
  diagnose: ["What is causing it?", "Example: hair in the drain trap"], resolve: ["What did you do?", "Example: replaced the pipe and tested it"],
  defer: ["What are you waiting for?", "Example: compressor, arriving Friday"], progress: ["What changed?", "Example: old pipe removed"],
  cancel: ["Why cancel this repair?", "Example: reported twice"], escalate: ["Why now?", "Guest cannot enter the room"],
  handover: ["Why, and what is left to do?", "Example: shift ended, new valve still to fit"],
};
const LIMIT: Partial<Record<RepairAction, number>> = { defer: 1500, cancel: 1500, escalate: 500, handover: 500 };
export type SaveRepair = (order: Repair, action: RepairAction, payload: Record<string, unknown>) => Promise<void>;
type Shared = { order: Repair; role: Role; actorId: string; impact?: RepairImpact; now: number; save: SaveRepair };

/** One repair: where it stands, who it affects and the form for its next step. */
export function RepairDialog({ onClose, ...shared }: Shared & { onClose: () => void }) {
  const { order, role, actorId, impact, now } = shared;
  const next = nextAction(order, role, actorId);
  const [other, setOther] = useState<{ step: string; action: RepairAction }>();
  const [busy, setBusy] = useState(false);
  const step = `${order.id}-${order.status}-${next}`;
  const action = other?.step === step ? other.action : next;
  const hasNotes = Boolean(order.diagnosis || order.waiting_reason || order.external_service_required || order.notes?.trim() || order.resolution);
  const room = isRoom(order);
  const releaseHold = room && blocksRoom(order);
  const done = stepsDone(order), why = whyNow(order, impact);
  // After a step is saved the dialog stays open on the next one, so move the keyboard there too.
  const form = useRef<HTMLFormElement>(null), last = useRef(`${step}-${action}`);
  useEffect(() => {
    const now = `${step}-${action}`;
    if (last.current === now) return;
    last.current = now;
    (form.current?.querySelector<HTMLElement>("select, textarea") ?? document.getElementById("hr-save"))?.focus();
  }, [step, action]);

  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={order.issue} description={[placeOf(order), order.category?.trim(), ageText(order, now)].filter(Boolean).join(", ")} className="staff-task-dialog ax-dialog hs-dialog"
    aside={<>
      <Equipment equipment={order.equipment} issue={order.issue} category={order.category} className="rp-side-art"/>
      <h3>{room ? placeOf(order) : "Where it stands"}</h3>
      <dl className="hr-facts">
        {!room && <div data-wide><dt>Guest</dt><dd data-tone={why.tone}>{why.text}</dd></div>}
        <div><dt>Priority</dt><dd>{cap(priorityOf(order))}</dd></div>
        <div><dt>Technician</dt><dd>{order.assigned_user_id === actorId ? "You" : order.assignee || "Nobody yet"}</dd></div>
        {releaseHold && <div data-wide><dt>Before check-in</dt><dd>{managerInspects(order) ? "Clean room and Manager inspection" : "Room clean and holds cleared"}</dd></div>}
        {!room && blocksRoom(order) && <div data-wide><dt>Cannot be used because</dt><dd>{order.serviceability_reason || "No reason recorded"}</dd></div>}
        {PARTS_TEXT[order.parts_status ?? ""] && <div data-wide><dt>Parts</dt><dd>{PARTS_TEXT[order.parts_status!]}</dd></div>}
      </dl>
    </>}
    footer={action ? <div className="staff-task-actions hr-foot">{action !== next && <button type="button" className="btn btn-soft" disabled={busy} onClick={() => setOther(undefined)}>Back</button>}
      <button id="hr-save" type="submit" form="hr-form" className="btn btn-accent" disabled={busy}>{busy ? "Saving…" : action === "start" && order.status !== "assigned" ? "Resume repair" : action === "handover" && role === "manager" ? "Reassign" : SAVE[action]}</button></div> : undefined}>
    <div className="hs-form hr-form">
      {room && <section className="hr-room-impact" data-tone={why.tone} aria-label="Room availability">
        <strong>{why.text}</strong>
        {releaseHold && <span>{impact?.arrivalToday || impact?.occupied ? "Room blocked · " : ""}{order.serviceability_reason || "No reason recorded"}</span>}
      </section>}
      {order.status !== "cancelled" && <ol className="hr-steps" aria-label="Repair progress">{STEPS.map(([label, Icon], index) => { const state = index < done ? "done" : index === done ? "now" : undefined, Mark = state === "done" ? Check : Icon;
        return <li key={label} data-state={state} aria-current={state === "now" ? "step" : undefined}><span><Mark size={19} aria-hidden /></span><b>{label}</b>{state === "done" && <i className="sr-only">, done</i>}</li>; })}</ol>}
      {hasNotes && <dl className="hr-facts">
        {order.diagnosis && <div data-wide><dt>Cause</dt><dd>{order.diagnosis}</dd></div>}
        {order.waiting_reason && <div data-wide><dt>Waiting for</dt><dd>{order.waiting_reason}</dd></div>}
        {order.external_service_required && <div data-wide><dt>Outside help</dt><dd>An outside company is needed</dd></div>}
        {order.notes?.trim() && <div data-wide><dt>Notes</dt><dd className="hr-notes">{room && order.notes.trim().length > 200
          ? <details key={order.id}><summary>Read repair notes</summary>{order.notes.trim()}</details>
          : order.notes.trim()}</dd></div>}
        {order.resolution && <div data-wide><dt>What was done</dt><dd>{order.resolution}</dd></div>}
      </dl>}
      {action ? <StepForm key={`${step}-${action}`} {...shared} action={action} formRef={form} busy={busy} setBusy={setBusy} />
        : <p className="hs-note">{idle(order, role)}</p>}
      {action === next && otherActions(order, role, actorId).length > 0 && <div className="hr-other" role="group" aria-label="Other steps">{otherActions(order, role, actorId).map(name => <button key={name} type="button" disabled={busy} data-danger={name === "cancel" || undefined} onClick={() => setOther({ step, action: name })}>{name === "handover" && role === "manager" ? "Reassign" : OTHER[name]}</button>)}</div>}
      <RepairHistory key={order.id} orderId={order.id} canAdd={role==="maintenance" && order.assigned_user_id===actorId && !["completed","cancelled"].includes(order.status)}/>
    </div></Modal>;
}

const cap = (text: string) => text[0].toUpperCase() + text.slice(1);
function idle(order: Repair, role: Role) {
  if (order.status === "completed" || order.status === "cancelled") return `This order is ${STATUS_TEXT[order.status].toLowerCase()}.`;
  if (role === "manager") return order.status === "resolved" ? "The repair is done. Maintenance still has to close the order." : "This is already a top priority. Maintenance does the repair.";
  return order.assignee ? `${order.assignee} is handling this repair.` : "No technician is recorded for this repair.";
}

function StepForm({ order, role, action, save, formRef, busy, setBusy }: Shared & { action: RepairAction; formRef: React.RefObject<HTMLFormElement | null>; busy: boolean; setBusy: (busy: boolean) => void }) {
  const changing = action === "diagnose";
  const [note, setNote] = useState(changing ? order.diagnosis ?? "" : "");
  const [use, setUse] = useState(changing && order.serviceability_impact ? order.serviceability_impact : "serviceable");
  const [reason, setReason] = useState(changing && !isUnchecked(order) ? order.serviceability_reason ?? "" : "");
  const [severity, setSeverity] = useState(changing && order.severity ? order.severity : "normal");
  const [parts, setParts] = useState(action === "defer" ? "ordered" : order.parts_status ?? "none");
  const [outside, setOutside] = useState(Boolean(order.external_service_required));
  const [hold, setHold] = useState("waiting_parts");
  const [clean, setClean] = useState(blocksRoom(order) ? "yes" : "no");
  const level = autoRaise(order.priority,note);
  // A fixed repair needs a named technician for the last check. Any other can be left for the team.
  const named = order.status === "resolved";
  const [to, setTo] = useState(named ? "" : "anyone");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const noteField = useRef<HTMLTextAreaElement>(null), reasonField = useRef<HTMLTextAreaElement>(null);
  const ask = NOTE[action], room = isRoom(order);
  const badNote = Boolean(ask) && note.trim().length < (action === "escalate" || action === "handover" ? 3 : 1), badTo = action === "handover" && !to, badReason = changing && use !== "serviceable" && !reason.trim();

  function payload(): Record<string, unknown> {
    const text = note.trim();
    if (action === "diagnose") return { diagnosis: text, severity, serviceabilityImpact: use, serviceabilityReason: use === "serviceable" ? "" : reason.trim(), partsRequired: parts !== "none", partsStatus: parts, externalServiceRequired: outside,
      ...(order.estimated_completion ? { estimatedCompletion: new Date(order.estimated_completion).toISOString() } : {}) };
    if (action === "resolve") return { resolution: text, cleanupRequired: clean === "yes" };
    if (action === "defer") return { status: hold, reason: text, partsStatus: parts };
    if (action === "progress") return { note: text, partsStatus: parts };
    if (action === "cancel") return { reason: text };
    if (action === "handover") return { assignedUserId: to === "anyone" ? null : to, reason: text, expectedVersion: order.version };
    return action === "escalate" ? { priority: level, reason: text } : {};
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setTried(true);
    if (badTo) { document.getElementById("hr-to")?.focus(); return; }
    if (badNote) { noteField.current?.focus(); return; }
    if (badReason) { reasonField.current?.focus(); return; }
    setBusy(true); setError("");
    try { await save(order, action, payload()); }
    catch (problem) { setError(userMessage(problem, "Save unavailable. Keep your entries and retry.")); }
    finally { setBusy(false); }
  }
  const pick = (name: string, label: string, choices: readonly (readonly [string, string])[], value: string, set: (value: string) => void) => <fieldset className="hs-field hr-pick" disabled={busy}><legend>{label}</legend><div>{choices.map(([key, text]) =>
    <label key={key}><input type="radio" name={`hr-${name}`} checked={value === key} onChange={() => set(key)} />{text}</label>)}</div></fieldset>;

  return <form id="hr-form" ref={formRef} onSubmit={event => void submit(event)} noValidate>
    {action === "assign" && <p className="hs-note">Your name goes on this repair so nobody else starts it.</p>}
    {action === "start" && <p className="hs-note">This shows everyone that the repair is under way.</p>}
    {action === "close" && <p className="hs-note">The repair is done. Close the order after your last check.</p>}
    {action==="escalate" && <p role="status">New priority · <strong>{cap(level)}</strong> (automatic)</p>}
    {action === "escalate" && isRoom(order) && <p className="hs-note">The room is blocked right away, until Maintenance fixes it or says it can be used.</p>}
    {action === "defer" && pick("hold", "Why is it on hold?", [["waiting_parts", "Waiting for parts"], ["deferred", "Postponed"]], hold, setHold)}
    {action === "handover" && <TeamField order={order} named={named} value={to} onChange={setTo} bad={tried && badTo} disabled={busy} />}
    {action === "handover" && order.status === "in_progress" && <p className="hs-note">The next technician presses Start first. The cause and the notes stay on the repair.</p>}
    {ask && <NoteField ref={noteField} name="note" label={action === "handover" && role === "manager" ? "Why is it moving?" : ask[0]} hint={ask[1]} value={note} onChange={setNote} bad={tried && badNote} max={LIMIT[action] ?? 2000} disabled={busy} />}
    {action === "diagnose" && <>
      {pick("use", room ? "Can the room be used?" : "Can it still be used?", [["serviceable", "Yes"], ["blocked", "No, until fixed"], ["out_of_service", "No, long repair"]], use, setUse)}
      {use !== "serviceable" && <NoteField ref={reasonField} name="reason" label="Why can it not be used?" hint="Example: water on the bathroom floor" value={reason} onChange={setReason} bad={tried && badReason} max={1000} disabled={busy} />}
      {pick("severity", "Technical severity", [["low", "Low"], ["normal", "Normal"], ["high", "High"], ["critical", "Critical"]], severity, setSeverity)}
    </>}
    {(action === "diagnose" || action === "defer" || action === "progress") && pick("parts", "Parts", PARTS, parts, setParts)}
    {action === "diagnose" && <label className="hs-switch"><span>An outside company is needed</span><input type="checkbox" role="switch" checked={outside} disabled={busy} onChange={event => setOutside(event.target.checked)} /></label>}
    {action === "resolve" && <>{room && pick("clean", "Does the room need cleaning?", [["no", "No"], ["yes", "Yes, send Housekeeping"]], clean, setClean)}
      {room && blocksRoom(order) && <p className="hs-note">{managerInspects(order)
        ? "The Manager inspects the room once it is clean. It can be sold again after it passes and all holds clear."
        : "The room can be sold again once it is clean and all holds clear."}</p>}</>}
    {error && <p className="hs-note hr-error" role="alert">{error}</p>}
  </form>;
}

function TeamField({ order, named, value, onChange, bad, disabled }: { order: Repair; named: boolean; value: string; onChange: (value: string) => void; bad: boolean; disabled: boolean }) {
  const people = useRecords<{ id: string; name: string; role: string }[]>("/api/staff/handover/assignees", 0);
  const team = people.data?.filter(person => person.role === "maintenance" && person.id !== order.assigned_user_id) ?? [];
  return <label className="hs-field">{named ? "Who checks and closes it?" : "Who takes it?"}
    <select id="hr-to" value={value} disabled={disabled} aria-invalid={bad || undefined} aria-describedby="hr-to-note" onChange={event => onChange(event.target.value)}>
      {named ? <option value="">Choose a technician</option> : <option value="anyone">Any technician</option>}
      {team.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
    {bad ? <span id="hr-to-note" role="alert">Choose a technician first.</span>
      : people.failed ? <span id="hr-to-note" role="alert">The list of technicians could not be loaded.{named ? "" : " You can still leave it for any technician."} <button type="button" className="si-button" onClick={people.retry}>Try again</button></span>
        : people.data && !team.length ? <span id="hr-to-note">No other technician has an active account.</span> : null}</label>;
}

function NoteField({ ref, name, label, hint, value, onChange, bad, max, disabled }: { ref: React.Ref<HTMLTextAreaElement>; name: string; label: string; hint: string; value: string; onChange: (value: string) => void; bad: boolean; max: number; disabled: boolean }) {
  return <label className="hs-field">{label}
    <textarea ref={ref} rows={3} aria-label={label} value={value} maxLength={max} placeholder={hint} disabled={disabled} aria-invalid={bad || undefined} aria-describedby={`hr-${name}-error`} onChange={event => onChange(event.target.value)} />
    {bad && <span id={`hr-${name}-error`} role="alert">Write a short note first.</span>}</label>;
}
