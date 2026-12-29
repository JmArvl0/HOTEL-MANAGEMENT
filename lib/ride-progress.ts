/** Client-safe ride tracking rules. Fleet owns the ride; this file only words what Fleet or Front Desk recorded. */
import { isTerminalStatus, type CustomerTransportationRequest } from "@/lib/transportation-display";

export type RideLegKey = "OUTBOUND" | "RETURN";
export type RideStage = "requested" | "accepted" | "assigned" | "started" | "pickedUp" | "completed" | "declined" | "cancelled";
export type RideLegProgress = {
  leg: RideLegKey;
  /** First applied Fleet event per status, as sent by Fleet. */
  times: Partial<Record<RideStage, string>>;
  confirmedPickup: string | null;
  /** Fleet version that took the driver away. Set only while the ride waits for a new one. */
  waitingSince?: number;
  /** Fleet version that last moved an already confirmed pickup time. */
  movedAt?: number;
  /** Stars already given, or null when the guest can still rate. Absent when unknown. */
  rating?: number | null;
};
export type RideProgress = { signature: string; travelerName: string | null; legs: RideLegProgress[] };

export const RIDE_STEPS: { stage: RideStage; label: string }[] = [
  { stage: "requested", label: "Requested" },
  { stage: "accepted", label: "Booked" },
  { stage: "assigned", label: "Driver assigned" },
  { stage: "started", label: "Ride started" },
  { stage: "pickedUp", label: "Picked up" },
  { stage: "completed", label: "Dropped off" },
];

/** "Booked" and "Picked up" show only when Fleet reported them: it usually goes straight to a driver, and can switch pickup reporting off. */
export const rideSteps = (stage: RideStage, times: Partial<Record<RideStage, string>>) =>
  RIDE_STEPS.filter(step => (step.stage !== "accepted" && step.stage !== "pickedUp") || stage === step.stage || Boolean(times[step.stage]));

export const FLEET_STAGE: Record<string, RideStage> = {
  RECEIVED: "requested", ACCEPTED: "accepted", SCHEDULED: "accepted", ASSIGNED: "assigned",
  IN_TRANSIT: "started", PICKED_UP: "pickedUp", COMPLETED: "completed", CANCELLED: "cancelled", REJECTED: "declined",
};
const LOCAL_STAGE: Record<string, RideStage> = {
  REQUESTED: "requested", REVIEWED: "requested", SCHEDULED: "accepted", ASSIGNED: "assigned",
  IN_PROGRESS: "started", COMPLETED: "completed", CANCELLED: "cancelled", REJECTED: "declined",
};

/** A closed request wins; otherwise Fleet's own update for this leg, then the hotel's record. */
export function rideStage(request: Pick<CustomerTransportationRequest, "status" | "rideUpdates">, leg: RideLegKey): RideStage {
  if (isTerminalStatus(request.status)) return LOCAL_STAGE[request.status];
  const update = request.rideUpdates.find(item => item.leg === leg);
  return (update && FLEET_STAGE[update.status]) ?? LOCAL_STAGE[request.status] ?? "requested";
}

export const isRideOver = (stage: RideStage) => ["completed", "declined", "cancelled"].includes(stage);
export const rideLegKeys = (serviceType: string): RideLegKey[] => serviceType === "ROUND_TRIP" ? ["OUTBOUND", "RETURN"] : ["OUTBOUND"];

/** Hotel wall-clock time (Manila has no daylight saving). */
export function hotelInstant(date: string | null, time: string | null): number | null {
  if (!date || !time) return null;
  const value = Date.parse(`${date}T${time.slice(0, 5)}:00+08:00`);
  return Number.isNaN(value) ? null : value;
}

export const REMINDER_WINDOW_MS = 40 * 60_000;
export const LATE_AFTER_MS = 10 * 60_000;

/** Pickup is near or has passed without a start. Only a booked ride can be either. */
export function pickupTiming(stage: RideStage, pickup: number | null, now: number): "soon" | "late" | null {
  if (pickup === null || (stage !== "accepted" && stage !== "assigned")) return null;
  const left = pickup - now;
  if (left < -LATE_AFTER_MS) return "late";
  return left <= REMINDER_WINDOW_MS ? "soon" : null;
}

/** Anything that should make an open page reload its ride. */
export function rideSignature(status: string, version: number, links: { leg: string; partner_status: string | null; partner_version: number; needs_review: boolean }[]) {
  return [`${status}:${version}`, ...links.map(link => `${link.leg}:${link.partner_status ?? ""}:${link.partner_version}:${link.needs_review}`).sort()].join("|");
}

export type RideCopy = { title: string; text: string; attention?: boolean };

/** One headline and one sentence per state. Only "pickedUp" may say the guest is in the car: "started" means the driver set off. */
export function rideCopy({ stage, timing, minutes, driver, toHotel, delivery, reason, waiting }: {
  stage: RideStage; timing: "soon" | "late" | null; minutes: number; driver: string | null; toHotel: boolean;
  delivery?: CustomerTransportationRequest["fleetDelivery"]; reason?: string | null; waiting?: boolean;
}): RideCopy {
  if (timing === "late") return { title: "Your pickup time has passed", text: "The start of this ride is not confirmed yet. Contact Front Desk if you can’t find your driver.", attention: true };
  if (timing === "soon") return {
    title: minutes > 0 ? `${minutes} ${minutes === 1 ? "minute" : "minutes"} to pickup` : "It’s time for your pickup",
    text: waiting ? "We’re finding you a new driver. Front Desk can help." : driver ? "Match the plate number before you get in." : "Your driver’s details are not here yet. Front Desk can help.",
  };
  const first = driver?.split(/\s+/)[0];
  switch (stage) {
    case "accepted": if (waiting) return { title: "We’re finding you a new driver", text: "Your ride is still booked. We’ll tell you who will drive." };
      return { title: "Your ride is booked", text: "Your driver’s name and car come next." };
    case "assigned": return { title: first ? `${first} will pick you up` : "Your driver is assigned", text: "Match the plate number before you get in." };
    case "started": return { title: "Your ride has started", text: "Match the plate number before you get in." };
    case "pickedUp": return { title: "You’re on your way", text: toHotel ? "We’ll see you at Haven soon." : "Have a safe trip." };
    case "completed": return toHotel ? { title: "Welcome to Haven", text: "Your ride is complete. Front Desk is ready for you." } : { title: "You’ve arrived", text: "Your ride is complete. Thank you for staying with us." };
    case "declined": return { title: "This ride can’t be arranged", text: reason || "Ask Front Desk for another time or car.", attention: true };
    case "cancelled": return { title: "This ride was cancelled", text: reason || "Your hotel reservation stays confirmed." };
    default:
      if (delivery === "attention") return { title: "Your ride is not confirmed yet", text: "Fleet has not confirmed this request. Ask Front Desk if you need the car soon.", attention: true };
      if (delivery === "pending") return { title: "We’re sending your request", text: "You can close this page. We’ll tell you when your driver is assigned." };
      return { title: "We have your request", text: "You can close this page. We’ll tell you when your driver is assigned." };
  }
}
