"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Ban, CarFront, CheckCircle2, ChevronRight, CircleAlert, Clock3, Hotel, MapPin, Navigation, Repeat2 } from "lucide-react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { RideTracker } from "@/components/customer/ride-tracker";
import { RideIllustration, RideTime, rideLabel } from "@/components/customer/ride-pass";
import { TransportPickupProfile } from "@/components/customer/transport-pickup-profile";
import { formatHotelDateTime } from "@/lib/format";
import type { Point } from "@/lib/ride-map";
import { hotelInstant, isRideOver, rideLegKeys, rideStage, type RideLegKey, type RideProgress } from "@/lib/ride-progress";
import { isCustomerCancellable, rideLegs, type CustomerTransportationRequest } from "@/lib/transportation-display";
import { stayLabel } from "./service-stay";
import "./ride-pass.css";

const filters = [["all", "All"], ["active", "Active"], ["completed", "Completed"], ["closed", "Closed"]] as const;
type FilterKey = typeof filters[number][0];

/** Fleet can finish a ride before the hotel's own record closes, so the group follows the legs. */
export function rideGroup(request: CustomerTransportationRequest): Exclude<FilterKey, "all"> {
  const stages = rideLegKeys(request.service_type).map(leg => rideStage(request, leg));
  if (stages.some(stage => !isRideOver(stage))) return "active";
  return stages.includes("completed") ? "completed" : "closed";
}

/** The leg the guest needs next: the first one that is not finished. */
export function currentLeg(request: CustomerTransportationRequest): RideLegKey {
  const legs = rideLegKeys(request.service_type);
  return legs.find(leg => !isRideOver(rideStage(request, leg))) ?? legs[legs.length - 1];
}

const states = {
  requested: ["Requested", Clock3], accepted: ["Booked", CheckCircle2], assigned: ["Driver assigned", CarFront],
  started: ["Driver on the way", Navigation], pickedUp: ["Picked up", Navigation],
  completed: ["Completed", CheckCircle2], declined: ["Declined", CircleAlert], cancelled: ["Cancelled", Ban],
} as const;

function rowFor(request: CustomerTransportationRequest, progress?: RideProgress) {
  const leg = currentLeg(request);
  const trip = rideLegs(request)[leg === "RETURN" ? 1 : 0];
  const record = progress?.legs.find(item => item.leg === leg);
  const confirmed = record?.confirmedPickup ? Date.parse(record.confirmedPickup) : NaN;
  const pickup = Number.isFinite(confirmed) ? confirmed : trip ? hotelInstant(trip.date, trip.time) : null;
  const stage = rideStage(request, leg);
  const group = rideGroup(request);
  const roundTrip = request.service_type === "ROUND_TRIP";
  const Icon = roundTrip ? Repeat2 : trip?.kind === "pickup" ? Hotel : MapPin;
  const [label, StateIcon] = states[stage];
  const attention = stage === "requested" && request.fleetDelivery === "attention";
  const waiting = stage === "accepted" && record?.waitingSince;
  return {
    id: request.id, group, pickup, Icon, StateIcon: attention ? CircleAlert : StateIcon,
    place: trip ? trip.kind === "pickup" ? trip.from : trip.to : "Return destination unavailable",
    caption: trip ? rideLabel(trip, roundTrip) : "Round trip",
    status: attention ? "Needs attention" : waiting ? "Finding a new driver" : label,
    tone: attention ? "attention" : stage,
  };
}

const canCancel = (request: CustomerTransportationRequest) =>
  isCustomerCancellable(request.status) && !request.fleetDispatched;

