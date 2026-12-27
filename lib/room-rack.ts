/**
 * Pure board helpers for the Room Reservations view.
 * No I/O, no dates beyond ISO day strings — every rule here mirrors the
 * server gates in front_desk_assign_room (type match, available + clean,
 * no overlap); the RPC remains the arbiter and re-validates on assign.
 */

import type { RecordItem } from "@/lib/types";

export interface RackRoom {
  id: string;
  number: string;
  floor: number | string | null;
  wing?: string | null;
  type: string;
  status: string;
  housekeeping: string;
  administratively_active?: boolean | null;
  /** Semantic badge color key from room_types (null = uncolored type). */
  room_type_color?: string | null;
  room_type_photo_url?: string | null;
}

export interface RackReservation {
  id: string;
  confirmation_number?: string | null;
  guest_name?: string | null;
  room_type: string;
  room_id?: string | null;
  room_number?: string | null;
  check_in: string;
  check_out: string;
  status: string;
  expected_arrival?: string | null;
  payment_status?: string | null;
  identity_status?: string | null;
  folio_balance?: number | null;
  /** Present only for the authorized daily billing queue. */
  folio_credit?: number | null;
  /** The rooms booked together with this one. */
  booking_group?: { id: string; reference: string; position: number; size: number } | null;
}

export interface RackBar {
  reservation: RackReservation;
  /** Zero-based day offset of the bar start, clamped to the window. */
  start: number;
  /** Day span, clamped to the window (min 1). */
  span: number;
  segmentId?: string;
  historyKnown?: boolean;
}

export interface RackAssignment {
  id: string; reservation_id: string; room_id: string; check_in: string; check_out: string;
  effective_from: string | null; effective_to: string | null; status: string;
}

const day = (iso: string) => Date.parse(String(iso).slice(0, 10));
export const DAY_MS = 86_400_000;

export function windowDays(from: string, days: number): string[] {
  const base = day(from);
  return Array.from({ length: days }, (_, i) => new Date(base + i * DAY_MS).toISOString().slice(0, 10));
}

/** Reservations needing a room: confirmed and not yet assigned. */
export function unassignedArrivals(reservations: RackReservation[]): RackReservation[] {
  return reservations.filter((r) => r.status === "confirmed" && !r.room_id);
}

/** Resolve room-move segments once per window, even for large properties. */
export function calendarBars(
  reservations: RackReservation[],
  from: string,
  days: number,
  assignments?: RackAssignment[],
): Map<string, RackBar[]> {
  const start = day(from);
  const byId = new Map(reservations.map(r => [r.id, r]));
  const segmentRows = assignments?.flatMap(assignment => {
    const reservation = byId.get(assignment.reservation_id);
    if (!reservation || assignment.status === "cancelled" || (!assignment.effective_from && assignment.status !== "active")) return [];
    return [{ ...reservation, room_id: assignment.room_id, check_in: assignment.effective_from ?? assignment.check_in,
      check_out: assignment.effective_to ?? assignment.check_out, segmentId: assignment.id, historyKnown: Boolean(assignment.effective_from) }];
  });
  const represented = new Set(segmentRows?.map(row => row.id));
  const rows = segmentRows ? [...segmentRows, ...reservations.filter(row => !represented.has(row.id))] : reservations;
  const grouped = new Map<string, RackBar[]>();
  for (const r of rows) {
    if (!(r.room_id && (r.status === "confirmed" || r.status === "checked_in" || ("segmentId" in r && r.status === "checked_out")) &&
        day(r.check_out) > day(r.check_in) &&
        day(r.check_out) > start && day(r.check_in) < start + days * DAY_MS
    )) continue;
    const offset = Math.max(0, Math.round((day(r.check_in) - start) / DAY_MS));
    const end = Math.min(days, Math.round((day(r.check_out) - start) / DAY_MS));
    const bars = grouped.get(r.room_id) ?? [];
    bars.push({ reservation: r, start: offset, span: Math.max(1, end - offset),
      ...("segmentId" in r ? { segmentId: String(r.segmentId), historyKnown: "historyKnown" in r && Boolean(r.historyKnown) } : {}) });
    grouped.set(r.room_id, bars);
  }
  for (const bars of grouped.values()) bars.sort((a, b) => a.start - b.start);
  return grouped;
}

