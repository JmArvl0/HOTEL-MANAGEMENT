import { describe, expect, it } from "vitest";
import { forecastInventory, guestsOnNight } from "@/lib/analytics/inventory";
import { shiftDate, type InventoryItemLike, type InventoryMovementLike, type ReservationLike } from "@/lib/analytics/types";
import { guestSentence } from "@/components/manager/predictive-insights-panel";

const TODAY = "2026-09-08";
const item: InventoryItemLike = { id: "soap", name: "Soap bars", category: "toiletries", quantity: 30, reorder_point: 10, unit: "pcs" };
const historyDays = Array.from({ length: 8 }, (_, i) => shiftDate(TODAY, -1 - i));
// Two soap bars a day for 8 days, while 2 guests stayed every night (16 guest-nights).
const movements: InventoryMovementLike[] = historyDays.map((day, i) => ({ id: `m${i}`, item_id: "soap", quantity: 2, direction: "consumption", created_at: `${day}T09:00:00Z` }));
const stay = (id: string, check_in: string, check_out: string, guests: number, status = "checked_out"): ReservationLike =>
  ({ id, status, check_in, check_out, guests, created_at: "2026-08-01T00:00:00Z" });
const past = [stay("p1", shiftDate(TODAY, -8), TODAY, 2)];

describe("supply forecast tied to guests", () => {
  it("counts guests per night, a missing party size as one", () => {
    const stays = [stay("a", TODAY, shiftDate(TODAY, 2), 3, "confirmed"), { ...stay("b", TODAY, shiftDate(TODAY, 1), 0, "checked_in"), guests: undefined }];
    expect(guestsOnNight(stays, TODAY, false)).toBe(4);
    expect(guestsOnNight(stays, shiftDate(TODAY, 1), false)).toBe(3);
  });

  it("forecasts more use when more guests are booked than usual", () => {
    // 6 guests a night for the next 3 nights = 18 guest-nights × 1 bar each.
    const busy = [...past, stay("f1", TODAY, shiftDate(TODAY, 3), 6, "confirmed")];
    const forecast = forecastInventory({ items: [item], movements, today: TODAY, reservations: busy });
    expect(forecast.items[0]).toMatchObject({ basis: "guests", perGuestNight: 1, predictedConsumption: 18, dailyExpected: 6 });
    expect(forecast.guests).toEqual({ upcoming: [{ date: TODAY, guests: 6 }, { date: shiftDate(TODAY, 1), guests: 6 }, { date: shiftDate(TODAY, 2), guests: 6 }], usualPerNight: 2 });
    // The plain daily average would have said 6.
    expect(forecastInventory({ items: [item], movements, today: TODAY }).items[0]).toMatchObject({ basis: "flat", predictedConsumption: 6 });
  });

  it("forecasts no use when nobody is booked", () => {
    const forecast = forecastInventory({ items: [item], movements, today: TODAY, reservations: past });
    expect(forecast.items[0]).toMatchObject({ basis: "guests", predictedConsumption: 0, projectedShortage: 0 });
  });

  it("keeps the daily average when the recorded days had too few guests to learn from", () => {
    const thin = [stay("p1", shiftDate(TODAY, -3), TODAY, 1)];
    const forecast = forecastInventory({ items: [item], movements, today: TODAY, reservations: [...thin, stay("f1", TODAY, shiftDate(TODAY, 3), 6, "confirmed")] });
    expect(forecast.items[0]).toMatchObject({ basis: "flat", predictedConsumption: 6 });
    expect(forecast.notes.join(" ")).toContain("fewer than 10 guest-nights");
  });

  it("shows guest-night figures and limits per-guest quantities to guest-based estimates", () => {
    const guests = { upcoming: [{ date: TODAY, guests: 6 }, { date: "b", guests: 6 }, { date: "c", guests: 6 }], usualPerNight: 2 };
    expect(guestSentence(guests, { basis: "guests", perGuestNight: 1, unit: "pcs", predictedConsumption: 18 }))
      .toBe("18 booked guest-nights · Usual average 2 guests/night · 1 pcs/guest-night");
    expect(guestSentence(guests, { basis: "flat", unit: "pcs", predictedConsumption: 6 }))
      .toBe("18 booked guest-nights · Usual average 2 guests/night");
  });
});
