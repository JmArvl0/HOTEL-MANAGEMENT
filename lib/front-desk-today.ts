import { rideLegs } from "./transportation-display";
import { hotelToday } from "@/lib/booking";
import { readAllRows } from "@/lib/read-all-rows";
import { maintenanceBlockedRoomIds } from "@/lib/room-rack";
import type { supabase as supabaseClient } from "@/lib/supabase";
import { approvalRow } from "@/lib/approval-workflow";
import { frontDeskApprovalScope } from "@/lib/manager";
import type { Role, RecordItem } from "@/lib/types";

// Front Desk "Today" list: what still needs doing for today's arrivals, departures and
// transfers. Front Desk sees amounts owed; the Manager sees the same lists without money,
// matching the dashboard rule that hides balances from the Manager.

export const canReadFrontDeskToday = (role: Role) => role === "front_desk" || role === "manager";

type Client = NonNullable<typeof supabaseClient>;

export type TodayFlag = { type: "vip" | "do_not_rent" | "security_alert" | "accessibility" | "special_handling"; instructions: string | null };
export type TodayArrival = {
  id: string; reference: string; guestName: string; roomType: string; roomNumber: string | null; hasRoom: boolean;
  roomReady?: boolean; roomBlocked?: boolean; pending?: boolean;
  expectedArrival: string | null; minutesLate: number; balance: number | null; depositDue: boolean;
  flags: TodayFlag[]; notes: string | null; requests: string[];
};
export type TodayDeparture = { id: string; reference: string; guestName: string; roomNumber: string | null; balance: number | null; overdue: boolean };
export type TodayTransfer = { id: string; reservationId: string; guestName: string; kind: "pickup" | "dropoff" | "return"; time: string; from: string; to: string; passengers: number; status: string; driver: string | null };
export type TodayRoomType = { type: string; arrivals: number; ready: number; preparing: number };
export type DeskFollowUp = {
  handovers: number | null;
  approvals: { reservationId: string | null; step: string; actionable: boolean }[] | null;
};
/** A booking from today on whose assigned room Maintenance has blocked. */
export type RoomToReplace = { id: string; reference: string; guestName: string; roomNumber: string; checkIn: string };
export type FrontDeskToday = {
  replaceRooms?: RoomToReplace[];
  followUp?: DeskFollowUp;
  inHouse?: Pick<TodayDeparture, "id" | "reference" | "guestName" | "roomNumber">[];
  preparing?: number;
  today: string; now: string; money: boolean;
  arrivals: TodayArrival[]; departures: TodayDeparture[]; transfers: TodayTransfer[] | null; roomTypes: TodayRoomType[];
};

export type TodaySource = {
  reservations: { id: string; confirmation_number: string | null; guest_id: string | null; guest_name: string | null; room_type: string; room_id: string | null; room_number: string | null; check_in: string; check_out: string; status: string; source: string | null; payment_status: string | null; deposit_required: number | string | null; expected_arrival: string | null; special_requests: string | null; request_options: unknown }[];
  invoices: { reservation_id: string; balance: number | string | null }[];
  rooms: { id: string; number: string; type: string; status: string; housekeeping: string; administratively_active: boolean | null }[];
  maintenance: { room_id: string | null; room_number: string | null; status: string; serviceability_impact: string | null }[];
  /** Bookings from today on that hold a blocked room. */
  onBlockedRooms?: { id: string; confirmation_number: string | null; guest_name: string | null; room_id: string; check_in: string }[];
  flags: { guest_id: string; flag_type: TodayFlag["type"]; instructions: string | null; expires_at: string | null }[];
  transfers: { id: string; reservation_id: string; service_type: string; pickup_location: string; dropoff_location: string; pickup_date: string; pickup_time: string; return_location: string | null; return_date: string | null; return_time: string | null; passenger_count: number; status: string; driver_name: string | null }[] | null;
};

const clockTime = (value: string | null) => value?.match(/^([01]\d|2[0-3]):[0-5]\d/)?.[0] ?? null;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const flagOrder: TodayFlag["type"][] = ["do_not_rent", "security_alert", "vip", "accessibility", "special_handling"];
const requestLabel = (value: unknown) => String(value).replaceAll("_", " ").trim();

