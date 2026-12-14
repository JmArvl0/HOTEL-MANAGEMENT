import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { guardManager, managerGuardFailed, managerRpcFailure } from "@/lib/manager-route";
import { canManageHotelEvents } from "@/lib/analytics/access";
import { listHotelEvents } from "@/lib/analytics/events-data";
import { EVENT_ERRORS, hotelEventSchema } from "@/lib/analytics/events-request";

export async function GET() {
  const context = await guardManager(canManageHotelEvents, EVENT_ERRORS.EVENT_FORBIDDEN);
  if (managerGuardFailed(context)) return context;
  try {
    return publicJson({ data: await listHotelEvents() });
  } catch {
    return publicJson({ error: "Holidays and events are temporarily unavailable." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const context = await guardManager(canManageHotelEvents, EVENT_ERRORS.EVENT_FORBIDDEN);
  if (managerGuardFailed(context)) return context;
  const parsed = hotelEventSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: EVENT_ERRORS.INVALID_EVENT }), { status: 400 });
  const event = parsed.data;
  const { data, error } = await context.client.rpc("save_hotel_event", {
    p_id: null, p_name: event.name, p_type: event.type, p_start: event.startDate, p_end: event.endDate,
    p_confirmed: event.confirmed, p_note: event.note ?? null, p_actor_user_id: context.actorId
  });
  if (error) return managerRpcFailure(error, EVENT_ERRORS, "Unable to save this entry.");
  return publicJson({ data: { id: data } }, { status: 201 });
}
