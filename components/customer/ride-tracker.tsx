"use client";

import { useRef, useState, type ReactNode } from "react";
import { RidePass } from "./ride-pass";
import { Modal } from "@/components/ui/Modal";
import Link from "next/link";
import { CalendarCheck, CarFront, CarTaxiFront, Check, ExternalLink, MapPinCheck, Send, Share2, UserRoundCheck, X, type LucideIcon } from "lucide-react";
import { RideMap } from "@/components/customer/ride-map";
import { RideRating } from "@/components/customer/ride-rating";
import { useRideSafety } from "@/components/customer/use-ride-safety";
import { formatHotelDateTime, formatPeso, HOTEL_TIME_ZONE } from "@/lib/format";
import { placeFromText, rideScene, type Point } from "@/lib/ride-map";
import { hotelInstant, isRideOver, pickupTiming, rideCopy, rideStage, rideSteps, type RideLegKey, type RideProgress, type RideStage } from "@/lib/ride-progress";
import { isAssignmentVisible, rideLegs, type CustomerTransportationRequest } from "@/lib/transportation-display";
import "./ride-tracker.css";

// Shared formatters: creating one per step made each update noticeably slower.
const clockFormat = new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: HOTEL_TIME_ZONE });
const dayFormat = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: HOTEL_TIME_ZONE });
const clock = (value: string | number) => clockFormat.format(new Date(value));
const day = (value: string | number) => dayFormat.format(new Date(value));
const STEP_ICONS: Partial<Record<RideStage, LucideIcon>> = { requested: Send, accepted: CalendarCheck, assigned: UserRoundCheck, started: CarFront, pickedUp: CarTaxiFront, completed: MapPinCheck };
const shortPlace = (text: string) => /terminal\s*\d/i.exec(text)?.[0] ?? (text.split(",")[0].trim().slice(0, 28) || "Pickup");

