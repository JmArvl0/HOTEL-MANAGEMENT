import { hotelToday } from "@/lib/booking";
import { buildFolios, type FolioDesk, type FolioSource } from "@/lib/folios";
import { readAllRows } from "@/lib/read-all-rows";
import { ROOM_NIGHT_FIELDS } from "@/lib/room-nights";
import type { supabase } from "@/lib/supabase";

/** Every folio with its stay, charges and corrections, plus what this Manager may correct. Read only. */
export async function loadFolioDesk(db: NonNullable<typeof supabase>, actorId: string, reservationId?: string): Promise<FolioDesk> {
  const all = <T>(table: string, fields: string) => readAllRows<T>(() => {
    const query = db.from(table).select(fields);
    if (reservationId !== undefined) query.eq(table === "reservations" ? "id" : "reservation_id", reservationId);
    return query.returns<T[]>();
  });
  const [policy, invoices, stays, charges, adjustments, nights] = await Promise.all([
    db.from("hotel_operational_policies").select("hotel_timezone,day_close_primary_id,day_close_backup_id,manager_correction_limit").eq("key", "default").single(),
    all<FolioSource["invoices"][number]>("invoices", "id,reservation_id,guest_name,amount,paid,balance,credit_balance,status,settled:terminal_settlement->>kind"),
    all<FolioSource["stays"][number]>("reservations", "id,status,check_in,check_out,room_number,confirmation_number,room_type"),
    all<FolioSource["charges"][number]>("folio_charges", "id,invoice_id,description,amount"),
    all<FolioSource["adjustments"][number]>("financial_adjustments", "id,invoice_id,transaction_type,direction,amount,reason,source_charge_id,created_at"),
    all<FolioSource["nights"][number]>("room_charge_postings", `id,${ROOM_NIGHT_FIELDS}`),
  ]);
  if (policy.error) throw policy.error;
  const today = hotelToday(policy.data.hotel_timezone ?? undefined);
  return { today, assigned: [policy.data.day_close_primary_id, policy.data.day_close_backup_id].includes(actorId), limit: Number(policy.data.manager_correction_limit),
    folios: buildFolios({ invoices, stays, charges, adjustments, nights }, today) };
}
