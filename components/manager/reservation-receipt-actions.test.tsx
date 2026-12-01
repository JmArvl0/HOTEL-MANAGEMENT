// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ReservationDetailModal } from "./manager-dashboard-client";

afterEach(() => cleanup());

it("opens an existing booking receipt without issuing it again", () => {
  const generateDocument = vi.fn();
  const openIssuedReceipt = vi.fn();
  const action = vi.fn();
  render(<ReservationDetailModal
    detail={{
      reservation: { id: "stay-1", status: "checked_out", confirmation_number: "HVN-TEST", room_type: "Deluxe", check_in: "2026-11-01", check_out: "2026-11-03", total: 1000 },
      guest: null, invoice: { id: "folio-1", balance: 0, amount: 1000, paid: 1000 },
      payments: [{ id: "pay-1", status: "paid", amount: 1000, purpose: "stay_payment", method: "cash" }],
      documents: [{ id: "doc-1", document_type: "receipt", document_number: "RCP-TEST", payment_id: "pay-1" }],
      charges: [], adjustments: [], refunds: [], refundAttempts: [], changeRequests: [], assignments: [], requests: [], room: null, maintenance: [],
    }}
    refresh={action} close={action} checkIn={action} closeReservation={action} collectPayment={action}
    postCharge={action} assignRoom={action} changeRoom={action} extendStay={action} updateGuest={action}
    routeRequest={action} checkOut={action} reverseCharge={action} recordAdjustment={action}
    generateDocument={generateDocument} openIssuedReceipt={openIssuedReceipt}
    canFinancial canManage={false} canSetDnd={false} canAdjust={false} canIssueDocument
  />);
  const dialog = screen.getByRole("dialog");
  expect(screen.getByRole("tab", { name: "Overview" }).getAttribute("aria-selected")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: /Reservation tools/ }));
  expect(dialog.querySelector(".rd-tools-actions")?.textContent).toContain("Folio statement");
  fireEvent.click(screen.getByRole("tab", { name: "Payments" }));
  fireEvent.click(screen.getByRole("button", { name: "View receipt" }));
  expect(openIssuedReceipt).toHaveBeenCalledWith("RCP-TEST");
  expect(generateDocument).not.toHaveBeenCalled();
});

it("does not show a fabricated folio balance for a retired booking without an invoice", () => {
  const action = vi.fn();
  render(<ReservationDetailModal
    detail={{
      reservation: { id: "RSV-1046", status: "cancelled", room_type: "Garden Twin", check_in: "2026-08-26", check_out: "2026-08-29", total: 17400, payment_status: "unpaid" },
      guest: null, invoice: null, payments: [], documents: [], charges: [], adjustments: [], refunds: [], refundAttempts: [],
      changeRequests: [], assignments: [], requests: [], room: null, maintenance: [],
    }}
    refresh={action} close={action} checkIn={action} closeReservation={action} collectPayment={action}
    postCharge={action} assignRoom={action} changeRoom={action} extendStay={action} updateGuest={action}
    routeRequest={action} checkOut={action} reverseCharge={action} recordAdjustment={action}
    generateDocument={action} openIssuedReceipt={action}
    canFinancial canManage={false} canSetDnd={false} canAdjust canIssueDocument
  />);
  expect(screen.getByText("Original stay total")).toBeTruthy();
  expect(screen.getByText("No folio recorded for this booking.")).toBeTruthy();
  expect(screen.queryByText("Current folio total")).toBeNull();
  expect(screen.queryByText("Balance")).toBeNull();
  expect(screen.queryByRole("button", { name: "Adjust folio" })).toBeNull();
});

it("keeps booking facts visible while grouping activity into accessible tabs", () => {
  const action = vi.fn();
  render(<ReservationDetailModal
    detail={{
      reservation: { id: "stay-2", status: "confirmed", confirmation_number: "HVN-REVIEW", guest_name: "Ada Rivera", room_type: "Deluxe", room_number: "205", check_in: "2026-12-01", check_out: "2026-12-03", guests: 2, total: 5000 },
      guest: null, invoice: null, payments: [], documents: [], charges: [], adjustments: [], refunds: [], refundAttempts: [],
      changeRequests: [{ id: "change-1", reason: "Later arrival", status: "pending" }],
      assignments: [{ id: "room-1", room_id: "205", status: "active" }], requests: [], room: null, maintenance: [],
    }}
    refresh={action} close={action} checkIn={action} closeReservation={action} collectPayment={action}
    postCharge={action} assignRoom={action} changeRoom={action} extendStay={action} updateGuest={action}
    routeRequest={action} checkOut={action} reverseCharge={action} recordAdjustment={action}
    generateDocument={action} openIssuedReceipt={action}
    canFinancial={false} canManage={false} canSetDnd={false} canAdjust={false} canIssueDocument={false}
  />);
  expect(screen.getByLabelText("Reservation at a glance").textContent).toContain("Ada Rivera");
  expect(screen.getByLabelText("Reservation at a glance").textContent).toContain("Dec 1–3, 2026");
  expect(screen.getByRole("tabpanel", { name: "Overview" }).hidden).toBe(false);
  expect(screen.queryByRole("heading", { name: "Guest change requests" })).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "Requests" }));
  expect(screen.getByRole("heading", { name: "Guest change requests" })).toBeTruthy();
  fireEvent.keyDown(screen.getByRole("tab", { name: "Requests" }), { key: "ArrowRight" });
  expect(screen.getByRole("tab", { name: "History" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByText(/Room history · 1 recorded allocations/)).toBeTruthy();
});
