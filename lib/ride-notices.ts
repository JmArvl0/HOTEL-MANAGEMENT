/**
 * Guest notices for Fleet ride updates and the reminder before pickup.
 *
 * Every notice has a fixed id made from its event, so a repeated callback, a
 * second reminder run or two open tabs can never tell the guest twice. Notices
 * reuse the existing transportation types, so no schema change is needed.
 * Like recordNotification, nothing here may fail the Fleet callback.
 */
import { createHash } from "node:crypto";
import { escapeEmailText, guestEmailHtml } from "@/lib/email";
import { deliverGuestEmail } from "@/lib/guest-email-delivery";
import { logServerError } from "@/lib/server-errors";
import type { supabase } from "@/lib/supabase";
import { legProgress, type RideEvent } from "@/lib/ride-progress-server";
import { hotelInstant, pickupTiming, rideStage, type RideLegKey, type RideStage } from "@/lib/ride-progress";
import type { CustomerTransportationRequest } from "@/lib/transportation-display";
import { fleetRideUpdates } from "@/lib/transportation";

type Client = NonNullable<typeof supabase>;
type Trip = Pick<CustomerTransportationRequest, "id" | "status" | "service_type" | "pickup_location" | "dropoff_location" | "pickup_date" | "pickup_time" | "return_date" | "return_time">;
type Stay = { user_id: string | null; guest_email: string | null; status: string };
type Link = { id: string; leg: RideLegKey; partner_status: string | null; needs_review: boolean; guest_safety: { assignment_reference?: string | null; driver?: { name?: string } | null; vehicle?: { plate_number?: string | null; description?: string | null } | null } | null };
export type RideNotice = { key: string; tone: "good" | "attention"; title: string; detail: string; email: boolean };

const clock = (at: number) => new Date(at).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });

const pickupPlace = (trip: Trip, leg: RideLegKey) => leg === "RETURN" ? trip.dropoff_location : trip.pickup_location;
export const requestedPickup = (trip: Trip, leg: RideLegKey) => leg === "RETURN"
  ? hotelInstant(trip.return_date, trip.return_time) : hotelInstant(trip.pickup_date, trip.pickup_time);

/** What the guest is told for one stage. Nothing for "requested": they just pressed the button. */
export function stageNotice(stage: RideStage, trip: Trip, leg: RideLegKey, pickup: number | null, safety: Link["guest_safety"], waitingSince?: number): RideNotice | null {
  const ride = leg === "RETURN" ? "return ride" : "ride";
  const when = pickup === null ? "" : `${clock(pickup)}, `;
  if (stage === "accepted" && waitingSince) return { key: `waiting:${waitingSince}`, tone: "attention", title: `We’re finding a new driver for your ${ride}`, detail: "Your ride is still booked. We’ll tell you who will drive.", email: true };
  if (stage === "accepted") return { key: "accepted", tone: "good", title: `Your ${ride} is booked`, detail: `${when}${pickupPlace(trip, leg)}`, email: true };
  if (stage === "assigned") {
    if (!safety?.driver?.name) return null;
    const car = [safety.vehicle?.description, safety.vehicle?.plate_number && `plate ${safety.vehicle.plate_number}`].filter(Boolean).join(", ");
    // A new assignment is a new event: the guest must hear about a different driver.
    return { key: `assigned:${safety.assignment_reference ?? ""}`, tone: "good", title: `${safety.driver.name} will drive your ${ride}`, detail: car || "Open your ride for the details.", email: true };
  }
  if (stage === "started") return { key: "started", tone: "good", title: `Your ${ride} has started`, detail: "Open your ride to follow it.", email: false };
  if (stage === "pickedUp") return { key: "pickedUp", tone: "good", title: "You’ve been picked up", detail: "Have a safe ride.", email: false };
  if (stage === "completed") return { key: "completed", tone: "good", title: `Your ${ride} is complete`, detail: "Thank you for riding with us.", email: false };
  if (stage === "declined") return { key: "declined", tone: "attention", title: `Fleet can’t take your ${ride}`, detail: "Ask Front Desk for another time or car.", email: true };
  if (stage === "cancelled") return { key: "cancelled", tone: "attention", title: `Your ${ride} was cancelled`, detail: "Ask Front Desk if you still need a car.", email: true };
  return null;
}

/** Fleet moved a pickup time the guest already knew. */
export function movedNotice(stage: RideStage, trip: Trip, leg: RideLegKey, pickup: number | null, movedAt?: number): RideNotice | null {
  if (!movedAt || pickup === null || (stage !== "accepted" && stage !== "assigned")) return null;
  return { key: `moved:${movedAt}`, tone: "good", title: `New pickup time: ${clock(pickup)}`, detail: pickupPlace(trip, leg), email: true };
}

export function reminderNotice(stage: RideStage, trip: Trip, leg: RideLegKey, pickup: number | null, now: number, plate?: string | null): RideNotice | null {
  if (pickup === null || pickup < now || pickupTiming(stage, pickup, now) !== "soon") return null;
  // Keyed by the pickup time, so a moved pickup gets its own reminder.
  return { key: `reminder:${new Date(pickup).toISOString()}`, tone: "good", title: `Pickup at ${clock(pickup)}`,
    detail: `${pickupPlace(trip, leg)}${plate ? `. Look for plate ${plate}` : ""}`, email: true };
}

