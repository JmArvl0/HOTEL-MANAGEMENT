"use client";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { STAY_EXTENSION_HOLD_MESSAGE } from "@/lib/error-messages";
import { userMessage } from "@/lib/errors";
// Extend stay (extra nights, checkout DATE changes — deliberately not "late
// checkout", which is a same-day time exception). Every figure shown here comes
// from the server preview RPC (front_desk_extend_stay_preview) — the client never
// derives nights, rate, or totals. When the normal extension is refused because
// the room conflicts with a future stay, the dialog hands off to the Manager
// exception (stay_extension) with the chosen dates and reason — no re-entry.
import { useEffect, useRef, useState } from "react";
import { ArrowRight, CarFront, CheckCircle2, Minus, Plus, TriangleAlert } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ModalNote } from "@/components/ui/modal-parts";
import { ExtensionCalendar } from "@/components/shared/extension-calendar";
import { StayAdjustmentSwitch } from "./stay-adjustment-switch";
import { ExceptionReview } from "./exception-intake";
import { cashMoney } from "@/lib/cash-shift-display";
import { formatStayDate, formatStayDay } from "@/lib/format";
import type { RecordItem } from "@/lib/types";

const pesos = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 });
const money = (amount: number) => Number.isInteger(amount) ? pesos.format(amount) : cashMoney(amount);
const maxNights = 365;
const human = (v: unknown) => String(v ?? "").replaceAll("_", " ");
const day = (v: unknown) => String(v ?? "").slice(0, 10);
const retryMessage = "Could not confirm the extension. Retry with the same details.";

type Preview = { currentCheckOut: string; requestedCheckOut: string; nights: number; rate: number | null; nightlyRates?: { date: string; rate: number }[]; additionalAmount: number; projectedTotal: number; balance: number; roomConflict: boolean; roomHeld: boolean; roomNumber: string; roomType: string };