export function RideTracker({ request, progress, leg, hotel, guestName, manage, onChange }: {
  request: CustomerTransportationRequest; progress?: RideProgress; leg: RideLegKey; hotel: Point | null; guestName: string; manage?: ReactNode; onChange: () => void;
}) {
  const [sharing, setSharing] = useState(false);
  const sign = useRef<HTMLDialogElement>(null);
  const stage = rideStage(request, leg);
  const over = isRideOver(stage);
  const { rides, error, message, now, share } = useRideSafety(request.id, !over, progress?.signature, onChange);
  const trip = rideLegs(request)[leg === "RETURN" ? 1 : 0] ?? rideLegs(request)[0];
  const record = progress?.legs.find(item => item.leg === leg);
  const pickup = record?.confirmedPickup ? Date.parse(record.confirmedPickup) : hotelInstant(trip.date, trip.time);
  const timing = pickupTiming(stage, pickup, now);
  const car = over ? undefined : rides.find(ride => ride.leg === leg);
  const local = !request.rideUpdates.length && isAssignmentVisible(request.status);
  const driver = car?.driverName ?? (local ? request.driver_name : null);
  const vehicle = car?.vehicleDescription ?? (local ? request.vehicle_type : null);
  const toHotel = trip.kind === "pickup";
  const copy = rideCopy({ stage, timing, minutes: pickup === null ? 0 : Math.max(0, Math.ceil((pickup - now) / 60000)), driver, toHotel, delivery: request.fleetDelivery, reason: request.cancellation_reason, waiting: Boolean(record?.waitingSince) });
  const rideDone = request.rideUpdates.some(update => update.leg === leg && update.status === "COMPLETED");
  const tracking = car?.trackingUrl && Date.parse(car.trackingExpiresAt ?? "") > now ? car.trackingUrl : null;
  const canSign = toHotel && (stage === "accepted" || stage === "assigned");
  const name = progress?.travelerName || guestName;
  const ends = { from: toHotel ? placeFromText(trip.from) : hotel, to: toHotel ? hotel : placeFromText(trip.to) };
  const labels = { from: toHotel ? shortPlace(trip.from) : "Haven", to: toHotel ? "Haven" : shortPlace(trip.to) };
  const covered = Boolean(rideScene(ends, "trip", false) || rideScene(ends, "trip", true)) && stage !== "declined" && stage !== "cancelled";
  const times = { requested: request.created_at, ...record?.times };
  const steps = rideSteps(stage, times);
  const at = steps.findIndex(step => step.stage === stage);

  return <section className="ride-tracker" aria-labelledby={`ride-${request.id}`}>
    <RidePass request={request} leg={leg} pickup={pickup} confirmed={Boolean(record?.confirmedPickup)}
      title={copy.title} text={copy.text} attention={copy.attention}
      driver={over ? null : driver} vehicle={over ? null : vehicle} plate={car?.plateNumber}
      map={covered && <RideMap ends={ends} labels={labels} going={stage === "started" || stage === "pickedUp" || stage === "completed"} focus="trip" />}
      actions={<div className="rt-actions">
        {canSign && name && <button type="button" className="btn btn-accent" onClick={() => sign.current?.showModal()}>Show name sign</button>}
        {tracking && <>
          <a className="btn btn-accent" href={tracking} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden />Track with Fleet</a>
          <button type="button" className="btn btn-soft" onClick={() => setSharing(true)}><Share2 size={16} aria-hidden />Share ride</button>
        </>}
        {timing === "late" && <Link className="btn btn-soft" href="/account/help">Contact Front Desk</Link>}
        {error && !over && <p className="rt-note" role="status">Ride details unavailable. Retrying automatically.</p>}
        {car && !tracking && <p className="rt-note">Fleet live tracking is unavailable.</p>}
        {message && !sharing && <p className="rt-note" role="status">{message}</p>}
        {stage === "completed" && rideDone && record?.rating !== undefined &&
          <RideRating requestId={request.id} leg={leg} rated={record.rating} onSaved={onChange} />}
      </div>}
      details={<>
        <dl className="rt-facts">
          <div><dt>From</dt><dd>{trip.from}</dd></div>
          <div><dt>To</dt><dd>{trip.to}</dd></div>
          <div><dt>{record?.confirmedPickup ? "Confirmed pickup" : "Requested pickup"}</dt><dd>{pickup === null ? "Not set" : formatHotelDateTime(pickup)}</dd></div>
          <div><dt>Passengers</dt><dd>{request.passenger_count}</dd></div>
          <div><dt>Fare</dt><dd>{request.fare_amount === null ? "No fare posted"
            : Number(request.fare_amount) === 0 ? "No charge"
              : <>{formatPeso(request.fare_amount)} {request.fare_posted_at && <small>added to your stay folio</small>}</>}</dd></div>
        </dl>
        {manage}
    </>}>
      {at >= 0 && <ol className="rt-track" aria-label="Ride progress">
        {steps.map((step, index) => {
          const time = index <= at ? times[step.stage] : undefined;
          const state = index < at || stage === "completed" ? "done" : index === at ? "now" : "next";
          const Icon = state === "done" && step.stage !== "completed" ? Check : STEP_ICONS[step.stage] ?? Check;
          return <li key={step.stage} data-state={state} aria-current={state === "now" ? "step" : undefined}>
            <span className="rt-node" aria-hidden="true"><Icon /></span>
            <strong>{step.label}{state === "now" && <em>Now</em>}</strong>
            {time ? <time dateTime={time}><b>{clock(time)}</b> {day(time)}</time>
              : step.stage === "started" && pickup !== null && state === "next" ? <span><b>{clock(pickup)}</b> {day(pickup)} pickup</span> : null}
          </li>;
        })}
      </ol>}
    </RidePass>

    <Modal isOpen={sharing} onClose={() => setSharing(false)} title="Share ride" size="sm"
      className="guest-task-panel rt-share" footer={<>
        <button type="button" className="btn btn-soft" onClick={() => setSharing(false)}>Close</button>
        {tracking && car && <button type="button" className="btn btn-accent" onClick={() => { void share(car); setSharing(false); }}>
          <Share2 size={16} aria-hidden />{typeof navigator !== "undefined" && typeof navigator.share === "function" ? "Share link" : "Copy link"}
        </button>}
      </>}>
      {tracking ? <><strong>{trip.from} → {trip.to}</strong>
        <p>Anyone with this link can see your live ride on Fleet. Only share it with someone you trust.</p></>
        : <p role="status">The tracking link is no longer available.</p>}
    </Modal>

    <dialog ref={sign} className="rt-sign" aria-label="Name sign for your driver" onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <header><p>Show this to your driver</p><button type="button" aria-label="Close name sign" onClick={() => sign.current?.close()}><X size={22} aria-hidden="true" /></button></header>
      <div><small>Haven guest</small><strong>{name}</strong></div>
      {(driver || vehicle || car?.plateNumber) && <footer>
        {car?.plateNumber && <b>{car.plateNumber}</b>}
        <p>{car?.plateNumber && <strong>Look for this plate</strong>}<span>{[driver, vehicle].filter(Boolean).join(", ")}</span></p>
      </footer>}
    </dialog>
  </section>;
}
