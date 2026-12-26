import { countAccountReviews } from "@/lib/admin-overview";
import { hotelToday } from "@/lib/booking";
import { shiftDate } from "@/lib/analytics/types";
import { inspectionWaitsForGuest, isAwaitingInspection } from "@/lib/housekeeping-queue";
import { isoDayBit } from "@/lib/days-of-week";
import { loadCashReview } from "@/lib/cash-review-read";
import { loadCommandCenter } from "@/lib/command-center";
import { loadDeskFollowUp, loadFrontDeskToday } from "@/lib/front-desk-today";
import { loadMaintenanceHome } from "@/lib/maintenance-home";
import type { ManagerContext } from "@/lib/manager-route";
import { activeApprovals, countOpenRequests, REQUEST_OVERDUE_MINUTES, requestStatuses } from "@/lib/operating-workload";
import { canSetRoomTypeRate } from "@/lib/permissions";
import type { RatePlan } from "@/lib/rate-plans";
import { readAllRows } from "@/lib/read-all-rows";
import { logServerError } from "@/lib/server-errors";
import { listForRole } from "@/lib/staff-data";
import { buildAttention, currentRate, type Attention, type AttentionRole, type Decisions, type LeaderRole, type PendingRate, type Read } from "./attention";
import { adminItems, frontDeskItems, housekeepingItems, maintenanceItems, type Connections, type DeskRequests } from "./attention-staff";

type Client = ManagerContext["client"];

async function read<T>(name: string, load: () => Promise<T>): Promise<Read<T>> {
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
export async function loadDecisions(db: Client, today = hotelToday()): Promise<Decisions> {
  type Plan = RatePlan & { reason: string | null };
  const waiting = async (table: "promo_codes" | "stay_rules") => {
    const { count, error } = await db.from(table).select("id", { count: "exact", head: true }).eq("status", "pending");
    if (error || count === null) throw error ?? new Error(`${table} could not be counted.`);
    return count;
  };
  const [plans, bases, types, promos, rules] = await Promise.all([
    readAllRows<Plan>(() => db.from("room_rate_plans").select("id,room_type_id,name,start_date,end_date,days_of_week,nightly_rate,status,reason,decided_at").in("status", ["pending", "active"]).gte("end_date", today).returns<Plan[]>()),
    readAllRows<{ id: string; room_type_id: string; proposed_rate: number | string; reason: string | null }>(() => db.from("room_rate_proposals").select("id,room_type_id,proposed_rate,reason").eq("status", "pending")),
    readAllRows<{ id: string; name: string; base_rate: number | string; active: boolean | null }>(() => db.from("room_types").select("id,name,base_rate,active")),
    waiting("promo_codes"), waiting("stay_rules"),
  ]);
  const type = new Map(types.map(row => [row.id, row])), active = plans.filter(plan => plan.status === "active");
  const nightly = plans.filter(plan => plan.status === "pending").sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id.localeCompare(b.id)).map((plan): PendingRate => {
    const room = type.get(plan.room_type_id), from = firstNight(plan, today);
    return { id: plan.id, roomType: room?.name ?? "Room", rate: Number(plan.nightly_rate), now: room ? currentRate(room.base_rate, active.filter(row => row.room_type_id === plan.room_type_id), from) : null, from, to: plan.end_date, reason: plan.reason?.trim() ?? "", published: room?.active === true };
  });
  const standard = bases.map((row): PendingRate => {
    const room = type.get(row.room_type_id);
    return { id: row.id, roomType: room?.name ?? "Room", rate: Number(row.proposed_rate), now: room ? Number(room.base_rate) : null, from: null, to: null, reason: row.reason?.trim() ?? "", published: room?.active === true };
  });
  return { rates: [...nightly, ...standard], promos, rules };
}

