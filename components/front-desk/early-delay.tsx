"use client";

import { useEffect, useState } from "react";
import { AlarmClock, ArrowRight, CheckCircle2 } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ModalNote, ModalRows } from "@/components/ui/modal-parts";
import { userMessage } from "@/lib/errors";
import { fromCentavos, toCentavos } from "@/lib/format";
import type { StayTimeDecision, StayTimeQuote } from "@/lib/stay-time";
import { hotelRequest } from "@/components/manager/hotel-operations-client";
import { fmtStamp, pesoExact } from "@/components/manager/manager-dashboard-shared";
import "../manager/stay-time-dialog.css";

export function EarlyDelay({ reservationId }: { reservationId: string }) {
  // A different arrival must never inherit another guest's fee or draft.
  return <DelayPrompt key={reservationId} reservationId={reservationId}/>;
}

function DelayPrompt({ reservationId }: { reservationId: string }) {
  const [approval, setApproval] = useState<StayTimeDecision>();
  const [note, setNote] = useState("");
  const [state, setState] = useState<"ask" | "edit" | "review" | "saving" | "saved">("ask");
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    hotelRequest<StayTimeQuote>(`/api/front-desk/reservations/${encodeURIComponent(reservationId)}/stay-time?kind=early_check_in`)
      .then(quote => { if (live) setApproval(quote.history?.find(item => item.canReportDelay)); })
      .catch(() => {}); // Optional question. A missing quote cannot block check-in.
    return () => { live = false; };
  }, [reservationId]);
  if (!approval) return null;
  if (state === "saved") return <p className="st-delay-success" role="status"><CheckCircle2 size={18} aria-hidden/>
    Delay recorded. The early check-in fee stays off the bill until a Manager decides.</p>;

  const approved = fmtStamp(approval.requestedFor);
  const fee = fromCentavos(toCentavos(approval.feeAmount) - toCentavos(approval.waivedAmount ?? 0));
  const reviewing = state === "review" || state === "saving";
  const busy = state === "saving";
  const ready = note.trim().length >= 3;
  async function save() {
    if (state !== "review" || !ready) return;
    setState("saving");
    setError("");
    try {
      await hotelRequest("/api/stay-time", { type: "delay", reservationId, note: note.trim() });
      setState("saved");
    } catch (cause) {
      setError(userMessage(cause, "We couldn't save this. Try again."));
      setState("review");
    }
  }
  return <div className="st-delay">
    <AlarmClock size={19} aria-hidden/>
    <div><strong>Early check-in · {approved}</strong>
      <p>If the guest chose to arrive later, the agreed fee stays.</p></div>
    <button type="button" className="btn btn-soft" onClick={() => setState("edit")}>Room was not ready<ArrowRight size={16} aria-hidden/></button>
    {state !== "ask" && <Modal isOpen title={reviewing ? "Review room delay" : "Room delay"} className="staff-task-dialog stay-time-dialog"
      onClose={() => { setNote(""); setError(""); setState("ask"); }} closeOnOverlayClick={false} closeOnEscape={!busy}
      unsaved={reviewing} showCloseButton={!busy} footer={<div className="st-time-actions">
        {reviewing ? <button type="button" className="btn btn-soft" onClick={() => { setError(""); setState("edit"); }} disabled={busy}>Edit</button>
          : <ModalCloseButton>Cancel</ModalCloseButton>}
        {reviewing ? <button type="button" key="record" className="btn btn-accent" onClick={() => void save()} disabled={busy}>{busy ? "Saving…" : "Record delay"}</button>
          : <button type="button" key="review" className="btn btn-accent" disabled={!ready} onClick={() => setState("review")}>Review<ArrowRight size={16} aria-hidden/></button>}
      </div>}>
      <div className="st-time-stack" tabIndex={-1} ref={reviewing ? focusReview : undefined}>
        {error && <ModalNote tone="bad" role="alert">{error}</ModalNote>}
        <ModalRows rows={[["Approved from", approved], Number.isFinite(fee) && ["Agreed fee", pesoExact(fee)], reviewing && ["Delay reason", note.trim()]]}/>
        <ModalNote>Recording a delay puts the fee on hold for Manager review.</ModalNote>
        {!reviewing && <label className="modal-field">What delayed the room?
          <textarea rows={3} value={note} onChange={event => setNote(event.target.value)} placeholder="At least 3 characters" minLength={3} maxLength={500} required/>
        </label>}
      </div>
    </Modal>}
  </div>;
}

function focusReview(node: HTMLDivElement | null) {
  node?.focus();
}
