"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { ModalRows, ModalTimeline, SideRoute, SideTicket } from "@/components/ui/modal-parts";
import { formatStayDate } from "@/lib/format";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { cashMoney } from "@/lib/cash-shift-display";
import { actionNames, bookingRef, guestName, type StaffTrip, type VehicleType } from "@/lib/dispatch";
import type { TransportationAction } from "@/lib/transportation-display";
import "./staff-task-dialog.css";

export type DispatchTask = { trip: StaffTrip; action: TransportationAction };
const clock = new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
const guidance = {
  REVIEW: "Check the route and passenger requirements before scheduling.",
  ASSIGN: "Assignment adds the displayed fare to the guest’s folio.",
  START: "Confirm the guest has started this trip with the assigned driver.",
  COMPLETE: "Confirm the guest has reached the destination.",
  CANCEL: "The guest can see the cancellation reason. A Manager or Owner must reverse any posted fare separately.",
  REJECT: "Explain to the guest why the hotel cannot take this request.",
};
const messages = {
  REVIEW: "Request reviewed.", SCHEDULE: "Pickup scheduled.", ASSIGN: "Driver and vehicle assigned.",
  START: "Trip in progress.", COMPLETE: "Trip completed.", CANCEL: "Trip cancelled.", REJECT: "Request rejected.",
};

