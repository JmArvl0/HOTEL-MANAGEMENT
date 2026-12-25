import { describe, expect, it } from "vitest";
import type { FrontDeskToday, TodayArrival, TodayDeparture } from "@/lib/front-desk-today";
import type { HomeOrder, MaintenanceHome } from "@/lib/maintenance-home";
import type { RecordItem } from "@/lib/types";
import type { AttentionItem, Read } from "./attention";
import { adminItems, frontDeskItems, housekeepingItems, maintenanceItems, type AdminSources, type CareSources, type DeskSources, type RepairSources } from "./attention-staff";

const at = "2026-12-23T01:00:00Z", GUEST = "Juan Delacruz";
const read = <T,>(data: T): Read<T> => ({ data, at });
const unread = { data: null, at: null };
const ids = ({ items }: { items: AttentionItem[] }) => items.map(item => item.id);
/** What may be sent to the AI. The detail lines never are. */
const shared = ({ items }: { items: AttentionItem[] }) => JSON.stringify(items.map(({ fact, context, next }) => [fact, context, next]));

describe("Front Desk", () => {
  const arrival = (change: Partial<TodayArrival> = {}): TodayArrival => ({ id: "a1", reference: "R1", guestName: GUEST, roomType: "Deluxe", roomNumber: "201", hasRoom: true, roomReady: true, expectedArrival: "14:00", minutesLate: 0, balance: 0, depositDue: false, flags: [], notes: null, requests: [], ...change });
  const departure = (change: Partial<TodayDeparture> = {}): TodayDeparture => ({ id: "d1", reference: "R2", guestName: GUEST, roomNumber: "305", balance: 0, overdue: false, ...change });
  const today = (change: Partial<FrontDeskToday> = {}): FrontDeskToday => ({ today: "2026-12-23", now: "09:00", money: true, arrivals: [], departures: [], transfers: [], roomTypes: [], replaceRooms: [], followUp: { handovers: 0, approvals: [] }, ...change });
  const sources = (change: Partial<DeskSources> = {}): DeskSources => ({ today: read(today()), requests: read({ toReview: 0, reviewLate: 0, own: 0, ownLate: 0, batches: [], ownList: [] }), rides: read(0), cash: read({ openedOn: "2026-12-23", mine: true }), ...change });

  it("has nothing to do on a clear day", () => expect(frontDeskItems(sources())).toEqual({ items: [], missed: [] }));
  it("puts urgent work first and keeps guest names out of what the AI can read", () => {
    const result = frontDeskItems(sources({ today: read(today({
      arrivals: [arrival({ roomReady: false, expectedArrival: "09:30" }), arrival({ id: "a2", minutesLate: 45, expectedArrival: "08:15" })],
      departures: [departure({ overdue: true }), departure({ id: "d2", balance: 1500.5 })],
      transfers: [{ id: "t1", reservationId: "a1", guestName: GUEST, kind: "pickup", time: "09:40", from: "Airport", to: "Hotel", passengers: 2, status: "ASSIGNED", driver: "Ben" }, { id: "t2", reservationId: "a1", guestName: GUEST, kind: "pickup", time: "13:00", from: "Airport", to: "Hotel", passengers: 2, status: "ASSIGNED", driver: null }],
    })), requests: read({ toReview: 3, reviewLate: 1, own: 0, ownLate: 0, batches: [], ownList: [] }) }));
    expect(ids(result)).toEqual(["checkout", "arrivals", "requests", "rides", "balances", "late"]);
    expect(result.items[1]).toMatchObject({ tone: "bad", fact: "1 arrival has no ready room", context: "First guest at 9:30 AM" });
    expect(result.items[3]).toMatchObject({ tone: "warn", fact: "1 ride in the next hour" });
    expect(result.items[4]).toMatchObject({ fact: "1 guest leaving today still owes", context: "₱1,500.50 in total" });
    expect(result.items[0].lines).toEqual([[GUEST, "Room 305"]]);
    expect(shared(result)).not.toContain(GUEST);
  });
  it("counts a booking on a blocked room once", () => {
    const result = frontDeskItems(sources({ today: read(today({ arrivals: [arrival({ roomReady: false })], replaceRooms: [{ id: "a1", reference: "R1", guestName: GUEST, roomNumber: "201", checkIn: "2026-12-23" }] })) }));
    expect(ids(result)).toEqual(["replace"]);
  });
  it("asks for the right step on the cash shift", () => {
    const shift = (openedOn: string | null, mine: boolean, balance = 0) => frontDeskItems(sources({ cash: read({ openedOn, mine }), today: read(today({ departures: [departure({ balance })] })) })).items.find(item => item.id === "drawer");
    expect(shift("2026-12-22", true)).toMatchObject({ verb: "Close", tone: "bad" });
    expect(shift("2026-12-22", false)).toMatchObject({ verb: "Check", context: "Someone else opened it" });
    expect(shift(null, false, 500)).toMatchObject({ fact: "No cash shift is open" });
    expect(shift(null, false)).toBeUndefined();
  });
  it("names every source it could not read", () => {
    expect(frontDeskItems({ today: unread, requests: unread, rides: unread, cash: unread })).toEqual({ items: [], missed: ["Arrivals and departures", "Guest requests", "Rides to confirm", "Cash shift"] });
    expect(frontDeskItems(sources({ today: read(today({ transfers: null, followUp: { handovers: null, approvals: null } })) })).missed).toEqual(["Rides", "Handover notes", "Approvals"]);
  });
});