export function barsForRoom(reservations: RackReservation[], roomId: string, from: string, days: number, assignments?: RackAssignment[]) {
  return calendarBars(reservations, from, days, assignments).get(roomId) ?? [];
}

export type CellBlock = { ok: true } | { ok: false; reason: string };

/** Client-side pre-check for click-to-assign (server re-validates on assign). */
export function assignableCell(
  room: RackRoom,
  reservation: RackReservation,
  bars: RackBar[]
): CellBlock {
  if (room.administratively_active === false) return { ok: false, reason: "Room is retired from inventory." };
  if (room.type !== reservation.room_type) return { ok: false, reason: `Needs a ${reservation.room_type} room.` };
  if (["maintenance", "out_of_service"].includes(room.status))
    return { ok: false, reason: "Room is out of service." };
  if (room.housekeeping !== "clean" || room.status !== "available")
    return { ok: false, reason: "Room is not ready — dispatch housekeeping first." };
  const inDay = day(reservation.check_in);
  const outDay = day(reservation.check_out);
  const clash = bars.some((bar) => {
    const r = bar.reservation;
    return r.id !== reservation.id && day(r.check_in) < outDay && day(r.check_out) > inDay;
  });
  if (clash) return { ok: false, reason: "Room is already booked for those dates." };
  return { ok: true };
}

export type RackBoardState = "available" | "occupied" | "dirty" | "out_of_service" | "reserved";

/** Minimal maintenance-order shape for the blocked-room derivation. */
export interface BlockingOrder {
  room_id?: unknown;
  room_number?: unknown;
  status?: unknown;
  serviceability_impact?: unknown;
}

const ACTIVE_MAINTENANCE = new Set(["open", "assigned", "in_progress", "waiting_parts", "deferred"]);
const BLOCKING_IMPACTS = new Set(["blocked", "out_of_service"]);

/**
 * Rooms Maintenance has blocked (MGR-002): active orders with a blocking
 * diagnosis. Orders linked by room_id win; orders carrying only a room
 * number fall back to a number match, so an unlinked order can never hide
 * from readiness counts, the board, or assignment gates.
 */
export function maintenanceBlockedRoomIds(
  orders: BlockingOrder[],
  rooms: { id: string; number?: unknown }[]
): Set<string> {
  const byNumber = new Map(
    rooms.map((room) => [String(room.number ?? "").trim().toLowerCase(), room.id])
  );
  const blocked = new Set<string>();
  for (const order of orders) {
    if (!ACTIVE_MAINTENANCE.has(String(order.status))) continue;
    if (!BLOCKING_IMPACTS.has(String(order.serviceability_impact))) continue;
    if (order.room_id) blocked.add(String(order.room_id));
    else if (order.room_number) {
      const id = byNumber.get(String(order.room_number).trim().toLowerCase());
      if (id) blocked.add(id);
    }
  }
  return blocked;
}

/**
 * Rooms held for arrivals (MGR-001): confirmed stays with a room assignment
 * whose checkout is after today, on rooms without an in-house stay — the
 * same derivation the board renders as "reserved", so counts built from
 * this set can never disagree with the board.
 */
export function heldRoomIds(reservations: RackReservation[], today: string): Set<string> {
  const inHouse = new Set(
    reservations
      .filter((r) => r.room_id && r.status === "checked_in")
      .map((r) => String(r.room_id))
  );
  return new Set(
    reservations
      .filter(
        (r) =>
          r.room_id &&
          r.status === "confirmed" &&
          r.check_out.slice(0, 10) > today &&
          !inHouse.has(String(r.room_id))
      )
      .map((r) => String(r.room_id))
  );
}