export function buildFrontDeskToday(source: TodaySource, { today, now, money, nowIso }: { today: string; now: string; money: boolean; nowIso: string }): FrontDeskToday {
  const balances = new Map(source.invoices.map(row => [
    String(row.reservation_id), row.balance == null || String(row.balance).trim() === "" ? NaN : Number(row.balance),
  ]));
  const owed = (id: string) => {
    const value = balances.get(id);
    return money && value !== undefined && Number.isFinite(value) ? Math.max(Math.round(value * 100) / 100, 0) : null;
  };
  const flagsByGuest = new Map<string, TodayFlag[]>();
  for (const flag of source.flags) {
    if (flag.expires_at && Date.parse(flag.expires_at) <= Date.parse(nowIso)) continue;
    const list = flagsByGuest.get(flag.guest_id) ?? [];
    list.push({ type: flag.flag_type, instructions: flag.instructions?.trim() || null });
    flagsByGuest.set(flag.guest_id, list);
  }
  const nowMinutes = minutes(now);
  const roomsById = new Map(source.rooms.map(room => [room.id, room]));

  // A room counts as ready for an arrival when it is in service, clean, empty and free of
  // a maintenance block; rooms still being cleaned or inspected are shown as preparing.
  const blocked = maintenanceBlockedRoomIds(source.maintenance, source.rooms);
  const inHouseRooms = new Set(source.reservations.filter(row => row.status === "checked_in" && row.room_id).map(row => String(row.room_id)));
  const usable = source.rooms.filter(room => room.administratively_active !== false && !blocked.has(room.id) && !["maintenance", "out_of_service"].includes(room.status) && !inHouseRooms.has(room.id) && room.status !== "occupied");
  const ready = new Set(usable.filter(room => room.housekeeping === "clean" && room.status !== "dirty").map(room => room.id));
  const preparing = usable.filter(room => ["dirty", "cleaning", "inspection", "reclean_required"].includes(room.housekeeping) || room.status === "dirty");
  const inHouse = source.reservations.filter(row => row.status === "checked_in").map(row => ({
    id: row.id, reference: row.confirmation_number || row.id, guestName: row.guest_name || "Guest",
    roomNumber: (row.room_id && roomsById.get(row.room_id)?.number) || row.room_number,
  }));

  const arrivals = source.reservations
    .filter(row => (row.status === "pending" || row.status === "confirmed") && row.check_in.slice(0, 10) === today)
    .map((row): TodayArrival => {
      const expected = clockTime(row.expected_arrival);
      const depositPolicy = String(row.source ?? "").toLowerCase() === "website" && Number(row.deposit_required || 0) > 0;
      return {
        id: row.id, reference: row.confirmation_number || row.id, guestName: row.guest_name || "Guest", roomType: row.room_type,
        roomNumber: row.room_id ? roomsById.get(row.room_id)?.number ?? row.room_number : null, hasRoom: Boolean(row.room_id),
        roomReady: Boolean(row.room_id && ready.has(row.room_id)), roomBlocked: Boolean(row.room_id && blocked.has(row.room_id)), pending: row.status === "pending",
        expectedArrival: expected, minutesLate: expected ? Math.max(nowMinutes - minutes(expected), 0) : 0,
        balance: owed(row.id), depositDue: money && depositPolicy && !["partial", "paid", "credit"].includes(String(row.payment_status)),
        flags: [...(row.guest_id ? flagsByGuest.get(row.guest_id) ?? [] : [])].sort((a, b) => flagOrder.indexOf(a.type) - flagOrder.indexOf(b.type)),
        notes: row.special_requests?.trim() || null,
        requests: Array.isArray(row.request_options) ? row.request_options.map(requestLabel).filter(Boolean) : [],
      };
    })
    // Most overdue first, then by expected time; arrivals with no time given go last.
    .sort((a, b) => b.minutesLate - a.minutesLate || Number(!a.expectedArrival) - Number(!b.expectedArrival)
      || (a.expectedArrival ?? "").localeCompare(b.expectedArrival ?? "") || a.reference.localeCompare(b.reference));

  const departures = source.reservations
    .filter(row => row.status === "checked_in" && row.check_out.slice(0, 10) <= today)
    .map((row): TodayDeparture => ({
      id: row.id, reference: row.confirmation_number || row.id, guestName: row.guest_name || "Guest",
      roomNumber: row.room_id ? roomsById.get(row.room_id)?.number ?? row.room_number : row.room_number, balance: owed(row.id), overdue: row.check_out.slice(0, 10) < today,
    }))
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (b.balance ?? 0) - (a.balance ?? 0) || a.reference.localeCompare(b.reference));

  const need = new Map<string, number>();
  for (const arrival of arrivals) need.set(arrival.roomType, (need.get(arrival.roomType) ?? 0) + 1);
  const roomTypes = [...need.entries()].map(([type, count]): TodayRoomType => {
    return {
      type, arrivals: count,
      ready: usable.filter(room => room.type === type && ready.has(room.id)).length,
      preparing: preparing.filter(room => room.type === type).length,
    };
  }).sort((a, b) => (a.ready - a.arrivals) - (b.ready - b.arrivals) || a.type.localeCompare(b.type));

  const guestNames = new Map(source.reservations.map(row => [row.id, row.guest_name || "Guest"]));
  const transfers = source.transfers === null ? null : source.transfers.flatMap((trip): TodayTransfer[] => {
    const base = { reservationId: trip.reservation_id, guestName: guestNames.get(trip.reservation_id) ?? "Guest", passengers: trip.passenger_count, status: trip.status, driver: trip.driver_name };
    return rideLegs(trip).filter(leg => leg.date === today)
      .map(({ id, kind, time, from, to }) => ({ ...base, id, kind, time, from, to }));
  }).sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id));

  const replaceRooms = (source.onBlockedRooms ?? []).map((row): RoomToReplace => ({
    id: row.id, reference: row.confirmation_number || row.id, guestName: row.guest_name || "Guest",
    roomNumber: roomsById.get(row.room_id)?.number ?? row.room_id, checkIn: row.check_in.slice(0, 10),
  })).sort((a, b) => a.checkIn.localeCompare(b.checkIn) || a.reference.localeCompare(b.reference));

  return { today, now, money, arrivals, departures, transfers, roomTypes, replaceRooms, ...(money ? { inHouse, preparing: preparing.length } : {}) };
}

