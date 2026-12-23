"use client";
// An approved early guest can now be checked in, but later than the approved time. If the room was the reason,
// Front Desk records it here, and the fee stays off the bill until a Manager decides.
import { useEffect, useState } from "react";
import { userMessage } from "@/lib/errors";
import type { StayTimeQuote } from "@/lib/stay-time";
import { hotelRequest } from "@/components/manager/hotel-operations-client";
import { fmtStamp } from "@/components/manager/manager-dashboard-shared";

export function EarlyDelay({ reservationId }: { reservationId: string }) {
  const [approvedFor, setApprovedFor] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"ask" | "saving" | "saved">("ask");
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    hotelRequest<StayTimeQuote>(`/api/front-desk/reservations/${encodeURIComponent(reservationId)}/stay-time?kind=early_check_in`)
      .then(quote => { if (live) setApprovedFor(quote.history?.find(item => item.canReportDelay)?.requestedFor ?? null); })
      .catch(() => {}); // Only an extra question. Check-in itself does not depend on it.
    return () => { live = false; };
  }, [reservationId]);
  if (!approvedFor) return null;
  if (state === "saved") return <p className="arrival-notice" role="status">Recorded. The early check-in fee stays off the bill until a Manager decides.</p>;
  async function save() {
    setState("saving");
    setError("");
    try {
      await hotelRequest("/api/stay-time", { type: "delay", reservationId, note: note.trim() });
      setState("saved");
    } catch (cause) {
      setError(userMessage(cause, "We couldn't save this. Try again."));
      setState("ask");
    }
  }
  return <fieldset className="stay-time-fee" disabled={state === "saving"}>
    <legend>Approved from {fmtStamp(approvedFor)}</legend>
    <p>If the guest chose to come later, continue. The agreed fee stays. If the room was not ready, record it before check-in.</p>
    {error && <p className="arrival-error" role="alert">{error}</p>}
    <label className="arrival-field">What delayed the room?<input value={note} onChange={event => setNote(event.target.value)} maxLength={500} /></label>
    <button type="button" className="btn btn-soft" onClick={() => void save()} disabled={note.trim().length < 3}>{state === "saving" ? "Saving…" : "Room was not ready"}</button>
  </fieldset>;
}
