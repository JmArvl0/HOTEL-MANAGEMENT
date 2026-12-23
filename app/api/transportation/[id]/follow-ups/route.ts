import { z } from "zod";
import { canOperateTransportation, canViewTransportation } from "@/lib/permissions";
import { guardTransportation, transportationGuardFailed } from "@/lib/transportation-route";
import { followUpInput } from "@/lib/transportation-follow-up";
import { publicJson } from "@/lib/server-errors";
import { readAllRows } from "@/lib/read-all-rows";

type Context = { params: Promise<{ id: string }> };
const failure = (status: number) => publicJson({ error: "Unable to save or load follow-up history." }, { status });
const table = "transportation_follow_up_log";

export async function GET(request: Request, context: Context) {
  const guard = await guardTransportation(canViewTransportation);
  if (transportationGuardFailed(guard)) return guard;
  const { id } = await context.params;
  const leg = new URL(request.url).searchParams.get("leg");
  if (!z.string().uuid().safeParse(id).success || !leg || !["OUTBOUND", "RETURN"].includes(leg)) return failure(400);
  try {
    const rows = await readAllRows(() => guard.client.from(table)
      .select("event_id,action,note,recorded_at,next_follow_up_at,user_accounts(name),fleet_transport_links!inner(request_id,leg)")
      .eq("fleet_transport_links.request_id", id).eq("fleet_transport_links.leg", leg)
      .order("recorded_at", { ascending: false }), "event_id");
    const data = rows.map(({ event_id, action, note, recorded_at, next_follow_up_at, user_accounts }) => ({
      event_id, action, note, recorded_at, next_follow_up_at,
      staff: (Array.isArray(user_accounts) ? user_accounts[0] : user_accounts)?.name || "Staff",
    }));
    return publicJson({ data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return failure(503); }
}

export async function POST(request: Request, context: Context) {
  const guard = await guardTransportation(canOperateTransportation);
  if (transportationGuardFailed(guard)) return guard;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success || request.headers.get("content-type")?.split(";")[0] !== "application/json") return failure(400);
  const parsed = followUpInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return failure(400);
  const { eventId, previousId, leg, action, note, nextAt } = parsed.data;
  const link = await guard.client.from("fleet_transport_links").select("id,fleet_transport_outbox(auto_dispatch,attempts)")
    .eq("request_id", id).eq("leg", leg).maybeSingle();
  if (link.error) return failure(503);
  if (!link.data) return failure(404);
  const outbox = [link.data.fleet_transport_outbox].flat()[0];
  if (!outbox?.auto_dispatch && !outbox?.attempts) return failure(409);
  const latest = await guard.client.from(table).select("event_id,actor_id,action,note,next_follow_up_at")
    .eq("link_id", link.data.id).order("recorded_at", { ascending: false }).order("event_id").limit(1).maybeSingle();
  if (latest.error) return failure(503);
  const prior = latest.data;
  if (prior?.event_id === eventId) {
    const same = prior.actor_id === guard.actorId && prior.action === action && prior.note === note &&
      (prior.next_follow_up_at ? new Date(prior.next_follow_up_at).toISOString() : null) === nextAt;
    return same ? publicJson({ saved: true }) : failure(409);
  }
  if ((prior?.event_id ?? null) !== previousId || (action === "RESOLVED" && prior?.action === "RESOLVED")) return failure(409);
  if (nextAt && Date.parse(nextAt) <= Date.now()) return failure(400);
  const { error } = await guard.client.from(table).insert({
    event_id: eventId, actor_id: guard.actorId, link_id: link.data.id,
    action, note, next_follow_up_at: nextAt,
  });
  if (error) return failure(error.code === "23505" ? 409 : error.code === "23514" ? 400 : 503);
  return publicJson({ saved: true }, { status: 201 });
}
