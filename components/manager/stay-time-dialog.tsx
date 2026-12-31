"use client";
// Early check-in (before arrival) and late checkout (in house): same-day time changes, not extra nights.
// The server quote decides the normal time, the fee, who may approve and whether the room is free.
// This form only shows it, records the guest's answer, and sends the choice back to be checked again.
import { useEffect, useRef, useState } from "react";
import { ArrowRight, BedDouble, History, ShieldCheck } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ModalNote, ModalRows, ModalTiles } from "@/components/ui/modal-parts";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import {
  clockLabel, feeOutcomeLabel, limitClock, stayTimeLabel, stayTimeLength, stayTimeRole,
  STAY_TIME_ERRORS, type StayTimeKind, type StayTimeQuote, type StayTimeResult,
} from "@/lib/stay-time";
import type { RecordItem } from "@/lib/types";
import { hotelRequest } from "./hotel-operations-client";
import { pesoExact } from "./manager-dashboard-shared";
import { StayAdjustmentSwitch } from "./stay-adjustment-switch";

import "./stay-time-dialog.css";

type Answer = "agreed" | "waiver" | "declined";
const statusLabel = { approved: "Approved", escalated: "Waiting for review", rejected: "Not approved", declined: "Guest declined the fee", superseded: "Replaced by a later request" };

