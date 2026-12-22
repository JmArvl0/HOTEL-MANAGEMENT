import { NextResponse } from "next/server";
import { validationMessage } from "@/lib/errors";
import { hotelBody, hotelGuard, hotelRpc } from "@/lib/hotel-operations-route";
import { canManageReservation } from "@/lib/permissions";
import { publicJson } from "@/lib/server-errors";
import { stayTimeQuoteSchema, stayTimeRequestSchema } from "@/lib/stay-time-schemas";

type Context = { params: Promise<{ id: string }> };

// Every figure on the form (normal time, fee, who approves, whether the room is free) comes from here.
export async function GET(request: Request, { params }: Context) {
  const ctx = await hotelGuard(canManageReservation);
  if (ctx instanceof NextResponse) return ctx;
  const query = new URL(request.url).searchParams;
  const parsed = stayTimeQuoteSchema.safeParse({ kind: query.get("kind"), time: query.get("time") });
  if (!parsed.success) return publicJson({ error: validationMessage(parsed.error) }, { status: 400 });
  return hotelRpc(ctx, "front_desk_stay_time_quote", { p_reservation_id: (await params).id, p_kind: parsed.data.kind, p_time: parsed.data.time });
}

export async function POST(request: Request, { params }: Context) {
  const ctx = await hotelGuard(canManageReservation);
  if (ctx instanceof NextResponse) return ctx;
  const body = await hotelBody(request, stayTimeRequestSchema);
  if (body instanceof NextResponse) return body;
  return hotelRpc(ctx, "front_desk_stay_time_request", {
    p_reservation_id: (await params).id, p_kind: body.kind, p_time: body.time, p_guest_answer: body.guestAnswer,
    p_quoted_fee: body.quotedFee, p_reason: body.reason, p_waiver_reason: body.waiverReason, p_waive_percent: body.waivePercent, p_key: body.idempotencyKey,
  });
}
