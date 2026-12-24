import { describe, expect, it } from "vitest";
import { buildMaintenanceHome, type MaintenanceSource } from "./maintenance-home";

const TODAY = "2026-12-15";
const order = (id: string, over: Partial<MaintenanceSource["orders"][number]> = {}): MaintenanceSource["orders"][number] => ({
  id, room_id: null, room_number: null, target_label: null, issue: `Issue ${id}`, category: "Plumbing", priority: "normal",
  status: "open", serviceability_impact: "serviceable", assigned_user_id: null, created_at: "2026-12-14T02:00:00Z", ...over,
});
const source = (over: Partial<MaintenanceSource> = {}): MaintenanceSource => ({ orders: [], arrivals: [], occupiedRooms: [], assets: [], ...over });
const build = (over: Partial<MaintenanceSource> = {}) => buildMaintenanceHome(source(over), { today: TODAY, actorId: "me" });

describe("buildMaintenanceHome", () => {
  it("puts critical problems first, wherever they are, then serious shared places with blocked rooms", () => {
    const home = build({
      orders: [
        order("arriving", { room_number: "101" }), order("low", { room_number: "104", priority: "low" }), order("lobby", { target_label: "Lobby", priority: "high" }),
        order("blocked", { room_number: "103", serviceability_impact: "blocked" }), order("gas", { target_label: "Kitchen", priority: "critical" }),
      ],
      arrivals: [{ room_id: null, room_number: "101" }],
    });
    expect(home.orders.map(item => item.id)).toEqual(["gas", "arriving", "lobby", "blocked", "low"]);
  });

  it("puts rooms with a guest arriving today first, then occupied and blocked rooms", () => {
    const home = build({
      orders: [
        order("A", { priority: "urgent", room_id: "r4", room_number: "104" }),
        order("B", { room_id: "r1", room_number: "101" }),
        order("C", { room_id: "r2", room_number: "102" }),
        order("D", { room_id: "r3", room_number: "103", serviceability_impact: "blocked" }),
      ],
      arrivals: [{ room_id: "r1", room_number: "101" }],
      occupiedRooms: [{ id: "r2", number: "102" }],
    });
    expect(home.orders.map(item => item.id)).toEqual(["B", "C", "D", "A"]);
    expect(home.orders[0]).toMatchObject({ arrivalToday: true, occupied: false });
    expect(home.orders[2]).toMatchObject({ blocksRoom: true });
    expect(home.arrivalsAffected).toBe(1);
  });

  it("lists the rooms in number order for the floor map", () => {
    expect(build({ rooms: [{ number: "1001", floor: 10 }, { number: "202", floor: 2 }, { number: "201", floor: 2 }] }).rooms.map(room => room.number)).toEqual(["201", "202", "1001"]);
  });

  it("matches arrivals by room number when the order has no room id", () => {
    const home = build({ orders: [order("A", { room_number: "201" })], arrivals: [{ room_id: null, room_number: "201" }] });
    expect(home.orders[0].arrivalToday).toBe(true);
  });

  it("orders by priority then age inside the same group and counts status and priority", () => {
    const home = build({ orders: [
      order("A", { priority: "low", created_at: "2026-12-01T02:00:00Z" }),
      order("B", { priority: "urgent", status: "in_progress", assigned_user_id: "me" }),
      order("C", { priority: "urgent", status: "waiting_parts", created_at: "2026-12-09T02:00:00Z" }),
      order("D", { status: "completed" }),
    ] });
    expect(home.orders.map(item => item.id)).toEqual(["C", "B", "A"]);
    expect(home.total).toBe(3);
    expect(home.byStatus).toEqual({ open: 1, assigned: 0, in_progress: 1, waiting_parts: 1, deferred: 0 });
    expect(home.byPriority).toMatchObject({ urgent: 2, low: 1, critical: 0 });
    expect(home.orders.find(item => item.id === "B")).toMatchObject({ mine: true, unassigned: false });
  });

  it("reports the oldest open order in hotel days", () => {
    const home = build({ orders: [order("A", { created_at: "2026-12-09T17:00:00Z", room_number: "305" }), order("B")] });
    expect(home.oldest).toEqual({ id: "A", room: "305", days: 5 });
    expect(build().oldest).toBeNull();
  });

  it("lists preventive service overdue and due within 7 days, and hides the section without a register", () => {
    const home = build({ assets: [
      { id: "1", name: "Aircon 101", room_number: "101", location: null, next_service_date: "2026-12-12" },
      { id: "2", name: "Generator", room_number: null, location: "Back of house", next_service_date: "2026-12-20" },
    ] });
    expect(home.preventive?.overdue).toEqual([{ id: "1", name: "Aircon 101", place: "Room 101", dueDate: "2026-12-12", days: -3 }]);
    expect(home.preventive?.dueSoon).toEqual([{ id: "2", name: "Generator", place: "Back of house", dueDate: "2026-12-20", days: 5 }]);
    expect(build({ assets: null }).preventive).toBeNull();
  });

  it("finds rooms with the same kind of problem twice in 90 days, leaving out cancelled and older orders", () => {
    const home = build({ orders: [
      order("A", { room_number: "101", category: "Plumbing", status: "completed", created_at: "2026-10-01T02:00:00Z" }),
      order("B", { room_number: "101", category: "plumbing ", created_at: "2026-12-10T02:00:00Z" }),
      order("C", { room_number: "101", category: "Electrical" }),
      order("D", { room_number: "102", category: "Plumbing", status: "cancelled" }),
      order("E", { room_number: "102", category: "Plumbing" }),
      order("F", { room_number: "103", category: "Aircon", status: "completed", created_at: "2026-08-01T02:00:00Z" }),
      order("G", { room_number: "103", category: "Aircon" }),
    ] });
    expect(home.repeats).toEqual([{ room: "101", category: "Plumbing", orders: 2, lastAt: "2026-12-10T02:00:00Z", open: 1 }]);
  });
});
