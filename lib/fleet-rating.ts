import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { fleetConfiguration, limitedJson } from "@/lib/fleet-contract";
import { fleetRenewalUrl } from "@/lib/fleet-tracking-renewal";
import { fleetRetryAfter } from "@/lib/fleet-tracking-revocation";
import { RIDE_RATING_TAGS } from "@/lib/ride-rating";
import type { supabase } from "@/lib/supabase";

type Client = NonNullable<typeof supabase>;

export const rideRatingInput = z.object({
  leg: z.enum(["OUTBOUND", "RETURN"]),
  stars: z.number().int().min(1).max(5),
  tags: z.array(z.enum(RIDE_RATING_TAGS)).max(10).refine(tags => new Set(tags).size === tags.length).default([]),
  comment: z.string().trim().max(500).default(""),
}).strict();

const receipt = z.object({ success: z.literal(true), outcome: z.literal("received"), data: z.object({ external_request_id: z.string(), stars: z.number() }) });

/** Sends one saved rating. Fleet treats an identical repeat as the same rating, so retries are safe. */
export async function deliverRideRating(client: Client, linkId: string) {
  const config = fleetConfiguration();
  if (!config) return { state: "DISABLED" };
  const lease = randomUUID();
  const claimed = await client.rpc("claim_fleet_ride_rating", { p_link: linkId, p_lease: lease });
  if (claimed.error) throw new Error("FLEET_RATING_CLAIM_FAILED");
  if (!claimed.data) return { state: "NOT_DUE" };
  const { externalRequestId, stars, tags, comment } = claimed.data as { externalRequestId: string; stars: number; tags: string[]; comment: string | null };
  let state = "FAILED"; let error: string | null = null; let retryAfter: string | null = null;
  try {
    const response = await fetch(fleetRenewalUrl(config.endpoint, externalRequestId).replace(/\/tracking\/renew$/, "/rating"), {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.outboundKey}` },
      body: JSON.stringify({ stars, ...(tags.length && { tags }), ...(comment && { comment }) }),
    });
    retryAfter = fleetRetryAfter(response.headers.get("retry-after"));
    const body = await limitedJson(response, 16384).catch(() => null);
    if (response.ok) {
      const saved = receipt.safeParse(body);
      if (saved.success && saved.data.data.external_request_id === externalRequestId && saved.data.data.stars === stars) state = "SENT";
      else { state = "NEEDS_REVIEW"; error = "FLEET_RATING_ACK_INVALID"; }
    } else if ((body as { code?: string } | null)?.code === "RIDE_NOT_COMPLETED" || response.status >= 500 || [408, 429].includes(response.status)) {
      error = "FLEET_RATING_TEMPORARILY_UNAVAILABLE";
    } else { state = "NEEDS_REVIEW"; error = `FLEET_RATING_REFUSED_${response.status}`; }
  } catch { error = "FLEET_RATING_UNCERTAIN"; }
  const finished = await client.rpc("finish_fleet_ride_rating", { p_link: linkId, p_lease: lease, p_state: state, p_error: error, p_retry_after: retryAfter });
  if (finished.error) throw new Error("FLEET_RATING_RESULT_SAVE_FAILED");
  return { state };
}

/** Sends one rating now, or every rating still waiting. Runs after the response and never fails it. */
export function scheduleRideRatings(client: Client, linkId?: string) {
  after(async () => {
    try {
      if (!fleetConfiguration()) return;
      let ids = linkId ? [linkId] : [];
      if (!linkId) {
        const due = await client.from("fleet_ride_ratings").select("link_id").in("state", ["PENDING", "FAILED", "SENDING"])
          .lt("attempts", 8).lte("next_attempt_at", new Date().toISOString()).order("next_attempt_at").limit(12);
        if (due.error) throw new Error("FLEET_RATING_LOOKUP_FAILED");
        ids = (due.data ?? []).map(row => row.link_id);
      }
      const results = await Promise.allSettled(ids.map(id => deliverRideRating(client, id)));
      if (results.some(result => result.status === "rejected")) throw new Error("FLEET_RATING_DELIVERY_FAILED");
    } catch { console.error("[fleet] Ride rating needs retry"); }
  });
}
