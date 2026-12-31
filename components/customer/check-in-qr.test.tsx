// @vitest-environment jsdom
// Digital Express Pass contract (Scenario A): the stay QR renders as its own
// full-width pass strip directly below the reservation hero — never inside the
// hero's heading grid — and collapses to a centred card on mobile. Terminal
// states render the expired band instead, never a live pass.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReservationDetailView, type ReservationDetailViewData } from "./reservation-detail-view";
import { ExpressPassLink } from "./express-pass-link";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "unauthenticated" }) }));

if (!window.matchMedia) {
  window.matchMedia = (() => ({
    matches: false,
    media: "",
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const data: ReservationDetailViewData = {
  id: "rsv-1",
  validIdRequired: true,
  confirmationNumber: "HVN-260921-B2B01B",
  roomType: "Garden Twin",
  checkIn: "2026-09-21",
  checkOut: "2026-09-26",
  nights: 5,
  guests: 2,
  status: "confirmed",
  paymentStatus: "paid",
  guestName: "Ana Reyes",
  guestEmail: "ana@example.com",
  guestPhone: "+63 917 000 0000",
  roomNumber: "Room 123",
  identityStatus: "verified",
  source: "direct",
  specialRequests: null,
  expectedArrival: null,
  cancellationReason: null,
  checkInTime: "14:00",
  checkOutTime: "12:00",
  transportLines: [],
  policyText: "Policy text.",
  pendingNotice: null,
  money: { stayTotal: 15000, folioTotal: 15000, depositRequired: 5000, paid: 15000, balance: 0, nightly: 3000 },
  charges: [],
  roomNights: [],
  payments: [],
  refunds: [],
  changeRequests: [],
  transportation: [],
};

const stubFetch = () =>
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ data: { dataUrl: "data:image/png;base64,QR", points: 0 } }) })
    )
  );

