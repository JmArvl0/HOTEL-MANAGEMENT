"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { ApprovalIcon } from "./approval-art";
import { ChangeSummary } from "./approval-impact";
import styles from "./staff-booking-dialog.module.css";
import type { ApprovalCommand, ApprovalRow, SaveApproval } from "@/lib/approval-workflow";

export type ApprovalTask = { row: ApprovalRow; command: ApprovalCommand };

export function ApprovalDecision({ task, onClose, onSave, stale, confirmation }: {
  confirmation?: { action: string; message: string; summary: ReactNode };
  task: ApprovalTask; onClose: () => void; onSave: SaveApproval; stale: boolean;
}) {
  const { row, command } = task;
  const releasing = command === "execute" && row.type === "checkout_exception";
  const [vacated, setVacated] = useState(false);
  const [value, setValue] = useState("");
  const [room, setRoom] = useState(command === "execute" && row.type === "room_upgrade");
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const form = useId();
  const reason = command === "approve" || command === "reject" || command === "escalate-owner";
  const action = command === "approve" ? "Approve request" : command === "reject" ? "Reject request"
    : command === "escalate-owner" ? row.overLimit ? "Send to Owner" : "Escalate to Owner" : row.action;
  const blocked = stale || uncertain;
  const valid = !blocked && !busy && (!releasing || vacated) && (reason ? value.trim().length >= 3 && value.length <= 1000 : !room || Boolean(value.trim()));
  const message = {
    approve: "This records approval. Any required change to the stay or folio is a separate step.",
    reject: "This closes the request. The requester will see your reason.",
    "escalate-owner": "After this, only the Owner can decide this request.",
    "record-acceptance": "Confirm the guest agreed to pay. The charge posts when the room is assigned.",
    execute: room ? "Confirm the replacement with the guest. Availability will be verified before the change."
      : row.type === "checkout_exception" ? "This releases the room to Housekeeping. The outstanding balance stays on the folio."
      : "Apply this approved change to the reservation after rechecking availability and policy.",
    "financial-execute": "Apply the approved credit to this guest’s folio.",
  }[command];
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await onSave(row.item, command, value.trim());
      if (!result) { onClose(); return; }
      if (result.roomRequired) setRoom(true);
      setUncertain(Boolean(result.uncertain));
      setError(result.error);
    } catch {
      setUncertain(true);
      setError("The outcome could not be confirmed. Close this window and refresh the inbox before retrying.");
    } finally { lock.current = false; setBusy(false); }
  }
  return <Modal isOpen className={styles.dialog + " " + styles.editor + " desk-sheet ab-sheet"} title={confirmation?.action ?? action}
    onClose={onClose} confirmDiscard={!blocked} closeOnEscape={!busy} closeOnOverlayClick={false} showCloseButton={!busy}
    footer={<div className={styles.footer}>
      <div className={styles.footerActions}>
        <button type="button" disabled={busy} className="ab-button" onClick={onClose}>{blocked ? "Close" : "Cancel"}</button>
        <button type="submit" form={form} disabled={!valid} className={command === "reject" ? "ab-button ab-danger" : "ab-button ab-primary"}>
          {busy ? "Saving…" : confirmation?.action ?? action}
        </button>
      </div>
    </div>}>
    <form className={styles.form} id={form} aria-label={confirmation?.action ?? action} tabIndex={reason || room || releasing ? undefined : 0} onSubmit={submit}>
      <div className="ab-task"><ApprovalIcon row={row}/><div><strong>{row.title}</strong>
        <p>{[row.reference, row.item.guest_name !== row.reference && row.item.guest_name, row.item.current_room && "Room " + row.item.current_room].filter(Boolean).join(" · ")}</p>
      </div></div>
      {confirmation?.summary ?? <ChangeSummary row={row}/>}
      <p className="ab-guide">{confirmation?.message ?? message}</p>
      {releasing && <label className="ab-vacated">
        <input type="checkbox" checked={vacated} onChange={event => setVacated(event.target.checked)} disabled={busy || blocked} />
        {row.item.current_room ? `The guest has left room ${row.item.current_room}.` : "The guest has left the room."}
      </label>}
      {reason && <label className={styles.field}>Decision reason
        <textarea rows={4} maxLength={1000} minLength={3} required disabled={busy || blocked}
          placeholder={command === "escalate-owner" ? "Why does this need the Owner’s decision?" : "Explain the decision to the requester"}
          value={value} onChange={event => setValue(event.target.value)}/>
        <small>{value.trim().length < 3 ? "At least 3 characters" : "Required"} · {value.length}/1000</small>
      </label>}
      {room && <label className={styles.field}>Room number or ID<input required maxLength={100} value={value} disabled={busy || blocked} onChange={event => setValue(event.target.value)}/></label>}
      {(error || stale) && <p className="ab-warning" role="alert">{stale ? "The request changed or could not be refreshed. Close this window and review the latest details." : error}</p>}
    </form>
  </Modal>;
}
