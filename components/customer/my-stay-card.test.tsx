// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MyStayCard, type MyStayCardData } from "./my-stay-card";

afterEach(cleanup);
const held: MyStayCardData = {
  roomType: "Deluxe King", roomNumber: "101", dates: "Nov 20–22, 2026", guests: 2,
  status: "Room held", stage: "held", nextTitle: "Finish booking your stay",
  nextDetail: "This stay is not confirmed.", action: "Resume booking", href: "/booking/review/test",
  total: 12800, paid: 0, balance: 12800, deposit: 3840, due: "Before the hold expires.",
  preferences: ["Quiet room"],
};
describe("My Stay booking summary", () => {
  const active: MyStayCardData = {
    ...held, stage: "checked_in", status: "Checked in", checkIn: "2026-11-20", checkOut: "2026-11-22",
    nights: 2, arrivalTime: "15:00", departureTime: "11:30", reference: "HVN & 1", reservationId: "one", detailsHref: "/my-reservations/one",
    requestsHref: "/account/requests?reservation=one", paid: 3840, balance: 8960, due: "Contact Front Desk.",
  };

  it("opens service for the occupied room and links the matching bill without completed booking steps", () => {
    render(<MyStayCard stay={active} />);
    const service = screen.getByRole("link", { name: "Request service" });
    expect(service.classList.contains("btn-accent")).toBe(true);
    expect(service.getAttribute("href")).toBe("/account/requests?reservation=one&arrange=1");
    expect(screen.getByRole("link", { name: "View bill" }).getAttribute("href")).toBe("/account/payments?q=HVN%20%26%201");
    expect(screen.getByText(/Room 101/)).toBeTruthy();
    expect(screen.getByText(/By 11:30/)).toBeTruthy();
    expect(screen.queryByLabelText("Booking progress")).toBeNull();
    expect(screen.queryByText("View arrival pass")).toBeNull();
  });

  it("shows the pass for a confirmed stay without disclosing a tentative room assignment", () => {
    render(<MyStayCard stay={{ ...active, stage: "confirmed", status: "Confirmed", arrivalDays: 1, balance: 0 }} />);
    expect(screen.getByRole("link", { name: "View arrival pass" }).getAttribute("href")).toBe("/my-reservations/one#express-pass");
    expect(screen.getByText("Check-in tomorrow")).toBeTruthy();
    expect(screen.getByText("Balance settled")).toBeTruthy();
    expect(screen.queryByText(/Room 101/)).toBeNull();
    expect(screen.queryByText("Request service")).toBeNull();
  });
  it("keeps a held room visibly unconfirmed and shows the saved preference", () => {
    const { container } = render(<MyStayCard stay={held} />);
    expect(screen.getByRole("article", { name: "Booking in progress" })).toBeTruthy();
    expect(screen.getByText("This stay is not confirmed.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Resume booking" }).getAttribute("href")).toBe("/booking/review/test");
    expect(container.querySelector('[aria-current="step"]')?.textContent).toContain("Room held");
    expect(container.textContent).toContain("Saved; subject to confirmation");
    expect(container.querySelector("dl")?.textContent).toContain("Verified paid₱0");
    expect(container.textContent).not.toContain("No upcoming stay");
  });
  it("separates submitted payment evidence from verified paid money", () => {
    const { container } = render(<MyStayCard stay={{ ...held, status: "Verifying payment", stage: "verification", submitted: 3840, action: "View booking status" }} />);
    expect(container.querySelector('[aria-current="step"]')?.textContent).toContain("Verifying payment");
    expect(container.querySelector("dl")?.textContent).toContain("Verified paid₱0");
    expect(screen.getByText(/submitted for verification/).textContent).toContain("₱3,840");
  });
});
