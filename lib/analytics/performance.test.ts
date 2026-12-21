import { describe, expect, it } from "vitest";
import { businessPerformance, shiftMonths, sourceLabel, type PerformanceStay } from "./performance";

const TODAY = "2026-12-15";
let next = 0;
const stay = (check_in: string, check_out: string, extra: Partial<PerformanceStay> = {}): PerformanceStay => ({
  id: `R${++next}`, status: "checked_out", source: "Website", created_at: `${check_in}T02:00:00Z`, room_type: "Deluxe",
  check_in, check_out, nightly_rates: null, total: 0, ...extra,
});
const run = (stays: PerformanceStay[], earliest: string | null = "2025-01-01", rooms = 10) => businessPerformance({ stays, rooms, today: TODAY, earliest });

describe("businessPerformance", () => {
  it("measures tonight from the agreed nightly price, VAT and service charge included", () => {
    const result = run([
      stay("2026-12-15", "2026-12-16", { status: "checked_in", nightly_rates: [{ date: "2026-12-15", rate: 3000 }], total: 3000 }),
      stay("2026-12-14", "2026-12-16", { status: "checked_in", total: 5000 }),
      stay("2026-12-15", "2026-12-16", { status: "cancelled", total: 9000 }),
    ]);
    expect(result.tonight.current).toMatchObject({ roomsSold: 2, available: 10, occupancy: 20, revenue: 5500, adr: 2750, revpar: 550 });
  });

  it("compares with the same night last week, last month and last year", () => {
    const result = run([
      stay("2026-12-15", "2026-12-16", { status: "checked_in", total: 4000 }),
      stay("2026-12-08", "2026-12-09", { total: 2000 }),
      stay("2026-11-15", "2026-11-16", { total: 2000 }),
    ]);
    const [week, month, year] = result.tonight.previous;
    expect(week.totals).toMatchObject({ roomsSold: 1, revenue: 2000 });
    expect(month.totals).toMatchObject({ roomsSold: 1, revenue: 2000 });
    expect(year.totals).toMatchObject({ roomsSold: 0, revenue: 0, adr: null });
  });

  it("shows earlier periods as not enough history before the first booking", () => {
    const result = run([stay("2026-12-15", "2026-12-16", { status: "checked_in", total: 4000 })], "2026-12-01");
    expect(result.tonight.previous.map(item => item.totals)).toEqual([expect.objectContaining({ roomsSold: 0 }), null, null]);
    expect(result.monthToDate.previous.every(item => item.totals === null)).toBe(true);
    expect(result.periods[0].previousRevenue).toBeNull();
    expect(result.periods[0].losses.previous).toBeNull();
  });

  it("covers the month so far and the next 30 nights on the books", () => {
    const result = run([
      stay("2026-12-01", "2026-12-03", { total: 4000 }),
      stay("2026-12-20", "2026-12-22", { status: "confirmed", total: 6000 }),
      stay("2027-01-20", "2027-01-22", { status: "confirmed", total: 6000 }),
      stay("2026-12-21", "2026-12-22", { status: "pending", total: 6000 }),
    ]);
    expect(result.monthToDate.current).toMatchObject({ nights: 15, available: 150, roomsSold: 2, revenue: 4000 });
    expect(result.onTheBooks).toMatchObject({ from: TODAY, through: "2027-01-13", roomsSold: 2, revenue: 6000, adr: 3000 });
  });

  it("builds a revenue trend that ends last night against the period before", () => {
    const result = run([stay("2026-12-14", "2026-12-15", { total: 1500 }), stay("2026-11-14", "2026-11-15", { total: 500 })]);
    const month = result.periods.find(period => period.days === 30)!;
    expect(month.trend).toHaveLength(30);
    expect(month.trend.at(-1)).toMatchObject({ date: "2026-12-14", revenue: 1500, previousDate: "2026-11-14", previous: 500 });
    expect(month.revenue).toBe(1500);
    expect(month.previousRevenue).toBe(500);
  });

  it("splits bookings made in the period by source, leaving out cancelled ones", () => {
    const made = (source: string | null, total: number, status = "confirmed") => stay("2027-01-05", "2027-01-06", { source, total, status, created_at: "2026-12-10T03:00:00Z" });
    const result = run([made("Website", 3000), made("Website", 1000), made("Walk-In", 2000), made(null, 2000), made("Phone", 5000, "cancelled")]);
    expect(result.periods[0].sourceBookings).toBe(4);
    expect(result.periods[0].sources).toEqual([
      { source: "Website", bookings: 2, revenue: 4000, share: 50 },
      { source: "Not recorded", bookings: 1, revenue: 2000, share: 25 },
      { source: "Walk-in", bookings: 1, revenue: 2000, share: 25 },
    ]);
  });

  it("counts cancellations and no-shows among bookings due to arrive", () => {
    const due = (check_in: string, status: string) => stay(check_in, "2026-12-30", { status });
    const result = run([due("2026-12-01", "cancelled"), due("2026-12-02", "no_show"), due("2026-12-03", "checked_out"), due("2026-12-04", "checked_out"), due("2026-11-01", "cancelled"), due("2026-12-05", "pending")]);
    expect(result.periods[0].losses).toEqual({ current: { bookings: 4, cancelled: 1, noShow: 1 }, previous: { bookings: 1, cancelled: 1, noShow: 0 } });
  });

  it("leaves nights before coverage blank and preserves a measured zero", () => {
    const period = run([stay("2026-11-10", "2026-11-11", { total: 3200 })], "2026-11-10").periods[0];
    expect(period.previousRevenue).toBeNull();
    expect(period.trend[0].previous).toBeNull();
    expect(period.trend.find(p => p.previousDate === "2026-11-10")?.previous).toBe(3200);
    expect(period.trend.at(-1)).toMatchObject({ revenue: 0, previous: 0 });
    const empty = run([], null).periods[0];
    expect(empty.revenue).toBeNull();
    expect(empty.trend.every(p => p.revenue === null && p.previous === null)).toBe(true);
  });

  it("counts stays that had no price per night", () => {
    expect(run([stay("2026-12-10", "2026-12-12", { total: 2000 })]).withoutNightlyPrice).toBe(1);
  });
});

describe("helpers", () => {
  it("keeps the day in range when shifting months", () => {
    expect(shiftMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(shiftMonths("2026-12-15", -12)).toBe("2025-12-15");
  });
  it("labels sources plainly", () => {
    expect(sourceLabel("Walk-In")).toBe("Walk-in");
    expect(sourceLabel(" ")).toBe("Not recorded");
    expect(sourceLabel("Agoda")).toBe("Agoda");
  });
});
