import { describe, expect, it } from "vitest";
import { cleaningPriority, escalationSeverity, queuePriority, servicePriority } from "./service-priority";
import { requestQueue, type StaffRequest } from "./request-workspace";

describe("Hotel service triage", () => {
  it.each([
    ["Two extra towels for a VIP guest", "normal"],
    ["VIP VIP! Urgent! More pillows", "normal"],
    ["Smoke detector needs cleaning", "normal"],
    ["Room 206 is clean, no smoke or flooding", "normal"],
    ["No sparks. Need another pillow.", "normal"],
    ["Walang usok. Paki-check ang remote.", "normal"],
    ["Guest at reception wants coffee", "normal"],
    ["No one is bleeding. More towels please", "normal"],
    ["Walang usok o baha", "normal"],
    ["Fire alarm sounding near Room 412", "urgent"],
    ["Guest stuck inside the elevator", "urgent"],
    ["Water leak above the bed", "high"],
    ["Guest waiting for their room", "urgent"],
    ["Need wheelchair assistance", "high"],
    ["No clean sheets", "high"],
    ["Basa ang kama", "high"],
    ["Second request for linen", "high"],
    ["Aircon not cooling", "high"],
    ["The guest is waiting in the lobby", "urgent"],
    ["Guest is locked out", "urgent"],
    ["Naghihintay ang guest sa lobby", "urgent"],
    ["Glass shards in the hallway", "urgent"],
    ["Broken glass under the bed", "urgent"],
    ["Smoke detector is broken", "urgent"],
    ["Walang malay ang bisita", "urgent"],
    ["Naka-lock ang door. Hindi makalabas", "urgent"],
    ["Aircon not cooling, now water is spreading", "urgent"],
    ["No smoke but sparks from the outlet", "urgent"],
    ["Please bring an extra pillow. Guest cannot breathe.", "urgent"],
    ["No need to rush, may dugo sa sahig", "urgent"],
  ])("%s → %s", (description, expected) => {
    const rating = servicePriority(description, "housekeeping");
    expect(rating.priority).toBe(expected);
    expect(rating.reason).toBeTruthy();
  });

  it("only raises a manager escalation to critical for immediate impact", () => {
    expect(escalationSeverity("VIP with delayed service")).toBe("high");
    expect(escalationSeverity("Guest trapped in the bathroom")).toBe("critical");
  });
});

const today = "2026-12-28";
const now = Date.parse(today + "T10:00:00+08:00");
describe("Housekeeping priority", () => {
  const task = { task: "Clean Room 105", priority: "normal", status: "assigned" };
  it("observes the local arrival clock and leaves future work alone", () => {
    expect(cleaningPriority({ ...task, next_arrival: "2026-12-29" }, "", today, now).priority).toBe("normal");
    expect(cleaningPriority({ ...task, next_arrival: today, next_arrival_time: "15:00:00" }, "", today, now).priority).toBe("high");
    expect(cleaningPriority({ ...task, next_arrival: today, next_arrival_time: "09:30:00" }, "", today, now).priority).toBe("urgent");
  });
  it("elevates overdue tasks, recleans and current hazards, without undoing priority or changing completed work", () => {
    expect(cleaningPriority({ ...task, service_due_at: new Date(now - 1).toISOString() }, "", today, now).priority).toBe("high");
    expect(cleaningPriority({ ...task, task_type: "reclean" }, "", today, now).priority).toBe("high");
    expect(cleaningPriority(task, "Broken glass by the pool", today, now).priority).toBe("urgent");
    expect(cleaningPriority({ ...task, priority: "urgent" }, "VIP", today, now).priority).toBe("urgent");
    expect(cleaningPriority({ ...task, status: "completed", task_type: "reclean" }, "Room flooded", today, now).priority).toBe("normal");
  });
});

const service = (id: string, fields: Partial<StaffRequest> = {}): StaffRequest => ({
  id, reservation_id: id, request: "Pillows", request_type: null, batch_id: null, approval_status: "approved", approval_note: null,
  approved_at: null, department: "housekeeping", priority: "normal", status: "open", created_at: new Date(now - 120000).toISOString(), ...fields,
});
describe("Verified VIP service order", () => {
  const vip = service("vip", { service_vip: true });
  const recent = service("recent", { created_at: new Date(now - 1000).toISOString() });
  const ids = (rows: StaffRequest[], role: "manager" | "front_desk" | "housekeeping" = "manager") =>
    requestQueue(rows, role, new Map(), now).map(batch => batch.key);

  it("breaks routine ties only in authorized queues", () => {
    expect(ids([recent, vip])).toEqual(["vip", "recent"]);
    expect(ids([recent, vip], "front_desk")).toEqual(["vip", "recent"]);
    expect(ids([recent, vip], "housekeeping")).toEqual(["recent", "vip"]);
  });

  it("keeps hazards and disruption above VIP even for an older normal-priority record", () => {
    const leak = service("leak", { request: "Water leak above the bed" });
    const hazard = service("alarm", { request: "Fire alarm sounding" });
    expect(ids([vip, { ...leak, ...queuePriority(leak) }, { ...hazard, ...queuePriority(hazard) }])).toEqual(["alarm", "leak", "vip"]);
    expect(queuePriority(hazard)).toEqual({ priority: "urgent", priority_reason: expect.any(String) });
    expect(hazard.priority).toBe("normal");
    expect(queuePriority({ ...hazard, status: "completed" })).toEqual({});
    expect(queuePriority({ ...hazard, approval_status: "withdrawn" })).toEqual({});
    expect(queuePriority({ ...leak, priority: "critical" })).toEqual({});
  });

  it("never outranks immediate, overdue, escalated or explicitly timed work", () => {
    expect(ids([vip, service("deadline", { due_at: new Date(now + 120000).toISOString() }), service("late", { overdue_at: new Date(now - 1).toISOString() }),
      service("escalation", { escalation_status: "escalated" }), service("unsafe", { severity: "critical" }), service("urgent", { priority: "urgent" })]))
      .toEqual(["unsafe", "urgent", "escalation", "late", "deadline", "vip"]);
  });
});
