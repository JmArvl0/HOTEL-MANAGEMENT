import { describe, expect, it } from "vitest";
import { nightsPosted, toRoomNights } from "@/lib/room-nights";

describe("room nights", () => {
  it("reads stored amounts as numbers in date order", () => {
    expect(toRoomNights([{ business_date: "2027-01-06", amount: "1500.00" }, { business_date: "2027-01-05", amount: 1232 }]))
      .toEqual([{ date: "2027-01-05", amount: 1232 }, { date: "2027-01-06", amount: 1500 }]);
  });
  it("counts posted nights against the booked nights", () => {
    expect(nightsPosted(2, "2027-01-05", "2027-01-09")).toBe("2 of 4 nights posted");
    expect(nightsPosted(1, "2027-01-05", "2027-01-06")).toBe("1 of 1 night posted");
  });
  it("never shows more posted than booked after a stay is shortened", () => {
    expect(nightsPosted(3, "2027-01-05", "2027-01-07")).toBe("3 of 3 nights posted");
  });
});
