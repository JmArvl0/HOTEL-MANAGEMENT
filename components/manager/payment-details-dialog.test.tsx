// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PaymentDetailsDialog from "./payment-details-dialog";
import type { RecordItem } from "@/lib/types";

afterEach(cleanup);

const payment = {
  id: "payment-1", purpose: "stay_payment", method: "gcash", status: "paid",
  reference: "QATEST-STAGE3-2", amount: 4060,
  submitted_at: "2026-10-18T03:04:00Z",
  reservation: { id: "reservation-1", guest_name: "QA Dispose", confirmation_number: "HVN-261018-7C66CF", room_type: "Garden Twin", check_in: "2026-10-18", check_out: "2026-10-19", status: "cancelled" },
} as unknown as RecordItem;

describe("payment details receipt", () => {
  it("renders the selected audited record, property time and matching totals", () => {
    render(<PaymentDetailsDialog item={payment} proofMeta="" onClose={vi.fn()} />);
    expect(screen.getByRole("dialog").getAttribute("aria-modal")).toBe("true");
    expect(screen.getByRole("heading", { name: "Payment details" })).toBeTruthy();
    for (const value of ["QA Dispose, HVN-261018-7C66CF", "Garden Twin", "Oct 18, 2026 to Oct 19, 2026", "Cancelled", "Stay payment", "QATEST-STAGE3-2", "Paid", "None sent", /GCash, Oct 18, 11:04 AM/]) {
      expect(screen.getByText(value)).toBeTruthy();
    }
    expect(screen.getByText("₱4,060.00")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /verify|reject/i })).toBeNull();
    expect(screen.queryByText(/than the deposit/)).toBeNull();
  });

  it("uses new record values and preserves proof metadata and preview", () => {
    const differentPayment = { ...payment, amount: 987.5, reference: "BANK-987", method: "bank_transfer", status: "rejected", reservation: undefined };
    render(<PaymentDetailsDialog item={differentPayment} proofMeta="transfer.png · 24 KB" proof={<a href="/proof-test">Open proof</a>} onClose={vi.fn()} />);
    expect(screen.getByText("₱987.50")).toBeTruthy();
    expect(screen.getByText("Rejected")).toBeTruthy();
    expect(screen.queryByText("Paid")).toBeNull();
    expect(screen.getByText(/^\s*Bank transfer,/)).toBeTruthy();
    expect(screen.getByText("transfer.png · 24 KB")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open proof" }).getAttribute("href")).toBe("/proof-test");
    expect(screen.queryByText("None sent")).toBeNull();
    expect(screen.queryByText(/QA Dispose/)).toBeNull();
  });

  it("names the manual GCash submission method consistently", () => {
    render(<PaymentDetailsDialog item={{ ...payment, method: "manual_gcash" }} proofMeta="" onClose={vi.fn()} />);
    expect(screen.getByText(/GCash,/)).toBeTruthy();
  });

  it("closes from Done, the header X and Escape", () => {
    const close = vi.fn();
    render(<PaymentDetailsDialog item={payment} proofMeta="" onClose={close} />);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(3);
  });

  it.each([
    { amount: 900, variance: "₱100.00 less than the deposit" },
    { amount: 1100, variance: "₱100.00 more than the deposit" },
    { amount: 1000, variance: null },
  ])("shows deposit-only comparison for a $amount deposit in the same modal", ({ amount, variance }) => {
    const deposit = { ...payment, purpose: "reservation_deposit", amount, reservation: { ...(payment.reservation as unknown as RecordItem), deposit_required: 1000 } } as unknown as RecordItem;
    render(<PaymentDetailsDialog item={deposit} proofMeta="" onClose={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Payment details" })).toBeTruthy();
    expect(screen.getByText("Reservation deposit")).toBeTruthy();
    if (variance) expect(screen.getByText(variance)).toBeTruthy();
    else expect(screen.queryByText(/than the deposit/)).toBeNull();
    expect(screen.queryByRole("button", { name: /verify|reject/i })).toBeNull();
  });

  it.each(["reservation_deposit", "stay_payment"])("displays a legacy %s and its proof without review controls", purpose => {
    render(<PaymentDetailsDialog item={{ ...payment, purpose, method: "manual_gcash", status: "pending_verification" }} proofMeta="legacy.png" onClose={vi.fn()} />);
    expect(screen.getByText("Unsettled legacy payment")).toBeTruthy();
    expect(screen.getByText("legacy.png")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /verify|reject/i })).toBeNull();
  });

  it("shows that Xendit settles the payment automatically", () => {
    render(<PaymentDetailsDialog item={{ ...payment, status: "pending_verification", method: "gateway_xendit" }} proofMeta="" onClose={vi.fn()} />);
    expect(screen.getByText("Awaiting Xendit")).toBeTruthy();
    expect(screen.getByText(/Xendit confirms payments automatically/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /verify|reject/i })).toBeNull();
  });
});