/** Linked guest and dates, independent of whether the room can be used. */
export function linkedRoomStay(roomId: string, reservations: RackReservation[], today: string): RackReservation | null {
  const mine = reservations.filter((r) => r.room_id === roomId);
  return mine.find((r) => r.status === "checked_in" && r.check_in.slice(0, 10) <= today && r.check_out.slice(0, 10) > today)
    ?? mine.find((r) => r.status === "checked_in")
    ?? mine
      .filter((r) => r.status === "confirmed" && r.check_out.slice(0, 10) > today)
      .sort((a, b) => (a.check_in < b.check_in ? -1 : 1))[0]
    ?? null;
}

export const addDays = (iso: string, delta: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + delta * 86_400_000).toISOString().slice(0, 10);

/** A room held for an arrival counts as reserved this many days ahead, the span the room board opens on. */
export const HOLD_DAYS = 7;

/**
 * Board state for one room card, derived from the same authoritative fields
 * the tape chart and assign gates use — never from reservation presence
 * alone. Precedence: retired/OOS > dirty > in-house stay > upcoming hold >
 * clean+available. Availability and assignment stay distinct concepts.
 */
export function roomBoardState(
  room: RackRoom,
  reservations: RackReservation[],
  today: string,
  blockedIds?: Set<string> | null
): { state: RackBoardState; stay: RackReservation | null; upcoming: RackReservation | null } {
  if (
    room.administratively_active === false ||
    ["maintenance", "out_of_service"].includes(room.status) ||
    // Sent back for cleaning is not out of service, unless Maintenance also blocks the room.
    (room.housekeeping === "reclean_required" && blockedIds?.has(room.id))
  )
    return { state: "out_of_service", stay: null, upcoming: null };
  if (["dirty", "reclean_required"].includes(room.housekeeping) || room.status === "dirty")
    return { state: "dirty", stay: null, upcoming: null };
  const linked = linkedRoomStay(room.id, reservations, today);
  if (linked?.status === "checked_in") return { state: "occupied", stay: linked, upcoming: null };
  // MGR-002: a Maintenance-blocked room is never reservable or ready, even
  // when its stored status/housekeeping still read clean+available. An
  // in-house stay keeps precedence above (the guest is physically there).
  if (blockedIds?.has(room.id)) return { state: "out_of_service", stay: null, upcoming: null };
  if (room.status === "occupied") return { state: "occupied", stay: null, upcoming: null };
  // A guest pre-assigned to a later week does not take the room out of use today.
  if (linked && linked.check_in.slice(0, 10) < addDays(today, HOLD_DAYS)) return { state: "reserved", stay: null, upcoming: linked };
  if (room.housekeeping === "inspection" || room.housekeeping === "cleaning")
    return { state: "dirty", stay: null, upcoming: null };
  if (room.status === "available" && room.housekeeping === "clean")
    return { state: "available", stay: null, upcoming: null };
  return { state: "reserved", stay: null, upcoming: null };
}

/** Every room's board state from raw rows. Dashboards and the Rooms page both use it, so "ready" is one count. */
export function roomBoardStates(rooms: RecordItem[], reservations: RecordItem[], orders: RecordItem[], today: string): Map<string, RackBoardState> {
  const blocked = maintenanceBlockedRoomIds(orders as BlockingOrder[], rooms.map(room => ({ id: String(room.id), number: room.number })));
  const stays = reservations as unknown as RackReservation[];
  return new Map(rooms.map(room => [String(room.id), roomBoardState(room as unknown as RackRoom, stays, today, blocked).state]));
}

