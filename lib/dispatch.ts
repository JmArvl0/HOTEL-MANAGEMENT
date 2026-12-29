import type { FollowUp } from "./transportation-follow-up";
import { HOTEL_TIME_ZONE } from "./format";
import { FLEET_RIDE_STATUS_LABELS, rideLegs, canTransition, isTerminalStatus, TRANSPORTATION_STATUS_LABELS, type TransportationAction, type TransportationStatus, type CustomerTransportationRequest, type RideLeg } from "./transportation-display";

export type FleetLegSummary = {
  linked?: boolean;
  reference?: string | null;
  latest?: FollowUp;
  leg: "OUTBOUND" | "RETURN";
  delivery: "review" | "received" | "sending" | "queued" | "unconfirmed" | "local";
  status: CustomerTransportationRequest["rideUpdates"][number]["status"] | null;
  reconciliation: "delivery" | "past_pickup" | "declined" | null;
};

export type StaffTrip = {
  id: string; reservation_id: string; service_type: "PICKUP" | "DROPOFF" | "ROUND_TRIP";
  pickup_location: string; dropoff_location: string; pickup_date: string; pickup_time: string;
  return_location: string | null; return_date: string | null; return_time: string | null;
  passenger_count: number; special_instructions: string | null; status: TransportationStatus;
  driver_name: string | null; fare_amount: number | null; staff_notes: string | null; customer_visible_notes: string | null;
  luggageCount?: number | null;
  ridePreferences?: string[];
  rideUpdates?: CustomerTransportationRequest["rideUpdates"];
  reviewed_at?: string | null; scheduled_at?: string | null; assigned_at?: string | null;
  started_at?: string | null; cancelled_at?: string | null;
  fleetDispatched?: boolean;
  fleetManaged?: boolean;
  fleetAttention?: boolean;
  fleetAccepted?: boolean;
  fleetLegs?: FleetLegSummary[];
  farePosted?: boolean;
  cancellation_reason: string | null; completed_at: string | null; version: number; created_at: string;
  transport_vehicle_types?: { name: string } | null;
  reservations?: { confirmation_number: string | null; guest_name: string | null; check_in: string; check_out: string } | null;
};
export type VehicleType = { id: string; name: string; seats: number; description: string | null; base_fare: number; booking_fee: number };

export type DispatchQueue = "today" | "waiting" | "planning" | "road" | "fleet" | "upcoming" | "history" | "followups" | "all";
export const dispatchQueues: Record<DispatchQueue, string> = {
  today: "Today’s trips", waiting: "Awaiting confirmation", planning: "Local requests", road: "On the road", fleet: "Needs attention",
  followups: "Open follow-ups", upcoming: "Upcoming", history: "History", all: "All",
};

export const actionNames: Record<TransportationAction, string> = {
  REVIEW: "Review request", SCHEDULE: "Schedule trip", ASSIGN: "Assign driver & vehicle",
  START: "Start trip", COMPLETE: "Complete trip", CANCEL: "Cancel trip", REJECT: "Reject request",
};
const operations = ["REVIEW", "SCHEDULE", "ASSIGN", "START", "COMPLETE"] as const;
export const guestName = (trip: StaffTrip) => trip.reservations?.guest_name || "Guest";
export const bookingRef = (trip: StaffTrip) => trip.reservations?.confirmation_number || trip.reservation_id;
export const legLabel = (leg: RideLeg, round: boolean) => leg.kind === "return" ? "Return"
  : round ? "Outbound" : leg.kind === "dropoff" ? "Drop-off" : "Pickup";

