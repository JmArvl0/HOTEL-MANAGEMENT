import { expect, it } from "vitest";
import { GRAPHS } from "./graph";

it("puts this month beside the same days of the last one", () => {
  const data = { today: "2026-12-26", monthToDate: { current: { revenue: 252000 }, previous: [{ label: "Last month", totals: { revenue: 210500 } }, { label: "Last year", totals: null }] } };
  expect(GRAPHS.income.draw(data)).toMatchObject({ kind: "rows", points: [{ label: "This month so far", values: [252000], marks: ["₱252,000"] }, { label: "Last month", values: [210500] }], note: "Up to tonight, Dec 26, 2026." });
  expect(GRAPHS.income.draw({ ...data, monthToDate: { ...data.monthToDate, previous: [] } })!.note).toContain("no earlier month");
});

it("stacks what is expected on top of what is booked, and never draws a missing forecast as zero", () => {
  const graph = GRAPHS.occupancy.draw({ days: [{ date: "2026-12-26", knownOccupancyPct: 60, predictedOccupancyPct: 75 }, { date: "2026-12-27", knownOccupancyPct: 40 }] })!;
  expect(graph.max).toBe(100);
  expect(graph.points).toMatchObject([{ label: "Sat", values: [60, 15], marks: ["75%"], text: "60% booked, 75% expected" }, { values: [40, 0], marks: ["40%"], text: "40% booked, no forecast" }]);
  expect(graph.note).toContain("bookings only");
});

it("adds up the rooms to clean", () => {
  expect(GRAPHS.cleaning.draw({ days: [{ date: "2026-12-26", checkoutCleans: 3, stayoverServices: 9 }] })!.points[0]).toMatchObject({ name: "Sat, Dec 26", values: [3, 9], marks: ["12"], text: "3 after check-out, 9 during the stay" });
});

it("shows the supplies closest to running out, and leaves out the ones without a forecast", () => {
  const item = (name: string, currentStock: number, predictedConsumption: number | null) => ({ name, currentStock, predictedConsumption, unit: "pieces" });
  const items = [item("Soap", 500, 40), item("Unknown", 1, null), item("Bath towels", 20, 98.2), item("A", 90, 10), item("B", 91, 10), item("C", 92, 10), item("D", 93, 10)];
  const graph = GRAPHS.supplies.draw({ items })!;
  expect(graph.points.map(point => point.name)).toEqual(["Bath towels", "A", "B", "C", "D"]);
  expect(graph.points[0]).toMatchObject({ values: [20, 99], text: "20 pieces left, about 99 needed" });
  expect(graph.note).toBeTruthy();
  expect(GRAPHS.supplies.draw({ items: [item("Unknown", 1, null)] })).toBeNull();
});