/** The number of rows a query matches. A count that is missing is an error, never zero. */
async function counted(query: PromiseLike<{ count: number | null; error: unknown }>): Promise<number> {
  const { count, error } = await query;
  if (error || count === null) throw error ?? new Error("Records could not be counted.");
  return count;
}

/** Open notes left for this person. Never the text of a note. */
const loadHandovers = (db: Client, actorId: string, department: string) =>
  counted(db.from("shift_handovers").select("id", { count: "exact", head: true }).eq("department", department).eq("follow_up_user_id", actorId).is("resolved_at", null));

/** Requests Front Desk must review, and the approved ones that Front Desk itself must finish. */
async function loadDeskRequests(db: Client): Promise<DeskRequests> {
  type Row = { id: string; batch_id: string | null; created_at: string; due_at: string | null; department: string; approval_status: string; status: string; request: string | null; reservations: { room_number: string | null } | { room_number: string | null }[] | null };
  const [rows, policy] = await Promise.all([
    readAllRows<Row>(() => db.from("guest_requests").select("id,batch_id,created_at,due_at,department,approval_status,status,request,reservations(room_number)").in("status", requestStatuses).in("approval_status", activeApprovals)),
    db.from("hotel_operational_policies").select("guest_request_overdue_minutes").eq("key", "default").maybeSingle(),
  ]);
  const tally = (list: Row[]) => countOpenRequests(list, Number(policy.data?.guest_request_overdue_minutes ?? REQUEST_OVERDUE_MINUTES), Date.now());
  const oldest = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const waiting = oldest.filter(row => row.approval_status === "pending"), mine = oldest.filter(row => row.approval_status === "approved" && row.department === "front_desk");
  const room = ({ reservations }: Row) => (Array.isArray(reservations) ? reservations[0] : reservations)?.room_number ?? null;
  // One decision covers everything the guest sent together, so the lines show all of it.
  const batches = [...new Set(waiting.flatMap(row => row.batch_id ?? []))].map(id => {
    const together = waiting.filter(row => row.batch_id === id);
    return { id, room: room(together[0]), text: together.map(row => row.request ?? "Request").join(", ") };
  });
  const review = tally(waiting), own = tally(mine);
  return { toReview: review.requests, reviewLate: review.overdue, own: own.requests, ownLate: own.overdue, batches, ownList: mine.map(row => ({ id: row.id, room: room(row), text: row.request ?? "Request", started: row.status === "in_progress" })) };
}

/** The hotel has one cash drawer, so one open shift at most. */
async function loadOpenShift(db: Client, actorId: string) {
  const { data, error } = await db.from("cash_shifts").select("opened_at,staff_user_id").eq("status", "open").order("opened_at", { ascending: true }).limit(1).maybeSingle();
  if (error) throw error;
  return { openedOn: data ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(data.opened_at)) : null, mine: data?.staff_user_id === actorId };
}

/** Front Desk's own day, read the same way by the list and by HAVEN AI. */
export async function loadDesk(db: Client, actorId: string) {
  const [today, requests, rides, cash] = await Promise.all([
    read("desk", async () => {
      const [data, followUp] = await Promise.all([loadFrontDeskToday(db, "front_desk"), loadDeskFollowUp(db, actorId)]);
      return { ...data, followUp };
    }),
    read("desk-requests", () => loadDeskRequests(db)),
    read("desk-rides", () => counted(db.from("transportation_requests").select("id", { count: "exact", head: true }).eq("status", "REQUESTED"))),
    read("desk-cash", () => loadOpenShift(db, actorId)),
  ]);
  return { today, requests, rides, cash };
}

export async function loadConnections(db: Client): Promise<Connections> {
  const { data, error } = await db.rpc("integration_outbox_overview", { p_mode: "live" });
  if (error) throw error;
  const { partners = [], parked = [] } = (data ?? {}) as { partners?: { partner: string; counts: Record<string, number> }[]; parked?: unknown[] };
  return { connections: partners.map(({ partner, counts }) => ({ partner, messages: counts })), messagesThatNeedReview: parked.length };
}