describe("Housekeeping", () => {
  const now = new Date("2026-12-23T10:00:00+08:00"), day = "2026-12-23";
  const task = (id: string, change: Record<string, unknown> = {}) => ({ id, room_number: id, task_type: "checkout_cleaning", status: "assigned", assigned_user_id: "h1", ...change }) as RecordItem;
  const sources = (tasks: RecordItem[], change: Partial<CareSources> = {}): CareSources => ({ tasks: read(tasks), requests: read([]), supplies: read([]), handovers: read(0), ...change });
  const build = (value: CareSources) => housekeepingItems(value, "h1", day, now);

  it("shows only this person's rooms and the ones nobody has taken", () => {
    const result = build(sources([
      task("201", { next_arrival: day, next_arrival_time: "14:00" }), task("202"), task("203", { assigned_user_id: null, next_arrival: day }), task("204", { assigned_user_id: null }),
      task("999", { assigned_user_id: "h2", next_arrival: day }), task("205", { maintenance_blocked: true }), task("206", { status: "completed" }), task("207", { task_type: "inspection" }),
    ]));
    expect(ids(result)).toEqual(["my-arrivals", "free-arrivals", "my-rooms", "free-rooms"]);
    expect(result.items[0]).toMatchObject({ fact: "1 of your rooms has a guest today", context: "First guest at 2:00 PM", place: "housekeeping_tasks" });
    expect(JSON.stringify(result)).not.toMatch(/999|205|206|207/);
  });
  it("offers the next step of each room, and finishing a started one", () => {
    const today = { next_arrival: "2026-12-23" };
    const result = build(sources([task("203", today), task("204", { ...today, status: "in_progress" }), task("301", { assigned_user_id: null })]));
    expect(result.items.flatMap(item => item.actions ?? []).map(({ kind, label }) => [kind, label])).toEqual([["task-start", "Start cleaning room 203"], ["task-finish", "Finish cleaning room 204"], ["task-take", "Take room 301"]]);
  });
  it("counts a guest request only when it is approved and assigned to this person", () => {
    const request = (id: string, approval_status: string) => ({ id, status: "open", approval_status, department: "housekeeping", request: "Extra towels" }) as unknown as RecordItem;
    const result = build(sources([task("301", { task_type: "guest_request", guest_request_id: "g1" }), task("302", { task_type: "guest_request", guest_request_id: "g2" }), task("303", { task_type: "guest_request", guest_request_id: "g3", assigned_user_id: null })],
      { requests: read([request("g1", "approved"), request("g2", "pending"), request("g3", "approved")]) }));
    expect(result.items).toMatchObject([{ id: "my-requests", fact: "1 guest request for you", place: "guest_requests" }]);
  });
  it("keeps low supplies to the ones Housekeeping uses, and names what failed", () => {
    const supplies = read([{ id: "s1", name: "Bath towels", category: "Linen", quantity: 0, reorder_point: 10, unit: "pieces" }, { id: "s2", name: "Drill bits", category: "Maintenance tools", quantity: 0, reorder_point: 5, unit: "pieces" }] as unknown as RecordItem[]);
    expect(build(sources([], { supplies })).items).toMatchObject([{ id: "supplies", fact: "Low stock: Bath towels", context: "1 out of stock" }]);
    expect(build({ tasks: unread, requests: unread, supplies: unread, handovers: unread }).missed).toEqual(["Cleaning tasks", "Guest requests", "Supplies", "Handover notes"]);
  });
});

