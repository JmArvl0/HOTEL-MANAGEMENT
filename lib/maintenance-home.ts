import { hotelToday } from "@/lib/booking";
import { timeOf } from "@/lib/shift-time";
import { readAllRows } from "@/lib/read-all-rows";
import { isSeriousPlace } from "@/lib/repairs";
import type { supabase as supabaseClient } from "@/lib/supabase";
import type { Role } from "@/lib/types";

// Maintenance home: what needs a technician first. Open work orders whose room has a guest
// arriving today or staying now come first, after critical and urgent work; then counts, the oldest open order, preventive
// service due from the existing equipment register (read only: the Hotel app no longer
// creates schedules) and rooms with the same problem more than once in 90 days.

export const canReadMaintenanceHome = (role: Role) => role === "maintenance" || role === "manager";

type Client = NonNullable<typeof supabaseClient>;

export const OPEN_ORDER_STATUSES = ["open", "assigned", "in_progress", "waiting_parts", "deferred"] as const;
export type OpenStatus = typeof OPEN_ORDER_STATUSES[number];
const PRIORITY_RANK: Record<string, number> = { critical: 0, urgent: 1, high: 2, normal: 3, low: 4 };
export const PRIORITIES = ["critical", "urgent", "high", "normal", "low"] as const;
export const REPEAT_DAYS = 90;
export const PREVENTIVE_SOON_DAYS = 7;

export type HomeOrder = {
  id: string; room: string | null; issue: string; category: string; priority: string; status: OpenStatus;
  ageDays: number; arrivalToday: boolean;
  /** "15:00" when the arriving guest gave a time. */
  arrivalTime: string | null; occupied: boolean; blocksRoom: boolean; mine: boolean; unassigned: boolean;
};
export type HomeService = { id: string; name: string; place: string | null; dueDate: string; days: number };
export type RepeatRoom = { room: string; category: string; orders: number; lastAt: string; open: number };
export type MaintenanceHome = {
  today: string;
  total: number;
  byStatus: Record<OpenStatus, number>;
  byPriority: Record<(typeof PRIORITIES)[number], number>;
  oldest: { id: string; room: string | null; days: number } | null;
  /** Open orders, most pressing first. */
  orders: HomeOrder[];
  arrivalsAffected: number;
  preventive: { overdue: HomeService[]; dueSoon: HomeService[] } | null;
  repeats: RepeatRoom[];
  /** Every room in use, for the floor map. */
  rooms: { number: string; floor: number }[];
};

export type MaintenanceSource = {
  orders: { id: string; room_id: string | null; room_number: string | null; target_label: string | null; issue: string; category: string | null; priority: string | null;
    status: string; serviceability_impact: string | null; assigned_user_id: string | null; created_at: string }[];
  arrivals: { room_id: string | null; room_number: string | null; expected_arrival?: string | null }[];
  occupiedRooms: { id: string; number: string }[];
  rooms?: { number: string; floor: number }[];
  assets: { id: string; name: string; room_number: string | null; location: string | null; next_service_date: string | null }[] | null;
};

