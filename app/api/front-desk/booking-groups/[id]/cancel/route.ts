import { NextResponse } from "next/server";
import { z } from "zod";
import { validationBody } from "@/lib/errors";
import { chosenRooms, sumPesos } from "@/lib/group-booking";
import { hotelGuard } from "@/lib/hotel-operations-route";
import { closureReasonGiven, closureReasonText } from "@/lib/reservation-closure";
import { GROUP_PAYMENT_PENDING_MESSAGE } from "@/lib/error-messages";
import { publicJson } from "@/lib/server-errors";

const schema = z.object({ reasonCode: z.string(), reason: z.string().trim().max(500).optional(), rooms: chosenRooms.optional() })
  .refine(value => closureReasonGiven("cancelled", value.reasonCode, value.reason), { message: "Choose a reason and describe it if needed." });

/** Cancels the chosen rooms, or every room that has not arrived yet. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await hotelGuard(["front_desk"]);
  if (context instanceof NextResponse) return context;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return publicJson({ error: "Booking not found." }, { status: 404 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Choose a valid cancellation reason." }), { status: 400 });
  const { data, error } = await context.client.rpc("cancel_booking_group", {
    p_group: id, p_actor: context.actor, p_reason: closureReasonText("cancelled", parsed.data.reasonCode, parsed.data.reason),
    p_reason_code: parsed.data.reasonCode, p_rooms: parsed.data.rooms ?? null,
  });
  if (error) return publicJson({ error: error.message.includes("NOT_CANCELLABLE") ? "Only rooms that have not arrived can be cancelled."
    : error.message.includes("GROUP_PAYMENT_PENDING") ? GROUP_PAYMENT_PENDING_MESSAGE
    : "Unable to cancel these rooms." }, { status: 409 });
  const rooms = data as { eligible_refund?: number | string | null }[];
  return publicJson({ data: { rooms: rooms.length, eligible_refund: sumPesos(rooms.map(room => room.eligible_refund)) } });
}
