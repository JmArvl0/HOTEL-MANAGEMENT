/**
 * Client-safe Transportation Service display helpers — no Supabase import, so
 * client components can import these without bundling the service-role client.
 * Server code re-exports these from lib/transportation.ts.
 */

import type { VehicleSeats } from "@/lib/fleet-pickup-input";

export type TransportationServiceType = "PICKUP" | "DROPOFF" | "ROUND_TRIP";
export type TransportationPreferences = {
  serviceType: TransportationServiceType;
  pickupLocation?: string;
  dropoffLocation?: string;
  pickupDate: string;
  pickupTime: string;
  returnLocation?: string;
  returnDate?: string;
  returnTime?: string;
  passengerCount: number;
  specialInstructions?: string;
  fleetOptions?: { sharingEnabled: boolean; ridePreferences: string[]; vehicleSeats?: VehicleSeats; luggageCount?: number };
};
export type TransportationStatus =
  | "REQUESTED" | "REVIEWED" | "SCHEDULED" | "ASSIGNED"
  | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "REJECTED";

export const TRANSPORTATION_STATUSES: TransportationStatus[] = [
  "REQUESTED", "REVIEWED", "SCHEDULED", "ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "REJECTED",
];

export type TransportationAction = "REVIEW" | "SCHEDULE" | "ASSIGN" | "START" | "COMPLETE" | "CANCEL" | "REJECT";

export type TransportationTransition = { from: TransportationStatus[]; to: TransportationStatus };

/** Mirror of the SQL transition map — display/tests only, the RPC enforces. */
export const TRANSPORTATION_TRANSITIONS: Record<TransportationAction, TransportationTransition> = {
  REVIEW: { from: ["REQUESTED"], to: "REVIEWED" },
  SCHEDULE: { from: ["REVIEWED"], to: "SCHEDULED" },
  ASSIGN: { from: ["SCHEDULED"], to: "ASSIGNED" },
  START: { from: ["ASSIGNED"], to: "IN_PROGRESS" },
  COMPLETE: { from: ["IN_PROGRESS"], to: "COMPLETED" },
  CANCEL: { from: ["REQUESTED", "REVIEWED", "SCHEDULED", "ASSIGNED", "IN_PROGRESS"], to: "CANCELLED" },
  REJECT: { from: ["REQUESTED", "REVIEWED"], to: "REJECTED" },
};

/** A round trip leaves the hotel from the outbound drop-off, even when the
 * return destination differs from the original pickup. Keys travel across screens. */
type RouteSource = {
  id: string; service_type: string; pickup_date: string; pickup_time: string;
  pickup_location: string; dropoff_location: string;
  return_date: string | null; return_time: string | null; return_location: string | null;
};
export type RideLeg = {
  id: string; kind: "pickup" | "dropoff" | "return"; date: string; time: string; from: string; to: string;
};
export function rideLegs(trip: RouteSource): RideLeg[] {
  const legs: RideLeg[] = [{
    id: trip.id + ":out", kind: trip.service_type === "DROPOFF" ? "dropoff" : "pickup",
    date: trip.pickup_date, time: trip.pickup_time.slice(0, 5), from: trip.pickup_location, to: trip.dropoff_location,
  }];
  if (trip.service_type === "ROUND_TRIP" && trip.return_date && trip.return_time) {
    legs.push({ id: trip.id + ":return", kind: "return", date: trip.return_date, time: trip.return_time.slice(0, 5),
      from: trip.dropoff_location, to: trip.return_location || "Destination unavailable" });
  }
  return legs;
}

export const canTransition = (from: string, action: TransportationAction) =>
  (TRANSPORTATION_TRANSITIONS[action].from as string[]).includes(from);

export const isTerminalStatus = (status: string) => ["COMPLETED", "CANCELLED", "REJECTED"].includes(status);

/** Customer may self-cancel only before the hotel commits resources. */
export const CUSTOMER_CANCELLABLE_STATUSES = ["REQUESTED", "REVIEWED"] as const;
export const isCustomerCancellable = (status: string) => (CUSTOMER_CANCELLABLE_STATUSES as readonly string[]).includes(status);

/** Driver/vehicle details become customer-visible once assigned. */
export const isAssignmentVisible = (status: string) =>
  ["ASSIGNED", "IN_PROGRESS", "COMPLETED"].includes(status);

export const SERVICE_TYPE_LABELS: Record<TransportationServiceType, string> = {
  PICKUP: "Airport Pickup",
  DROPOFF: "Hotel Drop-off",
  ROUND_TRIP: "Round Trip Transportation",
};

export const TRANSPORTATION_STATUS_LABELS: Record<TransportationStatus, string> = {
  REQUESTED: "Requested", REVIEWED: "Under review", SCHEDULED: "Scheduled", ASSIGNED: "Assigned",
  IN_PROGRESS: "In progress", COMPLETED: "Completed", CANCELLED: "Cancelled", REJECTED: "Rejected",
};

export function reservationTransportationHref(reservationId: string, arrange = false) {
  return `/account/transportation?${new URLSearchParams({ reservation: reservationId, ...(arrange ? { arrange: "1" } : {}) })}`;
}

export const FLEET_RIDE_STATUS_LABELS = {
  RECEIVED: "Received by Fleet", SCHEDULED: "Waiting for a driver", ASSIGNED: "Assigned", IN_TRANSIT: "In progress",
  PICKED_UP: "Guest picked up", COMPLETED: "Completed", CANCELLED: "Cancelled", REJECTED: "Rejected",
} as const;

/** Shape returned to the customer portal. staff_notes is never selected. */
export type CustomerTransportationRequest = {
  id: string; reservation_id: string; service_type: TransportationServiceType;
  pickup_location: string; dropoff_location: string; pickup_date: string; pickup_time: string;
  return_location: string | null; return_date: string | null; return_time: string | null;
  passenger_count: number; special_instructions: string | null; status: TransportationStatus;
  driver_name: string | null; vehicle_type: string | null; fare_amount: number | null;
  fare_posted_at?: string | null;
  fleetDispatched: boolean;
  fleetDelivery?: "pending" | "accepted" | "attention";
  rideUpdates: { leg: "OUTBOUND" | "RETURN"; status: keyof typeof FLEET_RIDE_STATUS_LABELS }[];
  customer_visible_notes: string | null; cancellation_reason: string | null;
  version: number; created_at: string;
  reservation?: { confirmation_number: string | null; room_type: string; check_in: string; check_out: string } | null;
};

/**
 * Fleet's fare is information only until both accounting teams agree who collects it
 * (Fleet's reply, 2026-12-29). Turn on to let Front Desk post a Fleet fare to the folio again.
 */
export const FLEET_FARE_BILLING: boolean = false;
