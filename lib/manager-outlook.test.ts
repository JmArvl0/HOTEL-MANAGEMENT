import { describe, expect, it } from "vitest";
import { forecastHousekeeping } from "@/lib/analytics/housekeeping";
import { forecastOccupancy } from "@/lib/analytics/occupancy";
import { buildManagerOutlook, cleaningCover, shiftHoursOn } from "@/lib/manager-outlook";

const today = "2026-12-19";
const rooms = Array.from({ length: 10 }, (_, index) => ({ id: `r${index}`, number: String(101 + index), status: "available" }));
const stay = (id: string, check_in: string, check_out: string) => ({ id, status: "confirmed", check_in, check_out, created_at: "2026-12-01T00:00:00Z" });

describe("shiftHoursOn", () => {
  it("counts only the part of a shift inside the Manila hotel day", () => {
    // 20:00 to 04:00 Manila: 4 hours on the 19th, 4 on the 20th.
    const shift = { staff_user_id: "h1", starts_at: "2026-12-19T12:00:00Z", ends_at: "2026-12-19T20:00:00Z" };
    expect(shiftHoursOn(shift, "2026-12-19")).toBe(4);
    expect(shiftHoursOn(shift, "2026-12-20")).toBe(4);
    expect(shiftHoursOn(shift, "2026-12-21")).toBe(0);
  });
});

describe("cleaningCover", () => {
  it("never guesses when hours or shifts are missing", () => {
    expect(cleaningCover(0, null, 0)).toBe("quiet");
    expect(cleaningCover(4, 3, 0)).toBe("no_staff");
    expect(cleaningCover(4, null, 8)).toBe("unknown");
  });
  it("compares expected cleaning hours with scheduled hours", () => {
    expect(cleaningCover(4, 4, 8)).toBe("covered");
    expect(cleaningCover(4, 7, 8)).toBe("tight");
    expect(cleaningCover(4, 9, 8)).toBe("short");
  });
});

describe("buildManagerOutlook", () => {
  const reservations = [stay("a", "2026-12-19", "2026-12-21"), stay("b", "2026-12-20", "2026-12-22"), stay("c", "2026-12-24", "2026-12-26")];
  const occupancy = forecastOccupancy({ reservations, rooms, today, horizon: 7 });
  const housekeeping = forecastHousekeeping({ reservations, tasks: [], today, horizon: 7 });

  it("shows 7 nights of booked occupancy and no forecast line without history", () => {
    const outlook = buildManagerOutlook({ today, occupancy, housekeeping, roster: [], reviews: [], recentRatings: [] });
    expect(outlook.nights).toHaveLength(7);
    expect(outlook.nights.map(night => night.booked)).toEqual([1, 2, 1, 0, 0, 1, 1]);
    expect(outlook.nights[1]).toMatchObject({ bookedPct: 20, predictedPct: null, rooms: 10 });
    expect(outlook.forecastReady).toBe(false);
  });

  it("adds rostered housekeeping hours per day and says when there are no shifts", () => {
    const none = buildManagerOutlook({ today, occupancy, housekeeping, roster: [], reviews: [], recentRatings: [] });
    expect(none.cleaningNote).toMatch(/No housekeeping shifts/);
    const roster = [
      { staff_user_id: "h1", starts_at: "2026-12-19T00:00:00Z", ends_at: "2026-12-19T08:00:00Z" },
      { staff_user_id: "h2", starts_at: "2026-12-19T00:00:00Z", ends_at: "2026-12-19T04:00:00Z" },
    ];
    const outlook = buildManagerOutlook({ today, occupancy, housekeeping, roster, reviews: [], recentRatings: [] });
    expect(outlook.cleaning[0]).toMatchObject({ date: today, staffHours: 12, staff: 2 });
    expect(outlook.cleaning[1]).toMatchObject({ staffHours: 0, staff: 0 });
    // No timed cleanings yet, so hours stay unknown rather than invented.
    expect(outlook.cleaning.every(day => day.hours === null)).toBe(true);
  });

  it("masks reviewer names and averages recent ratings", () => {
    const outlook = buildManagerOutlook({
      today, occupancy, housekeeping, roster: [], recentRatings: [5, 4, 2],
      reviews: [{ id: "v1", rating: 2, comment: "Aircon was loud all night.", created_at: "2026-12-18T02:00:00Z", guest_name: "Maria Clara Santos", room_type: "Deluxe" }],
    });
    expect(outlook.reviews.items[0]).toMatchObject({ guestName: "Maria S.", roomType: "Deluxe", rating: 2 });
    expect(outlook.reviews).toMatchObject({ average: 3.7, count: 3, days: 30 });
  });
});
