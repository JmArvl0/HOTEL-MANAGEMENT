import type { HomeOrder } from "@/lib/maintenance-home";
import type { Role } from "@/lib/types";

// Haven Repairs: one clear next step for each maintenance order. The database functions stay the
// authority. These rules only decide which step to offer, so nobody is sent into an error.

export type RepairStatus = "open" | "assigned" | "in_progress" | "waiting_parts" | "deferred" | "resolved" | "completed" | "cancelled";
export type Repair = {
  id: string; equipment?: string; room_id?: string | null; room_number: string | null; target_label: string | null; issue: string; category: string | null; priority: string | null; severity: string | null;
  status: RepairStatus; assignee: string | null; assigned_user_id: string | null; serviceability_impact: string | null; serviceability_reason: string | null;
  diagnosis: string | null; parts_status: string | null; external_service_required: boolean | null; estimated_completion: string | null;
  waiting_reason: string | null; resolution: string | null; notes?: string | null; version: number; created_at: string; resolved_at: string | null; completed_at: string | null;
};
export type RepairAction = "assign" | "start" | "diagnose" | "resolve" | "close" | "defer" | "progress" | "cancel" | "escalate" | "handover";
export type RepairImpact = Pick<HomeOrder, "arrivalToday" | "occupied">;

export const STATUS_TEXT: Record<RepairStatus, string> = {
  open: "Not claimed", assigned: "Claimed", in_progress: "Being repaired", waiting_parts: "Waiting for parts", deferred: "Postponed", resolved: "Fixed, not closed", completed: "Closed", cancelled: "Cancelled",
};
const RANK: Record<string, number> = { critical: 0, urgent: 1, high: 2, normal: 3, low: 4 };
export const priorityOf = (order: Pick<Repair, "priority">) => order.priority && order.priority in RANK ? order.priority : "normal";