// Return only queue context. Keep proposal details and handover notes in their protected workflows.
export async function loadDeskFollowUp(db: Client, actorId: string): Promise<DeskFollowUp> {
  const [handovers, approvals] = await Promise.allSettled([
    db.from("shift_handovers").select("id", { count: "exact", head: true })
      .eq("department", "front_desk").eq("follow_up_user_id", actorId).is("resolved_at", null),
    readAllRows<RecordItem>(() => db.from("manager_approval_requests")
      .select("id,reservation_id,request_type,requested_action,status,execution_status,guest_accepted_at,authority_level")
      .or(frontDeskApprovalScope(actorId)).in("status", ["pending", "approved"])
      .or("status.eq.pending,execution_status.eq.awaiting_execution")),
  ]);
  return {
    handovers: handovers.status === "fulfilled" && !handovers.value.error ? handovers.value.count : null,
    approvals: approvals.status === "fulfilled" ? approvals.value.map(item => {
      const row = approvalRow(item, "front_desk", actorId);
      return { reservationId: item.reservation_id ? String(item.reservation_id) : null, step: row.step, actionable: Boolean(row.command) };
    }) : null,
  };
}

const activeTrips = ["REQUESTED", "REVIEWED", "SCHEDULED", "ASSIGNED", "IN_PROGRESS"];

