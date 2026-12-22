import { NextResponse } from "next/server";
import { hotelBody, hotelGuard, hotelRpc } from "@/lib/hotel-operations-route";
import { stayTimeSettingsSchema } from "@/lib/stay-time-schemas";

// Early check-in and late checkout rules. Managers may read the limits they work within; only the Owner changes them.
export async function GET() {
  const ctx = await hotelGuard(["owner", "manager"]);
  return ctx instanceof NextResponse ? ctx : hotelRpc(ctx, "stay_time_settings");
}

export async function PUT(request: Request) {
  const ctx = await hotelGuard(["owner"]);
  if (ctx instanceof NextResponse) return ctx;
  const body = await hotelBody(request, stayTimeSettingsSchema);
  if (body instanceof NextResponse) return body;
  if (body.section === "cleaning") return hotelRpc(ctx, "owner_set_stay_time_cleaning", {
    p_room_type_id: body.roomTypeId, p_minutes: body.minutes, p_confirmed: body.confirmed, p_version: body.expectedVersion, p_reason: body.reason,
  });
  const base = { p_kind: body.kind, p_version: body.expectedVersion, p_reason: body.reason };
  return body.section === "rule"
    ? hotelRpc(ctx, "owner_set_stay_time_rule", {
      ...base, p_free_minutes: body.freeMinutes, p_fee_mode: body.feeMode, p_fee_code: body.feeCode,
      p_post_to_bill: body.postToBill, p_turnover_minutes: body.turnoverMinutes, p_approval_always_required: body.approvalAlwaysRequired,
      p_fee_percent: body.feePercent, p_fee_first_minutes: body.feeFirstMinutes, p_fee_later_percent: body.feeLaterPercent,
      p_escalate_minutes: body.escalateMinutes, p_manager_action_minutes: body.managerActionMinutes,
    })
    : hotelRpc(ctx, "owner_set_stay_time_limits", {
      ...base, p_front_desk_minutes: body.frontDeskMinutes, p_manager_minutes: body.managerMinutes, p_manager_waiver: body.managerWaiver,
    });
}
