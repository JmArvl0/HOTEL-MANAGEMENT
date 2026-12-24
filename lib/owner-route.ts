import { publicJson } from "@/lib/server-errors";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { currentAccount } from "@/lib/session-account";
import { STAY_TIME_ERRORS } from "@/lib/stay-time";
import { supabase } from "@/lib/supabase";

export type OwnerContext = { actorId: string; client: NonNullable<typeof supabase> };
export async function guardOwner(): Promise<OwnerContext | NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (session.user.role !== "owner") return publicJson({ error: "Only the Owner can perform this action." }, { status: 403 });
  if (!supabase) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });
  const data = await currentAccount(supabase, session);
  if (!data?.active || data.recovery_required || data.role !== "owner") return publicJson({ error: "Please sign in again to continue." }, { status: 401 });
  return { actorId: data.id, client: supabase };
}
export const ownerGuardFailed = (value: OwnerContext | NextResponse): value is NextResponse => value instanceof NextResponse;
export function ownerRpcFailure(error: { message: string }, fallback: string) {
  const messages: Record<string, string> = {
    ...STAY_TIME_ERRORS,
    MANAGER_ESCALATION_FORBIDDEN: "Only an active Manager can escalate an exception to Owner.",
    OWNER_ESCALATION_REASON_REQUIRED: "An executive escalation reason is required.",
    OWNER_ESCALATION_REQUIRES_HIGH_RISK: "Only high or critical exceptions require Owner authority.",
    ALREADY_ESCALATED_TO_OWNER: "This exception is already awaiting Owner review.",
    OWNER_AUTHORITY_REQUIRED: "Only the Owner can perform this action.",
    OWNER_REVIEW_NOT_REQUIRED: "This exception remains within Manager authority.",
    APPROVAL_ALREADY_REVIEWED: "This exception changed or has already been reviewed.",
    SELF_APPROVAL_FORBIDDEN: "The requester cannot approve their own exception.",
    APPROVAL_STALE: "The reservation or related record changed after this exception was created. Review the latest details before continuing.",
    SAME_TYPE_ROOM_AVAILABLE: "A safe same-type room is available, so an upgrade is unnecessary.",
    UPGRADE_ROOM_UNAVAILABLE: "No safe upgrade room is currently available.",
    MODIFICATION_INVENTORY_UNAVAILABLE: "The requested stay cannot be supported by current inventory.",
    REFUND_EXCEPTION_EXCEEDS_SETTLED_PAYMENT: "The exception exceeds remaining settled payment.",
    REFUND_ALREADY_APPROVED: "Another approved refund for this booking has not been paid yet. Together they are more than the deposit left. Check the refund list first.",
    COMPENSATION_EXCEEDS_FOLIO: "The compensation exceeds the current folio obligation."
  };
  const key = Object.keys(messages).find((value) => error.message.includes(value));
  return publicJson({ error: key ? messages[key] : fallback, code: key ?? "OPERATION_UNCONFIRMED", outcome: key ? "rejected" : "unknown" }, { status: /AUTHORITY|FORBIDDEN/.test(error.message) ? 403 : 409 });
}