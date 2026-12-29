import { guardCatalog, adminGuardFailed, adminRpcFailure } from "@/lib/admin-route";
import { getBookingTimezone, hotelToday } from "@/lib/booking";
import { validationBody } from "@/lib/errors";
import { canProposeStayRule } from "@/lib/permissions";
import { readAllRows } from "@/lib/read-all-rows";
import { logServerError, publicJson } from "@/lib/server-errors";
import { stayRuleProposal } from "@/lib/stay-rules";

const columns = "id,kind,start_date,end_date,days_of_week,room_type_ids,min_nights,status,reason,decision_reason,decided_at,created_at";

/** Every stay rule, newest first. */
export async function GET() {
  const c = await guardCatalog();
  if (adminGuardFailed(c)) return c;
  try {
    const [data, roomTypes, today] = await Promise.all([
      readAllRows(() => c.client.from("stay_rules").select(columns).order("created_at", { ascending: false })),
      c.client.from("room_types").select("id,name,active,base_rate,photo_urls").is("archived_at", null).order("name"),
      getBookingTimezone().then(hotelToday),
    ]);
    if (roomTypes.error) throw roomTypes.error;
    return publicJson({ data, roomTypes: roomTypes.data.map(({ photo_urls, ...room }) => ({ ...room, cover: photo_urls?.[0] ?? null })), today });
  } catch (error) {
    logServerError("catalog.stay-rules", error);
    return publicJson({ error: "Unable to load stay rules." }, { status: 500 });
  }
}

/** Manager proposes. The rule does nothing until Owner or Admin approves it. */
export async function POST(request: Request) {
  const c = await guardCatalog();
  if (adminGuardFailed(c)) return c;
  if (!canProposeStayRule(c.role)) return publicJson({ error: "Only a Manager creates stay rules. Owner and Admin review them." }, { status: 403 });
  const p = stayRuleProposal.safeParse(await request.json().catch(() => null));
  if (!p.success) return publicJson(validationBody(p.error), { status: 400 });
  const v = p.data;
  const { data, error } = await c.client.rpc("manager_propose_stay_rule", {
    p_kind: v.kind, p_start_date: v.startDate, p_end_date: v.endDate, p_days_of_week: v.daysOfWeek,
    p_room_type_ids: v.roomTypeIds.length ? v.roomTypeIds : null,
    p_min_nights: v.kind === "min_stay" ? v.minNights : null, p_reason: v.reason, p_actor_user_id: c.actorId,
  });
  if (error) return adminRpcFailure(error, "Unable to submit the stay rule.");
  return publicJson({ data }, { status: 201 });
}
