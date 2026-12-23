import { maintenanceBlockedRoomIds, roomBoardState, type BlockingOrder, type RackReservation, type RackRoom } from "./room-rack";

export const maintenanceStatuses = ["open", "assigned", "in_progress", "waiting_parts", "deferred"];
export const careStatuses = ["pending", "assigned", "in_progress", "deferred"];
export const requestStatuses = ["open", "in_progress"];
export const activeApprovals = ["pending", "approved"];

export function isCritical(row: { severity: string | null; priority: string | null }) {
  return row.severity === "critical" || row.priority === "critical" || row.priority === "urgent";
}

export function dueTime(row: { created_at: string; due_at?: string | null }, minutes: number) {
  return row.due_at ? Date.parse(row.due_at) : Date.parse(row.created_at) + minutes * 60000;
}

type OpenRequest = { id: string; batch_id?: string | null; created_at: string; due_at?: string | null };

/** Default for guest_request_overdue_minutes, used when the hotel policy cannot be read. */
export const REQUEST_OVERDUE_MINUTES = 60;

/** The one count of guest requests. A guest's submission is one request, however many items it holds,
 * and it is late when any of its open items is late. Pass open items only (requestStatuses, activeApprovals). */
export function countOpenRequests(items: OpenRequest[], minutes: number, now: number) {
  const submissions = (rows: OpenRequest[]) => new Set(rows.map(row => row.batch_id ?? row.id)).size;
  return { requests: submissions(items), items: items.length, overdue: submissions(items.filter(row => dueTime(row, minutes) < now)) };
}

export function operatingRooms(rooms: RackRoom[], reservations: RackReservation[], orders: BlockingOrder[], today: string) {
  const active = rooms.filter(room => room.administratively_active !== false);
  const blocked = maintenanceBlockedRoomIds(orders, active);
  const isBlocked = (room: RackRoom) => blocked.has(room.id) || ["maintenance", "out_of_service"].includes(room.status);
  const serviceable = active.filter(room => !isBlocked(room));
  const occupied = serviceable.filter(room => room.status === "occupied").length;
  const byRoom = new Map<string, RackReservation[]>();
  for (const stay of reservations) {
    if (!stay.room_id) continue;
    const list = byRoom.get(stay.room_id) ?? [];
    list.push(stay);
    byRoom.set(stay.room_id, list);
  }
  const states = new Map(active.map(room => [room.id, roomBoardState(room, byRoom.get(room.id) ?? [], today, blocked).state]));
  return { active, isBlocked, serviceable, occupied, states };
}
