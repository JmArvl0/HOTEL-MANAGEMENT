import { useId, useRef, useState, type FormEvent } from "react";
import { DeskSheet } from "@/components/front-desk/desk-finance";
import { SideTicket } from "@/components/ui/modal-parts";
import { userMessage } from "@/lib/errors";
import { display, type RequestLine, type Submission } from "@/lib/request-workspace";
import styles from "./staff-booking-dialog.module.css";

export type RequestTask = { batch: Submission } & (
  { action: "approve" | "reject" } | { action: "escalate"; line: RequestLine }
);
export type Escalation = { reason: string; severity: string };

const labels = {
  approve: ["Approve submission", "Approve"],
  reject: ["Decline submission", "Decline"],
  escalate: ["Escalate guest issue", "Escalate to Manager"],
};

export function RequestDecision({ task, current, unavailable, onClose, onSubmit }: {
  task: RequestTask;
  current?: Submission;
  unavailable: boolean;
  onClose: () => void;
  onSubmit: (task: RequestTask, draft: Escalation) => Promise<void>;
}) {
  const id = useId();
  const { action, batch } = task;
  const [title, confirm] = labels[action];
  const escalating = action === "escalate";
  const approving = action === "approve";
  const lines = escalating ? [task.line] : batch.pending;
  // A refresh must never redirect an open decision to another guest or a changed batch.
  const eligible = escalating ? current?.active.filter(line => line.open && line.item.approval_status === "approved" &&
    line.item.id === task.line.item.id && line.item.escalation_status !== "escalated") : current?.pending;
  const changed = !eligible || eligible.length !== lines.length || lines.some(({ item }) =>
    !eligible.some(next => next.item.id === item.id && next.item.request === item.request && next.item.department === item.department));
  const [reason, setReason] = useState("");
  const [severity, setSeverity] = useState("high");
  const [busy, setBusy] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const saving = useRef(false);
  const missing = !approving && !reason.trim();
  const invalid = missing && touched;
  function close() {
    if (saving.current) return;
    if (discard) setDiscard(false);
    else if (reason.trim() || severity !== "high") setDiscard(true);
    else onClose();
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving.current || discard || changed || unavailable) return;
    if (missing) {
      setTouched(true);
      field.current?.focus();
      return;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await onSubmit(task, { reason: reason.trim(), severity });
      onClose();
    } catch (cause) {
      setError(userMessage(cause, "Unable to save. Refresh the request and try again."));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <DeskSheet confirmDiscard={false} busy={busy} className={styles.dialog + " " + styles.editor} title={title}
    description={[batch.room, batch.guest, batch.code].filter(Boolean).join(" · ")} onClose={close}
    aside={<>
      <h3>{escalating ? "What the Manager will see" : "What the guest will see"}</h3>
      <SideTicket to={escalating ? "Manager" : batch.guest || "Guest"} level={escalating ? severity[0].toUpperCase() + severity.slice(1) : approving ? "Approved" : "Declined"}
        tone={approving ? "ok" : escalating && severity === "normal" ? "warn" : "bad"} text={approving ? lines.map(({ title, quantity }) => title + (quantity ? " ×" + quantity : "")).join(", ") : reason.trim()}
        empty="Your reason shows here" from={[batch.room, batch.code].filter(Boolean).join(" · ")} />
      <p className="rq-effect">{approving ? "Each item goes to its assigned department for service. Approval leaves the work open."
        : escalating ? "The assigned team keeps the request." : "The listed items are cancelled."}</p>
    </>}
    footer={<div className={styles.footer}>
      {discard && <span className={styles.discardPrompt} role="alert">Discard your changes?</span>}
      <div className={styles.footerActions}>
        {discard ? <>
          <button className={styles.back} type="button" onClick={close}>Keep editing</button>
          <button className={styles.discard} type="button" onClick={onClose}>Discard</button>
        </> : <>
          <button className={styles.back} type="button" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" form={id} className={action === "reject" ? styles.discard : "btn desk-primary"}
            disabled={busy || changed || unavailable}>{busy ? "Saving…" : confirm}</button>
        </>}
      </div>
    </div>}>
    <form className={styles.form} onSubmit={submit} id={id}>
      <div className="rq-preview">
        {lines.map(({ item, title, quantity }) => <div key={item.id}>
          <strong>{title}{quantity && " ×" + quantity}</strong><span>{display(item.department)}</span>
        </div>)}
      </div>
      {approving && current?.blocked && <p role="alert">An item is out of stock. It needs replenishment before completion.</p>}
      {!approving && <fieldset className={styles.editFields} disabled={busy || discard}>
        {escalating && <label className={styles.field}>Severity
          <select value={severity} onChange={event => setSeverity(event.target.value)}>
            <option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option>
          </select>
        </label>}
        <label className={styles.field} htmlFor={id + "-reason"}>{escalating ? "Escalation reason" : "Reason for the guest"}
          <textarea ref={field} id={id + "-reason"} rows={3} maxLength={escalating ? undefined : 500} aria-required="true"
            aria-invalid={invalid} aria-describedby={id + "-help"} value={reason} onBlur={() => setTouched(true)}
            onChange={event => { setReason(event.target.value); setError(""); }} />
        </label>
        <small id={id + "-help"} role={invalid ? "alert" : undefined}>{invalid
          ? escalating ? "Explain why you need help from the Manager." : "Enter a reason the guest can understand."
          : escalating ? "For staff only" : reason.length + " / 500 characters"}</small>
      </fieldset>}
      {!busy && (changed || unavailable || error) && <p role="alert">{changed ? "This request changed. Close and review the latest items."
        : unavailable ? "The queue is out of date. Refresh before continuing." : error}</p>}
    </form>
  </DeskSheet>;
}
