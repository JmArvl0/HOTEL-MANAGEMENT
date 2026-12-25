"use client";
// Guests past checkout, for Front Desk, Managers and the Owner. The database decides who is on the list and how
// urgent each one is. The panel is empty, and hidden, until the Owner sets the alert times.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlarmClock } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { SideRoom, SideSlip } from "@/components/ui/modal-parts";
import { useVisibleRefresh } from "@/hooks/use-visible-refresh";
import { userMessage } from "@/lib/errors";
import {
  OVERSTAY_ACTIONS, overstayActions, overstayStageLabel, stayTimeLabel, stayTimeLength,
  type Overstay, type OverstayAction, type StayTimeAttention, type StayTimeFee,
} from "@/lib/stay-time";
import { hotelRequest, useHotelResource } from "@/components/manager/hotel-operations-client";
import { fmtStamp, pesoExact } from "@/components/manager/manager-dashboard-shared";
import "./past-checkout-panel.css";

const endpoint = "/api/stay-time";
const refreshEvery = 60_000;

export function PastCheckoutPanel({ role, onOpen, refreshKey }: { role: string; onOpen?: (reservationId: string) => void; refreshKey?: number }) {
  const { data, error, refresh } = useHotelResource<StayTimeAttention>(endpoint);
  const [deciding, setDeciding] = useState<Overstay | null>(null);
  const [fee, setFee] = useState<{ item: StayTimeFee; action: "waive" | "charge" } | null>(null);
  const [message, setMessage] = useState("");
  useVisibleRefresh(refresh, refreshEvery);
  const first = useRef(true);
  useEffect(() => { if (first.current) first.current = false; else void refresh(); }, [refreshKey, refresh]);

  const overstays = data?.overstays ?? [], fees = data?.fees ?? [];
  const held = fees.filter(item => item.held), others = fees.filter(item => !item.held);
  const decides = role === "manager" || role === "owner";
  if (!error && !message && !overstays.length && !fees.length) return null;
  const done = (text: string) => { setDeciding(null); setFee(null); setMessage(text); void refresh(); };
  const open = (id: string, name: string | null) => onOpen && <button type="button" className="btn btn-soft" onClick={() => onOpen(id)} aria-label={`View booking · ${name ?? "Guest"}`}>View booking</button>;
  const feeRow = (item: StayTimeFee) => <li key={item.decisionId}>
    <div>
      <b>{item.guestName ?? "Guest"}</b>{item.roomNumber && ` · Room ${item.roomNumber}`}
      {item.held && <span className="arrival-chip warn">Fee waiting</span>}
      <p>{stayTimeLabel(item.kind)}, {fmtStamp(item.requestedFor)}. {pesoExact(item.amount)} {item.charged ? "on the bill" : "not on the bill yet"}.</p>
      {item.held && <p>Front Desk says the room was not ready: {item.note}</p>}
      {item.waiveLimit <= 0 && <p>Only the Owner can waive this fee.</p>}
    </div>
    <div className="past-checkout-actions">
      {open(item.reservationId, item.guestName)}
      {item.held && item.stayStatus !== "checked_out" && <button type="button" className="btn btn-soft" onClick={() => setFee({ item, action: "charge" })}>Keep the fee</button>}
      {item.waiveLimit > 0 && <button type="button" className={`btn ${item.held ? "btn-accent" : "btn-soft"}`} onClick={() => setFee({ item, action: "waive" })}>Waive fee</button>}
    </div>
  </li>;

  return <section className="past-checkout" aria-label="Past checkout">
    {error && <p className="past-checkout-error" role="alert">Past checkout alerts could not be refreshed. <button type="button" className="btn btn-soft" onClick={() => void refresh()}>Try again</button></p>}
    <p role="status" className={message ? undefined : "sr-only"}>{message}</p>
    {overstays.length > 0 && <>
      <h2><AlarmClock size={17} aria-hidden="true" />Past checkout ({overstays.length})</h2>
      <ul>{overstays.map(item => <li key={item.reservationId} data-stage={item.stage}>
        <div>
          <b>{item.guestName ?? "Guest"}</b>{item.roomNumber && ` · Room ${item.roomNumber}`}
          <span className={`arrival-chip${item.stage === "past_checkout" ? "" : " warn"}`}>{overstayStageLabel[item.stage]}</span>
          {item.waiting && <span className="arrival-chip">Waiting for approval</span>}
          <p>{stayTimeLength(item.minutes)} past {fmtStamp(item.dueAt)}.{" "}
            {item.nextGuest ? <strong>{item.nextGuest} needs this room today.</strong> : item.roomNeeded && <strong>This room type is full tonight.</strong>}</p>
          {item.decision && <p>{item.decision.by}: {overstayActions[item.decision.action].label}{item.decision.checkAgainAt && ` (${fmtStamp(item.decision.checkAgainAt)})`}. {item.decision.note}</p>}
        </div>
        <div className="past-checkout-actions">
          {open(item.reservationId, item.guestName)}
          {decides && <button type="button" className={`btn ${item.managerNeeded ? "btn-accent" : "btn-soft"}`} onClick={() => setDeciding(item)} aria-label={`Decide · ${item.guestName ?? "Guest"}`}>Decide</button>}
        </div>
      </li>)}</ul>
    </>}
    {held.length > 0 && <><h2>Fees to decide ({held.length})</h2><ul>{held.map(feeRow)}</ul></>}
    {others.length > 0 && <details><summary>Early check-in and late checkout fees ({others.length})</summary><ul>{others.map(feeRow)}</ul></details>}
    {deciding && <DecideDialog item={deciding} onClose={() => setDeciding(null)} onDone={done} />}
    {fee && <FeeDialog {...fee} onClose={() => setFee(null)} onDone={done} />}
  </section>;
}

