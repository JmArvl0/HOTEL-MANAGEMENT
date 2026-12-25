import { expect, it } from "vitest";
import { movePeriod, periodDays, previousPeriod, reportPresets, spanPeriod } from "./report-filter-period";

const last = "2026-12-24";
it("offers completed periods within the 90-day limit", () => {
  const presets = Object.fromEntries(reportPresets(last).map(item => [item.label, item.period]));
  expect(presets["Last 7 days"]).toEqual({ from: "2026-12-18", through: last });
  expect(presets["Last month"]).toEqual({ from: "2026-11-01", through: "2026-11-30" });
  expect(Math.max(...Object.values(presets).map(periodDays))).toBe(90);
  expect(Object.values(presets).every(item => item.through <= last)).toBe(true);
});
it("orders two picked days and stops at the limit and the last completed day", () => {
  expect(spanPeriod("2026-12-12", "2026-12-05", last)).toEqual({ from: "2026-12-05", through: "2026-12-12" });
  expect(spanPeriod("2026-08-10", "2026-12-20", last)).toEqual({ from: "2026-08-10", through: "2026-11-07", limited: true });
  expect(spanPeriod("2026-12-20", "2026-12-30", last)).toEqual({ from: "2026-12-20", through: last });
});
it("moves the whole period and names the one before it", () => {
  const period = { from: "2026-12-05", through: "2026-12-12" };
  expect(movePeriod(period, -1, last)).toEqual({ from: "2026-11-27", through: "2026-12-04" });
  expect(movePeriod(period, 1, "2026-12-14")).toEqual({ from: "2026-12-07", through: "2026-12-14" });
  expect(previousPeriod(period)).toEqual({ from: "2026-11-27", through: "2026-12-04" });
});
