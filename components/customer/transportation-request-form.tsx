"use client";

import { FormFieldError, formFieldProps } from "@/components/ui/form-field-errors";
import { FormEvent, Fragment, useId, useRef, useState } from "react";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { useRouter } from "next/navigation";
import { ArrowRight, Hotel, Plus, Plane, PlaneTakeoff, Repeat, Send } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ModalRows, SideRoute } from "@/components/ui/modal-parts";
import { FleetRideConsent, FleetRideOptions } from "@/components/customer/fleet-ride-options";
import { RideLocationField } from "@/components/customer/ride-location-field";
import { RideScheduleField } from "@/components/customer/ride-schedule-field";
import { readFleetOptions, ridePreferenceOptions } from "@/lib/fleet-pickup-input";
import { reservationTransportationHref } from "@/lib/transportation-display";
import { formatStayDate } from "@/lib/format";
import { clockLabel } from "@/lib/stay-time";
import { initialServiceStay, ServiceStayField, ServiceSubmitted, type ServiceStay } from "./service-stay";
import { useServiceSheet } from "./use-service-sheet";
import "./ride-request.css";
import { normalizePhone } from "@/lib/input-validation";

export type EligibleRideReservation = ServiceStay & {
  check_in: string; check_out: string; guests: number;
  passenger?: { name: string; phone: string };
};

