"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AlarmClock, AlertTriangle, ArrowRight, Check, ChevronDown, ReceiptText, X } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ModalNote, ModalRows, ModalTiles } from "@/components/ui/modal-parts";
import { useVisibleRefresh } from "@/hooks/use-visible-refresh";
import { userMessage } from "@/lib/errors";
import {
  OVERSTAY_ACTIONS, overstayActions, overstayStageLabel, stayTimeLabel, stayTimeLength,
  type Overstay, type OverstayAction, type StayTimeAttention, type StayTimeFee,
} from "@/lib/stay-time";
import { hotelRequest, useHotelResource } from "@/components/manager/hotel-operations-client";
import { fmtStamp, pesoExact } from "@/components/manager/manager-dashboard-shared";
import "../manager/stay-time-dialog.css";
import "./past-checkout-panel.css";

const endpoint = "/api/stay-time";

function roomLabel(item: Overstay | StayTimeFee) {
  return [item.roomNumber && "Room " + item.roomNumber, item.guestName || item.reference].filter(Boolean).join(" · ");
}

export function PastCheckoutPanel({ role, onOpen, refreshKey }: { role: string; onOpen?: (reservationId: string) => void; refreshKey?: number }) {
  const decides = role === "manager" || role === "owner";
  const allowed = decides || role === "front_desk";
  const { data, error, refresh } = useHotelResource<StayTimeAttention>(allowed ? endpoint : null);
  const [deciding, setDeciding] = useState<Overstay | null>(null);
  const [fee, setFee] = useState<{ item: StayTimeFee; action: "waive" | "charge" } | null>(null);
  const [message, setMessage] = useState("");
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  useVisibleRefresh(refresh, 60_000);
  const first = useRef(true);
  useEffect(() => { if (first.current) first.current = false; else void refresh(); }, [refreshKey, refresh]);

  const overstays = data?.overstays ?? [], fees = decides ? data?.fees ?? [] : [];
  const held = fees.filter(item => item.held), others = fees.filter(item => !item.held);
  const urgent = overstays.find(item => item.managerNeeded) ?? overstays.find(item => item.roomNeeded);
  const hasItems = overstays.length > 0 || fees.length > 0;
  if (!allowed || (!hasItems && !error && !message && !deciding && !fee)) return null;

  // A background refresh can change the fee or remove a guest while the review is open.
  const liveStay = deciding && overstays.find(item => item.reservationId === deciding.reservationId);
  const liveFee = fee && fees.find(item => item.decisionId === fee.item.decisionId);
  const done = (text: string) => { setDeciding(null); setFee(null); setMessage(text); void refresh(); };
  const booking = (item: Overstay | StayTimeFee) => onOpen && <button type="button" onClick={() => onOpen(item.reservationId)}
    aria-label={`View booking · ${item.guestName || item.reference}`}>View booking</button>;
  const feeRow = (item: StayTimeFee) => <li key={item.decisionId}>
    <div>
      <strong>{roomLabel(item)}</strong>
      <p>{stayTimeLabel(item.kind)} · {fmtStamp(item.requestedFor)}</p>
      <p><b>{pesoExact(item.amount)}</b> {item.charged ? "on the bill" : "not on the bill yet"}</p>
      {item.held && <p>Room was not ready{item.note && <> · {item.note}</>}</p>}
      {item.waiveLimit <= 0 && <p>Only the Owner can waive this fee.</p>}
    </div>
    <div className="pc-actions">
      {booking(item)}
      {item.held && (item.stayStatus === "checked_in" || item.stayStatus === "confirmed") && <button type="button" disabled={!!error}
        onClick={() => setFee({ item, action: "charge" })}>Keep the fee</button>}
      {item.waiveLimit > 0 && <button type="button" data-primary={item.held} disabled={!!error}
        onClick={() => setFee({ item, action: "waive" })}>Waive fee</button>}
    </div>
  </li>;

  return <section className="past-checkout" aria-label="Past checkout">
    {error && <div className="pc-message" role="alert">Past checkout alerts could not be refreshed.
      <button type="button" onClick={() => void refresh()}>Try again</button>
    </div>}
    {message && <div className="pc-message" role="status"><Check size={17} aria-hidden="true"/>{message}
      <button type="button" aria-label="Dismiss confirmation" onClick={() => setMessage("")}><X size={17}/></button>
    </div>}
    {hasItems && <div className="pc-panel">
      <button type="button" className="pc-trigger" aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded(value => !value)}>
        {overstays.length ? <AlarmClock size={18} aria-hidden="true"/> : <ReceiptText size={18} aria-hidden="true"/>}
        <strong>{overstays.length ? `Past checkout · ${overstays.length}` : "Stay fees"}</strong>
        {urgent && <span className="pc-flag"><AlertTriangle size={15} aria-hidden="true"/>
          {urgent.roomNumber && `Room ${urgent.roomNumber} · `}{urgent.managerNeeded ? "Manager needed" : "Room needed"}</span>}
        {held.length > 0 && <span className="pc-flag">Fees on hold · {held.length}</span>}
        {!held.length && !overstays.length && <span>{others.length}</span>}
        <ChevronDown size={18} aria-hidden="true"/>
      </button>
      <div id={listId} hidden={!expanded}>
        {overstays.length > 0 && <ul>{overstays.map(item => <li key={item.reservationId}>
          <div>
            <div className="pc-identity"><strong>{roomLabel(item)}</strong>
              {item.stage !== "past_checkout" && (!item.decision || item.managerNeeded) && <span className="pc-flag">{overstayStageLabel[item.stage]}</span>}
              {item.waiting && <span className="pc-info">Change pending</span>}
            </div>
            <p>{stayTimeLength(item.minutes)} past {fmtStamp(item.dueAt)}</p>
            {item.nextGuest ? <p className="pc-conflict">{item.nextGuest} needs this room today.</p>
              : item.roomNeeded && <p className="pc-conflict">This room type is full tonight.</p>}
            {item.decision && <p><b>{overstayActions[item.decision.action].label}</b>
              {item.decision.checkAgainAt && ` · ${fmtStamp(item.decision.checkAgainAt)}`} · {item.decision.by}<br/>{item.decision.note}</p>}
          </div>
          <div className="pc-actions">
            {booking(item)}
            {decides && <button type="button" data-primary={item.managerNeeded} disabled={!!error}
              onClick={() => setDeciding(item)} aria-label={`${item.decision ? "Update decision" : "Decide"} · ${item.guestName || item.reference}`}>{item.decision ? "Update decision" : "Decide"}</button>}
          </div>
        </li>)}</ul>}
        {held.length > 0 && <><h2>Fees on hold</h2><ul>{held.map(feeRow)}</ul></>}
        {others.length > 0 && (overstays.length || held.length
          ? <details><summary>Other stay fees · {others.length}</summary><ul>{others.map(feeRow)}</ul></details>
          : <ul>{others.map(feeRow)}</ul>)}
      </div>
    </div>}
    {deciding && decides && <DecideDialog item={deciding} onClose={() => setDeciding(null)} onDone={done}
      stale={!!error || !liveStay || liveStay.dueAt !== deciding.dueAt || liveStay.decision?.at !== deciding.decision?.at ||
        liveStay.roomNumber !== deciding.roomNumber || liveStay.nextGuest !== deciding.nextGuest || liveStay.roomNeeded !== deciding.roomNeeded ||
        liveStay.waiting !== deciding.waiting || liveStay.guestName !== deciding.guestName}/>}
    {fee && decides && <FeeDialog {...fee} onClose={() => setFee(null)} onDone={done}
      stale={!!error || !liveFee || liveFee.amount !== fee.item.amount || liveFee.waiveLimit !== fee.item.waiveLimit ||
        liveFee.held !== fee.item.held || liveFee.charged !== fee.item.charged || liveFee.stayStatus !== fee.item.stayStatus ||
        liveFee.note !== fee.item.note || liveFee.guestName !== fee.item.guestName || liveFee.roomNumber !== fee.item.roomNumber}/>}
  </section>;
}

