import { describe, expect, it } from "vitest";
import { oversightSnapshot, type OperatingInput } from "./owner-oversight";

const today = "2026-12-21";
const created_at = today + "T01:00:00Z";
const room = { id: "r", number: "305", floor: 3, type: "Twin", status: "occupied", housekeeping: "clean" };
const order = { id: "o", room_id: null, room_number: "305", created_at, issue: "Air conditioning", status: "assigned",
  severity: "critical", priority: "normal", serviceability_impact: "blocked" };
const request = { id: "g", created_at, due_at: today + "T14:00:00Z", department: "Housekeeping", status: "open",
  priority: "normal", escalation_status: null, reservation_id: null };
const input: OperatingInput = {
  today, now: Date.parse(today + "T06:00:00Z"), timeZone: "Asia/Manila", careMinutes: 180, requestMinutes: 60,
  rooms: [room], orders: [], tasks: [], requests: [], stays: [], supplies: [],
};

describe("Owner operational dimensions", () => {
  it("counts a room once even with multiple orders, and honors critical severity despite routine priority", () => {
    const snapshot = oversightSnapshot({ ...input, orders: [order, { ...order, id: "b" }],
      rooms: [room, { ...room, id: "r2", number: "306", status: "available" }, { ...room, id: "retired", administratively_active: false }] });
    expect(snapshot.metrics).toMatchObject({ blockedRooms: 1, criticalMaintenance: 2, occupied: 0, occupancy: 0, serviceable: 1 });
    expect(snapshot.items.filter(row => row.roomId === "r")).toHaveLength(3);
    expect(oversightSnapshot({ ...input, orders: [order] }).metrics.occupancy).toBeNull();
  });
  it("uses explicit request deadlines before elapsed time, and retains all open records", () => {
    const snapshot = oversightSnapshot({ ...input, requests: [request, { ...request, id: "other", due_at: null }],
      tasks: Array.from({ length: 26 }, (_, i) => ({ ...order, id: String(i), task: "Clean" })) });
    expect(snapshot.items.filter(row => row.queue === "requests").map(row => row.overdue)).toEqual([false, true]);
    expect(snapshot.metrics.overdueHousekeeping).toBe(26);
    expect(snapshot.items.filter(row => row.overdue && row.queue === "housekeeping")).toHaveLength(26);
  });
  it("uses actual assignment IDs, keeps unassigned arrivals separate and includes only low stock", () => {
    const stay = { id: "s", room_id: null, room_number: "305", room_type: "Twin", status: "confirmed", expected_arrival: null, check_in: today, check_out: "2026-12-23" };
    const supplies = [3, 4].map(quantity => ({ id: String(quantity), name: "Towels", quantity, unit: "pcs", reorder_point: 3 }));
    const snapshot = oversightSnapshot({ ...input, stays: [stay, { ...stay, id: "d", room_id: "r", status: "checked_in", check_in: "2026-12-19", check_out: today }],
      requests: [{ ...request, reservation_id: "d" }], supplies });
    expect(snapshot.items.find(row => row.queue === "arrivals")).toMatchObject({ roomId: undefined, status: "Unassigned" });
    expect(snapshot.items.find(row => row.queue === "departures")?.roomId).toBe("r");
    expect(snapshot.items.find(row => row.queue === "requests")?.roomId).toBe("r");
    expect(snapshot.items.filter(row => row.queue === "stock")).toHaveLength(1);
  });
});
