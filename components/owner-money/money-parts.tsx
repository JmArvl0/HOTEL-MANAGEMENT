"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";
import { offBy, possessive } from "@/components/cash-review/review-dialog";
import { peso } from "@/components/folios/folio-dialog";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { userMessage } from "@/lib/errors";
import { FINANCE_STATE, type FinanceRecord } from "@/lib/owner-money";

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "long", timeZone: "UTC" });
/** Kept null means HAVEN has no saved figure. It must never read as zero. */
export const Figure = ({ value }: { value: number | null }) => value === null ? <em className="hm-none">Not available</em> : <>{value < 0 && "−"}{peso(value)}</>;

export const recordName = (record: FinanceRecord) => record.kind === "day" ? "Day total" : `${possessive(record.who)} ${record.kind}`;
export const recordAbout = (record: FinanceRecord) => record.kind === "day" ? "After refunds" : record.kind === "drawer" ? `${peso(record.amount)} counted, ${offBy(record).toLowerCase()}` : record.about;
const DONE = { sent: 1, back: 1, accepted: 2, paid: 3 };
export function FinanceSteps({ record }: { record: FinanceRecord }) {
  const steps = record.kind === "refund" ? 3 : 2, done = DONE[record.state];
  return <span className="hc-steps" data-key={record.state === "back" ? "bad" : done === steps ? "ok" : "held"} role="img" aria-label={FINANCE_STATE[record.state]}>{Array.from({ length: steps }, (_, step) => <i key={step} data-on={step < done || undefined} />)}</span>;
}

type Wrong = { field: string; text: string } | false | undefined;
/** One save in a dialog: check the form, send it once, keep the entries when it fails. */
export function useTask(wrong: Wrong, run: (key: string) => Promise<string>, content: unknown) {
  const [state, setState] = useState({ busy: false, tried: false, error: "", saved: "" });
  // A retry of the same entries reuses its key, so an unclear first answer can never save twice.
  const sent = useRef({ content: "", key: "" });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (state.busy) return;
    if (wrong) { setState({ ...state, tried: true }); document.getElementById(wrong.field)?.focus(); return; }
    const now = JSON.stringify(content);
    if (sent.current.content !== now) sent.current = { content: now, key: crypto.randomUUID() };
    setState({ busy: true, tried: true, error: "", saved: "" });
    try { const saved = await run(sent.current.key); setState({ busy: false, tried: false, error: "", saved }); }
    catch (problem) { setState({ busy: false, tried: true, error: userMessage(problem, "The save could not be confirmed. Your entries are kept. Try again."), saved: "" }); }
  }
  return { ...state, submit, wrong: state.tried && wrong ? wrong : undefined };
}
type Task = ReturnType<typeof useTask>;

export function MoneyDialog({ title, about, task, action, form, back, blocked, aside, onClose, children }: { title: string; about: string; task?: Task; action?: string; form?: ReactNode; back?: { name: string; go: () => void }; blocked?: boolean; aside?: ReactNode; onClose: () => void; children?: ReactNode }) {
  const id = useId(), top = useRef<HTMLDivElement>(null), saved = task?.saved, open = Boolean(form) && !saved, busy = task?.busy || blocked;
  // The form goes away after saving, so the keyboard moves to the result.
  useEffect(() => { if (saved) top.current?.focus(); }, [saved]);
  const leave = back || open ? <ModalCloseButton disabled={busy}>{back?.name ?? "Cancel"}</ModalCloseButton> : null;
  return <Modal isOpen onClose={() => { if (!busy) (back?.go ?? onClose)(); }} closeOnEscape={!busy} closeOnOverlayClick={!busy} title={title} description={about} className="staff-task-dialog ax-dialog hs-dialog hc-dialog hm-dialog" aside={aside}
    footer={open || saved || back ? <div className="staff-task-actions hr-foot">{leave}{open ? <button type="submit" form={id} className="btn btn-accent" disabled={busy}>{task?.busy ? "Saving…" : action}</button> : saved && <button type="button" className="btn btn-accent" onClick={onClose}>Done</button>}</div> : undefined}>
    <div className="hs-form hr-form hf-form hc-form hm-form" ref={top} tabIndex={-1}>
      {saved && <p className="hs-note hf-saved" role="status"><CheckCircle2 size={19} aria-hidden />{saved}</p>}
      {children}
      {open && <form id={id} onSubmit={event => { if (busy) event.preventDefault(); else void task?.submit(event); }} noValidate>{form}{task?.error && <p className="hs-note hr-error" role="alert">{task.error}</p>}</form>}
    </div></Modal>;
}

type FieldProps = { id: string; label: string; value: string; onChange: (value: string) => void; task: Task; hint?: string; max?: number };
const flaw = (task: Task, id: string) => task.wrong?.field === id ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {};
const Flaw = ({ task, id }: { task: Task; id: string }) => task.wrong?.field === id ? <span id={`${id}-error`} role="alert">{task.wrong.text}</span> : null;

export function NoteField({ id, label, value, onChange, task, hint, max = 500 }: FieldProps) {
  return <label className="hs-field">{label}<textarea id={id} rows={2} aria-label={label} value={value} maxLength={max} placeholder={hint} disabled={task.busy} {...flaw(task, id)} onChange={event => onChange(event.target.value)} /><Flaw task={task} id={id} /></label>;
}
export function TextField({ id, label, value, onChange, task, hint, max = 120, type = "text" }: FieldProps & { type?: string }) {
  return <label className="hs-field">{label}<input id={id} type={type} aria-label={label} value={value} maxLength={type === "date" ? undefined : max} placeholder={hint} autoComplete="off" disabled={task.busy} {...flaw(task, id)} onChange={event => onChange(event.target.value)} /><Flaw task={task} id={id} /></label>;
}
export function PesoField({ id, label, value, onChange, task }: FieldProps) {
  return <label className="hs-field">{label}<span className="hf-amount"><i aria-hidden="true">₱</i><input id={id} aria-label={label} inputMode="decimal" autoComplete="off" value={value} disabled={task.busy} {...flaw(task, id)} onChange={event => onChange(event.target.value)} /></span><Flaw task={task} id={id} /></label>;
}
/** Large choices. The first one takes the field id, so a missing choice gets the focus. */
export function Choice<T extends string>({ id, label, options, value, onChange, task }: { id: string; label: string; options: [T, string, string?][]; value?: T; onChange: (value: T) => void; task: Task }) {
  const small = options.some(option => option[2]);
  return <fieldset className={`hs-field ${small ? "hf-kinds" : "hr-pick"}`} data-count={options.length} disabled={task.busy}><legend>{label}</legend><div>{options.map(([key, name, about], index) => <label key={key}><input id={index ? undefined : id} type="radio" name={id} checked={value === key} onChange={() => onChange(key)} {...flaw(task, id)} />{small ? <><strong>{name}</strong><small>{about}</small></> : name}</label>)}</div><Flaw task={task} id={id} /></fieldset>;
}
