import { NextResponse } from "next/server";
import { hotelBody, hotelGuard, hotelRpc } from "@/lib/hotel-operations-route";
import { publicJson } from "@/lib/server-errors";
import { stayTimeActionSchema } from "@/lib/stay-time-schemas";

// Guests past checkout, and early or late fees that may need a decision.
export async function GET() {
  const ctx = await hotelGuard(["front_desk", "manager", "owner"]);
  return ctx instanceof NextResponse ? ctx : hotelRpc(ctx, "stay_time_attention");
}

export async function POST(request: Request) {
  const ctx = await hotelGuard(["front_desk", "manager", "owner"]);
  if (ctx instanceof NextResponse) return ctx;
  const body = await hotelBody(request, stayTimeActionSchema);
  if (body instanceof NextResponse) return body;
  // The database checks the role again for each of these.
  if ((body.type === "delay") !== (ctx.role === "front_desk")) return publicJson({ error: "This hotel action is not available to your role." }, { status: 403 });
  if (body.type === "delay") return hotelRpc(ctx, "front_desk_stay_time_delay", { p_reservation_id: body.reservationId, p_note: body.note });
  if (body.type === "overstay") return hotelRpc(ctx, "manager_stay_time_overstay", {
    p_reservation_id: body.reservationId, p_due_at: body.dueAt, p_action: body.action, p_check_again_at: body.checkAgainAt, p_note: body.note, p_key: body.idempotencyKey,
  });
  return hotelRpc(ctx, "manager_stay_time_fee", {
    p_decision_id: body.decisionId, p_action: body.action, p_amount: body.amount, p_cause: body.cause, p_reason: body.reason, p_key: body.idempotencyKey,
  });
}
