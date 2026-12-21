// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HavenDatePickers } from "./haven-date-pickers";
import { BookingSearchForm } from "../booking/booking-search-form";

afterEach(cleanup);
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);

it("enhances a blank, dynamically added field, respects limits and step, and preserves required FormData", () => {
  const view = render(<HavenDatePickers />);
  view.rerender(<><HavenDatePickers /><form><label>From<input type="date" name="from" required
    min="2028-02-27" max="2028-02-29" step="2" data-today="2028-03-01" /></label></form></>);
  const input = field("From");
  fireEvent.click(input);
  expect(input.value).toBe("");
  expect(button(/February 28, 2028/).disabled).toBe(true);
  expect(button("Next month").disabled).toBe(true);
  expect(button(/March 1, 2028/).disabled).toBe(true);
  fireEvent.click(button("Yesterday"));
  expect(new FormData(input.form!).get("from")).toBe("2028-02-29");
  fireEvent.click(input);
  expect(button(/February 29, 2028/).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(button("Clear"));
  expect(input.validity.valueMissing).toBe(true);
});

it("updates a controlled field once and preserves manual editing and cancellation", () => {
  const change = vi.fn();
  function Controlled() {
    const [value, set] = useState("2026-12-07");
    return <input type="date" aria-label="Date" value={value} onChange={e => { set(e.target.value); change(); }} />;
  }
  render(<><HavenDatePickers /><Controlled /></>);
  const input = field("Date");
  fireEvent.click(input);
  fireEvent.click(button(/December 9, 2026/));
  expect(change).toHaveBeenCalledTimes(1);
  expect(input.value).toBe("2026-12-09");
  fireEvent.click(input);
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(input);
  fireEvent.input(input, { target: { value: "2027-01-02" } });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(input.value).toBe("2027-01-02");
});

it("retains time, requires an explicit time for blank dates, and validates the combined local value", () => {
  render(<><HavenDatePickers /><input aria-label="Due" type="datetime-local" min="2027-01-20T11:00"
    max="2027-01-22T19:00" data-today="2027-01-20" /></>);
  const input = field("Due");
  fireEvent.click(input);
  fireEvent.click(button("Today"));
  expect(button("Apply").disabled).toBe(true);
  fireEvent.change(field("Time"), { target: { value: "09:15" } });
  expect(button("Apply").disabled).toBe(true);
  fireEvent.click(button(/January 21, 2027/));
  fireEvent.click(button("Apply"));
  expect(input.value).toBe("2027-01-21T09:15");
  fireEvent.click(input);
  fireEvent.click(button(/January 22, 2027/));
  fireEvent.click(button("Apply"));
  expect(input.value).toBe("2027-01-22T09:15");
});

it("selects a whole month and supports a direct jump to a birth year", () => {
  render(<><HavenDatePickers /><input aria-label="Month" type="month" defaultValue="2026-12" max="2026-12" />
    <input aria-label="Born" type="date" data-today="2026-12-21" /></>);
  fireEvent.click(field("Month"));
  expect(button("Next year").disabled).toBe(true);
  fireEvent.click(button("January 2026"));
  expect(field("Month").value).toBe("2026-01");
  fireEvent.click(field("Born"));
  fireEvent.click(button("December 2026"));
  fireEvent.click(button("2026"));
  fireEvent.click(button("Previous years"));
  fireEvent.click(button("2010"));
  fireEvent.click(button("March 2010"));
  fireEvent.click(button(/March 5, 2010/));
  expect(field("Born").value).toBe("2010-03-05");
});

it("keeps keyboard focus inside the owning dialog and dismisses only the calendar", async () => {
  const close = vi.fn();
  render(<><HavenDatePickers /><div role="dialog" onKeyDown={e => { if (e.key === "Escape") close(); }}>
    <input type="date" aria-label="Date" defaultValue="2027-01-31" /></div></>);
  const input = field("Date");
  fireEvent.keyDown(input, { key: "ArrowDown", altKey: true });
  expect(document.activeElement).toBe(button(/January 31, 2027/));
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  await waitFor(() => expect(document.activeElement?.getAttribute("data-date")).toBe("2027-02-01"));
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(close).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe("2027-01-31");
});

it("skips locked walk-ins, disabled controls and standalone time fields", () => {
  render(<><HavenDatePickers /><input type="date" readOnly /><fieldset disabled><input type="date" /></fieldset>
    <input type="time" /></>);
  document.querySelectorAll("input").forEach(input => fireEvent.click(input));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("keeps the booking form's paired checkout adjustment across a year boundary", () => {
  render(<><HavenDatePickers /><BookingSearchForm initial={{ checkIn: "2099-12-29", checkOut: "2099-12-30" }} /></>);
  fireEvent.click(field("Check in"));
  fireEvent.click(button(/December 31, 2099/));
  expect(field("Check out").value).toBe("2100-01-01");
  expect(field("Check out").min).toBe("2100-01-01");
});

it("keeps an unsupported month control usable with partial text and honors its limits", () => {
  render(<><HavenDatePickers /><input aria-label="Target" type="month" max="2027-02" data-today="2027-04-01" /></>);
  const input = field("Target");
  // Simulate browsers where type=month exposes a text field.
  Object.defineProperty(input, "value", { configurable: true, value: "202" });
  fireEvent.click(input);
  expect(button("February 2027").disabled).toBe(false);
  expect(button("March 2027").disabled).toBe(true);
  expect(button("This month").disabled).toBe(true);
});
