"use client";
// Early check-in (before arrival) and late checkout (in house): same-day time changes, not extra nights.
// The server quote decides the normal time, the fee, who may approve and whether the room is free.
// This form only shows it, records the guest's answer, and sends the choice back to be checked again.
import { useEffect, useRef, useState } from "react";
import { Check, Send } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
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
  return <Modal isOpen onClose={busy ? () => {} : onClose} title={title}
    description={early ? "Let the guest into the room before the normal check-in time." : "Let the guest keep the room after the normal checkout time. For extra nights, use Extend stay."}
    size="lg" headerVariant="branded" className="stay-extension-dialog stay-time-dialog" footer={<div className="arrival-footer">
      <button type="button" className="btn btn-accent" onClick={() => void submit()} disabled={busy || !ready}>
        {direct ? <Check size={15} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />} {busy ? "Saving…" : action}
      </button>
    </div>}>
    {error && <p className="arrival-error" role="alert">{error}</p>}
    {!base && !error && <p role="status">Checking the hotel times…</p>}
    {base && <>
      <dl className="arrival-facts">
        <div><dt>Normal {early ? "check-in" : "checkout"}</dt><dd>{clockLabel(base.standardTime)}, {formatStayDate(base.date)}</dd></div>
        <div><dt>Room</dt><dd>{base.roomNumber ?? "Not assigned"}</dd></div>
        <div><dt>Front Desk can approve</dt><dd>{base.frontDeskMinutes === null ? "Not set, so it goes to a Manager"
          : base.frontDeskMinutes === 0 ? "None, so it goes to a Manager"
          : `${early ? "From" : "Until"} ${limitClock(kind, base.standardTime, base.frontDeskMinutes)}`}</dd></div>
      </dl>
      <label className="arrival-field">{early ? "Arrival time" : "New checkout time"}
        <input type="time" value={time} min={early ? undefined : base.standardTime} max={early ? base.standardTime : undefined} onChange={event => changeTime(event.target.value)} disabled={busy} required />
      </label>
      {time && !quote && !error && <p role="status">Checking the room and fee…</p>}
      {blocker && <p className="arrival-error" role="alert">{STAY_TIME_ERRORS[blocker] ?? "This time cannot be used. Choose another time."}</p>}
      {quote && !blocker && <>
        <p className="arrival-summary" role="status">
          <span>{stayTimeLength(quote.minutes ?? 0)} {early ? "early" : "late"}. The room is available.</span>
          <span className={`arrival-chip${direct ? " ok" : " warn"}`}>{approver === "front_desk" ? "Within your limit" : `Needs ${stayTimeRole(approver)} approval`}</span>
        </p>
        {quote.feeState === "not_set" && <p className="arrival-notice warn">The hotel has not set a fee rule for this. Nothing will be charged.</p>}
        {quote.feeState === "no_rate" && <p className="arrival-notice warn">The fee could not be calculated because this booking has no saved nightly rate. Nothing will be charged, and a Manager must review it.</p>}
        {quote.feeState === "not_due" && <p className="arrival-notice">No fee for this time.</p>}
        {due && <fieldset className="stay-time-fee" disabled={busy}>
          <legend>Tell the guest: {fee?.name ?? title} is {pesoExact(quote.feeAmount)}</legend>
          <p>{fee?.mode === "percent" ? `${fee.percent}% of the ${early ? "first" : "last"} night's rate of ${pesoExact(fee.nightlyRate)}, after any promotion. VAT and service charge are already included.`
            : fee?.mode === "per_hour" ? `${pesoExact(fee.unitAmount)} for each hour or part of an hour, ${fee.quantity} ${fee.quantity === 1 ? "hour" : "hours"}.` : "One flat fee."}
            {" "}{quote.postToBill ? early ? "It goes on the bill when the guest checks in early." : "It goes on the bill when approved." : "It is recorded only. It is not added to the bill."}</p>
          {([["agreed", "Guest agreed to the fee"], ["waiver", "Ask to waive the fee"], ["declined", "Guest declined the fee"]] as [Answer, string][]).map(([value, text]) =>
            <label key={value}><input type="radio" name="stay-time-answer" checked={answer === value} onChange={() => setAnswer(value)} />{text}</label>)}
          {waiving && <>
            <label className="arrival-field">How much to waive (%)<input inputMode="decimal" value={waivePercent} onChange={event => { setWaivePercent(event.target.value); setRestAgreed(false); }} aria-invalid={!shareValid} required /></label>
            {shareValid && rest > 0 && <label><input type="checkbox" checked={restAgreed} onChange={event => setRestAgreed(event.target.checked)} />Guest agreed to pay the remaining {pesoExact(rest)}</label>}
            <label className="arrival-field">Why waive the fee?<input value={waiverReason} onChange={event => setWaiverReason(event.target.value)} maxLength={500} required /></label>
          </>}
        </fieldset>}
        <label className="arrival-field">Reason<textarea rows={2} value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={500} disabled={busy} required /></label>
      </>}
      {base.history.length > 0 && <section aria-label="Earlier requests"><h3>Earlier requests</h3>
        <ul className="stay-time-history">{base.history.map(item => <li key={item.id}>
          <b>{formatHotelDateTime(item.requestedFor)}</b> · {statusLabel[item.status]}{item.decidedRole ? ` by ${stayTimeRole(item.decidedRole)}` : ""}
          {item.status !== "declined" && ` · ${feeOutcomeLabel[item.feeOutcome]}`}{item.feeAmount > 0 && ` (${pesoExact(item.feeAmount)}${Number(item.waivedAmount) > 0 ? `, ${pesoExact(item.waivedAmount)} waived` : ""}${item.feeHeld ? ", waiting for a Manager" : item.charged ? ", on the bill" : ""})`}
        </li>)}</ul></section>}
    </>}
    {!base && error && <button type="button" className="btn btn-soft" onClick={() => { setError(""); setVersion(value => value + 1); }}>Try again</button>}
  </Modal>;
}