const LIST_STATUS: Record<RackBoardState, { status: string; label: string }> = {
  available: { status: "available", label: "Available" },
  dirty: { status: "dirty", label: "Not ready" },
  out_of_service: { status: "maintenance", label: "Out of service" },
  occupied: { status: "occupied", label: "Occupied" },
  reserved: { status: "reserved", label: "Reserved" },
};
/** How a room list names a room: its board state when loaded, the stored status otherwise. */
export function roomListStatus(room: RecordItem): { status: string; label?: string } {
  return LIST_STATUS[room.board_state as RackBoardState] ?? { status: String(room.status) };
}

/** Use the physical floor order without changing inventory or assignment order. */
export function groupRoomsByFloor(rooms: RackRoom[]) {
  const groups = new Map<string, RackRoom[]>();
  for (const room of rooms) {
    const floor = String(room.floor ?? "").trim() || "—";
    if (!groups.has(floor)) groups.set(floor, []);
    groups.get(floor)!.push(room);
  }
  const compare = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
  return [...groups].sort(([a], [b]) => compare.compare(a, b)).map(([floor, list]) => ({
    type: floor === "—" ? "No floor set" : `Floor ${floor}`,
    rooms: list.sort((a, b) => compare.compare(a.number, b.number)),
  }));
}

/** Board grouping: live room types in first-seen order (never hardcoded). */
export function groupRoomsByType(rooms: RackRoom[]): { type: string; rooms: RackRoom[] }[] {
  const groups = new Map<string, RackRoom[]>();
  for (const room of rooms) {
    const key = room.type || "Unspecified";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(room);
  }
  return [...groups.entries()].map(([type, list]) => ({
    type,
    rooms: [...list].sort((a, b) => String(a.floor ?? "").localeCompare(String(b.floor ?? ""), undefined, { numeric: true }) || String(a.number).localeCompare(String(b.number), undefined, { numeric: true })),
  }));
}

export interface RackSummary {
  available: number;
  occupied: number;
  dirty: number;
  arrivalsToday: number;
  departuresToday: number;
}

export function rackSummary(
  rooms: RackRoom[],
  reservations: RackReservation[],
  today: string,
  blockedIds?: Set<string> | null
): RackSummary {
  // MGR-001: a room holding an arrival (or Maintenance-blocked) is not
  // available, even when its stored status still reads clean+available.
  const held = heldRoomIds(reservations, today);
  const ready = (room: RackRoom) =>
    room.status === "available" &&
    room.housekeeping === "clean" &&
    !held.has(room.id) &&
    !blockedIds?.has(room.id);
  return {
    available: rooms.filter(ready).length,
    occupied: rooms.filter((r) => r.status === "occupied").length,
    dirty: rooms.filter((r) => r.housekeeping === "dirty" || r.status === "dirty").length,
    arrivalsToday: reservations.filter((r) => r.check_in.slice(0, 10) === today && r.status === "confirmed").length,
    departuresToday: reservations.filter((r) => r.check_out.slice(0, 10) === today && r.status === "checked_in").length,
  };
}

/** Room cards, counts and the current-condition column share this single pass. */
export function roomOverview(rooms: RackRoom[], reservations: RackReservation[], today: string, blocked: Set<string>) {
  const byRoom = new Map<string, RackReservation[]>();
  for (const stay of reservations) {
    if (!stay.room_id) continue;
    const list = byRoom.get(stay.room_id) ?? [];
    list.push(stay);
    byRoom.set(stay.room_id, list);
  }
  return new Map(rooms.map(room => {
    const stays = byRoom.get(room.id) ?? [];
    const board = roomBoardState(room, stays, today, blocked);
    const linked = board.stay ?? board.upcoming ?? linkedRoomStay(room.id, stays, today);
    const next = stays.filter(r => r.status === "confirmed" && r.check_out.slice(0, 10) > today)
      .sort((a, b) => a.check_in.localeCompare(b.check_in))[0];
    return [room.id, { ...board, linked, next }] as const;
  }));
}
