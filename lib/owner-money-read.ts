import { summarizeCollections } from "@/lib/accounting";
import { hotelToday } from "@/lib/booking";
import { loadCashReview } from "@/lib/cash-review-read";
import { loadFolioDesk } from "@/lib/folios-read";
import type { HotelFee } from "@/lib/hotel-operations";
import { buildMoney, type MoneySource, type OwnerMoney } from "@/lib/owner-money";
import { readAllRows } from "@/lib/read-all-rows";
import type { supabase } from "@/lib/supabase";

type Row<K extends keyof MoneySource> = MoneySource[K][number];

/** Everything Haven Money shows, in one read. Any failed part fails the whole read. */
export async function loadOwnerMoney(db: NonNullable<typeof supabase>, actorId: string): Promise<OwnerMoney> {
  const all = <T>(table: string, fields: string, key?: string) => readAllRows<T>(() => db.from(table).select(fields).returns<T[]>(), key);
  const newest = <T>(table: string, fields: string, column: string) => readAllRows<T>(() => db.from(table).select(fields).order(column, { ascending: false }).returns<T[]>());
  // Names follow the open drawers while the rest is still loading, so they add no wait of their own.
  const openDrawers = async () => {
    const shifts = await readAllRows<Row<"shifts">>(() => db.from("cash_shifts").select("id,staff_user_id,opening_amount,opened_at").eq("status", "open").returns<Row<"shifts">[]>());
    const cashiers = [...new Set(shifts.map(shift => shift.staff_user_id).filter((id): id is string => Boolean(id)))];
    const staff = cashiers.length ? await readAllRows<Row<"staff">>(() => db.from("user_accounts").select("id,name").in("id", cashiers).returns<Row<"staff">[]>()) : [];
    return { shifts, staff };
  };
  const [policy, desk, cash, handoffs, audits, reviews, payments, stays, { shifts, staff }, checks, documents, fees] = await Promise.all([
    db.from("hotel_operational_policies").select("hotel_timezone,manager_correction_limit,manager_correction_limit_version").eq("key", "default").single(),
    loadFolioDesk(db, actorId),
    // The Owner keeps every reviewed drawer, not only the recent ones.
    loadCashReview(db, actorId, new Date(0)),
    all<Row<"handoffs">>("finance_handoffs", "id,kind,source_id,business_date,amount_centavos,payload,status,finance_reference,decision_note,created_at,resent_count,resent_at,resent_note"),
    all<Row<"audits">>("hotel_night_audits", "business_date,snapshot", "business_date"),
    readAllRows<Row<"reviews">>(() => db.from("xendit_payment_reviews").select("payment_id,reason,opened_at").eq("state", "open").returns<Row<"reviews">[]>(), "payment_id"),
    all<Row<"payments">>("payments", "id,reservation_id,cash_shift_id,purpose,method,reference,amount,status,verified_at,created_at,gateway_checkout_amount,gateway_reference_id,gateway_channel,provider_reference_id,gateway_payment_id"),
    all<Row<"stays">>("reservations", "id,confirmation_number,guest_name"),
    openDrawers(),
    newest<Row<"checks">>("payment_reconciliations", "id,period_start,period_end,payment_method,expected_amount,settled_amount,variance,notes", "reconciled_at"),
    newest<Row<"documents">>("financial_documents", "id,document_number,document_type,snapshot,created_at", "created_at"),
    all<HotelFee>("hotel_fee_catalog", "code,name,unit_amount,active,version", "code"),
  ]);
  if (policy.error) throw policy.error;
  const zone = policy.data.hotel_timezone || "Asia/Manila", { grossCollected, refundsIssued, netCollections } = summarizeCollections(payments);
  return {
    at: new Date().toISOString(), today: hotelToday(zone), folios: desk.folios, drawers: cash.drawers, totals: { received: grossCollected, refunded: refundsIssued, net: netCollections },
    fees: fees.map(fee => ({ ...fee, unit_amount: Number(fee.unit_amount) })).sort((a, b) => a.name.localeCompare(b.name)), limit: { amount: Number(policy.data.manager_correction_limit), version: policy.data.manager_correction_limit_version },
    ...buildMoney({ handoffs, audits, reviews, payments, stays, shifts, staff, checks, documents }, cash.drawers, cash.refunds, hotelToday(zone), zone),
  };
}
