import { expect, it } from "vitest";
import type { Drawer, RefundTrack } from "@/lib/cash-review";
import type { Folio } from "@/lib/folios";
import { answersFor, buildMoney, extraPaid, methodName, withFinance, type MoneySource } from "@/lib/owner-money";

const handoff = { id: "H-1", kind: "refund_request", source_id: "F-1", business_date: "2026-12-20", amount_centavos: 640050, payload: { reservationId: "R-1" }, status: "ready_for_finance", finance_reference: null, decision_note: null, created_at: "2026-12-19T17:00:00Z" };
const payment = { id: "P-1", reservation_id: "R-1", cash_shift_id: null, purpose: "reservation_deposit", method: "gateway_xendit", reference: null, amount: "4500.00", status: "expired", verified_at: null, created_at: "2026-12-22T01:00:00Z", gateway_checkout_amount: "4600.10", gateway_reference_id: null };
const empty: MoneySource = { handoffs: [], audits: [], reviews: [], payments: [], stays: [{ id: "R-1", confirmation_number: "HV-1", guest_name: "Ana Reyes" }], shifts: [], staff: [{ id: "u-1", name: "Carla" }], checks: [], documents: [] };
const refund: RefundTrack = { id: "F-1", guest: "Ana Reyes", booking: "HV-1", amount: 6400.5, stage: "sent", at: "2026-12-20T01:00:00Z", reason: "Cancelled", exception: false, reference: "", note: "", recent: true };
const build = (source: Partial<MoneySource>, drawers: Drawer[] = [], refunds: RefundTrack[] = []) => buildMoney({ ...empty, ...source }, drawers, refunds, "2026-12-23", "Asia/Manila");

it("reads a refund with Finance in centavos and counts waiting days in hotel time", () => {
  expect(build({ handoffs: [handoff] }, [], [refund]).records[0]).toMatchObject({ who: "Ana Reyes", amount: 6400.5, state: "sent", wait: 3, about: "Cancelled" });
});
it("puts the refund that waited longest first", () => {
  const later = { ...handoff, id: "H-2", source_id: "F-2", created_at: "2026-12-22T01:00:00Z" };
  expect(build({ handoffs: [later, handoff] }).records.map(record => record.id)).toEqual(["H-1", "H-2"]);
});
it("offers only the answers Finance can still give", () => {
  const record = (kind: string, status: string) => build({ handoffs: [{ ...handoff, kind, status }] }).records[0];
  expect(answersFor(record("refund_request", "ready_for_finance"))).toEqual(["accepted", "paid", "rejected"]);
  expect(answersFor(record("refund_request", "accepted"))).toEqual(["paid", "rejected"]);
  expect(answersFor(record("cash_shift", "ready_for_finance"))).toEqual(["accepted", "rejected"]);
  for (const status of ["paid", "rejected"]) expect(answersFor(record("refund_request", status)), status).toEqual([]);
  expect(withFinance(record("refund_request", "rejected"))).toBe(false);
});
it("treats a refund the hotel already paid as paid", () => {
  expect(build({ handoffs: [handoff] }, [], [{ ...refund, stage: "paid" }]).records[0].state).toBe("paid");
});
it("lists a refund that has no Finance record", () => {
  expect(build({}, [], [{ ...refund, stage: "unsent" }]).unsent).toHaveLength(1);
  expect(build({ handoffs: [handoff] }, [], [refund]).unsent).toHaveLength(0);
});
it("keeps a figure that was never saved apart from zero", () => {
  const { days } = build({ audits: [{ business_date: "2026-12-20", snapshot: { received: 0, refunds: "1200.50", roomAccrual: null } }, { business_date: "2026-12-21", snapshot: null }] });
  expect(days).toEqual([{ date: "2026-12-21", received: null, refunded: null, rooms: null }, { date: "2026-12-20", received: 0, refunded: 1200.5, rooms: null }]);
});
it("uses the checkout amount for an online check and refuses a check without its payment", () => {
  const review = { payment_id: "P-1", reason: "capture_after_release", opened_at: "2026-12-22T02:00:00Z" };
  expect(build({ reviews: [review], payments: [payment] }).online[0]).toMatchObject({ late: true, guest: "Ana Reyes", amount: 4600.1, needsSession: true });
  expect(() => build({ reviews: [review] })).toThrow();
  expect(() => build({ handoffs: [{ ...handoff, status: "new" }] })).toThrow();
});
it("adds up an open drawer without counting unsettled payments", () => {
  const cash = { ...payment, cash_shift_id: "S-1", method: "cash", status: "paid" };
  const { openDrawers } = build({ shifts: [{ id: "S-1", staff_user_id: "u-1", opening_amount: 5000, opened_at: "2026-12-23T01:00:00Z" }], payments: [{ ...cash, amount: 0.1 }, { ...cash, id: "P-2", amount: 0.2 }, { ...cash, id: "P-3", purpose: "refund", amount: 100 }, { ...cash, id: "P-4", status: "rejected", amount: 999 }] });
  expect(openDrawers).toEqual([{ id: "S-1", who: "Carla", openedAt: "2026-12-23T01:00:00Z", opening: 5000, received: 0.3, refunded: 100 }]);
});
it("does not show guest credit twice while its refund is on the way", () => {
  const folio = { id: "I-1", reservationId: "R-1", credit: 6400.5 } as Folio, { records } = build({ handoffs: [handoff] }, [], [refund]);
  expect(extraPaid([folio], records)).toEqual([]);
  expect(extraPaid([{ ...folio, credit: 7000 }], records)).toHaveLength(1);
  expect(extraPaid([folio], [])).toHaveLength(1);
});
it("names payment methods in plain words", () => { expect([methodName("gateway_xendit"), methodName("bank_transfer"), methodName("")]).toEqual(["Xendit", "Bank transfer", "Method not saved"]); });

it("keeps earlier paid refunds without handoffs in the ledger only once", () => {
  const paid = { ...refund, stage: "paid" as const, updatedAt: "2026-12-21T05:00:00Z" };
  expect(build({}, [], [paid]).priorRefunds).toEqual([paid]);
  const result = build({ handoffs: [handoff] }, [], [paid]);
  expect(result.priorRefunds).toEqual([]);
  expect(result.records[0]).toMatchObject({ state: "paid", updatedAt: paid.updatedAt, booking: paid.booking });
});
