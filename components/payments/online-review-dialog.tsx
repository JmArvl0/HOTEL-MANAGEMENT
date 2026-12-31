"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, RefreshCw } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import type { Send } from "@/components/owner-money/money-dialogs";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime } from "@/lib/format";
import type { OnlineCheck } from "@/lib/owner-money";
import { displayAmount, PaymentStatus, paymentState, reviewCase } from "./payment-recovery-desk";
import css from "./payment-recovery.module.css";

const outcomes: Record<string, string> = {
  active: "The guest can still finish paying. Wait for confirmation.",
  review_required: "Xendit confirmed the payment. Record the result after you handle it.",
  expired: "The checkout expired. Check the booking before collecting again.",
};
export const reviewEndpoint = "/api/accounting/xendit-reconciliation";

export function OnlineDialog({ item, waiting, live, send, retry, onClose }: {
  item: OnlineCheck; waiting: boolean; live: boolean; send: Send; retry?: () => void; onClose: () => void;
}) {
  const [session, setSession] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"edit" | "review" | "saved">("edit");
  const id = useId(), lock = useRef(false), top = useRef<HTMLDivElement>(null);
  const evidence = note.trim(), sessionId = session.trim(), row = reviewCase(item);
  const closed = step === "saved" || (!waiting && !busy);
  const review = step === "review";
  useEffect(() => { if (review || closed) top.current?.focus(); }, [review, closed]);

  async function submit(action: "check" | "resolve") {
    if (lock.current || !live || closed) return;
    if (action === "check" && item.needsSession && !/^ps-[a-zA-Z0-9-]{1,60}$/.test(sessionId)) {
      setError("Use the matching Xendit session ID starting with ps-.");
      document.getElementById(id)?.focus();
      return;
    }
    if (action === "resolve" && (!review || evidence.length < 8 || evidence.length > 500)) return;
    lock.current = true;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await send<{ outcome: string }>(reviewEndpoint, {
        action, paymentId: item.id, ...(action === "resolve" ? { evidence } : item.needsSession ? { sessionId } : {}),
      });
      if (action === "resolve") {
        if (result?.outcome !== "resolved") throw new Error("Refresh the queue to check the result.");
        setStep("saved");
      } else {
        setMessage(outcomes[result?.outcome] ?? "Xendit status checked. Review the latest booking before taking payment.");
      }
    } catch (problem) {
      setError(userMessage(problem, "Could not confirm the update. Refresh before trying again."));
    } finally {
      lock.current = false; setBusy(false);
    }
  }

  return <Modal isOpen title={closed ? "Payment check closed" : review ? "Close payment check?" : "Review online payment"}
    description={[item.guest, item.booking].filter(Boolean).join(" · ")}
    onClose={() => { if (!lock.current) onClose(); }} showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={!busy}
    confirmDiscard={!closed} unsaved={!closed && !!(note || session)} className={css.modal}
    footer={<div className={css.actions}>
      {closed ? <button type="button" className="btn btn-accent" onClick={onClose}>Done</button> : <>
        {review ? <button type="button" className="btn btn-soft" disabled={busy} onClick={() => { setStep("edit"); setError(""); }}>Edit</button> :
          <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>}
        {live && <button type="button" className="btn btn-accent" disabled={busy || evidence.length < 8}
          onClick={() => { if (review) void submit("resolve"); else { setStep("review"); setError(""); } }}>
          {busy ? "Please wait…" : review ? "Save and close check" : <>Review findings <ArrowRight size={16} aria-hidden /></>}
        </button>}
      </>}
    </div>}>
    <div className={css.form} ref={top} tabIndex={-1}>
      <div className={css.head}>
        <div className={css.amount}><span>Checkout amount</span><strong>{displayAmount(item.amount)}</strong></div>
        {closed ? <span className={css.tag} data-tone="paid"><CheckCircle2 size={16} aria-hidden />Closed</span> : <PaymentStatus row={row} />}
      </div>
      <dl className={css.facts}>
        <div><dt>Review opened</dt><dd>{formatHotelDateTime(item.at, item.timeZone)}</dd></div>
        {item.merchant && <div><dt>Merchant reference</dt><dd>{item.merchant}</dd></div>}
        {item.transaction && <div><dt>Xendit payment ID</dt><dd>{item.transaction}</dd></div>}
      </dl>
      {message && <p role="status" className={css.note}>{message}</p>}
      {error && <p role="alert">{error}</p>}
      {closed ? <p role="status">{step === "saved" ? "Findings recorded." : "This payment is no longer in the open queue."}</p> :
        !live && !busy ? <div role="status">{retry ? <><p>Refresh to continue. Your draft stays open.</p><button className="btn btn-soft" type="button" onClick={retry}><RefreshCw size={16} aria-hidden />Refresh payments</button></> : "Updating payment status…"}</div> :
        review ? <p className={css.note}>Saving closes this check. It does not issue a refund or restore a room.</p> :
        <>
          {!message && <p className={css.note}>{paymentState(row).advice}</p>}
          {item.needsSession && <label>Xendit session ID
            <input id={id} value={session} onChange={event => setSession(event.target.value)} maxLength={63} placeholder="ps-…" disabled={busy} autoComplete="off" />
          </label>}
          <button className="btn btn-soft" type="button" disabled={busy} onClick={() => void submit("check")}>
            <RefreshCw size={16} aria-hidden />{message ? "Check again" : "Check Xendit status"}
          </button>
          <label>Findings and reference
            <textarea rows={3} maxLength={500} value={note} disabled={busy} onChange={event => setNote(event.target.value)}
              placeholder={item.late ? "Action taken and refund or reconciliation reference" : "What you found in Xendit and the reference"} />
            <small>At least 8 characters</small>
          </label>
        </>}
      {(step === "saved" || (review && !closed)) && <div><strong>Findings and reference</strong><p className={css.evidence}>{evidence}</p></div>}
    </div>
  </Modal>;
}
