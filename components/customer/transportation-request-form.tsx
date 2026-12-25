"use client";

import { FormFieldError, formFieldProps } from "@/components/ui/form-field-errors";
import { FormEvent, Fragment, useId, useState } from "react";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { useRouter } from "next/navigation";
import { CarTaxiFront, Hotel, Plane, PlaneTakeoff, Repeat, Send } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ModalRows, SideRoute } from "@/components/ui/modal-parts";
import { FleetRideOptions } from "@/components/customer/fleet-ride-options";
import { RideLocationField } from "@/components/customer/ride-location-field";
import { RideScheduleField } from "@/components/customer/ride-schedule-field";
import { readFleetOptions } from "@/lib/fleet-pickup-input";
import { reservationTransportationHref } from "@/lib/transportation-display";
import { formatStayDate } from "@/lib/format";
import { clockLabel } from "@/lib/stay-time";
import { initialServiceStay, ServiceStayField, ServiceSubmitted, type ServiceStay } from "./service-stay";
import { useServiceSheet } from "./use-service-sheet";
import { normalizePhone } from "@/lib/input-validation";

export type EligibleRideReservation = ServiceStay & {
  check_in: string; check_out: string; guests: number;
  passenger?: { name: string; phone: string };
};

const SERVICE_OPTIONS = [
  { value: "PICKUP", label: "Airport pickup", hint: "Arrival to the hotel", icon: Plane },
  { value: "DROPOFF", label: "Hotel drop-off", hint: "Departure from the hotel", icon: PlaneTakeoff },
  { value: "ROUND_TRIP", label: "Round trip", hint: "Pickup + return ride", icon: Repeat },
] as const;