export default function ExtendStayDialog({ reservation, transportation, onLateCheckout, onClose, onDone }: {
  reservation: RecordItem;
  onLateCheckout?: () => void;
  /** Departure trips on record — flagged only, never rescheduled by an extension. */
  transportation?: RecordItem[];
  onClose: () => void;
  /** Called with a success message after an extension or exception request. */
  onDone: (message: string) => void | Promise<void>;
}) {
  const currentOut = day(reservation.check_out);
  const [nights, setNights] = useState(1);
  const hasDate = Boolean(currentOut && Number.isFinite(Date.parse(currentOut)));
  const checkOut = nights > 0 && hasDate ? addDay(currentOut, nights) : "";
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [previewVersion, setPreviewVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false); // normal path refused → exception handoff
  const [reviewing, setReviewing] = useState(false);
  const [requested, setRequested] = useState<string | null>(null);
  // Debounced preview: one in-flight fetch per date, stale responses dropped.
  const retry = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    if (!checkOut || checkOut <= currentOut) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetchPublic(`/api/front-desk/reservations/${reservation.id}/extend-preview?checkOut=${checkOut}`, { cache: "no-store", signal: controller.signal });
        const body = await readResponse(res).catch(() => ({}));
        if (controller.signal.aborted) return;
        if (!res.ok) { setPreviewError(userMessage(body.error, "Unable to preview this extension.")); return; }
        if (body.data?.requestedCheckOut !== checkOut || body.data.currentCheckOut !== currentOut) {
          setPreviewError("Checkout changed. Reopen the reservation to check the latest dates.");
          return;
        }
        setPreview(body.data as Preview);
      } catch {
        if (!controller.signal.aborted) setPreviewError("Unable to preview this extension.");
      } finally {
        if (!controller.signal.aborted) setRefreshing(false);
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [checkOut, currentOut, reservation.id, previewVersion]);

  // Departure transportation booked for the old checkout date — flag only.
  const departureTrips = (transportation ?? []).filter((trip) => hasDate && day(trip.pickup_date) === currentOut);

  const valid = Boolean(checkOut > currentOut && reason.trim().length >= 3 && !previewError && !refreshing && preview?.requestedCheckOut === checkOut);
  const roomHeld = preview?.roomHeld ?? false;
  const needsManager = conflict || Boolean(preview?.roomConflict);
  const current = preview && !previewError && !refreshing ? preview : null;
  const feedback = previewError || (conflict ? "" : error) || (roomHeld ? STAY_EXTENSION_HOLD_MESSAGE : "");
  const nightWord = (count: number) => count === 1 ? "night" : "nights";

  const chooseNights = (value: number) => {
    if (value === nights) return;
    setNights(value);
    setPreview(null);
    setPreviewError("");
    setError("");
    setConflict(false);
  };

  const refreshAvailability = () => {
    setPreviewError("");
    setRefreshing(true);
    setPreviewVersion((version) => version + 1);
  };

  const submit = async () => {
    if (busy || roomHeld || needsManager || !reviewing || !valid) return;
    const payload = { checkOut, reason: reason.trim() };
    const signature = JSON.stringify([reservation.id, payload]);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    setBusy(true); setError(""); setConflict(false);
    try {
      const res = await fetchPublic(`/api/front-desk/reservations/${reservation.id}/extend`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, idempotencyKey: retry.current.key }) });
      const body = await readResponse(res).catch(() => ({}));
      if (!res.ok) {
        if (body.code === "ROOM_HELD_FOR_GUEST") {
          setReviewing(false);
          setPreview((current) => current && { ...current, roomHeld: true });
          return;
        }
        if (body.code === "EXTENSION_REQUIRES_ROOM_CHANGE") {
          setReviewing(false);
          setConflict(true);
        }
        setError(body.outcome === "unknown" ? retryMessage : userMessage(body.error, retryMessage));
        return;
      }
      if (body.data?.additional_amount == null) {
        setError(retryMessage);
        return;
      }
      onClose();
      await onDone(`Stay extended. Additional lodging: ${money(body.data.additional_amount)}.`);
    } catch {
      setError(retryMessage);
    } finally { setBusy(false); }
  };

  if (reviewing && current && needsManager && valid && !roomHeld) {
    return <ExceptionReview reservation={reservation} reason={reason}
      request={{ type: "stay_extension", requestedAction: { requestedCheckOut: checkOut },
        facts: [
          ["Current checkout", formatStayDate(current.currentCheckOut || currentOut)],
          ["Requested checkout", formatStayDate(current.requestedCheckOut)],
          ["Additional lodging", cashMoney(current.additionalAmount)],
          ["Projected bill", cashMoney(current.projectedTotal)],
        ],
        effect: "Room " + current.roomNumber + " is booked. If approved, confirm another " + human(current.roomType) + " before applying the extension.",
      }}
      onClose={onClose} onEdit={() => setReviewing(false)}
      onSent={id => {
        setRequested(id);
        setReviewing(false);
        void onDone("Stay extension sent for Manager review.");
      }}/>;
  }

  const room = human(current?.roomNumber ?? reservation.room_number);
  const place = [room && "Room " + room, human(current?.roomType ?? reservation.room_type)].filter(Boolean).join(" · ");
  const sent = requested !== null;
  const editing = !reviewing && !sent;
  const changed = Boolean(reason || nights !== 1);
  const dateLabel = checkOut ? formatStayDate(checkOut) : "—";

  return <Modal isOpen className="stay-extension stay-adjustment" size={editing ? "xl" : "md"}
    onClose={onClose} closeOnEscape={!busy} closeOnOverlayClick={false} showCloseButton={!busy}
    title={sent ? "Extension requested" : reviewing ? "Review extension" : "Extend stay"}
    description={[reservation.guest_name, place].filter(Boolean).join(" · ")}
    confirmDiscard={!sent} unsaved={changed && !sent} footer={
      <div className="stay-action-row">
        {sent ? <button type="button" className="btn btn-accent" onClick={onClose}>Done</button> : <>
          {reviewing
            ? <button type="button" className="btn btn-soft" onClick={() => setReviewing(false)} disabled={busy}>Edit</button>
            : <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>}
          {roomHeld || previewError
            ? <button type="button" className="btn btn-accent" onClick={refreshAvailability} disabled={refreshing}>{refreshing ? "Checking…" : "Check again"}</button>
            : reviewing
              ? <button key="apply" type="button" className="btn btn-accent" onClick={submit} disabled={busy || !valid}>{busy ? "Extending…" : "Extend to " + dateLabel}</button>
              : <button key="review" type="button" className="btn btn-accent" onClick={() => setReviewing(true)} disabled={!valid}>
                  {needsManager ? "Review exception" : "Review extension"} <ArrowRight size={17} aria-hidden/>
                </button>}
        </>}
      </div>
    }>
    <div className="stay-adjustment-grid" data-editing={editing}>
      {editing && <div className="stay-adjustment-fields">
        {onLateCheckout && <StayAdjustmentSwitch nights dirty={changed} onSwitch={onLateCheckout}/>}
        <div className="stay-adjustment-picker">
          <div><label htmlFor="extend-nights">New checkout</label>
            <strong>{checkOut ? formatStayDay(checkOut) : "Choose a date"}</strong>
          </div>
          <div className="modal-stepper">
            <button type="button" aria-label="One night less" disabled={refreshing || nights <= 1} onClick={() => chooseNights(nights - 1)}><Minus size={18} aria-hidden/></button>
            <span>
              <input id="extend-nights" aria-label="How many more nights?" type="number" inputMode="numeric" min={1} max={maxNights} value={nights || ""} disabled={refreshing}
                onChange={event => chooseNights(Math.min(maxNights, Math.max(0, Math.floor(Number(event.target.value)) || 0)))} />
              {nightWord(nights)}
            </span>
            <button type="button" aria-label="One night more" disabled={refreshing || nights >= maxNights} onClick={() => chooseNights(nights + 1)}><Plus size={18} aria-hidden/></button>
          </div>
        </div>
        <ExtensionCalendar current={currentOut} value={checkOut} maxNights={maxNights} disabled={refreshing}
          onChange={date => chooseNights((Date.parse(date) - Date.parse(currentOut)) / 86400000)}/>
      </div>}
      <div className="stay-adjustment-result" ref={editing ? undefined : focusSummary} tabIndex={editing ? undefined : -1}>
        {sent && <ModalNote title="Sent to the Manager" tone="ok" role="status">Track this request in Approvals &amp; Escalations.</ModalNote>}
        {feedback && <ModalNote tone="bad" role="alert">{feedback}</ModalNote>}
        {!hasDate ? <ModalNote tone="bad" role="alert">Checkout is missing. Reopen this reservation.</ModalNote> : <>
          <div className="stay-adjustment-change">
            <div><span>Current</span><strong>{formatStayDate(currentOut)}</strong></div>
            <ArrowRight size={18} aria-hidden/>
            <div><span>{needsManager ? "Requested" : "New checkout"}</span><strong>{dateLabel}</strong></div>
          </div>
          {!checkOut && <ModalNote tone="warn" role="alert">Select a later date or enter 1 to {maxNights} nights.</ModalNote>}
          {!current && checkOut && !previewError && <p role="status">Checking room and rates…</p>}
        </>}
        {current && <>
          <div className="stay-extension-bill" aria-live="polite">
            <div><span>Extra lodging</span><span>{current.nights} more {nightWord(current.nights)}</span></div>
            <strong>{money(current.additionalAmount)}</strong>
            <div><span>Projected bill</span><b>{money(current.projectedTotal)}</b></div>
          </div>
          <details className="stay-adjustment-details">
            <summary>Rate details</summary>
            <dl>
              {current.rate != null
                ? <div><dt>Nightly rate</dt><dd>{money(current.rate)} each</dd></div>
                : (current.nightlyRates ?? []).map(night => <div key={night.date}><dt>{formatStayDate(night.date)}</dt><dd>{money(night.rate)}</dd></div>)}
              <div><dt>Balance today</dt><dd>{money(current.balance)}</dd></div>
            </dl>
          </details>
          {!roomHeld && !sent && <div className="stay-adjustment-status" data-warning={needsManager} role="status">
            {needsManager ? <TriangleAlert size={18} aria-hidden/> : <CheckCircle2 size={18} aria-hidden/>}
            <div>{needsManager
              ? <><b>Room {room} is booked on these nights</b>The Manager can approve a move to another {human(current.roomType)}.</>
              : <b>Room {room} is free until {dateLabel}</b>}
            </div>
          </div>}
        </>}
        {departureTrips.length > 0 && <details className="stay-adjustment-details stay-adjustment-ride">
          <summary><CarFront size={19} aria-hidden/>Ride on {formatStayDate(currentOut)} stays booked</summary>
          <p>It won&apos;t move on its own.</p>
          {departureTrips.map((trip, index) => <p key={String(trip.id ?? index)}>{human(trip.service_type)} · {human(trip.pickup_location)} to {human(trip.dropoff_location)}</p>)}
        </details>}
        {editing
          ? <label className="modal-field">Reason<textarea rows={2} value={reason} onChange={e => setReason(e.target.value)}
              placeholder="Why is the guest staying longer?" required minLength={3} maxLength={500}/></label>
          : <div className="stay-adjustment-reason"><b>Reason</b>{reason.trim()}</div>}
        {current && !roomHeld && <p className="stay-adjustment-hint">
          {needsManager ? "The bill changes only when the approved extension is applied." : "Extra lodging goes on the folio. No payment required now."}
        </p>}
      </div>
    </div>
  </Modal>;
}

function focusSummary(node: HTMLDivElement | null) {
  node?.focus();
}
function addDay(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