const date = new Intl.DateTimeFormat("en-CA", { timeZone: HOTEL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const time = new Intl.DateTimeFormat("en-GB", { timeZone: HOTEL_TIME_ZONE, hourCycle: "h23", hour: "2-digit", minute: "2-digit" });
export function hotelClock(at: Date) {
  return { today: date.format(at), now: time.format(at) };
}
const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

const activeFleetLeg = (trip: StaffTrip) => trip.rideUpdates?.find(update => update.status === "IN_TRANSIT" || update.status === "PICKED_UP")?.leg;

export function dispatchStatus(trip: StaffTrip) {
  if (isTerminalStatus(trip.status)) return TRANSPORTATION_STATUS_LABELS[trip.status];
  if (!trip.fleetManaged && !trip.fleetDispatched) return TRANSPORTATION_STATUS_LABELS[trip.status];
  if (trip.fleetAttention) return "Fleet needs attention";
  if (activeFleetLeg(trip)) return "On the road";
  const legs = trip.fleetLegs;
  const status = legs?.[0]?.status;
  if (status && legs?.every(leg => leg.status === status)) {
    return FLEET_RIDE_STATUS_LABELS[status];
  }
  if (legs?.some(leg => leg.status)) return "View Fleet updates";
  return trip.fleetAccepted ? "Received by Fleet" : "Sending to Fleet";
}

export function nextOperation(trip: StaffTrip) {
  if (trip.fleetManaged || trip.fleetDispatched && ["REVIEWED", "SCHEDULED"].includes(trip.status)) return;
  return operations.find(action => canTransition(trip.status, action));
}

function awaitingConfirmation(item: FleetLegSummary) {
  return !item.reconciliation && (item.status === "RECEIVED" ||
    (!item.status && ["sending", "queued", "unconfirmed"].includes(item.delivery)));
}

export function dispatchRide(trip: StaffTrip) {
  const legs = rideLegs(trip);
  const closed = isTerminalStatus(trip.status);
  const fleet = !closed && Boolean(trip.fleetAttention);
  const waiting = !closed && Boolean(trip.fleetLegs?.some(awaitingConfirmation));
  const planning = (!closed && !trip.fleetManaged && !trip.fleetDispatched &&
    ["REQUESTED", "REVIEWED", "SCHEDULED"].includes(trip.status));
  const followups = Boolean(trip.fleetLegs?.some(item => item.latest && item.latest.action !== "RESOLVED"));
  const search = [trip.fleetLegs?.map(item => item.reference).join(" "), trip.id, trip.reservation_id, guestName(trip), bookingRef(trip), trip.driver_name,
    trip.transport_vehicle_types?.name, trip.pickup_location, trip.dropoff_location, trip.return_location].join(" ").toLowerCase();
  const road = !closed && (trip.status === "IN_PROGRESS" || Boolean(activeFleetLeg(trip)));
  return { id: trip.id, trip, legs, closed, fleet, waiting, planning, road, followups, search };
}
type Ride = ReturnType<typeof dispatchRide>;

export function dispatchBoard(rides: Ride[], clock: ReturnType<typeof hotelClock>) {
  const { today, now } = clock;
  const counts = { waiting: 0, followups: 0, today: 0, planning: 0, road: 0, fleet: 0, upcoming: 0, history: 0, all: rides.length };
  let movements = 0, nextHour = 0, unassigned = 0;
  const rows = rides.map(ride => {
    const { closed, legs, planning, fleet, road, trip } = ride;
    const todayLegs = closed ? [] : legs.filter(leg => leg.date === today);
    const upcoming = !closed && legs.some(leg => leg.date > today);
    if (todayLegs.length) counts.today++;
    if (upcoming) counts.upcoming++;
    if (planning) counts.planning++;
    if (ride.waiting) counts.waiting++;
    if (fleet) counts.fleet++;
    if (ride.followups) counts.followups++;
    if (closed) counts.history++;
    if (road) counts.road++;
    if (planning && trip.status === "SCHEDULED" && !fleet) unassigned++;
    movements += todayLegs.length;
    for (const leg of todayLegs) {
      const delta = minutes(leg.time) - minutes(now);
      if (delta >= 0 && delta <= 60) nextHour++;
    }
    return { ...ride, today: todayLegs.length > 0, upcoming };
  });
  return { rows, counts, movements, nextHour, unassigned, today, now };
}
type Board = ReturnType<typeof dispatchBoard>;

const groupOrder = ["Needs attention", "On the road", "Next hour", "Later today", "Upcoming", "History"] as const;

export function dispatchRows(board: Board, queue: DispatchQueue, service: string, term: string, target?: string) {
  const { today, now } = board;
  const query = term.trim().toLowerCase();
  const rows = board.rows.filter(row => {
    if (service !== "all" && row.trip.service_type !== service || query && !row.search.includes(query)) return false;
    if (queue === "all") return true;
    return queue === "history" ? row.closed : row[queue];
  }).map(row => {
    const { legs, closed, road } = row;
    const eligible = queue === "upcoming" ? legs.filter(l => l.date > today)
      : queue === "today" ? legs.filter(l => l.date === today) : legs;
    const inTransit = activeFleetLeg(row.trip);
    const active = inTransit && !closed ? eligible.find(l => (l.kind === "return") === (inTransit === "RETURN")) : undefined;
    const exception = queue === "waiting" ? row.trip.fleetLegs?.find(awaitingConfirmation)
      : queue === "followups" ? row.trip.fleetLegs?.find(item => item.latest && item.latest.action !== "RESOLVED")
      : queue === "fleet" ? row.trip.fleetLegs?.find(item => item.reconciliation) : undefined;
    const flagged = exception && eligible.find(l => (l.kind === "return") === (exception.leg === "RETURN"));
    const leg = eligible.find(l => l.id === target) ?? flagged ?? active ?? (closed ? eligible[0] :
      eligible.find(l => l.date === today && l.time >= now) ?? eligible.find(l => l.date === today)
      ?? eligible.find(l => l.date > today) ?? eligible[eligible.length - 1]);
    const delta = leg.date === today ? minutes(leg.time) - minutes(now) : null;
    const late = !closed && !road && (leg.date < today || (delta !== null && delta < 0));
    const soon = delta !== null && delta >= 0 && delta <= 60;
    const urgent = !road && (late || row.fleet || soon && row.planning);
    const rank = closed ? 5 : urgent ? 0 : road ? 1 : soon ? 2 : leg.date === today ? 3 : 4;
    return { ...row, leg, group: groupOrder[rank], late, delta, rank };
  });
  return rows.sort((a, b) => {
    const order = a.leg.date.localeCompare(b.leg.date) || a.leg.time.localeCompare(b.leg.time);
    return a.rank - b.rank || (a.closed ? -order : order) || a.id.localeCompare(b.id);
  });
}
export type DispatchRow = ReturnType<typeof dispatchRows>[number];