export async function loadFrontDeskToday(db: Client, role: Role, at = new Date()): Promise<FrontDeskToday> {
  const policy = await db.from("hotel_operational_policies").select("hotel_timezone").eq("key", "default").maybeSingle();
  const zone = typeof policy.data?.hotel_timezone === "string" ? policy.data.hotel_timezone : "Asia/Manila";
  const today = hotelToday(zone);
  const now = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  const money = role === "front_desk";
  const fields = "id,confirmation_number,guest_id,guest_name,room_type,room_id,room_number,check_in,check_out,status,source,payment_status,deposit_required,expected_arrival,special_requests,request_options";
  const [reservations, rooms, maintenance, transfers] = await Promise.all([
    readAllRows<TodaySource["reservations"][number]>(() => db.from("reservations").select(fields)
      .or(`and(status.in.(pending,confirmed),check_in.eq.${today}),and(status.eq.checked_in)`)),
    readAllRows<TodaySource["rooms"][number]>(() => db.from("rooms").select("id,number,type,status,housekeeping,administratively_active")),
    readAllRows<TodaySource["maintenance"][number]>(() => db.from("maintenance_orders").select("id,room_id,room_number,status,serviceability_impact")
      .in("status", ["open", "assigned", "in_progress", "waiting_parts", "deferred"])),
    readAllRows<NonNullable<TodaySource["transfers"]>[number]>(() => db.from("transportation_requests")
      .select("id,reservation_id,service_type,pickup_location,dropoff_location,pickup_date,pickup_time,return_location,return_date,return_time,passenger_count,status,driver_name")
      .in("status", activeTrips).or(`pickup_date.eq.${today},return_date.eq.${today}`))
      .catch((error: { code?: string }) => { if (error.code === "PGRST205" || error.code === "42P01") return null; throw error; }),
  ]);
  const ids = reservations.filter(row => row.status !== "checked_in" || row.check_out.slice(0, 10) <= today).map(row => row.id);
  const guestIds = [...new Set(reservations.filter(row => row.status !== "checked_in").map(row => row.guest_id).filter((id): id is string => Boolean(id)))];
  const chunks = (values: string[]) => Array.from({ length: Math.ceil(values.length / 100) }, (_, index) => values.slice(index * 100, index * 100 + 100));
  // Trips can belong to stays outside today's lists (a guest leaving tomorrow); fetch their names.
  const knownStays = new Set(reservations.map(row => row.id));
  const missing = [...new Set((transfers ?? []).map(trip => trip.reservation_id).filter(id => !knownStays.has(id)))];
  const blockedIds = [...maintenanceBlockedRoomIds(maintenance, rooms)];
  const [onBlockedRooms, invoices, flags, extra] = await Promise.all([
    Promise.all(chunks(blockedIds).map(group => readAllRows<NonNullable<TodaySource["onBlockedRooms"]>[number]>(() => db.from("reservations")
      .select("id,confirmation_number,guest_name,room_id,check_in").in("room_id", group).in("status", ["pending", "confirmed"]).gte("check_in", today)))).then(rows => rows.flat()),
    money ? Promise.all(chunks(ids).map(group => readAllRows<TodaySource["invoices"][number] & { id: string }>(() => db.from("invoices").select("id,reservation_id,balance").in("reservation_id", group)))).then(rows => rows.flat()) : [],
    Promise.all(chunks(guestIds).map(group => readAllRows<TodaySource["flags"][number] & { id: string }>(() => db.from("guest_operational_flags").select("id,guest_id,flag_type,instructions,expires_at").in("guest_id", group).is("revoked_at", null))))
      .then(rows => rows.flat()).catch((error: { code?: string }) => { if (error.code === "PGRST205" || error.code === "42P01") return []; throw error; }),
    Promise.all(chunks(missing).map(group => readAllRows<{ id: string; guest_name: string | null }>(() => db.from("reservations").select("id,guest_name").in("id", group)))).then(rows => rows.flat()),
  ]);
  const names = extra.map(row => ({ ...row, confirmation_number: null, guest_id: null, room_type: "", room_id: null, room_number: null, check_in: "", check_out: "", status: "other", source: null, payment_status: null, deposit_required: null, expected_arrival: null, special_requests: null, request_options: [] }));
  return buildFrontDeskToday({ reservations: [...reservations, ...names], invoices, rooms, maintenance, onBlockedRooms, flags, transfers }, { today, now, money, nowIso: at.toISOString() });
}
