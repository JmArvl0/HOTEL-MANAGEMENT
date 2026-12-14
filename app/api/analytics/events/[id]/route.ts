import { z } from "zod";
import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { guardManager, managerGuardFailed, managerRpcFailure } from "@/lib/manager-route";
import { canManageHotelEvents } from "@/lib/analytics/access";
import { EVENT_ERRORS, hotelEventSchema } from "@/lib/analytics/events-request";

type Context = { params: Promise<{ id: string }> };
const notFound = () => publicJson({ error: EVENT_ERRORS.EVENT_NOT_FOUND }, { status: 404 });

export async function PATCH(request: Request, { params }: Context) {
  const context = await guardManager(canManageHotelEvents, EVENT_ERRORS.EVENT_FORBIDDEN);
  if (managerGuardFailed(context)) return context;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return notFound();
  const parsed = hotelEventSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: EVENT_ERRORS.INVALID_EVENT }), { status: 400 });
  const event = parsed.data;
  const { error } = await context.client.rpc("save_hotel_event", {
    p_id: id.data, p_name: event.name, p_type: event.type, p_start: event.startDate, p_end: event.endDate,
    p_confirmed: event.confirmed, p_note: event.note ?? null, p_actor_user_id: context.actorId
  });
  if (error) return managerRpcFailure(error, EVENT_ERRORS, "Unable to save this entry.");
  return publicJson({ data: { id: id.data } });
}

export async function DELETE(_request: Request, { params }: Context) {
  const context = await guardManager(canManageHotelEvents, EVENT_ERRORS.EVENT_FORBIDDEN);
  if (managerGuardFailed(context)) return context;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return notFound();
  const { error } = await context.client.rpc("delete_hotel_event", { p_id: id.data, p_actor_user_id: context.actorId });
  if (error) return managerRpcFailure(error, EVENT_ERRORS, "Unable to remove this entry.");
  return publicJson({ data: { id: id.data } });
}
