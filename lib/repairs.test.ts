import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isUnchecked, UNCHECKED_REASON, ageText, nextAction, otherActions, raiseChoices, sortRepairs, stepsDone, whyNow, type Repair } from "@/lib/repairs";

const repair = (overrides: Partial<Repair> = {}): Repair => ({
  id: "MO-1", room_number: "508", target_label: null, issue: "Air conditioning is not cooling", category: "Air conditioning", priority: "normal", severity: null, status: "open",
  assignee: null, assigned_user_id: null, serviceability_impact: "serviceable", serviceability_reason: null, diagnosis: null, parts_status: "none", external_service_required: false,
  estimated_completion: null, waiting_reason: null, resolution: null, version: 1, created_at: "2026-12-20T02:00:00Z", resolved_at: null, completed_at: null, ...overrides,
});
const mine = { assigned_user_id: "me", assignee: "Me" };

describe("repair steps", () => {
  it.each([
    [{ status: "open" }, "assign", 0], [{ ...mine, status: "assigned" }, "start", 1], [{ ...mine, status: "in_progress" }, "diagnose", 2],
    [{ ...mine, status: "in_progress", diagnosis: "Dirty filter" }, "resolve", 3], [{ ...mine, status: "waiting_parts" }, "start", 2], [{ ...mine, status: "resolved", diagnosis: "x" }, "close", 4],
    [{ ...mine, status: "completed" }, null, 5], [{ ...mine, status: "cancelled" }, null, 2],
  ] as [Partial<Repair>, string | null, number][])("offers one next step for %o", (state, action, done) => {
    expect(nextAction(repair(state), "maintenance", "me")).toBe(action);
    expect(stepsDone(repair(state))).toBe(done);
  });

  it("never offers a fix before the cause is recorded", () => {
    expect(nextAction(repair({ ...mine, status: "in_progress", diagnosis: "  " }), "maintenance", "me")).toBe("diagnose");
  });

  it("offers nothing on another technician's repair", () => {
    const other = repair({ status: "in_progress", assigned_user_id: "rico" });
    expect(nextAction(other, "maintenance", "me")).toBeNull();
    expect(otherActions(other, "maintenance", "me")).toEqual([]);
  });

  it("lets a Manager only raise the priority, never lower it", () => {
    expect(raiseChoices(repair())).toEqual(["high", "urgent"]);
    expect(raiseChoices(repair({ priority: "high" }))).toEqual(["urgent"]);
    expect(nextAction(repair({ priority: "critical" }), "manager", "me")).toBeNull();
    expect(nextAction(repair({ status: "resolved" }), "manager", "me")).toBeNull();
    expect(otherActions(repair(), "manager", "me")).toEqual([]);
    expect(nextAction(repair(), "owner", "me")).toBeNull();
  });

  it("matches what the database allows for the less common steps", () => {
    expect(otherActions(repair({ ...mine, status: "in_progress", diagnosis: "x" }), "maintenance", "me")).toEqual(["defer", "progress", "diagnose", "handover"]);
    expect(otherActions(repair({ ...mine, status: "deferred" }), "maintenance", "me")).toEqual(["progress", "cancel", "handover"]);
    expect(otherActions(repair({ ...mine, status: "resolved" }), "maintenance", "me")).toEqual(["handover"]);
  });

  it("lets a technician move their own repair, and a Manager anyone's", () => {
    for (const status of ["assigned", "in_progress", "waiting_parts", "deferred", "resolved"] as const) {
      const held = repair({ status, assigned_user_id: "rico" });
      expect(otherActions(held, "manager", "me")).toEqual(["handover"]);
      expect(otherActions(held, "maintenance", "rico")).toContain("handover");
      expect(otherActions(held, "owner", "me")).toEqual([]);
    }
    for (const done of [{ status: "completed" }, { status: "cancelled" }] as Partial<Repair>[]) expect(otherActions(repair({ ...mine, ...done }), "manager", "me")).toEqual([]);
  });
});

describe("repair order", () => {
  const list = [repair({ id: "done", status: "completed" }), repair({ id: "wait", status: "waiting_parts" }), repair({ id: "b" }), repair({ id: "a", priority: "low" }), repair({ id: "fixed", status: "resolved" })];
  it("follows the server's order, then on hold, fixed and finished", () => {
    expect(sortRepairs(list, new Map([["wait", 0], ["a", 1], ["b", 2]])).map(order => order.id)).toEqual(["a", "b", "wait", "fixed", "done"]);
  });
  it("falls back to blocked rooms, priority and age", () => {
    const blocked = repair({ id: "blocked", priority: "low", serviceability_impact: "blocked" }), old = repair({ id: "old", created_at: "2026-12-01T00:00:00Z" });
    expect(sortRepairs([...list, old, blocked], null).map(order => order.id).slice(0, 4)).toEqual(["blocked", "old", "b", "a"]);
  });
  it("puts a critical problem first and never calls a serious one in a shared place harmless", () => {
    const gas = repair({ id: "gas", room_number: null, target_label: "Kitchen", priority: "critical" }), wet = repair({ id: "wet", room_number: null, target_label: "Lobby", priority: "high" });
    const blocked = repair({ id: "blocked", priority: "low", serviceability_impact: "blocked" });
    expect(sortRepairs([blocked, wet, gas], null).map(order => order.id)).toEqual(["gas", "wet", "blocked"]);
    expect([gas, wet].map(order => whyNow(order, { arrivalToday: false, occupied: false }))).toEqual([{ text: "Serious problem in a shared area", tone: "bad" }, { text: "Serious problem in a shared area", tone: "bad" }]);
    expect(whyNow({ ...gas, status: "resolved" }, undefined).text).toBe("Ready to close");
    expect(whyNow({ ...gas, priority: "normal" }, undefined).text).toBe("No guest affected");
  });
  it("does not claim that no guest is affected when that was not checked", () => {
    expect(whyNow(repair(), undefined).text).toBe("Guests not checked");
    expect(whyNow(repair(), { arrivalToday: false, occupied: false }).text).toBe("No guest affected");
    expect(whyNow(repair({ serviceability_impact: "blocked" }), { arrivalToday: true, occupied: false }).text).toBe("Guest arrives today");
  });
  it("counts age in hotel days", () => {
    expect(ageText(repair({ created_at: "2026-12-21T15:59:00Z" }), Date.parse("2026-12-21T16:01:00Z"))).toBe("open 1 day");
    expect(ageText(repair({ created_at: "2026-12-21T16:00:00Z" }), Date.parse("2026-12-22T10:00:00Z"))).toBe("reported today");
  });

  it("never offers to cancel a report that blocks a room, and knows when nobody checked it", () => {
    const blocked = repair({ status: "open", assigned_user_id: null, serviceability_impact: "blocked", serviceability_reason: UNCHECKED_REASON });
    expect(otherActions(blocked, "maintenance", "me")).toEqual([]);
    expect(otherActions({ ...blocked, status: "deferred", assigned_user_id: "me" }, "maintenance", "me")).toEqual(["progress", "handover"]);
    expect(otherActions({ ...blocked, serviceability_impact: "serviceable" }, "maintenance", "me")).toEqual(["cancel"]);
    expect([isUnchecked(blocked), isUnchecked({ ...blocked, serviceability_reason: "Leak" })]).toEqual([true, false]);
    const sql = readFileSync("supabase/migrations/20261223040000_serious_problem_blocks_room.sql", "utf8");
    expect(sql).toContain(UNCHECKED_REASON);
  });
});
