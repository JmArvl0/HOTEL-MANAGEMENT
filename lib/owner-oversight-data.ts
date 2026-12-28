import { summarizeCollections } from "./accounting";
import { shiftDate } from "./analytics/types";
import { hotelToday } from "./booking";
import { activeApprovals, careStatuses, maintenanceStatuses, requestStatuses } from "./operating-workload";
import type { OwnerContext } from "./owner-route";
import { oversightSnapshot, type OperatingInput, type OversightData } from "./owner-oversight";
import { owedOn, type OpenBalance } from "./folios";
import { readAllRows } from "./read-all-rows";

type Client = OwnerContext["client"];

// Department summaries need only paid refunds and open balances. A failed summary
// must not hide room or guest-service issues.
async function accountingSummary(db: Client) {
  const [balances, refunds] = await Promise.all([
    readAllRows<OpenBalance>(() => db.from("invoices").select("id,balance,settled:terminal_settlement->>kind,reservations(status),folio_charges(amount),financial_adjustments(direction,amount)").gt("balance", 0).returns<OpenBalance[]>()),
    readAllRows<Record<string, unknown>>(() => db.from("payments").select("id,status,purpose,amount").eq("status", "paid").eq("purpose", "refund")),
  ]);
  return { outstanding: balances.reduce((sum, row) => sum + owedOn(row), 0), refunds: summarizeCollections(refunds).refundsIssued };
}

async function managementSummary(db: Client) {
  const rows = await readAllRows<{ authority_level: string }>(() => db.from("manager_approval_requests").select("id,authority_level").eq("status", "pending"));
  const owner = rows.filter(row => row.authority_level === "owner").length;
  return { pending: rows.length - owner, owner };
}

export async function loadOversight(db: Client, departments: boolean): Promise<OversightData> {
  const policy = await db.from("hotel_operational_policies")
    .select("hotel_timezone,housekeeping_turnover_overdue_minutes,guest_request_overdue_minutes").eq("key", "default").single();
  if (policy.error || !policy.data) throw new Error("Hotel policy unavailable");
  const timeZone = policy.data.hotel_timezone;
  const today = hotelToday(timeZone);
  const [rooms, stays, tasks, orders, requests, supplies, management, accounting] = await Promise.all([
    readAllRows<OperatingInput["rooms"][number]>(() => db.from("rooms")
      .select("id,number,floor,type,status,housekeeping,administratively_active").order("number")),
    readAllRows<OperatingInput["stays"][number]>(() => db.from("reservations")
      .select("id,confirmation_number,room_id,room_type,status,check_in,check_out,expected_arrival")
      .in("status", ["pending","confirmed","checked_in"]).lt("check_in", shiftDate(today, 7)).gte("check_out", today)),
    readAllRows<OperatingInput["tasks"][number]>(() => db.from("housekeeping_tasks")
      .select("id,room_id,room_number,task,priority,status,created_at").in("status", careStatuses)),
    readAllRows<OperatingInput["orders"][number]>(() => db.from("maintenance_orders")
      .select("id,room_id,room_number,issue,priority,severity,status,serviceability_impact,created_at").in("status", maintenanceStatuses)),
    readAllRows<OperatingInput["requests"][number]>(() => db.from("guest_requests")
      .select("id,reservation_id,batch_id,approval_status,department,priority,status,escalation_status,created_at,due_at")
      .in("status", requestStatuses).in("approval_status", activeApprovals)),
    readAllRows<OperatingInput["supplies"][number]>(() => db.from("inventory").select("id,name,unit,quantity,reorder_point")),
    departments ? managementSummary(db).catch(() => null) : null,
    departments ? accountingSummary(db).catch(() => null) : null,
  ]);
  return { ...oversightSnapshot({ rooms, stays, tasks, orders, requests, supplies, today, timeZone, now: Date.now(),
    careMinutes: Number(policy.data.housekeeping_turnover_overdue_minutes),
    requestMinutes: Number(policy.data.guest_request_overdue_minutes) }), management, accounting };
}
