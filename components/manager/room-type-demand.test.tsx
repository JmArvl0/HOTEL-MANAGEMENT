// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { RoomTypeDemand } from "./predictive-pricing-panel";

afterEach(cleanup);

describe("Demand by room type", () => {
  it("shows one row per room type with the percent written in every cell", () => {
    render(<RoomTypeDemand nights={[
      { date: "2026-12-19", roomType: "Deluxe", rooms: 4, booked: 4, bookedPct: 100, basis: "fact" },
      { date: "2026-12-20", roomType: "Deluxe", rooms: 4, booked: 2, bookedPct: 50, expected: 3, expectedPct: 75, basis: "prediction" },
      { date: "2026-12-19", roomType: "Twin", rooms: 6, booked: 0, bookedPct: 0, basis: "fact" },
      { date: "2026-12-20", roomType: "Twin", rooms: 6, booked: 1, bookedPct: 17, basis: "fact" },
    ]} />);
    const table = screen.getByRole("region", { name: "Occupancy by room type and night" });
    const deluxe = within(table).getByRole("row", { name: /Deluxe/ });
    expect(deluxe.textContent).toContain("4 rooms");
    expect(deluxe.textContent).toContain("100%4 of 4");
    expect(deluxe.textContent).toContain("75%2 booked");
    expect(within(table).getByRole("row", { name: /Twin/ }).querySelector('[data-level="low"]')).toBeTruthy();
    expect(deluxe.querySelector('[data-level="high"]')).toBeTruthy();
  });
});