export const isWaiting = (order: Repair) => order.status === "waiting_parts" || order.status === "deferred";
export const isFinished = (order: Repair) => order.status === "completed" || order.status === "cancelled";
export const blocksRoom = (order: Repair) => !isFinished(order) && (order.serviceability_impact === "blocked" || order.serviceability_impact === "out_of_service");
export const isRoom = (order: Pick<Repair, "room_number">) => Boolean(order.room_number);
/** Open and critical, wherever it is. It comes before every other repair, also before a guest arriving. */
export const isCritical = (order: Repair) => !isFinished(order) && order.status !== "resolved" && priorityOf(order) === "critical";
/** A serious problem in a shared place blocks no room, so it needs its own warning. */
export const isSeriousPlace = (order: Pick<Repair, "room_number" | "priority"> & { status: string }) => !isRoom(order) && !["resolved", "completed", "cancelled"].includes(order.status) && RANK[priorityOf(order)] <= RANK.high;
/** The database asks the Manager to inspect a room after a serious repair that blocked it. */
export const managerInspects = (order: Repair) => isRoom(order) && blocksRoom(order) && RANK[priorityOf(order)] <= RANK.high;
/** A place name that is really a room number. Such a report must name the room, or a serious problem would not block it. */
export const namesRoom = (place: string) => /^(room|rm\.?|#)?\s*\d+[a-z]?$/i.test(place.trim());
export const placeOf = (order: Repair) => order.room_number ? `Room ${order.room_number}` : order.target_label?.trim() || "Hotel facility";

/** How many of the five steps (claimed, started, cause found, fixed, closed) are behind this order. */
export function stepsDone(order: Repair): number {
  if (order.status === "completed") return 5;
  if (order.status === "resolved") return 4;
  if (order.status === "open") return 0;
  if (order.status === "assigned") return 1;
  return order.diagnosis?.trim() ? 3 : 2;
}

/** Priorities a Manager can raise this order to. Never offers a step down. */
export const raiseChoices = (order: Repair) => (["high", "urgent"] as const).filter(level => RANK[level] < RANK[priorityOf(order)]);

/** The one step to offer now, or null when this person has nothing to do here. */
export function nextAction(order: Repair, role: Role, actorId: string): RepairAction | null {
  if (isFinished(order)) return null;
  if (role === "manager") return order.status !== "resolved" && raiseChoices(order).length ? "escalate" : null;
  if (role !== "maintenance") return null;
  if (!order.assigned_user_id && ["open", "assigned", "waiting_parts", "deferred"].includes(order.status)) return "assign";
  if (order.assigned_user_id !== actorId) return null;
  if (order.status === "assigned" || isWaiting(order)) return "start";
  if (order.status === "in_progress") return order.diagnosis?.trim() ? "resolve" : "diagnose";
  return order.status === "resolved" ? "close" : null;
}

/** Saved by the database when a serious report blocks a room by itself. It is not a technician's reason. */
export const UNCHECKED_REASON = "Serious problem reported. Maintenance has not checked it yet.";
export const isUnchecked = (order: Repair) => blocksRoom(order) && order.serviceability_reason === UNCHECKED_REASON;

/** Less common steps, kept inside the open repair. A report that blocks a room cannot be cancelled. */
export function otherActions(order: Repair, role: Role, actorId: string): RepairAction[] {
  const steps = stepsFor(order, role, actorId).filter(action => action !== "cancel" || !(blocksRoom(order) && isRoom(order)));
  return canHandOver(order, role, actorId) ? [...steps, "handover"] : steps;
}
/** Technicians move their own repairs. A Manager can move anyone's, such as when the technician has left. */
const canHandOver = (order: Repair, role: Role, actorId: string) => Boolean(order.assigned_user_id) && !isFinished(order)
  && (role === "manager" || role === "maintenance" && order.assigned_user_id === actorId);
function stepsFor(order: Repair, role: Role, actorId: string): RepairAction[] {
  if (role !== "maintenance") return [];
  if (!order.assigned_user_id) return ["open", "assigned", "waiting_parts", "deferred"].includes(order.status) ? ["cancel"] : [];
  if (order.assigned_user_id !== actorId) return [];
  const cause: RepairAction[] = order.diagnosis?.trim() ? ["diagnose"] : [];
  if (order.status === "in_progress") return ["defer", "progress", ...cause];
  if (isWaiting(order)) return ["progress", ...cause, "cancel"];
  return order.status === "assigned" || order.status === "open" ? ["cancel"] : [];
}

/** Urgent work first. The order of open repairs is the server's; waiting and fixed ones follow it. */
export function sortRepairs(orders: Repair[], ranking: Map<string, number> | null): Repair[] {
  const group = (order: Repair) => isFinished(order) ? 3 : order.status === "resolved" ? 2 : isWaiting(order) ? 1 : 0;
  const place = (order: Repair) => ranking?.get(order.id) ?? Number.MAX_SAFE_INTEGER;
  // A stale or missing arrival feed must never outrank an active safety call.
  const safety = (order: Repair) => isCritical(order) ? 0 : group(order) < 2 && priorityOf(order) === "urgent" ? 1 : 2;
  return [...orders].sort((a, b) => safety(a) - safety(b) || group(a) - group(b)
    || (isFinished(a) ? b.created_at.localeCompare(a.created_at) : 0)
    || place(a) - place(b) || Number(blocksRoom(b) || isSeriousPlace(b)) - Number(blocksRoom(a) || isSeriousPlace(a)) || RANK[priorityOf(a)] - RANK[priorityOf(b)] || a.created_at.localeCompare(b.created_at));
}

export const SERIOUS_PLACE = "Serious problem in a shared area";
/** Why this repair matters now. Without the arrivals check it says so instead of "no guest". */
export function whyNow(order: Repair, impact: RepairImpact | undefined): { text: string; tone?: "bad" | "warn" } {
  if (isFinished(order)) return { text: "Nothing left to do" };
  if (impact?.arrivalToday) return { text: "Guest arrives today", tone: "bad" };
  if (impact?.occupied) return { text: "Guest is in the room", tone: "warn" };
  if (blocksRoom(order)) return { text: isRoom(order) ? "Room cannot be sold" : "Cannot be used", tone: "bad" };
  if (isSeriousPlace(order)) return { text: SERIOUS_PLACE, tone: "bad" };
  if (order.status === "resolved") return { text: "Ready to close" };
  return { text: impact || !isRoom(order) ? "No guest affected" : "Guests not checked" };
}

const hotelDay = (value: string | number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(value));
export function ageText(order: Repair, now: number): string {
  const days = Math.max(0, Math.round((Date.parse(hotelDay(now)) - Date.parse(hotelDay(order.created_at))) / 86_400_000));
  return days === 0 ? "reported today" : `open ${days} ${days === 1 ? "day" : "days"}`;
}
