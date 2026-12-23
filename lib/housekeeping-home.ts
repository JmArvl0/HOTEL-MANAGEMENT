import { clockText, guestText, timeOf } from "@/lib/shift-time";
import type { RecordItem } from "@/lib/types";

// What the Housekeeper Home shows, derived only from rows the Housekeeping role already loads.
const hotelDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" });
const clock = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });
const shortDay = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", month: "short", day: "numeric" });

/** What the Manager wrote after a failed inspection or a room check. */
const MANAGER_NOTE = /^(Inspection failed|Manager check): /;
const GENERATED_NOTE = "Created from authoritative Guest Request";
const OPEN_TASK = ["pending", "assigned", "deferred"];

export type PriorityReason = { text: string; tone: "overdue" | "attention" | "info" };
export type HomeRequest = { request: RecordItem; started: boolean; room: string };
export type Reclean = { task: RecordItem; reason: string; mine: boolean };

/** "9:12 AM" today, "Dec 11, 9:12 AM" otherwise; null when there is no usable time. */
export function homeTime(value: unknown, now: Date): string | null {
  const date = typeof value === "string" && value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return hotelDay.format(date) === hotelDay.format(now) ? clock.format(date) : `${shortDay.format(date)}, ${clock.format(date)}`;
}

const inspectionReason = (task: RecordItem) => {
  const notes = String(task.notes ?? "");
  return MANAGER_NOTE.test(notes) ? notes.replace(MANAGER_NOTE, "").trim() : "";
};

/** Why a task is near the top. Always at least one reason, so no card is left unexplained. */
export function priorityReasons(task: RecordItem, now: Date): PriorityReason[] {
  const reasons: PriorityReason[] = [];
  const today = hotelDay.format(now);
  const arrival = typeof task.next_arrival === "string" ? task.next_arrival : null;
  const time = timeOf(task.next_arrival_time);
  if (arrival) {
    const day = shortDay.format(new Date(`${arrival}T12:00:00+08:00`));
    const text = arrival === today ? guestText(time, now) : `Next guest arrives ${day}${time ? `, ${clockText(time, now)}` : ""}`;
    reasons.push({ text, tone: arrival !== today ? "info" : text.startsWith("Guest was") ? "overdue" : "attention" });
    if (task.next_arrival_early === true) reasons.push({ text: "Early arrival, before standard check-in", tone: "attention" });
  }
  if (task.service_outcome === "late_service") reasons.push({ text: "Guest asked for late service", tone: "attention" });
  if (task.task_type === "reclean") reasons.push({ text: inspectionReason(task) ? `Last check found: ${inspectionReason(task)}` : "Needs another clean", tone: "attention" });
  const note = String((task.service_outcome === "late_service" && task.service_outcome_note) || task.notes || "").trim();
  if (note && note !== GENERATED_NOTE && !MANAGER_NOTE.test(note)) reasons.push({ text: `Note: ${note}`, tone: "info" });
  if (!reasons.length) reasons.push({ tone: "info", text: task.priority === "urgent" ? "Marked urgent" : task.priority === "high" ? "Marked high priority"
    : task.status === "in_progress" ? "Already started" : "Next in your assigned work" });
  return reasons;
}

/** A request and its room task move together, except when the room already had active work at
 *  start, or the request closed before migration 20261212020000. Home counts the more advanced. */
export function withRequestProgress(tasks: RecordItem[], requests: RecordItem[]): RecordItem[] {
  const byId = new Map(requests.map(request => [String(request.id), request]));
  return tasks.map(task => {
    const request = task.guest_request_id ? byId.get(String(task.guest_request_id)) : undefined;
    if (!request || task.status === "completed") return task;
    if (request.status === "completed" || request.status === "cancelled") return { ...task, status: request.status, completed_at: request.completed_at ?? null };
    return request.status === "in_progress" && OPEN_TASK.includes(String(task.status)) ? { ...task, status: "in_progress" } : task;
  });
}

/** Open, approved Housekeeping requests whose room task is assigned to this worker. */
export function myGuestRequests(tasks: RecordItem[], requests: RecordItem[], userId: string): HomeRequest[] {
  const mine = new Map(tasks.filter(task => task.assigned_user_id === userId && task.guest_request_id && task.status !== "cancelled")
    .map(task => [String(task.guest_request_id), task]));
  return requests.flatMap(request => {
    const task = mine.get(String(request.id));
    if (!task || request.department !== "housekeeping" || request.approval_status !== "approved" || !["open", "in_progress"].includes(String(request.status))) return [];
    return [{ request, started: request.status === "in_progress" || task.status === "in_progress", room: String(task.room_number ?? "") }];
  }).sort((a, b) => String(a.request.created_at ?? "").localeCompare(String(b.request.created_at ?? "")));
}

/** Stayover rooms that cannot be serviced while Do Not Disturb is active. */
export const comeBackLater = (myTasks: RecordItem[]) => myTasks.filter(task =>
  task.dnd_active === true && task.task_type === "stayover_cleaning" && [...OPEN_TASK, "in_progress"].includes(String(task.status)));

/** A failed inspection opens an unassigned re-clean, so unclaimed ones are shown with the worker's own. */
export function failedInspections(tasks: RecordItem[], userId: string): Reclean[] {
  return tasks.flatMap(task => {
    const reason = inspectionReason(task);
    if (task.task_type !== "reclean" || !reason || ![...OPEN_TASK, "in_progress"].includes(String(task.status))) return [];
    if (task.assigned_user_id && task.assigned_user_id !== userId) return [];
    return [{ task, reason, mine: task.assigned_user_id === userId }];
  }).sort((a, b) => Number(b.mine) - Number(a.mine));
}

// Inventory categories are free text; each team sees only the ones that belong to it.
const MAINTENANCE_SUPPLY = /maintenance|engineering|spare|tool|hardware|equipment|hvac|electrical|plumbing/i;
export const lowSupplies = (inventory: RecordItem[], team: "housekeeping" | "maintenance" = "housekeeping") => inventory
  .filter(item => MAINTENANCE_SUPPLY.test(String(item.category ?? "")) === (team === "maintenance") && Number(item.quantity) <= Number(item.reorder_point))
  .sort((a, b) => Number(a.quantity) / (Number(a.reorder_point) || 1) - Number(b.quantity) / (Number(b.reorder_point) || 1) || String(a.name).localeCompare(String(b.name)));

export type RoomLook = "ready" | "inspect" | "cleaning" | "dirty" | "held" | "guest";
/** How close a room is to its next guest. The room record decides, never the task list alone. */
export function roomLook(room: RecordItem): RoomLook {
  if (room.board_state === "out_of_service" || room.status === "maintenance") return "held";
  if (room.status === "occupied") return "guest";
  if (room.housekeeping === "clean") return "ready";
  return room.housekeeping === "inspection" ? "inspect" : room.housekeeping === "cleaning" ? "cleaning" : "dirty";
}
