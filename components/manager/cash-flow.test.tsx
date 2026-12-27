// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { CashFlow } from "./cash-flow";
import { CashActivity } from "./cash-activity";

const shift = { id: "drawer", status: "open", opening_amount: "100.25", collected: 9.9, opened_at: "2026-12-26T01:00:00Z" };
const payment = { id: "payment", status: "paid", purpose: "stay_payment", amount: "10.20", cash_shift_id: "drawer", created_at: "2026-12-26T02:00:00Z" };
const refund = { ...payment, id: "refund", purpose: "refund", amount: 0.30, created_at: "2026-12-26T03:00:00Z" };
const entries = [refund, { ...payment, id: "failed", status: "failed" }, { ...payment, id: "other", cash_shift_id: "other" }, payment];
afterEach(cleanup);

describe("Register in Activity", () => {
  it("steps from opening through paid, linked payments only, with signed refunds and exact centavos", () => {
    const select = vi.fn();
    render(<CashFlow shift={shift} transactions={entries} onSelect={select} />);
    expect(screen.getByText("₱110.15")).toBeTruthy();
    expect(screen.getByText(/Cash refund · −₱0.30/)).toBeTruthy();
    expect(within(screen.getByRole("group")).getAllByRole("button")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Previous cash balance" }));
    expect(screen.getByText("₱110.45")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(select).toHaveBeenCalledWith("payment");
    fireEvent.keyDown(screen.getByRole("group"), { key: "Home" });
    expect(screen.getByText("₱100.25")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Details" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("group"), { key: "End" });
    expect(screen.getByText("₱110.15")).toBeTruthy();
  });

  it("keeps excluded rows searchable and opens actual record details from the graph", () => {
    render(<CashActivity shift={shift} transactions={entries} />);
    fireEvent.change(screen.getByLabelText("Transaction type"), { target: { value: "excluded" } });
    expect(screen.getByText(/Failed · Excluded/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search transactions"), { target: { value: "other" } });
    expect(screen.getByText("No matching transactions.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("refund")).toBeTruthy();
    expect(dialog.queryByText("Reservation")).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not chart missing or conflicting balances as zero", () => {
    const { rerender } = render(<CashFlow shift={shift} transactions={[]} />);
    expect(screen.getByText(/Cash flow unavailable/)).toBeTruthy();
    rerender(<CashFlow shift={shift} transactions={[{ ...payment, amount: null }]} />);
    expect(screen.getByText(/Cash flow unavailable/)).toBeTruthy();
    rerender(<CashFlow shift={{ ...shift, collected: 0 }} transactions={[]} />);
    expect(screen.getByText("No paid transactions yet.")).toBeTruthy();
    rerender(<CashFlow shift={{ ...shift, status: "closed", expected_cash: 110.15 }} transactions={entries} />);
    expect(screen.getByText("₱110.15")).toBeTruthy();
  });

  it("keeps older entries reachable by keyboard across a long shift", () => {
    const payments = Array.from({ length: 18 }, (_, i) => ({ ...payment, id: String(i), amount: 1, created_at: new Date(Date.parse(payment.created_at) + i * 60000).toISOString() }));
    render(<CashFlow shift={{ ...shift, collected: 18 }} transactions={payments} />);
    const group = screen.getByRole("group");
    expect(within(group).getAllByRole("button")).toHaveLength(6);
    fireEvent.keyDown(group, { key: "Home" });
    for (let i = 0; i < 10; i++) fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(screen.getByText("₱110.25")).toBeTruthy();
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    expect(screen.getByText("₱109.25")).toBeTruthy();
  });
});
