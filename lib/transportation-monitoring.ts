import type { FollowUp } from "./transportation-follow-up";
import type { FleetLegSummary } from "./dispatch";
import { fleetRideUpdates, getFleetDeliveryState, wasDispatchedToFleet, type FleetGuestUpdate } from "./transportation";
import { isTerminalStatus, type TransportationStatus } from "./transportation-display";

type Trip = { status: TransportationStatus; pickup_date: string; return_date: string | null; service_type: string };

/** A receipt proves delivery only. Past pickups require verification, never an automatic transition. */
export function staffFleetSummary(trip: Trip, links: (FleetGuestUpdate & { fleet_reference?: string | null; transportation_follow_up_log?: FollowUp[] })[], today: string) {
  const delivery = getFleetDeliveryState(links);
  const fleetDispatched = wasDispatchedToFleet(links);
  const rideUpdates = fleetRideUpdates(trip.status, links);
  const expected = trip.service_type === "ROUND_TRIP" ? ["OUTBOUND", "RETURN"] as const : ["OUTBOUND"] as const;
  const fleetLegs: FleetLegSummary[] = !delivery && !fleetDispatched ? [] : expected.map(leg => {
    const link = links.find(item => item.leg === leg);
    const item = [link?.fleet_transport_outbox].flat()[0];
    const status = rideUpdates.find(update => update.leg === leg)?.status ?? null;
    const date = leg === "RETURN" ? trip.return_date : trip.pickup_date;
    const state = !item || link?.needs_review || item.state === "NEEDS_REVIEW" || item.state === "FAILED" ? "review"
      : item.state === "SENT" ? "received" : item.state === "SENDING" ? "sending"
      : item.attempts ? "unconfirmed" : item.auto_dispatch ? "queued" : "local";
    const reconciliation = isTerminalStatus(trip.status) ? null
      : state === "review" || (state === "received" && !status) ? "delivery"
      : status === "REJECTED" || status === "CANCELLED" ? "declined"
      : date && date < today && status !== "COMPLETED" ? "past_pickup" : null;
    return { leg, delivery: state, status, reconciliation, reference: link?.fleet_reference, latest: link?.transportation_follow_up_log?.[0], linked: Boolean(link && (item?.auto_dispatch || item?.attempts)) };
  });
  return {
    fleetLegs, rideUpdates, fleetDispatched, fleetManaged: Boolean(delivery),
    fleetAttention: fleetLegs.some(leg => leg.reconciliation !== null),
    fleetAccepted: fleetLegs.length > 0 && fleetLegs.every(leg => leg.delivery === "received"),
  };
}
