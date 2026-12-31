"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import type { Send } from "@/components/owner-money/money-dialogs";
import { Choice, NoteField, TextField, useTask } from "@/components/owner-money/money-parts";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { answersFor, canResend, type FinanceAnswer, type FinanceRecord } from "@/lib/owner-money";
import { actionLabel, amountText, RefundBadge, RefundDetails, RefundFacts, rowOf } from "./refund-info";
import { RefundTracker } from "./refund-tracker";

type Props = { record: FinanceRecord; live: boolean; send: Send; onClose: () => void; back?: { name: string; go: () => void } };
const choices: [FinanceAnswer, string, string][] = [
  ["accepted", "Accepted", "Payment pending"], ["paid", "Paid", "Reference required"], ["rejected", "Returned", "Reason required"],
];
const effect = {
  paid: "Record a payment Finance already made. Haven updates the guest’s bill without sending money.",
  accepted: "Payment stays pending with Finance.",
  rejected: "This refund will need correction before it can be sent again.",
  resend: "The same refund returns to the Finance queue. Share corrected details separately. Your note stays in Haven.",
};
const submitLabel = { paid: "Record as paid", accepted: "Record acceptance", rejected: "Record return", resend: "Resend to Finance" };

export function RefundOutcome({ record, live, send, onClose, back }: Props) {
  const [original] = useState(record);
  const [answer, setAnswer] = useState<FinanceAnswer>();
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [review, setReview] = useState(false);
  const id = useId(), top = useRef<HTMLDivElement>(null);
  const resend = canResend(original), choice = resend ? "resend" : answer;
  const note = reason.trim(), proof = reference.trim();
  const body = resend ? { note } : { status: answer, ...(answer === "paid" && { reference: proof }), ...(answer === "rejected" && { note }) };
  const error = !choice ? { field: "hm-answer", text: "Choose what Finance said." }
    : choice === "paid" && proof.length < 2 ? { field: "hm-reference", text: "Enter Finance's payment reference." }
    : (choice === "rejected" || resend) && note.length < 3 && { field: "hm-reason", text: resend ? "Write what was fixed." : "Enter Finance's reason." };
  const task = useTask(error, async idempotencyKey => {
    if (!review || !choice || !live || original.state !== record.state) throw new Error("Reopen this record to check the latest status.");
    await send(`/api/owner/finance-handoffs/${record.id}/${resend ? "resend" : "outcome"}`, { ...body, idempotencyKey });
    return resend ? "The refund is with Finance again." : "Finance's answer is saved.";
  }, body);
  useEffect(() => { if (review || task.saved) top.current?.focus(); }, [review, task.saved]);
  const close = back?.go ?? onClose, row = rowOf(record);
  const waitingForRefresh = task.saved && original.state === record.state;
  if (!live || !actionLabel(original)) return <RefundDetails row={row} owner onClose={close} />;
  const changed = !task.saved && !task.busy && original.state !== record.state;
  const name = task.saved ? "Refund update saved" : review ? resend ? "Send this refund again?" : "Confirm Finance outcome" : actionLabel(original);
  return <Modal isOpen title={name} description={[row.guest, row.booking].filter(Boolean).join(" · ")}
    onClose={() => { if (!task.busy) close(); }} closeOnEscape={!task.busy} closeOnOverlayClick={!task.busy}
    className="staff-task-dialog ax-dialog hs-dialog hc-dialog hm-dialog rf-dialog"
    unsaved={!task.saved && !changed && Boolean(answer || note || proof)}
    footer={<div className="staff-task-actions hr-foot">
      {task.saved ? <button type="button" className="btn btn-accent" onClick={close}>{back?.name ?? "Done"}</button> : <>
        {review && !changed ? <button type="button" className="btn btn-soft" disabled={task.busy} onClick={() => setReview(false)}>Back</button>
          : <ModalCloseButton disabled={task.busy}>{back?.name ?? (changed ? "Close" : "Cancel")}</ModalCloseButton>}
        {!changed && <button type="submit" className="btn btn-accent" form={id} disabled={task.busy}>{task.busy ? "Saving…" : review && choice ? submitLabel[choice] : "Review"}</button>}
      </>}
    </div>}>
    <div className="hs-form hr-form hf-form hc-form hm-form rf-info" ref={top} tabIndex={-1}>
      <div className="rf-strip">{waitingForRefresh ? <span>Saved · refresh for the latest status</span> : <RefundBadge stage={row.stage} />}<strong>{amountText(row.amount)}</strong></div>
      {task.saved && <p className="hs-note hf-saved" role="status"><CheckCircle2 size={18} aria-hidden />{task.saved}</p>}
      {changed && <p className="hs-note hr-error" role="alert">The refund changed. Reopen it to see the latest details.</p>}
      {!review && <RefundTracker timeZone={row.timeZone} stage={row.stage} requestedAt={row.requestedAt} sentAt={row.sentAt} updatedAt={row.updatedAt} />}
      {row.note && !waitingForRefresh && <p className="hs-note">{row.note}</p>}
      {!task.saved && !changed && <form id={id} noValidate onSubmit={event => {
        event.preventDefault();
        if (!review && !error) setReview(true);
        else void task.submit(event);
      }}>
        {review && choice ? <dl className="rf-facts">
          <div><dt>Outcome</dt><dd>{resend ? "Resend" : choices.find(([key]) => answer === key)?.[1]}</dd></div>
          {choice === "paid" && <div><dt>Finance reference</dt><dd>{proof}</dd></div>}
          {(resend || choice === "rejected") && <div><dt>{resend ? "Correction" : "Reason"}</dt><dd>{note}</dd></div>}
        </dl> : <>
          {!resend && <Choice id="hm-answer" label="What did Finance report?" options={choices.filter(([key]) => answersFor(original).includes(key))} value={answer} onChange={setAnswer} task={task} />}
          {answer === "paid" && <TextField id="hm-reference" label="Finance's payment reference" value={reference} onChange={setReference} task={task} />}
          {(resend || answer === "rejected") && <NoteField id="hm-reason" label={resend ? "What was fixed?" : "Finance's reason"} value={reason} onChange={setReason} task={task} />}
        </>}
        {choice && <p className="hs-note">{effect[choice]}</p>}
        {review && task.error && <p role="alert" className="hs-note hr-error">{task.error}</p>}
      </form>}
      {!waitingForRefresh && <details open={!!task.saved}><summary>Refund details</summary><RefundFacts row={row} /></details>}
    </div>
  </Modal>;
}