export function TransportationRequestForm({ reservations, hotelLabel, today, reservationSelected, openInitially, staff, onClose }: {
  reservations: EligibleRideReservation[];
  hotelLabel: string;
  today: string;
  reservationSelected: boolean;
  openInitially: boolean;
  staff?: boolean;
  onClose?: (submitted: boolean) => void;
}) {
  const router = useRouter();
  const formId = useId();
  const { open, setOpen, loading, fields, error, clearErrors, send } =
    useServiceSheet(openInitially, staff ? "/api/transportation" : "/api/account/transportation");
  const [sent, setSent] = useState<EligibleRideReservation | null>(null);
  const [serviceType, setServiceType] = useState<string>("PICKUP");
  const [selectedReservationId, setSelectedReservationId] = useState(() => initialServiceStay(reservations));
  const [pickupDate, setPickupDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const selectedReservation = reservations.find(reservation => reservation.id === selectedReservationId);
  const savedName = selectedReservation?.passenger?.name?.trim() ?? "";
  const savedPhone = normalizePhone(selectedReservation?.passenger?.phone ?? "") ?? "";
  const needsName = staff || savedName.length < 2 || savedName.length > 120;
  // What the guest typed, so the ride can be read back beside the form.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const needsPhone = staff || !savedPhone;

  function close(submitted = false) {
    if (loading && !submitted) return;
    setOpen(false);
    clearErrors();
    setPickupDate("");
    setReturnDate("");
    setSent(null);
    onClose?.(submitted);
    if (!staff && reservationSelected && openInitially && selectedReservation) {
      router.replace(reservationTransportationHref(selectedReservation.id), { scroll: false });
    }
  }

  function viewRides() {
    if (!sent) return;
    setOpen(false);
    setSent(null);
    router.replace(`${reservationTransportationHref(sent.id)}#ride-history`);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedReservation) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = { reservationId: String(form.get("reservationId")), serviceType, pickupDate: String(form.get("pickupDate")), pickupTime: String(form.get("pickupTime")), passengerCount: Number(form.get("passengerCount")),
      ...(serviceType === "PICKUP" || serviceType === "ROUND_TRIP" ? { pickupLocation: String(form.get("pickupLocation") ?? "").trim() || undefined } : {}),
      ...(serviceType === "DROPOFF" ? { dropoffLocation: String(form.get("dropoffLocation") ?? "").trim() || undefined } : {}),
      ...(serviceType === "ROUND_TRIP" ? { returnLocation: String(form.get("returnLocation") ?? "").trim() || undefined, returnDate: String(form.get("returnDate") ?? ""), returnTime: String(form.get("returnTime") ?? "") } : {}),
      specialInstructions: String(form.get("specialInstructions") ?? "").trim() || undefined,
      fleetPickup: {
        ...readFleetOptions(form),
        travelerName: needsName ? String(form.get("travelerName") ?? "") : savedName,
        phone: needsPhone ? String(form.get("phone") ?? "") : savedPhone,
      },
    };
    if (!await send(formElement, payload)) return;
    if (staff) {
      close(true);
    } else {
      setSent(selectedReservation);
      setPickupDate("");
      setReturnDate("");
      router.refresh();
    }
  }

  if (!reservations.length) return <p className="customer-empty-note">A confirmed or current reservation is required before requesting transportation.</p>;
  const stayStart = selectedReservation && selectedReservation.check_in > today ? selectedReservation.check_in : today;
  const stayEnd = selectedReservation?.check_out ?? today;
  const goingOut = serviceType === "DROPOFF", hotel = { place: hotelLabel, note: "The hotel" };
  const stops = [
    ...(goingOut ? [hotel, { place: typed.dropoffLocation?.trim() || "Your destination", note: "Drop-off" }] : [{ place: typed.pickupLocation?.trim() || "Your pickup place", note: "Pickup" }, hotel]),
    ...(serviceType === "ROUND_TRIP" ? [{ place: typed.returnLocation?.trim() || "Your departure place", note: "Return ride" }] : []),
  ];
  const when = (date: string, time?: string) => [formatStayDate(date), time && clockLabel(time)].filter(Boolean).join(", ");
  const hotelEndCaption = serviceType === "DROPOFF" ? "Pickup at the hotel" : serviceType === "ROUND_TRIP" ? "The hotel end of both legs is fixed" : "Drop-off at the hotel";

  return <>
    {!staff && <section className="ctr-request-invitation">
      <span className="ctr-invitation-icon"><CarTaxiFront size={22} aria-hidden="true" /></span>
      <div><h2>Plan a ride</h2><p>Choose a pickup, drop-off or round trip. Confirmed fares appear on your folio.</p></div>
      <button type="button" className="btn btn-accent" onClick={() => setOpen(true)}>
        <CarTaxiFront size={15} aria-hidden="true" />Request transportation
      </button>
    </section>}
    <Modal isOpen={open} onClose={() => close()}
      title={staff ? "Book a ride for the guest" : sent ? "Ride request sent" : "Request transportation"}
      description={staff ? "Confirm the trip and passenger details with the guest." : sent ? undefined : "Share where and when you need a ride."}
      size="xl" className="customer-transportation-dialog guest-task-panel"
      closeOnOverlayClick={!loading} closeOnEscape={!loading} showCloseButton={!loading}
      aside={!sent && selectedReservation && <div className="modal-stack">
        <h3>{staff ? "The guest's ride" : "Your ride"}</h3>
        <SideRoute stops={stops} />
        <ModalRows rows={[["Pickup", when(pickupDate || (goingOut ? stayEnd : stayStart), typed.pickupTime)], serviceType === "ROUND_TRIP" && ["Return", when(returnDate || stayEnd, typed.returnTime)],
          ["Passengers", typed.passengerCount || String(Math.min(selectedReservation.guests, 20))]]} />
        <p>The fare is confirmed after the request and goes on the folio.</p>
      </div>}
      footer={<div className="ctr-modal-actions">{sent ? <>
        <button type="button" className="btn btn-soft" onClick={() => close()}>Done</button>
        <button type="button" className="btn btn-accent" onClick={viewRides}>View rides</button>
      </> : <>
        <button type="button" className="btn btn-soft" onClick={() => close()} disabled={loading}>Cancel</button>
        <button type="submit" form={formId} className="btn btn-accent" disabled={loading || !selectedReservation}>
          <Send size={15} aria-hidden="true" />{loading ? "Submitting…" : "Send ride request"}
        </button>
      </>}</div>}>
      {sent ? <ServiceSubmitted stay={sent} title="Your ride request was received"
        detail="Check Your rides for scheduling, driver updates and the confirmed fare." />
      : <form id={formId} className="customer-request-form wide ctr-form"
          onChange={event => {
            const target = event.target as unknown as HTMLInputElement;
            if (target.name === "reservationId") setTyped({});
            else if (target.name) setTyped(old => ({ ...old, [target.name]: target.value }));
          }} onSubmit={submit} inert={loading}>
        {staff && reservationSelected
          ? <input type="hidden" name="reservationId" value={selectedReservationId} />
          : <ServiceStayField stays={reservations} selected={selectedReservation} onChange={event => {
            setSelectedReservationId(event.target.value);
            setServiceType("PICKUP");
            setPickupDate("");
            setReturnDate("");
            clearErrors();
          }} />}
        {selectedReservation && <Fragment key={selectedReservation.id}>
          <fieldset className="ctr-service-options">
            <legend>Service type</legend>
            {SERVICE_OPTIONS.map(({ value, label, hint, icon: Icon }) => (
              <label key={value} className={`ctr-service-option${serviceType === value ? " picked" : ""}`}>
                <input type="radio" name="serviceType" value={value} checked={serviceType === value} onChange={() => { setServiceType(value); setPickupDate(""); setReturnDate(""); }} />
                <Icon size={17} aria-hidden="true" />
                <span><b>{label}</b><small>{hint}</small></span>
              </label>
            ))}
          </fieldset>
          <p className="ctr-stay-window" aria-live="polite"><span>Available ride dates</span><b>{formatStayDate(stayStart)} – {formatStayDate(stayEnd)}</b><small>Dates outside this reservation are disabled.</small></p>
          {(serviceType === "PICKUP" || serviceType === "ROUND_TRIP") && <RideLocationField name="pickupLocation"
            label={serviceType === "ROUND_TRIP" ? "Arrival pickup location" : "Pickup location"} placeholder="e.g. NAIA Terminal 3, Pasay City"
            fields={fields} prefix="request" allowMap={!staff} />}
          <div className="ctr-hotel-end" aria-label={`${hotelEndCaption}: ${hotelLabel}`}>
            <Hotel size={14} aria-hidden="true" />
            <span>{hotelEndCaption}</span>
            <b>{hotelLabel}</b>
          </div>
          {serviceType === "DROPOFF" && <RideLocationField name="dropoffLocation" label="Destination" placeholder="e.g. SM North EDSA, Quezon City"
            fields={fields} prefix="request" allowMap={!staff} />}
          {serviceType === "ROUND_TRIP" && <>
            <RideLocationField name="returnLocation" label="Departure destination" placeholder="e.g. NAIA Terminal 1, Pasay City"
              fields={fields} prefix="request" allowMap={!staff} />
            <div className="ride-return-schedule">
              <RideScheduleField label="Return date" name="returnDate" type="date" min={pickupDate || stayStart} max={stayEnd}
                value={returnDate || stayEnd} onChange={event => setReturnDate(event.target.value)} fields={fields} prefix="request" />
              <RideScheduleField label="Return time" name="returnTime" type="time" fields={fields} prefix="request" hint="Manila time" />
            </div>
          </>}
          <div className="ctr-grid">
            <RideScheduleField label="Pickup date" name="pickupDate" type="date" min={stayStart} max={stayEnd}
              value={pickupDate || (serviceType === "DROPOFF" ? stayEnd : stayStart)}
              onChange={event => { setPickupDate(event.target.value); if (returnDate && returnDate < event.target.value) setReturnDate(""); }}
              fields={fields} prefix="request" />
            <RideScheduleField label="Pickup time" name="pickupTime" type="time" fields={fields} prefix="request" hint="Manila time" />
            <label>Passengers<input name="passengerCount" type="number" min={1} max={20} defaultValue={Math.min(selectedReservation.guests, 20)} required {...formFieldProps(fields, "passengerCount", "request")} /><FormFieldError errors={fields} field="passengerCount" prefix="request" /></label>
          </div>
          <label>Special instructions <small className="customer-data-note">Optional</small><textarea name="specialInstructions" rows={3} maxLength={500} placeholder="e.g. flight number, terminal, luggage or child seat" {...formFieldProps(fields, "specialInstructions", "request")} /><FormFieldError errors={fields} field="specialInstructions" prefix="request" /></label>
          {(needsName || needsPhone) && <div className="ctr-grid">
            {needsName && <label>Passenger name<input name="travelerName" required minLength={2} maxLength={120} defaultValue={staff ? savedName : ""}
              {...formFieldProps(fields, "travelerName", "request")} /><FormFieldError errors={fields} field="travelerName" prefix="request" /></label>}
            {needsPhone && <label>Contact number<input name="phone" type="tel" required maxLength={40} defaultValue={staff ? selectedReservation.passenger?.phone : ""}
              {...formFieldProps(fields, "phone", "request")} /><FormFieldError errors={fields} field="phone" prefix="request" /></label>}
          </div>}
          <FleetRideOptions fields={fields} prefix="request" staff={staff} />
          {error && <HavenErrorAlert title="Request needs attention" body={error} variant="customer" />}
        </Fragment>}
      </form>}
    </Modal>
  </>;
}
