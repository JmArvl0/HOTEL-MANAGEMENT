// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GatewayPendingActions } from "./gateway-pending-actions";
import { PaymentJourney } from "./payment-journey";
import { PaymentRecovery } from "./payment-recovery";
import { PaymentStatusPoller } from "./payment-status-poller";
import { XenditCheckout } from "./xendit-checkout";
import { HoldCountdown } from "./hold-countdown";
import { ActiveBookingHolds } from "@/components/customer/active-booking-holds";

const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

const hold = {
  token: "first", roomType: "Deluxe", roomNumber: "102", rooms: 1, dates: "Feb 20 – 22",
  deposit: 1800, total: 6000, expiryLabel: "Feb 3, 4 PM", guests: 2,
};
const active = () => ({ ...hold, expiresAt: new Date(Date.now() + 60000).toISOString() });
const current = () => screen.getByRole("list", { name: "Booking progress" }).querySelector("[aria-current=step]");

it("switches the deposit, resume link, grouped release and details as one ticket", async () => {
  const request = vi.fn(async () => Response.json({ ok: true }));
  vi.stubGlobal("fetch", request);
  render(<ActiveBookingHolds holds={[active(), { ...active(), token: "second", rooms: 2,
    roomType: "Garden Twin × 2", roomNumber: null, total: 9000, deposit: 2700 }]} />);
  expect(current()?.textContent).toContain("Room held");
  expect(screen.getByText("₱1,800")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Garden Twin/ }));
  expect(screen.getByRole("link", { name: "Resume booking" }).getAttribute("href")).toBe("/booking/review/second");
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  const detail = within(await screen.findByRole("dialog", { name: "Booking details" }));
  expect(detail.getByText("₱6,300")).toBeTruthy();
  expect(detail.queryByText("Selected room")).toBeNull();
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.click(await screen.findByRole("button", { name: "Release hold" }));
  const confirm = within(await screen.findByRole("dialog", { name: "Release all 2 rooms?" }));
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(confirm.getByRole("button", { name: "Release hold" }));
  expect(await screen.findByText("₱1,800")).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith("/api/booking/holds/second", expect.objectContaining({ method: "DELETE" }));
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("removes only expired tickets and keeps the other booking available", async () => {
  vi.useFakeTimers();
  render(<ActiveBookingHolds holds={[{ ...active(), expiresAt: new Date(Date.now() + 1400).toISOString() },
    { ...active(), roomType: "Junior suite", token: "later" }]} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(screen.getByRole("link", { name: "Resume booking" }).getAttribute("href")).toBe("/booking/review/later");
  expect(screen.queryByText("Deluxe")).toBeNull();
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("uses the hold recovery URL only for an expired hold and refreshes a checkout", async () => {
  vi.useFakeTimers();
  const expiresAt = new Date(Date.now() + 1200).toISOString();
  render(<><HoldCountdown expiresAt={expiresAt} recoveryUrl="/booking/search?guests=3" />
    <HoldCountdown expiresAt={expiresAt} checkout /></>);
  expect(screen.getByRole("timer", { name: "Checkout remaining" }).textContent).toContain("0:02");
  await act(async () => { await vi.advanceTimersByTimeAsync(1250); });
  fireEvent(document, new Event("visibilitychange"));
  expect(router.refresh).toHaveBeenCalledTimes(1);
  expect(router.replace).toHaveBeenCalledExactlyOnceWith("/booking/search?guests=3");
});

it("does not imply a room is on hold when checkout is unavailable before booking", () => {
  render(<PaymentRecovery title="Online checkout unavailable" detail="Contact Front Desk." />);
  expect(document.body.textContent).not.toMatch(/on hold|deadline|held until/i);
  fireEvent.click(screen.getByRole("button", { name: "Retry checkout" }));
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("does not show a completed journey on expired or review states", () => {
  const { rerender } = render(<PaymentJourney step="checkoutExpired" />);
  expect(current()?.textContent).toContain("Checkout expired");
  expect(screen.queryByText("Confirmed")).toBeNull();
  rerender(<PaymentJourney step="review" />);
  expect(current()?.textContent).toContain("Under review");
  expect(screen.getByText("Confirmed").dataset.state).toBe("upcoming");
  rerender(<PaymentJourney step="confirmed" />);
  expect(current()?.getAttribute("data-state")).toBe("done");
});

it("suppresses checkout while offline and removes it immediately when a review opens", async () => {
  vi.useFakeTimers();
  const request = vi.fn().mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ data: { status: "pending", payment_under_review: true } }));
  vi.stubGlobal("fetch", request);
  render(<PaymentStatusPoller reservationId="stay" status="pending" journey="verification">
    <button>Resume checkout</button>
  </PaymentStatusPoller>);
  expect(screen.getByRole("button")).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.queryByRole("button")).toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(current()?.textContent).toContain("Under review");
  expect(screen.queryByText("Resume checkout")).toBeNull();
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("asks before abandoning a legacy attempt and keeps the reservation on dismissal", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  render(<GatewayPendingActions reservationId="sample" checkIn="2027-01-23" checkOut="2027-01-24" guests={2} />);
  fireEvent.click(screen.getByRole("button", { name: "Cancel this attempt and try again" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Cancel this payment attempt?" }));
  fireEvent.click(dialog.getByRole("button", { name: "Keep reservation" }));
  expect(request).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();
});

it("refreshes an unavailable review without offering a second payment", () => {
  render(<PaymentStatusPoller reservationId="stay" status="pending" reviewUnavailable />);
  fireEvent.click(screen.getByRole("button", { name: "Refresh status" }));
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("keeps the guest on a status check after the gateway accepts an uncertain attempt", async () => {
  const request = vi.fn(async () => Response.json({
    data: { confirmationUrl: "/booking/confirmation/existing" }, message: "The hotel is reviewing this payment.",
  }));
  vi.stubGlobal("fetch", request);
  render(<XenditCheckout holdToken="held" amount={2300} retry />);
  fireEvent.click(screen.getByRole("button", { name: "Retry payment" }));
  expect(await screen.findByText("The hotel is reviewing this payment.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Retry payment" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Check payment status" }));
  expect(request).toHaveBeenCalledTimes(1);
  expect(router.refresh).toHaveBeenCalledTimes(2);
});
