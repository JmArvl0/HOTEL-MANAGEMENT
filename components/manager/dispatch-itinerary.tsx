"use client";

import { ManualFollowUp } from "./manual-follow-up";
import { useRef } from "react";
import { BriefcaseBusiness, Check, Clock3, MoreHorizontal, Users } from "lucide-react";
import { TransportPickupProfile } from "@/components/customer/transport-pickup-profile";
import { cashMoney } from "@/lib/cash-shift-display";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import { deskTime } from "@/lib/haven-today";
import { actionNames, bookingRef, dispatchStatus, guestName, legLabel, nextOperation, type DispatchRow } from "@/lib/dispatch";
import { canCancelTransportation, canOperateTransportation } from "@/lib/permissions";
import { RIDE_PREFERENCES } from "@/lib/fleet-safety";
import { canTransition, FLEET_RIDE_STATUS_LABELS, SERVICE_TYPE_LABELS, TRANSPORTATION_STATUSES, TRANSPORTATION_STATUS_LABELS, type TransportationAction } from "@/lib/transportation-display";
import type { Role } from "@/lib/types";

const instructions = {
  REVIEW: "Verify the route and guest instructions before scheduling.",
  SCHEDULE: "Confirm the pickup date and time with the guest.",
  ASSIGN: "Choose a vehicle with enough seats and review the fare.",
  START: "Confirm the guest and driver are ready to leave.",
  COMPLETE: "Confirm arrival at the destination.",
};

