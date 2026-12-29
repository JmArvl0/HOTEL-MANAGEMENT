// Server-only reads for the guest ride tracker. Raw Fleet payloads stay here.
import type { supabase } from "@/lib/supabase";
import { FLEET_STAGE, rideSignature, type RideLegKey, type RideLegProgress, type RideProgress } from "@/lib/ride-progress";

type Client = NonNullable<typeof supabase>;
type Snapshot = { status?: string; occurred_at?: string; request_version?: number; wire_snapshot?: { confirmed_pickup_datetime?: string | null } };
export type RideEvent = { link_id: string; payload: Snapshot };

const versionOf = (event: RideEvent) => Number(event.payload.request_version ?? 0);

/** Fleet can resend a status; the first applied time is when it happened. The newest event holds the pickup time. */
export function legProgress(leg: RideLegKey, events: RideEvent[]): RideLegProgress {
  const ordered = [...events].sort((a, b) => versionOf(a) - versionOf(b));
  const times: RideLegProgress["times"] = {};
  let waitingSince: number | undefined, movedAt: number | undefined, agreed: number | undefined;
  for (const event of ordered) {
    const { payload } = event;
    const stage = FLEET_STAGE[payload.status ?? ""];
    const pickup = Date.parse(payload.wire_snapshot?.confirmed_pickup_datetime ?? "");
    if (!Number.isNaN(pickup)) {
      if (agreed !== undefined && agreed !== pickup) movedAt = versionOf(event);
      agreed = pickup;
    }
    if (stage === "accepted" && (times.assigned || waitingSince)) {
      // Fleet took the driver away. The next driver starts these steps again.
      waitingSince ??= versionOf(event);
      delete times.assigned; delete times.started;
      continue;
    }
    if (stage && stage !== "accepted") waitingSince = undefined;
    if (stage && payload.occurred_at) times[stage] ??= payload.occurred_at;
  }
  return { leg, times, confirmedPickup: ordered.at(-1)?.payload.wire_snapshot?.confirmed_pickup_datetime ?? null, waitingSince, movedAt };
}

export async function getRideProgress(client: Client, requests: { id: string; status: string; version: number }[]): Promise<Record<string, RideProgress>> {
  if (!requests.length) return {};
  const ids = requests.map(request => request.id);
  const [links, profiles] = await Promise.all([
    client.from("fleet_transport_links").select("id,request_id,leg,partner_status,partner_version,needs_review").in("request_id", ids),
    client.from("transport_pickup_profiles").select("request_id,traveler_name").in("request_id", ids),
  ]);
  if (links.error || profiles.error) throw new Error("RIDE_PROGRESS_UNAVAILABLE");
  const rows = links.data ?? [];
  const inbox = rows.length
    ? await client.from("fleet_transport_inbox").select("link_id,payload").eq("outcome", "APPLIED").in("link_id", rows.map(row => row.id))
    : { data: [], error: null };
  if (inbox.error) throw new Error("RIDE_PROGRESS_UNAVAILABLE");
  const events = (inbox.data ?? []) as RideEvent[];
  // Rating is an extra: a failed read hides it instead of hiding the ride.
  const ratings = rows.length ? await client.from("fleet_ride_ratings").select("link_id,stars").in("link_id", rows.map(row => row.id)) : { data: [], error: null };
  return Object.fromEntries(requests.map(request => {
    const own = rows.filter(row => row.request_id === request.id);
    return [request.id, {
      signature: rideSignature(request.status, request.version, own),
      travelerName: profiles.data?.find(profile => profile.request_id === request.id)?.traveler_name ?? null,
      legs: own.map(row => ({
        ...legProgress(row.leg as RideLegKey, events.filter(event => event.link_id === row.id)),
        rating: ratings.error ? undefined : ratings.data?.find(rating => rating.link_id === row.id)?.stars ?? null,
      })),
    }];
  }));
}
