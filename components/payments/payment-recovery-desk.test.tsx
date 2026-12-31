// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { isBookingPayment, paymentCase, PaymentRecoveryDesk } from "./payment-recovery-desk";

afterEach(cleanup);
const payment = { id: "P1", reference: "ticket_930", method: "gateway_xendit", status: "paid", amount: 1800, gateway_checkout_amount: 4200, gateway_channel: "PAYMAYA" };

it("distinguishes checkout totals from posted amounts and keeps receipts scoped to the selected paid payment", () => {
  const actions: string[] = [];
  render(<PaymentRecoveryDesk scoped rows={[paymentCase(payment), paymentCase({ ...payment, id: "P2", status: "pending_verification", reference: "new_843" })]}
    onDetails={id => actions.push("view " + id)} onReceipt={id => actions.push("print " + id)} />);
  const search = screen.getByRole("searchbox", { name: "Search online payments" });
  expect(screen.queryByRole("button", { name: "Review payment" })).toBeNull();
  expect(screen.getByText("Posted amount").parentElement?.textContent).toContain("₱1,800.00");
  expect(screen.getByText("Checkout including balance").parentElement?.textContent).toContain("₱4,200.00");
  fireEvent.click(screen.getByRole("button", { name: "View receipt" }));
  fireEvent.change(search, { target: { value: "NEW_843" } });
  expect(screen.queryByRole("button", { name: "View receipt" })).toBeNull();
  expect(screen.getByText("Checkout amount").parentElement?.textContent).toContain("₱4,200.00");
  expect(screen.getByText(/Wait for confirmation/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Payment details" }));
  expect(actions).toEqual(["print P1", "view P2"]);
  fireEvent.change(search, { target: { value: "absent" } });
  expect(screen.getByText("No matching payments.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Show all" }));
  expect(screen.getByRole("button", { name: "View receipt" })).toBeTruthy();
});

it("excludes refunds and in-person payments and never infers a paid amount from missing legacy data", () => {
  expect(isBookingPayment({ ...payment, purpose: "refund" })).toBe(false);
  expect(isBookingPayment({ ...payment, method: "cash" })).toBe(false);
  const legacy = { id: "old", method: "manual_gcash", status: "pending_verification" };
  expect(isBookingPayment(legacy)).toBe(true);
  render(<PaymentRecoveryDesk scoped rows={[paymentCase(legacy)]} />);
  expect(screen.getByText("Unsettled legacy payment")).toBeTruthy();
  expect(screen.queryByText(/₱/)).toBeNull();
  expect(screen.queryByRole("searchbox")).toBeNull();
});
