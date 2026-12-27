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
  it("keeps operational actions on the selected stay and links the correct guest and room", async () => {
    const props = stay(true);
    render(<ReservationDetailModal {...props} />);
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
  });

  it("supports keyboard navigation, direct folio access and read-only tools in the linked dialog", async () => {
    const props = stay(false);
    render(<ReservationDetailModal {...props} inline={false} />);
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
    expect(tools.queryByRole("button", { name: /assign room|cancel reservation|mark no-show|collect payment/i })).toBeNull();
  });
});
