import { groupRequestBatches, requestCode, type RequestBatchItem } from "@/lib/request-batches";
import { dueTime, REQUEST_OVERDUE_MINUTES } from "@/lib/operating-workload";
import { requestLabel } from "@/lib/request-options";
import { linkedStock, type RequestableInventoryRow, type RequestableStock } from "./request-stock";
import type { Role } from "@/lib/types";

export type StaffRequest = RequestBatchItem & {
  repair?: unknown;
  guest_id?: string | null;
  service_vip?: boolean;
  priority_reason?: string;
  inventory_item_id?: string | null;
  priority: string;
  severity?: string | null;
  escalation_status?: string | null;
  escalated_at?: string | null;
  manager_resolution?: string | null;
  completed_at?: string | null;
  due_at?: string | null;
  /** When the hotel counts it late: its due time, or the policy's limit. Set by the server. */
  overdue_at?: string | null;
  reservation?: { confirmation_number: string | null; guest_name: string | null; room_type: string | null; room_number: string | null } | null;
};

export type StockFeed = { requestable: RequestableStock[]; inventory: RequestableInventoryRow[] };
export type Queue = "all" | "review" | "service" | "done";
export const queueLabels = { all: "All", review: "Needs review", service: "In service", done: "Resolved" };
export const approvalLabels = { unknown: "Approval unavailable", approved: "Approved", pending: "Awaiting approval", rejected: "Declined", withdrawn: "Withdrawn" };
export const stockLabels = { in_stock: "In stock", low: "Low stock", out: "Out of stock", unavailable: "Unavailable" };
export const display = (value: string) => value.replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
export const hotelTime = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
export const clockTime = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", timeStyle: "short" });

export function waitDuration(start: number, now: number) {
  const mins = Math.floor((now - start) / 60000);
  if (!Number.isFinite(mins) || mins < 1) return "";
  if (mins < 60) return `${mins} min`;
  if (mins >= 1440) return `${Math.floor(mins / 1440)}d`;
  return Math.floor(mins / 60) + "h" + (mins % 60 ? " " + (mins % 60) + "m" : "");
}

export function elapsed(created: string, now: number) {
  const duration = waitDuration(Date.parse(created), now);
  return duration ? duration + " ago" : "Just now";
}

// The portal repeats a shared description on each line. Only its generated
// first line carries counts. Never infer quantities from a free-text note.
function filedLine(item: StaffRequest, hasQuantities: boolean) {
  const raw = item.request.trim();
  const separator = item.request_type ? raw.indexOf(": ") : -1;
  const title = separator > 0 ? raw.slice(0, separator) : raw || requestLabel(item.request_type ?? "");
  const description = separator > 0 ? raw.slice(separator + 2) : "";
  const [first, ...rest] = description.split("\n");
  const pairs = first.trim().split(", ").map(part => part.match(/^(Extra towels|Extra pillows) × ([1-9]\d*)$/i));
  const counted = hasQuantities && pairs.every(Boolean);
  const quantity = counted
    ? pairs.find(pair => pair?.[1].toLowerCase() === requestLabel(item.request_type ?? "").toLowerCase())?.[2] : undefined;
  return { item, title, quantity, note: (counted ? rest.join("\n") : description).trim() };
}

export function stockIndex(feed: StockFeed | null) {
  return new Map(feed?.inventory.map(item => [item.id, linkedStock(item)]));
}