/** Accounts by role and state. No names, emails or sign-in details. */
export async function loadAccounts(db: Client) {
  const rows = await readAllRows(() => db.from("user_accounts").select("id,role,active,account_status,recovery_required"));
  const active = rows.filter(row => row.active);
  return {
    activeAccounts: active.length, inactiveAccounts: rows.length - active.length,
    activeByRole: active.reduce<Record<string, number>>((counts, row) => ({ ...counts, [row.role]: (counts[row.role] ?? 0) + 1 }), {}),
    ...countAccountReviews(rows),
  };
}

export const loadFailedSignIns = (db: Client) =>
  counted(db.from("audit_logs").select("id", { count: "exact", head: true }).in("action", ["auth_login_failed", "otp_verification_failed"]).gte("created_at", new Date(Date.now() - 86_400_000).toISOString()));

/** The newest forecast update, whether it worked or not. */
export async function loadForecastRun(db: Client) {
  const { data, error } = await db.from("analytics_model_runs").select("generated_at,status").order("generated_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return { failed: data?.status === "failed", at: data?.generated_at ?? null };
}

/** Rooms the Manager can pass or send back now. A room with a guest or a serious repair must wait. */
async function loadInspections() {
  const waiting = (await listForRole("housekeeping_tasks", "manager")).filter(task => isAwaitingInspection(task) && !inspectionWaitsForGuest(task.room_status) && task.maintenance_blocked !== true && task.room_number);
  return waiting.map(task => ({ id: task.id, room: String(task.room_number) }));
}

/** The staff lists. Each reads only what that role's own pages already show. */
async function staffAttention(client: Client, actorId: string, role: Exclude<AttentionRole, LeaderRole>) {
  if (role === "front_desk") return frontDeskItems(await loadDesk(client, actorId));
  if (role === "admin") {
    const [connections, accounts, failedSignIns, forecast] = await Promise.all([
      read("connections", () => loadConnections(client)), read("accounts", () => loadAccounts(client)),
      read("sign-ins", () => loadFailedSignIns(client)), read("forecast-run", () => loadForecastRun(client)),
    ]);
    return adminItems({ connections, accounts, failedSignIns, forecast });
  }
  const [supplies, handovers] = [read("supplies", () => listForRole("inventory", role)), read("handovers", () => loadHandovers(client, actorId, role))];
  if (role === "housekeeping") {
    const [tasks, requests] = await Promise.all([read("cleaning", () => listForRole("housekeeping_tasks", role)), read("guest-requests", () => listForRole("guest_requests", role))]);
    return housekeepingItems({ tasks, requests, supplies: await supplies, handovers: await handovers }, actorId, hotelToday(), new Date());
  }
  const [home, toClose] = await Promise.all([
    read("repairs", () => loadMaintenanceHome(client, actorId)),
    read("repairs-to-close", () => readAllRows<{ id: string; room_number: string | null; target_label: string | null }>(() => client.from("maintenance_orders").select("id,room_number,target_label").eq("status", "resolved").eq("assigned_user_id", actorId))),
  ]);
  return maintenanceItems({ home, toClose, supplies: await supplies, handovers: await handovers });
}

export async function loadAttention(context: ManagerContext & { role: AttentionRole }): Promise<Attention> {
  const { client, actorId, role } = context;
  if (role !== "owner" && role !== "manager") return { ...await staffAttention(client, actorId, role), at: new Date().toISOString() };
  const [overview, cash, decisions, inspections] = await Promise.all([
    read("overview", () => loadCommandCenter({ ...context, role })),
    read("cash", () => loadCashReview(context.client, context.actorId)),
    canSetRoomTypeRate(role) ? read("decisions", () => loadDecisions(context.client)) : null,
    role === "manager" ? read("inspections", loadInspections) : null,
  ]);
  return buildAttention(role, { overview, cash, decisions, inspections });
}