describe("Guest requests without a room", () => {
  it("tells them apart on screen, and keeps the words of the guest out of the label the AI reads", () => {
    const requests = { toReview: 2, reviewLate: 0, own: 0, ownLate: 0, ownList: [], batches: [{ id: "b1", room: null, text: "Early check-in" }, { id: "b2", room: "205", text: "x" }, { id: "b3", room: null, text: "y".repeat(90) }] };
    const nothing = { data: null, at: null } as never;
    const actions = frontDeskItems({ today: nothing, requests: { data: requests, at: "2026-12-24T00:00:00.000Z" } as never, rides: nothing, cash: nothing }).items.flatMap(item => item.actions ?? []);
    expect(actions.map(action => action.shown)).toEqual(["Approve: Early check-in", "Decline: Early check-in", undefined, undefined, `Approve: ${"y".repeat(59)}…`, `Decline: ${"y".repeat(59)}…`]);
    expect(JSON.stringify(actions.map(action => action.label))).not.toMatch(/Early|yyy/);
  });
});

describe("Maintenance", () => {
  const order = (id: string, change: Partial<HomeOrder> = {}): HomeOrder => ({ id, room: "201", issue: `Leak reported by ${GUEST}`, category: "Plumbing", priority: "normal", status: "open", ageDays: 1, arrivalToday: false, arrivalTime: null, occupied: false, blocksRoom: false, mine: false, unassigned: true, ...change });
  const home = (orders: HomeOrder[], change: Partial<MaintenanceHome> = {}) => read({ today: "2026-12-23", total: orders.length, orders, preventive: { overdue: [], dueSoon: [] }, repeats: [], ...change } as unknown as MaintenanceHome);
  const sources = (change: Partial<RepairSources>): RepairSources => ({ home: home([]), toClose: read([]), supplies: read([]), handovers: read(0), ...change });

  it("puts repairs with guests today first and counts each repair once", () => {
    const result = maintenanceItems(sources({ home: home([
      order("m1", { arrivalToday: true, arrivalTime: "15:00", priority: "urgent" }), order("m2", { priority: "high" }), order("m3", { mine: true, unassigned: false, status: "in_progress" }), order("m4"),
      order("m5", { mine: true, unassigned: false, status: "waiting_parts" }), order("m6", { unassigned: false, arrivalToday: true }),
    ]), toClose: read([{ id: "m7", room_number: "310", target_label: null }]) }));
    expect(ids(result)).toEqual(["repair-arrivals", "repair-urgent", "repair-mine", "repair-close", "repair-waiting", "repair-free"]);
    expect(result.items[0].context).toBe("First guest at 3:00 PM");
    expect(result.items.every(item => item.fact.startsWith("1 "))).toBe(true);
    expect(shared(result)).not.toContain(GUEST);
  });
  it("reports late equipment checks and repeating problems", () => {
    const result = maintenanceItems(sources({ home: home([], { preventive: { overdue: [{ id: "e1", name: "Generator", place: null, dueDate: "2026-12-20", days: -3 }], dueSoon: [] }, repeats: [{ room: "201", category: "Plumbing", orders: 3, lastAt: at, open: 1 }, { room: "202", category: "Door", orders: 2, lastAt: at, open: 0 }] }) }));
    expect(result.items).toMatchObject([{ id: "service", context: "Oldest: 3 days late" }, { id: "repeats", fact: "1 room has a repeating problem" }]);
  });
});

describe("System Administrator", () => {
  const sources = (change: Partial<AdminSources> = {}): AdminSources => ({ connections: read({ connections: [], messagesThatNeedReview: 0 }), accounts: read({ recoveryRequiredUsers: 0, suspendedUsers: 1 }), failedSignIns: read(0), forecast: read({ failed: false }), ...change });
  it("lists stopped messages, accounts, forecasts and failed sign-ins", () => {
    expect(adminItems(sources()).items).toEqual([]);
    expect(ids(adminItems(sources({ connections: read({ connections: [], messagesThatNeedReview: 2 }), accounts: read({ recoveryRequiredUsers: 1, suspendedUsers: 0 }), failedSignIns: read(4), forecast: read({ failed: true }) })))).toEqual(["messages", "recovery", "forecast", "sign-ins"]);
    expect(adminItems({ connections: unread, accounts: unread, failedSignIns: unread, forecast: unread }).missed).toEqual(["Connections", "Accounts", "Failed sign-ins", "Daily forecast"]);
  });
});
