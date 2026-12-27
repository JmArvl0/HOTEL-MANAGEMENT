"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { ModalAnswer, SideTicket } from "@/components/ui/modal-parts";
import { cashMoney } from "@/lib/cash-shift-display";
import type { ApprovalCommand, ApprovalRow, SaveApproval } from "@/lib/approval-workflow";
import "./staff-task-dialog.css";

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
    "record-acceptance": "Confirm the guest accepted this additional charge. It will be posted to their folio.",
    execute: room ? "Confirm the replacement with the guest. Availability will be verified before the change."
      : row.type === "checkout_exception" ? "This releases the room to Housekeeping. The outstanding balance stays on the folio."
      : "Apply this approved change to the reservation after rechecking availability and policy.",
    "financial-execute": "Apply the approved credit to this guest’s folio.",
  }[command];
  const amount = row.financials?.difference ?? row.extension?.additionalAmount ?? row.proposal.amount;
  const outcome = ({
    approve: ["Approved", "ok"], reject: ["Rejected", "bad"], "escalate-owner": ["With the Owner", "warn"],
    "record-acceptance": ["Guest accepted", "ok"], execute: ["Applied", "ok"], "financial-execute": ["Credit applied", "ok"],
  } as const)[command];
  const change = command === "record-acceptance" ? "The charge goes on the guest’s folio." : command === "financial-execute" ? "The credit goes on the guest’s folio."
    : row.type === "checkout_exception" ? "The room is released." : "The reservation is updated.";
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
  return <Modal isOpen className="staff-task-dialog ap-dialog" title={confirmation?.action ?? action}
    description={row.title + " · " + row.reference} onClose={onClose}
    closeOnEscape={!busy} closeOnOverlayClick={false} showCloseButton={!busy}
    aside={<>
      <h3>The request after this</h3>
      <SideTicket to={row.title} level={outcome[0]} tone={outcome[1]} from={row.reference}
        text={reason ? value : room ? value && `Room ${value}` : change} empty={reason ? "Your reason shows here" : "Enter the room"} />
    </>}
    footer={<div className="staff-task-actions">
      <button type="button" disabled={busy} className="btn btn-secondary" onClick={onClose}>{blocked ? "Close" : "Cancel"}</button>
      <button type="submit" form={form} disabled={!valid} className="btn btn-primary">{busy ? "Saving…" : confirmation?.action ?? action}</button>
    </div>}>
    <form className="staff-task-form" id={form} onSubmit={submit}>
      {confirmation?.summary}
      {!confirmation && amount != null && <ModalAnswer label={row.financials ? "Rate difference" : row.extension ? "Additional lodging" : "Amount"} value={cashMoney(amount)} />}
      <p>{confirmation?.message ?? message}</p>
      {releasing && <label className="ap-room-vacated">
        <input type="checkbox" checked={vacated} onChange={event => setVacated(event.target.checked)} disabled={busy || blocked} />
        {row.item.current_room ? `The guest has left room ${row.item.current_room}.` : "The guest has left the room."}
      </label>}
      {reason && <label>Decision reason
        <textarea rows={4} maxLength={1000} minLength={3} required disabled={busy || blocked}
          placeholder={command === "escalate-owner" ? "Why does this need the Owner’s decision?" : "Explain the decision to the requester"}
          value={value} onChange={event => setValue(event.target.value)}/>
        <small>{value.trim().length < 3 ? "At least 3 characters" : "Required"} · {value.length}/1000</small>
      </label>}
      {room && <label>Room number or ID<input required maxLength={100} value={value} disabled={busy || blocked} onChange={event => setValue(event.target.value)}/></label>}
      {(error || stale) && <p role="alert">{stale ? "The request changed or could not be refreshed. Close this window and review the latest details." : error}</p>}
    </form>
  </Modal>;
}
