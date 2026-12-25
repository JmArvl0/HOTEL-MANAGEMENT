"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { ModalNote } from "@/components/ui/modal-parts";
import { formatStayRange } from "@/lib/customer";
import { TransportationRequestForm, type EligibleRideReservation } from "@/components/customer/transportation-request-form";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import "./front-desk-ride-booking.css";

type FoundStay = EligibleRideReservation & { room_number?: string | null };
type SearchResult = { data: FoundStay[]; hotelLabel: string; today: string };

export function FrontDeskRideBooking({ onSubmitted }: { onSubmitted: () => void }) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [search, setSearch] = useState<SearchResult | null>(null);
  const [stay, setStay] = useState<EligibleRideReservation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Search while typing. A newer entry cancels the older request, so results always match the box.
  const term = name.trim();
  useEffect(() => {
    if (!open || term.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setBusy(true);
      setError("");
      try {
        const response = await fetchPublic(`/api/transportation/guests?${new URLSearchParams({ name: term })}`, { signal: controller.signal });
        const result = await readResponse(response);
        if (controller.signal.aborted) return;
        if (response.ok && Array.isArray(result.data)) setSearch({ data: result.data, hotelLabel: result.hotelLabel, today: result.today });
        else { setSearch(null); setError(result.error ?? "Unable to find guests."); }
      } catch {
        if (!controller.signal.aborted) { setSearch(null); setError("Unable to find guests."); }
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [open, term]);

  return <>
    <button type="button" className="btn btn-accent" onClick={() => { setName(""); setSearch(null); setError(""); setOpen(true); }}>New request</button>
    <Modal className="staff-task-dialog" isOpen={open} onClose={() => setOpen(false)} title="Who needs a ride?" description="Search by guest name or room number." initialFocusRef={input}>
      <div className="modal-stack">
        <label className="front-desk-ride-search"><span className="sr-only">Guest name or room number</span>
          <input ref={input} type="search" value={name} onChange={event => setName(event.target.value)} maxLength={100} autoComplete="off" placeholder="Name or room number" /></label>
        {error ? <ModalNote tone="bad" role="alert">{error}</ModalNote>
          : term.length < 2 ? <ModalNote role="status">Type at least two characters.</ModalNote>
          : !search || busy ? <ModalNote role="status">Searching…</ModalNote>
          : search.data.length ? <ul className="front-desk-ride-stays" aria-label="Confirmed stays">
            {search.data.map(result => <li key={result.id}>
              <button type="button" onClick={() => { setOpen(false); setStay(result); }}>
                <b>{result.room_number ?? "—"}</b>
                <span><strong>{result.passenger?.name}</strong>
                  <small>{result.room_type} · {result.confirmation_number ?? result.id}<br />{formatStayRange(result.check_in, result.check_out)}</small></span>
                <em>Book ride</em>
              </button>
            </li>)}
          </ul> : <ModalNote role="status" title="No match">No confirmed or current stay with a guest account matches this name or room.</ModalNote>}
      </div>
    </Modal>
    {stay && search && <TransportationRequestForm reservations={[stay]} hotelLabel={search.hotelLabel}
      today={search.today} reservationSelected openInitially staff onClose={submitted => {
        setStay(null);
        if (submitted) onSubmitted();
      }} />}
  </>;
}
