import { describe, expect, it } from "vitest";
import type { PromoCode } from "@/lib/promo-codes";
import type { RatePlan } from "@/lib/rate-plans";
import type { StayRule } from "@/lib/stay-rules";
import { estimateStay, exampleDiscount, sampleStay } from "./stay-estimate";

const today = "2026-12-28";
const room = { id: "king", name: "Deluxe King", base_rate: 4800, active: true };
const base = { id: "example", status: "pending", created_at: today, reason: "New Year", decision_reason: null, room_type_ids: ["king"] } as const;
const promo: PromoCode = { ...base, room_type_ids: ["king"], code: "RESET15", discount_type: "percent", discount_value: 15, book_from: today, book_to: "2026-12-31",
  stay_from: "2026-12-29", stay_to: "2027-01-01", min_nights: 2, min_room_amount: null, max_uses: 40, uses: 0, max_uses_per_guest: 1, discount_given: 0 };
const rule: StayRule = { ...base, room_type_ids: ["king"], kind: "min_stay", start_date: "2026-12-29", end_date: "2027-01-01", days_of_week: 127, min_nights: 3 };
const plan: RatePlan = { id: "holiday", room_type_id: room.id, name: "New Year", status: "active", nightly_rate: 5800, start_date: "2026-12-31", end_date: "2027-01-01", days_of_week: 127 };
const sample = sampleStay(promo, today);

describe("staff stay estimate", () => {
  it("compares pending and active values, including centavo rounding", () => {
    expect(estimateStay(promo, room, today, sample, [], [], false)).toMatchObject({ gross: 9600, applied: 0 });
    expect(estimateStay(promo, room, today, sample, [], [], true)).toMatchObject({ gross: 9600, applied: 1440, total: 8160 });
    expect(exampleDiscount({ discount_type: "percent", discount_value: "12.50" }, 122.04)).toBe(15.26);
  });
  it("includes the last stay night, excludes checkout, ignores pending rate plans", () => {
    const stay = { ...sample, checkIn: "2026-12-31", checkOut: "2027-01-02" };
    expect(estimateStay(promo, room, today, stay, [], [plan], true)).toMatchObject({ total: 9860 });
    expect(estimateStay(promo, room, today, stay, [], [{ ...plan, status: "pending" }], true)).toMatchObject({ total: 8160 });
    expect(estimateStay(promo, room, today, { ...stay, checkOut: "2027-01-03" }, [], [plan], true)).toMatchObject({ applied: 0 });
  });
  it("honors booking windows, room restrictions, total and account limits and minimums", () => {
    for (const change of [{ max_uses: 1, uses: 1 }, { min_room_amount: 10000 }, { room_type_ids: ["twin"] }, { min_nights: 3 },
      { status: "retired" as const }, { book_from: "2026-12-30" }, { discount_type: "fixed" as const, discount_value: 9600 }]) {
      expect(estimateStay({ ...promo, ...change }, room, today, sample, [], [], true)).toMatchObject({ applied: 0 });
    }
    expect(estimateStay(promo, room, today, { ...sample, previousUses: 1 }, [], [], true)).toMatchObject({ applied: 0 });
    expect(estimateStay({ ...promo, discount_type: "fixed", discount_value: 1000 }, room, today, sample, [], [], true)).toMatchObject({ applied: 1000 });
  });
  it("uses the strictest active arrival rule, with an optional proposal", () => {
    expect(estimateStay(rule, room, today, sample, [rule], [], false)).toMatchObject({ blocked: false });
    expect(estimateStay(rule, room, today, sample, [rule], [], true)).toMatchObject({ blocked: true });
    const closed: StayRule = { ...rule, kind: "closed_to_arrival", status: "active", min_nights: null };
    expect(estimateStay(rule, room, today, sample, [closed], [], true)).toMatchObject({ blocked: true, reason: expect.stringContaining("No check-in") });
    expect(estimateStay(promo, room, today, sample, [closed], [], true)).toMatchObject({ blocked: true, applied: 0 });
    expect(estimateStay(promo, room, today, sample, [{ ...closed, start_date: "2026-12-30" }], [], true)).toMatchObject({ blocked: false, applied: 1440 });
    expect(sampleStay({ ...rule, days_of_week: 8 }, today).checkIn).toBe("2026-12-31");
  });
  it("withholds stale or invalid estimates", () => {
    for (const date of ["", "2026-12-28", "2099-01-01"]) {
      expect(estimateStay(promo, room, today, { ...sample, checkOut: date }, [], [], true)).toHaveProperty("error");
    }
    expect(estimateStay(promo, { ...room, active: false }, today, sample, [], [], true)).toHaveProperty("error");
  });
});
