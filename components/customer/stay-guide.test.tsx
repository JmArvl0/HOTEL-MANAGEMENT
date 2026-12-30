// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { StayGuide } from "./stay-guide";
import { guideBreakfast, guideDates, type GuideData } from "@/lib/stay-guide";

const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const today = "2031-10-04";
const stay = {
  id: "id/123", from: "2031-10-02", to: "2031-10-07", status: "checked_in",
  reference: "HV 183", room: "Twin room",
  meal: { venue: "The Terrace", start: "07:30", end: "09:30", days: [
    { date: today, allowance: 2, used: 1, eligible: true },
    { date: "2031-10-05", allowance: 2, used: 2, eligible: true },
    { date: "2031-10-06", allowance: 2, used: 0, eligible: true },
  ] },
};
const sample: GuideData = {
  today, clock: "08:15", timeZone: "Asia/Manila", checkIn: "15:00", checkOut: "12:30",
  validId: true, pets: false, smoking: false, due: "At checkout", deskHours: "Open daily",
  stay, stays: [stay], images: {}, demo: false,
  facilities: [{ id: "wifi", name: "Wireless internet", description: "Available in the lobby." }],
  location: { name: "Hotel", address: "Sample street", notes: "West doors", demo: true, directions: "https://maps.example.test" },
  dining: { name: "Public café", description: "Restaurant", start: "06:00", end: "10:00" },
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const pass = () => screen.queryByRole("link", { name: "Breakfast pass" });
const dialog = () => within(screen.getByRole("dialog"));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("uses the booked venue, hours and daily counts, never the published dining offer, for a pass", () => {
  render(<StayGuide data={sample}>Contact detail</StayGuide>);
  expect(screen.getByText("Serving until 9:30 AM")).toBeTruthy();
  expect(screen.getByText("1 of 2 remaining today.")).toBeTruthy();
  expect(pass()?.getAttribute("href")).toBe("/my-reservations/id%2F123/breakfast?date=2031-10-04");
  fireEvent.keyDown(button("Today"), { key: "ArrowRight" });
  expect(pass()).toBeNull();
  fireEvent.click(button(/Breakfast at The Terrace/));
  expect(dialog().getByText("All breakfasts for this date have been served.")).toBeTruthy();
  fireEvent.click(button("Close dialog"));
  fireEvent.keyDown(button("Today"), { key: "End" });
  expect(screen.getByText("Check out by 12:30 PM")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Payments & Folio" }).getAttribute("href")).toBe("/account/payments?q=HV%20183");
});

it("allows eligible future dates and uses the exact service cutoff", () => {
  const after = { ...sample, clock: "09:30" };
  expect(guideBreakfast(after, today)?.pass).toBe(false);
  expect(guideBreakfast(after, "2031-10-06")?.pass).toBe(true);
  expect(guideBreakfast({ ...sample, clock: "06:45" }, today)?.serving).toBe(false);
  render(<StayGuide data={after} initialDate="2031-10-06">Desk</StayGuide>);
  expect(pass()?.getAttribute("href")).toContain("date=2031-10-06");
});

it("links only to the selected stay and keeps the facilities picker available on Back", () => {
  render(<StayGuide data={sample} initialDetail="facilities">Desk</StayGuide>);
  fireEvent.click(dialog().getByRole("button", { name: "Wireless internet" }));
  expect(dialog().getByText("Available in the lobby.")).toBeTruthy();
  expect(dialog().getByRole("link", { name: "My Requests" }).getAttribute("href")).toBe("/account/requests?reservation=id%2F123");
  fireEvent.click(button("Back"));
  expect(screen.getByRole("dialog", { name: "Hotel facilities" })).toBeTruthy();
  fireEvent.click(button("Close dialog"));
  fireEvent.click(button("Transportation"));
  expect(dialog().getByRole("link", { name: "Transportation" }).getAttribute("href")).toBe("/account/transportation?reservation=id%2F123");
});

it("shows confirmed arrival and directions without exposing a future room assignment", () => {
  const data = { ...sample, stay: { ...stay, from: "2031-10-05", status: "confirmed" } };
  render(<StayGuide data={data}>Desk</StayGuide>);
  expect(screen.getByText("Check in from 3 PM")).toBeTruthy();
  fireEvent.click(button("Get directions"));
  expect(dialog().getByText(/Demo location/)).toBeTruthy();
  expect(dialog().getByText("West doors")).toBeTruthy();
  expect(dialog().getByRole("link", { name: "Open directions" }).getAttribute("rel")).toContain("noopener");
});

it("keeps general help available without a stay, services or published directions", () => {
  render(<StayGuide data={{ ...sample, stay: null, stays: [], location: null, dining: null, facilities: [] }}>Desk details</StayGuide>);
  expect(screen.queryByRole("group", { name: "Stay date" })).toBeNull();
  expect(pass()).toBeNull();
  fireEvent.click(button("Try again"));
  expect(router.refresh).toHaveBeenCalledOnce();
  fireEvent.click(button("Directions"));
  fireEvent.click(dialog().getByRole("button", { name: "Contact Front Desk" }));
  expect(dialog().getByText("Desk details")).toBeTruthy();
});

it("shifts to a different booking without carrying over the previous date or detail", () => {
  render(<StayGuide data={{ ...sample, stays: [stay, { ...stay, id: "other/stay", reference: "HV 222" }] }}>Desk</StayGuide>);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "other/stay" } });
  expect(router.replace).toHaveBeenCalledWith("/account/stay-guide?reservation=other%2Fstay");
  expect(guideDates({ ...stay, from: "2032-02-28", to: "2032-03-01" }, today)).toEqual(["2032-02-28","2032-02-29","2032-03-01"]);
});
