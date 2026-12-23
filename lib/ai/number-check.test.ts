import { describe, expect, it } from "vitest";
import { unsupportedNumbers } from "./number-check";

const source = JSON.stringify({ date: "2026-12-26", occupancy: 72.5, revenue: 1234567.89, change: -8.3, rooms: 36 });

describe("unsupportedNumbers", () => {
  it("accepts numbers from the records, with separators, rounding and dates", () => {
    expect(unsupportedNumbers("On December 26, 2026, occupancy is 72.5% (about 73%). Revenue is ₱1,234,568, or ₱1.2 million, across 36 rooms, down 8.3%.", source)).toEqual([]);
  });

  it("names each number the records do not hold, once", () => {
    expect(unsupportedNumbers("Expect 95% occupancy. Yes, 95% and 40 rooms, 36, too.", source)).toEqual(["95", "40"]);
    expect(unsupportedNumbers("Revenue is ₱1.3M", source)).toEqual(["1.3M"]);
  });

  it("does not let a precise claim pass because a rounder number exists", () => {
    expect(unsupportedNumbers("36.4 rooms", source)).toEqual(["36.4"]);
  });
});