function focusReview(node: HTMLDivElement | null) {
  node?.focus();
}

function focusEdit(node: HTMLFieldSetElement | null) {
  node?.querySelector<HTMLElement>("input:not([type=radio]), input:checked, textarea")?.focus();
}

type DialogProps = { stale: boolean; onClose: () => void; onDone: (message: string) => void };

function DecisionForm({ title, description, body, ready, action, success, onClose, onDone, review, children, stale }: DialogProps & {
  title: string; description: string; body: Record<string, unknown>; ready: boolean; action: string; success: string;
  review: ReactNode; children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState<"entry" | "review" | "edit">("entry");
  const reviewing = step === "review";
  const sending = useRef(false);
  const retry = useRef<{ signature: string; key: string } | null>(null);
  async function submit() {
    if (!ready || !reviewing || sending.current || stale) return;
    const signature = JSON.stringify(body);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      await hotelRequest(endpoint, { ...body, idempotencyKey: retry.current.key });
      onDone(success);
    } catch (cause) {
      setError(userMessage(cause, "We couldn't confirm this. Try again with the same details."));
      sending.current = false;
      setBusy(false);
    }
  }
  return <Modal isOpen onClose={onClose} title={title} description={description} size="md"
    className="stay-time-dialog" unsaved={step !== "entry"} closeOnEscape={!busy} closeOnOverlayClick={false} showCloseButton={!busy}
    footer={<div className="st-time-actions">
      {reviewing && !stale
        ? <button type="button" className="btn btn-soft" onClick={() => { setStep("edit"); setError(""); }} disabled={busy}>Edit</button>
        : <ModalCloseButton disabled={busy}>{stale ? "Close" : "Cancel"}</ModalCloseButton>}
      {!stale && (reviewing
        ? <button key="save" type="button" className="btn btn-accent" onClick={() => void submit()} disabled={!ready || busy}>{busy ? "Saving…" : action}</button>
        : <button key="review" type="button" className="btn btn-accent" onClick={() => setStep("review")} disabled={!ready}>Review <ArrowRight size={17} aria-hidden="true"/></button>)}
    </div>}>
    <div className="st-time-stack">
      {stale ? <ModalNote tone="bad" role="alert">This record changed or could not be refreshed. Close and check the latest details.</ModalNote>
        : error && <ModalNote tone="bad" role="alert">{error}</ModalNote>}
      {reviewing ? <div className="st-time-stack" ref={focusReview} tabIndex={-1}>{review}</div>
        : <fieldset className="st-time-stack" disabled={stale} ref={step === "edit" ? focusEdit : undefined}>{children}</fieldset>}
    </div>
  </Modal>;
}

