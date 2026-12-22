import { describe, expect, it } from "vitest";
import { blankFilters, decisionIndex, decisionReceipt, filterDecisions } from "./owner-decisions";

const initial = { id: "a", request_type: "late_checkout", status: "pending", severity: "critical", authority_level: "owner",
  version: 2, requested_by: "staff", requested_at: "2026-12-15T02:00:00Z", owner_escalated_at: "2026-12-20T16:00:00Z",
  owner_escalation_reason: "Flight cancelled", department: "front_desk", reservation_reference: "HV-234" };
const snapshot = { at: 0, timeZone: "Asia/Manila" };

describe("Haven Decisions", () => {
  it("retains older pending work beyond 150 rows and ranks by severity then escalation, never request age", () => {
    const history = Array.from({ length: 521 }, (_, i) => ({ ...initial, id: "h" + i, status: "rejected" }));
    const result = decisionIndex({ ...snapshot, items: [...history, initial,
      { ...initial, id: "b", severity: "high", owner_escalated_at: "2026-12-18" },
      { ...initial, id: "c", requested_at: "2026-12-19", owner_escalated_at: "2026-12-19" },
      { ...initial, id: "d", owner_escalated_at: null }, { ...initial, id: "manager", authority_level: "manager" }] }, "staff");
    expect(result.pending.map(r => r.id)).toEqual(["c", "a", "d", "b"]);
    expect(result.critical).toHaveLength(3);
    expect(result.history).toHaveLength(521);
    expect(result.pending.some(r => r.canDecide)).toBe(false);
  });

  it("uses inclusive hotel dates and explicit search fields, with decisions independent of execution", () => {
    const result = decisionIndex({ ...snapshot, items: [initial, { ...initial, id: "history", status: "approved",
      owner_reviewed_at: "2026-12-21T16:00:00Z", execution_status: "awaiting_execution" }] }, "owner");
    const dates = { ...blankFilters, from: "2026-12-21", to: "2026-12-21" };
    expect(filterDecisions(result.pending, dates, "FLIGHT")).toHaveLength(1);
    expect(filterDecisions(result.pending, dates, "owner_escalated_at")).toHaveLength(0);
    expect(filterDecisions(result.history, dates, "")).toHaveLength(0);
    expect(filterDecisions(result.history, { ...blankFilters, status: "approved", execution: "awaiting_execution",
      department: "front_desk", severity: "critical", type: "late_checkout" }, "hv-234")).toEqual(result.execution);
    expect(result.execution[0].canDecide).toBe(false);
  });

  it("distinguishes completed coordination from an unpaid refund", () => {
    const row = decisionIndex({ ...snapshot, items: [initial] }, "owner").pending[0];
    expect(decisionReceipt({ ...row, escalation: true }, "approved", "executed")).toContain("coordination recorded");
    expect(decisionReceipt({ ...row, type: "refund_exception" }, "approved", "awaiting_execution")).toContain("Refund pending");
  });
});
