// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StayCalendar } from "./stay-calendar";

const night = (date: string, extra = {}) => ({ date, available: 3, from: 4000, ...extra });
// Jan 20 closed to arrival, Jan 21 needs 3 nights, Jan 28 sold out.
const nights = Array.from({ length: 22 }, (_, i) => night(`2027-01-${i + 10}`,
  i === 10 ? { closed: true } : i === 11 ? { minNights: 3 } : i === 18 ? { available: 0, from: null } : {}));
const pick = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
let change: ReturnType<typeof vi.fn<(start: string, end: string) => void>>;
beforeEach(async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ nights })));
  change = vi.fn();
  render(<StayCalendar checkIn="" checkOut="" today="2027-01-10" onChange={change} guests={2} />);
  pick(/Choose stay dates/);
  await screen.findByRole("button", { name: /January 20, 2027, no check-in this day/ });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("stay rules in the calendar", () => {
  it("keeps a closed date focusable but not selectable, with a reason", () => {
    const closed = screen.getByRole("button", { name: /January 20, 2027/ }) as HTMLButtonElement;
    expect(closed.disabled).toBe(false);
    expect(closed.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(closed.getAttribute("aria-describedby")!)?.textContent).toContain("No check-in on these days. You can stay through them.");
    fireEvent.click(closed);
    expect(screen.getByRole("status").textContent).toBe("Choose your check-in date");
  });
  it("allows a stay through, and a check-out on, a closed date", () => {
    pick(/January 19, 2027/);
    expect(screen.getByRole("button", { name: /January 20, 2027/ }).getAttribute("aria-disabled")).toBeNull();
    pick(/January 20, 2027/);
    expect(change).toHaveBeenCalledWith("2027-01-19", "2027-01-20");
  });
  it("states the minimum and blocks check-out dates that are too early", async () => {
    expect(screen.getByRole("button", { name: /January 21, 2027.*minimum 3 nights/ })).toBeTruthy();
    pick(/January 21, 2027/);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Choose your check-out date. Minimum 3 nights"));
    pick(/January 23, 2027, too early, minimum 3 nights/);
    expect(change).not.toHaveBeenCalled();
    pick(/January 24, 2027/);
    expect(change).toHaveBeenCalledWith("2027-01-21", "2027-01-24");
  });
  it("keeps sold out and closed as different labels", () => {
    expect(screen.getByRole("button", { name: /January 28, 2027, sold out/ })).toBeTruthy();
  });
});
