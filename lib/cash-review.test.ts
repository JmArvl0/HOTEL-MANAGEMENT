import { expect, it } from "vitest";
import { buildCashReview, drawerTone, drawerWord, needsReason, type CashReviewSource } from "@/lib/cash-review";

const shift = (id: string, more: Partial<CashReviewSource["shifts"][number]> = {}) => ({ id, staff_user_id: "u", opening_amount: "5000.00", status: "closed", opened_at: "2026-12-21T22:00:00Z", closed_at: "2026-12-22T06:10:00Z", expected_cash: "22250.10", actual_cash: "21900.10", variance: "-350.00", close_notes: null, reconciled_by: null, reconciliation_notes: null, ...more });
const refund = (id: string, status = "pending", more: Partial<CashReviewSource["refunds"][number]> = {}) => ({ id, reservation_id: "R-1", reason: "Cancelled", eligible_amount: 100, exception_approval_id: null, status, processed_at: null, reference: null, created_at: "2026-12-20T01:00:00Z", ...more });
const handoff = (source_id: string, status: string) => ({ source_id, status, finance_reference: null, decision_note: null, decided_at: null, created_at: "2026-12-20T01:00:00Z" });
const build = (more: Partial<CashReviewSource>) => buildCashReview({ shifts: [], payments: [], loose: [], refunds: [], handoffs: [], stays: [{ id: "R-1", confirmation_number: "HV-1", guest_name: "Ana" }], staff: [{ id: "u", name: "Carla" }], ...more }, "2026-12-22", "Asia/Manila");

it("explains the expected cash and never hides a gap", () => {
  const payments = [{ id: "1", cash_shift_id: "a", purpose: "deposit", amount: "18450.10" }, { id: "2", cash_shift_id: "a", purpose: "refund", amount: 1200 }];
  expect(build({ shifts: [shift("a")], payments }).drawers[0]).toMatchObject({ who: "Carla", received: 18450.1, refunded: 1200, other: 0, expected: 22250.1, counted: 21900.1, difference: -350 });
  expect(build({ shifts: [shift("a")], payments: payments.slice(0, 1) }).drawers[0].other).toBe(-1200);
});
it("puts the biggest open difference first and reviewed drawers last", () => {
  const { drawers } = build({ shifts: [shift("exact", { variance: 0 }), shift("done", { status: "reconciled", variance: -900 }), shift("over", { variance: 500 }), shift("short"), shift("lost", { variance: null, actual_cash: null })] });
  expect(drawers.map(drawer => drawer.id)).toEqual(["lost", "over", "short", "exact", "done"]);
  expect(drawers.map(drawerWord)).toEqual(["No count", "Over", "Short", "Exact", "Short"]);
  expect(drawers.map(drawerTone)).toEqual(["bad", "bad", "bad", "warn", "ok"]);
  expect(drawers.map(needsReason)).toEqual([true, true, true, false, true]);
});
it("groups drawers by the hotel day they closed", () => {
  const { drawers } = build({ shifts: [shift("today", { closed_at: "2026-12-21T16:30:00Z" }), shift("yesterday", { closed_at: "2026-12-21T15:30:00Z" }), shift("old", { closed_at: "2026-11-01T00:00:00Z" })] });
  expect(Object.fromEntries(drawers.map(drawer => [drawer.id, [drawer.day, drawer.recent]]))).toEqual({ today: ["today", true], yesterday: ["yesterday", true], old: ["earlier", false] });
});
it("follows each refund by its true step", () => {
  const { refunds } = build({ refunds: [refund("paid", "processed", { processed_at: "2026-12-21T01:00:00Z" }), refund("sent"), refund("accepted"), refund("rejected"), refund("failed", "failed"), refund("unsent"), refund("gone", "cancelled"), refund("zero", "pending", { eligible_amount: 0 })],
    handoffs: [handoff("paid", "accepted"), handoff("sent", "ready_for_finance"), handoff("accepted", "accepted"), handoff("rejected", "rejected")] });
  expect(Object.fromEntries(refunds.map(row => [row.id, row.stage]))).toEqual({ paid: "paid", sent: "sent", accepted: "accepted", rejected: "back", failed: "back", unsent: "unsent" });
  expect(refunds[0]).toMatchObject({ stage: "back", guest: "Ana", booking: "HV-1" });
});
it("puts cash that still needs a note first", () => {
  const row = (id: string, review: CashReviewSource["loose"][number]["cash_exception_reviews"]) => ({ id, reservation_id: "R-1", purpose: "deposit", amount: 800, reference: "X", created_at: "2026-10-09T01:00:00Z", cash_exception_reviews: review });
  const { loose } = build({ loose: [row("noted", { note: "Found", version: 2 }), row("open", null), row("list", [{ note: "Also", version: 1 }])] });
  expect(loose.map(cash => [cash.id, cash.version])).toEqual([["open", 0], ["noted", 2], ["list", 1]]);
});
