import { dueTime, isCritical, operatingRooms } from "./operating-workload";
import { inReservationQueue } from "./reservation-workspace";
import type { RackReservation, RackRoom } from "./room-rack";

export const departments = {
  frontDesk: "Front Desk", housekeeping: "Housekeeping", maintenance: "Maintenance",
  requests: "Guest services", stock: "Supplies",
};
export type Department = keyof typeof departments;
export type Queue = "rooms" | "arrivals" | "departures" | "housekeeping" | "maintenance" | "requests" | "stock";
export type ReviewItem = {
  id: string; queue: Queue; department: Department; title: string; status: string; detail: string;
  roomId?: string; room?: string; floor?: RackRoom["floor"]; priority?: string | null; created?: string; due?: number; critical?: boolean; overdue?: boolean;
  serviceGroup?: string; pendingReview?: boolean;
  stock?: { quantity: number; minimum: number; unit: string };
  blocked?: boolean; occupied?: boolean; ready?: boolean; attention: boolean;
};
type Work = { id: string; status: string; priority: string | null; created_at: string };
type Located = Work & { room_id: string | null; room_number: string | null };
export type OperatingInput = {
  today: string; timeZone: string; now: number; careMinutes: number; requestMinutes: number;
  rooms: RackRoom[]; stays: (RackReservation & { expected_arrival: string | null })[];
  tasks: (Located & { task: string })[];
  orders: (Located & { issue: string; severity: string | null; serviceability_impact: string })[];
  requests: (Work & { batch_id?: string | null; approval_status?: string; department: string; due_at: string | null; escalation_status: string | null; reservation_id: string | null })[];
  supplies: { id: string; name: string; unit: string; quantity: number; reorder_point: number }[];
};

export function oversightSnapshot(input: OperatingInput) {
  const { rooms, stays, tasks, orders, requests, supplies, today, timeZone, now } = input;
  const board = operatingRooms(rooms, stays, orders, today);
  const lookup = new Map(board.active.map(room => [room.id, room]));
  const byNumber = new Map(board.active.map(room => [room.number.trim().toLowerCase(), room]));
  const byStay = new Map(stays.map(stay => [stay.id, stay]));
  const location = (record: Located) => {
    const room = record.room_id ? lookup.get(record.room_id) : byNumber.get(record.room_number?.trim().toLowerCase() ?? "");
    return { roomId: room?.id, room: room?.number ?? record.room_number ?? undefined };
  };
  const items: ReviewItem[] = [];
  for (const room of board.active) {
    const blocked = board.isBlocked(room);
    const state = board.states.get(room.id);
    items.push({ id: "room-" + room.id, room: room.number, roomId: room.id, floor: room.floor, queue: "rooms", department: "frontDesk",
      title: room.type, status: blocked ? "Blocked" : state ?? room.status, occupied: !blocked && room.status === "occupied",
      ready: state === "available", blocked, attention: blocked,
      detail: [room.floor != null && "Floor " + room.floor, room.housekeeping].filter(Boolean).join(" · ") });
  }
  for (const stay of stays) {
    const arrival = inReservationQueue(stay, "arrivals", today);
    if (!arrival && !inReservationQueue(stay, "departures", today)) continue;
    const room = stay.room_id ? lookup.get(stay.room_id) : undefined;
    const blocked = room && board.isBlocked(room);
    const readiness = !stay.room_id ? "Unassigned" : !room ? "Room unavailable" : blocked ? "Blocked"
      : room.housekeeping === "clean" && room.status !== "occupied" ? "Ready" : "Room care needed";
    items.push({ id: "stay-" + stay.id, roomId: room?.id, room: room?.number, department: "frontDesk",
      queue: arrival ? "arrivals" : "departures", title: arrival ? "Arrival today" : "Departure today",
      status: arrival ? readiness : "In house", attention: arrival && readiness !== "Ready",
      detail: [stay.confirmation_number, stay.room_type, stay.status, arrival && stay.expected_arrival?.slice(0, 5)].filter(Boolean).join(" · ") });
  }
  for (const task of tasks) {
    const due = dueTime(task, input.careMinutes);
    items.push({ ...location(task), id: "task-" + task.id, queue: "housekeeping", department: "housekeeping",
      title: task.task, priority: task.priority, detail: task.priority ? task.priority + " priority" : "No priority", status: task.status, created: task.created_at,
      due, overdue: now > due, attention: now > due });
  }
  for (const order of orders) {
    const critical = isCritical(order);
    const impact = order.serviceability_impact;
    items.push({ ...location(order), id: "order-" + order.id, queue: "maintenance", department: "maintenance",
      title: order.issue, detail: [order.priority && order.priority + " priority", order.severity && order.severity + " severity", impact].filter(Boolean).join(" · "),
      status: order.status, priority: order.priority, created: order.created_at, critical,
      attention: critical || ["blocked", "out_of_service"].includes(impact) });
  }
  // Use the first visible item's existing identifier. Keep batch IDs and guest details out of oversight.
  const submissions = new Map<string, string>();
  for (const request of requests) {
    if (request.batch_id && !submissions.has(request.batch_id)) submissions.set(request.batch_id, request.id);
    const due = dueTime(request, input.requestMinutes);
    const stay = request.reservation_id && byStay.get(request.reservation_id);
    const room = stay && stay.room_id && stay.status === "checked_in" ? lookup.get(stay.room_id) : undefined;
    const escalated = ["escalated", "coordinated"].includes(request.escalation_status ?? "");
    items.push({ id: "request-" + request.id, roomId: room?.id, room: room?.number, queue: "requests", department: "requests",
      serviceGroup: request.batch_id ? submissions.get(request.batch_id) : undefined,
      pendingReview: request.approval_status === "pending", priority: request.priority,
      title: (request.department || "Guest") + " request", created: request.created_at, status: request.status,
      detail: [request.priority && request.priority + " priority", request.escalation_status].filter(Boolean).join(" · "), due, overdue: now > due,
      attention: now > due || escalated });
  }
  for (const item of supplies) {
    if (Number(item.quantity) > Number(item.reorder_point)) continue;
    items.push({ id: "stock-" + item.id, queue: "stock", department: "stock", title: item.name, attention: true,
      stock: { quantity: item.quantity, minimum: item.reorder_point, unit: item.unit },
      status: "Reorder level", detail: item.quantity + " " + item.unit + " in stock · Reorder at " + item.reorder_point + " " + item.unit });
  }
  const serviceable = board.serviceable.length;
  return { today, timeZone, at: now, items, metrics: {
    occupancy: serviceable ? Math.round(board.occupied / serviceable * 100) : null,
    occupied: board.occupied, serviceable, blockedRooms: board.active.filter(board.isBlocked).length,
    overdueHousekeeping: tasks.filter(row => dueTime(row, input.careMinutes) < now).length,
    criticalMaintenance: orders.filter(isCritical).length,
  } };
}

export type OversightData = ReturnType<typeof oversightSnapshot> & {
  management: { pending: number; owner: number } | null;
  accounting: { outstanding: number; refunds: number } | null;
};
