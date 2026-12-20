import { describe, expect, it } from "vitest";
import { calculateDynamicRateRecommendations } from "./dynamic-pricing";
import { forecastOccupancy } from "./occupancy";
import { forecastRoomTypes, roomTypeOccupancy } from "./room-type-occupancy";

const today = "2026-12-19";
const rooms = [
  ...Array.from({ length: 4 }, (_, i) => ({ id: `d${i}`, number: `10${i}`, type: "Deluxe", status: "available" })),
  ...Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, number: `20${i}`, type: "Twin", status: "available" })),
];
const stay = (id: string, room_type: string) => ({ id, room_type, status: "confirmed", check_in: today, check_out: "2026-12-20", created_at: "2026-12-01T00:00:00Z" });
// Deluxe is sold out tonight; Twin is empty.
const reservations = ["a", "b", "c", "d"].map(id => stay(id, "Deluxe"));

describe("forecastRoomTypes", () => {
  it("counts booked rooms per type as facts when there is no pickup history", () => {
    const forecast = forecastOccupancy({ reservations, rooms, today, horizon: 2 });
    const nights = forecastRoomTypes({ forecast, reservations, rooms });
    expect(roomTypeOccupancy(nights, "Deluxe", today)).toEqual({ occupancy: 100, basis: "fact", rooms: 4, booked: 4 });
    expect(roomTypeOccupancy(nights, "Twin", today)).toEqual({ occupancy: 0, basis: "fact", rooms: 6, booked: 0 });
    expect(roomTypeOccupancy(nights, "Suite", today)).toBeNull();
  });

  it("shares the hotel's expected pickup by each type's share of rooms, capped at the type's rooms", () => {
    const forecast = forecastOccupancy({ reservations, rooms, today, horizon: 1 });
    forecast.days[0] = { ...forecast.days[0], pickupRooms: 5, predictedOccupancyPct: 90 };
    const nights = forecastRoomTypes({ forecast, reservations, rooms });
    const deluxe = nights.find(night => night.roomType === "Deluxe")!;
    const twin = nights.find(night => night.roomType === "Twin")!;
    expect(deluxe).toMatchObject({ basis: "prediction", expected: 4, expectedPct: 100 });
    expect(twin).toMatchObject({ basis: "prediction", expected: 3, expectedPct: 50 });
  });

  it("prices a sold-out type up and an empty type down on the same night", () => {
    const forecast = forecastOccupancy({ reservations, rooms, today, horizon: 1 });
    const roomTypeNights = forecastRoomTypes({ forecast, reservations, rooms });
    const [deluxe, twin] = calculateDynamicRateRecommendations({
      forecast, reservations, roomTypeNights, now: "2026-12-18T00:00:00Z",
      roomTypes: [{ id: "dx", name: "Deluxe", baseRate: 5000 }, { id: "tw", name: "Twin", baseRate: 3000 }],
    });
    expect(deluxe).toMatchObject({ occupancyScope: "room_type", projectedOccupancy: 100, demandTier: "high" });
    expect(deluxe.recommendedRate).toBeGreaterThan(5000);
    expect(deluxe.reasoning).toContain("for Deluxe (4 of 4 booked)");
    expect(twin).toMatchObject({ occupancyScope: "room_type", projectedOccupancy: 0, demandTier: "low" });
    expect(twin.recommendedRate).toBeLessThan(3000);
  });

  it("falls back to the hotel figure for a type with no rooms", () => {
    const forecast = forecastOccupancy({ reservations, rooms, today, horizon: 1 });
    const [suite] = calculateDynamicRateRecommendations({
      forecast, reservations, roomTypeNights: forecastRoomTypes({ forecast, reservations, rooms }), now: "2026-12-18T00:00:00Z",
      roomTypes: [{ id: "st", name: "Suite", baseRate: 9000 }],
    });
    expect(suite).toMatchObject({ occupancyScope: "hotel", projectedOccupancy: 40 });
    expect(suite.reasoning).toContain("for the whole hotel");
  });
});
