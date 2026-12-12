// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import StaffCashShiftsPrototype from "./staff-cash-shifts-prototype";

afterEach(cleanup);

const account = () => screen.getByRole("combobox", { name: "Account" });

describe("staff cash and shift prototype", () => {
  it("keeps cash balances and controls out of department and admin views", () => {
    render(<StaffCashShiftsPrototype />);
    expect(screen.getByText("Expected cash")).toBeTruthy();
    fireEvent.change(account(), { target: { value: "housekeeping" } });
    expect(screen.getByText("Room turnover")).toBeTruthy();
    expect(screen.queryByText("Expected cash")).toBeNull();
    expect(screen.queryByRole("tab", { name: "Cash drawer" })).toBeNull();
    fireEvent.change(account(), { target: { value: "admin" } });
    expect(screen.getByText("Access boundary")).toBeTruthy();
    expect(screen.queryByText("Expected cash")).toBeNull();
  });

  it("separates Front Desk count, Manager reconciliation, and the Owner snapshot", () => {
    render(<StaffCashShiftsPrototype />);
    fireEvent.click(screen.getByRole("button", { name: /Count drawer/ }));
    expect(screen.getByRole("spinbutton", { name: "Physical cash counted (PHP)" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Accounting" })).toBeNull();
    fireEvent.change(account(), { target: { value: "manager" } });
    expect(screen.queryByRole("spinbutton", { name: "Physical cash counted (PHP)" })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /CS-0612/ })[0]);
    expect(screen.getByRole("button", { name: "Preview review" })).toBeTruthy();
    fireEvent.change(account(), { target: { value: "owner" } });
    expect(screen.getByText("OWNER FINANCE SNAPSHOT")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Preview review" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Count drawer/ })).toBeNull();
  });

  it("lets staff inspect a shift handover without writing hotel data", () => {
    render(<StaffCashShiftsPrototype />);
    fireEvent.change(account(), { target: { value: "maintenance" } });
    expect(screen.getByText("Room repair")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Read sample handover" }));
    expect(screen.getByText(/Confirm the source record/)).toBeTruthy();
    expect(screen.getByText(/Existing role permissions preserved/)).toBeTruthy();
  });

  it("expands history details under the chosen row and closes them when filtered away", () => {
    render(<StaffCashShiftsPrototype />);
    const first = screen.getByRole("button", { name: /CS-0613/ });
    expect(first.getAttribute("aria-controls")).toBe("scs-shift-detail-CS-0613");
    fireEvent.click(first);
    expect(first.getAttribute("aria-expanded")).toBe("true");
    expect(first.textContent).toContain("Hide details");
    const firstDetails = screen.getByRole("region", { name: "Shift CS-0613 details" });
    expect(within(firstDetails).getByText("SHIFT DETAILS")).toBeTruthy();
    expect(first.nextElementSibling?.textContent).toContain("Balanced · no recorded difference");
    const second = screen.getByRole("button", { name: /CS-0612/ });
    fireEvent.click(second);
    expect(first.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("region", { name: "Shift CS-0613 details" })).toBeNull();
    expect(screen.getByRole("region", { name: "Shift CS-0612 details" })).toBeTruthy();
    fireEvent.keyDown(second, { key: "Escape" });
    expect(second.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("region", { name: "Shift CS-0612 details" })).toBeNull();

    fireEvent.change(screen.getByRole("combobox", { name: "Status" }), { target: { value: "closed" } });
    expect(screen.queryByText("Balanced · no recorded difference")).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Status" }), { target: { value: "all" } });
    expect(screen.getByRole("button", { name: /CS-0613/ }).getAttribute("aria-expanded")).toBe("false");
  });
});
