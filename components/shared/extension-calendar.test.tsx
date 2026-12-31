// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ExtensionCalendar } from "./extension-calendar";

afterEach(cleanup);

const day = (date: string) => screen.getByRole("button", { name: new RegExp(date) }) as HTMLButtonElement;

describe("Extension calendar", () => {
  it("marks the current day and leap day, leaving unavailable days disabled across months", () => {
    const onChange = vi.fn();
    const { rerender } = render(<ExtensionCalendar current="2028-02-28" value="" maxNights={2} onChange={onChange}/>);
    expect(day("February 28, 2028, current checkout").disabled).toBe(true);
    expect(day("February 29, 2028").getAttribute("aria-pressed")).toBe("false");
    expect(day("March 2, 2028").disabled).toBe(true);
    fireEvent.click(day("March 1, 2028"));
    expect(onChange).toHaveBeenCalledWith("2028-03-01");
    rerender(<ExtensionCalendar current="2028-02-28" value="2028-03-01" maxNights={2} onChange={onChange}/>);
    expect(day("March 1, 2028, new checkout").getAttribute("aria-pressed")).toBe("true");
    expect(day("February 29, 2028, extra night").disabled).toBe(false);
    expect(day("Next month").disabled).toBe(true);
  });

  it("moves keyboard focus across the year boundary without choosing dates and follows the stepper", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<ExtensionCalendar current="2026-12-28" value="2026-12-31" onChange={onChange}/>);
    fireEvent.keyDown(day("December 31, 2026"), { key:"ArrowRight" });
    await waitFor(() => expect(document.activeElement).toBe(day("January 1, 2027")));
    expect(onChange).not.toHaveBeenCalled();
    rerender(<ExtensionCalendar current="2026-12-28" value="2028-01-01" onChange={onChange}/>);
    expect(day("January 1, 2028").disabled).toBe(false);
    expect(day("Next month").disabled).toBe(false);
  });

  it("allows review without edits or an unbounded monthly browser", () => {
    render(<ExtensionCalendar current="2026-12-31" value="2027-01-15"/>);
    expect(day("January 15, 2027").disabled).toBe(true);
    expect(day("Next month").disabled).toBe(true);
    fireEvent.click(day("Previous month"));
    expect(day("December 31, 2026").disabled).toBe(true);
    expect(day("Previous month").disabled).toBe(true);
  });
});
