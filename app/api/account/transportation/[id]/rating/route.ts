import { NextResponse } from "next/server";
import { z } from "zod";
import { limitedJson } from "@/lib/fleet-contract";
import { rideRatingInput, scheduleRideRatings } from "@/lib/fleet-rating";
import { guardPickupRequest, pickupJson } from "@/lib/transport-pickup-route";

/** Saves the guest's rating first; sending it to Fleet never delays or fails this answer. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return pickupJson({ error: "Request not found." }, 404);
  const guard = await guardPickupRequest(id, true);
  if (guard instanceof NextResponse) return guard;
  if (guard.role !== "guest") return pickupJson({ error: "Please sign in with a guest account to continue." }, 403);
  const parsed = rideRatingInput.safeParse(await limitedJson(request, 4096).catch(() => null));
  if (!parsed.success) return pickupJson({ error: "Choose 1 to 5 stars and keep your comment under 500 characters." }, 400);
  const { leg, stars, tags, comment } = parsed.data;
  const saved = await guard.client.rpc("save_fleet_ride_rating", { p_actor: guard.actor, p_request: id, p_leg: leg, p_stars: stars, p_tags: tags, p_comment: comment || null });
  if (saved.error) {
    const code = saved.error.message;
    if (/RIDE_RATING_NOT_COMPLETED/.test(code)) return pickupJson({ error: "You can rate this ride after Fleet confirms your drop-off." }, 409);
    if (/RIDE_RATING_EXISTS/.test(code)) return pickupJson({ error: "You already rated this ride." }, 409);
    if (/RIDE_RATING_NOT_FOUND/.test(code)) return pickupJson({ error: "Request not found." }, 404);
    return pickupJson({ error: "We couldn’t save your rating. Please try again." }, 503);
  }
  scheduleRideRatings(guard.client, String(saved.data));
  return pickupJson({ saved: true, stars });
}
