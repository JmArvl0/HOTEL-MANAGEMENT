import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { displayTime } from "@/lib/hotel-policy";

it("shows the My Stay times the way guests read them", () => {
  expect([displayTime("15:00:00"), displayTime("12:00:00")].map(value => value.toUpperCase())).toEqual(["3:00 PM", "12:00 PM"]);
  const page = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
  expect(page).toContain("arrivalTime: displayTime(times.checkInTime), departureTime: displayTime(times.checkOutTime)");
});
