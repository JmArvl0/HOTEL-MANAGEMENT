import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { fleetConfiguration, limitedJson } from "@/lib/fleet-contract";
import { fleetCreateEnvelopeSchema, fleetWireAcceptanceSchema, normalizeFleetSnapshot, type FleetWireSnapshot } from "@/lib/fleet-wire";
import type { supabase } from "@/lib/supabase";
import { syncRideNotices } from "@/lib/ride-notices";

type Client = NonNullable<typeof supabase>;
type FleetDeliveryScope = { requestId: string } | { reservationId: string } | { guestId: string };

export function scheduleFleetDelivery(client: Client, scope?: FleetDeliveryScope) {
  after(() => deliverQueuedFleetTransport(client, scope).catch(() => {
    console.error("[fleet] Automatic delivery needs retry");
  }));
}

async function deliverQueuedFleetTransport(client: Client, scope?: FleetDeliveryScope) {
  if (!fleetConfiguration()) return;
  const now = new Date().toISOString();
  let query = client.from("fleet_transport_outbox")
    .select("id,fleet_transport_links!inner(request_id,transportation_requests!inner(reservation_id,user_id))")
    .eq("auto_dispatch", true).in("state", ["PREPARED", "FAILED", "SENDING"]).lt("attempts", 8)
    .lte("next_attempt_at", now).or(`state.neq.SENDING,lease_until.lte.${now}`)
    .order("next_attempt_at").limit(scope && "requestId" in scope ? 2 : 12);
  if (scope && "requestId" in scope) query = query.eq("fleet_transport_links.request_id", scope.requestId);
  if (scope && "reservationId" in scope) query = query.eq("fleet_transport_links.transportation_requests.reservation_id", scope.reservationId);
  if (scope && "guestId" in scope) query = query.eq("fleet_transport_links.transportation_requests.user_id", scope.guestId);
  const { data, error } = await query;
  if (error) throw new Error("FLEET_QUEUE_LOOKUP_FAILED");
  const results = await Promise.allSettled((data ?? []).map(({ id }) => deliverFleetRequest(client, id)));
  if (results.some(result => result.status === "rejected")) throw new Error("FLEET_QUEUE_DELIVERY_FAILED");
}

export async function deliverFleetRequest(client: Client, id: string) {
  const config = fleetConfiguration();
  if (!config) return { state: "DISABLED" };
  const lease = randomUUID();
  const claimed = await client.rpc("claim_fleet_transport", { p_id: id, p_lease: lease });
  if (claimed.error) throw new Error("FLEET_CLAIM_FAILED");
  if (!claimed.data) return { state: "NOT_DUE" };
  const payload = claimed.data.payload as { external_request_id: string; event_id: string };
  let reference: string | null = null;
  let error: string | null = null;
  let review = false;
  let snapshot: FleetWireSnapshot | null = null;
  try {
    if (!fleetCreateEnvelopeSchema.safeParse(claimed.data.payload).success) throw new Error("FLEET_PREPARED_CONTRACT_INVALID");
    const response = await fetch(config.endpoint, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.outboundKey}`, "Idempotency-Key": payload.event_id },
      body: JSON.stringify(claimed.data.payload),
    });
    if (!response.ok) {
      review = response.status >= 400 && response.status < 500 && ![408, 429].includes(response.status);
      error = review ? "FLEET_REJECTED_REVIEW_REQUIRED" : "FLEET_TEMPORARILY_UNAVAILABLE";
      await response.body?.cancel();
    } else {
      const ack = fleetWireAcceptanceSchema.safeParse(await limitedJson(response, 16384));
      if (!ack.success || ack.data.data.external_request_id !== payload.external_request_id || ack.data.data.external_revision !== 1) {
        error = "FLEET_ACK_REVIEW_REQUIRED"; review = true;
      } else { reference = String(ack.data.data.fleet_request_id); snapshot = ack.data.data; }
    }
  } catch (e) {
    review = e instanceof Error && e.message === "FLEET_PREPARED_CONTRACT_INVALID";
    error = review ? "FLEET_PREPARED_CONTRACT_INVALID" : "FLEET_DELIVERY_UNCERTAIN";
  }
  const finished = await client.rpc("finish_fleet_contract_create", { p_id: id, p_lease: lease, p_reference: reference, p_snapshot: snapshot, p_event: snapshot ? normalizeFleetSnapshot(snapshot) : null, p_error: error, p_review: review });
  if (finished.error) throw new Error("FLEET_RESULT_SAVE_FAILED");
  // Fleet may accept or assign in its first answer.
  if (snapshot && finished.data) await syncRideNotices(client, { externalRequestId: payload.external_request_id });
  return { state: !finished.data ? "NEEDS_REVIEW" : review ? "NEEDS_REVIEW" : error ? "FAILED" : "SENT" };
}