describe("Manage reservation", () => {
  it("lists posted room nights as part of the stay total", () => {
    stubFetch();
    render(<ReservationDetailView data={{ ...data, status: "checked_in", roomNights: [{ date: "2026-09-21", amount: 3000 }] }} />);
    fireEvent.click(screen.getByRole("tab", { name: "Charges & payments" }));
    expect(screen.getByRole("button", { name: /Room charges by night/ })).toBeTruthy();
    expect(screen.getByText("Night of Sep 21, 2026")).toBeTruthy();
    expect(screen.getByText("Already in your stay total")).toBeTruthy();
  });
  it.each(["confirmed", "checked_in"])("opens the service sheet for the displayed %s stay", async status => {
    stubFetch();
    render(<ReservationDetailView data={{ ...data, status, currentOrUpcoming: true }} />);
    expect(screen.getByRole("link", { name: "Stay guide & directions" }).getAttribute("href"))
      .toBe("/account/stay-guide?reservation=rsv-1");
    await screen.findByText("Digital Express Pass");
    fireEvent.click(screen.getByRole("tab", { name: "Charges & payments" }));
    expect(screen.getByRole("link", { name: "Submit a guest request" }).getAttribute("href"))
      .toBe("/account/requests?reservation=rsv-1&arrange=1");
  });

  it("offers only the selected stay's request history after checkout", () => {
    render(<ReservationDetailView data={{ ...data, status: "checked_out" }} />);
    expect(screen.getByRole("link", { name: "Stay guide & directions" }).getAttribute("href")).toBe("/account/stay-guide");
    fireEvent.click(screen.getByRole("tab", { name: "Charges & payments" }));
    expect(screen.getByRole("link", { name: "View guest requests" }).getAttribute("href"))
      .toBe("/account/requests?reservation=rsv-1");
  });

  it("moves from the balance to the right folio and keeps keyboard navigation working", async () => {
    stubFetch();
    render(<ReservationDetailView data={{ ...data, expectedArrival: "16:00", canDownloadConfirmation: true }} />);
    await screen.findByText("Digital Express Pass");
    expect(screen.getByText("4:00 PM")).toBeTruthy();
    expect(screen.queryByText("Room 123")).toBeNull();
    const summary = screen.getByRole("region", { name: "Payment summary" });
    expect(within(summary).getByText("Remaining balance").nextElementSibling?.textContent).toBe("₱0");
    fireEvent.click(within(summary).getByRole("button", { name: "View charges & payments" }));
    const folio = screen.getByRole("tab", { name: "Charges & payments", selected: true });
    expect(document.activeElement).toBe(folio);
    fireEvent.keyDown(folio, { key: "ArrowRight" });
    expect(screen.getByRole("tabpanel", { name: "Transportation" })).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(screen.getByRole("tabpanel", { name: "Policy" })).toBeTruthy();
  });

  it("routes pending guests to their own payment status without displaying a pass", () => {
    stubFetch();
    render(<ReservationDetailView data={{ ...data, status: "pending", paymentStatus: "unpaid", paymentDeadline: "2026-09-12T03:00:00Z",
      money: { ...data.money, balance: 15000, paid: 0 } }} />);
    expect(screen.getByText("Required deposit").nextElementSibling?.textContent).toBe("₱5,000");
    expect(screen.getByText(/Philippine time/).getAttribute("datetime")).toBe("2026-09-12T03:00:00Z");
    expect(screen.getByRole("link", { name: "Check payment status" }).getAttribute("href")).toBe("/booking/confirmation/rsv-1");
    expect(screen.queryByText("Digital Express Pass")).toBeNull();
    expect(screen.queryByText("QR expired")).toBeNull();
  });

  it("distinguishes room selection from assignment and displays the saved balance terms", async () => {
    stubFetch();
    render(<ReservationDetailView data={{ ...data, remainingBalanceDue: "On arrival", photo: "/room-samples/deluxe-king-room.webp",
      illustrativePhoto: true, money: { ...data.money, paid: 5000, balance: 10000 } }} />);
    await screen.findByText("Digital Express Pass");
    expect(screen.getByText("Final room assignment at check-in")).toBeTruthy();
    expect(screen.getByText("Illustrative")).toBeTruthy();
    expect(screen.getByText("On arrival")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("33");
  });

  it("keeps the pass and room number during the stay without suggesting a second check-in", async () => {
    stubFetch();
    render(<ReservationDetailView data={{ ...data, status: "checked_in" }} />);
    await screen.findByText("Stay in progress");
    expect(screen.getByText("Room 123")).toBeTruthy();
    expect(screen.queryByText("Use Express kiosk")).toBeNull();
    expect(screen.queryByText("Pass active")).toBeNull();
  });

  it.each([0, 250, null])("uses the recorded final balance (%s) instead of a cancelled stay estimate", balance => {
    render(<ReservationDetailView data={{ ...data, status: "cancelled", settlement: { balance, collected: 5000, fee: 250 },
      money: { ...data.money, balance: 10000 } }} />);
    const summary = within(screen.getByRole("region", { name: "Payment summary" }));
    expect(summary.getByText("Final balance").nextElementSibling?.textContent).toBe(balance == null ? "Unavailable" : "₱" + balance);
    expect(summary.getByText("Cancellation fee")).toBeTruthy();
    expect(screen.queryByText("₱10,000")).toBeNull();
  });

  it("gives the guest one active change notice without offering another request", async () => {
    stubFetch();
    render(<ReservationDetailView data={{ ...data, changeRequests: [{ id: "a", status: "pending", reason: "Flight delayed",
      requestedCheckIn: null, requestedCheckOut: null, requestedRoomType: "Deluxe King", createdAt: "2026-09-12", executionStatus: "pending" }] }} />);
    await screen.findByText("Digital Express Pass");
    expect(screen.getByText("Change request under review")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Change reservation" })).toBeNull();
    expect(screen.getByRole("button", { name: /Cancel reservation/ })).toBeTruthy();
    expect(screen.queryByText("Flight delayed")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View request" }));
    const request = within(await screen.findByRole("dialog", { name: "Reservation change" }));
    for (const text of ["Flight delayed", "Garden Twin", "Deluxe King", "Change request under review"]) {
      expect(request.getByText(text)).toBeTruthy();
    }
    expect(request.queryByText("Quoted total")).toBeNull();
  });

  it("distinguishes an approved request from a completed one and opens a past quote from the notification or folio", async () => {
    stubFetch();
    window.history.replaceState(null, "", "/my-reservations/rsv-1?from=inbox#change-previous");
    const request = { requestedCheckIn: data.checkIn, requestedCheckOut: data.checkOut, createdAt: "2026-09-12" };
    render(<ReservationDetailView data={{ ...data, changeRequests: [
      { ...request, id: "current", status: "approved", reason: "Room for family", executionStatus: "pending_execution",
        requestedRoomType: "Deluxe King", total: 16000, difference: 1000 },
      { ...request, id: "previous", status: "executed", reason: "Earlier flight", executionStatus: "executed",
        requestedRoomType: "Garden Twin", total: 15000, difference: -500.25 },
    ] }} />);
    const previous = within(await screen.findByRole("dialog", { name: "Reservation change" }));
    for (const text of ["Change completed", "Earlier flight", "Quoted total", "₱15,000", "₱500.25 less"]) {
      expect(previous.getByText(text)).toBeTruthy();
    }
    expect(previous.queryByText("Current")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(window.location.hash).toBe("");
    expect(window.location.search).toBe("?from=inbox");
    expect(screen.queryByRole("button", { name: "Change reservation" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View request" }));
    const current = within(await screen.findByRole("dialog"));
    expect(current.getByText("Change approved · Update in progress")).toBeTruthy();
    expect(current.getByText(/current dates and room type still apply/)).toBeTruthy();
    expect(current.getByText("₱1,000 more")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("tab", { name: "Charges & payments" }));
    fireEvent.click(screen.getByRole("button", { name: /Change completed/ }));
    expect(within(screen.getByRole("dialog")).getByText("Earlier flight")).toBeTruthy();
  });
});

describe("Digital Express Pass layout (Scenario A)", () => {
  it("loads only the selected pass on demand and retries a failed request in place", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: { dataUrl: "data:image/png;base64,QR" } }) });
    vi.stubGlobal("fetch", fetch);
    render(<ExpressPassLink href="/my-reservations/rsv-1#express-pass" reservationId="rsv-1"
      reference="HVN-1" checkedIn roomType="Garden Twin" dates="Sep 21 – 26" />);
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("link", { name: "Express Pass" }));
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(within(screen.getByRole("dialog")).getByText("HVN-1")).toBeTruthy();
    fireEvent.click(retry);
    expect(await screen.findByAltText("Reservation QR for HVN-1")).toBeTruthy();
    expect(fetch.mock.calls.map(([path]) => path)).toEqual(["/api/qr/reservation/rsv-1", "/api/qr/reservation/rsv-1"]);
    expect(screen.queryByText("Use Express kiosk")).toBeNull();
  });

  it("renders the pass as its own strip directly below the hero, outside the heading grid", async () => {
    stubFetch();
    const { container } = render(<ReservationDetailView data={data} />);
    await screen.findByText("Digital Express Pass");
    // The hero heading is the title block and the status/action panel only.
    const heading = container.querySelector(".customer-reservation-heading")!;
    expect(heading.querySelector(".customer-checkin-qr")).toBeNull();
    expect(heading.querySelector(".customer-checkin-qr-pass-column")).toBeNull();
    // The pass strip is the hero's immediate sibling, inside the detail view.
    const hero = container.querySelector(".customer-reservation-hero")!;
    const strip = hero.nextElementSibling!;
    expect(strip.classList.contains("customer-checkin-qr-strip")).toBe(true);
    expect(strip.closest(".customer-reservation-detail")).toBeTruthy();
    // The old standalone block sat between the hero and the folio strip.
    expect(screen.queryByText("Present this QR to the Front Desk")).toBeNull();
  });

  it("groups the strip into QR, description and action", async () => {
    stubFetch();
    const { container } = render(<ReservationDetailView data={data} />);
    await waitFor(() => expect(container.querySelector(".customer-checkin-qr-figure img")).toBeTruthy());
    const strip = container.querySelector(".customer-checkin-qr-strip")!;
    expect(strip.querySelector(":scope > .customer-checkin-qr-figure img")).toBeTruthy();
    const copy = strip.querySelector(":scope > .customer-checkin-qr-copy")!;
    expect(copy.querySelector(".customer-checkin-qr-head h3")).toBeTruthy();
    expect(copy.querySelector(".customer-checkin-qr-scan")).toBeTruthy();
    expect(copy.querySelector(".customer-checkin-qr-note")).toBeTruthy();
    const action = strip.querySelector(":scope > .customer-checkin-qr-action")!;
    expect(action.querySelector(".customer-checkin-qr-status")).toBeTruthy();
    expect(action.querySelector('button[aria-haspopup="listbox"]')).toBeTruthy();
  });

  it("labels the pass card with its parts: hotel, scan hint, ready badge, download", async () => {
    stubFetch();
    const { container } = render(<ReservationDetailView data={data} />);
    await waitFor(() => expect(container.querySelector(".customer-checkin-qr-figure img")).toBeTruthy());
    expect(screen.getByText("Digital Express Pass")).toBeTruthy();
    expect(screen.getByText("HAVEN Hotel & Residences")).toBeTruthy();
    expect(screen.getByText("Show this QR at the front desk")).toBeTruthy();
    expect(screen.getByText("Pass active")).toBeTruthy();
    expect(screen.getByText(/Bring a valid ID/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Download QR/ })).toBeTruthy();
    const img = container.querySelector(".customer-checkin-qr-figure img") as HTMLImageElement;
    expect(img.getAttribute("width")).toBe("160");
    expect(img.getAttribute("height")).toBe("160");
  });

  it("uses the saved ID policy without hiding the payment reminder", async () => {
    stubFetch();
    render(<ReservationDetailView data={{ ...data, validIdRequired: false }} />);
    expect(await screen.findByText(/Any balance must be settled/)).toBeTruthy();
    expect(screen.queryByText(/Bring a valid ID/)).toBeNull();
  });

  it("keeps the folio summary strip directly after the pass strip", () => {
    stubFetch();
    const { container } = render(<ReservationDetailView data={data} />);
    const pass = container.querySelector(".customer-checkin-qr-strip")!;
    const strip = pass.nextElementSibling!;
    expect(strip.classList.contains("crd-folio-strip")).toBe(true);
  });

  it("renders the expired band instead of the pass for terminal states", () => {
    stubFetch();
    render(<ReservationDetailView data={{ ...data, status: "cancelled" }} />);
    expect(screen.getByText("QR expired")).toBeTruthy();
    expect(screen.queryByText("Digital Express Pass")).toBeNull();
  });

  it("keeps the guest pass for Front Desk scanning and download only", async () => {
    stubFetch();
    const { container } = render(<ReservationDetailView data={data} />);
    await screen.findByText("Digital Express Pass");
    const pass = container.querySelector(".customer-checkin-qr-strip")!;
    expect(pass.textContent).toContain("Show this QR at the front desk");
    expect(pass.textContent).not.toMatch(/kiosk|digital key|self.check.in/i);
    expect(pass.querySelector('a[href*="/checkin/kiosk"]')).toBeNull();
    expect(within(pass as HTMLElement).getByRole("button", { name: /Download QR/ })).toBeTruthy();
  });
});

