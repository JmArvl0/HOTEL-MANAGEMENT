// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { shortPeso, StayMonth, type CalendarNight } from "./stay-calendar";

afterEach(cleanup);

const nights: Record<string, CalendarNight> = Object.fromEntries([
  ["2027-01-08", 3, 5800], ["2027-01-09", 0, null], ["2027-01-10", 2, 12800], ["2027-01-11", 2, 6400],
].map(([date, available, from]) => [date, { date: String(date), available: Number(available), from: from as number | null }]));

const month = (props: Partial<Parameters<typeof StayMonth>[0]> = {}) =>
  render(<StayMonth month="2027-01" onMonth={vi.fn()} min="2027-01-01" start="" end="" onPick={vi.fn()} nights={nights} {...props} />);

describe("stay calendar prices", () => {
  it("writes short prices", () => {
    expect([950, 5800, 12800, 10000].map(shortPeso)).toEqual(["₱950", "₱5.8k", "₱12.8k", "₱10k"]);
  });

  it("shows the lowest rate on free nights and marks sold-out nights", () => {
    month();
    expect(screen.getByRole("button", { name: /January 8, 2027, from ₱5,800 a night/ }).textContent).toBe("8₱5.8k");
    const full = screen.getByRole("button", { name: /January 9, 2027, sold out/ });
    expect(full.textContent).toBe("9Full");
    expect((full as HTMLButtonElement).disabled).toBe(false);
  });

  it("when choosing check-out, marks only dates past the first sold-out night", () => {
    month({ start: "2027-01-08", checkOutFrom: "2027-01-08" });
    expect(screen.getByRole("button", { name: /January 9, 2027$/ }).className).not.toContain("is-full");
    expect(screen.getByRole("button", { name: /January 10, 2027, a night before this is sold out/ }).className).toContain("is-full");
    expect(screen.queryByText("₱5.8k")).toBeNull();
  });

  it("stays a plain calendar without live nights", () => {
    month({ nights: undefined });
    expect(screen.getByRole("button", { name: "Friday, January 8, 2027" }).textContent).toBe("8");
  });
});