function DecisionForm({ title, description, body, ready, action, success, onClose, onDone, aside, children }: {
  title: string; description: string; body: Record<string, unknown>; ready: boolean; action: string; success: string;
  onClose: () => void; onDone: (message: string) => void; aside: ReactNode; children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The same details keep the same key, so trying again cannot save twice.
  const retry = useRef<{ signature: string; key: string } | null>(null);
  async function submit() {
    if (!ready || busy) return;
    const signature = JSON.stringify(body);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      await hotelRequest(endpoint, { ...body, idempotencyKey: retry.current.key });
      onDone(success);
    } catch (cause) {
      setError(userMessage(cause, "We couldn't confirm this. Try again with the same details."));
      setBusy(false);
    }
  }
  return <Modal isOpen onClose={busy ? () => {} : onClose} title={title} description={description} size="md" className="stay-extension-dialog stay-time-dialog" aside={aside}
    footer={<div className="arrival-footer"><button type="button" className="btn btn-accent" onClick={() => void submit()} disabled={!ready || busy}>{busy ? "Saving…" : action}</button></div>}>
    {error && <p className="arrival-error" role="alert">{error}</p>}
    <fieldset className="past-checkout-form" disabled={busy}>{children}</fieldset>
  </Modal>;
}

function DecideDialog({ item, onClose, onDone }: { item: Overstay; onClose: () => void; onDone: (message: string) => void }) {
  const [action, setAction] = useState<OverstayAction | null>(null);
  const [opened] = useState(() => Date.now());
  const [wait, setWait] = useState(30);
  const [note, setNote] = useState("");
  const later = (minutes: number) => new Date(opened + minutes * 60_000).toISOString();
  return <DecisionForm title="Past checkout" description={`${item.guestName ?? "Guest"}${item.roomNumber ? `, Room ${item.roomNumber}` : ""}. Due out ${fmtStamp(item.dueAt)}.`}
    body={{ type: "overstay", reservationId: item.reservationId, dueAt: item.dueAt, action, checkAgainAt: action === "check_again" ? later(wait) : null, note: note.trim() }}
    aside={<>
      <h3>The room after this</h3>
      <SideRoom top="Room" room={item.roomNumber} line={item.guestName ?? "Guest"} status={action ? overstayActions[action].label : "Nothing chosen yet"} tone={action ? "warn" : undefined} />
      {action === "check_again" && <p>Comes back {fmtStamp(later(wait))}.</p>}
      {action && <p role="status">{overstayActions[action].next}</p>}
    </>}
    ready={action !== null && note.trim().length >= 3} action="Save decision" success="Decision saved. The guest stays on the list until they check out or get a new time." onClose={onClose} onDone={onDone}>
    <fieldset className="stay-time-fee">
      <legend>What should happen?</legend>
      {OVERSTAY_ACTIONS.map(value => <label key={value}><input type="radio" name="overstay-action" checked={action === value} onChange={() => setAction(value)} />{overstayActions[value].label}</label>)}
      {action === "check_again" && <label className="arrival-field">When?<select value={wait} onChange={event => setWait(Number(event.target.value))}>
        {[15, 30, 45, 60, 120].map(minutes => <option key={minutes} value={minutes}>In {stayTimeLength(minutes)}, {fmtStamp(later(minutes))}</option>)}
      </select></label>}
    </fieldset>
    <label className="arrival-field">Note<textarea rows={2} value={note} onChange={event => setNote(event.target.value)} maxLength={500} required /></label>
  </DecisionForm>;
}