it("keeps history guest-safe and links only eligible payments to receipts", () => {
  stubFetch();
  render(<ReservationDetailView data={{ ...data, createdAt: "2026-09-04T01:20:00Z",
    payments: [
      { id: "pay", status: "paid", method: "cash", purpose: "reservation_deposit", amount: 5000, createdAt: "2026-09-05T10:14:00Z" },
      { id: "refund", status: "paid", method: "cash", purpose: "refund", amount: 1000, createdAt: "2026-09-05T11:14:00Z" },
    ] }} />);
  fireEvent.click(screen.getByRole("tab", { name: "History" }));
  const history = within(screen.getByRole("tabpanel", { name: "History" }));
  expect(history.queryByRole("button", { name: "Rooms" })).toBeNull();
  expect(history.queryByText(/Room 123|verified/i)).toBeNull();
  expect(history.queryByRole("link", { name: "View receipt" })).toBeNull();
  fireEvent.click(history.getByRole("button", { name: "Next event" }));
  expect(history.getByRole("link", { name: "View receipt" }).getAttribute("href")).toBe("/account/receipts/pay");
  fireEvent.click(history.getByRole("button", { name: "Show oldest first" }));
  const list = within(history.getByRole("group", { name: "Activity by date" }));
  expect(list.getAllByRole("button")[0].textContent).toContain("Reservation created");
  fireEvent.click(history.getByRole("button", { name: "Stay details" }));
  expect(screen.getByRole("tabpanel", { name: "Stay" })).toBeTruthy();
});
