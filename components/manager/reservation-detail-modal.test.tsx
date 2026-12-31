// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReservationDetailModal } from "./reservation-detail-modal";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function stay(canManage: boolean): ComponentProps<typeof ReservationDetailModal> {
  const reservation = { id: "stay-a", guest_name: "M. Cruz", guest_id: "g-a", room_type: "Deluxe",
    confirmation_number: "HVN-261226-ABC123", guests: 2, room_number: "203", status: "confirmed",
    check_in: "2026-12-26", check_out: "2026-12-29", expected_arrival: "14:00" };
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    if (input.endsWith("/readiness")) return Response.json({ data: { checkIn: ["ROOM_NOT_READY"], checkOut: [], assessedAt: "2026-12-26T01:00:00Z" } });
    if (input.endsWith("/guests")) return Response.json({ data: { members: [], declaredCount: 2, complete: false, capacity: 2 } });
    return Response.json({ data: [] });
  }));
  return {
    detail: { reservation, guest: { id: "g-a" }, room: { id: "r-a", number: "203", status: "reserved", housekeeping: "dirty" },
      invoice: { id: "i-a", amount: 1200, paid: 1200, balance: 0 }, payments: [], charges: [], adjustments: [],
      refunds: [], refundAttempts: [], documents: [], assignments: [], maintenance: [], requests: [], changeRequests: [] },
    inline: true, initialPayments: false, justDeparted: false, refresh: vi.fn(), close: vi.fn(), checkIn: vi.fn(),
    closeReservation: vi.fn(), collectPayment: vi.fn(), postCharge: vi.fn(), assignRoom: vi.fn(), changeRoom: vi.fn(),
    extendStay: vi.fn(), stayTime: vi.fn(), updateGuest: vi.fn(), routeRequest: vi.fn(), checkOut: vi.fn(),
    recoverTurnover: vi.fn(), reverseCharge: vi.fn(), recordAdjustment: vi.fn(), generateDocument: vi.fn(),
    viewGuestProfile: vi.fn(), onViewRoom: vi.fn(), canManage, canRecoverTurnover: canManage,
    canFinancial: canManage, canAdjust: false, canIssueDocument: canManage, canSetDnd: canManage,
  };
}