function FeeDialog({ item, action, onClose, onDone }: { item: StayTimeFee; action: "waive" | "charge"; onClose: () => void; onDone: (message: string) => void }) {
  const waiving = action === "waive";
  const [amount, setAmount] = useState(String(item.waiveLimit));
  const [cause, setCause] = useState<"goodwill" | "hotel" | null>(item.held ? "hotel" : null);
  const [reason, setReason] = useState("");
  const value = /^\d{1,8}(\.\d{1,2})?$/.test(amount.trim()) ? Number(amount) : NaN;
  const valid = value > 0 && value <= item.waiveLimit;
  const kind = stayTimeLabel(item.kind).toLowerCase();
  return <DecisionForm title={waiving ? "Waive fee" : "Keep the fee"} description={`${item.guestName ?? "Guest"}, ${kind}. The fee is ${pesoExact(item.amount)}.`}
    body={{ type: "fee", decisionId: item.decisionId, action, amount: waiving ? value : null, cause: waiving ? cause : null, reason: reason.trim() }}
    aside={<>
      <h3>The fee after this</h3>
      <SideSlip title={item.guestName ?? "Guest"} sub={stayTimeLabel(item.kind)} lines={[
        { label: "Fee", value: pesoExact(item.amount) },
        ...(waiving ? [{ label: "Waived", note: cause === "goodwill" ? "Goodwill" : cause === "hotel" ? "Caused by the hotel" : undefined, value: valid ? `-${pesoExact(value)}` : "–", hot: true }] : []),
      ]} total={waiving && !valid ? undefined : ["Guest pays", pesoExact(waiving ? item.amount - value : item.amount)]} />
    </>}
    ready={reason.trim().length >= 3 && (!waiving || (valid && cause !== null))} action={waiving ? `Waive ${valid ? pesoExact(value) : "fee"}` : "Keep the fee"}
    success={waiving ? `${pesoExact(value)} waived for ${item.guestName ?? "the guest"}.` : `The fee for ${item.guestName ?? "the guest"} is kept.`} onClose={onClose} onDone={onDone}>
    {waiving && <>
      <label className="arrival-field">Amount to waive (PHP)<input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} aria-invalid={!valid} aria-describedby="waive-help" /></label>
      <p id="waive-help" className="arrival-notice">{valid ? `The guest still pays ${pesoExact(item.amount - value)}.` : `Enter an amount up to ${pesoExact(item.waiveLimit)}.`} {item.charged && "The first charge stays on the bill with the waiver beside it. If it was already paid, the bill shows a credit. No refund is sent."}</p>
      <fieldset className="stay-time-fee"><legend>Why is it waived?</legend>
        {([["goodwill", "Goodwill"], ["hotel", "Caused by the hotel"]] as const).map(([key, label]) =>
          <label key={key}><input type="radio" name="waiver-cause" checked={cause === key} onChange={() => setCause(key)} />{label}</label>)}
      </fieldset>
    </>}
    <label className="arrival-field">Reason<textarea rows={2} value={reason} onChange={event => setReason(event.target.value)} maxLength={500} required /></label>
  </DecisionForm>;
}