function DecideDialog({ item, ...props }: DialogProps & { item: Overstay }) {
  const [action, setAction] = useState<OverstayAction | null>(null);
  const [opened] = useState(() => Date.now());
  const [wait, setWait] = useState(30);
  const [note, setNote] = useState("");
  const later = (minutes: number) => new Date(opened + minutes * 60_000).toISOString();
  return <DecisionForm {...props} title="Past checkout" description={roomLabel(item) + " · Due " + fmtStamp(item.dueAt)}
    body={{ type: "overstay", reservationId: item.reservationId, dueAt: item.dueAt, action, checkAgainAt: action === "check_again" ? later(wait) : null, note: note.trim() }}
    review={action && <>
      <ModalRows rows={[
        ["Decision", overstayActions[action].label],
        action === "check_again" && ["Check again", fmtStamp(later(wait))],
        ["Note for Front Desk", note.trim()],
      ]}/>
      <ModalNote title="The booking stays unchanged">{overstayActions[action].next}</ModalNote>
    </>}
    ready={action !== null && note.trim().length >= 3} action="Save decision" success="Decision saved. The booking stays unchanged.">
    {item.roomNeeded && <ModalNote tone="warn">{item.nextGuest ? `${item.nextGuest} needs this room today.` : "This room type is full tonight."}</ModalNote>}
    {item.waiting && <ModalNote>A checkout change is already pending.</ModalNote>}
    <ModalTiles legend="What should happen?" value={action ?? ""} onChange={choice => setAction(choice as OverstayAction)}
      options={OVERSTAY_ACTIONS.map(value => ({ value, label: overstayActions[value].label }))}/>
    {action === "check_again" && <label className="modal-field">When?<select value={wait} onChange={event => setWait(Number(event.target.value))}>
      {[15, 30, 45, 60, 120].map(minutes => <option key={minutes} value={minutes}>In {stayTimeLength(minutes)}, {fmtStamp(later(minutes))}</option>)}
    </select></label>}
    <label className="modal-field">Note<textarea rows={2} placeholder="Instructions for Front Desk" value={note} onChange={event => setNote(event.target.value)} minLength={3} maxLength={500} required /></label>
  </DecisionForm>;
}

