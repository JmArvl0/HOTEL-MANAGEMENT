import { z } from "zod";
import { requirePermission } from "@/lib/authorization";
import { loadCancellationPreview } from "@/lib/cancellation-preview-server";
import { validationBody } from "@/lib/errors";
import { chosenRooms, roomCount, sumPesos } from "@/lib/group-booking";
import { notifyWithOptionalEmail } from "@/lib/notifications";
import { GROUP_PAYMENT_PENDING_MESSAGE } from "@/lib/error-messages";
import { publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";

const schema = z.object({ reason: z.string().trim().min(3).max(500), rooms: chosenRooms.optional() });
const closed = "These rooms can no longer be cancelled online. Please contact Front Desk for help.";

async function guestGroup(params: Promise<{ id: string }>) {
  const gate = await requirePermission(role => role === "guest", "Please sign in with a guest account to continue.");
  if (gate.error) return { error: gate.error };
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return { error: publicJson({ error: "Booking not found." }, { status: 404 }) };
  if (!supabase) return { error: publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 }) };
  return { id, db: supabase, user: gate.session.user };
}

/** What cancelling the chosen rooms (`?room=`), or every room, would settle. Writes nothing: the POST works it out again. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await guestGroup(params);
  if (gate.error) return gate.error;
  const { id, db, user } = gate;
  const unavailable = () => publicJson({ error: "We couldn't load the cancellation charges and refund details. Please try again before confirming the cancellation." }, { status: 503 });
  const { data, error } = await db.from("reservations").select("id,room_type,check_in,status,operational_policy_snapshot")
    .eq("booking_group_id", id).eq("user_id", user.id).order("group_position");
  if (error) return unavailable();
  if (!data.length) return publicJson({ error: "Booking not found." }, { status: 404 });
  const asked = new URL(request.url).searchParams.getAll("room");
  const cancellable = data.filter(room => ["pending", "confirmed"].includes(room.status));
  const open = asked.length ? cancellable.filter(room => asked.includes(room.id)) : cancellable;
  if (!open.length || asked.some(room => !open.some(item => item.id === room))) return publicJson({ error: closed }, { status: 409 });
  const previews = await Promise.all(open.map(room => loadCancellationPreview(db, room)));
  if (previews.some(preview => !preview)) return unavailable();
  const rooms = previews.map((preview, index) => ({ id: open[index].id, roomType: open[index].room_type, ...preview! }));
  const total = (key: "netPaid" | "feeAmount" | "retainedCharges" | "eligibleAmount" | "depositPaid") => sumPesos(rooms.map(room => room[key]));
  return publicJson({ data: {
    ...previews[0], netPaid: total("netPaid"), feeAmount: total("feeAmount"), retainedCharges: total("retainedCharges"),
    eligibleAmount: total("eligibleAmount"), depositPaid: total("depositPaid"),
    rooms: rooms.map(({ id: room, roomType, eligibleAmount }) => ({ id: room, roomType, eligibleAmount })),
  } });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await guestGroup(params);
  if (gate.error) return gate.error;
  const { id, db, user } = gate;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Please enter a reason for cancelling." }), { status: 400 });
  const { data, error } = await db.rpc("cancel_booking_group", { p_group: id, p_actor: user.id, p_reason: parsed.data.reason, p_rooms: parsed.data.rooms ?? null });
  if (error) {
    if (error.message.includes("OWNERSHIP")) return publicJson({ error: "Booking not found." }, { status: 404 });
    return publicJson({ error: error.message.includes("NOT_CANCELLABLE") ? closed
      : error.message.includes("GROUP_PAYMENT_PENDING") ? GROUP_PAYMENT_PENDING_MESSAGE : "Unable to cancel these rooms." }, { status: 409 });
  }
  const rooms = data as { reservationId: string; eligible_refund?: number | string | null }[];
  const refund = sumPesos(rooms.map(room => room.eligible_refund));
  const detail = refund > 0 ? "Your eligible refund has been sent to Finance for processing."
    : "No refund is due under the policy that applied to these rooms.";
  await notifyWithOptionalEmail(
    { userId: user.id, type: "reservation_cancelled", title: `${roomCount(rooms.length)} cancelled`, detail, href: "/my-reservations" },
    user.email ?? null,
    { subject: "Your Haven rooms were cancelled", heading: "Rooms cancelled", bodyHtml: `We cancelled ${roomCount(rooms.length)} of your booking. ${detail}` },
  );
  return publicJson({ data: { rooms: rooms.length, eligible_refund: refund } });
}