const dayOf = (iso: string, zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const categoryOf = (value: string | null) => value?.trim() || "Uncategorised";
const sameCategory = (value: string | null) => categoryOf(value).toLowerCase();

export function buildMaintenanceHome(source: MaintenanceSource, { today, actorId, zone = "Asia/Manila" }: { today: string; actorId: string; zone?: string }): MaintenanceHome {
  const arrivingIds = new Set(source.arrivals.map(row => row.room_id).filter(Boolean) as string[]);
  const arrivingNumbers = new Set(source.arrivals.map(row => row.room_number).filter(Boolean) as string[]);
  const occupiedIds = new Set(source.occupiedRooms.map(room => room.id));
  const occupiedNumbers = new Set(source.occupiedRooms.map(room => room.number));
  const touches = (ids: Set<string>, numbers: Set<string>, order: MaintenanceSource["orders"][number]) =>
    order.room_id ? ids.has(order.room_id) : Boolean(order.room_number && numbers.has(order.room_number));

  const arrivalTime = (order: MaintenanceSource["orders"][number]) => source.arrivals
    .filter(row => order.room_id && row.room_id ? row.room_id === order.room_id : Boolean(order.room_number) && row.room_number === order.room_number)
    .map(row => timeOf(row.expected_arrival)).filter(time => time !== null).sort()[0] ?? null;

  const open = source.orders.filter(order => (OPEN_ORDER_STATUSES as readonly string[]).includes(order.status));
  const orders: HomeOrder[] = open.map(order => ({
    id: order.id, room: order.room_number ?? order.target_label ?? null, issue: order.issue, category: categoryOf(order.category),
    priority: order.priority && order.priority in PRIORITY_RANK ? order.priority : "normal", status: order.status as OpenStatus,
    ageDays: Math.max(0, daysBetween(dayOf(order.created_at, zone), today)),
    arrivalToday: touches(arrivingIds, arrivingNumbers, order), arrivalTime: arrivalTime(order), occupied: touches(occupiedIds, occupiedNumbers, order),
    blocksRoom: order.serviceability_impact === "blocked" || order.serviceability_impact === "out_of_service",
    mine: order.assigned_user_id === actorId, unassigned: !order.assigned_user_id,
  }));
  // Critical comes first wherever it is: a gas smell in the kitchen cannot wait for an arriving guest's slow drain.
  // A serious problem in a shared place counts like a blocked room, because no room is there to block.
  const places = new Set(open.filter(isSeriousPlace).map(order => order.id));
  const weight = (order: HomeOrder) => order.priority === "critical" ? -1 : order.priority === "urgent" ? 0 : order.arrivalToday ? 1 : order.occupied ? 2 : order.blocksRoom || places.has(order.id) ? 3 : 4;
  orders.sort((a, b) => weight(a) - weight(b) || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.ageDays - a.ageDays || a.id.localeCompare(b.id));

  const byStatus = Object.fromEntries(OPEN_ORDER_STATUSES.map(status => [status, orders.filter(order => order.status === status).length])) as MaintenanceHome["byStatus"];
  const byPriority = Object.fromEntries(PRIORITIES.map(priority => [priority, orders.filter(order => order.priority === priority).length])) as MaintenanceHome["byPriority"];
  const oldestOrder = [...orders].sort((a, b) => b.ageDays - a.ageDays || a.id.localeCompare(b.id))[0];

  const preventive = source.assets === null ? null : (() => {
    const due = source.assets.filter(asset => asset.next_service_date).map(asset => ({
      id: asset.id, name: asset.name, place: asset.room_number ? `Room ${asset.room_number}` : asset.location,
      dueDate: asset.next_service_date!.slice(0, 10), days: daysBetween(today, asset.next_service_date!.slice(0, 10)),
    })).sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
    return { overdue: due.filter(item => item.days < 0), dueSoon: due.filter(item => item.days >= 0 && item.days <= PREVENTIVE_SOON_DAYS) };
  })();

  // Same room, same kind of problem, twice or more within 90 days (cancelled orders left out).
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - REPEAT_DAYS * 86_400_000).toISOString().slice(0, 10);
  const groups = new Map<string, RepeatRoom>();
  for (const order of source.orders) {
    const room = order.room_number;
    if (!room || order.status === "cancelled" || dayOf(order.created_at, zone) < since) continue;
    const key = `${room}\u0000${sameCategory(order.category)}`;
    const group = groups.get(key) ?? { room, category: categoryOf(order.category), orders: 0, lastAt: order.created_at, open: 0 };
    group.orders++;
    if ((OPEN_ORDER_STATUSES as readonly string[]).includes(order.status)) group.open++;
    if (order.created_at > group.lastAt) group.lastAt = order.created_at;
    groups.set(key, group);
  }
  const repeats = [...groups.values()].filter(group => group.orders >= 2)
    .sort((a, b) => b.orders - a.orders || b.lastAt.localeCompare(a.lastAt) || a.room.localeCompare(b.room, undefined, { numeric: true }));

  return {
    today, total: orders.length, byStatus, byPriority,
    oldest: oldestOrder ? { id: oldestOrder.id, room: oldestOrder.room, days: oldestOrder.ageDays } : null,
    orders, arrivalsAffected: orders.filter(order => order.arrivalToday).length, preventive, repeats,
    rooms: [...source.rooms ?? []].sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true })),
  };
}

export async function loadMaintenanceHome(db: Client, actorId: string): Promise<MaintenanceHome> {
  const policy = await db.from("hotel_operational_policies").select("hotel_timezone").eq("key", "default").maybeSingle();
  const zone = typeof policy.data?.hotel_timezone === "string" ? policy.data.hotel_timezone : "Asia/Manila";
  const today = hotelToday(zone);
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - (REPEAT_DAYS + 1) * 86_400_000).toISOString();
  const soon = new Date(Date.parse(`${today}T00:00:00Z`) + PREVENTIVE_SOON_DAYS * 86_400_000).toISOString().slice(0, 10);
  const fields = "id,room_id,room_number,target_label,issue,category,priority,status,serviceability_impact,assigned_user_id,created_at";
  const [orders, arrivals, rooms, assets] = await Promise.all([
    readAllRows<MaintenanceSource["orders"][number]>(() => db.from("maintenance_orders").select(fields)
      .or(`status.in.(${OPEN_ORDER_STATUSES.join(",")}),created_at.gte.${since}`)),
    readAllRows<MaintenanceSource["arrivals"][number] & { id: string }>(() => db.from("reservations").select("id,room_id,room_number,expected_arrival")
      .in("status", ["pending", "confirmed"]).eq("check_in", today)),
    readAllRows<{ id: string; number: string; floor: number; status: string; administratively_active: boolean }>(() => db.from("rooms").select("id,number,floor,status,administratively_active")),
    // The legacy equipment register may be missing on older databases: then the section is hidden.
    readAllRows<{ id: string; name: string; room_id: string | null; location: string | null; next_service_date: string | null }>(() => db.from("maintenance_assets")
      .select("id,name,room_id,location,next_service_date").eq("active", true).not("next_service_date", "is", null).lte("next_service_date", soon))
      .catch((error: { code?: string }) => { if (error.code === "PGRST205" || error.code === "42P01") return null; throw error; }),
  ]);
  const roomNumber = new Map(rooms.map(room => [room.id, room.number]));
  return buildMaintenanceHome({
    orders, arrivals,
    occupiedRooms: rooms.filter(room => room.status === "occupied"),
    rooms: rooms.filter(room => room.administratively_active).map(({ number, floor }) => ({ number, floor })),
    assets: assets && assets.map(({ room_id, ...asset }) => ({ ...asset, room_number: room_id ? roomNumber.get(room_id) ?? null : null })),
  }, { today, actorId, zone });
}