function FeeDialog({ item, action, ...props }: DialogProps & { item: StayTimeFee; action: "waive" | "charge" }) {
  const waiving = action === "waive";
  const [amount, setAmount] = useState(String(item.waiveLimit));
  const [cause, setCause] = useState<"goodwill" | "hotel" | null>(item.held ? "hotel" : null);
  const [reason, setReason] = useState("");
  const value = /^\d{1,8}(\.\d{1,2})?$/.test(amount.trim()) ? Number(amount) : NaN;
  const valid = value > 0 && value <= item.waiveLimit;
  const guestPays = waiving && !valid ? "—" : pesoExact(waiving ? item.amount - value : item.amount);
  const posted = item.charged && waiving && <ModalNote>The original charge stays on the bill. A waiver adds a separate credit. No refund is sent.</ModalNote>;
  return <DecisionForm {...props} title={waiving ? "Waive fee" : "Keep the fee"} description={roomLabel(item) + " · " + stayTimeLabel(item.kind)}
    body={{ type: "fee", decisionId: item.decisionId, action, amount: waiving ? value : null, cause: waiving ? cause : null, reason: reason.trim() }}
    review={<>
      <ModalRows rows={[
        waiving && ["Current fee", pesoExact(item.amount)],
        waiving && ["Waiver", "−" + pesoExact(value)],
        ["Guest pays", guestPays],
        waiving && ["Cause", cause === "hotel" ? "Caused by the hotel" : "Goodwill"],
        ["Reason", reason.trim()],
      ]}/>
      {posted}
      {item.held && <ModalNote>{waiving && value === item.amount ? "This clears the hold. No fee will be charged."
        : item.stayStatus === "checked_in" ? "This releases the hold and adds the remaining fee to the bill."
        : item.stayStatus === "confirmed" ? "The remaining fee applies only if the guest checks in early."
        : "This releases the hold. No new charge will be added."}</ModalNote>}
    </>}
    ready={reason.trim().length >= 3 && (!waiving || (valid && cause !== null))} action={waiving ? `Waive ${valid ? pesoExact(value) : "fee"}` : "Keep the fee"}
    success={waiving ? `${pesoExact(value)} waived for ${item.guestName ?? "the guest"}.` : `The fee for ${item.guestName ?? "the guest"} is kept.`}>
    <div className="st-time-compare" role="status">
      {waiving && <><div><span>Current fee</span><strong>{pesoExact(item.amount)}</strong></div>
        <ArrowRight size={17} aria-hidden="true"/></>}
      <div><span>Guest pays</span><strong>{guestPays}</strong></div>
    </div>
    {item.held && item.note && <ModalNote title="Room was not ready">{item.note}</ModalNote>}
    {waiving && <>
      <label className="modal-field">Amount to waive (PHP)<input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} aria-invalid={!valid} aria-describedby="waive-help" /></label>
      <small id="waive-help" className="st-time-hint" role={valid ? undefined : "alert"}>Enter an amount up to {pesoExact(item.waiveLimit)}.</small>
      <ModalTiles legend="Why is it waived?" value={cause ?? ""} onChange={next => setCause(next as "hotel" | "goodwill")}
        options={[{ value: "goodwill", label: "Goodwill" }, { value: "hotel", label: "Caused by the hotel" }]}/>
      {posted}
    </>}
    <label className="modal-field">Reason<textarea rows={2} value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={500} required /></label>
  </DecisionForm>;
}