/** Deterministic UUID, so the primary key itself refuses a second copy. */
export function noticeId(requestId: string, leg: RideLegKey, key: string) {
  const hex = createHash("sha256").update(`ride-notice:${requestId}:${leg}:${key}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

async function send(client: Client, trip: Trip, stay: Stay, leg: RideLegKey, notice: RideNotice) {
  const id = noticeId(trip.id, leg, notice.key);
  const { data, error } = await client.from("notifications").upsert({
    id, user_id: stay.user_id, type: notice.tone === "good" ? "transportation_scheduled" : "transportation_cancelled",
    title: notice.title, detail: notice.detail, href: `/account/transportation?ride=${trip.id}`,
  }, { onConflict: "id", ignoreDuplicates: true }).select("id");
  if (error) { logServerError("ride notice insert failed", error); return false; }
  if (!data?.length) return false;
  // Plate numbers stay behind sign-in; the email only points to the ride page.
  if (notice.email && stay.guest_email) {
    const body = notice.key.startsWith("assigned:") ? "Sign in to see the car and plate number before pickup." : notice.key.startsWith("reminder:") || notice.key.startsWith("moved:") ? pickupPlace(trip, leg) : notice.detail;
    const result = await deliverGuestEmail(`ride-notice:${id}`, { to: stay.guest_email, subject: `Haven: ${notice.title}`, html: guestEmailHtml(notice.title, `<p>${escapeEmailText(body)}</p>`) });
    if (result === "error") console.error("ride notice email failed");
  }
  return true;
}

const TRIP_COLUMNS = "id,status,service_type,pickup_location,dropoff_location,pickup_date,pickup_time,return_date,return_time,reservations!inner(user_id,guest_email,status),fleet_transport_links(id,leg,partner_status,needs_review,guest_safety)";

/** Bring one request's notices up to date. Safe to repeat. Returns how many were new. */
async function syncTrip(client: Client, row: Trip & { reservations: unknown; fleet_transport_links: unknown }, now: number) {
  const stay = [row.reservations].flat()[0] as Stay | undefined;
  if (!stay?.user_id || !["confirmed", "checked_in", "checked_out"].includes(stay.status)) return 0;
  const links = (row.fleet_transport_links ?? []) as Link[];
  let events: RideEvent[] = [];
  if (links.length) {
    const inbox = await client.from("fleet_transport_inbox").select("link_id,payload").eq("outcome", "APPLIED").in("link_id", links.map(link => link.id));
    if (inbox.error) throw new Error("RIDE_NOTICE_LOOKUP_FAILED");
    events = (inbox.data ?? []) as RideEvent[];
  }
  let sent = 0;
  const legs: RideLegKey[] = row.service_type === "ROUND_TRIP" ? ["OUTBOUND", "RETURN"] : ["OUTBOUND"];
  for (const leg of legs) {
    const link = links.find(item => item.leg === leg);
    if (link?.needs_review) continue;
    const updates = fleetRideUpdates(row.status, links);
    const stage = rideStage({ status: row.status, rideUpdates: updates }, leg);
    const progress = link ? legProgress(leg, events.filter(event => event.link_id === link.id)) : null;
    const confirmed = progress?.confirmedPickup;
    const pickup = confirmed ? Date.parse(confirmed) : requestedPickup(row, leg);
    // Hotel-run rides already notify from the staff transition; only Fleet stages are announced here.
    const fleetStage = updates.some(update => update.leg === leg);
    const notices = [fleetStage ? stageNotice(stage, row, leg, pickup, link?.guest_safety ?? null, progress?.waitingSince) : null,
      fleetStage ? movedNotice(stage, row, leg, pickup, progress?.movedAt) : null,
      reminderNotice(stage, row, leg, pickup, now, link?.guest_safety?.vehicle?.plate_number)];
    for (const notice of notices) if (notice && await send(client, row, stay, leg, notice)) sent++;
  }
  return sent;
}

/** After a Fleet update. Never throws: Fleet's update is already saved. */
export async function syncRideNotices(client: Client, by: { requestId: string } | { externalRequestId: string }, now = Date.now()): Promise<number> {
  try {
    let id = "requestId" in by ? by.requestId : "";
    if ("externalRequestId" in by) {
      const link = await client.from("fleet_transport_links").select("request_id").eq("external_request_id", by.externalRequestId).maybeSingle();
      if (link.error || !link.data) return 0;
      id = link.data.request_id;
    }
    const { data, error } = await client.from("transportation_requests").select(TRIP_COLUMNS).eq("id", id).maybeSingle();
    if (error) throw new Error("RIDE_NOTICE_LOOKUP_FAILED");
    return data ? await syncTrip(client, data as never, now) : 0;
  } catch (error) { logServerError("ride notice sync failed", error); return 0; }
}

/** Scheduled pass: every open ride with a leg today or tomorrow (a confirmed time may differ from the request). */
export async function runRideReminders(client: Client, now = Date.now()) {
  const day = (offset: number) => new Date(now + 8 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
  const [from, to] = [day(-1), day(1)];
  const { data, error } = await client.from("transportation_requests").select(TRIP_COLUMNS)
    .not("status", "in", "(COMPLETED,CANCELLED,REJECTED)")
    .or(`and(pickup_date.gte.${from},pickup_date.lte.${to}),and(return_date.gte.${from},return_date.lte.${to})`)
    .order("pickup_date").limit(500);
  if (error) throw new Error("RIDE_REMINDER_LOOKUP_FAILED");
  const summary = { checked: 0, sent: 0, failed: 0 };
  for (const row of data ?? []) {
    summary.checked++;
    try { summary.sent += await syncTrip(client, row as never, now); } catch { summary.failed++; }
  }
  return summary;
}