export default function StayTimeDialog({ reservation, kind, onExtraNights, onClose, onDone }: {
  reservation: RecordItem;
  kind: StayTimeKind;
  onExtraNights?: () => void;
  onClose: () => void;
  onDone: (message: string) => void | Promise<void>;
}) {
  const url = `/api/front-desk/reservations/${encodeURIComponent(String(reservation.id))}/stay-time`;
  const title = stayTimeLabel(kind);
  const early = kind === "early_check_in";
  const [base, setBase] = useState<StayTimeQuote | null>(null);
  const [time, setTime] = useState("");
  const [quoted, setQuoted] = useState<{ time: string; quote: StayTimeQuote } | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [reason, setReason] = useState("");
  const [waiverReason, setWaiverReason] = useState("");
  const [waivePercent, setWaivePercent] = useState("100");
  const [restAgreed, setRestAgreed] = useState(false);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const [step, setStep] = useState<"entry" | "review" | "edit">("entry");
  const reviewing = step === "review";
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const retry = useRef<{ signature: string; key: string } | null>(null);

  // One read per chosen time. A reply for an older time is dropped.
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const next = await hotelRequest<StayTimeQuote>(`${url}?kind=${kind}${time ? `&time=${encodeURIComponent(time)}` : ""}`);
        if (!live) return;
        setBase(next);
        if (time) setQuoted({ time, quote: next });
      } catch (cause) {
        if (live) setError(userMessage(cause, "We couldn't check this time. Please try again."));
      }
    }, time ? 350 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [url, kind, time, version]);

  const quote = quoted?.time === time ? quoted.quote : null;
  const due = quote?.feeState === "due";
  const blocker = quote?.blocker;
  // Front Desk can ask for a waiver of all or part of the fee, never give one. The guest agrees to the rest first.
  const waiving = due && answer === "waiver";
  const share = /^\d{1,3}(\.\d{1,2})?$/.test(waivePercent.trim()) ? Number(waivePercent) : NaN;
  const shareValid = share > 0 && share <= 100;
  // Match the quote's decimal rounding at half-cent boundaries, e.g. ₱20.09 × 50%.
  const total = quote?.feeAmount ?? 0;
  const cents = Math.round(total * 100);
  const waived = shareValid ? Math.round(cents * Math.round(share * 100) / 10_000) : 0;
  const rest = (cents - waived) / 100;
  const approver = !waiving ? quote?.authority : quote?.authority === "owner" || quote?.managerWaiver == null || share > quote.managerWaiver ? "owner" : "manager";
  const ready = Boolean(quote && approver && !blocker && reason.trim().length >= 3 && (!due || answer)
    && (!waiving || (waiverReason.trim().length >= 3 && shareValid && (rest === 0 || restAgreed))));
  const direct = approver === "front_desk";
  const action = due && answer === "declined" ? "Record response" : direct ? `Approve ${title.toLowerCase()}` : approver ? `Send to ${stayTimeRole(approver)}` : "Send request";

  function changeTime(value: string) {
    if (value === time) return;
    setTime(value);
    setQuoted(null);
    setRestAgreed(false);
    setAnswer(null);
    setError("");
  }

  async function submit() {
    if (!quote || !ready || !reviewing || sending.current) return;
    const payload = {
      kind, time, guestAnswer: due ? answer : "none", quotedFee: quote.feeAmount ?? 0,
      reason: reason.trim(), waiverReason: waiving ? waiverReason.trim() : null, waivePercent: waiving ? share : null,
    };
    const signature = JSON.stringify(payload);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await hotelRequest<StayTimeResult>(url, { ...payload, idempotencyKey: retry.current.key });
      const at = clockLabel(time);
      const message = result.status === "approved"
        ? `${title} approved for ${at}.${result.charged ? ` ${pesoExact(result.feeAmount)} added to the bill.` : ""}`
        : result.status === "escalated" ? `${title} for ${at} sent to the ${stayTimeRole(result.authority)}.`
        : `Recorded that the guest declined the fee. ${early ? "Check-in" : "Checkout"} stays at ${clockLabel(quote.standardTime)}.`;
      onClose();
      await onDone(message);
    } catch (cause) {
      setError(userMessage(cause, "We couldn't confirm this. Try again with the same details."));
      // The room or the fee may have changed since the quote: show the latest one.
      setQuoted(null);
      setRestAgreed(false);
      setStep("edit");
      setAnswer(null);
      setVersion(value => value + 1);
    } finally {
      setBusy(false);
      sending.current = false;
    }
  }

  const fee = quote?.fee;
  const usable = quote && !blocker ? quote : null;
  const posting = !usable?.postToBill ? "Recorded only, not added to the bill."
    : early ? "Added to the bill only at early check-in." : "Added to the bill when the change is applied.";
  const feeText = !usable ? "" : due
    ? `${fee?.mode === "percent" ? `${fee.percent}% of the ${early ? "first" : "last"} night's rate of ${pesoExact(fee.nightlyRate)}, after any promotion. VAT and service charge are already included.`
      : fee?.mode === "per_hour" ? `${pesoExact(fee.unitAmount)} per started hour × ${fee.quantity}.` : "One flat fee."} ${posting}`
    : usable.feeState === "not_set" ? "The hotel has not set a fee rule. Nothing will be charged."
    : usable.feeState === "no_rate" ? "The fee could not be calculated without a saved nightly rate. Nothing will be charged."
    : "Nothing will be charged for this time.";
  const declined = due && answer === "declined";
  const fees = waiving ? rest : total;
  const review = reviewing && usable;
  const when = early ? "check-in" : "checkout";
  const changed = Boolean(time || reason || waiverReason || step !== "entry");
  return <Modal isOpen onClose={onClose} size={review ? "md" : "xl"} title={review ? "Review · " + title : title}
    description={[reservation.guest_name, reservation.confirmation_number].filter(Boolean).join(" · ")}
    className="stay-adjustment stay-time-dialog" unsaved={changed} closeOnEscape={!busy} closeOnOverlayClick={false} showCloseButton={!busy}
    footer={<div className="st-time-actions">
      {review
        ? <button className="btn btn-soft" type="button" onClick={() => setStep("edit")} disabled={busy}>Edit</button>
        : <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>}
      {review
        ? <button key="save" type="button" className="btn btn-accent" onClick={() => void submit()} disabled={busy || !ready}>{busy ? "Saving…" : action}</button>
        : <button key="review" type="button" className="btn btn-accent" onClick={() => setStep("review")} disabled={!ready}>Review {declined ? "response" : "request"} <ArrowRight size={16} aria-hidden="true"/></button>}
    </div>}>
    <div className="stay-adjustment-grid" data-editing={!review && !!base}>
      {!base && !error && <p role="status">Checking hotel times…</p>}
      {base && <div className="stay-adjustment-fields st-time-stack">
        {!review && !early && onExtraNights && <StayAdjustmentSwitch nights={false} dirty={changed} onSwitch={onExtraNights}/>}
        <div className="st-time-who">
          <strong><BedDouble size={17} aria-hidden/>{formatStayDate(base.date)} · {base.roomNumber ? `Room ${base.roomNumber}` : "Room not assigned"}</strong>
          {!review && <span>Front Desk limit · <b>{base.frontDeskMinutes
            ? `${early ? "From" : "Until"} ${limitClock(kind, base.standardTime, base.frontDeskMinutes)}`
            : "Manager review required"}</b></span>}
        </div>
        {!review && <>
          <label className="modal-field">{early ? "Arrival time" : "New checkout time"}
            <input type="time" autoFocus={step === "edit"} value={time} min={early ? undefined : base.standardTime} max={early ? base.standardTime : undefined} onChange={event => changeTime(event.target.value)} disabled={busy} required />
          </label>
          <TimeChoices standard={base.standardTime} early={early} time={time} onChoose={changeTime}/>
          {base.history.length > 0 && <details className="stay-adjustment-details"><summary><History size={17} aria-hidden/>Earlier requests</summary>
            <ul className="st-time-history">{base.history.map(item => <li key={item.id}>
              <div><b>{formatHotelDateTime(item.requestedFor)}</b>
                <strong>{statusLabel[item.status]}{item.decidedRole && " by " + stayTimeRole(item.decidedRole)}</strong></div>
              {item.status !== "declined" && <span>{feeOutcomeLabel[item.feeOutcome]}</span>}
              {item.feeAmount > 0 && <span>{pesoExact(item.feeAmount)}
                {item.waivedAmount > 0 && " · " + pesoExact(item.waivedAmount) + " waived"}
                {item.feeHeld ? " · Fee on hold for Manager" : item.charged ? " · On bill" : ""}
              </span>}
            </li>)}</ul>
          </details>}
        </>}
      </div>}
      <div className="stay-adjustment-result st-time-stack">
        {error && <ModalNote tone="bad" role="alert">{error}</ModalNote>}
        {base && <>
        <div className="stay-adjustment-change" role="status">
          <div><span>Normal {when}</span><strong>{clockLabel(base.standardTime)}</strong></div>
          <ArrowRight size={18} aria-hidden/>
          <div><span>{declined ? "Declined" : "Requested"}</span><strong>{time ? clockLabel(time) : "—"}</strong></div>
        </div>
        {!time && <p className="stay-adjustment-hint">Choose a time to check the room and fee.</p>}
        {usable && <div className="stay-extension-bill" aria-live="polite">
          <div><span>{declined ? "Declined fee" : "Quoted fee"}</span><span>{stayTimeLength(usable.minutes ?? 0)} {early ? "early" : "late"}</span></div>
          <strong>{due ? pesoExact(total) : "No fee"}</strong>
        </div>}
        {time && !quote && !error && <p role="status">Checking room and fee…</p>}
        {blocker && <ModalNote tone="bad" role="alert">{STAY_TIME_ERRORS[blocker] ?? "This time cannot be used. Choose another time."}</ModalNote>}
        {usable && (review ? <div className="st-time-stack" ref={focusReview} tabIndex={-1}>
          <ModalRows rows={[
            due && ["Guest response", declined ? "Declined the fee" : waiving ? "Requested waiver" : "Agreed to fee"],
            waiving && ["Waiver requested", `${share}% · ${pesoExact(waived / 100)}`],
            waiving && ["Waiver reason", waiverReason.trim()],
            waiving && ["Guest pays if approved", pesoExact(fees)],
            !declined && due && fees > 0 && ["Billing", posting],
            ["Reason", reason.trim()],
            !declined && !direct && ["Reviewer", stayTimeRole(approver)],
          ]}/>
          <ModalNote>{declined ? `No fee or time change. ${early ? "Check-in" : "Checkout"} stays at ${clockLabel(base.standardTime)}.`
            : direct ? "This applies the new time to the booking." : "The current time stays in effect until Front Desk applies the approval."}</ModalNote>
        </div> : <>
          {!declined && <><div className="stay-adjustment-status" role="status" data-warning={!direct}>
            <ShieldCheck size={18} aria-hidden/><strong>{direct ? "You can approve this" : `Needs ${stayTimeRole(approver)} approval`}</strong>
          </div>
            {due ? <details className="stay-adjustment-details">
              <summary>Rate details</summary><p>{feeText}</p>
            </details> : <p className="stay-adjustment-hint">{feeText}</p>}
          </>}
          {due && <ModalTiles legend="Guest response" value={answer ?? ""} onChange={value => { setAnswer(value as Answer); setRestAgreed(false); }}
            disabled={busy} columns={1} options={[
              { value: "agreed", label: "Guest agreed to the fee" },
              { value: "waiver", label: "Ask to waive the fee" },
              { value: "declined", label: "Guest declined the fee" },
            ]}/>}
          {waiving && <>
            <label className="modal-field">How much to waive (%)<input type="text" inputMode="decimal" value={waivePercent} onChange={event => { setWaivePercent(event.target.value); setRestAgreed(false); }} aria-invalid={!shareValid} required /></label>
            {!shareValid && <ModalNote tone="warn" role="alert">Enter a percentage from 0.01 to 100.</ModalNote>}
            {shareValid && rest > 0 && <label className="st-time-check"><input type="checkbox" checked={restAgreed} onChange={event => setRestAgreed(event.target.checked)} />Guest agreed to pay the remaining {pesoExact(rest)}</label>}
            <label className="modal-field">Why waive the fee?<input type="text" value={waiverReason} onChange={event => setWaiverReason(event.target.value)} maxLength={500} minLength={3} required /></label>
          </>}
          <label className="modal-field">Reason<textarea rows={2} value={reason} onChange={event => setReason(event.target.value)} placeholder="At least 3 characters" minLength={3} maxLength={500} disabled={busy} required /></label>
        </>)}
        </>}
        {error && !quote && <button type="button" className="btn btn-soft" onClick={() => { setError(""); setVersion(value => value + 1); }}>Try again</button>}
      </div>
    </div>
  </Modal>;
}

function focusReview(node: HTMLDivElement | null) {
  node?.focus();
}

/** Shortcuts are relative to the hotel's actual policy. Only the chosen time is quoted. */
function TimeChoices({ standard, early, time, onChoose }: {
  standard: string; early: boolean; time: string; onChoose: (value: string) => void;
}) {
  const [hour, minute] = standard.split(":").map(Number);
  const start = hour * 60 + minute;
  const choices = [30, 60, 90, 120, 180, 240, 300, 360].flatMap(length => {
    const at = start + (early ? -length : length);
    if (at < 0 || at >= 24 * 60) return [];
    const value = [Math.floor(at / 60), at % 60].map(part => String(part).padStart(2, "0")).join(":");
    return <button key={length} type="button" aria-pressed={value === time} onClick={() => onChoose(value)}>
      <span>{stayTimeLength(length)}</span>{" "}<strong>{clockLabel(value)}</strong>
    </button>;
  });
  return choices.length ? <div role="group" aria-label={early ? "Earlier arrival" : "Later checkout"} className="stay-time-choices">{choices}</div> : null;
}
