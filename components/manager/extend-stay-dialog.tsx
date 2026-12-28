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
import { Minus, Plus } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ModalNote, SideSlip } from "@/components/ui/modal-parts";
import { ExceptionReview } from "./exception-intake";
import { cashMoney } from "@/lib/cash-shift-display";
import { formatStayDate } from "@/lib/format";
import type { RecordItem } from "@/lib/types";

const money = (v: unknown) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 }).format(Number(v || 0));
const human = (v: unknown) => String(v ?? "").replaceAll("_", " ");
const day = (v: unknown) => String(v ?? "").slice(0, 10);
const retryMessage = "Could not confirm the extension. Retry with the same details.";

type Preview = { currentCheckOut: string; requestedCheckOut: string; nights: number; rate: number | null; nightlyRates?: { date: string; rate: number }[]; additionalAmount: number; projectedTotal: number; balance: number; roomConflict: boolean; roomHeld: boolean; roomNumber: string; roomType: string };

export default function ExtendStayDialog({ reservation, transportation, onClose, onDone }: {
  reservation: RecordItem;
  /** Departure trips on record — flagged only, never rescheduled by an extension. */
  transportation?: RecordItem[];
  onClose: () => void;
  /** Called with a success message after an extension or exception request. */
  onDone: (message: string) => void | Promise<void>;
}) {
  const currentOut = day(reservation.check_out);
  const [nights, setNights] = useState(1);
  const checkOut = nights > 0 ? addDay(currentOut, nights) : "";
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
  const departureTrip = (transportation ?? []).find((trip) => day(trip.pickup_date) === currentOut);

  const valid = Boolean(checkOut > currentOut && reason.trim().length >= 3 && preview?.requestedCheckOut === checkOut);
  const roomHeld = preview?.roomHeld ?? false;
  const needsManager = conflict || Boolean(preview?.roomConflict);
  const current = preview && !previewError ? preview : null;
  const feedback = previewError || (conflict ? "" : error) || (roomHeld ? STAY_EXTENSION_HOLD_MESSAGE : "");
  const nightWord = (count: number) => count === 1 ? "night" : "nights";

  const chooseNights = (value: number) => {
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
    if (busy || roomHeld || !valid) return;
    const payload = { checkOut, reason: reason.trim() };
    const signature = JSON.stringify([reservation.id, payload]);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    setBusy(true); setError(""); setConflict(false);
    try {
      const res = await fetchPublic(`/api/front-desk/reservations/${reservation.id}/extend`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, idempotencyKey: retry.current.key }) });
      const body = await readResponse(res).catch(() => ({}));
      if (!res.ok) {
        if (body.code === "ROOM_HELD_FOR_GUEST") {
          setPreview((current) => current && { ...current, roomHeld: true });
          return;
        }
        setConflict(body.code === "EXTENSION_REQUIRES_ROOM_CHANGE");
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

  const place = [`Room ${human(current?.roomNumber ?? reservation.room_number ?? "not assigned")}`, human(current?.roomType ?? reservation.room_type)].filter(Boolean).join(", ");
  return <Modal isOpen className="stay-extension" onClose={busy ? () => {} : onClose} title="Extend stay" description={`${human(reservation.guest_name)}, ${place}`} confirmDiscard={requested === null} aside={<div className="modal-stack" aria-live="polite" aria-busy={!current && !previewError}>
    <h3>Updated stay</h3>
    <SideSlip title={place} sub={current ? `Original checkout · ${formatStayDate(currentOut)}` : undefined}
      lines={current ? [
        { label: "New checkout", value: formatStayDate(current.requestedCheckOut) },
        { label: `${current.nights} more ${nightWord(current.nights)}`, note: current.rate != null ? `${money(current.rate)} each` : (current.nightlyRates ?? []).map((night) => money(night.rate)).join(", "), value: money(current.additionalAmount), hot: true },
        { label: "Balance today", value: money(current.balance) },
      ] : [{ label: `${nights || "No"} more ${nightWord(nights)}`, value: previewError ? "Not checked" : "Checking…", hot: true }]}
      total={current ? ["New bill total", money(current.projectedTotal)] : undefined} />
    {current && <p>{needsManager ? "The bill changes only when the approved extension is applied." : "Added to the folio. No payment required now."}</p>}
  </div>} footer={
    <div className="prompt-actions">
      {requested !== null
        ? <button type="button" className="btn btn-accent" onClick={onClose}>Done</button>
        : <>
          <button type="button" className="btn btn-soft" onClick={onClose} disabled={busy}>Cancel</button>
          {roomHeld || previewError
            ? <button type="button" className="btn btn-accent" onClick={refreshAvailability} disabled={refreshing}>{refreshing ? "Checking…" : "Check again"}</button>
            : needsManager
              ? <button type="button" className="btn btn-accent" onClick={() => setReviewing(true)} disabled={busy || !valid}>Review exception</button>
              : <button type="button" className="btn btn-accent" onClick={submit} disabled={busy || !valid}>{busy ? "Extending…" : checkOut ? `Extend to ${formatStayDate(checkOut)}` : "Extend stay"}</button>}
        </>}
    </div>
  }>
    <div className="modal-stack">
      {requested !== null && <ModalNote title="Sent to the Manager" tone="ok" role="status">Track this request in Approvals &amp; Escalations.</ModalNote>}
      {feedback && <ModalNote tone="bad" role="alert">{feedback}</ModalNote>}
      {current && !roomHeld && requested === null && (needsManager
        ? <ModalNote title={`Room ${human(current.roomNumber)} is booked on these nights`} tone="warn" role="status">The Manager can approve a move to another {human(current.roomType)}.</ModalNote>
        : <ModalNote title={`Room ${human(current.roomNumber)} is free until ${formatStayDate(current.requestedCheckOut)}`} tone="ok" role="status">The guest keeps the same room.</ModalNote>)}
      {departureTrip && <ModalNote title={`A ride is booked for ${formatStayDate(currentOut)}`} tone="warn">It won&apos;t move on its own. {human(departureTrip.service_type)}, {human(departureTrip.pickup_location)} to {human(departureTrip.dropoff_location)}.</ModalNote>}
      {requested === null && <>
        <div className="modal-field">
          <label htmlFor="extend-nights">How many more nights?</label>
          <div className="modal-stepper">
            <button type="button" aria-label="One night less" disabled={busy || refreshing || nights <= 1} onClick={() => chooseNights(nights - 1)}><Minus size={18} aria-hidden="true" /></button>
            <input id="extend-nights" type="number" inputMode="numeric" min={1} max={365} value={nights || ""} disabled={busy || refreshing} aria-describedby="extend-nights-hint"
              onChange={(event) => chooseNights(Math.min(365, Math.max(0, Math.floor(Number(event.target.value)) || 0)))} />
            <button type="button" aria-label="One night more" disabled={busy || refreshing || nights >= 365} onClick={() => chooseNights(nights + 1)}><Plus size={18} aria-hidden="true" /></button>
          </div>
          <small id="extend-nights-hint">Checkout is {formatStayDate(currentOut)} now. For a later time on the same day, use Late checkout.</small>
        </div>
        <label className="modal-field">Reason<textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Example: Guest asked to stay longer" disabled={busy} required minLength={3} maxLength={500} /></label>
      </>}
    </div>
  </Modal>;
}

function addDay(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
