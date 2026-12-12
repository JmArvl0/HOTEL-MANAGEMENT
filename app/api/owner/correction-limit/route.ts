import { NextResponse } from "next/server";
import { correctionLimitSchema } from "@/lib/hotel-operations";
import { hotelBody, hotelGuard, hotelRpc } from "@/lib/hotel-operations-route";

// The day-close Manager may read the limit it works within; only the Owner changes it.
export async function GET() {
  const ctx = await hotelGuard(["owner", "manager"]);
  return ctx instanceof NextResponse ? ctx : hotelRpc(ctx, "hotel_manager_correction_limit");
}

export async function PUT(request: Request) {
  const ctx = await hotelGuard(["owner"]);
  if (ctx instanceof NextResponse) return ctx;
  const body = await hotelBody(request, correctionLimitSchema);
  if (body instanceof NextResponse) return body;
  return hotelRpc(ctx, "hotel_set_manager_correction_limit", {
    p_limit: body.limit,
    p_version: body.expectedVersion,
    p_reason: body.reason,
  });
}
