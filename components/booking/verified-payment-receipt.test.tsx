// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { verifiedReceipt, VerifiedPaymentReceipt } from "./verified-payment-receipt";

const deposit = {
  purpose: "reservation_deposit", method: "gateway_xendit", status: "paid",
  verified_at: "2026-12-15T12:00:00Z", amount: "1920.00",
  gateway_checkout_amount: "1920.00", gateway_channel: "GCASH",
};
const booking = {
  confirmed: true, reviewClear: true, reference: "HVN-SAMPLE-305",
  balance: 4480, stayTotal: 6400, payment: deposit,
};

afterEach(cleanup);

it("shows the verified deposit, remaining balance and a selectable reference when copying fails", async () => {
  const receipt = verifiedReceipt(booking);
  if (!receipt) throw new Error("Expected a receipt");
  render(<VerifiedPaymentReceipt receipt={receipt} />);
  expect(screen.getByText("Deposit via GCash")).toBeTruthy();
  expect(screen.getByText("₱1,920")).toBeTruthy();
  expect(screen.getByText("₱4,480")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Copy booking reference" }));
  expect(await screen.findByText(/copy it manually/)).toBeTruthy();
  expect(screen.getByText(booking.reference)).toBeTruthy();
});

it("uses the single verified wallet charge even when the ledger splits a full payment", () => {
  const receipt = verifiedReceipt({
    ...booking, balance: 0,
    payment: { ...deposit, gateway_checkout_amount: "6400.00", gateway_channel: "PAYMAYA" },
  });
  expect(receipt).toMatchObject({ wallet: "Maya", full: true, amount: 6400, balance: 0 });
});

it("uses the settled deposit for older payments and never guesses a missing wallet", () => {
  expect(verifiedReceipt({ ...booking, payment: {
    ...deposit, gateway_checkout_amount: null, gateway_channel: null,
  } })).toMatchObject({ wallet: "Xendit", full: false, amount: 1920 });
});

it.each([
  { confirmed: false }, { reviewClear: false }, { payment: null }, { reference: null },
  { payment: { ...deposit, verified_at: null } },
  { payment: { ...deposit, status: "pending_verification" } },
  { payment: { ...deposit, status: "expired" } },
  { payment: { ...deposit, method: "manual_gcash" } },
  { payment: { ...deposit, purpose: "refund" } },
  { payment: { ...deposit, gateway_checkout_amount: "0" } },
])("withholds the receipt for an ineligible or unverified record %#", (change) => {
  expect(verifiedReceipt({ ...booking, ...change })).toBeNull();
});
