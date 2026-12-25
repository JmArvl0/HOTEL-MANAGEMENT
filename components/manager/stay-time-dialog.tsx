"use client";
// Early check-in (before arrival) and late checkout (in house): same-day time changes, not extra nights.
// The server quote decides the normal time, the fee, who may approve and whether the room is free.
// This form only shows it, records the guest's answer, and sends the choice back to be checked again.
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { ModalNote, ModalRows } from "@/components/ui/modal-parts";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import {
  clockLabel, feeOutcomeLabel, limitClock, stayTimeLabel, stayTimeLength, stayTimeRole,
  STAY_TIME_ERRORS, type StayTimeKind, type StayTimeQuote, type StayTimeResult,
} from "@/lib/stay-time";
import type { RecordItem } from "@/lib/types";
import { hotelRequest } from "./hotel-operations-client";
import { pesoExact } from "./manager-dashboard-shared";

type Answer = "agreed" | "waiver" | "declined";
const statusLabel = { approved: "Approved", escalated: "Waiting for review", rejected: "Not approved", declined: "Guest declined the fee", superseded: "Replaced by a later request" };

export default function StayTimeDialog({ reservation, kind, onClose, onDone }: {
  reservation: RecordItem;
  kind: StayTimeKind;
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
  const total = quote?.feeAmount ?? 0, rest = shareValid ? total - Math.round(total * share) / 100 : total;
  const approver = !waiving ? quote?.authority : quote?.authority === "owner" || quote?.managerWaiver == null || share > quote.managerWaiver ? "owner" : "manager";
  const ready = Boolean(quote && !blocker && reason.trim().length >= 3 && (!due || answer)
    && (!waiving || (waiverReason.trim().length >= 3 && shareValid && (rest === 0 || restAgreed))));
  const direct = approver === "front_desk";
  const action = due && answer === "declined" ? "Record that the guest declined" : direct ? `Approve ${title.toLowerCase()}` : approver ? `Send to ${stayTimeRole(approver)}` : "Send request";

  function changeTime(value: string) {
    setTime(value);
    setAnswer(null);
    setError("");
  }

  async function submit() {
    if (!quote || !ready || busy) return;
    const payload = {
      kind, time, guestAnswer: due ? answer : "none", quotedFee: quote.feeAmount ?? 0,
      reason: reason.trim(), waiverReason: waiving ? waiverReason.trim() : null, waivePercent: waiving ? share : null,
    };
    const signature = JSON.stringify(payload);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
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
      setAnswer(null);
      setVersion(value => value + 1);
    } finally {
      setBusy(false);
    }
  }

  const fee = quote?.fee;
  const usable = quote && !blocker ? quote : null;
  const feeText = !usable ? "" : due
    ? `${fee?.mode === "percent" ? `${fee.percent}% of the ${early ? "first" : "last"} night's rate of ${pesoExact(fee.nightlyRate)}, after any promotion. VAT and service charge are already included.`
      : fee?.mode === "per_hour" ? `${pesoExact(fee.unitAmount)} for each hour or part of an hour, ${fee.quantity} ${fee.quantity === 1 ? "hour" : "hours"}.` : "One flat fee."} ${
      usable.postToBill ? early ? "It goes on the bill when the guest checks in early." : "It goes on the bill when approved." : "It is recorded only. It is not added to the bill."}`
    : usable.feeState === "not_set" ? "The hotel has not set a fee rule for this. Nothing will be charged."
    : usable.feeState === "no_rate" ? "The fee could not be calculated because this booking has no saved nightly rate. Nothing will be charged, and a Manager must review it."
    : "Nothing will be charged for this time.";
  return <Modal isOpen onClose={busy ? () => {} : onClose} title={title}
    description={early ? "Let the guest into the room before the normal check-in time." : "Let the guest keep the room longer on the same day. For extra nights, use Extend stay."}
    className="stay-time-dialog" aside={<div className="modal-stack">
      {!base ? <p role="status">{error ? "The hotel times could not be checked." : "Checking the hotel times…"}</p> : <>
        <h3>{usable ? `${stayTimeLength(usable.minutes ?? 0)} ${early ? "early" : "late"}, ${early ? "from" : "until"} ${clockLabel(time)}` : `Normal ${early ? "check-in" : "checkout"}`}</h3>
        <p className="modal-aside-value">{usable ? due ? pesoExact(usable.feeAmount) : "No fee" : clockLabel(base.standardTime)}</p>
        <p>{usable ? feeText : <>{formatStayDate(base.date)}, {base.roomNumber ? `Room ${base.roomNumber}` : "no room yet"}</>}</p>
        <ModalRows rows={[
          usable && [`Normal ${early ? "check-in" : "checkout"}`, `${clockLabel(base.standardTime)}, ${formatStayDate(base.date)}`],
          usable && ["Room", base.roomNumber ?? "Not assigned"],
          ["You can approve", base.frontDeskMinutes === null ? "Not set, so it goes to a Manager"
            : base.frontDeskMinutes === 0 ? "None, so it goes to a Manager"
            : `${early ? "From" : "Until"} ${limitClock(kind, base.standardTime, base.frontDeskMinutes)}`],
        ]} />
      </>}
    </div>} footer={<div className="prompt-actions">
      <button type="button" className="btn btn-soft" onClick={onClose} disabled={busy}>Cancel</button>
      <button type="button" className="btn btn-accent" onClick={() => void submit()} disabled={busy || !ready}>{busy ? "Saving…" : action}</button>
    </div>}>
    <div className="modal-stack">
      {error && <ModalNote tone="bad" role="alert">{error}</ModalNote>}
      {base && <>
        <label className="modal-field">{early ? "Arrival time" : "New checkout time"}
          <input type="time" value={time} min={early ? undefined : base.standardTime} max={early ? base.standardTime : undefined} onChange={event => changeTime(event.target.value)} disabled={busy} required />
        </label>
        {time && !quote && !error && <p role="status">Checking the room and fee…</p>}
        {blocker && <ModalNote tone="bad" role="alert">{STAY_TIME_ERRORS[blocker] ?? "This time cannot be used. Choose another time."}</ModalNote>}
        {usable && <ModalNote title={direct ? "You can approve this" : `Needs ${stayTimeRole(approver)} approval`} tone={direct ? "ok" : "warn"} role="status">The room is available.</ModalNote>}
        {usable && <>
          {due && <fieldset className="stay-time-fee" disabled={busy}>
            <legend>What did the guest say about the {pesoExact(usable.feeAmount)} fee?</legend>
            {([["agreed", "Guest agreed to the fee"], ["waiver", "Ask to waive the fee"], ["declined", "Guest declined the fee"]] as [Answer, string][]).map(([value, text]) =>
              <label key={value}><input type="radio" name="stay-time-answer" checked={answer === value} onChange={() => setAnswer(value)} />{text}</label>)}
            {waiving && <>
              <label className="modal-field">How much to waive (%)<input type="text" inputMode="decimal" value={waivePercent} onChange={event => { setWaivePercent(event.target.value); setRestAgreed(false); }} aria-invalid={!shareValid} required /></label>
              {shareValid && rest > 0 && <label><input type="checkbox" checked={restAgreed} onChange={event => setRestAgreed(event.target.checked)} />Guest agreed to pay the remaining {pesoExact(rest)}</label>}
              <label className="modal-field">Why waive the fee?<input type="text" value={waiverReason} onChange={event => setWaiverReason(event.target.value)} maxLength={500} required /></label>
            </>}
          </fieldset>}
          <label className="modal-field">Reason<textarea rows={2} value={reason} onChange={event => setReason(event.target.value)} placeholder="Example: Late flight" minLength={3} maxLength={500} disabled={busy} required /></label>
        </>}
        {base.history.length > 0 && <details className="modal-more"><summary>Earlier requests ({base.history.length})</summary>
          <ul className="stay-time-history">{base.history.map(item => <li key={item.id}>
            <b>{formatHotelDateTime(item.requestedFor)}</b> · {statusLabel[item.status]}{item.decidedRole ? ` by ${stayTimeRole(item.decidedRole)}` : ""}
            {item.status !== "declined" && ` · ${feeOutcomeLabel[item.feeOutcome]}`}{item.feeAmount > 0 && ` (${pesoExact(item.feeAmount)}${Number(item.waivedAmount) > 0 ? `, ${pesoExact(item.waivedAmount)} waived` : ""}${item.feeHeld ? ", waiting for a Manager" : item.charged ? ", on the bill" : ""})`}
          </li>)}</ul></details>}
      </>}
      {!base && error && <button type="button" className="btn btn-soft" onClick={() => { setError(""); setVersion(value => value + 1); }}>Try again</button>}
    </div>
  </Modal>;
}
