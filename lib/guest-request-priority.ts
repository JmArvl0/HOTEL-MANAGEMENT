import { z } from "zod";
import { assess, IMPACT_FLAGS, isEquipment } from "@/lib/repair-priority";
import { servicePriority } from "@/lib/service-priority";
import type { supabase } from "@/lib/supabase";

const repairFields = z.object({
  equipment: z.string().max(48).refine(isEquipment),
  flags: z.array(z.enum(IMPACT_FLAGS)).max(IMPACT_FLAGS.length),
  issue: z.string().max(1000),
});
const rank = ["low", "normal", "high", "urgent", "critical"];

type Submission = { reservationId: string; ids: string[] };
type Client = NonNullable<typeof supabase>;

/**
 * The existing submission RPC inserts Normal. The review RPC copies priorities to work orders
 * synchronously, so retry classification on pending rows before approval as well. Never overwrite a
 * higher priority, a concurrent edit or a finished decision. No change to the approval itself here.
 */
export async function prepareGuestBatch(db: Client, batchId: string, submission?: Submission) {
  let query = db.from("guest_requests")
    .select("id,approval_status,department,request,requested_action,priority,reservations(room_id)")
    .eq("batch_id", batchId);
  if (submission) query = query.eq("reservation_id", submission.reservationId).in("id", submission.ids);
  else query = query.eq("approval_status", "pending");
  const rows = await query;
  if (rows.error || !rows.data || (submission && !rows.data.length)) throw Error("BATCH_UNAVAILABLE");
  const repairs = rows.data.filter(row => row.department === "maintenance");
  if (!submission && repairs.some(row => {
    const reservation = Array.isArray(row.reservations) ? row.reservations[0] : row.reservations;
    return !reservation?.room_id;
  })) return { needsRoom: true, repairIds: [] };
  for (const row of rows.data) {
    if (row.approval_status !== "pending") continue;
    const repair = repairFields.safeParse(row.requested_action?.repair);
    const issue = String(row.request ?? "");
    const next = row.department === "maintenance"
      ? assess({
          role: "front_desk", inRoom: true,
          issue: repair.success ? repair.data.issue : issue,
          key: repair.data?.equipment, flags: repair.data?.flags,
        })
      : servicePriority(issue, row.department);
    if (rank.indexOf(next.priority) <= rank.indexOf(row.priority)) continue;
    const update = db.from("guest_requests").update({ priority: next.priority })
      .eq("id", row.id).eq("approval_status", "pending");
    const result = await (row.priority == null ? update.is("priority", null) : update.eq("priority", row.priority))
      .select("id").maybeSingle();
    if (result.error || !result.data) throw Error("PRIORITY_CONFLICT");
  }
  return { needsRoom: false, repairIds: repairs.map(row => String(row.id)) };
}
