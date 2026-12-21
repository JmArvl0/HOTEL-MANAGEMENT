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
