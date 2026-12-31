// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ReservationRefund } from "@/components/refunds/reservation-refund";
import { FolioCard, walletStays } from "./guest-folio";

afterEach(cleanup);

const stay = {
  id: "stay1", room_type: "Deluxe King", confirmation_number: "HVN-0001",
  check_in: "2026-12-19", check_out: "2026-12-21", status: "checked_in",
  total: 13000, deposit: 4000, payment_status: "partial",
  room_number: "305", guests: 2, deposit_required: 3900, deposit_policy_snapshot: null,
  operational_policy_snapshot: null, amenity_snapshot: null, payment_due_at: null,
  cancellation_reason: null, identity_status: "verified",
  invoice: {
    id: "bill1", reservation_id: "stay1", status: "partial", amount: 13000, paid: 4000,
    balance: 8700, credit_balance: 300, terminal_settlement: null, method: "gateway_xendit",
    due_date: null, created_at: "2026-12-16T03:00:00Z", reservations: [],
  },
  payments: [], charges: [], refunds: [], adjustments: [],
};
const payment = {
  id: "deposit1", status: "paid", amount: 4000, purpose: "reservation_deposit",
  invoice_id: "bill1", reservation_id: "stay1", currency: "PHP", reference: null,
  submitted_at: null, verified_at: null, invoices: [],
  method: "gateway_xendit", created_at: "2026-12-18T03:00:00Z",
};