export function TransportationRequestList({
  requests, progress, hotel = null, guestName = "", initialRide, canRequest = true,
}: {
  requests: CustomerTransportationRequest[];
  progress?: Record<string, RideProgress>;
  hotel?: Point | null;
  guestName?: string;
  initialRide?: string;
  canRequest?: boolean;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [confirming, setConfirming] = useState<CustomerTransportationRequest | null>(null);
  const [picked, setPicked] = useState<{ id: string; leg?: RideLegKey } | null>(initialRide ? { id: initialRide } : null);
  const selected = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => requests.map(request => rowFor(request, progress?.[request.id])), [requests, progress]);
  const visible = filter === "all" ? rows : rows.filter(row => row.group === filter);
  const next = rows.reduce<number>((at, row, index) => {
    if (row.group !== "active") return at;
    return at === -1 || (row.pickup ?? Infinity) < (rows[at].pickup ?? Infinity) ? index : at;
  }, -1);
  const shown = (picked && requests.find(request => request.id === picked.id)) ?? requests[next] ?? requests[0];

  function refreshRide() {
    router.refresh();
    // The notice is written right after Fleet's update is saved.
    window.setTimeout(() => window.dispatchEvent(new Event("haven-notifications-changed")), 1500);
  }

  function choose(id: string) {
    setPicked({ id });
    requestAnimationFrame(() => {
      selected.current?.focus({ preventScroll: true });
      selected.current?.scrollIntoView?.({ block: "start" });
    });
  }

  if (!shown) return (
    <section className="rp-empty" id="ride-history">
      <RideIllustration />
      <h2>No rides yet</h2>
      {canRequest
        ? <p>Plan a pickup, drop-off or round trip for your stay.</p>
        : <><p>Rides require a confirmed or current stay.</p><Link href="/my-reservations" className="btn btn-soft">My reservations</Link></>}
    </section>
  );

  const legs = rideLegKeys(shown.service_type);
  const leg = picked?.id === shown.id && picked.leg ? picked.leg : currentLeg(shown);
  const stay = shown.reservation ? stayLabel({ ...shown.reservation, id: shown.reservation_id }) : shown.reservation_id;
  const manage = (
    <>
      <dl className="rt-facts">
        <div><dt>Stay</dt><dd>{stay}</dd></div>
        {shown.customer_visible_notes && <div><dt>Front Desk</dt><dd>{shown.customer_visible_notes}</dd></div>}
        {shown.special_instructions && <div><dt>Your notes</dt><dd>{shown.special_instructions}</dd></div>}
      </dl>
      <div className="rp-manage">
        <TransportPickupProfile requestId={shown.id} requestVersion={shown.version} />
        {canCancel(shown) && (
          <button type="button" className="btn btn-soft rp-cancel" aria-haspopup="dialog" onClick={() => setConfirming(shown)}>
            <Ban size={16} aria-hidden="true" />Cancel ride
          </button>
        )}
      </div>
    </>
  );

  return (
    <div className="rp-board">
      <div ref={selected} id="ride-detail" className="rp-selected" tabIndex={-1} role="region" aria-label="Selected ride">
        {legs.length > 1 && (
          <SlidingRail className="rp-legs" role="group" aria-label="Choose a ride" active={leg}>
            {legs.map(key => (
              <button key={key} type="button" aria-pressed={key === leg} onClick={() => setPicked({ id: shown.id, leg: key })}>
                {key === "RETURN" ? "Return ride" : "Outbound ride"}
              </button>
            ))}
          </SlidingRail>
        )}
        <RideTracker key={`${shown.id}:${leg}`} request={shown} progress={progress?.[shown.id]} leg={leg} hotel={hotel}
          guestName={guestName} onChange={refreshRide} manage={manage} />
      </div>
      <section className="rp-rides" aria-labelledby="ride-history">
        <header>
          <h2 id="ride-history">Your rides</h2>
          {rows.length > 1 && (
            <SlidingRail active={filter} role="group" aria-label="Filter transportation requests">
              {filters.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={key === filter} onClick={() => setFilter(key)}>{label}</button>
              ))}
            </SlidingRail>
          )}
        </header>
        {visible.length ? (
          <ul>
            {visible.map(({ id, pickup, Icon, StateIcon, place, caption, status, tone }) => (
              <li key={id}>
                <button type="button" aria-pressed={id === shown.id} onClick={() => choose(id)}>
                  <RideTime pickup={pickup} />
                  <span className="rp-row-icon"><Icon size={20} aria-hidden="true" /></span>
                  <span className="rp-row-route"><b>{place}</b><small>{caption}</small></span>
                  <span className="rp-state" data-state={tone}><StateIcon size={15} aria-hidden="true" />{status}</span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rp-empty" role="status">
            <p>No rides match this filter.</p>
            <button type="button" className="btn btn-soft" onClick={() => setFilter("all")}>Show all rides</button>
          </div>
        )}
      </section>
      {confirming && (
        <CancelRide request={confirming} onClose={() => setConfirming(null)} onCancelled={refreshRide}
          changed={confirming.id !== shown.id || confirming.version !== shown.version || !canCancel(shown)} />
      )}
    </div>
  );
}

function CancelRide({ request, changed, onClose, onCancelled }: {
  request: CustomerTransportationRequest;
  changed: boolean;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const keep = useRef<HTMLButtonElement>(null);

  async function cancel() {
    if (busy || changed || !canCancel(request)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetchPublic(`/api/account/transportation/${request.id}/cancel`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedVersion: request.version }),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        setError(userMessage(body.error, "Unable to cancel this request."));
        return;
      }
      onClose();
      onCancelled();
    } catch {
      setError("We couldn’t confirm the cancellation. Refresh this page to check your ride.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal isOpen title="Cancel this ride?" size="sm" className="rp-cancel-modal" onClose={onClose}
      initialFocusRef={keep} closeOnOverlayClick={!busy} closeOnEscape={!busy} showCloseButton={!busy}
      footer={<>
        <button ref={keep} type="button" className="btn btn-soft" disabled={busy} onClick={onClose}>{changed ? "Review ride" : "Keep ride"}</button>
        <button type="button" className="btn btn-accent danger-action" disabled={busy || changed} onClick={cancel}>
          {busy ? "Cancelling…" : "Cancel ride"}
        </button>
      </>}>
      <div className="rp-cancellation">
        {rideLegs(request).map(trip => (
          <div key={trip.id}>
            <strong>{trip.from} → {trip.to}</strong>
            <span>{formatHotelDateTime(hotelInstant(trip.date, trip.time))}</span>
          </div>
        ))}
        <p>{request.service_type === "ROUND_TRIP" && "This cancels both rides. "}Your hotel reservation won’t change.</p>
        {(changed || error) && <HavenErrorAlert title="Cancellation needs attention"
          body={changed ? "This ride has changed. Review its latest details." : error} variant="customer" />}
      </div>
    </Modal>
  );
}
