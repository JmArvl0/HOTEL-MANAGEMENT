import { z } from "zod";

import { validationBody } from "@/lib/errors";
import { guardManager, managerGuardFailed, managerRpcFailure } from "@/lib/manager-route";
import { canCoordinateOperations } from "@/lib/permissions";
import { publicJson } from "@/lib/server-errors";

const schema = z.object({ reason: z.string().trim().min(1).max(500), idempotencyKey: z.string().uuid() });

// A Manager checked a Ready room and it needs cleaning again.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await guardManager(canCoordinateOperations, "Only a Manager can send a room back for cleaning.");
  if (managerGuardFailed(context)) return context;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Enter what needs cleaning, up to 500 characters." }), { status: 400 });

  const { data, error } = await context.client.rpc("manager_send_room_back", {
    p_room_id: (await params).id, p_reason: parsed.data.reason,
    p_idempotency_key: parsed.data.idempotencyKey, p_manager_user_id: context.actorId,
  });
  if (error) return managerRpcFailure(error, {
    HOTEL_FORBIDDEN: "Only a Manager can send a room back for cleaning.",
    ROOM_NOT_FOUND: "Room not found.",
    ROOM_NOT_READY_TO_CHECK: "This room is not ready or has a guest, so it cannot be sent back. Refresh and check its status.",
  }, "Unable to send this room back.");
  return publicJson({ data }, { status: 201 });
}