describe("Reservation Desk", () => {
  it("opens the selected in-house folio in Counter and returns to its bill", async () => {
    const props = stay(true);
    props.detail.reservation.status = "checked_in";
    vi.stubGlobal("fetch", async (url: string) => Response.json({ data: url.endsWith("/hotel-fees")
      ? [{ name: "Linen set", code: "LINEN", active: true, version: 2, unit_amount: 125 }] : [] }));
    render(<ReservationDetailModal {...props} billingOnly />);
    fireEvent.click(screen.getByRole("button", { name: "More folio actions" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add a hotel fee" }));
    const fee = within(await screen.findByRole("dialog", { name: "Add a hotel fee" }));
    fireEvent.click(await fee.findByRole("button", { name: /Linen set/ }));
    expect(fee.getByText("Room 203 · M. Cruz")).toBeTruthy();
    expect(fee.getByText("HVN-261226-ABC123")).toBeTruthy();
    expect(fee.queryByRole("button", { name: "Post quoted fee" })).toBeNull();
    fireEvent.click(fee.getByRole("button", { name: "Open folio" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("region", { name: "Guest bill" })).toBeTruthy();
    expect(props.refresh).not.toHaveBeenCalled();
  });

  it.each([[true, "confirmed"], [true, "checked_out"], [false, "checked_in"]] as const)(
    "hides fee posting for canManage=%s and %s", async (manage, status) => {
      const props = stay(manage);
      props.detail.reservation.status = status;
      render(<ReservationDetailModal {...props} billingOnly />);
      fireEvent.click(screen.getByRole("button", { name: "More folio actions" }));
      const actions = within(await screen.findByRole("dialog", { name: "Folio actions" }));
      expect(actions.queryByRole("button", { name: "Add a hotel fee" })).toBeNull();
    });

  it("offers billing navigation, document actions and checkout only for the selected folio", () => {
    const props = stay(true);
    const onViewStay = vi.fn();
    props.detail.reservation.status = "checked_in";
    props.detail.payments = [
      { id: "p1", method: "cash", status: "paid", amount: 1200, purpose: "stay_payment" },
      { id: "p2", method: "cash", status: "paid", amount: 100, purpose: "refund" },
    ];
    render(<ReservationDetailModal {...props} billingOnly onViewStay={onViewStay} />);
    expect(screen.queryByRole("tablist", { name: "Reservation details" })).toBeNull();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map(t => t.textContent?.trim())).toEqual(["Entries", "Payments", "Documents", "History"]);
    fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
    expect(screen.getByRole("tabpanel", { name: "Payments" })).toBeTruthy();
    fireEvent.click(tabs[2]);
    fireEvent.click(screen.getByRole("button", { name: /View receipt/ }));
    expect(props.generateDocument).toHaveBeenCalledWith({ documentType: "receipt", paymentId: "p1" });
    fireEvent.click(screen.getByRole("button", { name: "Review checkout" }));
    expect(props.checkOut).toHaveBeenCalledWith(props.detail.reservation);
    fireEvent.click(screen.getByRole("button", { name: "Post charge" }));
    expect(props.postCharge).toHaveBeenCalledWith(props.detail.reservation);
    fireEvent.click(screen.getByRole("button", { name: "Stay details" }));
    expect(onViewStay).toHaveBeenCalledOnce();
  });

  it("keeps missing balances distinct from paid stays and respects read-only access", () => {
    const props = stay(false);
    props.detail.invoice = null;
    props.detail.reservation.status = "checked_in";
    render(<ReservationDetailModal {...props} billingOnly />);
    expect(screen.getByText("Balance unavailable")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /checkout|collect payment|post charge|view receipt/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Refresh folio" }));
    expect(props.refresh).toHaveBeenCalledOnce();
  });

  it("opens the same payment record in a Manager dialog without exposing cashier tools", async () => {
    const props = stay(false);
    props.detail.payments = [{ id: "paid-1", amount: 1200, status: "paid", purpose: "stay_payment", method: "card", reference: "CARD-01" }];
    render(<ReservationDetailModal {...props} canAdjust inline={false} initialPayments />);
    fireEvent.click(screen.getByRole("tab", { name: "Payments" }));
    fireEvent.click(screen.getByText("Stay payment · Card"));
    fireEvent.click(screen.getByRole("button", { name: "Payment details" }));
    const record = within(await screen.findByRole("dialog", { name: "Payment details" }));
    expect(record.getByText("CARD-01")).toBeTruthy();
    expect(record.queryByRole("button", { name: /collect|issue|receipt|verify|reject/i })).toBeNull();
    fireEvent.click(record.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "More folio actions" }));
    const actions = within(await screen.findByRole("dialog", { name: "Folio actions" }));
    expect(actions.queryByRole("button", { name: /collect payment|checkout|post charge/i })).toBeNull();
    fireEvent.click(actions.getByRole("button", { name: "Adjust folio" }));
    expect(props.recordAdjustment).toHaveBeenCalledWith("stay-a");
  });

  it("keeps operational actions on the selected stay and links the correct guest and room", async () => {
    const props = stay(true);
    const requestApproval = vi.fn();
    render(<ReservationDetailModal {...props} requestApproval={requestApproval} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("3 nights")).toBeTruthy();
    expect(await screen.findByText("Complete room preparation and inspection")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Guest & ID/ }));
    fireEvent.click(screen.getByRole("button", { name: /Room 203/ }));
    fireEvent.click(screen.getByRole("button", { name: "Assign & check in" }));
    expect(props.viewGuestProfile).toHaveBeenCalledWith("g-a");
    expect(props.onViewRoom).toHaveBeenCalledWith(props.detail.room);
    expect(props.checkIn).toHaveBeenCalledWith(props.detail.reservation);
    fireEvent.click(screen.getByRole("button", { name: "Reservation tools" }));
    const tools = within(await screen.findByRole("dialog", { name: "Reservation tools" }));
    fireEvent.click(tools.getByRole("button", { name: "Reassign room" }));
    expect(props.assignRoom).toHaveBeenCalledWith(props.detail.reservation);
    expect(props.closeReservation).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reservation tools" }));
    fireEvent.click(screen.getByRole("button", { name: "Request an exception" }));
    expect(requestApproval).toHaveBeenCalledWith(props.detail.reservation);
  });

  it("supports keyboard navigation, direct folio access and read-only tools in the linked dialog", async () => {
    const props = stay(false);
    render(<ReservationDetailModal {...props} inline={false} requestApproval={vi.fn()} />);
    const dialog = within(await screen.findByRole("dialog", { name: /M. Cruz/ }));
    expect(dialog.queryByRole("button", { name: /check in/i })).toBeNull();
    const tabs = dialog.getAllByRole("tab");
    fireEvent.keyDown(tabs[0], { key: "End" });
    expect(dialog.getByRole("tabpanel", { name: "History" })).toBeTruthy();
    fireEvent.keyDown(tabs[3], { key: "Home" });
    fireEvent.click(dialog.getByRole("button", { name: /Folio · Zero balance/ }));
    expect(dialog.getByRole("tabpanel", { name: "Folio" })).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Reservation tools" }));
    const tools = within(await screen.findByRole("dialog", { name: "Reservation tools" }));
    expect(tools.getByRole("button", { name: "Guest profile" })).toBeTruthy();
    expect(tools.queryByRole("button", { name: "Request an exception" })).toBeNull();
    expect(tools.queryByRole("button", { name: /assign room|cancel reservation|mark no-show|collect payment/i })).toBeNull();
  });
});

it("offers a read-only cancellation preview to oversight without granting cashier actions", async () => {
  const props = stay(false);
  render(<ReservationDetailModal {...props} canFinancial={false} oversight />);
  fireEvent.click(screen.getByRole("button", { name: "Reservation tools" }));
  const tools = within(await screen.findByRole("dialog", { name: "Reservation tools" }));
  expect(tools.queryByRole("button", { name: /Mark no-show|Cancel reservation/ })).toBeNull();
  fireEvent.click(tools.getByRole("button", { name: "Cancellation preview" }));
  expect(props.closeReservation).toHaveBeenCalledWith("cancelled");
});
