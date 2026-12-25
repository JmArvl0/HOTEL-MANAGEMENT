"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { ModalNote, ModalRows, SideTicket } from "@/components/ui/modal-parts";
import { cashMoney } from "@/lib/cash-shift-display";
import { formatStayDate } from "@/lib/format";
import { userMessage } from "@/lib/errors";
import { reportLabel, type ReportDecision, type ReportDocument } from "@/lib/daily-report-history";
import "./staff-task-dialog.css";

const NOTE_LIMIT = 1000;

export function ReportDecisionDialog({ decision, report, onClose, onSave }: {
  decision: ReportDecision; report: ReportDocument; onClose: () => void; onSave: (note: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const formId = useId();
  const returning = decision === "return";
  const { snapshot, row } = report;
  const lines = Object.entries(snapshot.collections.byMethod ?? {});
  const [marked, setMarked] = useState<string[]>([]);
  // The marked lines travel in the note, so Front Desk sees where to look first.
  const fullNote = [marked.length ? `Check: ${marked.join(", ")}.` : "", note.trim()].filter(Boolean).join(" ");
  const ready = !returning || (Boolean(fullNote) && fullNote.length <= NOTE_LIMIT);
  const title = returning ? "What needs fixing in this report?" : row ? "Acknowledge report"
    : report.supersedes ? "Resubmit report to Manager" : "Submit report to Manager";
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !ready) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try { await onSave(fullNote); }
    catch (cause) {
      setError(userMessage(cause, "Could not save this decision. Check the report and try again."));
      lock.current = false;
      setBusy(false);
    }
  }
  return <Modal isOpen className="staff-task-dialog" title={title}
    description={formatStayDate(snapshot.reportDate) + " · " + (row?.submitted_by_name || "Front Desk")}
    aside={returning ? <>
      <h3>What Front Desk will see</h3>
      <SideTicket to="Front Desk" level="Returned" tone="warn" text={fullNote} empty="Mark a line or write a note" from={formatStayDate(snapshot.reportDate)} />
    </> : <>
      <h3>Settled collections</h3>
      <p className="modal-aside-value">{cashMoney(snapshot.collections.total)}</p>
      <p>{row ? "This closes the review and keeps the submitted report on record." : "This saves a permanent copy of the report and sends it to the Manager for review."}</p>
    </>}
    closeOnEscape={!busy} closeOnOverlayClick={false} showCloseButton={!busy} onClose={onClose}
    footer={<div className="staff-task-actions">
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>Cancel</button>
      <button form={formId} type="submit" className="btn btn-primary" disabled={busy || !ready}>
        {busy ? "Saving…" : returning ? "Return report" : row ? "Acknowledge" : report.supersedes ? "Resubmit to Manager" : "Submit to Manager"}
      </button>
    </div>}>
    <form id={formId} className="modal-stack" onSubmit={submit}>
      {returning && lines.length > 0 && <fieldset className="dr-lines" disabled={busy}>
        <legend>Mark the lines Front Desk should check</legend>
        {lines.map(([method, amount]) => {
          const name = reportLabel(method);
          return <label key={method} className="modal-check"><input type="checkbox" checked={marked.includes(name)}
            onChange={event => setMarked(current => event.target.checked ? [...current, name] : current.filter(item => item !== name))} />
            <span>{name}</span><span>{cashMoney(amount)}</span></label>;
        })}
      </fieldset>}
      {!returning && <ModalRows rows={lines.map(([method, amount]) => [reportLabel(method), cashMoney(amount)])} />}
      {returning && <label className="modal-field">Note to Front Desk
        <textarea rows={3} maxLength={NOTE_LIMIT} disabled={busy} value={note}
          placeholder="Describe what Front Desk should check" onChange={event => setNote(event.target.value)} />
        <small>{fullNote.length > NOTE_LIMIT ? "Shorten the note." : marked.length ? `${marked.length} ${marked.length === 1 ? "line" : "lines"} marked. A note is optional.` : "Mark a line or write a note."} {fullNote.length}/{NOTE_LIMIT}</small>
      </label>}
      {error && <ModalNote tone="bad" role="alert">{error}</ModalNote>}
    </form>
  </Modal>;
}
