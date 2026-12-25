/**
 * Whether one room can be given to a guest now, by the rules of `front_desk_assign_room` and
 * `front_desk_check_in`: in use, empty, clean and with no repair that blocks it. The database still decides.
 * Client-safe: no Supabase import.
 */
export interface RoomState { status: string; housekeeping: string | null; administratively_active: boolean | null }

/** Repairs that stop a room from being used. Mirrors `maintenance_room_is_blocked`. */
export const BLOCKING_REPAIR = { statuses: ["open", "assigned", "in_progress", "waiting_parts", "deferred"], impacts: ["blocked", "out_of_service"] };

/** Why the room cannot be given to a guest now, as the end of "Room 101 …". Null when it is ready. */
export function whyRoomNotReady(room: RoomState, blockedByRepair: boolean): string | null {
  if (room.administratively_active === false) return "is no longer in use";
  if (blockedByRepair || room.status === "maintenance") return "is blocked by a repair";
  if (room.status === "occupied") return "has a guest in it now";
  if (room.housekeeping === "inspection") return "is waiting for inspection";
  if (room.housekeeping === "cleaning") return "is being cleaned";
  if (room.housekeeping !== "clean") return "is not clean yet";
  return room.status === "available" ? null : "is not available now";
}