export function DispatchTaskDialog({ task, vehicles, stale, close, saved }: {
  task: DispatchTask; vehicles: VehicleType[]; stale: boolean; close: () => void; saved: (message: string) => void;
}) {
  const { trip, action } = task;
  const form = useId();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [date, setDate] = useState(trip.pickup_date);
  const [time, setTime] = useState(trip.pickup_time.slice(0, 5));
  const [driver, setDriver] = useState("");
  const [selected, setSelected] = useState<VehicleType>();
  const [reason, setReason] = useState("");
  const [internal, setInternal] = useState("");
  const [note, setNote] = useState("");
  const destructive = action === "CANCEL" || action === "REJECT";
  const assignment = action === "ASSIGN";
  const scheduling = action === "SCHEDULE";
  const legs = trip.service_type === "ROUND_TRIP" ? 2 : 1;
  const available = vehicles.filter(type => type.seats >= trip.passenger_count);
  const fareMinor = (type: VehicleType) => Math.round((type.base_fare + type.booking_fee) * legs * 100);
  const vehicle = available.find(type => type.id === selected?.id);
  const fareChanged = selected && (!vehicle || fareMinor(selected) !== fareMinor(vehicle));
  const dateError = !date || !time ? "Enter both the pickup date and time."
    : trip.reservations && (date < trip.reservations.check_in || date > trip.reservations.check_out) ? "Choose a date within the guest’s stay."
    : trip.return_date && (date > trip.return_date || date === trip.return_date && time >= (trip.return_time ?? "").slice(0, 5))
      ? "Pickup must be before the return." : "";
  const invalid = (scheduling && Boolean(dateError)) || (assignment && (!vehicle || fareChanged || driver.trim().length < 2))
    || (destructive && !reason.trim());
  const locked = stale || busy || blocked;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || invalid || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const details = {
      staffNotes: internal.trim() || undefined, customerVisibleNotes: note.trim() || undefined,
      ...(scheduling && { pickupDate: date, pickupTime: time }),
      ...(destructive && { reason: reason.trim() }),
      ...(assignment && vehicle && { driverName: driver.trim(), vehicleTypeId: vehicle.id, expectedFareMinor: fareMinor(vehicle) }),
    };
    try {
      const response = await fetchPublic(`/api/transportation/${trip.id}/transition`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, expectedVersion: trip.version, details }),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        setBlocked(body.outcome === "unknown" || response.status >= 500 ||
          ["TRANSPORTATION_REQUEST_STALE", "TRANSPORTATION_FARE_CHANGED", "TRANSPORTATION_USE_FLEET"].includes(body.code));
        setError(body.error ?? "Unable to update this trip. Review the latest details.");
        return;
      }
      saved(messages[action]);
    } catch {
      setBlocked(true);
      setError("The result is uncertain. Close this window and refresh Dispatch before trying again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const stops = [
    { title: trip.pickup_location, text: "Pickup" },
    { title: trip.dropoff_location, text: `Drop-off · ${trip.passenger_count} ${trip.passenger_count === 1 ? "passenger" : "passengers"}` },
    legs === 2 && { title: trip.return_location, text: "Return" },
  ].filter(stop => stop !== false);
  return <Modal isOpen className="staff-task-dialog dispatch-dialog" title={scheduling ? "When is the pickup?" : actionNames[action]}
    description={guestName(trip) + " · " + bookingRef(trip)} onClose={close}
    closeOnEscape={!busy} closeOnOverlayClick={false} showCloseButton={!busy}
    aside={assignment ? <>
      <h3>The trip after this</h3>
      <SideRoute stops={stops.map(stop => ({ place: stop.title, note: stop.text }))} />
      <ModalRows rows={[["Driver", driver.trim() || "No name yet"], ["Vehicle", vehicle && !fareChanged ? vehicle.name : "Not chosen"],
        vehicle && !fareChanged && ["Trip", legs === 2 ? "Round trip · 2 legs" : "One way"]]} />
      <p role="status">{!available.length ? "No available vehicle has enough seats for this group."
        : vehicle && !fareChanged ? fareMinor(vehicle) === 0 ? "Nothing goes on the guest's folio." : `${cashMoney(fareMinor(vehicle) / 100)} goes on the guest's folio.` : "Select a vehicle to preview the folio charge."}</p>
    </> : !scheduling ? <>
      <h3>What {guestName(trip)} will see</h3>
      <SideTicket to="Your ride" level={destructive ? "Not going ahead" : action === "COMPLETE" ? "Completed" : "Under review"} tone={destructive ? "bad" : "ok"}
        text={destructive ? reason : note} empty={destructive ? "Your reason shows here" : "No note for the guest"} from={bookingRef(trip)} />
    </> : <>
      <p>What {guestName(trip)} will see</p>
      <p className="modal-aside-value">{time ? clock.format(Date.parse(`2000-01-01T${time}Z`)) : "No time yet"}</p>
      <p>{date ? formatStayDate(date) : "No date yet"}</p>
      {note.trim() && <p className="modal-aside-quote">{note.trim()}</p>}
      <p>The time is in Manila time.</p>
    </>}
    footer={<div className="staff-task-actions">
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={close}>{blocked || stale ? "Close" : "Back"}</button>
      <button type="submit" form={form} className={"btn " + (destructive ? "btn-accent danger-action" : "btn-accent")} disabled={locked || invalid}>
        {busy ? "Saving…" : action === "REVIEW" ? "Mark reviewed" : actionNames[action]}
      </button>
    </div>}>
    <form id={form} className="staff-task-form" onSubmit={submit}>
      {!assignment && <ModalTimeline steps={stops} />}
      {action !== "SCHEDULE" && <p>{guidance[action]}</p>}
      {scheduling && <>
        <div className="dispatch-when">
        <label>Pickup date<input type="date" required disabled={locked} value={date} min={trip.reservations?.check_in}
          max={trip.reservations?.check_out} onChange={e => setDate(e.target.value)} /></label>
        <label>Pickup time · PHT<input type="time" required disabled={locked} value={time} onChange={e => setTime(e.target.value)} /></label>
        </div>
        {dateError && <p role="alert">{dateError}</p>}
      </>}
      {assignment && <>
        <label>Driver name<input value={driver} disabled={locked} onChange={e => setDriver(e.target.value)} required maxLength={120} minLength={2} />
          {driver && driver.trim().length < 2 && <small>Enter at least two characters.</small>}
        </label>
        <label>Vehicle type<select required value={fareChanged ? "" : vehicle?.id ?? ""} disabled={locked} onChange={e => setSelected(available.find(type => type.id === e.target.value))}>
          <option value="">Select a vehicle</option>
          {available.map(type => <option key={type.id} value={type.id}>{type.name} · {type.seats} seats · {cashMoney(fareMinor(type) / 100)}</option>)}
        </select></label>
        {fareChanged && <p role="alert">The rate or vehicle availability changed. Select a vehicle again to confirm the current fare.</p>}
      </>}
      {action === "REVIEW" && <label>Internal notes · Staff only<textarea disabled={locked} rows={2} maxLength={500} value={internal} onChange={e => setInternal(e.target.value)} /></label>}
      {destructive && <label>Reason visible to guest<textarea required disabled={locked} rows={3} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} /></label>}
      {(action === "REVIEW" || scheduling || action === "COMPLETE") && <label>Note for the guest · Optional
        <textarea disabled={locked} rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label>}
      {(error || stale) && <p role="alert">{stale ? "Dispatch changed or could not refresh. Close this window and check the latest trip." : error}</p>}
    </form>
  </Modal>;
}
