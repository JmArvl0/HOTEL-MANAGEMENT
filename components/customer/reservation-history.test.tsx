// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ReservationHistory, type HistoryStay } from "./reservation-history";

const today = "2026-12-29";
const current: HistoryStay = {
  id: "first", reference: "HVN-01", room: "King", roomNumber: "Room 104",
  status: "checked_in", guests: 2, sample: false, group: null,
  arrival: "2026-12-28", departure: "2027-01-02",
  summary: { total: 5000, balance: 1000, closed: false, submitted: null },
};
const next: HistoryStay = {
  ...current, id: "second", reference: "HVN-02", room: "Twin", roomNumber: null,
  arrival: "2027-02-02", departure: "2027-02-04", status: "pending",
};
const selected = () => within(screen.getByRole("region", { name: "Selected reservation" }));
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

afterEach(cleanup);

describe("My reservations", () => {
  it("moves focus between booked dates without changing the selection until activated", () => {
    render(<ReservationHistory today={today} stays={[current]} page={1} />);
    click("Calendar");
    const dates = within(screen.getByRole("region", { name: "Stay dates" })).getAllByRole("button", { pressed: false });
    const active = screen.getByRole("button", { name: /Dec 29, 2026/, pressed: true });
    fireEvent.keyDown(active, { key: "ArrowRight" });
    expect(document.activeElement).toBe(dates[1]);
    expect(active.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(dates[1]);
    expect(dates[1].getAttribute("aria-pressed")).toBe("true");
  });

  it("shows the current pass first and keeps payment actions specific to the selected reservation", () => {
    render(<ReservationHistory today={today} stays={[current, next]} page={1} />);
    expect(screen.getByRole("button", { name: "Stay pass" }).getAttribute("aria-pressed")).toBe("true");
    expect(selected().getByText("Room 104")).toBeTruthy();
    expect(selected().getByRole("link", { name: "Express Pass" })).toBeTruthy();
    click(/Show Twin/);
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Stay pass" }));
    expect(selected().queryByRole("link", { name: "Express Pass" })).toBeNull();
    expect(selected().getByRole("link", { name: "Check payment" }).getAttribute("href")).toBe("/booking/confirmation/second");
    expect(selected().getByRole("link", { name: "Bill & receipts" }).getAttribute("href")).toBe("/account/payments?q=HVN-02");
    expect(selected().getByRole("link", { name: "Details" }).getAttribute("href")).toBe("/my-reservations/second");
  });

  it("crosses year boundaries, handles empty months and opens the chosen stay in either view", () => {
    render(<ReservationHistory today={today} stays={[current, next]} page={1} />);
    click("Calendar");
    expect(screen.queryByRole("dialog")).toBeNull();
    click("Next month");
    expect(screen.getByText("January 2027")).toBeTruthy();
    click(/Check-out · King/);
    expect(selected().getByText("HVN-01")).toBeTruthy();
    click("Next month");
    expect(selected().getByText("HVN-02")).toBeTruthy();
    click("Next month");
    expect(screen.getByText("No matching stays in March 2027.")).toBeTruthy();
    click("Today");
    expect(screen.getByText("December 2026")).toBeTruthy();
    click(/Show Twin/);
    expect(screen.getByText("February 2027")).toBeTruthy();
    click("Stay pass");
    expect(selected().getByText("HVN-02")).toBeTruthy();
  });

  it("supports overlapping rooms from another page without fabricating balances or payment actions", () => {
    const other = { ...next, arrival: today, departure: "2026-12-31", summary: null };
    render(<ReservationHistory today={today} stays={[current, other]} page={1} />);
    click("Calendar");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "second" } });
    expect(selected().getByText("HVN-02")).toBeTruthy();
    expect(selected().queryByText("Remaining balance")).toBeNull();
    expect(selected().queryByText("Check payment")).toBeNull();
    expect(selected().getByRole("link", { name: "Details" }).getAttribute("href")).toBe("/my-reservations/second");
    expect(screen.getByRole("button", { name: /Check-in · Twin and 1 more/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("moves to the first matching month when a filter excludes the calendar selection", () => {
    const { rerender } = render(<ReservationHistory today={today} stays={[current, next]} page={1} />);
    click("Calendar");
    click("Next month");
    click("Next month");
    expect(selected().getByText("HVN-02")).toBeTruthy();
    rerender(<ReservationHistory today={today} stays={[current]} page={1} />);
    expect(screen.getByText("December 2026")).toBeTruthy();
    expect(selected().getByText("HVN-01")).toBeTruthy();
  });

  it("keeps cancelled stays distinguishable and avoids duplicate submissions", () => {
    const cancelled = { ...current, status: "cancelled", roomNumber: null };
    const submitted = { ...next, summary: { ...next.summary!, submitted: 1000 } };
    render(<ReservationHistory today={today} stays={[cancelled, submitted]} page={1} />);
    expect(selected().queryByText("Express Pass")).toBeNull();
    click("Calendar");
    expect(screen.getAllByRole("button", { name: /Cancelled · King/ }).length).toBeGreaterThan(0);
    click(/Show Twin/);
    expect(selected().getByText("Deposit under review")).toBeTruthy();
    expect(selected().queryByText("Check payment")).toBeNull();
  });
});