describe("Guest folio", () => {
  it("keeps the payment filter label beside the amount held as credit", () => {
    const paid = { ...stay, invoice: { ...stay.invoice, paid: 13000, balance: 0, status: "paid" } };
    const stays = walletStays([paid, {
      ...paid, id: "stay2", room_type: "Garden Twin", confirmation_number: "HVN-0002",
      refunds: [{ id: "refund2", reservation_id: "stay2", reason: "Overpayment", paid_deposit: 4000,
        refund_basis_points: 750, eligible_amount: 300, status: "pending", reference: null,
        processed_at: null, created_at: "2026-12-20T03:00:00Z", reservations: [] }],
    }], false, []);
    expect(stays[0]).toMatchObject({ amount: "₱300", status: "Settled · Credit" });
    expect(stays[1]).toMatchObject({ amount: "₱300", status: "Refund · Credit" });
  });

  it("uses the receipt rail to show only eligible payments, with a keyboard path back to all activity", () => {
    render(<FolioCard emailAvailable={false} record={{ ...stay, payments: [
      payment, { ...payment, id: "refund", purpose: "refund", amount: 500 },
      { ...payment, id: "pending", status: "pending_verification", amount: 900 },
    ] }}/>);
    const list = within(screen.getByRole("list"));
    fireEvent.keyDown(screen.getByRole("button", { name: "All" }), { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Receipts" }));
    expect(list.getAllByRole("listitem")).toHaveLength(1);
    expect(list.getByRole("button", { name: /Latest receipt/i })).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(list.getAllByRole("listitem")).toHaveLength(3);
    expect(list.getByText("Refund")).toBeTruthy();
  });

  it("separates verified payments, credit and remaining balance and promotes only the latest eligible receipt", () => {
    const { container } = render(<FolioCard emailAvailable={false} record={{ ...stay, payments: [
      { ...payment, id: "older", amount: 1000, created_at: "2026-12-17T03:00:00Z" },
      { ...payment, id: "refund", purpose: "refund", amount: 500, created_at: "2026-12-19T03:00:00Z" },
      { ...payment, amount: 3000 },
    ] }} />);
    expect(screen.getByText("₱8,700")).toBeTruthy();
    expect(screen.getByText("Verified payments").nextElementSibling?.textContent).toBe("₱4,000");
    expect(screen.getByText("Folio credit").nextElementSibling?.textContent).toBe("₱300");
    const latest = screen.getByRole("button", { name: /Latest receipt/ });
    expect(within(latest).getByText("₱3,000")).toBeTruthy();
    expect(screen.queryByText(/% paid/)).toBeNull();
    expect(container.querySelectorAll(".receipt-trigger")).toHaveLength(2);
    expect(container.querySelector("ol li")?.textContent).toContain("Refund");
  });

  it("leaves a missing settlement unavailable and never asks a cancelled guest to settle a quote", () => {
    render(<FolioCard emailAvailable={false} record={{ ...stay, status: "cancelled", invoice: null }} />);
    expect(screen.getByText("Final balance unavailable")).toBeTruthy();
    expect(screen.queryByText("₱13,000")).toBeNull();
    expect(screen.queryByText(/Balance due/i)).toBeNull();
  });

  it("explains manual verification without offering a second payment or a receipt", () => {
    render(<FolioCard emailAvailable={false} record={{ ...stay, status: "pending",
      payments: [{ ...payment, method: "manual_gcash", status: "pending_verification" }],
    }} />);
    expect(screen.getByRole("heading", { name: "Payment needs review" })).toBeTruthy();
    expect(screen.queryByText(/legacy|latest receipt/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Payment status" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("GCash")).toBeTruthy();
    expect(dialog.getByRole("link", { name: "Check payment status" }).getAttribute("href")).toBe("/booking/confirmation/stay1");
  });

  it("keeps an unverified gateway session separate from verified receipts and flags reversed charges", () => {
    const { container } = render(<FolioCard emailAvailable={false} record={{ ...stay,
      payments: [{ ...payment, status: "pending_verification" }],
      charges: [{ id: "line1", invoice_id: "bill1", reservation_id: "stay1", description: "Minibar", category: "other", status: "reversed", amount: 900, created_at: "2026-12-20T04:20:00Z" }],
    }} />);
    expect(screen.getByRole("heading", { name: "Awaiting Xendit" })).toBeTruthy();
    expect(container.querySelector(".receipt-trigger")).toBeNull();
    expect(container.querySelector("ol s")?.textContent).toBe("₱900");
    expect(screen.getByText("Reversed")).toBeTruthy();
  });

  it("opens the breakdown and charge details, including reversed amounts, without conflating them with receipts", () => {
    render(<FolioCard emailAvailable={false} record={{ ...stay, charges: [
      { id: "line1", invoice_id: "bill1", reservation_id: "stay1", description: "Minibar", category: "other", status: "reversed", amount: 900, created_at: "2026-12-20T04:20:00Z" },
    ] }} />);
    fireEvent.click(screen.getByRole("button", { name: "View breakdown" }));
    const dialog = screen.getByRole("dialog", { name: "Charge breakdown" });
    expect(within(dialog).getByText("Minibar")).toBeTruthy();
    expect(within(dialog).getByText("₱900").tagName).toBe("S");
    expect(within(dialog).getByText("₱8,700")).toBeTruthy();
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: /Minibar/ }));
    expect(within(screen.getByRole("dialog")).getByText("Reversed")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ask Front Desk" }).getAttribute("href")).toBe("/account/help");
  });

  it("separates required deposits from the balance and conceals advance room assignment", () => {
    render(<FolioCard emailAvailable={false} record={{ ...stay, status: "pending", invoice: null, payment_due_at: "2026-12-19T06:00:00Z" }} />);
    expect(screen.getByText("₱3,900")).toBeTruthy();
    expect(screen.getByText("Balance").nextElementSibling?.textContent).toBe("₱13,000");
    expect(screen.queryByText(/Room 305/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Deposit details" }));
    const dialog = screen.getByRole("dialog", { name: "Deposit details" });
    expect(within(dialog).getByText("Payment deadline")).toBeTruthy();
    expect(within(dialog).getByRole("link").getAttribute("href")).toBe("/booking/confirmation/stay1");
  });

  it("never rounds up to paid while money is still due", () => {
    render(<FolioCard emailAvailable={false} record={{ ...stay, invoice: { ...stay.invoice, paid: 12999.99, balance: .01, credit_balance: 0 } }} />);
    expect(screen.getByText("99% paid")).toBeTruthy();
    expect(screen.getByText("₱0.01")).toBeTruthy();
    expect(screen.queryByText("No balance due")).toBeNull();
  });

  it("keeps a refund's eligible amount and payment reference separate", () => {
    render(<FolioCard emailAvailable={false} record={{ ...stay, status: "cancelled",
      invoice: { ...stay.invoice, balance: 0, terminal_settlement: { feeAmount: 1200 } },
      refunds: [{ id: "r", reservation_id: "stay1", reason: "Cancellation", paid_deposit: 4000,
        refund_basis_points: 7000, eligible_amount: 2800, status: "pending", reference: "RF-22",
        processed_at: null, created_at: "2026-12-20T03:00:00Z", reservations: [] }],
    }} />);
    expect(screen.getByText("₱2,800")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Refund details" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("₱1,200")).toBeTruthy();
    expect(within(dialog).getByText("RF-22")).toBeTruthy();
  });
});

it("links a partial reversal to its original line and keeps the journal read-only", () => {
  render(<FolioCard emailAvailable={false} record={{ ...stay,
    charges: [{ id: "c1", invoice_id: "bill1", reservation_id: "stay1", description: "Laundry", category: "other",
      amount: 600, status: "partially_reversed", created_at: "2026-12-19T09:30:00Z" }],
    adjustments: [{ id: "a1", invoice_id: "bill1", reservation_id: "stay1", reason: "Shirt returned unwashed",
      transaction_type: "reversal", direction: "credit", source_charge_id: "c1", amount: 150, created_at: "2026-12-19T11:15:00Z" }],
  }} />);
  fireEvent.click(screen.getByRole("button", { name: "Corrections" }));
  const journal = within(screen.getByRole("region", { name: "Correction journal" }));
  fireEvent.click(journal.getByText("Original charge"));
  expect(journal.getByText("₱600.00")).toBeTruthy();
  expect(journal.getByText("₱450.00")).toBeTruthy();
  expect(journal.queryByRole("button", { name: /Reverse charge/ })).toBeNull();
});

it("keeps refund progress and details on the same booking-local day across midnight", () => {
  const at = "2026-12-20T18:30:00Z";
  const { rerender } = render(<ReservationRefund amount={500} status="pending" requestedAt={at} timeZone="UTC" />);
  const day = () => within(screen.getByRole("list", { name: "Refund progress" }));
  expect(day().getByText("Dec 20")).toBeTruthy();
  expect(screen.getByText(/Dec 20, 2026/)).toBeTruthy();
  rerender(<ReservationRefund amount={500} status="pending" requestedAt={at} timeZone="Asia/Manila" />);
  expect(day().getByText("Dec 21")).toBeTruthy();
  expect(screen.getByText(/Dec 21, 2026/)).toBeTruthy();
});
