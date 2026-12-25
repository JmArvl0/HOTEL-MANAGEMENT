// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ReportFilters } from "./report-controls";
import type { Snapshot } from "./report-display";

afterEach(cleanup);
const data = { calendarToday: "2026-12-25", choices: { types: ["Deluxe King"], sources: ["website"] } } as unknown as Snapshot;
const applied = { from: "2026-12-18", through: "2026-12-24", roomType: "", source: "" };
function setup() {
  const apply = vi.fn();
  render(<ReportFilters data={data} applied={applied} close={vi.fn()} apply={apply} />);
  return apply;
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

it("sets a range with two taps in either order", () => {
  const apply = setup();
  press(/December 12, 2026/);
  expect(screen.getByRole("status").textContent).toContain("tap the last day");
  press(/December 5, 2026/);
  fireEvent.click(screen.getByRole("button", { name: "Show 8 days" }));
  expect(apply).toHaveBeenCalledWith({ ...applied, from: "2026-12-05", through: "2026-12-12" });
});
it("moves one end by a day, the whole period, or to a quick period", () => {
  setup();
  press("From: one day earlier");
  expect(screen.getByRole("button", { name: "Show 8 days" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Through: one day later" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: /Later/ }) as HTMLButtonElement).disabled).toBe(true);
  press("Last month");
  expect(screen.getByRole("button", { name: "Show 30 days" })).toBeTruthy();
  press(/^Later/);
  press("Last 90 days");
  expect((screen.getByRole("button", { name: "From: one day earlier" }) as HTMLButtonElement).disabled).toBe(true);
});
it("never offers today or a later day", () => {
  setup();
  expect((screen.getByRole("button", { name: /December 25, 2026/ }) as HTMLButtonElement).disabled).toBe(true);
});
