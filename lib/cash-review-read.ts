import { hotelToday } from "@/lib/booking";
import { buildCashReview, type CashReview, type CashReviewSource } from "@/lib/cash-review";
import { readAllRows } from "@/lib/read-all-rows";
import type { supabase } from "@/lib/supabase";

type Rows<K extends keyof CashReviewSource> = CashReviewSource[K];
const SHIFT = "id,staff_user_id,opening_amount,status,opened_at,closed_at,expected_cash,actual_cash,variance,close_notes,reconciled_by,reconciliation_notes";
const REVIEWED_DAYS = 60;

/** Drawers to review, cash without a drawer and where each refund is. Read only. The Owner passes an earlier date to keep the full history. */
export async function loadCashReview(db: NonNullable<typeof supabase>, actorId: string, reviewedSince = new Date(Date.now() - REVIEWED_DAYS * 86_400_000)): Promise<CashReview> {
  // Ids travel in the address, so they go in small groups.
  async function byIds<T>(table: string, fields: string, column: string, ids: (string | null)[], paid = false) {
    const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))], groups = Array.from({ length: Math.ceil(wanted.length / 80) }, (_, index) => wanted.slice(index * 80, index * 80 + 80));
    return (await Promise.all(groups.map(group => readAllRows<T>(() => {
      const query = db.from(table).select(fields).in(column, group);
      return (paid ? query.eq("status", "paid") : query).returns<T[]>();
    })))).flat();
  }
  const [policy, waiting, reviewed, loose, refunds, handoffs] = await Promise.all([
    db.from("hotel_operational_policies").select("hotel_timezone,day_close_primary_id,day_close_backup_id").eq("key", "default").single(),
    readAllRows<Rows<"shifts">[number]>(() => db.from("cash_shifts").select(SHIFT).eq("status", "closed").returns<Rows<"shifts">>()),
    readAllRows<Rows<"shifts">[number]>(() => db.from("cash_shifts").select(SHIFT).eq("status", "reconciled").gte("closed_at", reviewedSince.toISOString()).returns<Rows<"shifts">>()),
    readAllRows<Rows<"loose">[number]>(() => db.from("payments").select("id,reservation_id,purpose,amount,reference,created_at,cash_exception_reviews(note,version)").eq("method", "cash").eq("status", "paid").is("cash_shift_id", null).returns<Rows<"loose">>()),
    readAllRows<Rows<"refunds">[number]>(() => db.from("refund_requests").select("id,reservation_id,reason,eligible_amount,exception_approval_id,status,processed_at,reference,created_at").returns<Rows<"refunds">>()),
    readAllRows<Rows<"handoffs">[number]>(() => db.from("finance_handoffs").select("source_id,status,finance_reference,decision_note,decided_at,created_at,resent_at").eq("kind", "refund_request").returns<Rows<"handoffs">>()),
  ]);
  if (policy.error) throw policy.error;
  const shifts = [...waiting, ...reviewed];
  const [payments, stays, staff] = await Promise.all([
    byIds<Rows<"payments">[number]>("payments", "id,cash_shift_id,purpose,amount", "cash_shift_id", shifts.map(shift => shift.id), true),
    byIds<Rows<"stays">[number]>("reservations", "id,confirmation_number,guest_name", "id", [...loose, ...refunds].map(row => row.reservation_id)),
    byIds<Rows<"staff">[number]>("user_accounts", "id,name", "id", shifts.flatMap(shift => [shift.staff_user_id, shift.reconciled_by])),
  ]);
  const zone = policy.data.hotel_timezone || "Asia/Manila";
  return { assigned: [policy.data.day_close_primary_id, policy.data.day_close_backup_id].includes(actorId),
    ...buildCashReview({ shifts, payments, loose, refunds, handoffs, stays, staff }, hotelToday(zone), zone) };
}
