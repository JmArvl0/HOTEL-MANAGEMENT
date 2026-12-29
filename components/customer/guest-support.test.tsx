// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ActiveBookingHolds } from "./active-booking-holds";
import { FrontDeskSupport } from "./front-desk-support";

const website = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/lib/website-content-server", () => ({ getPublishedWebsiteContent: website }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

const contact = { frontDeskHours: "Open daily", phone: "+63 123 4567", email: "desk@example.test" };

it("keeps unreviewed contact details out of the guest portal", async () => {
  website.mockResolvedValue({ unavailable: false, content: { contact, isDemo: false, clientInformationReviewed: false } });
  render(await FrontDeskSupport({}));
  expect(screen.getByText(/Contact details are unavailable/)).toBeTruthy();
  expect(screen.getAllByRole("link").map(link => link.getAttribute("href"))).toEqual(["/account/help"]);
});

it("offers reviewed contacts without a self-link from Help", async () => {
  website.mockResolvedValue({ unavailable: false, content: { contact, isDemo: false, clientInformationReviewed: true } });
  render(await FrontDeskSupport({ showHelp: false }));
  expect(screen.getAllByRole("link").map(link => link.getAttribute("href"))).toEqual([
    "tel:+631234567", "mailto:desk@example.test",
  ]);
});

it("keeps the whole group on hold if the guest dismisses the release dialog", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  render(<ActiveBookingHolds holds={[{ token: "sample", rooms: 2, roomType: "Deluxe King, Garden Twin", roomNumber: null,
    dates: "Jan 5 – 7", expiresAt: new Date(Date.now() + 60000).toISOString(), expiryLabel: "Jan 3, 3 PM", preferences: ["Quiet room"] }]} />);
  fireEvent.click(screen.getByText("Saved preferences"));
  expect(screen.getByText("Quiet room")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Release hold" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Release all 2 rooms?" }));
  expect(dialog.queryByText("Released")).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: "Keep hold" }));
  expect(screen.getByRole("link", { name: "Resume booking" }).getAttribute("href")).toBe("/booking/review/sample");
  expect(request).not.toHaveBeenCalled();
});
