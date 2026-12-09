// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import OwnerCashShiftHistory from "./owner-cash-shift-history";

afterEach(cleanup);

const closed = { id: "closed-drawer", staff_name: "Ana Reyes", status: "closed", opened_at: "2026-11-03T07:00:00+08:00", closed_at: "2026-11-03T15:00:00+08:00", opening_amount: 5000, collected: 10000, expected_cash: 15000, actual_cash: 14800, variance: -200, close_notes: "Independent count verified" };
const reconciled = { ...closed, id: "reviewed-drawer", staff_name: "Ben Cruz", status: "reconciled", actual_cash: 15000, variance: 0 };

describe("Owner cash shift history", () => {
  it("shows recorded shifts as read-only expandable rows and clears details when filtered", () => {
    render(<OwnerCashShiftHistory shifts={[closed, reconciled]} transactions={[]} />);
    const toggle = screen.getByRole("button", { name: "View shift closed-drawer details" });
    expect(toggle.getAttribute("aria-controls")).toBe("owner-cash-detail-closed-drawer");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.textContent).toContain("Hide details");
    const detail = screen.getByRole("region", { name: "Shift closed-drawer details" });
    expect(within(detail).getByText("SHIFT DETAILS")).toBeTruthy();
    expect(within(detail).getByText("Independent count verified")).toBeTruthy();
    expect(within(detail).getByText("Short by ₱200.00")).toBeTruthy();
    fireEvent.keyDown(toggle, { key: "Escape" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("region", { name: "Shift closed-drawer details" })).toBeNull();
    fireEvent.click(toggle);
    expect(screen.queryByRole("button", { name: /reconcile|close drawer/i })).toBeNull();
    fireEvent.change(screen.getByLabelText("Shift status"), { target: { value: "reconciled" } });
    expect(screen.queryByRole("region", { name: "Shift closed-drawer details" })).toBeNull();
    expect(screen.getByText(/Ben Cruz/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Shift status"), { target: { value: "all" } });
    fireEvent.click(screen.getByRole("button", { name: "View shift closed-drawer details" }));
    fireEvent.change(screen.getByLabelText("Search shifts"), { target: { value: "Ben" } });
    expect(screen.queryByRole("region", { name: "Shift closed-drawer details" })).toBeNull();
  });
});
