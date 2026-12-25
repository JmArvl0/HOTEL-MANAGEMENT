import { describe, expect, it } from "vitest";
import type { HousekeepingDayForecast } from "./housekeeping";
import type { InventoryRisk } from "./inventory";
import type { MaintenanceRisk } from "./maintenance";
import type { OccupancyDay } from "./occupancy";
import { shiftDate } from "./types";
import { buildWeekPlan, type WeekPlanInput } from "./week-plan";

const TODAY = "2026-12-21"; // Monday
const night = (lead: number, booked: number, expected?: number, more: Partial<OccupancyDay> = {}): OccupancyDay => ({
  date: shiftDate(TODAY, lead), totalRooms: 20, serviceableRooms: 20, roomsAvailableToSell: 20 - booked, overbookedRooms: 0, knownOccupied: booked, knownOccupancyPct: booked * 5,
  ...(expected !== undefined && { predictedOccupied: expected, predictedOccupancyPct: expected * 5 }), riskLevel: "low", dataQuality: "medium", basisObservations: 9, ...more,
} as OccupancyDay);
const supply = (name: string, riskBasis: InventoryRisk["riskBasis"], short = 0) => ({ itemId: name, name, unit: "pcs", currentStock: 10, predictedConsumption: 10 + short, projectedShortage: short, recommendedReorder: short, riskBasis }) as InventoryRisk;
const repair = (roomNumber: string, risk: MaintenanceRisk["risk"], openIncidents = 0) => ({ roomId: roomNumber, roomNumber, category: "air_conditioning", incidents90Days: 4, openIncidents, risk, suggestedAction: "Schedule a full inspection" }) as MaintenanceRisk;
const cleaning = (lead: number, checkoutCleans: number, workload: string) => ({ date: shiftDate(TODAY, lead), checkoutCleans, stayoverServices: 2, workload, estimatedLaborHours: 6.4 }) as HousekeepingDayForecast;
const plan = (more: Partial<WeekPlanInput> = {}) => buildWeekPlan({ today: TODAY, occupancy: { days: [] }, housekeeping: { days: [] }, inventory: { items: [] }, maintenance: { risks: [] }, reservations: [], previous: null, ...more });

describe("the steps", () => {
  it("puts trouble first, then follows the calendar", () => {
    const { steps } = plan({
      occupancy: { days: [night(0, 4, 5), night(5, 15, 18), night(2, 21, undefined, { overbookedRooms: 1 })] }, leads: true,
      housekeeping: { days: [cleaning(1, 3, "low"), cleaning(6, 12, "high")] },
      inventory: { items: [supply("Towels", "predicted-shortage", 12), supply("Soap", "current-low-stock")] },
      maintenance: { risks: [repair("203", "high"), repair("205", "high", 1), repair("101", "medium")] },
    });
    expect(steps.map(({ tone, title }) => `${tone}: ${title}`)).toEqual([
      "bad: Towels will run short", "bad: 1 booking too many", "watch: Quietest night of the week", "warn: 1 more supply is low",
      "warn: Room 205 keeps having the same problem", "warn: Most cleaning this week",
    ]);
    expect(steps[0].detail).toBe("10 pcs left, about 22 needed in the next 3 days. Order at least 12.");
    expect(steps.at(-1)!.detail).toBe("12 checkout cleans and 2 stayover cleans, about 6 hours of work. Plan more people that day.");
  });

  it("names a holiday, and says when a night has no estimate", () => {
    const events = [{ id: "e", name: "Christmas Day", type: "national_holiday" as const, startDate: "2026-12-25", endDate: "2026-12-25", confirmed: true, note: null }];
    expect(plan({ occupancy: { days: [night(3, 9)] }, events }).steps[0].detail).toBe("9 of 20 rooms booked. There is too little history for an estimate. Christmas Day is on or next to this night.");
  });

  it("suggests a rate check only to the people who plan rates", () => {
    const occupancy = { days: [night(0, 2, 3), night(1, 15, 16)] };
    expect(plan({ occupancy }).steps).toHaveLength(1);
    expect(plan({ occupancy, leads: true }).steps.map(step => step.view).sort()).toEqual(["occupancy", "rates"]);
  });

  it("tells staff who cannot order or plan people to tell the Manager", () => {
    const { steps } = plan({ inventory: { items: [supply("Towels", "predicted-shortage", 12), supply("Soap", "current-low-stock")] }, housekeeping: { days: [cleaning(6, 12, "high")] } });
    expect(steps.map(step => step.detail)).toEqual(["10 pcs left, about 22 needed in the next 3 days. Tell the Manager to order at least 12.", "Soap. Tell the Manager before the next busy night.", "12 checkout cleans and 2 stayover cleans, about 6 hours of work."]);
  });

  it("stays empty when nothing stands out, and looks only seven days ahead", () => {
    expect(plan({ occupancy: { days: [night(0, 0, 0), night(7, 20, 20)] }, housekeeping: { days: [cleaning(7, 20, "high")] } }).steps).toEqual([]);
  });
});

describe("what changed", () => {
  const stay = (id: string, created_at: string, status = "confirmed") => ({ id, status, check_in: "2026-12-26", check_out: "2026-12-27", created_at }) as WeekPlanInput["reservations"][number];
  const previous = { issuedAt: "2026-12-20T18:35:00Z", nights: { "2026-12-26": { booked: 12, expected: 70 }, "2026-12-22": { booked: 5, expected: 40 }, "2026-12-23": { booked: 5, expected: 40 } } };

  it("gives the change and the bookings behind it", () => {
    const reservations = [stay("a", "2026-12-21T01:00:00Z"), stay("b", "2026-12-21T02:00:00Z"), stay("c", "2026-12-21T03:00:00Z"), stay("old", "2026-12-01T03:00:00Z"), stay("gone", "2026-12-21T03:00:00Z", "cancelled")];
    const result = plan({ occupancy: { days: [night(5, 14, 17), night(1, 5, 8), night(2, 5, 10)] }, previous, reservations });
    expect(result.comparedWith).toBe(previous.issuedAt);
    expect(result.changes).toEqual([
      { date: "2026-12-26", title: "2 more rooms booked", detail: "14 booked, was 12. Expected 85%, was 70%. 3 new bookings, 1 cancelled or moved." },
      { date: "2026-12-23", title: "Expected 10 points higher", detail: "Expected 50%, was 40%. No booking changed. HAVEN learned from one more past night." },
    ]);
  });

  it("claims nothing without an earlier forecast", () => {
    expect(plan({ occupancy: { days: [night(5, 14, 17)] } })).toMatchObject({ changes: [], comparedWith: null });
  });
});