const SERVICE_OPTIONS = [
  { value: "PICKUP", label: "Pickup", icon: Plane },
  { value: "DROPOFF", label: "Drop-off", icon: PlaneTakeoff },
  { value: "ROUND_TRIP", label: "Round trip", icon: Repeat },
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
  const { open, setOpen, loading, fields, error, clearErrors, send, showFields } =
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
  const needsPhone = staff || !savedPhone;
  const [step, setStep] = useState(0);
  const [summary, setSummary] = useState<Record<string, string>>({});
  const [passengers, setPassengers] = useState<number | null>(null);
  const stepLabel = useRef<HTMLDivElement>(null);

  function resetTrip() {
    setStep(0);
    setServiceType("PICKUP");
    setPickupDate("");
    setReturnDate("");
    setPassengers(null);
    setSummary({});
    clearErrors();
  }

  function advance(next: number) {
    clearErrors();
    setStep(next);
    requestAnimationFrame(() => {
      stepLabel.current?.focus({ preventScroll: true });
      stepLabel.current?.closest(".modal-body")?.scrollTo?.({ top: 0 });
    });
  }

  function close(submitted = false) {
    if (loading && !submitted) return;
    setOpen(false);
    resetTrip();
    setSent(null);
    onClose?.(submitted);
    if (!staff && reservationSelected && openInitially && selectedReservation) {
      router.replace(reservationTransportationHref(selectedReservation.id), { scroll: false });
    }
  }

  function viewRides() {
    if (!sent) return;
    setOpen(false);
    resetTrip();
    setSent(null);
    router.replace(`${reservationTransportationHref(sent.id)}#ride-history`);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedReservation) return;
    const formElement = event.currentTarget;
    const invalid = formElement.querySelector<HTMLInputElement>("section:not([hidden]) :invalid");
    if (invalid) { invalid.reportValidity(); return; }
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
    if (step === 0) {
      if (payload.returnDate === payload.pickupDate && payload.returnTime && payload.returnTime <= payload.pickupTime) {
        showFields(formElement, { returnTime: "Choose a time after pickup." });
        return;
      }
      advance(1);
      return;
    }
    if (step === 1) {
      setSummary({
        ...Object.fromEntries(Array.from(form.entries(), ([name, value]) => [name, String(value)])),
        preferences: ridePreferenceOptions.filter(([key]) => payload.fleetPickup.ridePreferences.includes(key)).map(([, label]) => label).join(", "),
      });
      advance(2);
      return;
    }
    if (!payload.fleetPickup.sharingEnabled) {
      showFields(formElement, { sharingEnabled: "Confirm that Fleet can receive the pickup details." });
      return;
    }
    if (!await send(formElement, payload, errors => {
      const first = Array.from(formElement.querySelectorAll<HTMLInputElement>("[name]"))
        .find(node => errors[node.name] || (node.name === "ridePreference" && errors.ridePreferences));
      setStep(Number(first?.closest("section[data-step]")?.getAttribute("data-step") ?? 2));
    })) return;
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
    ...(goingOut ? [hotel, { place: summary.dropoffLocation?.trim() || "Your destination", note: "Drop-off" }] : [{ place: summary.pickupLocation?.trim() || "Your pickup place", note: "Pickup" }, hotel]),
    ...(serviceType === "ROUND_TRIP" ? [{ place: summary.returnLocation?.trim() || "Your departure place", note: "Return ride" }] : []),
  ];
  const when = (date: string, time?: string) => [formatStayDate(date), time && clockLabel(time)].filter(Boolean).join(", ");
  const hotelEndCaption = serviceType === "DROPOFF" ? "Pickup at the hotel" : serviceType === "ROUND_TRIP" ? "Hotel stop" : "Drop-off at the hotel";

  const title = ["Plan a ride", "Ride preferences", "Review your ride"][step];
  const activePassengers = passengers ?? Math.min(selectedReservation?.guests ?? 1, 20);

  return <>
    {!staff && <button type="button" className="btn btn-accent" onClick={() => setOpen(true)}>
      <Plus size={17} aria-hidden />Plan a ride
    </button>}
    <Modal isOpen={open} onClose={() => close()} title={sent ? "Ride request sent" : title}
      size="md" className="guest-task-panel ride-request-dialog"
      closeOnOverlayClick={!loading} closeOnEscape={!loading} showCloseButton={!loading}
      footer={<div className="ride-request-footer">{sent ? <>
        <button type="button" className="btn btn-soft" onClick={() => close()}>Done</button>
        <button type="button" className="btn btn-accent" onClick={viewRides}>View rides</button>
      </> : <>
        <button type="button" className="btn btn-soft" disabled={loading} onClick={() => { if (step) advance(step - 1); else close(); }}>
          {step ? "Back" : "Cancel"}
        </button>
        <button type="submit" form={formId} className="btn btn-accent" disabled={loading || !selectedReservation}>
          {step === 2 ? <><Send size={16} aria-hidden />{loading ? "Submitting…" : "Send ride request"}</>
            : <>{step === 0 ? "Continue" : "Review"}<ArrowRight size={16} aria-hidden /></>}
        </button>
      </>}</div>}>
      {sent ? <ServiceSubmitted stay={sent} title="Front Desk received your request" detail="See Your rides for updates." />
      : <form id={formId} className="customer-request-form ride-request" noValidate onSubmit={submit} inert={loading}>
        <div className="ride-request-stage" tabIndex={-1} ref={stepLabel}>
          <span className="sr-only">{title}</span>
          Step {step + 1} of 3 · Manila time
          <span aria-hidden><i style={{width: `${(step + 1) / 3 * 100}%`}} /></span>
        </div>
        <section data-step="0" hidden={step !== 0}>
          {staff && reservationSelected
            ? <input type="hidden" name="reservationId" value={selectedReservationId} />
            : <ServiceStayField stays={reservations} selected={selectedReservation} onChange={event => {
              setSelectedReservationId(event.target.value);
              resetTrip();
            }} />}
          {selectedReservation && <Fragment key={selectedReservation.id}>
            <fieldset className="ctr-service-options">
              <legend>Service type</legend>
              {SERVICE_OPTIONS.map(({ value, label, icon: Icon }) => (
                <label key={value} className={`ctr-service-option${serviceType === value ? " picked" : ""}`}>
                  <input type="radio" name="serviceType" value={value} checked={serviceType === value} onChange={() => { clearErrors(); setServiceType(value); setPickupDate(""); setReturnDate(""); }} />
                  <Icon size={17} aria-hidden="true" />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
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
            <div className="ctr-grid">
              <RideScheduleField label="Pickup date" name="pickupDate" type="date" min={stayStart} max={stayEnd}
                value={pickupDate || (serviceType === "DROPOFF" ? stayEnd : stayStart)}
                onChange={event => { setPickupDate(event.target.value); if (returnDate && returnDate < event.target.value) setReturnDate(""); }}
                fields={fields} prefix="request" />
              <RideScheduleField label="Pickup time" name="pickupTime" type="time" fields={fields} prefix="request" />
            </div>
            {serviceType === "ROUND_TRIP" && <>
              <RideLocationField name="returnLocation" label="Departure destination" placeholder="e.g. NAIA Terminal 1, Pasay City"
                fields={fields} prefix="request" allowMap={!staff} />
              <div className="ride-return-schedule">
                <RideScheduleField label="Return date" name="returnDate" type="date" min={pickupDate || stayStart} max={stayEnd}
                  value={returnDate || stayEnd} onChange={event => setReturnDate(event.target.value)} fields={fields} prefix="request" />
                <RideScheduleField label="Return time" name="returnTime" type="time" fields={fields} prefix="request" />
              </div>
            </>}

          </Fragment>}
        </section>
        {selectedReservation && <Fragment key={selectedReservation.id + "-passenger"}>
          <section data-step="1" hidden={step !== 1}>
            <label>Passengers<input name="passengerCount" type="number" min={1} max={20} defaultValue={Math.min(selectedReservation.guests, 20)} onChange={event => setPassengers(Number(event.target.value))} required {...formFieldProps(fields, "passengerCount", "request")} /><FormFieldError errors={fields} field="passengerCount" prefix="request" /></label>

            <label>Special instructions <small className="customer-data-note">Optional</small><textarea name="specialInstructions" rows={3} maxLength={500} placeholder="e.g. flight number, terminal, luggage or child seat" {...formFieldProps(fields, "specialInstructions", "request")} /><FormFieldError errors={fields} field="specialInstructions" prefix="request" /></label>
            {(needsName || needsPhone) && <div className="ctr-grid">
              {needsName && <label>Passenger name<input name="travelerName" required minLength={2} maxLength={120} defaultValue={staff ? savedName : ""}
                {...formFieldProps(fields, "travelerName", "request")} /><FormFieldError errors={fields} field="travelerName" prefix="request" /></label>}
              {needsPhone && <label>Contact number<input name="phone" type="tel" required maxLength={40} defaultValue={staff ? selectedReservation.passenger?.phone : ""}
                {...formFieldProps(fields, "phone", "request")} /><FormFieldError errors={fields} field="phone" prefix="request" /></label>}
            </div>}
            <FleetRideOptions fields={fields} prefix="request" staff={staff} passengers={activePassengers} separateConsent />
          </section>
          <section data-step="2" hidden={step !== 2}>
            {step === 2 && <>
              <SideRoute stops={stops} />
              <ModalRows rows={[
                ["Stay", selectedReservation.room_type + (selectedReservation.confirmation_number ? " · " + selectedReservation.confirmation_number : "")],
                ["Pickup", when(summary.pickupDate, summary.pickupTime)],
                serviceType === "ROUND_TRIP" && ["Return", when(summary.returnDate, summary.returnTime)],
                ["Passenger", summary.travelerName || savedName],
                ["Contact", summary.phone || savedPhone],
                ["Passengers", summary.passengerCount],
                !!summary.vehicleSeats && ["Vehicle", summary.vehicleSeats + " seats"],
                !!summary.preferences && ["Preferences", summary.preferences],
                !!summary.luggageCount && ["Bags", summary.luggageCount],
                !!summary.specialInstructions && ["Instructions", summary.specialInstructions],
              ]} />
              <p className="ride-request-note">Fleet fares are separate from the hotel bill.</p>
              <FleetRideConsent fields={fields} prefix="request" staff={staff} />
            </>}
          </section>
        </Fragment>}
        {error && <HavenErrorAlert title="Request needs attention" body={error} variant="customer" />}
      </form>}
    </Modal>
  </>;
}