export function DispatchItinerary({ row, role, act, stale, onLogged }: {
  row: DispatchRow; role: Role; act: (action: TransportationAction) => void; stale: boolean; onLogged: () => void;
}) {
  const { trip, legs, leg, closed, delta, late } = row;
  const more = useRef<HTMLDetailsElement>(null);
  const operate = canOperateTransportation(role);
  const fleet = trip.fleetManaged || trip.fleetDispatched;
  const action = !fleet && operate && nextOperation(trip);
  const step = closed ? "Trip summary" : row.fleet ? "Fleet needs attention" : action ? actionNames[action]
    : fleet ? "Follow Fleet progress" : "With Front Desk";
  const hint = closed ? trip.cancellation_reason || "No further trip updates required."
    : action ? instructions[action] : row.fleet && operate ? "Check each leg and record any contact with Fleet."
    : fleet ? "Check delivery, ride updates and the confirmed fare." : "Front Desk manages this local request.";
  const preferences = RIDE_PREFERENCES.filter(option => trip.ridePreferences?.includes(option.value)).map(option => option.label);
  const activity = [
    ["Requested", trip.created_at], ["Reviewed", trip.reviewed_at], ["Scheduled", trip.scheduled_at],
    ["Assigned", trip.assigned_at], ["Started", trip.started_at], ["Completed", trip.completed_at],
    [trip.status === "REJECTED" ? "Rejected" : "Cancelled", trip.cancelled_at],
  ];
  const relative = closed || row.road ? "" : late ? "Time passed" : delta === 0 ? "Due now"
    : delta !== null && delta > 0 && delta <= 60 ? `In ${delta} min` : "";
  const stage = TRANSPORTATION_STATUSES.indexOf(trip.status);
  return <aside className="si-box dp-itinerary" aria-label="Trip details">
    <header className="si-record">
      <div><small>{bookingRef(trip)} · {SERVICE_TYPE_LABELS[trip.service_type]}</small>
        <h2 tabIndex={-1}>{guestName(trip)}</h2>
      </div>
      <span className="dp-status" data-risk={row.fleet || late}>{dispatchStatus(trip)}</span>
      {!fleet && canCancelTransportation(role) && !closed && !stale && <details ref={more} className="dp-more"
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
        onKeyDown={event => { if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary")?.focus(); } }}>
        <summary aria-label="More trip actions"><MoreHorizontal size={19} /></summary>
        <div>{(["CANCEL", "REJECT"] as const).filter(key => canTransition(trip.status, key)).map(key =>
          <button key={key} type="button" onClick={() => { if (more.current) { more.current.open = false; more.current.querySelector("summary")?.focus(); } act(key); }}>
            {actionNames[key]}
          </button>)}</div>
      </details>}
    </header>
    <div className="si-body">
      <section aria-label="Itinerary" className="dp-ticket">
        <h3 className="dp-sr">Itinerary</h3>
        {legs.map(item => {
          const update = trip.rideUpdates?.find(entry => entry.leg === (item.kind === "return" ? "RETURN" : "OUTBOUND"));
          return <div className="dp-leg" key={item.id} data-current={item.id === leg.id}>
            <div className="dp-time">
              <small>{legLabel(item, legs.length > 1)} · PHT</small>
              <strong>{deskTime(item.time)}</strong>
              <small>{formatStayDate(item.date)}</small>
              {update && <b>{FLEET_RIDE_STATUS_LABELS[update.status]}</b>}
              {item.id === leg.id && relative && <b data-late={late}>{relative}</b>}
            </div>
            <ol className="dp-route">
              <li><small>From</small>{item.from}</li>
              <li><small>To</small>{item.to}</li>
            </ol>
          </div>;
        })}
        <div className="dp-passengers">
          <Users size={15} aria-hidden="true" />{trip.passenger_count} {trip.passenger_count === 1 ? "passenger" : "passengers"}
          {trip.luggageCount != null && <><BriefcaseBusiness size={15} aria-hidden="true" />{trip.luggageCount} {trip.luggageCount === 1 ? "bag" : "bags"}</>}
          <span>{fleet ? "Fleet coordinated" : "Hotel operated"}</span>
        </div>
      </section>
      <section className="dp-step" aria-label="Next operational step">
        <div>
          <small>{role === "owner" ? "Owner view · Read only" : closed ? "Trip history" : "Next step"}</small>
          {!action && <h3>{step}</h3>}<p>{hint}</p>
        </div>
        <div className="dp-controls">
          {action && <button type="button" disabled={stale} className="si-button primary" onClick={() => act(action)}>{step}</button>}
          <TransportPickupProfile requestId={trip.id} requestVersion={trip.version} staff
            canEdit={operate && !stale && !closed} canPrepare={operate && !stale} />
        </div>
      </section>
      {trip.fleetLegs?.length ? <ManualFollowUp requestId={trip.id} legs={trip.fleetLegs}
        focus={leg.kind === "return" ? "RETURN" : "OUTBOUND"} writable={operate} stale={stale} onLogged={onLogged} /> : null}
      {preferences.length > 0 && <p className="dp-note"><b>Ride preferences</b>{preferences.join(" · ")}</p>}
      {trip.special_instructions && <p className="dp-note"><b>Guest instructions</b>{trip.special_instructions}</p>}
      <dl className="si-facts dp-facts">
        <div><dt>Driver</dt><dd data-state={trip.driver_name ? "ready" : fleet ? "info" : "pending"}>
          {trip.driver_name || (fleet ? "Fleet coordination" : "Unassigned")}</dd></div>
        <div><dt>Vehicle</dt><dd data-state={trip.transport_vehicle_types?.name ? "ready" : "pending"}>
          {trip.transport_vehicle_types?.name || (fleet ? "Check Fleet" : "Unassigned")}</dd></div>
        <div><dt>Folio fare</dt><dd data-state={trip.fare_amount == null ? fleet ? "info" : "pending" : "ready"}>
          {trip.fare_amount == null ? closed ? "No fare recorded" : fleet ? "Pending Fleet confirmation" : "Pending assignment"
            : Number(trip.fare_amount) === 0 ? "No charge due" : cashMoney(trip.fare_amount) + (trip.farePosted === false ? " pending posting" : " on folio")}</dd></div>
      </dl>
      {!fleet && !["REJECTED", "CANCELLED"].includes(trip.status) && <ol className="dp-stages" aria-label="Trip progress">
        {TRANSPORTATION_STATUSES.slice(0, 6).map((status, index) => <li key={status} data-complete={stage > index || closed}
          aria-current={stage === index ? "step" : undefined}>
          <i>{(stage > index || closed) && <Check size={11} strokeWidth={3} aria-hidden="true" />}</i>
          <span>{status === "REVIEWED" ? "Reviewed" : TRANSPORTATION_STATUS_LABELS[status]}</span>
        </li>)}
      </ol>}
      {trip.customer_visible_notes && <p className="dp-note"><b>Visible to guest</b>{trip.customer_visible_notes}</p>}
      {trip.staff_notes && <details className="dp-disclosure"><summary>Internal note · Staff only</summary><p>{trip.staff_notes}</p></details>}
      <details className="dp-disclosure">
        <summary><Clock3 size={15} aria-hidden="true" /> Activity history</summary>
        <dl>{activity.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{formatHotelDateTime(value)}</dd></div>)}</dl>
        {trip.reservations?.check_in && trip.reservations.check_out &&
          <small>Stay · {formatStayDate(trip.reservations.check_in)} – {formatStayDate(trip.reservations.check_out)}</small>}
      </details>
    </div>
  </aside>;
}