export const priorityLevels = ["low", "normal", "high", "urgent", "critical"];
export function requestQueue(requests: StaffRequest[], role: Role, stock: ReturnType<typeof stockIndex>, now: number) {
  const departmental = role === "housekeeping" || role === "maintenance";
  const scoped = departmental ? requests.filter(item => item.department === role && item.approval_status === "approved") : requests;
  return groupRequestBatches(scoped).map(batch => {
    const first = batch.items[0];
    const code = requestCode(batch);
    const room = first.reservation?.room_number ? `Room ${first.reservation.room_number}` : "Room unassigned";
    const guest = role === "housekeeping" ? "" : first.reservation?.guest_name || first.guest_id || "Guest";
    const booking = role === "housekeeping" ? "" : first.reservation?.confirmation_number || first.reservation_id;
    const hasQuantities = batch.items.some(item => item.request_type === "extra_towels" || item.request_type === "extra_pillows");
    const lines = batch.items.map(item => {
      const open = ["pending", "approved"].includes(item.approval_status) && ["open", "in_progress"].includes(item.status);
      const supply = open && item.inventory_item_id ? stock.get(item.inventory_item_id) : undefined;
      return { ...filedLine(item, hasQuantities), open, supply };
    });
    const active = lines.filter(line => line.item.approval_status !== "withdrawn");
    const pending = active.filter(line => line.open && line.item.approval_status === "pending");
    const approved = active.filter(line => line.item.approval_status === "approved" && line.item.status !== "cancelled");
    const done = approved.filter(line => line.item.status === "completed").length;
    const working = approved.filter(line => line.item.status === "in_progress").length;
    const outstanding = active.filter(line => line.open);
    // Legacy demo rows can lack review metadata. Never treat an open one as approved or resolved.
    const unverified = active.some(({ item }) => !item.approval_status);
    const approval = unverified ? "unknown" as const : batch.approval;
    const needsReview = pending.length > 0 || (unverified && active.some(({ item }) => ["open", "in_progress"].includes(item.status)));
    const queue: Exclude<Queue, "all"> = needsReview ? "review" : outstanding.length ? "service" : "done";
    const overdue = outstanding.some(({ item }) => {
      return (item.overdue_at ? Date.parse(item.overdue_at) : dueTime(item, REQUEST_OVERDUE_MINUTES)) < now;
    });
    const priority = Math.max(-1, ...outstanding.map(({ item }) => Math.max(priorityLevels.indexOf(item.priority), priorityLevels.indexOf(item.severity ?? ""))));
    const escalated = outstanding.some(line => line.item.escalation_status === "escalated");
    const blocked = outstanding.some(line => line.supply?.state === "out");
    // Explicit deadlines and overdue work take precedence over a VIP tie.
    // The derived queue includes only open items when calculating urgency.
    const deadlines = outstanding.flatMap(({ item }) => {
      const time = item.overdue_at ? Date.parse(item.overdue_at) : dueTime(item, REQUEST_OVERDUE_MINUTES);
      return Number.isFinite(time) && (item.due_at || time < now) ? [time] : [];
    });
    const deadline = Math.min(...deadlines);
    const vip = !escalated && !overdue && !deadlines.length && priority <= 1 && (role === "manager" || role === "front_desk") && outstanding.some(({ item }) => item.service_vip === true);
    const highPriority = priority >= 2;
    const attention = highPriority || overdue || escalated;
    const preview = (active.length ? active : lines).map(line => line.quantity ? `${line.title} ×${line.quantity}` : line.title).join(" · ");
    const notes = [...new Set((active.length ? active : lines).map(line => line.note).filter(Boolean))];
    const search = [code, batch.key, room, guest, booking, preview, ...lines.flatMap(({ item }) =>
      [item.id, item.request, item.request_type, display(item.department)])].join(" ").toLowerCase();
    return {
      ...batch, approval, code, room, guest, booking, lines, active, approved, pending, done, working, queue, overdue, blocked,
      escalated, highPriority, attention, deadline, vip, preview, notes, search, priority: priorityLevels[priority],
      fulfilled: approved.length > 0 && done === approved.length && !pending.length,
      age: elapsed(first.created_at, now),
    };
  }).sort((a, b) =>
    Number(b.attention) - Number(a.attention)
    || priorityLevels.indexOf(b.priority) - priorityLevels.indexOf(a.priority)
    || Number(b.escalated) - Number(a.escalated)
    || Number(b.overdue) - Number(a.overdue)
    || (a.deadline === b.deadline ? 0 : a.deadline - b.deadline)
    || Number(b.vip) - Number(a.vip));

}

export type Submission = ReturnType<typeof requestQueue>[number];
export type RequestLine = Submission["lines"][number];
export function queueCounts(rows: Submission[]) {
  const counts = { all: rows.length, review: 0, service: 0, done: 0 };
  for (const row of rows) counts[row.queue]++;
  return counts;
}

export function activity(batch: Submission) {
  const events = new Map<string, { at: number; label: string }>();
  const add = (stamp: string | null | undefined, label: string) => {
    const at = Date.parse(stamp ?? "");
    if (Number.isFinite(at)) events.set(stamp + label, { at, label });
  };
  add(batch.items[0].created_at, "Submitted");
  for (const { item, title } of batch.lines) {
    if (item.approval_status === "approved" || item.approval_status === "rejected") add(item.approved_at, approvalLabels[item.approval_status]);
    add(item.escalated_at, `${title} escalated`);
    add(item.completed_at, `${title} completed`);
  }
  return [...events.values()].sort((a, b) => b.at - a.at);
}
