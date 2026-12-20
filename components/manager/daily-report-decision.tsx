"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { cashMoney } from "@/lib/cash-shift-display";
import { formatStayDate } from "@/lib/format";
import { userMessage } from "@/lib/errors";
import type { ReportDecision, ReportDocument } from "@/lib/daily-report-history";
import "./staff-task-dialog.css";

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
  const title = returning ? "Return report to Front Desk" : row ? "Acknowledge report"
    : report.supersedes ? "Resubmit report to Manager" : "Submit report to Manager";
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || (returning && !note.trim())) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try { await onSave(note.trim()); }
    catch (cause) {
      setError(userMessage(cause, "Could not save this decision. Check the report and try again."));
      lock.current = false;
      setBusy(false);
    }
  }
  return <Modal isOpen className="staff-task-dialog dr-dialog" title={title}
    description={formatStayDate(snapshot.reportDate) + " · " + (row?.submitted_by_name || "Front Desk")}
    closeOnEscape={!busy} closeOnOverlayClick={false} showCloseButton={!busy} onClose={onClose}
    footer={<div className="staff-task-actions">
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>Cancel</button>
      <button form={formId} type="submit" className="btn btn-primary" disabled={busy || (returning && !note.trim())}>
        {busy ? "Saving…" : returning ? "Return report" : row ? "Acknowledge" : report.supersedes ? "Resubmit to Manager" : "Submit to Manager"}
      </button>
    </div>}>
    <form id={formId} className="staff-task-form" onSubmit={submit}>
      <div className="dr-confirm-total"><span>Settled collections</span><strong>{cashMoney(snapshot.collections.total)}</strong></div>
      {returning ? <label>What needs to be corrected before resubmission?
        <textarea rows={4} maxLength={1000} required disabled={busy} value={note}
          placeholder="Describe what Front Desk should check" onChange={event => setNote(event.target.value)} />
        <small>Required · {note.length}/1000</small>
      </label> : <p>{row ? "This closes the review and keeps the submitted report on record."
        : "This saves a permanent copy of the report and sends it to the Manager for review."}</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  </Modal>;
}
