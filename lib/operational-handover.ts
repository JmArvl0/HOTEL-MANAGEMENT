import type { SupabaseClient } from "@supabase/supabase-js";
import type { OperationalStaff, ShiftHandover } from "./operations";
import type { Role } from "./types";

export const sourceLabels = {
  guest_request: "Guest request", reservation: "Reservation", housekeeping: "Housekeeping",
  maintenance: "Maintenance", cash_shift: "Cash shift",
};
export type SourceType = keyof typeof sourceLabels;
export type SourceOption = { id: string; label: string; department?: string };
export type HandoverFeed = { staff: OperationalStaff[]; handovers: ShiftHandover[] };
export const departments = { front_desk: "Front Desk", manager: "Manager", housekeeping: "Housekeeping", maintenance: "Maintenance" };
export const sourceLabel = (type: string) => sourceLabels[type as SourceType] ?? "Other";
export const departmentLabel = (role: string) => departments[role as keyof typeof departments] ?? "Staff";

export const queueLabels = {
  open: "Unresolved", mine: "Assigned to me", waiting: "Needs acknowledgement",
  progress: "In progress", resolved: "Resolved", all: "All handovers",
};
export type HandoverQueue = keyof typeof queueLabels;
export function handoverState(row: ShiftHandover) {
  return row.resolved_at ? "resolved" : row.acknowledged_at ? "progress" : "waiting";
}
export function canActOnHandover(row: ShiftHandover, actorId: string, role: Role) {
  return Object.hasOwn(departments, role) && !row.resolved_at && (row.follow_up_user_id === actorId || role === "manager");
}

/** Staff read the HVN number, while handovers store the reservation's internal id. An exact number becomes that id. */
export async function handoverSourceId(client: SupabaseClient, type: string, id: string): Promise<string> {
  const reference = id.trim();
  if (type !== "reservation" || !/^HVN-[A-Z0-9-]+$/i.test(reference)) return reference;
  const { data, error } = await client.from("reservations").select("id").eq("confirmation_number", reference.toUpperCase()).maybeSingle();
  if (error) throw error;
  return data ? String(data.id) : reference;
}

// Keep the staff list compatible with the receiving department checked by submit_shift_handover.
export function canReceiveSource(source: SourceType, receiver: Role, department?: string) {
  if (!Object.hasOwn(departments, receiver)) return false;
  switch (source) {
    case "cash_shift": return receiver === "front_desk";
    case "reservation": return receiver === "front_desk" || receiver === "manager";
    case "housekeeping": return receiver !== "maintenance";
    case "maintenance": return receiver !== "housekeeping";
    case "guest_request": return !department || receiver === "manager" || receiver === "front_desk" || receiver === department;
  }
}

export function handoverQueues(rows: ShiftHandover[], actorId: string) {
  const mine = (row: ShiftHandover) => row.follow_up_user_id === actorId;
  const rank = (row: ShiftHandover) => Number(mine(row)) * 2 + Number(!row.acknowledged_at);
  const open = rows.filter(row => !row.resolved_at).sort((a, b) => rank(b) - rank(a));
  return {
    open, mine: open.filter(mine), waiting: open.filter(row => !row.acknowledged_at),
    progress: open.filter(row => row.acknowledged_at), resolved: rows.filter(row => row.resolved_at), all: rows,
  };
}
