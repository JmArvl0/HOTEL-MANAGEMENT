import { hotelToday } from "@/lib/booking";
import { shiftDate } from "@/lib/analytics/types";
import { isoDayBit } from "@/lib/days-of-week";
import { loadCashReview } from "@/lib/cash-review-read";
import { loadCommandCenter } from "@/lib/command-center";
import type { ManagerContext } from "@/lib/manager-route";
import { canSetRoomTypeRate } from "@/lib/permissions";
import type { RatePlan } from "@/lib/rate-plans";
import { readAllRows } from "@/lib/read-all-rows";
import { logServerError } from "@/lib/server-errors";
import type { Role } from "@/lib/types";
import { buildAttention, currentRate, type Attention, type AttentionRole, type Decisions, type PendingRate } from "./attention";

export const hasAttention = (role: Role): role is AttentionRole => role === "owner" || role === "manager";

async function read<T>(name: string, load: () => Promise<T>) {
  try { return { data: await load(), at: new Date().toISOString() }; }
  catch (error) { logServerError(`ai.attention.${name}`, error); return { data: null, at: null }; }
}

/** The first night from today that the plan covers. A weekend plan starts on its first weekend night, not on its first date. */
function firstNight(plan: RatePlan, today: string): string {
  const from = plan.start_date < today ? today : plan.start_date;
  const nights = Array.from({ length: 7 }, (_, index) => shiftDate(from, index));
  return nights.find(date => date <= plan.end_date && (plan.days_of_week & isoDayBit(date)) !== 0) ?? from;
}

/** Rates, promos and stay rules that wait for the Owner. */
export async function loadDecisions(db: ManagerContext["client"], today = hotelToday()): Promise<Decisions> {
  type Plan = RatePlan & { reason: string | null };
  const waiting = async (table: "promo_codes" | "stay_rules") => {
    const { count, error } = await db.from(table).select("id", { count: "exact", head: true }).eq("status", "pending");
    if (error || count === null) throw error ?? new Error(`${table} could not be counted.`);
    return count;
  };
  const [plans, bases, types, promos, rules] = await Promise.all([
    readAllRows<Plan>(() => db.from("room_rate_plans").select("id,room_type_id,name,start_date,end_date,days_of_week,nightly_rate,status,reason,decided_at").in("status", ["pending", "active"]).gte("end_date", today).returns<Plan[]>()),
    readAllRows<{ id: string; room_type_id: string; proposed_rate: number | string; reason: string | null }>(() => db.from("room_rate_proposals").select("id,room_type_id,proposed_rate,reason").eq("status", "pending")),
    readAllRows<{ id: string; name: string; base_rate: number | string }>(() => db.from("room_types").select("id,name,base_rate")),
    waiting("promo_codes"), waiting("stay_rules"),
  ]);
  const type = new Map(types.map(row => [row.id, row])), active = plans.filter(plan => plan.status === "active");
  const nightly = plans.filter(plan => plan.status === "pending").sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id.localeCompare(b.id)).map((plan): PendingRate => {
    const room = type.get(plan.room_type_id), from = firstNight(plan, today);
    return { id: plan.id, roomType: room?.name ?? "Room", rate: Number(plan.nightly_rate), now: room ? currentRate(room.base_rate, active.filter(row => row.room_type_id === plan.room_type_id), from) : null, from, to: plan.end_date, reason: plan.reason?.trim() ?? "" };
  });
  const standard = bases.map((row): PendingRate => {
    const room = type.get(row.room_type_id);
    return { id: row.id, roomType: room?.name ?? "Room", rate: Number(row.proposed_rate), now: room ? Number(room.base_rate) : null, from: null, to: null, reason: row.reason?.trim() ?? "" };
  });
  return { rates: [...nightly, ...standard], promos, rules };
}

export async function loadAttention(context: ManagerContext & { role: AttentionRole }): Promise<Attention> {
  const [overview, cash, decisions] = await Promise.all([
    read("overview", () => loadCommandCenter(context)),
    read("cash", () => loadCashReview(context.client, context.actorId)),
    canSetRoomTypeRate(context.role) ? read("decisions", () => loadDecisions(context.client)) : null,
  ]);
  return buildAttention(context.role, { overview, cash, decisions });
}
