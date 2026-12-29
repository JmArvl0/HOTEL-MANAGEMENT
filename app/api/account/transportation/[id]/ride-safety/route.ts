import { after, NextResponse } from "next/server";
import { z } from "zod";
import { guestFleetSafety, type FleetSafetyRow } from "@/lib/fleet-safety";
import { syncRideNotices } from "@/lib/ride-notices";
import { rideSignature } from "@/lib/ride-progress";
import { guardPickupRequest, pickupJson } from "@/lib/transport-pickup-route";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return pickupJson({ error: "Request not found." }, 404);
  const guard = await guardPickupRequest(id);
  if (guard instanceof NextResponse) return guard;
  if (guard.role !== "guest") return pickupJson({ error: "Please sign in with a guest account to continue." }, 403);
  const { client, trip } = guard;
  const result = await client.from("fleet_transport_links").select("id,leg,partner_status,partner_version,assignment_active,needs_review,guest_safety").eq("request_id", id).order("leg");
  if (result.error) return pickupJson({ error: "Ride details unavailable." }, 503);
  const links = result.data as FleetSafetyRow[];
  // Lets an open page notice a new status and reload, without exposing the Fleet record.
  const signature = rideSignature(trip.status, trip.version, links);
  if (["COMPLETED", "CANCELLED", "REJECTED"].includes(trip.status)) return pickupJson({ rides: [], signature });
  const reservation = await client.from("reservations").select("status").eq("id", trip.reservation_id).maybeSingle();
  if (reservation.error) return pickupJson({ error: "Ride details unavailable." }, 503);
  // A guest often checks out before the ride to the airport.
  if (!reservation.data || !["confirmed", "checked_in", "checked_out"].includes(reservation.data.status)) return pickupJson({ rides: [], signature });
  // An open ride page also covers a reminder that a scheduled run has not sent yet.
  after(() => syncRideNotices(client, { requestId: id }));
  return pickupJson({ rides: guestFleetSafety(links, process.env.HAVEN_FLEET_TRACKING_ORIGINS ?? ""), signature });
}
