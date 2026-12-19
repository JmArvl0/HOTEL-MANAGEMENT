// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FolioCard } from "./guest-folio";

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
  it("separates verified payments, credit and remaining balance and promotes only the latest eligible receipt", () => {
    const { container } = render(<FolioCard emailAvailable={false} record={{ ...stay, payments: [
      { ...payment, id: "older", amount: 1000, created_at: "2026-12-17T03:00:00Z" },
      { ...payment, id: "refund", purpose: "refund", amount: 500, created_at: "2026-12-19T03:00:00Z" },
      { ...payment, amount: 3000 },
    ] }} />);
    expect(screen.getByText("₱8,700")).toBeTruthy();
    expect(screen.getByText("Verified payments").nextElementSibling?.textContent).toBe("₱4,000");
    expect(screen.getByText("Folio credit").nextElementSibling?.textContent).toBe("₱300");
    const latest = screen.getByRole("heading", { name: /Latest payment/ }).closest("section")!;
    expect(within(latest).getByText("₱3,000")).toBeTruthy();
    expect(within(latest).getByRole("button", { name: /View Receipt/i })).toBeTruthy();
    expect(container.querySelectorAll(".receipt-trigger")).toHaveLength(2);
    expect(container.querySelector("ol li")?.textContent).toContain("Refund");
  });

  it("leaves a missing settlement unavailable and never asks a cancelled guest to settle a quote", () => {
    render(<FolioCard emailAvailable={false} record={{ ...stay, status: "cancelled", invoice: null }} />);
    expect(screen.getByText("Final balance unavailable")).toBeTruthy();
    expect(screen.queryByText("₱13,000")).toBeNull();
    expect(screen.queryByText(/Balance due/i)).toBeNull();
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
});
